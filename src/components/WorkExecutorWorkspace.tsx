import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Archive,
  Bot,
  Briefcase,
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  History as HistoryIcon,
  Layers,
  Loader2,
  MessageSquarePlus,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import {
  approveExecutorOperation,
  cancelExecutorTask,
  deleteSavedExecutorTask,
  fetchExecutorCapabilities,
  fetchExecutorTask,
  getExecutorFileDownloadUrl,
  getExecutorZipBundleUrl,
  listExecutorTasks,
  loadExecutorContextHistory,
  pauseExecutorTask,
  resumeExecutorTask,
  saveExecutorContextHistory,
  startExecutorTask,
  subscribeExecutorEvents,
} from '../services/executorApi';
import { retrieveRelevantMemories } from '../services/memoryBrain';
import { retrieveRelevantLearningRules } from '../services/selfImproving';
import { AGENT_BY_ID } from '../services/warRoomAgents';
import type {
  BrainUiStatus,
  DualBrainStatus,
  LanguageMode,
  LearningRule,
  MemoryItem,
  PersonalityMode,
  RobotEmotion,
} from '../types/robot';
import type {
  ExecutorArtifactFile,
  ExecutorFileFormat,
  ExecutorSavedContextSummary,
  ExecutorTaskSnapshot,
  ExecutorTaskStatus,
  ExecutorToolCapability,
} from '../types/executor';
import { FormattedMessage } from './FormattedMessage';

interface WorkExecutorWorkspaceProps {
  open: boolean;
  memories: MemoryItem[];
  memoryEnabled: boolean;
  learningRules: LearningRule[];
  learningEnabled: boolean;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  brainUiState?: BrainUiStatus;
  brainUiLabel?: string;
  isRetryingGemini?: boolean;
  onRetryGemini?: () => void;
  onClose: () => void;
  onDualBrainStatusChange?: (status: DualBrainStatus) => void;
  onMemoriesRecalled: (ids: string[]) => void;
  onLearningRulesApplied: (ids: string[]) => void;
  onApplyRobotEmotion: (emotion: RobotEmotion) => void;
  onSpeakStatus: (
    text: string,
    lang: Exclude<LanguageMode, 'auto'>,
    isLocal: boolean,
  ) => void;
  onSaveTaskToChat: (task: ExecutorTaskSnapshot) => void;
  onEmergencyDetected?: (rawText: string) => boolean;
}

type ExecutorTab = 'plan' | 'files' | 'execution' | 'report' | 'history';

const FORMAT_OPTIONS: Array<{ id: ExecutorFileFormat; label: string }> = [
  { id: 'pdf', label: 'PDF' },
  { id: 'docx', label: 'DOCX' },
  { id: 'csv', label: 'CSV' },
  { id: 'json', label: 'JSON' },
  { id: 'txt', label: 'TXT' },
  { id: 'py', label: 'Python' },
  { id: 'js', label: 'JavaScript' },
  { id: 'zip', label: 'ZIP Bundle' },
];

const QUICK_TASKS: Array<{
  label: string;
  prompt: string;
  formats: ExecutorFileFormat[];
}> = [
  {
    label: 'AI Study Assistant (Python ZIP)',
    prompt:
      'Create a complete AI Personal Study Assistant project in Python with README.md, requirements.txt, working calculator and study planner modules, automated unit tests, sandbox execution, and downloadable ZIP archive',
    formats: ['py', 'md', 'txt', 'json', 'zip'],
  },
  {
    label: 'Python Data Analyzer + PDF/CSV',
    prompt:
      'Analyze quarterly sales 12400, 15800, 14200, 19600, 22100 using a verified Python script, run unit tests, and export CSV, JSON, and PDF summary deliverables',
    formats: ['py', 'csv', 'json', 'pdf'],
  },
  {
    label: 'Interactive Web Project ZIP',
    prompt:
      'Build a complete responsive Task & Expense Tracker website project structure with HTML, CSS, JavaScript modules, automated Node tests, and ZIP archive',
    formats: ['html', 'css', 'js', 'json', 'zip'],
  },
  {
    label: 'Researched Brief (PDF + DOCX)',
    prompt:
      'Research renewable microgrid adoption trends, cite verifiable sources, and deliver structured PDF and Word DOCX briefing documents',
    formats: ['pdf', 'docx', 'txt'],
  },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getStatusBadge(status: ExecutorTaskStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'completed':
      return {
        label: 'Completed',
        className: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
      };
    case 'awaiting_approval':
      return {
        label: 'Approval Needed',
        className: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
      };
    case 'paused':
      return {
        label: 'Paused',
        className: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
      };
    case 'interrupted':
      return {
        label: 'Interrupted · Resumable',
        className: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        className: 'bg-slate-700/50 border-slate-500/40 text-slate-300',
      };
    case 'failed':
      return {
        label: 'Failed',
        className: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
      };
    case 'verifying':
      return {
        label: 'Verifying',
        className: 'bg-violet-500/25 border-violet-400/45 text-violet-200',
      };
    case 'executing':
      return {
        label: 'Executing',
        className: 'bg-violet-600/30 border-violet-400/50 text-violet-100',
      };
    default:
      return {
        label: 'Planning',
        className: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
      };
  }
}

export function WorkExecutorWorkspace({
  open,
  memories,
  memoryEnabled,
  learningRules,
  learningEnabled,
  languageMode,
  personalityMode,
  brainUiState = 'gemini_reconnecting',
  brainUiLabel = 'Gemini Reconnecting',
  isRetryingGemini = false,
  onRetryGemini,
  onClose,
  onDualBrainStatusChange,
  onMemoriesRecalled,
  onLearningRulesApplied,
  onApplyRobotEmotion,
  onSpeakStatus,
  onSaveTaskToChat,
  onEmergencyDetected,
}: WorkExecutorWorkspaceProps) {
  const [prompt, setPrompt] = useState('');
  const [selectedFormats, setSelectedFormats] = useState<ExecutorFileFormat[]>([]);
  const [autoApproveSteps, setAutoApproveSteps] = useState(false);
  const [reusedContextTaskId, setReusedContextTaskId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ExecutorTab>('plan');
  const [task, setTask] = useState<ExecutorTaskSnapshot | null>(null);
  const [historyTasks, setHistoryTasks] = useState<ExecutorTaskSnapshot[]>([]);
  const [localSavedContexts, setLocalSavedContexts] = useState<ExecutorSavedContextSummary[]>(
    loadExecutorContextHistory,
  );
  const [capabilities, setCapabilities] = useState<ExecutorToolCapability[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [pendingDeleteTaskId, setPendingDeleteTaskId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null);
  const [savedToChat, setSavedToChat] = useState(false);

  const unsubscribeRef = useRef<(() => void) | null>(null);
  const lastTerminalAnnouncedRef = useRef<string>('');

  const cleanupStream = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
  }, []);

  const refreshHistoryAndTools = useCallback(async () => {
    try {
      const [tasksRes, toolsRes] = await Promise.all([
        listExecutorTasks(),
        fetchExecutorCapabilities(),
      ]);
      setHistoryTasks(tasksRes);
      setCapabilities(toolsRes);
      if (tasksRes.length > 0) {
        saveExecutorContextHistory(tasksRes);
        setLocalSavedContexts(loadExecutorContextHistory());
      }
      if (!task && tasksRes.length > 0) {
        setTask(tasksRes[0]);
        if (tasksRes[0].files.length > 0) {
          setSelectedFilePath(tasksRes[0].files[0].path);
        }
      }
    } catch {
      // non-fatal initial refresh failure
    }
  }, [task]);

  useEffect(() => {
    if (!open) {
      cleanupStream();
      return;
    }
    void refreshHistoryAndTools();
    return () => {
      cleanupStream();
    };
  }, [open, refreshHistoryAndTools, cleanupStream]);

  const attachEventStream = useCallback(
    (taskId: string) => {
      cleanupStream();
      unsubscribeRef.current = subscribeExecutorEvents(taskId, {
        onSnapshot: (snap) => {
          setTask(snap);
          if (snap.dualBrain) {
            onDualBrainStatusChange?.(snap.dualBrain);
          }
          onApplyRobotEmotion(snap.emotion);
          if (snap.files.length > 0) {
            setSelectedFilePath((prev) =>
              snap.files.some((f) => f.path === prev) ? prev : snap.files[0].path,
            );
          }
        },
        onDone: (finalSnap) => {
          if (finalSnap) {
            setTask(finalSnap);
            if (finalSnap.dualBrain) {
              onDualBrainStatusChange?.(finalSnap.dualBrain);
            }
            onApplyRobotEmotion(finalSnap.emotion);

            const key = `${finalSnap.id}:${finalSnap.status}`;
            if (lastTerminalAnnouncedRef.current !== key) {
              lastTerminalAnnouncedRef.current = key;
              const lang: Exclude<LanguageMode, 'auto'> =
                finalSnap.languageMode === 'tamil' || finalSnap.languageMode === 'tanglish'
                  ? finalSnap.languageMode
                  : 'english';
              if (finalSnap.status === 'completed' && finalSnap.report) {
                onSpeakStatus(
                  `Task completed. ${finalSnap.report.headline}. ${finalSnap.files.length} deliverable files ready.`,
                  lang,
                  finalSnap.source === 'local',
                );
              } else if (finalSnap.status === 'failed') {
                onSpeakStatus(
                  `Work Executor stopped with an issue: ${finalSnap.currentStepLabel}`,
                  lang,
                  true,
                );
              }
            }
          }
          void listExecutorTasks()
            .then((all) => {
              setHistoryTasks(all);
              saveExecutorContextHistory(all);
              setLocalSavedContexts(loadExecutorContextHistory());
            })
            .catch(() => {});
        },
        onError: (errMsg) => {
          setUiError(errMsg);
        },
      });
    },
    [cleanupStream, onApplyRobotEmotion, onDualBrainStatusChange, onSpeakStatus],
  );

  // Sync selected file whenever active task files update
  useEffect(() => {
    if (!task) return;
    if (task.files.length > 0 && !task.files.some((f) => f.path === selectedFilePath)) {
      setSelectedFilePath(task.files[0].path);
    }
  }, [task, selectedFilePath]);

  const selectedFile: ExecutorArtifactFile | null = useMemo(() => {
    if (!task || task.files.length === 0) return null;
    return task.files.find((f) => f.path === selectedFilePath) || task.files[0];
  }, [task, selectedFilePath]);

  const toggleFormat = (fmt: ExecutorFileFormat) => {
    setSelectedFormats((prev) =>
      prev.includes(fmt) ? prev.filter((item) => item !== fmt) : [...prev, fmt],
    );
  };

  const handleStartTask = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isSubmitting) return;

    // Client-side immediate Emergency Safety Protocol interception
    if (onEmergencyDetected?.(trimmed)) {
      onClose();
      return;
    }

    setUiError(null);
    setSavedToChat(false);
    setIsSubmitting(true);
    try {
      const { relevantMemories } = memoryEnabled
        ? retrieveRelevantMemories(trimmed, memories, { limit: 5 })
        : { relevantMemories: [] as MemoryItem[] };
      const relevantRules = learningEnabled
        ? retrieveRelevantLearningRules(trimmed, learningRules, { limit: 5 })
        : [];
      if (relevantMemories.length > 0) {
        onMemoriesRecalled(relevantMemories.map((m) => m.id));
      }
      if (relevantRules.length > 0) {
        onLearningRulesApplied(relevantRules.map((r) => r.id));
      }

      const startResult = await startExecutorTask({
        prompt: trimmed,
        requestedFormats: selectedFormats.length > 0 ? selectedFormats : undefined,
        languageMode,
        personalityMode,
        memories: relevantMemories.map((m) => ({
          id: m.id,
          category: m.category,
          content: m.content,
        })),
        learningRules: relevantRules.map((r) => ({
          id: r.id,
          category: r.category,
          rule: r.rule,
        })),
        reusedContextTaskId: reusedContextTaskId || undefined,
        autoApproveSteps,
      });

      if (startResult.emergencyTriggered) {
        onEmergencyDetected?.(trimmed);
        onClose();
        return;
      }

      setTask(startResult.task);
      setActiveTab('plan');
      attachEventStream(startResult.task.id);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Unable to start Work Executor.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePause = async () => {
    if (!task) return;
    try {
      const next = await pauseExecutorTask(task.id);
      setTask(next);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to pause task.');
    }
  };

  const handleResume = async (targetTaskId?: string) => {
    const id = targetTaskId || task?.id;
    if (!id) return;
    setUiError(null);
    try {
      const next = await resumeExecutorTask(id);
      setTask(next);
      setActiveTab('plan');
      attachEventStream(next.id);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to resume task.');
    }
  };

  const handleCancel = async () => {
    if (!task) return;
    try {
      const next = await cancelExecutorTask(task.id);
      setTask(next);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to cancel task.');
    }
  };

  const handleApproval = async (decision: 'approve_once' | 'approve_all' | 'deny') => {
    if (!task) return;
    setUiError(null);
    try {
      const next = await approveExecutorOperation(task.id, decision);
      setTask(next);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to submit approval decision.');
    }
  };

  const handleConfirmDeleteTask = async (taskId: string) => {
    setUiError(null);
    try {
      await deleteSavedExecutorTask(taskId, true);
      setPendingDeleteTaskId(null);
      if (task?.id === taskId) {
        cleanupStream();
        setTask(null);
        setSelectedFilePath('');
      }
      const remaining = historyTasks.filter((t) => t.id !== taskId);
      setHistoryTasks(remaining);
      saveExecutorContextHistory(remaining);
      setLocalSavedContexts(loadExecutorContextHistory());
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to delete saved task.');
    }
  };

  const handleSelectHistoryTask = async (taskId: string) => {
    setUiError(null);
    setSavedToChat(false);
    try {
      const fetched = await fetchExecutorTask(taskId);
      setTask(fetched);
      if (fetched.files.length > 0) {
        setSelectedFilePath(fetched.files[0].path);
      }
      if (['planning', 'executing', 'verifying', 'awaiting_approval'].includes(fetched.status)) {
        attachEventStream(fetched.id);
      }
      setActiveTab('plan');
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to load task snapshot.');
    }
  };

  if (!open) return null;

  const badge = task ? getStatusBadge(task.status) : null;
  const isActiveRun =
    task !== null &&
    ['planning', 'executing', 'verifying', 'awaiting_approval', 'paused'].includes(task.status);

  const reusableContexts: ExecutorSavedContextSummary[] =
    historyTasks.length > 0
      ? historyTasks.map((t) => ({
          taskId: t.id,
          title: t.title,
          prompt: t.prompt,
          deliverableSummary: t.report?.executionSummary || t.currentStepLabel,
          fileNames: t.files.map((f) => f.name),
          updatedAt: t.updatedAt,
        }))
      : localSavedContexts;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="MAX Autonomous Work Executor"
    >
      <div className="w-full max-w-6xl h-[92dvh] max-w-[98vw] rounded-2xl border border-violet-400/25 bg-[#0A0F24] text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Header */}
        <header className="shrink-0 px-3 sm:px-5 py-3 bg-[#0F1532] border-b border-violet-500/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-violet-600/25 border border-violet-400/35 flex items-center justify-center shrink-0">
              <Briefcase className="w-4 h-4 text-violet-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                  Autonomous Work Executor
                </h2>
                {badge && (
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Plan · Execute Tools · Run & Fix Code · Deliver Verified Files
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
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
              <span>{task?.source === 'local' ? 'Gemini Unavailable' : brainUiLabel}</span>
            </span>
            {onRetryGemini && (brainUiState !== 'gemini_primary' || task?.source === 'local') && (
              <button
                type="button"
                onClick={onRetryGemini}
                disabled={isRetryingGemini || isActiveRun}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/30 text-[11px] font-medium text-violet-100 disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                <span>{isRetryingGemini ? 'Retrying…' : 'Retry Gemini'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 shrink-0 transition-colors"
              aria-label="Close Work Executor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Body */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Task Prompt & Deliverable Options */}
          <section className="shrink-0 px-3 sm:px-5 py-3 bg-[#0B1026] border-b border-violet-500/15 space-y-2.5">
            <form onSubmit={(e) => void handleStartTask(e)} className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe the completed task you want MAX to build, analyze, research & deliver…"
                  maxLength={3500}
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#141A3B] border border-violet-400/25 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-500/30"
                />
                <button
                  type="submit"
                  disabled={!prompt.trim() || isSubmitting}
                  className="min-h-[44px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Starting…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Execute Task</span>
                    </>
                  )}
                </button>
              </div>

              {/* Deliverable Format & Context Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400 font-medium mr-0.5">Outputs:</span>
                  {FORMAT_OPTIONS.map((opt) => {
                    const active = selectedFormats.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleFormat(opt.id)}
                        className={`min-h-[28px] px-2 rounded-lg border text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-violet-600/35 border-violet-400/60 text-white'
                            : 'bg-[#141A3B] border-violet-400/15 text-slate-300 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {reusableContexts.length > 0 && (
                    <select
                      aria-label="Reuse context from saved task"
                      value={reusedContextTaskId}
                      onChange={(e) => setReusedContextTaskId(e.target.value)}
                      className="min-h-[30px] max-w-[200px] px-2 rounded-lg bg-[#141A3B] border border-violet-400/20 text-[11px] text-slate-200 focus:outline-none focus:border-violet-400"
                    >
                      <option value="">No prior task context</option>
                      {reusableContexts.map((ctx) => (
                        <option key={ctx.taskId} value={ctx.taskId}>
                          Reuse: {ctx.title.slice(0, 32)}
                        </option>
                      ))}
                    </select>
                  )}

                  <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoApproveSteps}
                      onChange={(e) => setAutoApproveSteps(e.target.checked)}
                      className="h-3.5 w-3.5 accent-violet-500 rounded"
                    />
                    <span>Auto-approve sandbox execution</span>
                  </label>
                </div>
              </div>
            </form>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[11px] text-slate-400 shrink-0">Presets:</span>
              {QUICK_TASKS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setPrompt(preset.prompt);
                    setSelectedFormats(preset.formats);
                  }}
                  className="min-h-[28px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-[11px] text-violet-200 whitespace-nowrap shrink-0 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </section>

          {/* Error Notice */}
          {uiError && (
            <div
              role="alert"
              className="mx-3 sm:mx-5 mt-2.5 px-3 py-2 rounded-xl bg-rose-950/90 border border-rose-500/45 text-xs text-rose-100 flex items-center justify-between gap-2 shrink-0"
            >
              <span>{uiError}</span>
              <button
                type="button"
                onClick={() => setUiError(null)}
                className="p-1 rounded hover:bg-white/10"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Approval Required Gate */}
          {task?.status === 'awaiting_approval' && task.pendingApproval && (
            <div
              role="alert"
              className="mx-3 sm:mx-5 mt-2.5 p-3 rounded-xl bg-amber-950/85 border border-amber-400/50 text-xs text-amber-50 space-y-2 shrink-0"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-semibold text-amber-100">
                      Approval Required: {task.pendingApproval.title}
                    </div>
                    <p className="text-amber-200/90 mt-0.5 leading-snug">
                      {task.pendingApproval.description}
                    </p>
                    {task.pendingApproval.commandPreview && (
                      <code className="inline-block mt-1 px-2 py-0.5 rounded bg-black/40 text-amber-200 font-mono text-[11px]">
                        {task.pendingApproval.commandPreview}
                      </code>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleApproval('approve_once')}
                  className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors"
                >
                  Approve This Step
                </button>
                <button
                  type="button"
                  onClick={() => void handleApproval('approve_all')}
                  className="min-h-[34px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold transition-colors"
                >
                  Approve All Task Steps
                </button>
                <button
                  type="button"
                  onClick={() => void handleApproval('deny')}
                  className="min-h-[34px] px-3 rounded-lg bg-rose-700 hover:bg-rose-600 text-white font-semibold transition-colors"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {/* Active Task Progress Bar & Controls */}
          {task && (
            <div className="shrink-0 mx-3 sm:mx-5 mt-2.5 px-3 py-2.5 rounded-xl bg-[#0F1532] border border-violet-400/20 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-white truncate">{task.title}</span>
                  <span className="text-violet-300 tabular-nums shrink-0">
                    {task.progressPercent}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#141A3B] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      task.status === 'failed'
                        ? 'bg-rose-500'
                        : task.status === 'completed'
                          ? 'bg-emerald-500'
                          : 'bg-violet-500'
                    }`}
                    style={{ width: `${task.progressPercent}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                  <span className="text-violet-200 font-medium">
                    {task.activeAgentRole || 'Coordinator'}
                  </span>
                  <span>·</span>
                  <span className="truncate">{task.currentStepLabel}</span>
                  <span>·</span>
                  <span>{task.brainLabel}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {task.zipBundleUrl && (
                  <a
                    href={getExecutorZipBundleUrl(task.id)}
                    download={`${task.id}-deliverables.zip`}
                    className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>ZIP ({formatBytes(task.zipBundleSizeBytes)})</span>
                  </a>
                )}

                {isActiveRun && task.status !== 'paused' && (
                  <button
                    type="button"
                    onClick={() => void handlePause()}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs text-slate-200 inline-flex items-center gap-1"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </button>
                )}

                {(task.status === 'paused' || task.status === 'interrupted') && (
                  <button
                    type="button"
                    onClick={() => void handleResume()}
                    className="min-h-[36px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Resume Task</span>
                  </button>
                )}

                {isActiveRun && (
                  <button
                    type="button"
                    onClick={() => void handleCancel()}
                    className="min-h-[36px] px-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/35 text-xs text-rose-200 inline-flex items-center gap-1"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Sub-Navigation Tabs */}
          <nav
            aria-label="Work Executor Views"
            className="shrink-0 px-3 sm:px-5 pt-2.5 flex items-center gap-1.5 overflow-x-auto border-b border-violet-500/15"
          >
            {(
              [
                { id: 'plan', label: 'Plan & Agents', icon: Layers, count: task?.plan?.subtasks.length },
                { id: 'files', label: 'Files & Downloads', icon: FolderOpen, count: task?.files.length },
                { id: 'execution', label: 'Execution & Tests', icon: Terminal },
                { id: 'report', label: 'Research & Report', icon: FileText },
                { id: 'history', label: 'History', icon: HistoryIcon, count: historyTasks.length },
              ] as Array<{ id: ExecutorTab; label: string; icon: typeof Layers; count?: number }>
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-t-xl border-b-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'border-violet-400 bg-[#0F1532] text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-violet-300" />
                  <span>{t.label}</span>
                  {typeof t.count === 'number' && t.count > 0 && (
                    <span className="text-[11px] text-violet-300 tabular-nums">
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Main Tab Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-4">
            {/* TAB 1: PLAN & AGENTS */}
            {activeTab === 'plan' && (
              <>
                {!task ? (
                  <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-5 text-center space-y-2">
                    <Briefcase className="w-8 h-8 text-violet-300 mx-auto" />
                    <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                      Ready to Execute Real Work
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto leading-relaxed">
                      Enter a task above or pick a preset. MAX&apos;s specialized agents will plan
                      sequential and parallel subtasks, run &amp; self-correct code inside an isolated
                      sandbox, gather cited research, and deliver verified downloadable files.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Subtask Execution DAG */}
                    <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-white">
                          Autonomous Execution Plan
                        </h3>
                        <span className="text-[11px] text-violet-300">
                          {task.plan?.deliverableKind.replace(/_/g, ' ')}
                        </span>
                      </div>

                      {task.plan && (
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {task.plan.summary}
                        </p>
                      )}

                      <ol className="space-y-2">
                        {task.plan?.subtasks.map((sub) => {
                          const agent = AGENT_BY_ID[sub.agentId];
                          return (
                            <li
                              key={sub.id}
                              className="p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/15 space-y-1"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-white flex items-center gap-1.5 flex-wrap">
                                    <span className="text-violet-300 tabular-nums">
                                      {sub.stepNumber}.
                                    </span>
                                    <span>{sub.title}</span>
                                    {sub.parallelGroup && (
                                      <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-[10px] text-violet-200">
                                        Parallel
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400 mt-0.5">
                                    {sub.assignedRole} · Reuses {agent?.name || sub.agentId}
                                    {sub.retries > 0 ? ` · Retries: ${sub.retries}` : ''}
                                  </div>
                                </div>

                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${
                                    sub.status === 'completed'
                                      ? 'bg-emerald-500/20 text-emerald-200'
                                      : sub.status === 'running'
                                        ? 'bg-violet-500/25 text-violet-100'
                                        : sub.status === 'failed'
                                          ? 'bg-rose-500/25 text-rose-200'
                                          : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {sub.status}
                                </span>
                              </div>
                              {sub.outputSummary && (
                                <p className="text-[11px] text-emerald-200/90 leading-snug">
                                  {sub.outputSummary}
                                </p>
                              )}
                              {sub.error && (
                                <p className="text-[11px] text-rose-300 leading-snug">
                                  {sub.error}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </div>

                    {/* Multi-Agent Collaboration & Errors */}
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                        <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                          <Bot className="w-4 h-4 text-violet-300" />
                          <span>Multi-Agent Handoffs</span>
                        </h3>
                        {task.agentLogs.length === 0 ? (
                          <p className="text-xs text-slate-400">Waiting for agent logs…</p>
                        ) : (
                          <ul className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                            {task.agentLogs.map((log) => (
                              <li
                                key={log.id}
                                className="p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/15 text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-violet-200">
                                    {log.role} ({log.agentName})
                                  </span>
                                  <span className="text-[10px] text-slate-400 uppercase">
                                    {log.status}
                                  </span>
                                </div>
                                <p className="text-slate-200 leading-snug">{log.message}</p>
                                {log.handoffTo && (
                                  <p className="text-[11px] text-sky-300">
                                    Handoff → {log.handoffTo}
                                    {log.handoffSummary ? `: ${log.handoffSummary}` : ''}
                                  </p>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {task.errors.length > 0 && (
                        <div className="rounded-2xl border border-amber-400/30 bg-amber-950/30 p-4 space-y-2">
                          <h3 className="font-display text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4" />
                            <span>Detected Issues &amp; Recovery</span>
                          </h3>
                          <ul className="space-y-1.5 text-xs">
                            {task.errors.map((err) => (
                              <li key={err.id} className="text-amber-100/90 leading-snug">
                                <span className="font-semibold">[{err.stage}]</span> {err.message}{' '}
                                {err.recovered && (
                                  <span className="text-emerald-300 font-semibold">(Recovered)</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* TAB 2: FILES & DOWNLOADS */}
            {activeTab === 'files' && (
              <>
                {!task || task.files.length === 0 ? (
                  <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-5 text-center text-xs sm:text-sm text-slate-300">
                    No deliverables generated yet. Execute a task to inspect and download real
                    verified files.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4">
                    <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3 space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-violet-300">
                          Verified Files ({task.files.length})
                        </h3>
                        {task.zipBundleUrl && (
                          <a
                            href={getExecutorZipBundleUrl(task.id)}
                            download={`${task.id}-deliverables.zip`}
                            className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>All ZIP</span>
                          </a>
                        )}
                      </div>

                      <ul className="space-y-1.5">
                        {task.files.map((file) => {
                          const active = selectedFile?.path === file.path;
                          return (
                            <li
                              key={file.path}
                              className={`rounded-xl border transition-colors ${
                                active
                                  ? 'bg-violet-600/25 border-violet-400/50'
                                  : 'bg-[#141A3B] border-violet-400/15 hover:border-violet-400/35'
                              }`}
                            >
                              <div className="p-2.5 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedFilePath(file.path)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="text-xs font-semibold text-white truncate">
                                    {file.name}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                    {file.format.toUpperCase()} · {formatBytes(file.sizeBytes)} ·{' '}
                                    {file.verifiedOnDisk ? 'Verified on disk' : 'Pending'}
                                  </div>
                                </button>
                                <a
                                  href={getExecutorFileDownloadUrl(task.id, file.path)}
                                  download={file.name}
                                  className="min-h-[34px] min-w-[34px] rounded-lg bg-[#0A0F24] hover:bg-violet-600 border border-violet-400/25 flex items-center justify-center text-violet-200 hover:text-white shrink-0 transition-colors"
                                  aria-label={`Download ${file.name}`}
                                  title={`Download ${file.name}`}
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* Preview Pane */}
                    <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 flex flex-col min-h-[280px] space-y-3">
                      {selectedFile && (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-violet-400/15">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {selectedFile.path}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                Created by {selectedFile.generatedByRole} ·{' '}
                                {formatBytes(selectedFile.sizeBytes)} · {selectedFile.mimeType}
                              </div>
                            </div>
                            <a
                              href={getExecutorFileDownloadUrl(task.id, selectedFile.path)}
                              download={selectedFile.name}
                              className="min-h-[36px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download {selectedFile.format.toUpperCase()}</span>
                            </a>
                          </div>

                          <pre className="flex-1 overflow-auto rounded-xl bg-[#070B1A] border border-violet-400/15 p-3 text-xs text-slate-200 font-mono whitespace-pre-wrap break-words leading-relaxed">
                            {selectedFile.previewText}
                          </pre>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* TAB 3: EXECUTION & TESTS */}
            {activeTab === 'execution' && (
              <>
                {!task?.codeExecution ? (
                  <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-5 text-center text-xs sm:text-sm text-slate-300">
                    No code execution step was required or run for this task yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                          <Code2 className="w-4 h-4 text-violet-300" />
                          <span>Sandbox Verification Status</span>
                        </h3>
                        <span
                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                            task.codeExecution.mode === 'executed_and_verified'
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                              : task.codeExecution.mode === 'generated_only'
                                ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                                : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                          }`}
                        >
                          {task.codeExecution.mode === 'executed_and_verified'
                            ? 'Executed & Verified in Sandbox'
                            : task.codeExecution.mode === 'generated_only'
                              ? 'Generated Only (Not Executed)'
                              : 'Execution Failed'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {task.codeExecution.honestNote}
                      </p>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/15">
                          <div className="text-slate-400 text-[10px]">Runtime</div>
                          <div className="font-semibold text-white mt-0.5 uppercase">
                            {task.codeExecution.runtime}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/15">
                          <div className="text-slate-400 text-[10px]">Tests Passed / Failed</div>
                          <div className="font-semibold text-white mt-0.5 tabular-nums">
                            {task.codeExecution.passedTests} / {task.codeExecution.failedTests}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/15">
                          <div className="text-slate-400 text-[10px]">Attempts</div>
                          <div className="font-semibold text-white mt-0.5 tabular-nums">
                            {task.codeExecution.attempts}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/15">
                          <div className="text-slate-400 text-[10px]">Duration</div>
                          <div className="font-semibold text-white mt-0.5 tabular-nums">
                            {task.codeExecution.durationMs} ms
                          </div>
                        </div>
                      </div>

                      {task.codeExecution.commandLabel && (
                        <div className="text-xs font-mono text-violet-200 bg-[#070B1A] border border-violet-400/15 rounded-xl px-3 py-2">
                          $ {task.codeExecution.commandLabel}
                        </div>
                      )}

                      {task.codeExecution.stdout && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold text-emerald-300">STDOUT</div>
                          <pre className="rounded-xl bg-[#070B1A] border border-violet-400/15 p-3 text-xs text-slate-200 font-mono whitespace-pre-wrap max-h-56 overflow-auto">
                            {task.codeExecution.stdout}
                          </pre>
                        </div>
                      )}

                      {task.codeExecution.stderr && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold text-rose-300">STDERR</div>
                          <pre className="rounded-xl bg-rose-950/30 border border-rose-500/25 p-3 text-xs text-rose-100 font-mono whitespace-pre-wrap max-h-48 overflow-auto">
                            {task.codeExecution.stderr}
                          </pre>
                        </div>
                      )}

                      {task.codeExecution.fixHistory.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-violet-400/15">
                          <h4 className="text-xs font-semibold text-amber-200">
                            Self-Correction &amp; Retry Log
                          </h4>
                          <ul className="space-y-1.5 text-xs">
                            {task.codeExecution.fixHistory.map((fix) => (
                              <li
                                key={fix.attempt}
                                className="p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/15 space-y-0.5"
                              >
                                <div className="font-semibold text-white">
                                  Attempt #{fix.attempt} ·{' '}
                                  {fix.succeeded ? (
                                    <span className="text-emerald-300">Resolved</span>
                                  ) : (
                                    <span className="text-amber-300">Retried</span>
                                  )}
                                </div>
                                <div className="text-slate-300">
                                  Error: {fix.errorDetected}
                                </div>
                                <div className="text-violet-200">Fix: {fix.fixApplied}</div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* TAB 4: RESEARCH, REPORT & TOOL CAPABILITIES */}
            {activeTab === 'report' && (
              <div className="space-y-4">
                {task?.research && (
                  <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                        <Globe className="w-4 h-4 text-violet-300" />
                        <span>Research Findings</span>
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          task.research.performedLiveSearch
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {task.research.performedLiveSearch
                          ? 'Live Cited Web Search'
                          : 'Offline Synthesis (No Fabricated URLs)'}
                      </span>
                    </div>

                    <div className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      <FormattedMessage text={task.research.findings} />
                    </div>

                    {task.research.limitationNote && (
                      <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-400/30 rounded-xl px-3 py-2">
                        {task.research.limitationNote}
                      </p>
                    )}

                    {task.research.sources.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-violet-200">
                          Verified Source Citations ({task.research.sources.length})
                        </div>
                        <ul className="space-y-1">
                          {task.research.sources.map((src) => (
                            <li key={src.url}>
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs text-sky-300 hover:text-sky-200 underline break-all"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span>{src.title || src.url}</span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {task?.dataAnalysis?.performed && (
                  <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-2">
                    <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
                      <span>Deterministic Data &amp; Calculation Output</span>
                    </h3>
                    <p className="text-xs text-slate-200">{task.dataAnalysis.summary}</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {task.dataAnalysis.metrics.map((m) => (
                        <div
                          key={m.label}
                          className="p-2 rounded-xl bg-[#141A3B] border border-violet-400/15"
                        >
                          <div className="text-[10px] text-slate-400">{m.label}</div>
                          <div className="text-xs font-semibold text-white tabular-nums mt-0.5">
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {task?.report && (
                  <div className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                        {task.report.verdict === 'completed_verified' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-amber-300" />
                        )}
                        <span>{task.report.headline}</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          onSaveTaskToChat(task);
                          setSavedToChat(true);
                        }}
                        disabled={savedToChat}
                        className="min-h-[34px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:bg-emerald-600/80 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <MessageSquarePlus className="w-3.5 h-3.5" />
                        <span>{savedToChat ? 'Saved to Chat' : 'Send Summary to MAX Chat'}</span>
                      </button>
                    </div>

                    <p className="text-xs text-slate-200 leading-relaxed">
                      {task.report.executionSummary}
                    </p>
                    <p className="text-xs text-violet-200 leading-relaxed">
                      {task.report.verificationSummary}
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {task.report.generatedVsExecutedNote}
                    </p>

                    {task.report.missingDeliverables.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-amber-950/50 border border-amber-400/35 text-xs text-amber-100">
                        <strong>Missing / Unfulfilled:</strong>{' '}
                        {task.report.missingDeliverables.join(', ')}
                      </div>
                    )}
                  </div>
                )}

                {/* Modular Real Execution Capabilities Matrix */}
                <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-violet-300" />
                      <span>Execution Tool &amp; Integration Status</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => void refreshHistoryAndTools()}
                      className="text-[11px] text-violet-300 hover:text-white inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Refresh</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {capabilities.map((cap) => (
                      <div
                        key={cap.id}
                        className="p-3 rounded-xl bg-[#141A3B] border border-violet-400/15 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">{cap.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                              cap.available
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : cap.category === 'external_integration'
                                  ? 'bg-slate-700/70 text-slate-300'
                                  : 'bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            {cap.statusLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-snug">{cap.description}</p>
                        <p className="text-[10px] text-slate-400 leading-snug">{cap.details}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: HISTORY & RESUME */}
            {activeTab === 'history' && (
              <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                <h3 className="font-display text-sm font-semibold text-white">
                  Saved Work Tasks &amp; Interrupted Recovery
                </h3>

                {historyTasks.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No saved Work Executor runs yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {historyTasks.map((item) => {
                      const itemBadge = getStatusBadge(item.status);
                      const isConfirmingDelete = pendingDeleteTaskId === item.id;
                      return (
                        <li
                          key={item.id}
                          className="p-3 rounded-xl bg-[#141A3B] border border-violet-400/15 space-y-2"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSelectHistoryTask(item.id)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-white">
                                  {item.title}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${itemBadge.className}`}
                                >
                                  {itemBadge.label}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {item.files.length} deliverable(s) ·{' '}
                                {new Date(item.updatedAt).toLocaleString()}
                              </div>
                            </button>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {item.status === 'interrupted' || item.status === 'paused' ? (
                                <button
                                  type="button"
                                  onClick={() => void handleResume(item.id)}
                                  className="min-h-[32px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Resume</span>
                                </button>
                              ) : null}

                              <button
                                type="button"
                                onClick={() => {
                                  setReusedContextTaskId(item.id);
                                  setActiveTab('plan');
                                }}
                                className="min-h-[32px] px-2.5 rounded-lg bg-[#0A0F24] hover:bg-violet-600/30 border border-violet-400/25 text-[11px] text-violet-200"
                              >
                                Reuse Context
                              </button>

                              {!isConfirmingDelete ? (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteTaskId(item.id)}
                                  className="min-h-[32px] min-w-[32px] rounded-lg bg-rose-950/60 hover:bg-rose-900 border border-rose-500/30 text-rose-200 flex items-center justify-center"
                                  aria-label={`Delete saved task ${item.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleConfirmDeleteTask(item.id)}
                                    className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteTaskId(null)}
                                    className="min-h-[32px] px-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-[11px]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
