import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  Brain,
  CheckCircle2,
  Download,
  FileText,
  HardDrive,
  LayoutGrid,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  computeExpenseSummary,
  computeStudyProgress,
  downloadSuiteFile,
  getDefaultChatbotBuilderState,
  getDefaultExpenseTrackerState,
  getDefaultQuizAppState,
  getDefaultSmartNotesState,
  getDefaultStudyPlannerState,
  getTodayDateString,
  safeReadSuiteJson,
  safeWriteSuiteJson,
  SUITE_STORAGE_KEYS,
} from '../../services/productivityStorage';
import type {
  ChatbotBuilderState,
  ExpenseTrackerState,
  QuizAppState,
  SmartNotesState,
  StudyPlannerState,
  SuiteAppId,
} from '../../types/productivitySuite';
import { CustomChatbotBuilder } from './CustomChatbotBuilder';
import { ExpenseTrackerApp } from './ExpenseTrackerApp';
import { QuizLearningApp } from './QuizLearningApp';
import { SmartNotesApp } from './SmartNotesApp';
import { SmartStudyPlanner } from './SmartStudyPlanner';

interface MaxProductivitySuiteProps {
  onSaveSnapshotToLibrary?: (summary: {
    name: string;
    description: string;
    studyTopics: number;
    transactions: number;
    quizzes: number;
    notes: number;
    bots: number;
  }) => void;
}

const NAV_ITEMS: Array<{ id: SuiteAppId; label: string; icon: typeof LayoutGrid }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'study', label: 'Study Planner', icon: BookOpen },
  { id: 'expenses', label: 'Expenses', icon: Wallet },
  { id: 'quiz', label: 'Quiz & Learn', icon: Brain },
  { id: 'notes', label: 'Smart Notes', icon: FileText },
  { id: 'chatbot', label: 'AI Chatbots', icon: Bot },
];

export function MaxProductivitySuite({ onSaveSnapshotToLibrary }: MaxProductivitySuiteProps) {
  const [activeApp, setActiveApp] = useState<SuiteAppId>('dashboard');

  const [studyState, setStudyState] = useState<StudyPlannerState>(
    () => safeReadSuiteJson(SUITE_STORAGE_KEYS.study, getDefaultStudyPlannerState()).value,
  );
  const [expenseState, setExpenseState] = useState<ExpenseTrackerState>(
    () => safeReadSuiteJson(SUITE_STORAGE_KEYS.expenses, getDefaultExpenseTrackerState()).value,
  );
  const [quizState, setQuizState] = useState<QuizAppState>(
    () => safeReadSuiteJson(SUITE_STORAGE_KEYS.quiz, getDefaultQuizAppState()).value,
  );
  const [notesState, setNotesState] = useState<SmartNotesState>(
    () => safeReadSuiteJson(SUITE_STORAGE_KEYS.notes, getDefaultSmartNotesState()).value,
  );
  const [chatbotState, setChatbotState] = useState<ChatbotBuilderState>(
    () => safeReadSuiteJson(SUITE_STORAGE_KEYS.chatbot, getDefaultChatbotBuilderState()).value,
  );

  const [storageNotice, setStorageNotice] = useState<{ mode: 'localStorage' | 'memory'; text?: string }>(
    () => ({ mode: safeReadSuiteJson(SUITE_STORAGE_KEYS.study, getDefaultStudyPlannerState()).mode }),
  );
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const persist = <T,>(key: string, value: T, setter: (v: T) => void) => {
    setter(value);
    const res = safeWriteSuiteJson(key, value);
    setStorageNotice({ mode: res.mode, text: res.error });
  };

  const studyStats = useMemo(() => computeStudyProgress(studyState), [studyState]);
  const expenseStats = useMemo(
    () => computeExpenseSummary(expenseState.transactions, expenseState.budgets, 'monthly'),
    [expenseState.transactions, expenseState.budgets],
  );
  const activeNotesCount = useMemo(
    () => notesState.notes.filter((n) => !n.archived).length,
    [notesState.notes],
  );
  const bestQuizPct = useMemo(
    () => (quizState.history.length > 0 ? Math.max(...quizState.history.map((h) => h.percentage)) : 0),
    [quizState.history],
  );

  const handleBackupAll = () => {
    const bundle = {
      version: 1,
      exportedAt: new Date().toISOString(),
      study: studyState,
      expenses: expenseState,
      quiz: quizState,
      notes: notesState,
      chatbot: chatbotState,
    };
    downloadSuiteFile(
      `max-productivity-suite-backup-${getTodayDateString()}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8',
    );
    setBackupMessage('Downloaded full suite backup JSON.');
    window.setTimeout(() => setBackupMessage(null), 3000);
  };

  const handleRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<{
        study: StudyPlannerState;
        expenses: ExpenseTrackerState;
        quiz: QuizAppState;
        notes: SmartNotesState;
        chatbot: ChatbotBuilderState;
      }>;
      if (parsed.study?.subjects && parsed.study?.topics) {
        persist(SUITE_STORAGE_KEYS.study, parsed.study, setStudyState);
      }
      if (parsed.expenses?.transactions && parsed.expenses?.budgets) {
        persist(SUITE_STORAGE_KEYS.expenses, parsed.expenses, setExpenseState);
      }
      if (parsed.quiz?.quizzes && Array.isArray(parsed.quiz.quizzes)) {
        persist(SUITE_STORAGE_KEYS.quiz, parsed.quiz, setQuizState);
      }
      if (parsed.notes?.notes && Array.isArray(parsed.notes.notes)) {
        persist(SUITE_STORAGE_KEYS.notes, parsed.notes, setNotesState);
      }
      if (parsed.chatbot?.bots && Array.isArray(parsed.chatbot.bots)) {
        persist(SUITE_STORAGE_KEYS.chatbot, parsed.chatbot, setChatbotState);
      }
      setBackupMessage('Suite backup restored cleanly.');
      window.setTimeout(() => setBackupMessage(null), 3000);
    } catch {
      setBackupMessage('Could not restore backup — invalid JSON file.');
      window.setTimeout(() => setBackupMessage(null), 4000);
    }
  };

  const appCards: Array<{
    id: SuiteAppId;
    title: string;
    description: string;
    kpi: string;
    subKpi: string;
    accent: string;
    icon: typeof BookOpen;
  }> = [
    {
      id: 'study',
      title: 'Smart Study Planner',
      description: 'Subjects, priority topics, weekly timetable, exam countdowns, daily study goals & reminders.',
      kpi: `${studyStats.completionRate}% Done`,
      subKpi: studyStats.upcomingExams[0]
        ? `Next exam in ${studyStats.upcomingExams[0].daysLeft}d`
        : `${studyStats.pendingTopics} pending topics`,
      accent: 'from-cyan-500/20 to-blue-600/20 border-cyan-400/35 text-cyan-300',
      icon: BookOpen,
    },
    {
      id: 'expenses',
      title: 'Expense Tracker',
      description: 'Income & expenses, category budgets, analytics charts, history CRUD & CSV/JSON export.',
      kpi: `${expenseState.currency}${expenseStats.balance.toFixed(0)} Net`,
      subKpi: `${expenseState.currency}${expenseStats.totalExpense.toFixed(0)} spent this month`,
      accent: 'from-emerald-500/20 to-cyan-600/20 border-emerald-400/35 text-emerald-300',
      icon: Wallet,
    },
    {
      id: 'quiz',
      title: 'Quiz & Learning App',
      description: 'Create custom MCQ quizzes, timed mode, randomized order, instant feedback & answer review.',
      kpi: `${quizState.quizzes.length} Quizzes`,
      subKpi: quizState.history.length > 0 ? `Best score: ${bestQuizPct}%` : 'Ready to practice',
      accent: 'from-violet-500/20 to-fuchsia-600/20 border-violet-400/35 text-violet-300',
      icon: Brain,
    },
    {
      id: 'notes',
      title: 'Smart Notes App',
      description: 'Rich-text formatting, folders, tags, search, pin/favorite, archive, autosave & TXT/HTML/JSON export.',
      kpi: `${activeNotesCount} Notes`,
      subKpi: `${notesState.notes.filter((n) => n.pinned && !n.archived).length} pinned · ${notesState.folders.length} folders`,
      accent: 'from-amber-500/20 to-orange-600/20 border-amber-400/35 text-amber-300',
      icon: FileText,
    },
    {
      id: 'chatbot',
      title: 'Custom AI Chatbot Builder',
      description: 'Create specialized AI bots with custom instructions, tone, language & real Gemini conversations.',
      kpi: `${chatbotState.bots.length} AI Bots`,
      subKpi: 'Secure server-side Gemini API',
      accent: 'from-indigo-500/20 to-violet-600/20 border-indigo-400/35 text-indigo-300',
      icon: Bot,
    },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#070B1A] overflow-hidden" data-testid="max-productivity-suite">
      {/* Persistent Suite Navigation Bar */}
      <nav
        aria-label="MAX Smart Productivity Suite apps"
        className="shrink-0 px-3 sm:px-5 py-2 border-b border-violet-500/20 bg-[#0A0F24] flex items-center justify-between gap-2 overflow-x-auto"
      >
        <div className="flex items-center gap-1.5 shrink-0">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveApp(id)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                activeApp === id
                  ? 'bg-gradient-to-r from-cyan-500/25 to-violet-500/25 border-cyan-400/50 text-white'
                  : 'bg-[#0D1330] border-slate-800 text-slate-400 hover:text-white'
              }`}
              data-testid={`suite-nav-${id}`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded-full border ${
              storageNotice.mode === 'localStorage'
                ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300'
                : 'border-amber-500/35 bg-amber-950/45 text-amber-200'
            }`}
            title={storageNotice.text || 'Data persists automatically in browser storage'}
          >
            <HardDrive className="w-3 h-3" />
            <span>{storageNotice.mode === 'localStorage' ? 'Saved locally' : 'Memory mode'}</span>
          </span>
        </div>
      </nav>

      {/* Storage Fallback or Backup Toast */}
      {(storageNotice.mode === 'memory' || backupMessage) && (
        <div
          className={`shrink-0 px-4 py-1.5 border-b text-[11px] flex items-center gap-2 ${
            storageNotice.mode === 'memory' && !backupMessage
              ? 'border-amber-500/30 bg-amber-950/40 text-amber-200'
              : 'border-emerald-500/30 bg-emerald-950/40 text-emerald-200'
          }`}
        >
          {storageNotice.mode === 'memory' && !backupMessage ? (
            <>
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{storageNotice.text || 'Storage unavailable — using safe in-memory session storage.'}</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{backupMessage}</span>
            </>
          )}
        </div>
      )}

      {/* Active App Workspace */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {activeApp === 'dashboard' && (
          <div className="h-full overflow-y-auto p-4 sm:p-6">
            <div className="max-w-6xl mx-auto space-y-6">
              <div className="rounded-2xl border border-violet-500/30 bg-gradient-to-br from-[#0F1738] via-[#131336] to-[#0A1D36] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-2xl">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                    Unified Workspace · 5 Live Apps
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
                    MAX Smart Productivity Suite
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                    Launch your Study Planner, Expense Tracker, Quiz &amp; Learning Studio, Smart
                    Notes, or Custom AI Chatbot Builder — all persisted safely with automatic
                    in-memory fallback and backup export.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleBackupAll}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-400/40 bg-cyan-500/20 hover:bg-cyan-500/30 text-xs font-semibold text-cyan-100"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Backup All</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-violet-400/40 bg-violet-500/20 hover:bg-violet-500/30 text-xs font-semibold text-violet-100"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </button>
                  {onSaveSnapshotToLibrary && (
                    <button
                      type="button"
                      onClick={() =>
                        onSaveSnapshotToLibrary({
                          name: 'MAX Productivity Suite Dashboard',
                          description: `${studyStats.totalTopics} topics, ${expenseState.transactions.length} transactions, ${quizState.quizzes.length} quizzes, ${activeNotesCount} notes, ${chatbotState.bots.length} bots`,
                          studyTopics: studyStats.totalTopics,
                          transactions: expenseState.transactions.length,
                          quizzes: quizState.quizzes.length,
                          notes: activeNotesCount,
                          bots: chatbotState.bots.length,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-[#0D1330] hover:bg-slate-800 text-xs font-semibold text-slate-200"
                    >
                      <span>Save to Library</span>
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      void handleRestoreFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {appCards.map(({ id, title, description, kpi, subKpi, accent, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveApp(id)}
                    className={`group text-left rounded-2xl border bg-gradient-to-br p-5 flex flex-col justify-between gap-4 hover:scale-[1.01] transition-all ${accent}`}
                    data-testid={`suite-card-${id}`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-10 h-10 rounded-xl bg-[#070B1A]/70 border border-white/10 flex items-center justify-center">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-sm font-bold text-white">{kpi}</span>
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-white">{title}</h3>
                        <p className="text-xs text-slate-300 mt-1 leading-relaxed">{description}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs">
                      <span className="text-slate-300">{subKpi}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-white group-hover:translate-x-0.5 transition-transform">
                        Open
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeApp === 'study' && (
          <SmartStudyPlanner
            state={studyState}
            onChange={(next) => persist(SUITE_STORAGE_KEYS.study, next, setStudyState)}
          />
        )}
        {activeApp === 'expenses' && (
          <ExpenseTrackerApp
            state={expenseState}
            onChange={(next) => persist(SUITE_STORAGE_KEYS.expenses, next, setExpenseState)}
          />
        )}
        {activeApp === 'quiz' && (
          <QuizLearningApp
            state={quizState}
            onChange={(next) => persist(SUITE_STORAGE_KEYS.quiz, next, setQuizState)}
          />
        )}
        {activeApp === 'notes' && (
          <SmartNotesApp
            state={notesState}
            onChange={(next) => persist(SUITE_STORAGE_KEYS.notes, next, setNotesState)}
          />
        )}
        {activeApp === 'chatbot' && (
          <CustomChatbotBuilder
            state={chatbotState}
            onChange={(next) => persist(SUITE_STORAGE_KEYS.chatbot, next, setChatbotState)}
          />
        )}
      </div>
    </div>
  );
}
