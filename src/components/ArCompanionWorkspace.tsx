import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Hand,
  Loader2,
  Mic,
  MicOff,
  Move,
  RotateCcw,
  RotateCw,
  Send,
  ShieldAlert,
  Smile,
  Sparkles,
  Square,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { sendChatMessage, ApiError } from '../services/api';
import { detectArCapabilities, getArModeBadgeLabel } from '../services/arCapabilities';
import {
  classifyCameraError,
  detectCameraEnvironment,
} from '../services/lostAndFoundUtils';
import { MaxVoiceInput } from '../services/voiceInput';
import { ArCompanionEngine } from '../three/ArCompanionEngine';
import type {
  ArCapabilities,
  ArChatTurn,
  ArGestureMode,
  ArModeKind,
  ArPlacementSnapshot,
  ArRobotAction,
} from '../types/arCompanion';
import type {
  ChatMessage,
  LanguageMode,
  PersonalityMode,
  RobotEmotion,
} from '../types/robot';

interface ArCompanionWorkspaceProps {
  open: boolean;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  isSpeaking: boolean;
  speechLevel: number;
  speechRoundness: number;
  onClose: () => void;
  onLanguageModeChange?: (mode: LanguageMode) => void;
  onSpeakText: (
    text: string,
    language: Exclude<LanguageMode, 'auto'>,
    options?: { onEnded?: () => void },
  ) => void;
  onStopSpeaking: () => void;
}

const ACTION_OPTIONS: Array<{ id: ArRobotAction; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'wave', label: 'Wave' },
  { id: 'walk', label: 'Walk' },
  { id: 'think', label: 'Think' },
  { id: 'happy', label: 'Happy' },
];

const LANG_OPTIONS: Array<{ id: LanguageMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'english', label: 'EN' },
  { id: 'tamil', label: 'தமிழ்' },
  { id: 'tanglish', label: 'Tanglish' },
];

const TAP_REACTIONS: Record<Exclude<LanguageMode, 'auto'>, string> = {
  english: 'Hey! I am right here with you. Tap Talk and ask me anything.',
  tamil: 'வணக்கம்! நான் உங்கள் அருகிலேயே இருக்கிறேன். Talk பொத்தானை அழுத்தி என்னிடம் பேசுங்கள்.',
  tanglish: 'Hey! Naan inga un koodave irukken. Talk button press panni edhavadhu kelu!',
};

export const ArCompanionWorkspace: React.FC<ArCompanionWorkspaceProps> = ({
  open,
  languageMode,
  personalityMode,
  isSpeaking,
  speechLevel,
  speechRoundness,
  onClose,
  onLanguageModeChange,
  onSpeakText,
  onStopSpeaking,
}) => {
  const overlayRootRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<ArCompanionEngine | null>(null);
  const voiceRef = useRef<MaxVoiceInput | null>(null);
  const actionTimeoutRef = useRef<number | null>(null);

  const [capabilities, setCapabilities] = useState<ArCapabilities | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [activeMode, setActiveMode] = useState<ArModeKind | null>(null);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraError, setCameraError] = useState<{
    title: string;
    message: string;
    isIframeRestriction: boolean;
  } | null>(null);
  const [xrFallbackNotice, setXrFallbackNotice] = useState<string | null>(null);

  const [placement, setPlacement] = useState<ArPlacementSnapshot>({
    x: 0,
    z: 0,
    rotationY: 0,
    scale: 1,
    surfaceDetected: false,
    isAnchored: false,
    trackingState: 'initializing',
  });

  const [robotAction, setRobotAction] = useState<ArRobotAction>('idle');
  const [robotEmotion, setRobotEmotion] = useState<RobotEmotion>('neutral');
  const [gestureMode, setGestureMode] = useState<ArGestureMode>('move');
  const [controlsExpanded, setControlsExpanded] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [localLang, setLocalLang] = useState<LanguageMode>(languageMode);

  // Conversation state (wired to real MAX /api/chat backend)
  const [turns, setTurns] = useState<ArChatTurn[]>([]);
  const [textInput, setTextInput] = useState('');
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'listening' | 'transcribing'>('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Mutable refs so Three.js render loop reads live state without tearing down WebGL
  const emotionRef = useRef<RobotEmotion>(robotEmotion);
  const actionRef = useRef<ArRobotAction>(robotAction);
  const speakingRef = useRef(isSpeaking);
  const speechLevelRef = useRef(speechLevel);
  const speechRoundnessRef = useRef(speechRoundness);
  const gestureModeRef = useRef<ArGestureMode>(gestureMode);
  const handsFreeRef = useRef(handsFree);
  const activeModeRef = useRef<ArModeKind | null>(activeMode);
  const turnsRef = useRef<ArChatTurn[]>(turns);

  emotionRef.current = robotEmotion;
  actionRef.current = robotAction;
  speakingRef.current = isSpeaking;
  speechLevelRef.current = speechLevel;
  speechRoundnessRef.current = speechRoundness;
  gestureModeRef.current = gestureMode;
  handsFreeRef.current = handsFree;
  activeModeRef.current = activeMode;
  turnsRef.current = turns;

  useEffect(() => {
    setLocalLang(languageMode);
  }, [languageMode]);

  const stopCameraStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const disposeEngine = useCallback(() => {
    if (engineRef.current) {
      engineRef.current.dispose();
      engineRef.current = null;
    }
  }, []);

  const clearActionTimer = useCallback(() => {
    if (actionTimeoutRef.current !== null) {
      window.clearTimeout(actionTimeoutRef.current);
      actionTimeoutRef.current = null;
    }
  }, []);

  const triggerTemporaryAction = useCallback(
    (action: ArRobotAction, emotion: RobotEmotion, durationMs = 2600) => {
      clearActionTimer();
      setRobotAction(action);
      setRobotEmotion(emotion);
      if (durationMs > 0) {
        actionTimeoutRef.current = window.setTimeout(() => {
          setRobotAction((curr) => (curr === action ? 'idle' : curr));
          actionTimeoutRef.current = null;
        }, durationMs);
      }
    },
    [clearActionTimer],
  );

  // Detect capabilities each time workspace opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDetecting(true);
    setCameraError(null);
    setXrFallbackNotice(null);
    setChatError(null);

    void detectArCapabilities().then((caps) => {
      if (!cancelled) {
        setCapabilities(caps);
        setDetecting(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open]);

  // Clean up camera, WebGL, WebXR, voice, and timers on close/unmount
  useEffect(() => {
    if (!open) {
      voiceRef.current?.stop();
      setVoiceStatus('idle');
      setInterimTranscript('');
      clearActionTimer();
      disposeEngine();
      stopCameraStream();
      setActiveMode(null);
      setControlsExpanded(false);
    }
    return () => {
      voiceRef.current?.stop();
      clearActionTimer();
      disposeEngine();
      stopCameraStream();
    };
  }, [open, clearActionTimer, disposeEngine, stopCameraStream]);

  // Keep reference to voice trigger for hands-free loop
  const startListeningRef = useRef<() => void>(() => {});

  const sendToMaxAi = useCallback(
    async (rawText: string) => {
      const prompt = rawText.trim();
      if (!prompt || isSending) return;

      setChatError(null);
      setInterimTranscript('');
      onStopSpeaking();

      const userTurn: ArChatTurn = {
        id: `ar-user-${Date.now()}`,
        role: 'user',
        text: prompt,
        timestamp: Date.now(),
      };
      setTurns((prev) => [...prev.slice(-11), userTurn]);
      setIsSending(true);
      clearActionTimer();
      setRobotAction('think');
      setRobotEmotion('thinking');

      try {
        const history: ChatMessage[] = turnsRef.current.slice(-8).map((t) => ({
          id: t.id,
          role: t.role,
          text: t.text,
          emotion: t.emotion || 'neutral',
          timestamp: t.timestamp,
        }));

        const data = await sendChatMessage(prompt, history, localLang, {
          personalityMode,
        });

        const replyLang: Exclude<LanguageMode, 'auto'> =
          data.detectedLanguage || (localLang === 'auto' ? 'english' : localLang);
        const replyEmotion: RobotEmotion = data.emotion || 'happy';

        const maxTurn: ArChatTurn = {
          id: `ar-max-${Date.now()}`,
          role: 'assistant',
          text: data.reply,
          detectedLanguage: replyLang,
          emotion: replyEmotion,
          source: data.source || 'gemini',
          timestamp: Date.now(),
        };
        setTurns((prev) => [...prev.slice(-11), maxTurn]);
        setRobotEmotion(replyEmotion);
        setRobotAction('talk');

        onSpeakText(data.speechText || data.reply, replyLang, {
          onEnded: () => {
            setRobotAction((curr) => (curr === 'talk' ? 'idle' : curr));
            if (handsFreeRef.current && activeModeRef.current) {
              window.setTimeout(() => {
                if (handsFreeRef.current && activeModeRef.current) {
                  startListeningRef.current();
                }
              }, 350);
            }
          },
        });
      } catch (err) {
        setRobotAction('idle');
        setRobotEmotion('confused');
        if (err instanceof ApiError) {
          if (err.status === 429 || err.code === 'QUOTA_EXCEEDED') {
            setChatError(
              err.retryAfterSeconds
                ? `AI quota limit reached. Please retry in ~${err.retryAfterSeconds}s.`
                : 'AI quota limit reached right now. Please try again shortly.',
            );
          } else {
            setChatError(err.message || 'Could not reach MAX AI backend.');
          }
        } else if (err instanceof Error) {
          setChatError(`Network error: ${err.message}`);
        } else {
          setChatError('Unable to reach MAX AI right now. Check your connection and retry.');
        }
      } finally {
        setIsSending(false);
      }
    },
    [clearActionTimer, isSending, localLang, onSpeakText, onStopSpeaking, personalityMode],
  );

  const handleToggleVoice = useCallback(() => {
    setChatError(null);
    if (!voiceRef.current) {
      voiceRef.current = new MaxVoiceInput();
    }
    if (voiceRef.current.isActive()) {
      voiceRef.current.stop();
      setVoiceStatus('idle');
      setInterimTranscript('');
      return;
    }

    onStopSpeaking();
    setRobotEmotion('neutral');
    void voiceRef.current.start(localLang, {
      onInterim: (text) => setInterimTranscript(text),
      onFinal: (finalText) => {
        setInterimTranscript('');
        setVoiceStatus('idle');
        if (finalText.trim()) {
          void sendToMaxAi(finalText);
        }
      },
      onStatusChange: (status) => {
        setVoiceStatus(status);
        if (status === 'listening') {
          setRobotAction('idle');
          setRobotEmotion('surprised');
        }
      },
      onError: (msg) => {
        setVoiceStatus('idle');
        setInterimTranscript('');
        setChatError(msg);
        setRobotEmotion('confused');
      },
    });
  }, [localLang, onStopSpeaking, sendToMaxAi]);

  startListeningRef.current = handleToggleVoice;

  const startLiveCamera = useCallback(async (): Promise<boolean> => {
    const envReport = detectCameraEnvironment();
    if (!envReport.canAttemptLiveCamera) {
      setCameraError({
        title:
          envReport.reason === 'iframe_policy_blocked'
            ? 'Preview Iframe Blocked Camera'
            : envReport.reason === 'insecure_context'
              ? 'HTTPS Required for Camera'
              : 'Camera Unavailable',
        message: envReport.message || 'Live camera is unavailable in this browser.',
        isIframeRestriction: envReport.isInIframe && envReport.reason === 'iframe_policy_blocked',
      });
      return false;
    }

    setStartingCamera(true);
    setCameraError(null);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (firstErr) {
        const classified = classifyCameraError(
          firstErr,
          envReport.isInIframe,
          envReport.policyAllowsCamera,
        );
        if (classified.shouldRetryRelaxed) {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw firstErr;
        }
      }

      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      return true;
    } catch (err) {
      const classified = classifyCameraError(
        err,
        envReport.isInIframe,
        envReport.policyAllowsCamera,
      );
      setCameraError({
        title: classified.title,
        message: classified.message,
        isIframeRestriction: classified.isIframeRestriction,
      });
      return false;
    } finally {
      setStartingCamera(false);
    }
  }, []);

  const enterMode = useCallback(
    async (requestedMode: ArModeKind) => {
      disposeEngine();
      stopCameraStream();
      setCameraError(null);
      setXrFallbackNotice(null);
      setChatError(null);

      if (requestedMode === 'camera_overlay') {
        const ok = await startLiveCamera();
        if (!ok) {
          setActiveMode('studio_3d');
          return;
        }
      }

      setActiveMode(requestedMode);
    },
    [disposeEngine, startLiveCamera, stopCameraStream],
  );

  // Mount Three.js / WebXR engine when activeMode is set and mount div exists
  useEffect(() => {
    if (!open || !activeMode || !canvasMountRef.current) return;

    const mount = canvasMountRef.current;
    const engine = new ArCompanionEngine({
      container: mount,
      mode: activeMode,
      domOverlayRoot: overlayRootRef.current,
      getLiveState: () => ({
        emotion: emotionRef.current,
        action: actionRef.current,
        isSpeaking: speakingRef.current,
        speechLevel: speechLevelRef.current,
        speechRoundness: speechRoundnessRef.current,
        gestureMode: gestureModeRef.current,
      }),
      onPlacementChange: (snap) => setPlacement(snap),
      onRobotTapped: () => {
        triggerTemporaryAction('wave', 'excited', 2100);
        const lang: Exclude<LanguageMode, 'auto'> =
          localLang === 'auto' ? 'english' : localLang;
        onSpeakText(TAP_REACTIONS[lang], lang);
      },
      onXrEnded: () => {
        setActiveMode(null);
      },
      onXrError: (msg) => {
        setXrFallbackNotice(
          `WebXR session could not start (${msg}). Switching to Camera Overlay / 3D Companion Mode.`,
        );
        void enterMode(capabilities?.cameraAvailable ? 'camera_overlay' : 'studio_3d');
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally keyed only on open & activeMode so UI state updates never destroy WebGL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeMode]);

  const handleExit = useCallback(() => {
    voiceRef.current?.stop();
    onStopSpeaking();
    clearActionTimer();
    disposeEngine();
    stopCameraStream();
    setActiveMode(null);
    onClose();
  }, [clearActionTimer, disposeEngine, onClose, onStopSpeaking, stopCameraStream]);

  const handleSelectLanguage = (next: LanguageMode) => {
    setLocalLang(next);
    onLanguageModeChange?.(next);
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput('');
    void sendToMaxAi(trimmed);
  };

  if (!open) return null;

  const latestUser = [...turns].reverse().find((t) => t.role === 'user');
  const latestMax = [...turns].reverse().find((t) => t.role === 'assistant');

  const robotStatusLabel =
    voiceStatus === 'listening'
      ? 'Listening'
      : voiceStatus === 'transcribing'
        ? 'Transcribing'
        : isSending
          ? 'Thinking'
          : isSpeaking
            ? 'Speaking'
            : activeMode === 'webxr' && !placement.isAnchored && !placement.surfaceDetected
              ? 'Scanning Surface'
              : activeMode === 'webxr' && placement.surfaceDetected && !placement.isAnchored
                ? 'Tap Floor to Place'
                : robotAction !== 'idle'
                  ? robotAction.charAt(0).toUpperCase() + robotAction.slice(1)
                  : 'Ready';

  return (
    <div
      ref={overlayRootRef}
      className="fixed inset-0 z-50 flex flex-col bg-[#060B1A] text-slate-100 select-none overflow-hidden"
      data-testid="ar-companion-workspace"
    >
      {/* Live Camera Video Layer (ONLY in Camera Overlay mode) */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 w-full h-full object-cover ${
          activeMode === 'camera_overlay' ? 'block' : 'hidden'
        }`}
      />

      {/* Isolated Three.js / WebXR Canvas Host */}
      <div
        ref={canvasMountRef}
        className={`absolute inset-0 w-full h-full ${activeMode ? 'block' : 'hidden'}`}
      />

      {/* LAUNCH SCREEN (before entering AR / Camera Overlay / 3D Companion Mode) */}
      {!activeMode && (
        <div className="relative z-10 flex flex-col h-full w-full bg-[#060B1A] overflow-y-auto">
          <div className="flex items-center justify-between px-4 py-3 border-b border-sky-500/20 bg-[#080F24]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-sky-500/20 border border-sky-400/40 shrink-0">
                <Camera className="w-5 h-5 text-sky-300" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-white truncate">
                  MAX AR Companion Mode
                </h2>
                <p className="text-[11px] text-sky-200/80 truncate">
                  Full-body 3D MAX · Live Voice · EN / தமிழ் / Tanglish
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleExit}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-600/70 bg-[#101833] hover:bg-[#19254D] text-xs font-medium text-slate-200 shrink-0"
              data-testid="ar-close-button"
            >
              <X className="w-4 h-4" />
              <span>Close</span>
            </button>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center px-4 py-6 max-w-xl mx-auto w-full gap-5">
            <div className="w-full rounded-2xl border border-sky-500/30 bg-[#0A132C] p-5 space-y-4">
              <div className="flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-cyan-300 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                    Environment Detection
                  </div>
                  {detecting || !capabilities ? (
                    <div className="flex items-center gap-2 text-sm text-slate-200 pt-1">
                      <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                      <span>Checking WebXR, camera, and permissions policy…</span>
                    </div>
                  ) : (
                    <>
                      <h3 className="text-base font-bold text-white">
                        {capabilities.summaryTitle}
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-300">
                        {capabilities.summaryDetail}
                      </p>
                    </>
                  )}
                </div>
              </div>

              {capabilities && (
                <div className="rounded-xl border border-amber-400/25 bg-[#121A2E] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>Honest Mode Capabilities &amp; Limits</span>
                  </div>
                  <ul className="space-y-1 text-[11px] leading-snug text-slate-300 list-disc list-inside">
                    {capabilities.limitations.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                    <li>
                      3D MAX uses an articulated procedural Three.js model (pearl armor, titanium
                      joints, glowing cyan rings, dynamic lip-sync face).
                    </li>
                  </ul>
                </div>
              )}

              {cameraError && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-950/60 p-3.5 space-y-1">
                  <div className="text-xs font-bold text-rose-200">{cameraError.title}</div>
                  <p className="text-[11px] text-rose-100/90 leading-relaxed">
                    {cameraError.message}
                  </p>
                </div>
              )}

              {xrFallbackNotice && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-950/50 p-3 text-[11px] text-amber-100">
                  {xrFallbackNotice}
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={detecting || startingCamera || !capabilities}
                  onClick={() => void enterMode(capabilities?.recommendedMode || 'studio_3d')}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-bold text-sm transition-colors"
                  data-testid="ar-enter-mode-button"
                >
                  {startingCamera ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  <span>
                    {startingCamera
                      ? 'Opening Camera…'
                      : capabilities?.recommendedMode === 'webxr'
                        ? 'Enter WebXR AR Mode'
                        : capabilities?.recommendedMode === 'camera_overlay'
                          ? 'Enter Camera Overlay Mode'
                          : 'Enter 3D Companion Mode'}
                  </span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {capabilities?.recommendedMode === 'webxr' && (
                    <button
                      type="button"
                      disabled={startingCamera}
                      onClick={() => void enterMode('camera_overlay')}
                      className="py-2.5 px-3 rounded-xl border border-sky-400/35 bg-[#0F1B3B] hover:bg-[#162755] text-xs font-semibold text-sky-100"
                    >
                      Use Camera Overlay
                    </button>
                  )}
                  {capabilities?.recommendedMode !== 'studio_3d' && (
                    <button
                      type="button"
                      disabled={startingCamera}
                      onClick={() => void enterMode('studio_3d')}
                      className={`py-2.5 px-3 rounded-xl border border-slate-600/60 bg-[#0E162F] hover:bg-[#17234A] text-xs font-semibold text-slate-200 ${
                        capabilities?.recommendedMode === 'webxr' ? '' : 'sm:col-span-2'
                      }`}
                    >
                      Open 3D Companion Mode (No Camera)
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE AR / CAMERA OVERLAY / 3D COMPANION HUD */}
      {activeMode && (
        <>
          {/* Minimal Top Bar — NO backdrop-blur over WebGL, NO pulsating dots */}
          <div className="relative z-20 flex items-center justify-between gap-2 px-3 py-2.5 bg-[#060C1F]/88 border-b border-sky-500/25">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-sky-400/40 bg-[#0C1A3D] text-[11px] font-semibold text-sky-200 whitespace-nowrap"
                data-testid="ar-mode-badge"
              >
                {getArModeBadgeLabel(activeMode, placement.isAnchored)}
              </span>
              <span
                className="hidden sm:inline-flex items-center px-2 py-1 rounded-md border border-slate-600/60 bg-[#0B1228] text-[11px] font-medium text-slate-200 whitespace-nowrap"
                data-testid="ar-status-badge"
              >
                Status: {robotStatusLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={handleExit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-400/45 bg-rose-950/85 hover:bg-rose-900 text-xs font-semibold text-rose-100 whitespace-nowrap shrink-0"
              data-testid="ar-exit-button"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit AR</span>
            </button>
          </div>

          {/* Camera Error Banner (if fallback forced from Camera Overlay -> Studio 3D) */}
          {cameraError && (
            <div className="relative z-20 mx-3 mt-2 rounded-xl border border-amber-400/45 bg-[#1B1726]/95 px-3 py-2 text-[11px] text-amber-100 flex items-start justify-between gap-2">
              <div>
                <span className="font-bold">{cameraError.title}: </span>
                <span>{cameraError.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setCameraError(null)}
                className="text-amber-200/80 hover:text-white shrink-0"
                aria-label="Dismiss camera warning"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* WebXR Surface Placement Helper */}
          {activeMode === 'webxr' && !placement.isAnchored && (
            <div className="relative z-20 mx-auto mt-3 px-4 py-2 rounded-xl border border-sky-400/50 bg-[#08122E]/92 text-center max-w-xs">
              <div className="text-xs font-semibold text-sky-200">
                {placement.surfaceDetected
                  ? 'Surface detected — tap the floor reticle to place MAX'
                  : 'Move your phone slowly over a lit floor surface…'}
              </div>
              {placement.surfaceDetected && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.placeAtReticle()}
                  className="mt-2 px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold text-xs"
                >
                  Place MAX Here
                </button>
              )}
            </div>
          )}

          {/* Spacer keeps center 3D robot unobstructed */}
          <div className="flex-1 pointer-events-none" />

          {/* Floating MAX Speech / Chat Bubble & Errors */}
          <div className="relative z-20 px-3 pb-2 flex flex-col items-center gap-1.5 pointer-events-none">
            {chatError && (
              <div className="pointer-events-auto w-full max-w-md rounded-xl border border-rose-400/50 bg-[#231020]/94 px-3 py-2 text-[11px] text-rose-100 flex items-start justify-between gap-2">
                <span>{chatError}</span>
                <button
                  type="button"
                  onClick={() => setChatError(null)}
                  aria-label="Dismiss error"
                  className="text-rose-200 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {(interimTranscript || latestUser || latestMax || isSending) && (
              <div className="pointer-events-auto w-full max-w-md rounded-xl border border-sky-400/35 bg-[#081129]/92 px-3.5 py-2.5 space-y-1.5">
                {interimTranscript && (
                  <div className="text-[11px] text-sky-200 italic">“{interimTranscript}”</div>
                )}
                {!interimTranscript && latestUser && (
                  <div className="text-[11px] text-slate-300 truncate">
                    <span className="text-sky-300 font-semibold">You: </span>
                    {latestUser.text}
                  </div>
                )}
                {isSending ? (
                  <div className="flex items-center gap-2 text-xs text-cyan-200">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>MAX is thinking…</span>
                  </div>
                ) : (
                  latestMax && (
                    <div className="text-xs leading-relaxed text-white max-h-24 overflow-y-auto">
                      <span className="text-cyan-300 font-bold">MAX: </span>
                      {latestMax.text}
                    </div>
                  )
                )}
              </div>
            )}
          </div>

          {/* Unified Collapsible Bottom Control Dock (Zero Center Occlusion) */}
          <div className="relative z-20 px-3 pb-3 pt-2 bg-[#060C1F]/92 border-t border-sky-500/25">
            <div className="max-w-xl mx-auto space-y-2.5">
              {/* Primary Action Row */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.resetPosition()}
                  className="inline-flex items-center justify-center gap-1.5 h-11 px-3 rounded-xl border border-slate-600/70 bg-[#0E1836] hover:bg-[#16244F] text-xs font-semibold text-slate-100 shrink-0"
                  title="Reset MAX position and size"
                  data-testid="ar-reset-position-button"
                >
                  <RotateCcw className="w-4 h-4 text-sky-300" />
                  <span className="hidden sm:inline">Reset</span>
                </button>

                <div className="flex items-center gap-2 flex-1 justify-center">
                  <button
                    type="button"
                    onClick={handleToggleVoice}
                    disabled={isSending}
                    className={`inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl font-bold text-sm transition-colors disabled:opacity-60 ${
                      voiceStatus === 'listening'
                        ? 'bg-rose-500 hover:bg-rose-400 text-white'
                        : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                    }`}
                    data-testid="ar-talk-button"
                  >
                    {voiceStatus === 'listening' ? (
                      <>
                        <MicOff className="w-4 h-4" />
                        <span>Listening…</span>
                      </>
                    ) : voiceStatus === 'transcribing' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Processing…</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4" />
                        <span>Talk</span>
                      </>
                    )}
                  </button>

                  {isSpeaking && (
                    <button
                      type="button"
                      onClick={() => {
                        onStopSpeaking();
                        setRobotAction((c) => (c === 'talk' ? 'idle' : c));
                      }}
                      className="inline-flex items-center justify-center gap-1 h-11 px-3 rounded-xl border border-amber-400/50 bg-amber-950/90 hover:bg-amber-900 text-xs font-semibold text-amber-100 shrink-0"
                      title="Stop speaking"
                      data-testid="ar-stop-speaking-button"
                    >
                      <VolumeX className="w-4 h-4" />
                      <span className="hidden sm:inline">Stop</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setControlsExpanded((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1 h-11 px-3 rounded-xl border border-sky-400/35 bg-[#0E1836] hover:bg-[#16244F] text-xs font-semibold text-sky-200 shrink-0"
                  aria-expanded={controlsExpanded}
                  data-testid="ar-toggle-controls-button"
                >
                  {controlsExpanded ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                  <span className="hidden sm:inline">Controls</span>
                </button>
              </div>

              {/* Expanded Controls Drawer */}
              {controlsExpanded && (
                <div className="space-y-2.5 pt-2 border-t border-sky-500/20">
                  {/* Text Chat Input (fallback when mic is unavailable or noisy) */}
                  <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder="Type to MAX in English, தமிழ், or Tanglish…"
                      className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-sky-500/30 bg-[#0A132D] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="submit"
                      disabled={isSending || !textInput.trim()}
                      className="inline-flex items-center justify-center h-9 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs shrink-0"
                      aria-label="Send message to MAX"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>

                  {/* Action / Expression triggers */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    <span className="text-[10px] font-semibold uppercase text-slate-400 pr-1 shrink-0">
                      Action
                    </span>
                    {ACTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          clearActionTimer();
                          setRobotAction(opt.id);
                          if (opt.id === 'happy') setRobotEmotion('excited');
                          else if (opt.id === 'think') setRobotEmotion('thinking');
                          else if (opt.id === 'wave') setRobotEmotion('happy');
                          else setRobotEmotion('neutral');
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                          robotAction === opt.id
                            ? 'border-sky-300 bg-sky-500/25 text-white'
                            : 'border-slate-700 bg-[#0B142E] text-slate-300 hover:bg-[#14224A]'
                        }`}
                      >
                        {opt.id === 'wave' && <Hand className="w-3 h-3 text-sky-300" />}
                        {opt.id === 'happy' && <Smile className="w-3 h-3 text-cyan-300" />}
                        {opt.id === 'idle' && <Square className="w-2.5 h-2.5 text-slate-400" />}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Gesture / Scale / Rotate + Language + Hands-free */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {activeMode === 'camera_overlay' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setGestureMode((m) => (m === 'move' ? 'rotate' : 'move'))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-400/35 bg-[#0C1736] text-[11px] text-sky-200 font-medium"
                          >
                            {gestureMode === 'move' ? (
                              <Move className="w-3 h-3" />
                            ) : (
                              <RotateCw className="w-3 h-3" />
                            )}
                            <span>{gestureMode === 'move' ? 'Drag: Move' : 'Drag: Rotate'}</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => engineRef.current?.adjustScale(-0.15)}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-700 bg-[#0B142E] hover:bg-[#14224A] text-slate-200"
                        aria-label="Shrink MAX"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] font-mono text-sky-200 min-w-[36px] text-center">
                        {Math.round(placement.scale * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => engineRef.current?.adjustScale(0.15)}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-700 bg-[#0B142E] hover:bg-[#14224A] text-slate-200"
                        aria-label="Enlarge MAX"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => engineRef.current?.rotateBy(-0.45)}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-700 bg-[#0B142E] hover:bg-[#14224A] text-slate-200"
                        aria-label="Rotate left"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => engineRef.current?.rotateBy(0.45)}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-700 bg-[#0B142E] hover:bg-[#14224A] text-slate-200"
                        aria-label="Rotate right"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={localLang}
                        onChange={(e) => handleSelectLanguage(e.target.value as LanguageMode)}
                        className="h-8 px-2 rounded-lg border border-slate-700 bg-[#0B142E] text-[11px] text-slate-100"
                        aria-label="Conversation language"
                      >
                        {LANG_OPTIONS.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setHandsFree((prev) => !prev)}
                        className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium whitespace-nowrap ${
                          handsFree
                            ? 'border-cyan-300 bg-cyan-500/25 text-cyan-100'
                            : 'border-slate-700 bg-[#0B142E] text-slate-300'
                        }`}
                      >
                        {handsFree ? 'Auto-Voice: On' : 'Auto-Voice: Off'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
