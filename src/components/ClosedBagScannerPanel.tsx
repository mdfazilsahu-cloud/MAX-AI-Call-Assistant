import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  BookOpen,
  Briefcase,
  Camera,
  Clock,
  Eye,
  Glasses,
  Headphones,
  History,
  ImagePlus,
  Info,
  KeyRound,
  Laptop,
  Layers,
  Milk,
  Package,
  PlugZap,
  Radar,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  Smartphone,
  Trash2,
  Volume2,
  Wallet,
} from 'lucide-react';
import type { LanguageMode } from '../types/robot';
import type {
  ClosedBagContextId,
  ClosedBagEstimateRecord,
  ClosedBagEstimatedItem,
  ClosedBagPersistenceState,
  ClosedBagUncertainty,
  LostFoundQueryLanguage,
} from '../types/lostAndFound';
import {
  CLOSED_BAG_CONTEXTS,
  CLOSED_BAG_COPY,
  formatClosedBagSpeechSummary,
  loadClosedBagState,
  resolveClosedBagLanguage,
  saveClosedBagState,
} from '../services/closedBagUtils';
import {
  classifyCameraError,
  detectCameraEnvironment,
  formatRelativeScanTime,
  type CameraEnvironmentReport,
} from '../services/lostAndFoundUtils';
import {
  parseDataUrl,
  processImageFileForRealityLens,
  resizeCanvasToDataUrl,
  validateVisionImagePayload,
} from '../services/realityLensUtils';
import { scanClosedBagWithGeminiVision } from '../services/lostAndFoundApi';

interface ClosedBagScannerPanelProps {
  languageMode: LanguageMode;
  voiceMuted: boolean;
  onSpeakText: (text: string) => void;
}

type XrayViewMode = 'external' | 'overlay' | 'xray';

const SILHOUETTE_ICONS: Record<
  ClosedBagEstimatedItem['silhouetteType'],
  React.ComponentType<{ className?: string }>
> = {
  phone: Smartphone,
  keys: KeyRound,
  wallet: Wallet,
  charger: PlugZap,
  laptop: Laptop,
  book: BookOpen,
  bottle: Milk,
  earbuds: Headphones,
  glasses: Glasses,
  pouch: Briefcase,
  generic: Package,
};

const UNCERTAINTY_STYLES: Record<
  ClosedBagUncertainty,
  { badge: string; bar: string; ring: string }
> = {
  high: {
    badge: 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200',
    bar: 'bg-gradient-to-r from-cyan-400 to-violet-400',
    ring: 'border-cyan-400/75 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.3)]',
  },
  very_high: {
    badge: 'bg-violet-500/15 border-violet-400/50 text-violet-200',
    bar: 'bg-gradient-to-r from-violet-400 to-fuchsia-400',
    ring: 'border-violet-400/75 text-violet-200 shadow-[0_0_16px_rgba(167,139,250,0.3)]',
  },
  extreme: {
    badge: 'bg-amber-500/15 border-amber-400/50 text-amber-200',
    bar: 'bg-gradient-to-r from-amber-400 to-orange-400',
    ring: 'border-amber-400/75 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.28)]',
  },
};

export const ClosedBagScannerPanel: React.FC<ClosedBagScannerPanelProps> = ({
  languageMode,
  voiceMuted,
  onSpeakText,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [state, setState] = useState<ClosedBagPersistenceState>(() => loadClosedBagState());
  const [selectedLang, setSelectedLang] = useState<LostFoundQueryLanguage>(() =>
    resolveClosedBagLanguage(languageMode),
  );
  const [contextId, setContextId] = useState<ClosedBagContextId>(
    () => state.defaultContextId || 'everyday',
  );
  const [selectedEstimateId, setSelectedEstimateId] = useState<string | null>(
    () => state.estimates[0]?.id ?? null,
  );
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<XrayViewMode>('overlay');
  const [pulseActive, setPulseActive] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  // Camera viewfinder & iframe/permission diagnostics state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraEnv, setCameraEnv] = useState<CameraEnvironmentReport | null>(null);
  const [cameraErrorDetail, setCameraErrorDetail] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const copy = CLOSED_BAG_COPY[selectedLang];

  const activeEstimate: ClosedBagEstimateRecord | null = useMemo(
    () => state.estimates.find((e) => e.id === selectedEstimateId) ?? state.estimates[0] ?? null,
    [state.estimates, selectedEstimateId],
  );

  const speakIfEnabled = useCallback(
    (text: string) => {
      if (!voiceMuted && text.trim()) {
        onSpeakText(text);
      }
    },
    [onSpeakText, voiceMuted],
  );

  const commitState = useCallback(
    (updater: (prev: ClosedBagPersistenceState) => ClosedBagPersistenceState) => {
      setState((prev) => {
        const next = updater(prev);
        saveClosedBagState(next);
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

  useEffect(() => {
    setCameraEnv(detectCameraEnvironment());
    return () => stopCamera();
  }, [stopCamera]);

  const attachStream = useCallback((stream: MediaStream, facing: 'environment' | 'user') => {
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
      const env = detectCameraEnvironment();
      setCameraEnv(env);
      if (!env.canAttemptLiveCamera) {
        setCameraErrorDetail({
          title:
            env.reason === 'iframe_policy_blocked'
              ? 'Preview Iframe Blocked Camera'
              : env.reason === 'insecure_context'
                ? 'HTTPS Required for Live Camera'
                : 'Live Camera Unavailable',
          message:
            env.message ||
            'Use Take Photo (system camera) or Upload Bag Photo below.',
        });
        return;
      }

      try {
        stopCamera();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        attachStream(stream, facing);
      } catch (err) {
        const classified = classifyCameraError(err, env.isInIframe, env.policyAllowsCamera);
        if (classified.shouldRetryRelaxed) {
          try {
            const fallback = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            attachStream(fallback, facing);
            return;
          } catch (retryErr) {
            const retryInfo = classifyCameraError(retryErr, env.isInIframe, env.policyAllowsCamera);
            setCameraErrorDetail({ title: retryInfo.title, message: retryInfo.message });
            return;
          }
        }
        setCameraErrorDetail({ title: classified.title, message: classified.message });
      }
    },
    [cameraFacing, stopCamera, attachStream],
  );

  const runEstimation = useCallback(
    async (payload: {
      fullDataUrl: string;
      thumbnailDataUrl: string;
      mimeType: string;
      base64: string;
    }) => {
      setIsScanning(true);
      setScanError(null);
      setSelectedItemId(null);
      setPulseActive(true);
      try {
        const estimate = await scanClosedBagWithGeminiVision({
          mimeType: payload.mimeType,
          imageBase64: payload.base64,
          imageDataUrl: payload.fullDataUrl,
          thumbnailDataUrl: payload.thumbnailDataUrl,
          contextId,
          language: selectedLang,
        });
        commitState((prev) => ({
          ...prev,
          defaultContextId: contextId,
          estimates: [estimate, ...prev.estimates].slice(0, 12),
        }));
        setSelectedEstimateId(estimate.id);
        setViewMode('overlay');
        if (estimate.estimatedItems[0]) {
          setSelectedItemId(estimate.estimatedItems[0].id);
        }
        speakIfEnabled(formatClosedBagSpeechSummary(estimate, selectedLang));
      } catch (err) {
        setScanError(
          err instanceof Error
            ? err.message
            : 'Could not complete closed-bag AI estimation. Please try again.',
        );
      } finally {
        setIsScanning(false);
      }
    },
    [contextId, selectedLang, commitState, speakIfEnabled],
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);
    setCameraErrorDetail(null);
    try {
      const processed = await processImageFileForRealityLens(file);
      await runEstimation(processed);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not read the selected bag photo.');
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraErrorDetail({
        title: 'Camera Warming Up',
        message: 'Camera stream is not ready yet. Wait a moment and capture again.',
      });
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
      await runEstimation({
        fullDataUrl,
        thumbnailDataUrl,
        mimeType: parsed.mimeType,
        base64: parsed.base64,
      });
    } catch (err) {
      setCameraErrorDetail({
        title: 'Capture Failed',
        message: err instanceof Error ? err.message : 'Could not capture frame.',
      });
    }
  };

  const handleDeleteEstimate = (id: string) => {
    commitState((prev) => ({
      ...prev,
      estimates: prev.estimates.filter((e) => e.id !== id),
    }));
    if (selectedEstimateId === id) {
      setSelectedEstimateId(null);
      setSelectedItemId(null);
    }
  };

  const handleClearAll = () => {
    commitState((prev) => ({ ...prev, estimates: [] }));
    setSelectedEstimateId(null);
    setSelectedItemId(null);
  };

  const getContextLabel = (id: ClosedBagContextId) => {
    const ctx = CLOSED_BAG_CONTEXTS.find((c) => c.id === id) ?? CLOSED_BAG_CONTEXTS[0];
    return selectedLang === 'tamil' ? ctx.labelTa : selectedLang === 'tanglish' ? ctx.labelTanglish : ctx.label;
  };

  return (
    <div className="space-y-4" data-testid="closed-bag-scanner-panel">
      {/* Honesty / Physics Limitation Banner */}
      <section
        data-testid="closed-bag-disclaimer-banner"
        className="rounded-2xl bg-gradient-to-r from-[#1A0E33] via-[#121633] to-[#0A2233] border border-amber-400/45 p-3.5 sm:p-4 space-y-2.5 shadow-[0_0_24px_rgba(245,158,11,0.08)]"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/45 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldAlert className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs sm:text-sm font-bold text-amber-200">{copy.bannerTitle}</h2>
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/40 text-[10px] font-semibold tracking-wider text-cyan-200">
                  {copy.notRealXray}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-200/90 leading-relaxed">
                {copy.bannerBody}
              </p>
              <p className="text-[11px] text-cyan-200/85 flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-cyan-300" />
                <span>{copy.hardwareNote}</span>
              </p>
            </div>
          </div>

          {/* Language Toggle */}
          <div
            className="inline-flex items-center rounded-xl bg-slate-950/90 border border-violet-400/35 p-0.5 shrink-0 self-start"
            role="group"
            aria-label="Closed Bag Scanner language"
            data-testid="closed-bag-language-toggle"
          >
            {(
              [
                { id: 'english', label: 'EN' },
                { id: 'tamil', label: 'தமிழ்' },
                { id: 'tanglish', label: 'Tanglish' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedLang(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                  selectedLang === opt.id
                    ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Command Controls: Context + Camera / Upload */}
      <section className="rounded-2xl bg-[#0D122C] border border-cyan-400/25 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4 text-cyan-300 shrink-0" />
            <span className="text-xs font-semibold text-white">{copy.selectContext}</span>
          </div>
          <span className="text-[10px] tracking-widest uppercase text-cyan-300/80 font-mono">
            {copy.simLabel}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
          {CLOSED_BAG_CONTEXTS.map((ctx) => {
            const active = contextId === ctx.id;
            const label =
              selectedLang === 'tamil' ? ctx.labelTa : selectedLang === 'tanglish' ? ctx.labelTanglish : ctx.label;
            return (
              <button
                key={ctx.id}
                type="button"
                onClick={() => setContextId(ctx.id)}
                data-testid={`closed-bag-context-${ctx.id}`}
                className={`px-2.5 py-2 rounded-xl border text-[11px] font-medium truncate transition ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500/25 to-violet-600/30 border-cyan-300/80 text-white shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                    : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-cyan-400/45 hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-slate-800/80">
          <p className="text-[11px] text-slate-400">{copy.subtitle}</p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void startCamera(cameraFacing)}
              disabled={isScanning}
              data-testid="closed-bag-camera-button"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-600 via-violet-600 to-fuchsia-600 hover:brightness-110 text-white text-xs font-semibold disabled:opacity-45 shadow-[0_0_18px_rgba(34,211,238,0.28)]"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{copy.scanCameraBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => captureInputRef.current?.click()}
              disabled={isScanning}
              data-testid="closed-bag-native-capture-button"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-violet-400/50 hover:bg-violet-500/20 text-violet-100 text-xs font-medium disabled:opacity-45"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{copy.takePhotoBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isScanning}
              data-testid="closed-bag-upload-button"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-cyan-400/50 hover:bg-cyan-500/15 text-cyan-200 text-xs font-medium disabled:opacity-45"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{copy.uploadBtn}</span>
            </button>
            <input
              ref={captureInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>

        {cameraEnv && !cameraEnv.canAttemptLiveCamera && !cameraErrorDetail && (
          <div className="rounded-xl bg-amber-950/35 border border-amber-400/35 px-3 py-2 text-[11px] text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>{cameraEnv.message}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => captureInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-violet-600 text-white font-medium"
              >
                {copy.takePhotoBtn}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/45 text-cyan-100 font-medium"
              >
                {copy.uploadBtn}
              </button>
            </div>
          </div>
        )}

        {isScanning && (
          <div className="rounded-xl bg-cyan-950/45 border border-cyan-400/45 px-3.5 py-2.5 text-xs text-cyan-100 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-300 shrink-0" />
            <span>{copy.scanningLabel}</span>
          </div>
        )}

        {scanError && (
          <div className="rounded-xl bg-rose-950/45 border border-rose-500/45 px-3.5 py-2 text-xs text-rose-200">
            {scanError}
          </div>
        )}

        {cameraErrorDetail && (
          <div className="rounded-xl bg-amber-950/45 border border-amber-400/45 p-3 text-xs space-y-2">
            <div>
              <h3 className="font-semibold text-amber-200">{cameraErrorDetail.title}</h3>
              <p className="text-amber-100/90 mt-0.5">{cameraErrorDetail.message}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void startCamera(cameraFacing)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-amber-400/50 text-amber-100 font-medium"
              >
                Retry Camera
              </button>
              <button
                type="button"
                onClick={() => captureInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-medium"
              >
                {copy.takePhotoBtn}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 font-medium"
              >
                {copy.uploadBtn}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Live Camera Viewfinder with X-Ray HUD Reticle */}
      {cameraOpen && (
        <section className="rounded-2xl bg-[#060B1E] border border-cyan-400/55 p-3 space-y-2.5 shadow-[0_0_28px_rgba(34,211,238,0.18)]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-cyan-200 flex items-center gap-1.5">
              <ScanLine className="w-4 h-4" />
              <span>{copy.modeName} · {getContextLabel(contextId)}</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void startCamera(cameraFacing === 'environment' ? 'user' : 'environment')}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
              >
                {copy.flipCamera}
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-rose-300"
              >
                {copy.cancel}
              </button>
            </div>
          </div>
          <div className="relative rounded-xl overflow-hidden bg-black max-h-[52vh] flex items-center justify-center">
            <video ref={videoRef} playsInline muted className="w-full max-h-[52vh] object-contain" />
            <div className="pointer-events-none absolute inset-0 border border-cyan-400/30">
              <div className="xray-scan-line absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_16px_4px_rgba(34,211,238,0.65)]" />
              <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-slate-950/80 border border-cyan-400/45 text-[10px] font-mono text-cyan-200">
                {copy.simLabel} · {copy.notRealXray}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCaptureFrame()}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 text-white text-xs font-semibold"
          >
            {copy.captureAnalyzeBtn}
          </button>
        </section>
      )}

      {/* Main Grid: Futuristic X-Ray Bag Visualizer + Estimated Items & History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Simulated X-Ray Bag Chamber */}
        <section className="lg:col-span-2 rounded-2xl bg-[#090E24] border border-cyan-400/30 p-3.5 sm:p-4 space-y-3.5">
          {/* Layer Mode Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-xl bg-slate-950 border border-slate-800 p-0.5">
              {(
                [
                  { id: 'external', label: copy.viewExternal, icon: Eye },
                  { id: 'overlay', label: copy.viewOverlay, icon: Layers },
                  { id: 'xray', label: copy.viewXray, icon: ScanLine },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    data-testid={`closed-bag-view-${m.id}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition ${
                      active
                        ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-100'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPulseActive((p) => !p)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition ${
                  pulseActive
                    ? 'bg-violet-600/25 border-violet-400/55 text-violet-100'
                    : 'bg-slate-950 border-slate-700 text-slate-400'
                }`}
              >
                <Radar className={`w-3.5 h-3.5 ${pulseActive ? 'animate-spin' : ''}`} style={pulseActive ? { animationDuration: '4s' } : undefined} />
                <span>{copy.replaySweep}</span>
              </button>
              {activeEstimate && (
                <button
                  type="button"
                  onClick={() => speakIfEnabled(formatClosedBagSpeechSummary(activeEstimate, selectedLang))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-cyan-200 hover:border-cyan-400/55"
                  aria-label={copy.readAloud}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Holographic Chamber */}
          <div
            className="relative rounded-2xl overflow-hidden border border-cyan-400/35 bg-[#04091A] min-h-[340px] sm:min-h-[410px] flex items-center justify-center"
            data-testid="closed-bag-xray-stage"
          >
            {/* Blueprint Grid Background */}
            <div
              className={`absolute inset-0 pointer-events-none opacity-35 ${pulseActive ? 'xray-grid-drift' : ''}`}
              style={{
                backgroundImage:
                  'linear-gradient(rgba(34,211,238,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(139,92,246,0.14) 1px, transparent 1px)',
                backgroundSize: '36px 36px',
              }}
            />

            {/* Corner HUD Brackets */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 w-5 h-5 border-t-2 border-l-2 border-cyan-400/80 rounded-tl" />
            <div className="pointer-events-none absolute top-2.5 right-2.5 w-5 h-5 border-t-2 border-r-2 border-cyan-400/80 rounded-tr" />
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 w-5 h-5 border-b-2 border-l-2 border-violet-400/80 rounded-bl" />
            <div className="pointer-events-none absolute bottom-2.5 right-2.5 w-5 h-5 border-b-2 border-r-2 border-violet-400/80 rounded-br" />

            {/* Background Photo (in External / Overlay modes) */}
            {activeEstimate && viewMode !== 'xray' && (
              <img
                src={activeEstimate.imageDataUrl}
                alt={`${activeEstimate.bagType} exterior`}
                className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ${
                  viewMode === 'overlay' ? 'opacity-40 saturate-50 hue-rotate-180 contrast-110' : 'opacity-100'
                }`}
              />
            )}

            {/* Simulated Internal Bag SVG Cutaway + Interactive Nodes */}
            {viewMode !== 'external' && (
              <div className="relative z-10 w-[260px] sm:w-[300px] aspect-[3/4] mx-auto my-6">
                {/* Rotating subtle radar ring when scanning */}
                {(isScanning || pulseActive) && (
                  <div className="xray-radar-sweep pointer-events-none absolute -inset-4 rounded-full border border-dashed border-cyan-400/20" />
                )}

                {/* Bag Silhouette Cutaway SVG */}
                <svg
                  viewBox="0 0 300 400"
                  className="w-full h-full drop-shadow-[0_0_24px_rgba(34,211,238,0.28)]"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="xrayBagFill" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="rgba(6, 182, 212, 0.22)" />
                      <stop offset="50%" stopColor="rgba(15, 23, 42, 0.58)" />
                      <stop offset="100%" stopColor="rgba(139, 92, 246, 0.24)" />
                    </linearGradient>
                  </defs>
                  {/* Top Handle */}
                  <path
                    d="M115 58 C115 24, 185 24, 185 58"
                    fill="none"
                    stroke="rgba(34,211,238,0.8)"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                  {/* Left Side Pocket */}
                  <rect
                    x="18"
                    y="195"
                    width="34"
                    height="120"
                    rx="14"
                    fill="rgba(34,211,238,0.12)"
                    stroke="rgba(34,211,238,0.55)"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                  {/* Right Side Pocket */}
                  <rect
                    x="248"
                    y="195"
                    width="34"
                    height="120"
                    rx="14"
                    fill="rgba(34,211,238,0.12)"
                    stroke="rgba(34,211,238,0.55)"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                  {/* Main Body */}
                  <path
                    d="M52 130 C52 72, 92 52, 150 52 C208 52, 248 72, 248 130 L248 338 C248 362, 228 378, 200 378 L100 378 C72 378, 52 362, 52 338 Z"
                    fill="url(#xrayBagFill)"
                    stroke="rgba(34,211,238,0.85)"
                    strokeWidth="2.5"
                  />
                  {/* Internal Top Pocket Dashed Guide */}
                  <path
                    d="M78 112 C95 82, 205 82, 222 112"
                    fill="none"
                    stroke="rgba(167,139,250,0.6)"
                    strokeWidth="1.8"
                    strokeDasharray="5 4"
                  />
                  {/* Internal Front Pocket Guide */}
                  <rect
                    x="74"
                    y="238"
                    width="152"
                    height="108"
                    rx="20"
                    fill="rgba(139,92,246,0.1)"
                    stroke="rgba(167,139,250,0.58)"
                    strokeWidth="1.8"
                    strokeDasharray="5 5"
                  />
                  {/* Zipper Seam */}
                  <line
                    x1="84"
                    y1="252"
                    x2="216"
                    y2="252"
                    stroke="rgba(34,211,238,0.55)"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                </svg>

                {/* Estimated Item Holographic Nodes */}
                {activeEstimate ? (
                  activeEstimate.estimatedItems.map((item) => {
                    const Icon = SILHOUETTE_ICONS[item.silhouetteType];
                    const style = UNCERTAINTY_STYLES[item.uncertainty];
                    const selected = selectedItemId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedItemId(selected ? null : item.id)}
                        style={{
                          left: `${item.region.x}%`,
                          top: `${item.region.y}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        title={`${item.name} · ~${item.probability}% est.`}
                        className={`absolute flex flex-col items-center justify-center rounded-xl border bg-slate-950/85 px-2 py-1.5 transition cursor-pointer ${
                          selected
                            ? `${style.ring} ring-2 ring-white scale-110 z-30`
                            : `${style.ring} opacity-90 hover:opacity-100 z-20`
                        }`}
                      >
                        <div className="relative flex items-center gap-1">
                          <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                          <span className="text-[10px] font-bold tabular-nums">{item.probability}%</span>
                          {pulseActive && (
                            <span className="xray-node-pulse pointer-events-none absolute -inset-1.5 rounded-lg border border-cyan-300/35" />
                          )}
                        </div>
                        <span className="text-[9px] text-slate-200 max-w-[74px] truncate leading-tight mt-0.5">
                          {item.name}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 space-y-2 pointer-events-none">
                    <Backpack className="w-10 h-10 text-cyan-300/80" />
                    <p className="text-xs font-semibold text-white">{copy.emptyTitle}</p>
                    <p className="text-[10px] text-slate-300/80 leading-relaxed">
                      {copy.emptyBody}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Animated X-Ray Laser Scanline */}
            {(pulseActive || isScanning) && (
              <div className="xray-scan-line pointer-events-none absolute left-0 right-0 z-30">
                <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_20px_5px_rgba(34,211,238,0.65)]" />
                <div className="h-8 w-full bg-gradient-to-b from-cyan-400/20 to-transparent -mt-[1px]" />
              </div>
            )}

            {/* Prominent Non-X-Ray Watermark */}
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-full bg-slate-950/88 border border-amber-400/55 text-[10px] font-bold tracking-wider text-amber-200 whitespace-nowrap shadow-lg">
              {copy.simLabel} · {copy.notRealXray}
            </div>
            <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 z-40 flex items-center justify-between gap-2 text-[10px] font-mono text-cyan-200/80">
              <span className="truncate">
                {activeEstimate
                  ? `${activeEstimate.bagType} · ${getContextLabel(activeEstimate.contextId)}`
                  : `MODE: SIMULATION · ${getContextLabel(contextId)}`}
              </span>
              <span className="shrink-0 text-amber-200/90">RGB ≠ X-RAY</span>
            </div>
          </div>

          {/* Active Scan Summary & Observed External Cues */}
          {activeEstimate && (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-white">
                    {activeEstimate.bagType}
                    <span className="ml-2 font-normal text-slate-400">
                      · {activeEstimate.bagColorMaterial}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 flex items-center gap-1 tabular-nums">
                    <Clock className="w-3 h-3" />
                    {new Date(activeEstimate.scannedAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{activeEstimate.summary}</p>
              </div>

              {/* Strictly Observed Exterior Cues */}
              <div className="rounded-xl bg-emerald-950/20 border border-emerald-400/30 p-3 space-y-1.5">
                <h3 className="text-[11px] font-semibold text-emerald-200 uppercase tracking-wide">
                  {copy.externalCuesTitle}
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-200">
                  {activeEstimate.externalObservations.map((obs, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1.5" />
                      <span>{obs}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Estimated Contents Grid (Probability + Uncertainty) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-cyan-100 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                    <span>{copy.estimatedItemsTitle}</span>
                  </h3>
                  <span className="text-[10px] text-amber-200/85">
                    {copy.disclaimerShort}
                  </span>
                </div>

                {activeEstimate.estimatedItems.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No plausible items could be estimated from the visible exterior cues.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeEstimate.estimatedItems.map((item) => {
                      const Icon = SILHOUETTE_ICONS[item.silhouetteType];
                      const style = UNCERTAINTY_STYLES[item.uncertainty];
                      const selected = selectedItemId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelectedItemId(item.id);
                            if (viewMode === 'external') setViewMode('overlay');
                          }}
                          className={`text-left rounded-xl p-3 border transition space-y-2 ${
                            selected
                              ? 'bg-violet-950/55 border-cyan-300/80 shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                              : 'bg-slate-950/85 border-slate-800 hover:border-cyan-400/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-7 h-7 rounded-lg bg-cyan-500/12 border border-cyan-400/35 flex items-center justify-center shrink-0">
                                <Icon className="w-3.5 h-3.5 text-cyan-200" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {item.name}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {copy.zoneLabels[item.zone]} · {item.category}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`px-1.5 py-0.5 rounded-md border text-[9px] font-semibold shrink-0 ${style.badge}`}
                            >
                              {copy.uncertaintyLabel}: {copy.uncertaintyLabels[item.uncertainty]}
                            </span>
                          </div>

                          {/* Probability Bar */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-slate-400">{copy.probabilityLabel}</span>
                              <span className="font-bold text-cyan-200 tabular-nums">
                                ~{item.probability}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${style.bar}`}
                                style={{ width: `${item.probability}%` }}
                              />
                            </div>
                          </div>

                          <div className="space-y-0.5 text-[10px] leading-snug">
                            <p className="text-slate-300">
                              <span className="text-slate-500">{copy.cueLabel}:</span> {item.externalCue}
                            </p>
                            <p className="text-amber-200/85">
                              <span className="text-amber-300/75">{copy.reasonLabel}:</span> {item.uncertaintyReason}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Estimation History Sidebar */}
        <aside className="rounded-2xl bg-[#0D122C] border border-violet-500/25 p-3.5 sm:p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <History className="w-4 h-4 text-cyan-300" />
              <span>{copy.historyTitle}</span>
            </h3>
            {state.estimates.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="text-[11px] text-rose-300 hover:text-rose-200"
              >
                {copy.clearAll}
              </button>
            )}
          </div>

          {state.estimates.length === 0 ? (
            <p className="text-xs text-slate-400 leading-relaxed">{copy.noHistory}</p>
          ) : (
            <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
              {state.estimates.map((est) => {
                const isActive = activeEstimate?.id === est.id;
                return (
                  <div
                    key={est.id}
                    className={`rounded-xl border p-2 flex gap-2.5 transition ${
                      isActive
                        ? 'bg-cyan-950/35 border-cyan-400/70'
                        : 'bg-slate-950/80 border-slate-800 hover:border-cyan-400/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEstimateId(est.id);
                        setSelectedItemId(est.estimatedItems[0]?.id ?? null);
                      }}
                      className="flex gap-2.5 flex-1 min-w-0 text-left"
                    >
                      <img
                        src={est.thumbnailDataUrl || est.imageDataUrl}
                        alt={est.bagType}
                        className="w-12 h-12 rounded-lg object-cover bg-slate-900 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white truncate">{est.bagType}</p>
                        <p className="text-[10px] text-slate-400 tabular-nums">
                          {est.estimatedItems.length} est. · {formatRelativeScanTime(est.scannedAt)}
                        </p>
                        <p className="text-[10px] text-amber-200/80 truncate mt-0.5">
                          AI estimate · {getContextLabel(est.contextId)}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEstimate(est.id)}
                      aria-label={`Delete estimate ${est.bagType}`}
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
    </div>
  );
};
