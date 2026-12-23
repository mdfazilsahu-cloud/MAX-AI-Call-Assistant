import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Hand,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  ShieldCheck,
  Trash2,
  VolumeX,
} from 'lucide-react';
import { sendChatMessage } from '../services/api';
import { requestCallSummary } from '../services/callAssistantApi';
import {
  buildLocalCallSummary,
  ensureAiDisclosure,
  formatCallDuration,
  shouldGenerateCallSummary,
  shouldPersistCallSummary,
} from '../services/callAssistantUtils';
import { MaxVoiceInput } from '../services/voiceInput';
import type {
  CallAssistantSettings,
  CallConversationTurn,
  CallSessionOrigin,
  CallSessionPhase,
  CallSummaryRecord,
} from '../types/callAssistant';
import type { ChatMessage, LanguageMode, PersonalityMode } from '../types/robot';

interface CallAssistantSessionPanelProps {
  origin: CallSessionOrigin;
  callerLabel: string;
  hasAudioBridge?: boolean;
  settings: CallAssistantSettings;
  personalityMode: PersonalityMode;
  isSpeaking: boolean;
  onSpeakText: (
    text: string,
    lang: Exclude<LanguageMode, 'auto'>,
    options?: { onEnded?: () => void },
  ) => void;
  onStopSpeaking: () => void;
  onHandoffToUser?: () => Promise<void>;
  onEndNativeCall?: () => Promise<void>;
  onSummaryConfirmed?: (record: CallSummaryRecord, shouldPersist: boolean) => void;
  onCloseSession: () => void;
}

/**
 * Live MAX AI voice session controller.
 * Enforces mandatory AI disclosure before conversing, real-time speech
 * recognition & TTS, instant interrupt/stop/takeover, zero audio recording,
 * and strictly consent-gated post-call summaries.
 */
export const CallAssistantSessionPanel: React.FC<CallAssistantSessionPanelProps> = ({
  origin,
  callerLabel,
  hasAudioBridge = false,
  settings,
  personalityMode,
  isSpeaking,
  onSpeakText,
  onStopSpeaking,
  onHandoffToUser,
  onEndNativeCall,
  onSummaryConfirmed,
  onCloseSession,
}) => {
  const voiceAudioUnavailable = origin === 'android_native_call' && !hasAudioBridge;
  const voiceRef = useRef<MaxVoiceInput | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const endedAtRef = useRef<number>(0);
  const turnsRef = useRef<CallConversationTurn[]>([]);
  const activeRef = useRef(true);
  const outcomeRef = useRef<'completed' | 'user_taken_over' | 'stopped'>('completed');

  const [phase, setPhase] = useState<CallSessionPhase>('introducing');
  const [turns, setTurns] = useState<CallConversationTurn[]>([]);
  const [interimText, setInterimText] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [summaryConsentChoice, setSummaryConsentChoice] = useState<boolean>(
    settings.summaryConsent,
  );
  const [saveSummaryChoice, setSaveSummaryChoice] = useState<boolean>(
    settings.saveSummariesLocally,
  );
  const [generatedSummary, setGeneratedSummary] = useState<CallSummaryRecord | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);

  const effectiveLang: Exclude<LanguageMode, 'auto'> =
    settings.languageMode === 'auto' ? 'english' : settings.languageMode;

  turnsRef.current = turns;

  // Duration ticker while session is live
  useEffect(() => {
    const isEnded =
      phase === 'stopped' || phase === 'completed' || phase === 'summarizing' || phase === 'declined';
    if (isEnded) return;
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const stopVoice = useCallback(() => {
    voiceRef.current?.stop();
    setInterimText('');
  }, []);

  const appendTurn = useCallback((turn: CallConversationTurn) => {
    setTurns((prev) => [...prev.slice(-23), turn]);
  }, []);

  const startListeningRef = useRef<() => void>(() => {});

  const handleCallerUtterance = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned || !activeRef.current) return;

      appendTurn({
        id: `call-caller-${Date.now()}`,
        speaker: origin === 'android_native_call' ? 'caller' : 'user',
        text: cleaned,
        timestamp: Date.now(),
      });

      setPhase('thinking');
      setSessionError(null);
      try {
        const history: ChatMessage[] = turnsRef.current.slice(-8).map((t) => ({
          id: t.id,
          role: t.speaker === 'max' ? 'assistant' : 'user',
          text: t.text,
          emotion: 'neutral',
          timestamp: t.timestamp,
        }));

        const assistantContextPrefix =
          `[MAX Call Assistant Mode — You are speaking politely on behalf of ${settings.userDisplayName.trim() || 'your user'} ` +
          `as an AI assistant. Always remain transparent that you are an AI assistant, be concise and helpful, ` +
          `and never promise actions you cannot perform.]\n\n`;

        const data = await sendChatMessage(
          `${assistantContextPrefix}Caller says: ${cleaned}`,
          history,
          settings.languageMode,
          { personalityMode },
        );

        if (!activeRef.current) return;

        const replyLang: Exclude<LanguageMode, 'auto'> =
          data.detectedLanguage || effectiveLang;
        const replyText = data.speechText || data.reply;

        appendTurn({
          id: `call-max-${Date.now()}`,
          speaker: 'max',
          text: data.reply,
          timestamp: Date.now(),
        });

        setPhase('speaking');
        onSpeakText(replyText, replyLang, {
          onEnded: () => {
            if (!activeRef.current) return;
            if (!micMuted) {
              setPhase('listening');
              startListeningRef.current();
            } else {
              setPhase('listening');
            }
          },
        });
      } catch (err) {
        if (!activeRef.current) return;
        const msg = err instanceof Error ? err.message : 'Unable to reach MAX AI right now.';
        setSessionError(msg);
        setPhase('listening');
      }
    },
    [appendTurn, effectiveLang, micMuted, onSpeakText, origin, personalityMode, settings],
  );

  const startListening = useCallback(() => {
    if (!activeRef.current || micMuted) return;
    if (!voiceRef.current) {
      voiceRef.current = new MaxVoiceInput();
    }
    if (voiceRef.current.isActive()) return;

    setSessionError(null);
    setPhase('listening');
    void voiceRef.current.start(settings.languageMode, {
      onInterim: (t) => setInterimText(t),
      onFinal: (finalText) => {
        setInterimText('');
        if (finalText.trim() && activeRef.current) {
          void handleCallerUtterance(finalText);
        }
      },
      onStatusChange: (status) => {
        if (!activeRef.current) return;
        if (status === 'listening') setPhase('listening');
        if (status === 'transcribing') setPhase('thinking');
      },
      onError: (msg) => {
        if (!activeRef.current) return;
        setSessionError(msg);
        setPhase('listening');
      },
    });
  }, [handleCallerUtterance, micMuted, settings.languageMode]);

  startListeningRef.current = startListening;

  // Mandatory AI disclosure introduction immediately on session start
  // When cellular audio bridge is absent on Android, do NOT substitute local mic/speaker as a phone call!
  useEffect(() => {
    activeRef.current = true;
    startedAtRef.current = Date.now();

    if (voiceAudioUnavailable) {
      setPhase('user_taken_over');
      setSessionError(
        'Android blocks third-party apps from capturing raw cellular call audio or injecting TTS into the uplink stream without a carrier/SIP telephony relay. Local microphone is NOT substituted for this phone call — please speak directly or tap End Call.',
      );
      return () => {
        activeRef.current = false;
      };
    }

    const introScript = ensureAiDisclosure(
      settings.customIntroScript,
      settings.userDisplayName,
      effectiveLang,
    );

    appendTurn({
      id: `call-intro-${Date.now()}`,
      speaker: 'max',
      text: introScript,
      timestamp: Date.now(),
      isDisclosure: true,
    });

    setPhase('introducing');
    onSpeakText(introScript, effectiveLang, {
      onEnded: () => {
        if (activeRef.current) {
          startListeningRef.current();
        }
      },
    });

    return () => {
      activeRef.current = false;
      voiceRef.current?.stop();
      onStopSpeaking();
    };
    // Mount-only initialization for a single call session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleInterrupt = () => {
    onStopSpeaking();
    stopVoice();
    setPhase('listening');
  };

  const handleToggleMute = () => {
    setMicMuted((prev) => {
      const next = !prev;
      if (next) stopVoice();
      return next;
    });
  };

  const handleTakeOver = async () => {
    activeRef.current = false;
    outcomeRef.current = 'user_taken_over';
    endedAtRef.current = Date.now();
    stopVoice();
    onStopSpeaking();
    if (onHandoffToUser) {
      await onHandoffToUser().catch(() => {});
    }
    setPhase('user_taken_over');
  };

  const handleEndSession = async () => {
    activeRef.current = false;
    if (outcomeRef.current !== 'user_taken_over') {
      outcomeRef.current = 'completed';
    }
    endedAtRef.current = Date.now();
    stopVoice();
    onStopSpeaking();
    if (onEndNativeCall) {
      await onEndNativeCall().catch(() => {});
    }
    setPhase('completed');
  };

  const handleGenerateConsentedSummary = async () => {
    if (!shouldGenerateCallSummary(settings, summaryConsentChoice)) {
      return;
    }
    setIsSummarizing(true);
    setSessionError(null);
    const endedAt = endedAtRef.current || Date.now();

    try {
      const apiRes = await requestCallSummary({
        consentGiven: true,
        callerLabel,
        language: effectiveLang,
        turns: turnsRef.current,
      });

      const record: CallSummaryRecord = {
        id: `call-sum-${endedAt}-${Math.random().toString(36).slice(2, 7)}`,
        origin,
        callerLabel,
        startedAt: startedAtRef.current,
        endedAt,
        durationSeconds: Math.max(0, Math.round((endedAt - startedAtRef.current) / 1000)),
        language: effectiveLang,
        summary: apiRes.summary,
        actionItems: apiRes.actionItems,
        outcome: outcomeRef.current,
        consentConfirmedAt: Date.now(),
        audioStored: false,
      };
      setGeneratedSummary(record);
      onSummaryConfirmed?.(record, shouldPersistCallSummary(settings, saveSummaryChoice));
    } catch {
      const fallback = buildLocalCallSummary(turnsRef.current, {
        origin,
        callerLabel,
        startedAt: startedAtRef.current,
        endedAt,
        language: effectiveLang,
        outcome: outcomeRef.current,
      });
      setGeneratedSummary(fallback);
      onSummaryConfirmed?.(fallback, shouldPersistCallSummary(settings, saveSummaryChoice));
    } finally {
      setIsSummarizing(false);
    }
  };

  const isFinished = phase === 'completed' || phase === 'user_taken_over' || phase === 'stopped';

  return (
    <div
      className="rounded-2xl border border-violet-400/45 bg-[#0A1029] p-4 sm:p-5 space-y-4"
      data-testid="call-assistant-session-panel"
    >
      {/* Top Origin & Disclosure Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-500/20 pb-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-md border border-sky-400/40 bg-sky-500/15 text-[10px] font-semibold uppercase tracking-wide text-sky-200">
              {origin === 'android_native_call'
                ? 'Android Native Call'
                : 'Local Mic/Speaker Voice Test · No Phone Network'}
            </span>
            <span className="text-[11px] font-mono text-violet-200">
              {formatCallDuration(elapsedSec)}
            </span>
          </div>
          <div className="text-sm font-bold text-white truncate">{callerLabel}</div>
        </div>
        <span className="px-2.5 py-1 rounded-md border border-violet-400/35 bg-violet-500/15 text-[11px] font-semibold text-violet-200 capitalize">
          {phase.replace(/_/g, ' ')}
        </span>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-[#0C1D28] px-3 py-2 text-[11px] text-emerald-200">
        <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-300" />
        <span>
          AI disclosure is enforced. Zero call audio is recorded or stored on this device or server.
        </span>
      </div>

      {sessionError && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-100">
          {sessionError}
        </div>
      )}

      {/* In-memory conversation transcript */}
      <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
              turn.speaker === 'max'
                ? 'bg-violet-600/20 border border-violet-400/30 text-violet-50'
                : 'bg-[#152046] border border-sky-400/25 text-slate-100'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-0.5 text-[10px] font-semibold uppercase tracking-wide">
              <span className={turn.speaker === 'max' ? 'text-violet-300' : 'text-sky-300'}>
                {turn.speaker === 'max'
                  ? turn.isDisclosure
                    ? 'MAX AI (Disclosure Intro)'
                    : 'MAX AI'
                  : origin === 'android_native_call'
                    ? 'Caller'
                    : 'You (Testing Caller)'}
              </span>
            </div>
            <p>{turn.text}</p>
          </div>
        ))}
        {interimText && (
          <div className="rounded-xl px-3 py-2 text-xs italic text-sky-200 bg-[#111B3D] border border-sky-400/20">
            “{interimText}”
          </div>
        )}
      </div>

      {/* Live Call Controls */}
      {!isFinished && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          <button
            type="button"
            onClick={handleToggleMute}
            className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-semibold ${
              micMuted
                ? 'border-amber-400/50 bg-amber-950/70 text-amber-100'
                : 'border-slate-600/70 bg-[#121B3D] hover:bg-[#1B2858] text-slate-100'
            }`}
          >
            {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-sky-300" />}
            <span>{micMuted ? 'Muted' : 'Mute Mic'}</span>
          </button>

          <button
            type="button"
            onClick={handleInterrupt}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-amber-400/40 bg-amber-950/60 hover:bg-amber-900/70 text-xs font-semibold text-amber-100"
            data-testid="call-interrupt-button"
          >
            <VolumeX className="w-4 h-4" />
            <span>{isSpeaking ? 'Interrupt' : 'Stop / Listen'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleTakeOver()}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-sky-400/45 bg-sky-600/25 hover:bg-sky-600/40 text-xs font-semibold text-sky-100"
            data-testid="call-takeover-button"
          >
            <Hand className="w-4 h-4" />
            <span>Take Over</span>
          </button>

          <button
            type="button"
            onClick={() => void handleEndSession()}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-rose-400/50 bg-rose-700/80 hover:bg-rose-600 text-xs font-bold text-white"
            data-testid="call-end-button"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End Session</span>
          </button>
        </div>
      )}

      {/* Consent-Gated Post-Call Summary Section */}
      {isFinished && (
        <div className="rounded-xl border border-violet-400/35 bg-[#0F1635] p-4 space-y-3">
          {!generatedSummary ? (
            <>
              <div className="text-sm font-bold text-white">
                {phase === 'user_taken_over'
                  ? 'You Took Over — MAX Stopped Speaking'
                  : 'Session Ended — Post-Call Summary Consent'}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                MAX only generates a short text summary if you explicitly give consent. No audio
                was recorded or stored.
              </p>

              <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={summaryConsentChoice}
                  onChange={(e) => setSummaryConsentChoice(e.target.checked)}
                  className="mt-0.5 accent-violet-500"
                  data-testid="call-summary-consent-checkbox"
                />
                <span>
                  I consent to generating a short text summary from this conversation transcript.
                </span>
              </label>

              {summaryConsentChoice && (
                <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveSummaryChoice}
                    onChange={(e) => setSaveSummaryChoice(e.target.checked)}
                    className="mt-0.5 accent-sky-500"
                  />
                  <span>
                    Save this text summary locally in MAX AI on this device (you can delete it any
                    time).
                  </span>
                </label>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={!summaryConsentChoice || isSummarizing}
                  onClick={() => void handleGenerateConsentedSummary()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-xs font-bold text-white"
                  data-testid="call-generate-summary-button"
                >
                  {isSummarizing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isSummarizing ? 'Summarizing…' : 'Generate Summary'}</span>
                </button>
                <button
                  type="button"
                  onClick={onCloseSession}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-600/70 bg-[#141D40] hover:bg-[#1C2854] text-xs font-semibold text-slate-200"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Discard Transcript &amp; Close</span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                <span>Consented Conversation Summary</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-100">{generatedSummary.summary}</p>
              {generatedSummary.actionItems.length > 0 && (
                <ul className="list-disc list-inside text-[11px] text-sky-200 space-y-0.5">
                  {generatedSummary.actionItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              <div className="text-[10px] text-slate-400">
                Audio stored: No · Saved locally:{' '}
                {shouldPersistCallSummary(settings, saveSummaryChoice) ? 'Yes' : 'No (temporary)'}
              </div>
              <button
                type="button"
                onClick={onCloseSession}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
              >
                Done
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
