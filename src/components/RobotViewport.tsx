import { memo, useEffect, useRef, useState } from 'react';
import { RobotSceneController } from '../three/RobotScene';
import {
  PERSONALITY_LABELS,
  type BrainUiStatus,
  type PersonalityMode,
  type RobotEmotion,
} from '../types/robot';

interface RobotViewportProps {
  emotion: RobotEmotion;
  personalityMode: PersonalityMode;
  isSpeaking: boolean;
  isListening: boolean;
  isThinking: boolean;
  isSearching?: boolean;
  isStreaming?: boolean;
  isLocalMode?: boolean;
  brainUiState?: BrainUiStatus;
  brainUiLabel?: string;
  speechLevel: number;
  speechRoundness: number;
  hologramMode?: boolean;
  onSelectEmotion: (emotion: RobotEmotion) => void;
}

const EMOTIONS: Array<{ id: RobotEmotion; label: string }> = [
  { id: 'happy', label: 'Happy' },
  { id: 'sad', label: 'Sad' },
  { id: 'angry', label: 'Angry' },
  { id: 'confused', label: 'Confused' },
  { id: 'excited', label: 'Excited' },
  { id: 'neutral', label: 'Neutral' },
];

export const RobotViewport = memo(function RobotViewport({
  emotion,
  personalityMode,
  isSpeaking,
  isListening,
  isThinking,
  isSearching = false,
  isStreaming = false,
  isLocalMode = false,
  brainUiState,
  brainUiLabel,
  speechLevel,
  speechRoundness,
  hologramMode = false,
  onSelectEmotion,
}: RobotViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<RobotSceneController | null>(null);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let controller: RobotSceneController | null = null;
    try {
      controller = new RobotSceneController(el, {
        onContextLost: () => setContextLost(true),
        onContextRestored: () => setContextLost(false),
      });
      controllerRef.current = controller;
    } catch {
      setContextLost(true);
    }

    return () => {
      controller?.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setState({
      emotion,
      personalityMode,
      isSpeaking,
      isListening,
      isThinking,
      isSearching,
      isStreaming,
      speechLevel,
      speechRoundness,
      hologramMode,
    });
  }, [
    emotion,
    personalityMode,
    isSpeaking,
    isListening,
    isThinking,
    isSearching,
    isStreaming,
    speechLevel,
    speechRoundness,
    hologramMode,
  ]);

  const activeDisplayEmotion = emotion;
  const activityLabel = isSpeaking
    ? 'Speaking'
    : isListening
      ? 'Listening'
      : isSearching
        ? 'Searching web'
        : isStreaming
          ? 'Responding'
          : isThinking
            ? 'Thinking'
            : 'Ready';

  return (
    <div className="relative flex-1 min-h-0 w-full h-full overflow-hidden bg-[#070B1A] select-none">
      {/* Dedicated isolated WebGL mount container */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full cursor-pointer"
        aria-label="Interactive 3D robot face MAX AI"
      />

      {/* WebGL Context Lost Graceful Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090D22] p-6 text-center">
          <div className="w-24 h-24 rounded-full bg-violet-950/80 border border-violet-500/30 flex items-center justify-center mb-4">
            <span className="font-display text-2xl font-bold text-violet-200">MAX</span>
          </div>
          <p className="font-display text-lg font-semibold text-slate-100">MAX AI Display Paused</p>
          <p className="text-sm text-slate-400 mt-1">Restoring 3D graphics context…</p>
        </div>
      )}

      {/* MAX AI Title clearly displayed above the robot */}
      <div className="pointer-events-none absolute top-3 left-0 right-0 z-10 flex flex-col items-center px-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(99,102,241,0.45)]">
          MAX AI
        </h1>
        <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 text-xs text-violet-200/80">
          {(() => {
            const effectiveState =
              brainUiState || (isLocalMode ? 'gemini_unavailable' : 'gemini_reconnecting');
            const effectiveLabel =
              brainUiLabel ||
              (effectiveState === 'gemini_primary'
                ? 'Gemini Primary'
                : effectiveState === 'gemini_reconnecting'
                  ? 'Gemini Reconnecting'
                  : effectiveState === 'gemini_quota_exhausted'
                    ? 'Gemini Quota Exhausted'
                    : 'Gemini Unavailable');
            const colorClass =
              effectiveState === 'gemini_primary'
                ? 'text-emerald-300'
                : effectiveState === 'gemini_reconnecting'
                  ? 'text-violet-300'
                  : effectiveState === 'gemini_quota_exhausted'
                    ? 'text-amber-300'
                    : 'text-rose-300';
            return (
              <>
                <span className={`font-semibold tracking-wide ${colorClass}`}>
                  {effectiveLabel}
                </span>
                <span aria-hidden="true">·</span>
              </>
            );
          })()}
          <span className="font-medium text-violet-200">
            {PERSONALITY_LABELS[personalityMode]}
          </span>
          <span aria-hidden="true">·</span>
          <span>{activityLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{activeDisplayEmotion}</span>
          {hologramMode && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-sky-300">Hologram</span>
            </>
          )}
        </div>
      </div>

      {/* Expression Tester Bar anchored cleanly at bottom of 3D stage */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 max-w-[95vw]">
        <div
          className="flex items-center gap-1 overflow-x-auto rounded-xl border border-violet-400/20 bg-[#0D122C]/90 p-1 shadow-lg"
          role="group"
          aria-label="MAX facial expressions"
        >
          {EMOTIONS.map((item) => {
            const isActive = activeDisplayEmotion === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectEmotion(item.id);
                  controllerRef.current?.triggerBlink();
                }}
                className={`min-h-[36px] px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  isActive
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
