import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  Download,
  FileCode2,
  FilePlus2,
  FolderTree,
  Globe,
  Layers,
  Loader2,
  MessageSquarePlus,
  Pause,
  Play,
  RefreshCw,
  Rocket,
  Save,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import {
  approveNexusOperation,
  cancelNexusProject,
  deleteNexusWorkspaceFile,
  fetchNexusProject,
  listNexusProjects,
  pauseNexusProject,
  resumeNexusProject,
  runNexusManualTests,
  saveNexusWorkspaceFile,
  startNexusProject,
  subscribeNexusEvents,
} from '../services/nexusApi';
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
  NexusProjectFile,
  NexusProjectSnapshot,
  NexusProjectStatus,
} from '../types/nexus';
import { FormattedMessage } from './FormattedMessage';

interface NexusProjectBuilderProps {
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
  onSaveProjectToChat: (project: NexusProjectSnapshot) => void;
}

type NexusTab = 'roadmap' | 'debug' | 'files' | 'setup';

const QUICK_IDEAS: Array<{ label: string; idea: string }> = [
  {
    label: 'Habit & Task Tracker',
    idea: 'Build a full-stack Habit and Task Tracker web app with priorities, completion filters, REST API, and database persistence',
  },
  {
    label: 'Inventory Manager',
    idea: 'Create an Inventory and Stock Tracking system with item CRUD API, low-stock notes, search, and verification tests',
  },
  {
    label: 'Study Notes Portal',
    idea: 'Develop a Study Notes & Revision Planner web app with tags, API endpoints, persistent storage, and automated tests',
  },
];

function getStatusBadgeInfo(status: NexusProjectStatus, verified: boolean): {
  label: string;
  className: string;
} {
  if (status === 'completed' && verified) {
    return {
      label: 'Verified Working',
      className: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
    };
  }
  switch (status) {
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
    case 'cancelled':
      return {
        label: 'Cancelled',
        className: 'bg-slate-700/50 border-slate-500/40 text-slate-300',
      };
    case 'failed':
      return {
        label: 'Verification Failed',
        className: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
      };
    case 'fixing':
      return {
        label: 'Auto-Fixing',
        className: 'bg-violet-500/25 border-violet-400/45 text-violet-200',
      };
    case 'verifying':
      return {
        label: 'Verifying Tests',
        className: 'bg-violet-500/25 border-violet-400/45 text-violet-200',
      };
    case 'planning':
    case 'running':
      return {
        label: 'Building Live',
        className: 'bg-violet-600/30 border-violet-400/50 text-violet-100',
      };
    default:
      return {
        label: 'Ready',
        className: 'bg-[#141A3B] border-violet-400/25 text-slate-300',
      };
  }
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.split('/').pop() || 'file.txt';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function NexusProjectBuilder({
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
  onSaveProjectToChat,
}: NexusProjectBuilderProps) {
  const [idea, setIdea] = useState('');
  const [activeTab, setActiveTab] = useState<NexusTab>('roadmap');
  const [project, setProject] = useState<NexusProjectSnapshot | null>(null);
  const [historyProjects, setHistoryProjects] = useState<NexusProjectSnapshot[]>([]);
  const [uiError, setUiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Workspace file manager state
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [editorDraft, setEditorDraft] = useState<string>('');
  const [editorDirty, setEditorDirty] = useState(false);
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');
  const [pendingDeletePath, setPendingDeletePath] = useState<string | null>(null);
  const [confirmTestModalOpen, setConfirmTestModalOpen] = useState(false);
  const [isRunningManualTest, setIsRunningManualTest] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [savedToChat, setSavedToChat] = useState(false);

  const unsubscribeRef = useRef<(() => void) | null>(null);
  const lastTerminalAnnouncedRef = useRef<string>('');

  const cleanupStream = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cleanupStream();
    };
  }, [cleanupStream]);

  // Load recent NEXUS projects when opened
  useEffect(() => {
    if (!open) return;
    let active = true;
    void listNexusProjects()
      .then((list) => {
        if (!active) return;
        setHistoryProjects(list);
        if (!project && list.length > 0) {
          setProject(list[0]);
        }
      })
      .catch(() => {
        // ignore initial fetch error
      });
    return () => {
      active = false;
    };
  }, [open, project]);

  // Keep selected file synced with project.files
  useEffect(() => {
    if (!project || project.files.length === 0) {
      setSelectedFilePath('');
      setEditorDraft('');
      setEditorDirty(false);
      return;
    }
    const current = project.files.find((f) => f.path === selectedFilePath);
    if (!current) {
      const preferred =
        project.files.find((f) => f.path === 'backend/server.mjs') ||
        project.files.find((f) => f.path === 'frontend/app.js') ||
        project.files[0];
      setSelectedFilePath(preferred.path);
      setEditorDraft(preferred.content);
      setEditorDirty(false);
    } else if (!editorDirty) {
      setEditorDraft(current.content);
    }
  }, [project, selectedFilePath, editorDirty]);

  const attachEventStream = useCallback(
    (projectId: string) => {
      cleanupStream();
      unsubscribeRef.current = subscribeNexusEvents(projectId, {
        onSnapshot: (snap) => {
          setProject(snap);
          if (snap.dualBrain) {
            onDualBrainStatusChange?.(snap.dualBrain);
          }
          onApplyRobotEmotion(snap.emotion);
          setHistoryProjects((prev) => {
            const others = prev.filter((p) => p.id !== snap.id);
            return [snap, ...others].slice(0, 10);
          });
        },
        onDone: (snap) => {
          if (snap) {
            setProject(snap);
            onApplyRobotEmotion(snap.emotion);
            const announceKey = `${snap.id}:${snap.status}:${snap.verified}`;
            if (lastTerminalAnnouncedRef.current !== announceKey) {
              lastTerminalAnnouncedRef.current = announceKey;
              if (snap.status === 'completed' && snap.verified) {
                onSpeakStatus(
                  `NEXUS completed and verified ${snap.requirements?.projectTitle || 'your project'}. All tests passed!`,
                  'english',
                  snap.source === 'local',
                );
              }
            }
          }
          // Poll latest list cleanly
          void fetchNexusProject(projectId)
            .then((latest) => setProject(latest))
            .catch(() => {});
        },
        onError: (msg) => {
          setUiError(msg);
        },
      });
    },
    [cleanupStream, onApplyRobotEmotion, onDualBrainStatusChange, onSpeakStatus],
  );

  const handleStartBuild = async (rawIdea: string) => {
    const trimmed = rawIdea.trim();
    if (trimmed.length < 4 || isSubmitting) {
      if (trimmed.length < 4) {
        setUiError('Please describe your project idea (at least 4 characters).');
      }
      return;
    }

    setUiError(null);
    setSavedToChat(false);
    setIsSubmitting(true);
    setEditorDirty(false);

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

    try {
      const created = await startNexusProject({
        idea: trimmed,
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
        autoApproveBuildSteps: false,
      });
      setProject(created);
      setActiveTab('roadmap');
      attachEventStream(created.id);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to start NEXUS project build.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleStartBuild(idea);
  };

  const handlePause = async () => {
    if (!project) return;
    try {
      const updated = await pauseNexusProject(project.id);
      setProject(updated);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to pause.');
    }
  };

  const handleResume = async () => {
    if (!project) return;
    try {
      const updated = await resumeNexusProject(project.id);
      setProject(updated);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to resume.');
    }
  };

  const handleCancel = async () => {
    if (!project) return;
    try {
      const updated = await cancelNexusProject(project.id);
      setProject(updated);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to cancel.');
    }
  };

  const handleApprovalDecision = async (decision: 'approve_once' | 'approve_all' | 'deny') => {
    if (!project) return;
    setUiError(null);
    try {
      const updated = await approveNexusOperation(project.id, decision);
      setProject(updated);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Approval action failed.');
    }
  };

  const handleSelectFile = (file: NexusProjectFile) => {
    setSelectedFilePath(file.path);
    setEditorDraft(file.content);
    setEditorDirty(false);
  };

  const handleSaveEditorFile = async () => {
    if (!project || !selectedFilePath) return;
    setUiError(null);
    try {
      const updated = await saveNexusWorkspaceFile(project.id, selectedFilePath, editorDraft);
      setProject(updated);
      setEditorDirty(false);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to save file.');
    }
  };

  const handleCreateNewFile = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    const cleanPath = newFilePath.trim().replace(/^\/+/, '');
    if (!cleanPath) return;
    setUiError(null);
    try {
      const updated = await saveNexusWorkspaceFile(
        project.id,
        cleanPath,
        '// Created in NEXUS Workspace\n',
      );
      setProject(updated);
      setSelectedFilePath(cleanPath);
      setEditorDraft('// Created in NEXUS Workspace\n');
      setEditorDirty(false);
      setNewFileOpen(false);
      setNewFilePath('');
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to create file.');
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!project || !pendingDeletePath) return;
    setUiError(null);
    try {
      const updated = await deleteNexusWorkspaceFile(project.id, pendingDeletePath, true);
      setProject(updated);
      setPendingDeletePath(null);
      if (selectedFilePath === pendingDeletePath) {
        setSelectedFilePath('');
        setEditorDraft('');
        setEditorDirty(false);
      }
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Failed to delete file.');
    }
  };

  const handleRunManualVerification = async () => {
    if (!project || isRunningManualTest) return;
    setConfirmTestModalOpen(false);
    setIsRunningManualTest(true);
    setUiError(null);
    try {
      const updated = await runNexusManualTests(project.id, true);
      setProject(updated);
      onApplyRobotEmotion(updated.verified ? 'excited' : 'sad');
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Test run failed.');
    } finally {
      setIsRunningManualTest(false);
    }
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const groupedFiles = useMemo(() => {
    if (!project) return [];
    const groups = new Map<string, NexusProjectFile[]>();
    for (const f of project.files) {
      const folder = f.path.includes('/') ? f.path.split('/')[0] : 'root';
      const arr = groups.get(folder) || [];
      arr.push(f);
      groups.set(folder, arr);
    }
    return Array.from(groups.entries());
  }, [project]);

  if (!open) return null;

  const isBuildActive =
    project !== null &&
    ['planning', 'awaiting_approval', 'running', 'paused', 'fixing', 'verifying'].includes(
      project.status,
    );
  const statusBadge = project
    ? getStatusBadgeInfo(project.status, project.verified)
    : getStatusBadgeInfo('idle', false);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="NEXUS Autonomous Project Builder"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full sm:max-w-6xl h-[95dvh] sm:max-h-[92dvh] rounded-t-3xl sm:rounded-2xl border border-violet-400/25 bg-[#0B1026] shadow-2xl flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="px-4 py-3 border-b border-violet-500/20 bg-[#0F1532] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-violet-600/25 border border-violet-400/40 flex items-center justify-center shrink-0">
              <Rocket className="w-4 h-4 text-violet-200" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                MAX AI · NEXUS PROJECT BUILDER
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Autonomous Requirements, Multi-Agent Codegen, Sandboxed Testing & Auto-Fix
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
              <span>{project?.source === 'local' ? 'Gemini Unavailable' : brainUiLabel}</span>
            </span>
            {onRetryGemini && (brainUiState !== 'gemini_primary' || project?.source === 'local') && (
              <button
                type="button"
                onClick={onRetryGemini}
                disabled={isRetryingGemini || isBuildActive}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/30 text-[11px] font-medium text-violet-100 disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                <span>{isRetryingGemini ? 'Retrying…' : 'Retry Gemini'}</span>
              </button>
            )}
            {project && (
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${statusBadge.className}`}
              >
                {project.verified ? (
                  <ShieldCheck className="w-3.5 h-3.5" />
                ) : isBuildActive ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
                <span>{statusBadge.label}</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close NEXUS Project Builder"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Workspace */}
        <div className="flex-1 min-h-0 overflow-y-auto chat-scroll p-3 sm:p-5 space-y-4">
          {/* Idea Prompt & Build Controls */}
          <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3.5 sm:p-4 space-y-3">
            <form onSubmit={handleFormSubmit} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Describe your app or system idea (e.g., Full-stack Habit Tracker with REST API & SQL database)..."
                  className="flex-1 min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0A0F24] border border-violet-400/25 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-500/30"
                />

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={isSubmitting || idea.trim().length < 4}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-xs font-semibold text-white transition-colors"
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    <span>{isSubmitting ? 'Starting…' : 'Build Project'}</span>
                  </button>

                  {isBuildActive && project?.status !== 'paused' && (
                    <button
                      type="button"
                      onClick={() => void handlePause()}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-amber-200 transition-colors"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </button>
                  )}

                  {project?.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => void handleResume()}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </button>
                  )}

                  {isBuildActive && (
                    <button
                      type="button"
                      onClick={() => void handleCancel()}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1">Templates:</span>
                  {QUICK_IDEAS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => {
                        setIdea(item.idea);
                        void handleStartBuild(item.idea);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-[11px] text-violet-200 transition-colors"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {historyProjects.length > 1 && (
                  <select
                    value={project?.id || ''}
                    onChange={(e) => {
                      const picked = historyProjects.find((p) => p.id === e.target.value);
                      if (picked) {
                        setProject(picked);
                        setEditorDirty(false);
                        if (
                          ['planning', 'awaiting_approval', 'running', 'paused', 'fixing', 'verifying'].includes(
                            picked.status,
                          )
                        ) {
                          attachEventStream(picked.id);
                        }
                      }
                    }}
                    aria-label="Switch NEXUS project"
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#141A3B] border border-violet-400/25 text-[11px] text-slate-200"
                  >
                    {historyProjects.map((hp) => (
                      <option key={hp.id} value={hp.id}>
                        {hp.requirements?.projectTitle || hp.idea.slice(0, 36)} ({hp.verified ? 'Verified' : hp.status})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </form>

            {uiError && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-rose-950/85 border border-rose-500/40 text-xs text-rose-100 flex items-center justify-between gap-2"
              >
                <span>{uiError}</span>
                <button
                  type="button"
                  onClick={() => setUiError(null)}
                  className="p-1 rounded hover:bg-white/10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Sensitive Operation User Approval Banner */}
          {project?.pendingApproval && (
            <section
              role="alertdialog"
              aria-label="User approval required for sensitive operation"
              className="rounded-2xl border border-amber-400/50 bg-[#181635] p-4 space-y-3 shadow-lg"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {project.pendingApproval.title}
                      </h3>
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-[10px] font-semibold uppercase text-amber-200">
                        {project.pendingApproval.riskLevel} risk · User Approval Required
                      </span>
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {project.pendingApproval.description}
                    </p>
                    {project.pendingApproval.commandPreview && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-[#0A0F24] border border-violet-400/25 font-mono text-[11px] text-violet-200 overflow-x-auto">
                        $ {project.pendingApproval.commandPreview}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-400">
                      Targets: {project.pendingApproval.affectedTargets.join(', ')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleApprovalDecision('approve_once')}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Approve This Step</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleApprovalDecision('approve_all')}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/35 text-xs font-medium text-violet-100 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Approve Build Steps</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleApprovalDecision('deny')}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-xs font-medium text-rose-200 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Decline</span>
                </button>
              </div>
            </section>
          )}

          {/* Live Execution Progress Overview */}
          {project && (
            <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">
                      {project.requirements?.projectTitle || 'Preparing Project Blueprint…'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusBadge.className}`}>
                      {statusBadge.label}
                    </span>
                    <span className="text-[11px] text-violet-300">
                      · {project.brainLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {project.currentStepLabel}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-violet-200 tabular-nums">
                    Step {project.currentStep}/{project.totalSteps} · {project.progressPercent}%
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {project.files.length} files · {project.testRuns.length} test run(s)
                  </div>
                </div>
              </div>

              <div className="h-2 w-full rounded-full bg-[#070B1A] overflow-hidden border border-violet-400/15">
                <div
                  className={`h-full transition-all duration-300 ${
                    project.status === 'failed'
                      ? 'bg-rose-500'
                      : project.verified
                        ? 'bg-emerald-400'
                        : 'bg-violet-500'
                  }`}
                  style={{ width: `${Math.max(4, project.progressPercent)}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span
                  className={
                    project.verified
                      ? 'text-emerald-300 font-medium'
                      : project.status === 'failed'
                        ? 'text-rose-300 font-medium'
                        : 'text-slate-400'
                  }
                >
                  Verification Gate: {project.verificationSummary}
                </span>
                {(project.usedMemoriesCount > 0 || project.usedLearningRulesCount > 0) && (
                  <span className="text-violet-300">
                    Context: {project.usedMemoriesCount} memories · {project.usedLearningRulesCount} learning rules
                  </span>
                )}
              </div>
            </section>
          )}

          {/* Workspace Tabs */}
          {project ? (
            <>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0A0F24] border border-violet-400/20 overflow-x-auto">
                {(
                  [
                    { id: 'roadmap', label: 'Requirements & Roadmap', icon: Layers },
                    { id: 'debug', label: `Agents & Debug (${project.errorLogs.length})`, icon: Wrench },
                    { id: 'files', label: `Workspace & Files (${project.files.length})`, icon: FolderTree },
                    { id: 'setup', label: 'Setup & Deliverable', icon: Terminal },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors flex-1 ${
                        active
                          ? 'bg-violet-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: Requirements & Roadmap */}
              {activeTab === 'roadmap' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Requirements Panel */}
                  <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Database className="w-4 h-4 text-violet-300" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                        Detailed Requirements & Architecture
                      </h3>
                    </div>

                    {project.requirements ? (
                      <div className="space-y-3 text-xs">
                        <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-3 space-y-1">
                          <div className="font-semibold text-white">
                            {project.requirements.projectTitle}
                          </div>
                          <p className="text-slate-300 leading-relaxed">
                            {project.requirements.summary}
                          </p>
                          <p className="text-[11px] text-violet-300 pt-1">
                            Target Users: {project.requirements.targetUsers}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-2.5">
                            <div className="text-[11px] font-semibold text-violet-200 mb-1">
                              Core Features
                            </div>
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-300">
                              {project.requirements.coreFeatures.map((f, idx) => (
                                <li key={idx}>{f}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-2.5 space-y-1">
                            <div className="text-[11px] font-semibold text-violet-200 mb-1">
                              Tech Stack
                            </div>
                            <div className="text-slate-300">
                              <span className="text-slate-400">Frontend:</span> {project.requirements.techStack.frontend}
                            </div>
                            <div className="text-slate-300">
                              <span className="text-slate-400">Backend:</span> {project.requirements.techStack.backend}
                            </div>
                            <div className="text-slate-300">
                              <span className="text-slate-400">Database:</span> {project.requirements.techStack.database}
                            </div>
                            <div className="text-slate-300">
                              <span className="text-slate-400">Testing:</span> {project.requirements.techStack.testing}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-2.5 space-y-1.5">
                          <div className="text-[11px] font-semibold text-violet-200">
                            REST API Endpoints ({project.requirements.apiEndpoints.length})
                          </div>
                          <div className="space-y-1">
                            {project.requirements.apiEndpoints.map((ep, idx) => (
                              <div
                                key={idx}
                                className="flex items-center gap-2 text-[11px] text-slate-300"
                              >
                                <span className="px-1.5 py-0.5 rounded bg-violet-600/25 border border-violet-400/30 font-mono text-violet-200 shrink-0">
                                  {ep.method}
                                </span>
                                <span className="font-mono text-slate-100 shrink-0">
                                  {ep.path}
                                </span>
                                <span className="text-slate-400 truncate">
                                  — {ep.description}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">Generating detailed specification…</p>
                    )}
                  </section>

                  {/* Development Roadmap & Task Progress */}
                  <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-violet-300" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                        Development Roadmap & Agent Assignments
                      </h3>
                    </div>

                    <div className="space-y-2.5">
                      {project.roadmap.map((phase) => (
                        <div
                          key={phase.id}
                          className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-white">
                              Phase {phase.phaseNumber}: {phase.title}
                            </span>
                            <span className="text-[10px] uppercase tracking-wide px-2 py-0.5 rounded bg-[#141A3B] border border-violet-400/20 text-violet-200">
                              {phase.status}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {phase.tasks.map((task) => {
                              const agentDef = AGENT_BY_ID[task.assignedAgent];
                              return (
                                <div
                                  key={task.id}
                                  className="rounded-lg bg-[#141A3B] border border-violet-400/15 px-2.5 py-2 space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-medium text-slate-100">
                                      {task.stepNumber}. {task.title}
                                    </span>
                                    <span className="text-[10px] font-medium text-violet-300 shrink-0">
                                      {agentDef?.name || task.assignedAgent} · {task.status}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-400 leading-snug">
                                    {task.description}
                                  </p>
                                  <div className="h-1 w-full rounded-full bg-[#070B1A] overflow-hidden">
                                    <div
                                      className={`h-full transition-all ${
                                        task.status === 'failed'
                                          ? 'bg-rose-500'
                                          : task.status === 'done'
                                            ? 'bg-emerald-400'
                                            : 'bg-violet-500'
                                      }`}
                                      style={{ width: `${task.progress}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 2: Agent Collaboration, Test Runs & Debugging History */}
              {activeTab === 'debug' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Agent Collaboration Feed */}
                  <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <Bot className="w-4 h-4 text-violet-300" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                        Specialized Agent Collaboration
                      </h3>
                    </div>

                    <div className="space-y-2 max-h-96 overflow-y-auto chat-scroll pr-1">
                      {project.agentLogs.length === 0 ? (
                        <p className="text-xs text-slate-400">No agent events yet.</p>
                      ) : (
                        project.agentLogs.map((log) => (
                          <div
                            key={log.id}
                            className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-2.5 space-y-1 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-violet-200">
                                {log.agentName} · <span className="text-slate-400 font-normal">{log.phase}</span>
                              </span>
                              <span className="text-[10px] text-slate-400 uppercase">
                                {log.status}
                              </span>
                            </div>
                            <p className="text-slate-200">{log.message}</p>
                            {log.sharedOutput && (
                              <p className="text-[11px] text-violet-300">
                                Handoff: {log.sharedOutput}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </section>

                  {/* Verification Test Runs & Error / Debug History */}
                  <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Wrench className="w-4 h-4 text-violet-300" />
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                          Verification Runs & Debug History
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmTestModalOpen(true)}
                        disabled={isRunningManualTest || isBuildActive}
                        className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] disabled:opacity-50 border border-violet-400/25 text-[11px] font-medium text-violet-200 transition-colors"
                      >
                        <Terminal className="w-3 h-3" />
                        <span>{isRunningManualTest ? 'Testing…' : 'Run Tests'}</span>
                      </button>
                    </div>

                    {project.testRuns.length > 0 && (
                      <div className="space-y-2">
                        {project.testRuns.map((run) => (
                          <div
                            key={run.id}
                            className={`rounded-xl border p-2.5 text-xs space-y-1.5 ${
                              run.passed
                                ? 'bg-emerald-950/35 border-emerald-400/35'
                                : 'bg-rose-950/40 border-rose-400/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white">
                                Attempt #{run.attempt}: {run.command}
                              </span>
                              <span
                                className={`text-[11px] font-semibold ${
                                  run.passed ? 'text-emerald-300' : 'text-rose-300'
                                }`}
                              >
                                {run.passed
                                  ? `PASS (${run.passedCount} passed · ${run.durationMs}ms)`
                                  : `FAIL (exit ${run.exitCode ?? 'err'} · ${run.failedCount} failed)`}
                              </span>
                            </div>
                            {run.stdout && (
                              <pre className="p-2 rounded-lg bg-[#070B1A] text-[11px] font-mono text-slate-200 overflow-x-auto max-h-32">
                                {run.stdout}
                              </pre>
                            )}
                            {run.stderr && (
                              <pre className="p-2 rounded-lg bg-[#070B1A] text-[11px] font-mono text-rose-200 overflow-x-auto max-h-32">
                                {run.stderr}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2 max-h-60 overflow-y-auto chat-scroll pr-1">
                      {project.errorLogs.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          Zero syntax or integration errors recorded.
                        </p>
                      ) : (
                        project.errorLogs.map((entry) => (
                          <div
                            key={entry.id}
                            className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-2.5 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                                {entry.severity === 'resolved' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : entry.severity === 'error' ? (
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                ) : (
                                  <Wrench className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                )}
                                <span>{entry.title}</span>
                              </span>
                              <span className="text-[10px] uppercase text-slate-400">
                                {entry.stage}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 whitespace-pre-wrap break-words">
                              {entry.detail}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 3: Workspace & File Manager */}
              {activeTab === 'files' && (
                <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FolderTree className="w-4 h-4 text-violet-300" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                        Project Workspace & File Manager
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setNewFileOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-[11px] font-medium text-violet-200 transition-colors"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>New File</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmTestModalOpen(true)}
                        disabled={isRunningManualTest || isBuildActive}
                        className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-[11px] font-semibold text-white transition-colors"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        <span>{isRunningManualTest ? 'Verifying…' : 'Run Verification Tests'}</span>
                      </button>
                    </div>
                  </div>

                  {newFileOpen && (
                    <form
                      onSubmit={handleCreateNewFile}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2.5 rounded-xl bg-[#0A0F24] border border-violet-400/25"
                    >
                      <input
                        type="text"
                        value={newFilePath}
                        onChange={(e) => setNewFilePath(e.target.value)}
                        placeholder="e.g., backend/helpers.mjs or frontend/utils.js"
                        className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#141A3B] border border-violet-400/20 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
                      />
                      <button
                        type="submit"
                        className="min-h-[34px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
                      >
                        Create
                      </button>
                    </form>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-3">
                    {/* File Tree */}
                    <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-2.5 space-y-2.5 max-h-[420px] overflow-y-auto chat-scroll">
                      {groupedFiles.length === 0 ? (
                        <p className="text-xs text-slate-400 p-2">
                          Files will appear here once generated.
                        </p>
                      ) : (
                        groupedFiles.map(([folder, folderFiles]) => (
                          <div key={folder} className="space-y-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-violet-300/80 px-1.5">
                              {folder}
                            </div>
                            {folderFiles.map((file) => {
                              const active = selectedFilePath === file.path;
                              return (
                                <button
                                  key={file.path}
                                  type="button"
                                  onClick={() => handleSelectFile(file)}
                                  className={`w-full text-left flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                                    active
                                      ? 'bg-violet-600/30 border border-violet-400/45 text-white'
                                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                  }`}
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <FileCode2 className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                                    <span className="truncate font-mono text-[11px]">
                                      {file.path.includes('/')
                                        ? file.path.split('/').slice(1).join('/')
                                        : file.path}
                                    </span>
                                  </span>
                                  <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                                    {file.size}B
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ))
                      )}
                    </div>

                    {/* File Editor & Actions */}
                    <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 flex flex-col overflow-hidden">
                      <div className="px-3 py-2 border-b border-violet-400/15 bg-[#121836] flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs text-violet-200 truncate">
                          {selectedFilePath || 'Select a file to inspect or edit'}
                        </span>

                        {selectedFilePath && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleSaveEditorFile()}
                              disabled={!editorDirty}
                              className="inline-flex items-center gap-1 min-h-[28px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-[11px] font-semibold text-white transition-colors"
                            >
                              <Save className="w-3 h-3" />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadTextFile(selectedFilePath, editorDraft)}
                              className="inline-flex items-center gap-1 min-h-[28px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-[11px] text-slate-200"
                            >
                              <Download className="w-3 h-3" />
                              <span>Download</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeletePath(selectedFilePath)}
                              className="inline-flex items-center gap-1 min-h-[28px] px-2 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-400/30 text-[11px] text-rose-200"
                              aria-label="Delete selected file"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {pendingDeletePath && pendingDeletePath === selectedFilePath && (
                        <div className="px-3 py-2 bg-rose-950/80 border-b border-rose-400/35 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-100">
                          <span>
                            Confirm deleting <strong>{pendingDeletePath}</strong> from workspace?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleConfirmDeleteFile()}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeletePath(null)}
                              className="px-2.5 py-1 rounded-lg bg-[#141A3B] text-slate-200 text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      <textarea
                        value={editorDraft}
                        onChange={(e) => {
                          setEditorDraft(e.target.value);
                          setEditorDirty(true);
                        }}
                        spellCheck={false}
                        aria-label="Workspace file editor"
                        className="w-full h-[360px] p-3 bg-[#070B1A] text-xs font-mono leading-relaxed text-slate-100 focus:outline-none resize-none"
                      />
                    </div>
                  </div>
                </section>
              )}

              {/* TAB 4: Setup Instructions & Verified Deliverable */}
              {activeTab === 'setup' && (
                <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-4">
                  <div
                    className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      project.verified
                        ? 'bg-emerald-950/35 border-emerald-400/40'
                        : 'bg-amber-950/40 border-amber-400/40'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-bold text-white flex items-center gap-2">
                        {project.verified ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-300" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 text-amber-300" />
                        )}
                        <span>
                          {project.verified
                            ? 'Verified Working Project'
                            : 'Unverified / Pending Verification'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200">
                        {project.verificationSummary}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          downloadJson(
                            `${(project.requirements?.projectTitle || 'nexus-project')
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '-')}.nexus.json`,
                            project,
                          )
                        }
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-violet-200 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export Bundle (.json)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onSaveProjectToChat(project);
                          setSavedToChat(true);
                        }}
                        disabled={savedToChat}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:bg-emerald-600/30 disabled:text-emerald-200 text-xs font-semibold text-white transition-colors"
                      >
                        {savedToChat ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Added to MAX Chat</span>
                          </>
                        ) : (
                          <>
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            <span>Send Report to Chat</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {project.finalSummary && (
                    <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-3.5">
                      <FormattedMessage text={project.finalSummary} />
                    </div>
                  )}

                  {project.setupInstructions && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-3.5 space-y-2.5">
                        <h4 className="font-semibold text-violet-200 flex items-center gap-1.5">
                          <Terminal className="w-3.5 h-3.5" />
                          <span>Setup & Run Commands</span>
                        </h4>
                        <div className="space-y-2">
                          {[
                            { label: 'Test Suite', cmd: project.setupInstructions.testCommand },
                            { label: 'Start App', cmd: project.setupInstructions.runCommand },
                          ].map((item) => (
                            <div
                              key={item.label}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#141A3B] border border-violet-400/20"
                            >
                              <div className="min-w-0">
                                <div className="text-[10px] text-slate-400">{item.label}</div>
                                <code className="font-mono text-violet-200">{item.cmd}</code>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleCopyCommand(item.cmd)}
                                className="px-2 py-1 rounded bg-[#0A0F24] text-[11px] text-slate-300 hover:text-white shrink-0"
                              >
                                {copiedCmd === item.cmd ? 'Copied' : <Copy className="w-3 h-3" />}
                              </button>
                            </div>
                          ))}
                        </div>

                        <ol className="list-decimal pl-4 space-y-1 text-slate-300 pt-1">
                          {project.setupInstructions.steps.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ol>
                      </div>

                      <div className="rounded-xl bg-[#0A0F24] border border-violet-400/15 p-3.5 space-y-2">
                        <h4 className="font-semibold text-violet-200 flex items-center gap-1.5">
                          <Code2 className="w-3.5 h-3.5" />
                          <span>Environment Configuration (.env.example)</span>
                        </h4>
                        <p className="text-[11px] text-slate-400">
                          Secrets stay strictly on the backend server via environment variables.
                        </p>
                        <div className="space-y-1.5">
                          {project.setupInstructions.envVariables.map((env) => (
                            <div
                              key={env.name}
                              className="rounded-lg bg-[#141A3B] border border-violet-400/15 px-2.5 py-1.5"
                            >
                              <div className="font-mono text-violet-200">
                                {env.name}={env.example}
                              </div>
                              <div className="text-[11px] text-slate-400">{env.description}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </>
          ) : (
            <section className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-violet-600/20 border border-violet-400/35 flex items-center justify-center mx-auto">
                <Globe className="w-6 h-6 text-violet-300" />
              </div>
              <h3 className="font-display text-base font-bold text-white">
                Turn Any Idea Into a Verified Full-Stack Project
              </h3>
              <p className="text-xs text-slate-300 max-w-xl mx-auto leading-relaxed">
                Enter your project idea above or pick a starter template. NEXUS converts ideas into
                requirements, builds a multi-agent roadmap, generates organized frontend, backend,
                database, and test code, asks for your approval before sensitive operations, runs real
                tests, auto-fixes bugs, and verifies the build.
              </p>
            </section>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal for Manual Verification Test Execution */}
      {confirmTestModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Approve manual verification run"
        >
          <div className="w-full max-w-md rounded-2xl border border-violet-400/35 bg-[#0F1532] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-300">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h4 className="font-display text-sm font-bold text-white">
                Approve Workspace Test Execution
              </h4>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              NEXUS will execute <code className="text-violet-200">node --check</code> and the
              project&apos;s Node integration test suite inside the isolated workspace directory
              with secret environment variables stripped.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTestModalOpen(false)}
                className="min-h-[34px] px-3 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] text-xs text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRunManualVerification()}
                className="min-h-[34px] px-3.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
              >
                Approve & Run Tests
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
