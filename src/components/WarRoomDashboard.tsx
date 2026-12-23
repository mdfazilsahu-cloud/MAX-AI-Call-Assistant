import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ClipboardList,
  Code2,
  Copy,
  Eye,
  ImagePlus,
  Languages,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Users,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ApiError,
  isQuotaError,
  runWarRoomStream,
} from '../services/api';
import { detectTextEmotion } from '../services/emotionDetection';
import { retrieveRelevantMemories } from '../services/memoryBrain';
import { retrieveRelevantLearningRules } from '../services/selfImproving';
import {
  AGENT_BY_ID,
  analyzeAndSelectAgents,
  SPECIALIZED_AGENTS,
} from '../services/warRoomAgents';
import type {
  AgentExecutionResult,
  AgentId,
  AgentStatus,
  BrainUiStatus,
  CrossReviewNote,
  DualBrainStatus,
  FeedbackCategory,
  FeedbackRating,
  ImageAttachment,
  LanguageMode,
  LearningRule,
  MemoryItem,
  PersonalityMode,
  QualityCheckResult,
  RobotEmotion,
  WarRoomActivityEvent,
  WarRoomMode,
  WarRoomResponse,
  WarRoomTaskAnalysis,
} from '../types/robot';
import { FormattedMessage } from './FormattedMessage';

interface WarRoomDashboardProps {
  open: boolean;
  memories: MemoryItem[];
  memoryEnabled: boolean;
  learningRules: LearningRule[];
  learningEnabled: boolean;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  isLocalModeActive: boolean;
  localModeRetryAt?: number;
  brainUiState?: BrainUiStatus;
  brainUiLabel?: string;
  isRetryingGemini?: boolean;
  onRetryGemini?: () => void;
  onClose: () => void;
  onGeminiError?: (err: unknown) => void;
  onGeminiRestored: () => void;
  onDualBrainStatusChange?: (status: DualBrainStatus) => void;
  onMemoriesRecalled: (ids: string[]) => void;
  onLearningRulesApplied: (ids: string[]) => void;
  onSubmitFeedback: (
    promptText: string,
    replyText: string,
    rating: FeedbackRating,
    source: 'gemini' | 'backup' | 'local',
    comment?: string,
    category?: FeedbackCategory,
  ) => { ok: boolean; error?: string };
  onApplyRobotEmotion: (emotion: RobotEmotion) => void;
  onSpeakFinalReply: (
    speechText: string,
    detectedLanguage: Exclude<LanguageMode, 'auto'>,
    isLocal: boolean,
  ) => void;
  onSaveToChatHistory: (
    promptText: string,
    response: WarRoomResponse,
  ) => void;
  onEmergencyDetected?: (rawTaskText: string) => boolean;
}

const MAX_UPLOAD_BYTES = 4.2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const QUICK_SCENARIOS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Python Project + Teach',
    prompt: 'Create a Python project with explanations',
  },
  {
    label: 'Research & Summarize AI',
    prompt: 'Research an AI technology and summarize',
  },
  {
    label: 'Simple Question (1 Agent)',
    prompt: 'What is gravity?',
  },
];

function getAgentIcon(agentId: AgentId) {
  switch (agentId) {
    case 'teacher':
      return BookOpen;
    case 'coder':
      return Code2;
    case 'researcher':
      return Search;
    case 'planner':
      return ClipboardList;
    case 'memory':
      return Brain;
    case 'creative':
      return Sparkles;
    case 'translator':
      return Languages;
    case 'analyst':
      return BarChart3;
    case 'vision':
      return Eye;
    case 'quality':
      return ShieldCheck;
  }
}

function getStatusBadge(status: AgentStatus, isSelected: boolean): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'working':
      return {
        label: 'Working',
        className: 'bg-sky-500/20 border-sky-400/40 text-sky-200',
      };
    case 'reviewing':
      return {
        label: 'Cross-Review',
        className: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
      };
    case 'done':
      return {
        label: 'Completed',
        className: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
      };
    case 'error':
      return {
        label: 'Error',
        className: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
      };
    default:
      return isSelected
        ? {
            label: 'Selected',
            className: 'bg-violet-500/20 border-violet-400/45 text-violet-200',
          }
        : {
            label: 'Standby',
            className: 'bg-slate-800/70 border-slate-700/60 text-slate-400',
          };
  }
}

export function WarRoomDashboard({
  open,
  memories,
  memoryEnabled,
  learningRules,
  learningEnabled,
  languageMode,
  personalityMode,
  isLocalModeActive: _isLocalModeActive,
  localModeRetryAt: _localModeRetryAt = 0,
  brainUiState = 'gemini_reconnecting',
  brainUiLabel = 'Gemini Reconnecting',
  isRetryingGemini = false,
  onRetryGemini,
  onClose,
  onGeminiError,
  onGeminiRestored,
  onDualBrainStatusChange,
  onMemoriesRecalled,
  onLearningRulesApplied,
  onSubmitFeedback,
  onApplyRobotEmotion,
  onSpeakFinalReply,
  onSaveToChatHistory,
  onEmergencyDetected,
}: WarRoomDashboardProps) {
  const [mode, setMode] = useState<WarRoomMode>('auto');
  const [manualAgents, setManualAgents] = useState<AgentId[]>([
    'teacher',
    'coder',
    'quality',
  ]);
  const [prompt, setPrompt] = useState('');
  const [imageAttachment, setImageAttachment] = useState<ImageAttachment | null>(null);
  const [expandedAgentId, setExpandedAgentId] = useState<AgentId | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<WarRoomTaskAnalysis | null>(null);
  const [agentResults, setAgentResults] = useState<Partial<Record<AgentId, AgentExecutionResult>>>({});
  const [crossReviews, setCrossReviews] = useState<CrossReviewNote[]>([]);
  const [qualityCheck, setQualityCheck] = useState<QualityCheckResult | null>(null);
  const [activityLog, setActivityLog] = useState<WarRoomActivityEvent[]>([]);
  const [finalResponse, setFinalResponse] = useState<WarRoomResponse | null>(null);
  const [lastTaskPrompt, setLastTaskPrompt] = useState('');
  const [warRoomFeedback, setWarRoomFeedback] = useState<FeedbackRating | null>(null);
  const [copiedFinal, setCopiedFinal] = useState(false);
  const [savedToChat, setSavedToChat] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleToggleManualAgent = (id: AgentId) => {
    setManualAgents((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setErrorMsg('Please select a PNG, JPEG, WEBP, or GIF image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg('Image is too large. Please choose an image under 4 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx < 0) {
        setErrorMsg('Could not read the selected image.');
        return;
      }
      const base64 = dataUrl.slice(commaIdx + 1);
      setImageAttachment({
        base64,
        mimeType: file.type,
        name: file.name,
        previewUrl: dataUrl,
      });
      setErrorMsg(null);
      if (mode === 'manual' && !manualAgents.includes('vision')) {
        setManualAgents((prev) => ['vision', ...prev]);
      }
    };
    reader.onerror = () => {
      setErrorMsg('Failed to read the uploaded image.');
    };
    reader.readAsDataURL(file);
  };

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsRunning(false);
  }, []);

  const executeWarRoomTask = async (rawTaskText: string) => {
    const trimmed = rawTaskText.trim();
    const effectiveTask =
      trimmed || (imageAttachment ? 'Analyze and explain this uploaded image.' : '');
    if (!effectiveTask) return;

    // Never allow multi-agent AI analysis to delay emergency assistance
    if (onEmergencyDetected?.(effectiveTask)) {
      handleStop();
      setPrompt('');
      return;
    }

    if (isRunning) return;

    setErrorMsg(null);
    setSavedToChat(false);
    setCopiedFinal(false);
    setFinalResponse(null);
    setLastTaskPrompt(effectiveTask);
    setWarRoomFeedback(null);
    setCrossReviews([]);
    setQualityCheck(null);
    setActivityLog([]);
    setAgentResults({});
    setExpandedAgentId(null);

    const detected = detectTextEmotion(effectiveTask);
    const activeMemories = memoryEnabled ? memories : [];
    const { relevantMemories } = memoryEnabled
      ? retrieveRelevantMemories(effectiveTask, activeMemories, { limit: 5 })
      : { relevantMemories: [] as MemoryItem[] };
    const relevantRules = learningEnabled
      ? retrieveRelevantLearningRules(effectiveTask, learningRules, { limit: 5 })
      : [];
    const learningRuleContexts = relevantRules.map((r) => ({
      id: r.id,
      category: r.category,
      rule: r.rule,
    }));

    const previewAnalysis = analyzeAndSelectAgents(effectiveTask, mode, {
      manualAgents,
      hasImage: Boolean(imageAttachment),
      relevantMemoriesCount: relevantMemories.length,
    });
    setAnalysis(previewAnalysis);

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);

    try {
      const result = await runWarRoomStream({
        message: effectiveTask,
        mode,
        manualAgents,
        languageMode,
        personalityMode,
        userEmotion: detected.emotion,
        memories: relevantMemories.map((m) => ({
          id: m.id,
          category: m.category,
          content: m.content,
        })),
        learningRules: learningRuleContexts,
        image: imageAttachment,
        signal: controller.signal,
        onActivity: (ev) => {
          setActivityLog((prev) => [...prev, ev]);
        },
        onAnalysis: (nextAnalysis) => {
          setAnalysis(nextAnalysis);
        },
        onAgentUpdate: (update) => {
          setAgentResults((prev) => ({
            ...prev,
            [update.agentId]: update,
          }));
        },
        onCrossReview: (reviews) => {
          setCrossReviews(reviews);
        },
        onQualityCheck: (qc) => {
          setQualityCheck(qc);
        },
      });

      if (abortRef.current === controller) {
        abortRef.current = null;
      }

      if (result.dualBrain) {
        onDualBrainStatusChange?.(result.dualBrain);
      }
      if (result.source === 'gemini') {
        onGeminiRestored();
      }
      if (relevantMemories.length > 0 && result.analysis.selectedAgents.includes('memory')) {
        onMemoriesRecalled(relevantMemories.map((m) => m.id));
      }
      if (relevantRules.length > 0) {
        onLearningRulesApplied(relevantRules.map((r) => r.id));
      }

      const finalMapped: Partial<Record<AgentId, AgentExecutionResult>> = {};
      for (const r of result.agentResults) {
        finalMapped[r.agentId] = r;
      }

      setAnalysis(result.analysis);
      setAgentResults(finalMapped);
      setCrossReviews(result.crossReviews);
      setQualityCheck(result.qualityCheck);
      setActivityLog(result.activityLog);
      setFinalResponse(result);
      setExpandedAgentId(result.agentResults[0]?.agentId ?? null);
      setIsRunning(false);
      onApplyRobotEmotion(result.emotion);
    } catch (err) {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsRunning(false);

      if (err instanceof ApiError && err.dualBrain) {
        onDualBrainStatusChange?.(err.dualBrain);
      }

      if (err instanceof ApiError && err.code === 'ABORTED_BY_USER') {
        setActivityLog((prev) => [
          ...prev,
          {
            id: `wr-abort-${Date.now()}`,
            step: 3,
            label: 'Stopped by user',
            status: 'error',
            timestamp: Date.now(),
          },
        ]);
        return;
      }

      onGeminiError?.(err);
      const baseMsg = err instanceof Error ? err.message : 'War Room request failed.';
      const msg = isQuotaError(err)
        ? `${baseMsg} A billing-enabled Google Cloud API tier raises Gemini rate and quota limits.`
        : baseMsg;
      setErrorMsg(msg);
      setActivityLog((prev) => [
        ...prev,
        {
          id: `wr-err-${Date.now()}`,
          step: 3,
          label: isQuotaError(err) ? 'Gemini quota exhausted' : 'Gemini unavailable',
          detail: msg,
          status: 'error',
          timestamp: Date.now(),
        },
      ]);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeWarRoomTask(prompt);
  };

  const handleCopyFinal = async () => {
    if (!finalResponse) return;
    try {
      await navigator.clipboard.writeText(finalResponse.finalReply);
      setCopiedFinal(true);
      window.setTimeout(() => setCopiedFinal(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSendToChat = () => {
    if (!finalResponse || savedToChat) return;
    const effectiveTask =
      prompt.trim() || (imageAttachment ? 'Analyze uploaded image' : 'War Room Task');
    onSaveToChatHistory(effectiveTask, finalResponse);
    setSavedToChat(true);
  };

  if (!open) return null;

  const selectedSet = new Set<AgentId>(
    mode === 'manual' && !isRunning && !analysis
      ? manualAgents
      : analysis?.selectedAgents || (mode === 'manual' ? manualAgents : []),
  );

  const completedResults = Object.values(agentResults).filter(
    (r): r is AgentExecutionResult => Boolean(r),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="MAX AI Agent War Room"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full sm:max-w-5xl h-[94dvh] sm:max-h-[90dvh] rounded-t-3xl sm:rounded-2xl border border-violet-400/25 bg-[#0B1026] shadow-2xl flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="px-4 py-3 border-b border-violet-500/20 bg-[#0F1532] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-violet-600/25 border border-violet-400/40 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-violet-200" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                MAX AI · Agent War Room
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                10 Specialized AI Agents · Cross-Review & Quality Validation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
                brainUiState === 'gemini_primary'
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  : brainUiState === 'gemini_reconnecting'
                    ? 'bg-violet-500/15 border-violet-400/35 text-violet-200'
                    : brainUiState === 'gemini_quota_exhausted'
                      ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                      : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
              }`}
            >
              {brainUiState === 'gemini_quota_exhausted' ||
              brainUiState === 'gemini_unavailable' ? (
                <WifiOff className="w-3 h-3" />
              ) : brainUiState === 'gemini_reconnecting' ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : null}
              <span>{finalResponse?.source === 'local' ? 'Gemini Unavailable' : brainUiLabel}</span>
            </span>
            {onRetryGemini && (brainUiState !== 'gemini_primary' || finalResponse?.source === 'local') && (
              <button
                type="button"
                onClick={onRetryGemini}
                disabled={isRetryingGemini || isRunning}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/30 text-[11px] font-medium text-violet-100 disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                <span>{isRetryingGemini ? 'Retrying…' : 'Retry Gemini'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close Agent War Room"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Workspace */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-4">
          {/* Task Input + Collaboration Mode Controls */}
          <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0A0F24] border border-violet-400/20">
                {(
                  [
                    { id: 'auto', label: 'Auto Mode', hint: 'Smart team or 1-agent fast path' },
                    { id: 'team', label: 'Team Mode', hint: 'Multi-agent collaboration' },
                    { id: 'manual', label: 'Manual Mode', hint: 'Pick agents below' },
                  ] as const
                ).map((item) => {
                  const active = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isRunning}
                      title={item.hint}
                      onClick={() => setMode(item.id)}
                      className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-violet-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <span className="text-[11px] text-slate-400">
                {mode === 'auto'
                  ? 'Auto Mode selects only the needed agent(s).'
                  : mode === 'team'
                    ? 'Team Mode coordinates multiple specialists + Quality Checker.'
                    : `Manual Mode: ${manualAgents.length} agent(s) selected below.`}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  disabled={isRunning}
                  placeholder="Describe a project, research topic, translation, or upload an image for the team..."
                  className="flex-1 min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0A0F24] border border-violet-400/25 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-500/30"
                />

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleImageSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-violet-200 transition-colors"
                    title="Upload an image for Vision Agent"
                  >
                    <ImagePlus className="w-4 h-4 text-sky-300" />
                    <span>{imageAttachment ? 'Change Image' : 'Image'}</span>
                  </button>

                  {isRunning ? (
                    <button
                      type="button"
                      onClick={handleStop}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!prompt.trim() && !imageAttachment}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-xs font-semibold text-white transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Launch Team</span>
                    </button>
                  )}
                </div>
              </div>

              {imageAttachment && (
                <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#0A0F24] border border-sky-400/30">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {imageAttachment.previewUrl && (
                      <img
                        src={imageAttachment.previewUrl}
                        alt={imageAttachment.name}
                        className="w-10 h-10 rounded-lg object-cover border border-white/10 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-sky-200 truncate">
                        {imageAttachment.name}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Vision Agent will inspect this image
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => setImageAttachment(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                    aria-label="Remove attached image"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Quick Scenarios */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400 mr-1">Try:</span>
                {QUICK_SCENARIOS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={isRunning}
                    onClick={() => {
                      setPrompt(item.prompt);
                      void executeWarRoomTask(item.prompt);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-[11px] text-violet-200 transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </form>

            {errorMsg && (
              <div
                role="alert"
                className="px-3 py-2.5 rounded-xl bg-rose-950/80 border border-rose-500/40 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="flex-1 min-w-[200px]">{errorMsg}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onRetryGemini && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        onRetryGemini();
                      }}
                      disabled={isRetryingGemini || isRunning}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold disabled:opacity-50 transition-colors"
                    >
                      <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                      <span>{isRetryingGemini ? 'Retrying…' : 'Retry Gemini'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setErrorMsg(null)}
                    className="p-1 rounded hover:bg-white/10"
                    aria-label="Dismiss error"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 10 Specialized Agents Grid */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                10 Specialized Agents
              </h3>
              {analysis && (
                <span className="text-[11px] text-slate-300 truncate">
                  {analysis.summary}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {SPECIALIZED_AGENTS.map((agent) => {
                const Icon = getAgentIcon(agent.id);
                const result = agentResults[agent.id];
                const isSelected = selectedSet.has(agent.id);
                const status: AgentStatus = result?.status || 'idle';
                const badge = getStatusBadge(status, isSelected);
                const progress = result?.progress ?? (isSelected ? 10 : 0);
                const isExpanded = expandedAgentId === agent.id;

                return (
                  <div
                    key={agent.id}
                    onClick={() => {
                      if (mode === 'manual' && !isRunning) {
                        handleToggleManualAgent(agent.id);
                      } else if (result?.output) {
                        setExpandedAgentId(isExpanded ? null : agent.id);
                      }
                    }}
                    className={`rounded-xl border p-3 transition-all flex flex-col justify-between gap-2 ${
                      mode === 'manual' && !isRunning ? 'cursor-pointer' : result?.output ? 'cursor-pointer' : ''
                    } ${
                      status === 'working' || status === 'reviewing'
                        ? 'bg-[#171F48] border-sky-400/55 shadow-lg shadow-sky-950/30'
                        : isSelected
                          ? 'bg-[#141A3B] border-violet-400/45'
                          : 'bg-[#0E132E]/70 border-slate-700/45 opacity-80'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isSelected ? 'text-violet-300' : 'text-slate-400'
                            }`}
                          />
                          <span className="text-xs font-semibold text-white truncate">
                            {agent.name.replace(' Agent', '')}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-medium shrink-0 ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                        {result?.assignedTask || agent.specialty}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-[#090D20] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            status === 'done'
                              ? 'bg-emerald-400'
                              : status === 'working' || status === 'reviewing'
                                ? 'bg-sky-400'
                                : isSelected
                                  ? 'bg-violet-500'
                                  : 'bg-slate-700'
                          }`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      {result?.output && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedAgentId(isExpanded ? null : agent.id);
                          }}
                          className="text-[11px] font-medium text-violet-300 hover:text-white"
                        >
                          {isExpanded ? 'Hide output' : 'View output'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Live Activity Log & Individual Agent Results */}
          {(activityLog.length > 0 || completedResults.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {/* Live Collaboration Log */}
              <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                    War Room Activity
                  </h3>
                  {isRunning && <Loader2 className="w-3.5 h-3.5 text-sky-300 animate-spin" />}
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {activityLog.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-start gap-2 text-xs bg-[#0A0F24] border border-violet-400/15 rounded-xl px-2.5 py-2"
                    >
                      {ev.status === 'running' ? (
                        <Loader2 className="w-3.5 h-3.5 text-sky-300 animate-spin shrink-0 mt-0.5" />
                      ) : ev.status === 'error' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      ) : ev.status === 'local' ? (
                        <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100">
                          Step {ev.step}: {ev.label}
                        </div>
                        {ev.detail && (
                          <div className="text-[11px] text-slate-400 break-words mt-0.5">
                            {ev.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Agent Outputs & Cross Review */}
              <section className="lg:col-span-2 rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                    Agent Outputs & Shared Findings
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {completedResults.length} contributor(s)
                  </span>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {completedResults.map((resItem) => {
                    const def = AGENT_BY_ID[resItem.agentId];
                    const isFocused = expandedAgentId === resItem.agentId;
                    return (
                      <div
                        key={resItem.agentId}
                        className={`rounded-xl border p-3 transition-colors ${
                          isFocused
                            ? 'bg-[#141C42] border-violet-400/50'
                            : 'bg-[#0A0F24] border-violet-400/15'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-semibold text-violet-200">
                            {def.name} · <span className="text-slate-400 font-normal">{def.role}</span>
                          </span>
                          <span className="text-[10px] text-emerald-300">
                            {resItem.status === 'done' ? 'Verified' : resItem.status}
                          </span>
                        </div>
                        {resItem.output ? (
                          <div className="text-xs text-slate-200">
                            <FormattedMessage text={resItem.output} />
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 italic">Working on assigned task…</p>
                        )}
                        {resItem.sharedFindings && (
                          <p className="mt-2 pt-1.5 border-t border-violet-400/15 text-[11px] text-sky-300">
                            Shared with team: {resItem.sharedFindings}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* Cross Review & Quality Check Summary */}
          {(crossReviews.length > 0 || qualityCheck) && (
            <section className="rounded-2xl border border-emerald-400/25 bg-[#0F1532] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-300" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                    Cross-Review & Quality Checker
                  </h3>
                </div>
                {qualityCheck && (
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-xs font-semibold text-emerald-200 tabular-nums">
                    Score: {qualityCheck.score}/100 · {qualityCheck.approved ? 'Approved' : 'Needs Review'}
                  </span>
                )}
              </div>

              {qualityCheck && (
                <p className="text-xs text-slate-200 leading-relaxed">{qualityCheck.notes}</p>
              )}

              {crossReviews.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {crossReviews.map((note, idx) => (
                    <div
                      key={`${note.reviewerId}-${note.targetAgentId}-${idx}`}
                      className="rounded-xl bg-[#0A0F24] border border-violet-400/15 px-3 py-2 text-[11px] text-slate-300"
                    >
                      <span className="font-semibold text-violet-200">
                        {AGENT_BY_ID[note.reviewerId].name.replace(' Agent', '')} →{' '}
                        {AGENT_BY_ID[note.targetAgentId].name.replace(' Agent', '')}:
                      </span>{' '}
                      <span>{note.note}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Final Combined Master AI Response */}
          {finalResponse && (
            <section className="rounded-2xl border border-violet-400/40 bg-[#13193B] p-4 space-y-3 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-400/20 pb-2.5">
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    Master AI Final Combined Response
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {finalResponse.source === 'gemini'
                      ? `Synthesized via Gemini (${finalResponse.model || 'Primary Brain'})`
                      : finalResponse.source === 'backup'
                        ? `Synthesized via ${finalResponse.brainLabel || 'Backup Brain'}${finalResponse.model ? ` (${finalResponse.model})` : ''}`
                        : 'Gemini response unavailable'}{' '}
                    · {finalResponse.analysis.selectedAgents.length} agent(s)
                    {finalResponse.usedMemoriesCount > 0
                      ? ` · ${finalResponse.usedMemoriesCount} memory recalled`
                      : ''}
                    {finalResponse.usedLearningRulesCount && finalResponse.usedLearningRulesCount > 0
                      ? ` · ${finalResponse.usedLearningRulesCount} learning rule(s) applied`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const res = onSubmitFeedback(
                        lastTaskPrompt,
                        finalResponse.finalReply,
                        'positive',
                        finalResponse.source,
                        undefined,
                        'helpful',
                      );
                      if (res.ok) setWarRoomFeedback('positive');
                    }}
                    className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] px-2 rounded-xl border transition-colors ${
                      warRoomFeedback === 'positive'
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-[#0A0F24] hover:bg-[#1E2654] border-violet-400/25 text-slate-300'
                    }`}
                    aria-label="Helpful War Room result"
                    title="Helpful result"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const res = onSubmitFeedback(
                        lastTaskPrompt,
                        finalResponse.finalReply,
                        'negative',
                        finalResponse.source,
                        'War Room response needs improvement',
                        'unhelpful',
                      );
                      if (res.ok) setWarRoomFeedback('negative');
                    }}
                    className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] px-2 rounded-xl border transition-colors ${
                      warRoomFeedback === 'negative'
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                        : 'bg-[#0A0F24] hover:bg-[#1E2654] border-violet-400/25 text-slate-300'
                    }`}
                    aria-label="War Room result needs improvement"
                    title="Needs improvement"
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onSpeakFinalReply(
                        finalResponse.speechText || finalResponse.finalReply,
                        finalResponse.detectedLanguage,
                        finalResponse.source === 'local',
                      )
                    }
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-[#0A0F24] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-violet-200 transition-colors"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Speak</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyFinal()}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-[#0A0F24] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-slate-200 transition-colors"
                  >
                    {copiedFinal ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleSendToChat}
                    disabled={savedToChat}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:bg-emerald-600/30 disabled:text-emerald-200 text-xs font-semibold text-white transition-colors"
                  >
                    {savedToChat ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Saved to Chat</span>
                      </>
                    ) : (
                      <>
                        <MessageSquarePlus className="w-3.5 h-3.5" />
                        <span>Add to Chat</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <FormattedMessage text={finalResponse.finalReply} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
