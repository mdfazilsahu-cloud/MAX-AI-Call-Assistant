import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  BedDouble,
  Briefcase,
  Camera,
  Car,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  History,
  Home,
  ImagePlus,
  MapPin,
  Mic,
  MicOff,
  RefreshCw,
  ScanLine,
  ScanSearch,
  Search,
  Store,
  Trash2,
  Trees,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LanguageMode } from '../types/robot';
import type {
  LostFoundConfidence,
  LostFoundPersistenceState,
  LostFoundScanRecord,
  LostFoundSearchResult,
  ScanEnvironmentId,
} from '../types/lostAndFound';
import {
  QUICK_MULTILINGUAL_QUERIES,
  SCAN_ENVIRONMENTS,
  classifyCameraError,
  detectCameraEnvironment,
  formatRelativeScanTime,
  getEnvironmentOption,
  loadLostFoundState,
  resolveScanLocationLabel,
  saveLostFoundState,
  searchLostFoundHistory,
  type CameraEnvironmentReport,
} from '../services/lostAndFoundUtils';
import {
  parseDataUrl,
  processImageFileForRealityLens,
  resizeCanvasToDataUrl,
  validateVisionImagePayload,
} from '../services/realityLensUtils';
import { scanRoomWithGeminiVision } from '../services/lostAndFoundApi';
import { ClosedBagScannerPanel } from './ClosedBagScannerPanel';

interface LostAndFoundWorkspaceProps {
  open: boolean;
  onClose: () => void;
  languageMode: LanguageMode;
  onSpeakText: (text: string) => void;
}

const CONFIDENCE_STYLES: Record<
  LostFoundConfidence,
  { box: string; tag: string; bar: string; text: string; width: string; label: string }
> = {
  high: {
    box: 'border-cyan-400 bg-cyan-400/12',
    tag: 'bg-cyan-400 text-slate-950',
    bar: 'bg-cyan-400',
    text: 'text-cyan-300',
    width: 'w-full',
    label: 'High confidence',
  },
  medium: {
    box: 'border-violet-400 bg-violet-400/14',
    tag: 'bg-violet-400 text-slate-950',
    bar: 'bg-violet-400',
    text: 'text-violet-300',
    width: 'w-2/3',
    label: 'Medium confidence',
  },
  low: {
    box: 'border-amber-400 bg-amber-400/14',
    tag: 'bg-amber-400 text-slate-950',
    bar: 'bg-amber-400',
    text: 'text-amber-300',
    width: 'w-1/3',
    label: 'Low confidence',
  },
};

const ENVIRONMENT_ICONS: Record<ScanEnvironmentId, React.ComponentType<{ className?: string }>> = {
  room: Home,
  bedroom: BedDouble,
  office: Briefcase,
  classroom: GraduationCap,
  kitchen: UtensilsCrossed,
  car_interior: Car,
  bag_luggage: Backpack,
  garden_outdoor: Trees,
  shop_public: Store,
  custom: MapPin,
};

export const LostAndFoundWorkspace: React.FC<LostAndFoundWorkspaceProps> = ({
  open,
  onClose,
  languageMode,
  onSpeakText,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [state, setState] = useState<LostFoundPersistenceState>(() => loadLostFoundState());
  const [scannerMode, setScannerMode] = useState<'universal' | 'closed_bag'>('universal');
  const [selectedEnvironment, setSelectedEnvironment] = useState<ScanEnvironmentId>(
    () => state.defaultEnvironment ?? 'room',
  );
  const [customLocationLabel, setCustomLocationLabel] = useState<string>(() => {
    if (state.defaultEnvironment === 'custom' && state.defaultRoomLabel && state.defaultRoomLabel !== 'Custom Location') {
      return state.defaultRoomLabel;
    }
    return '';
  });
  const [selectedScanId, setSelectedScanId] = useState<string | null>(() => state.scans[0]?.id ?? null);
  const [highlightedObjectId, setHighlightedObjectId] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [voiceMuted, setVoiceMuted] = useState(false);

  const resolvedLocationLabel = useMemo(
    () => resolveScanLocationLabel(selectedEnvironment, customLocationLabel),
    [selectedEnvironment, customLocationLabel],
  );
  const activeEnvironmentOption = useMemo(
    () => getEnvironmentOption(selectedEnvironment),
    [selectedEnvironment],
  );

  // Camera viewfinder & iframe/permission diagnostics state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraEnv, setCameraEnv] = useState<CameraEnvironmentReport | null>(null);
  const [cameraErrorDetail, setCameraErrorDetail] = useState<{
    title: string;
    message: string;
    isIframeRestriction: boolean;
  } | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<LostFoundSearchResult | null>(null);
  const [listening, setListening] = useState(false);
  const [historyFilterRoom, setHistoryFilterRoom] = useState<string>('all');

  const activeScan: LostFoundScanRecord | null = useMemo(
    () => state.scans.find((s) => s.id === selectedScanId) ?? state.scans[0] ?? null,
    [state.scans, selectedScanId],
  );

  const totalDetectedObjects = useMemo(
    () => state.scans.reduce((sum, s) => sum + s.objects.length, 0),
    [state.scans],
  );

  const availableLocations = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of state.scans) {
      map.set(s.roomLabel, s.roomLabel);
    }
    return Array.from(map.values());
  }, [state.scans]);

  const filteredScans = useMemo(() => {
    if (historyFilterRoom === 'all') return state.scans;
    return state.scans.filter((s) => s.roomLabel === historyFilterRoom);
  }, [state.scans, historyFilterRoom]);

  const speakIfEnabled = useCallback(
    (text: string) => {
      if (!voiceMuted && text.trim()) {
        onSpeakText(text);
      }
    },
    [onSpeakText, voiceMuted],
  );

  const commitState = useCallback(
    (updater: (prev: LostFoundPersistenceState) => LostFoundPersistenceState) => {
      setState((prev) => {
        const next = updater(prev);
        saveLostFoundState(next);
        return next;
      });
    },
    [],
  );

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  const setCameraError = useCallback((message: string | null, title = 'Camera Unavailable', isIframeRestriction = false) => {
    setCameraErrorDetail(message ? { title, message, isIframeRestriction } : null);
  }, []);

  const attachStreamAndShow = useCallback((stream: MediaStream, facing: 'environment' | 'user') => {
    streamRef.current = stream;
    setCameraFacing(facing);
    setCameraOpen(true);
    window.setTimeout(() => {
      if (videoRef.current && streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        void videoRef.current.play().catch(() => {});
      }
    }, 40);
  }, []);

  const startCamera = useCallback(
    async (facing: 'environment' | 'user' = cameraFacing) => {
      setCameraErrorDetail(null);
      setScanError(null);

      const envReport = detectCameraEnvironment();
      setCameraEnv(envReport);
      if (!envReport.canAttemptLiveCamera) {
        setCameraErrorDetail({
          title:
            envReport.reason === 'iframe_policy_blocked'
              ? 'Preview Iframe Blocked Camera'
              : envReport.reason === 'insecure_context'
                ? 'HTTPS Required for Live Camera'
                : 'Live Camera Unavailable',
          message:
            envReport.message ||
            'Live camera streaming is unavailable in this preview. Use Take Photo or Upload Photo below.',
          isIframeRestriction: envReport.reason === 'iframe_policy_blocked' && envReport.isInIframe,
        });
        return;
      }

      try {
        stopCamera();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        attachStreamAndShow(stream, facing);
      } catch (err) {
        const classified = classifyCameraError(err, envReport.isInIframe, envReport.policyAllowsCamera);
        if (classified.shouldRetryRelaxed) {
          try {
            const fallbackStream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
            attachStreamAndShow(fallbackStream, facing);
            return;
          } catch (retryErr) {
            const retryInfo = classifyCameraError(
              retryErr,
              envReport.isInIframe,
              envReport.policyAllowsCamera,
            );
            setCameraErrorDetail({
              title: retryInfo.title,
              message: retryInfo.message,
              isIframeRestriction: retryInfo.isIframeRestriction,
            });
            return;
          }
        }
        setCameraErrorDetail({
          title: classified.title,
          message: classified.message,
          isIframeRestriction: classified.isIframeRestriction,
        });
      }
    },
    [cameraFacing, stopCamera, attachStreamAndShow],
  );

  // Detect iframe/camera capabilities on open & stop camera/mic on close
  useEffect(() => {
    if (open) {
      setCameraEnv(detectCameraEnvironment());
      setCameraErrorDetail(null);
    } else {
      stopCamera();
      recognitionRef.current?.stop();
      setListening(false);
    }
    return () => {
      stopCamera();
      recognitionRef.current?.stop();
    };
  }, [open, stopCamera]);

  // Escape closes overlay
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (cameraOpen) stopCamera();
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, cameraOpen, stopCamera, onClose]);

  const runScan = useCallback(
    async (payload: {
      fullDataUrl: string;
      thumbnailDataUrl: string;
      mimeType: string;
      base64: string;
    }) => {
      setIsScanning(true);
      setScanError(null);
      setHighlightedObjectId(null);
      try {
        const newScan = await scanRoomWithGeminiVision({
          mimeType: payload.mimeType,
          imageBase64: payload.base64,
          imageDataUrl: payload.fullDataUrl,
          thumbnailDataUrl: payload.thumbnailDataUrl,
          roomLabel: resolvedLocationLabel,
          environmentType: selectedEnvironment,
          languageMode,
        });
        commitState((prev) => ({
          ...prev,
          defaultRoomLabel: newScan.roomLabel,
          defaultEnvironment: selectedEnvironment,
          scans: [newScan, ...prev.scans].slice(0, 18),
        }));
        setSelectedScanId(newScan.id);
        setShowBoxes(true);
        const msg =
          newScan.objects.length > 0
            ? `Scanned ${newScan.roomLabel}: found ${newScan.objects.length} object${newScan.objects.length === 1 ? '' : 's'}.`
            : `Scanned ${newScan.roomLabel}, but no objects were clearly visible.`;
        speakIfEnabled(msg);
      } catch (err) {
        setScanError(
          err instanceof Error
            ? err.message
            : 'Gemini Vision could not scan this photo. Please try again.',
        );
      } finally {
        setIsScanning(false);
      }
    },
    [resolvedLocationLabel, selectedEnvironment, languageMode, commitState, speakIfEnabled],
  );

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);
    setCameraError(null);
    try {
      const processed = await processImageFileForRealityLens(file);
      await runScan(processed);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not read the selected photo.');
    }
  };

  const handleCaptureCameraFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('Camera stream is not ready yet. Please wait a second and try again.');
      return;
    }
    try {
      const fullDataUrl = resizeCanvasToDataUrl(video, video.videoWidth, video.videoHeight, 1024, 0.82);
      const thumbnailDataUrl = resizeCanvasToDataUrl(video, video.videoWidth, video.videoHeight, 360, 0.62);
      const parsed = parseDataUrl(fullDataUrl);
      if (!parsed) throw new Error('Failed to encode captured frame.');
      const check = validateVisionImagePayload(parsed.mimeType, parsed.base64);
      if (!check.valid) throw new Error(check.error || 'Captured frame validation failed.');
      stopCamera();
      await runScan({
        fullDataUrl,
        thumbnailDataUrl,
        mimeType: parsed.mimeType,
        base64: parsed.base64,
      });
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Could not capture frame.');
    }
  };

  const handleSearch = useCallback(
    (queryOverride?: string) => {
      const q = (queryOverride ?? searchQuery).trim();
      const result = searchLostFoundHistory(state.scans, q, languageMode);
      setSearchResult(result);
      if (result.matches.length > 0) {
        const best = result.matches[0];
        setSelectedScanId(best.scan.id);
        setHighlightedObjectId(best.object.id);
        setShowBoxes(true);
      } else {
        setHighlightedObjectId(null);
      }
      speakIfEnabled(result.answer);
    },
    [searchQuery, state.scans, languageMode, speakIfEnabled],
  );

  const toggleVoiceSearch = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => { lang: string; interimResults: boolean; maxAlternatives: number; onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void } }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; interimResults: boolean; maxAlternatives: number; onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void } }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setScanError('Voice search is not supported in this browser. Type your question below.');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = languageMode === 'tamil' ? 'ta-IN' : languageMode === 'tanglish' ? 'en-IN' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setSearchQuery(transcript);
          handleSearch(transcript);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setScanError('Could not start voice search microphone.');
    }
  };

  const handleDeleteScan = (scanId: string) => {
    commitState((prev) => ({
      ...prev,
      scans: prev.scans.filter((s) => s.id !== scanId),
    }));
    if (selectedScanId === scanId) {
      setSelectedScanId(null);
      setHighlightedObjectId(null);
    }
  };

  const handleClearHistory = () => {
    commitState((prev) => ({ ...prev, scans: [] }));
    setSelectedScanId(null);
    setHighlightedObjectId(null);
    setSearchResult(null);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#070B1A] text-slate-100 overflow-hidden"
      data-testid="lost-found-workspace"
    >
      {/* Top Bar */}
      <header className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-[#0A0F26] border-b border-violet-500/25">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-600 flex items-center justify-center shrink-0">
            <ScanSearch className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
              MAX Universal Object Finder
            </h1>
            <p className="text-[11px] text-slate-300/85 truncate tabular-nums">
              {state.scans.length} Scan{state.scans.length === 1 ? '' : 's'} · {totalDetectedObjects} Objects Indexed · 10 Environments · EN / தமிழ் / Tanglish
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setVoiceMuted((m) => !m)}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
            aria-label={voiceMuted ? 'Unmute voice' : 'Mute voice'}
          >
            {voiceMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            data-testid="lost-found-close-button"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-rose-400/70"
            aria-label="Close MAX Universal Object Finder"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mode Switcher Bar: Universal Finder vs Closed Bag Scanner */}
      <div className="shrink-0 bg-[#080D22] border-b border-violet-500/20 px-3 sm:px-5 py-2">
        <div
          className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto"
          role="tablist"
          aria-label="Object finder modes"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scannerMode === 'universal'}
            onClick={() => setScannerMode('universal')}
            data-testid="finder-mode-universal"
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition ${
              scannerMode === 'universal'
                ? 'bg-gradient-to-r from-violet-600/40 to-fuchsia-600/30 border-fuchsia-300/70 text-white'
                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-violet-400/50 hover:text-white'
            }`}
          >
            <ScanSearch className="w-3.5 h-3.5 text-fuchsia-300" />
            <span>Universal Finder</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scannerMode === 'closed_bag'}
            onClick={() => {
              stopCamera();
              recognitionRef.current?.stop();
              setListening(false);
              setScannerMode('closed_bag');
            }}
            data-testid="finder-mode-closed-bag"
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition ${
              scannerMode === 'closed_bag'
                ? 'bg-gradient-to-r from-cyan-600/35 to-violet-600/35 border-cyan-300/75 text-white shadow-[0_0_16px_rgba(34,211,238,0.2)]'
                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-cyan-400/50 hover:text-white'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5 text-cyan-300" />
            <span>Closed Bag Scanner</span>
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-bold text-amber-200 leading-none">
              AI EST.
            </span>
          </button>
        </div>
      </div>

      {/* Main Dashboard Body */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-4 space-y-4">
          {scannerMode === 'closed_bag' ? (
            <ClosedBagScannerPanel
              languageMode={languageMode}
              voiceMuted={voiceMuted}
              onSpeakText={onSpeakText}
            />
          ) : (
            <>
          {/* Scan & Search Command Dashboard */}
          <section className="rounded-2xl bg-[#0D122C] border border-violet-500/25 p-3.5 sm:p-4 space-y-3.5">
            {/* Where was my item last seen? Search Header */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="universal-finder-search-input"
                  className="text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5 text-fuchsia-300" />
                  <span>Where was my item last seen?</span>
                </label>
                <span className="text-[10px] text-slate-400 hidden sm:inline">
                  English · தமிழ் · Tanglish · Text or Voice
                </span>
              </div>

              <form
                className="flex flex-col sm:flex-row gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSearch();
                }}
              >
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-violet-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="universal-finder-search-input"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder='Ask: "Where was my keys last seen?", "என் சாவி எங்கே?", or "En wallet enga irukku?"'
                    data-testid="lost-found-search-input"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-violet-400/30 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={toggleVoiceSearch}
                    data-testid="lost-found-voice-button"
                    className={`p-2.5 rounded-xl border ${
                      listening
                        ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-violet-400/60'
                    }`}
                    aria-label={listening ? 'Stop voice search' : 'Search by voice'}
                    title="Voice search (English / Tamil / Tanglish)"
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="submit"
                    data-testid="lost-found-search-button"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Find</span>
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_MULTILINGUAL_QUERIES.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => {
                      setSearchQuery(q.query);
                      handleSearch(q.query);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300 hover:border-violet-400/60"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Selectable Scan Environments (10 Places) */}
            <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-100">
                  Select Scan Environment
                  <span className="ml-2 font-normal text-[11px] text-slate-400">
                    {activeEnvironmentOption.description}
                  </span>
                </div>
                <span className="text-[11px] text-cyan-300 font-medium">
                  Active: {resolvedLocationLabel}
                </span>
              </div>

              <div
                className="grid grid-cols-2 sm:grid-cols-5 gap-1.5"
                role="radiogroup"
                aria-label="Scan environment selector"
                data-testid="universal-finder-env-grid"
              >
                {SCAN_ENVIRONMENTS.map((env) => {
                  const Icon = ENVIRONMENT_ICONS[env.id];
                  const active = selectedEnvironment === env.id;
                  return (
                    <button
                      key={env.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setSelectedEnvironment(env.id)}
                      data-testid={`universal-finder-env-${env.id}`}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left text-[11px] font-medium transition ${
                        active
                          ? 'bg-gradient-to-r from-violet-600/35 to-fuchsia-600/25 border-cyan-300/75 text-white shadow-[0_0_16px_rgba(139,92,246,0.22)]'
                          : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-violet-400/50 hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-cyan-300' : 'text-violet-300/80'
                        }`}
                      />
                      <span className="truncate">{env.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Location Input + Scan Any Place Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                {selectedEnvironment === 'custom' ? (
                  <input
                    type="text"
                    value={customLocationLabel}
                    onChange={(e) => setCustomLocationLabel(e.target.value)}
                    placeholder="Enter custom location (e.g., Balcony, Garage, Bike Bag)"
                    aria-label="Custom location name"
                    data-testid="universal-finder-custom-input"
                    maxLength={50}
                    className="w-full sm:max-w-xs px-3 py-2 rounded-xl bg-slate-950 border border-cyan-400/50 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
                  />
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Scan with live camera, system camera, or upload a photo of your <span className="text-slate-200 font-medium">{activeEnvironmentOption.label}</span>.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void startCamera(cameraFacing)}
                    disabled={isScanning}
                    data-testid="lost-found-camera-button"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-xs font-semibold disabled:opacity-45 shadow-[0_0_18px_rgba(168,85,247,0.3)]"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Scan Any Place</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => captureInputRef.current?.click()}
                    disabled={isScanning}
                    data-testid="lost-found-native-capture-button"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-violet-400/50 hover:bg-violet-500/20 text-violet-100 text-xs font-medium disabled:opacity-45"
                    title="Open device system camera directly (works even when live preview camera is blocked)"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Take Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isScanning}
                    data-testid="lost-found-upload-button"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-cyan-400/45 hover:bg-cyan-500/15 text-cyan-200 text-xs font-medium disabled:opacity-45"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Upload Photo</span>
                  </button>
                  <input
                    ref={captureInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleUploadPhoto}
                    className="hidden"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    onChange={handleUploadPhoto}
                    className="hidden"
                  />
                </div>
              </div>
            </div>

            {cameraEnv && !cameraEnv.canAttemptLiveCamera && !cameraErrorDetail && (
              <div
                data-testid="lost-found-iframe-notice"
                className="rounded-xl bg-amber-950/35 border border-amber-400/35 px-3.5 py-2.5 text-xs text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <p className="leading-relaxed">{cameraEnv.message}</p>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => captureInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-medium"
                  >
                    Take Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 text-[11px] font-medium"
                  >
                    Upload Photo
                  </button>
                </div>
              </div>
            )}

            {isScanning && (
              <div className="rounded-xl bg-violet-950/50 border border-violet-400/40 px-3.5 py-2.5 text-xs text-violet-100 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-cyan-300" />
                <span>Analyzing &ldquo;{resolvedLocationLabel}&rdquo; with Gemini Vision and locating visible objects…</span>
              </div>
            )}
            {scanError && (
              <div className="rounded-xl bg-rose-950/45 border border-rose-500/45 px-3.5 py-2 text-xs text-rose-200">
                {scanError}
              </div>
            )}
            {cameraErrorDetail && (
              <div
                data-testid="lost-found-camera-error"
                className="rounded-xl bg-amber-950/45 border border-amber-400/45 p-3 text-xs space-y-2.5"
              >
                <div>
                  <h3 className="font-semibold text-amber-200">{cameraErrorDetail.title}</h3>
                  <p className="text-amber-100/90 leading-relaxed mt-0.5">{cameraErrorDetail.message}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void startCamera(cameraFacing)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-amber-400/50 text-amber-100 hover:bg-amber-500/20 font-medium"
                  >
                    Retry Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => captureInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium"
                  >
                    Take Photo (System Camera)
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/30 font-medium"
                  >
                    Upload Photo
                  </button>
                </div>
              </div>
            )}

            {/* Honest Search Result Card */}
            {searchResult && (
              <div
                data-testid="lost-found-search-result"
                className={`rounded-xl border p-3.5 text-xs space-y-2.5 ${
                  searchResult.hasEvidence
                    ? 'bg-cyan-950/30 border-cyan-400/45'
                    : 'bg-slate-950/85 border-amber-400/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p className="text-slate-100 font-medium leading-relaxed">{searchResult.answer}</p>
                    {!searchResult.hasEvidence && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void startCamera(cameraFacing)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-medium"
                        >
                          <Camera className="w-3 h-3" />
                          <span>Scan Any Place</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/45 text-cyan-100 text-[11px] font-medium"
                        >
                          <ImagePlus className="w-3 h-3" />
                          <span>Upload Photo</span>
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => speakIfEnabled(searchResult.answer)}
                    className="p-1 text-cyan-300 hover:text-cyan-200 shrink-0"
                    aria-label="Speak search answer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {searchResult.matches.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                    {searchResult.matches.slice(0, 8).map((m) => {
                      const conf = CONFIDENCE_STYLES[m.object.confidence];
                      const envLabel = m.scan.environmentType
                        ? getEnvironmentOption(m.scan.environmentType).label
                        : '';
                      return (
                        <button
                          key={m.object.id}
                          type="button"
                          onClick={() => {
                            setSelectedScanId(m.scan.id);
                            setHighlightedObjectId(m.object.id);
                            setShowBoxes(true);
                          }}
                          className="flex gap-2.5 text-left rounded-xl bg-slate-900/90 border border-slate-700 hover:border-cyan-400/75 p-2 text-[11px] transition"
                        >
                          <img
                            src={m.scan.thumbnailDataUrl || m.scan.imageDataUrl}
                            alt={m.object.label}
                            className="w-12 h-12 rounded-lg object-cover bg-slate-950 shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-semibold text-white truncate">{m.object.label}</div>
                            <div className="text-[10px] text-slate-300 truncate">
                              {m.object.roomLabel}
                              {envLabel && envLabel !== m.object.roomLabel ? ` · ${envLabel}` : ''}
                            </div>
                            <div className="text-[10px] text-slate-400 tabular-nums truncate">
                              {new Date(m.scan.scannedAt).toLocaleDateString()} · {formatRelativeScanTime(m.scan.scannedAt)}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <div className="flex-1 h-1 rounded-full bg-slate-800 overflow-hidden">
                                <div className={`h-full rounded-full ${conf.bar} ${conf.width}`} />
                              </div>
                              <span className={`text-[9px] font-medium shrink-0 ${conf.text}`}>
                                {conf.label.replace(' confidence', '')}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Live Camera Viewfinder Modal-in-Panel */}
          {cameraOpen && (
            <section className="rounded-2xl bg-[#0A0F26] border border-fuchsia-400/45 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Live Camera · {resolvedLocationLabel}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void startCamera(cameraFacing === 'environment' ? 'user' : 'environment')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
                  >
                    Flip Camera
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-rose-300"
                  >
                    Cancel
                  </button>
                </div>
              </div>
              <div className="relative rounded-xl overflow-hidden bg-black max-h-[52vh] flex items-center justify-center">
                <video ref={videoRef} playsInline muted className="w-full max-h-[52vh] object-contain" />
              </div>
              <button
                type="button"
                onClick={() => void handleCaptureCameraFrame()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-xs font-semibold"
              >
                Capture &amp; Scan Objects
              </button>
            </section>
          )}

          {/* Main Workspace Grid: Annotated Image Viewer + History */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Annotated Scan Viewer (with Bounding Boxes) */}
            <section className="lg:col-span-2 rounded-2xl bg-[#0D122C] border border-violet-500/25 p-3.5 sm:p-4 space-y-3">
              {!activeScan ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-violet-500/15 border border-violet-400/35 flex items-center justify-center">
                    <ScanSearch className="w-7 h-7 text-violet-300" />
                  </div>
                  <h2 className="text-base font-semibold text-white">No Scans Yet</h2>
                  <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                    MAX never invents object locations without photo evidence. Pick an environment above, tap <strong className="text-slate-200">Scan Any Place</strong> or upload a photo to detect objects with bounding boxes and confidence indicators.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-cyan-300 shrink-0" />
                        <span className="truncate">{activeScan.roomLabel}</span>
                        {activeScan.environmentType &&
                          getEnvironmentOption(activeScan.environmentType).label !== activeScan.roomLabel && (
                            <span className="text-[11px] font-normal text-violet-300 shrink-0">
                              · {getEnvironmentOption(activeScan.environmentType).label}
                            </span>
                          )}
                      </h2>
                      <p className="text-[11px] text-slate-400 flex items-center gap-1.5 tabular-nums">
                        <Clock className="w-3 h-3" />
                        <span>{new Date(activeScan.scannedAt).toLocaleString()}</span>
                        <span>·</span>
                        <span>{formatRelativeScanTime(activeScan.scannedAt)}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBoxes((b) => !b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:border-cyan-400/60"
                    >
                      {showBoxes ? <Eye className="w-3.5 h-3.5 text-cyan-300" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>{showBoxes ? 'Boxes ON' : 'Boxes OFF'}</span>
                    </button>
                  </div>

                  {/* Photo + Percentage-Positioned Bounding Boxes */}
                  <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800">
                    <img
                      src={activeScan.imageDataUrl}
                      alt={`Room scan of ${activeScan.roomLabel}`}
                      className="w-full h-auto block max-h-[54vh] object-contain mx-auto"
                    />
                    {showBoxes &&
                      activeScan.objects.map((obj) => {
                        const style = CONFIDENCE_STYLES[obj.confidence];
                        const isHighlighted = highlightedObjectId === obj.id;
                        const top = `${obj.box.ymin / 10}%`;
                        const left = `${obj.box.xmin / 10}%`;
                        const width = `${Math.max(3, (obj.box.xmax - obj.box.xmin) / 10)}%`;
                        const height = `${Math.max(3, (obj.box.ymax - obj.box.ymin) / 10)}%`;
                        return (
                          <button
                            key={obj.id}
                            type="button"
                            onClick={() => setHighlightedObjectId(isHighlighted ? null : obj.id)}
                            title={`${obj.label}: ${obj.positionHint}`}
                            style={{ top, left, width, height }}
                            className={`absolute border-2 rounded-md transition text-left focus:outline-none ${style.box} ${
                              isHighlighted ? 'ring-2 ring-white z-20' : 'z-10'
                            }`}
                          >
                            <span
                              className={`inline-block text-[9px] sm:text-[10px] font-bold px-1 py-0.5 rounded-br leading-none truncate max-w-full ${style.tag}`}
                            >
                              {obj.label}
                            </span>
                          </button>
                        );
                      })}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{activeScan.summary}</p>

                  {/* Detected Objects List */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeScan.objects.length === 0 ? (
                      <p className="text-xs text-slate-400 col-span-full">No common objects were clearly detected in this frame.</p>
                    ) : (
                      activeScan.objects.map((obj) => {
                        const isHighlighted = highlightedObjectId === obj.id;
                        const conf = CONFIDENCE_STYLES[obj.confidence];
                        return (
                          <button
                            key={obj.id}
                            type="button"
                            onClick={() => {
                              setHighlightedObjectId(obj.id);
                              setShowBoxes(true);
                            }}
                            className={`text-left rounded-xl p-2.5 border transition text-xs space-y-1.5 ${
                              isHighlighted
                                ? 'bg-violet-950/55 border-cyan-300/80'
                                : 'bg-slate-950/80 border-slate-800 hover:border-violet-400/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white truncate">{obj.label}</span>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {obj.category}
                              </span>
                            </div>
                            <p className="text-[11px] text-cyan-200/90 leading-snug">{obj.positionHint}</p>
                            <p className="text-[10px] text-slate-400 truncate">{obj.description}</p>
                            <div className="flex items-center gap-2 pt-0.5">
                              <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                <div className={`h-full rounded-full ${conf.bar} ${conf.width}`} />
                              </div>
                              <span className={`text-[10px] font-medium shrink-0 ${conf.text}`}>
                                {conf.label}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </section>

            {/* Searchable Scan History Sidebar */}
            <aside className="rounded-2xl bg-[#0D122C] border border-violet-500/25 p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <History className="w-4 h-4 text-violet-300" />
                  <span>Scan History</span>
                </h3>
                {state.scans.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="text-[11px] text-rose-300 hover:text-rose-200"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {availableLocations.length > 1 && (
                <select
                  value={historyFilterRoom}
                  onChange={(e) => setHistoryFilterRoom(e.target.value)}
                  aria-label="Filter history by location"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
                >
                  <option value="all">All Places ({state.scans.length})</option>
                  {availableLocations.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              )}

              {filteredScans.length === 0 ? (
                <p className="text-xs text-slate-400">Your scanned places, dates, photos, and detected objects will appear here.</p>
              ) : (
                <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                  {filteredScans.map((scan) => {
                    const isActive = activeScan?.id === scan.id;
                    const envLabel = scan.environmentType
                      ? getEnvironmentOption(scan.environmentType).label
                      : null;
                    return (
                      <div
                        key={scan.id}
                        className={`rounded-xl border p-2 flex gap-2.5 transition ${
                          isActive
                            ? 'bg-violet-950/45 border-violet-400/70'
                            : 'bg-slate-950/80 border-slate-800 hover:border-violet-400/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedScanId(scan.id);
                            setHighlightedObjectId(null);
                          }}
                          className="flex gap-2.5 flex-1 min-w-0 text-left"
                        >
                          <img
                            src={scan.thumbnailDataUrl || scan.imageDataUrl}
                            alt={scan.roomLabel}
                            className="w-14 h-14 rounded-lg object-cover bg-slate-900 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {scan.roomLabel}
                              {envLabel && envLabel !== scan.roomLabel ? (
                                <span className="font-normal text-violet-300"> · {envLabel}</span>
                              ) : null}
                            </p>
                            <p className="text-[10px] text-slate-400 tabular-nums">
                              {scan.objects.length} item{scan.objects.length === 1 ? '' : 's'} · {new Date(scan.scannedAt).toLocaleDateString()} · {formatRelativeScanTime(scan.scannedAt)}
                            </p>
                            <p className="text-[10px] text-cyan-200/80 truncate mt-0.5">
                              {scan.objects.map((o) => o.label).slice(0, 3).join(', ') || 'No items found'}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteScan(scan.id)}
                          aria-label={`Delete scan ${scan.roomLabel}`}
                          className="p-1 self-start text-slate-500 hover:text-rose-300 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
