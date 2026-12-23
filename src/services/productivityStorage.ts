import type {
  BotLanguage,
  ChatbotBuilderState,
  CustomBotMessage,
  CustomChatbotConfig,
  CustomQuiz,
  ExpenseTrackerState,
  ExpenseTransaction,
  QuizAppState,
  QuizAttemptAnswer,
  QuizAttemptResult,
  QuizQuestion,
  SmartNote,
  SmartNotesState,
  StorageWriteResult,
  StudyExam,
  StudyPlannerState,
} from '../types/productivitySuite';

export const SUITE_STORAGE_KEYS = {
  study: 'max_suite_study_planner_v1',
  expenses: 'max_suite_expense_tracker_v1',
  quiz: 'max_suite_quiz_learning_v1',
  notes: 'max_suite_smart_notes_v1',
  chatbot: 'max_suite_chatbot_builder_v1',
} as const;

export const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Transport',
  'Study & Books',
  'Bills & Utilities',
  'Shopping',
  'Entertainment',
  'Health',
  'Salary / Allowance',
  'Freelance',
  'Other',
] as const;

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

// In-memory fallback so apps never lose session data or crash when browser storage is blocked
const memoryFallbackStore = new Map<string, string>();

let lastObservedStorageMode: 'localStorage' | 'memory' = 'localStorage';

export function getSuiteStorageMode(): 'localStorage' | 'memory' {
  return lastObservedStorageMode;
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const probeKey = '__max_suite_probe__';
    window.localStorage.setItem(probeKey, '1');
    const ok = window.localStorage.getItem(probeKey) === '1';
    window.localStorage.removeItem(probeKey);
    return ok ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function safeReadSuiteJson<T>(key: string, fallback: T): { value: T; mode: 'localStorage' | 'memory' } {
  const ls = getSafeLocalStorage();
  if (ls) {
    lastObservedStorageMode = 'localStorage';
    try {
      const raw = ls.getItem(key);
      if (raw !== null) {
        return { value: JSON.parse(raw) as T, mode: 'localStorage' };
      }
      const memRaw = memoryFallbackStore.get(key);
      if (memRaw !== undefined) {
        return { value: JSON.parse(memRaw) as T, mode: 'localStorage' };
      }
      return { value: fallback, mode: 'localStorage' };
    } catch {
      // Fall through to memory store
    }
  }

  lastObservedStorageMode = 'memory';
  const memRaw = memoryFallbackStore.get(key);
  if (memRaw !== undefined) {
    try {
      return { value: JSON.parse(memRaw) as T, mode: 'memory' };
    } catch {
      return { value: fallback, mode: 'memory' };
    }
  }
  return { value: fallback, mode: 'memory' };
}

export function safeWriteSuiteJson<T>(key: string, value: T): StorageWriteResult {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return {
      ok: false,
      mode: lastObservedStorageMode,
      error: 'Could not serialize data for saving.',
    };
  }

  // Always update in-memory mirror so session state stays consistent
  memoryFallbackStore.set(key, serialized);

  const ls = getSafeLocalStorage();
  if (!ls) {
    lastObservedStorageMode = 'memory';
    return {
      ok: true,
      mode: 'memory',
      error: 'Browser storage is unavailable — data is saved safely in memory for this session. Export a backup JSON to keep it permanently.',
    };
  }

  try {
    ls.setItem(key, serialized);
    lastObservedStorageMode = 'localStorage';
    return { ok: true, mode: 'localStorage' };
  } catch {
    lastObservedStorageMode = 'memory';
    return {
      ok: true,
      mode: 'memory',
      error: 'Browser storage quota is full or blocked — data is kept in memory for this session. Try exporting or clearing old entries.',
    };
  }
}

export function getTodayDateString(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function downloadSuiteFile(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createSuiteId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ============================================================
// 1. SMART STUDY PLANNER HELPERS & DEFAULTS
// ============================================================

export function getDefaultStudyPlannerState(): StudyPlannerState {
  const today = new Date();
  const plusDays = (n: number) => {
    const dt = new Date(today);
    dt.setDate(dt.getDate() + n);
    return getTodayDateString(dt);
  };
  return {
    subjects: [
      { id: 'subj_math', name: 'Mathematics', color: '#38bdf8' },
      { id: 'subj_cs', name: 'Computer Science', color: '#a78bfa' },
      { id: 'subj_phy', name: 'Physics', color: '#34d399' },
    ],
    topics: [
      {
        id: 'top_1',
        subjectId: 'subj_math',
        title: 'Calculus: Derivatives & Chain Rule',
        priority: 'high',
        estimatedMinutes: 45,
        completed: false,
        createdAt: Date.now() - 86400_000,
      },
      {
        id: 'top_2',
        subjectId: 'subj_cs',
        title: 'Data Structures: Binary Trees',
        priority: 'medium',
        estimatedMinutes: 60,
        completed: true,
        createdAt: Date.now() - 172800_000,
        completedAt: Date.now() - 3600_000,
      },
    ],
    sessions: [
      {
        id: 'sess_1',
        subjectId: 'subj_cs',
        title: 'Algorithms Practice',
        dayOfWeek: today.getDay(),
        startTime: '18:00',
        endTime: '19:00',
        completed: false,
      },
    ],
    exams: [
      {
        id: 'exam_1',
        subjectId: 'subj_math',
        title: 'Midterm Calculus Exam',
        examDate: plusDays(12),
        priority: 'high',
        notes: 'Focus on chapters 1–4 problem sets.',
      },
    ],
    dailyGoalMinutes: 120,
    studyLogByDate: {
      [getTodayDateString(today)]: 45,
    },
    remindersEnabled: false,
  };
}

export function getExamCountdownDays(examDate: string, now = new Date()): number {
  const parts = examDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - todayStart.getTime()) / 86_400_000);
}

export function getUpcomingExams(exams: StudyExam[], now = new Date()): Array<StudyExam & { daysLeft: number }> {
  return exams
    .map((exam) => ({ ...exam, daysLeft: getExamCountdownDays(exam.examDate, now) }))
    .filter((exam) => exam.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function computeStudyProgress(state: StudyPlannerState, dateKey = getTodayDateString()) {
  const totalTopics = state.topics.length;
  const completedTopics = state.topics.filter((t) => t.completed).length;
  const pendingTopics = totalTopics - completedTopics;
  const completionRate = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;
  const todayMinutes = state.studyLogByDate[dateKey] || 0;
  const goalRate =
    state.dailyGoalMinutes > 0
      ? Math.min(100, Math.round((todayMinutes / state.dailyGoalMinutes) * 100))
      : 0;
  const highPriorityPending = state.topics.filter((t) => !t.completed && t.priority === 'high').length;
  const upcomingExams = getUpcomingExams(state.exams);

  return {
    totalTopics,
    completedTopics,
    pendingTopics,
    completionRate,
    todayMinutes,
    goalRate,
    highPriorityPending,
    upcomingExams,
  };
}

export function calculateSessionMinutes(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => !Number.isFinite(n))) return 0;
  const diff = eh * 60 + em - (sh * 60 + sm);
  return diff > 0 ? diff : 0;
}

// ============================================================
// 2. EXPENSE TRACKER HELPERS & DEFAULTS
// ============================================================

export function getDefaultExpenseTrackerState(): ExpenseTrackerState {
  const today = getTodayDateString();
  return {
    currency: '$',
    budgets: {
      'Food & Dining': 300,
      Transport: 120,
      'Study & Books': 150,
      Entertainment: 100,
    },
    transactions: [
      {
        id: 'tx_1',
        type: 'income',
        amount: 1200,
        category: 'Salary / Allowance',
        date: today,
        description: 'Monthly allowance',
        createdAt: Date.now() - 10_000,
      },
      {
        id: 'tx_2',
        type: 'expense',
        amount: 24.5,
        category: 'Food & Dining',
        date: today,
        description: 'Lunch & coffee',
        createdAt: Date.now() - 5_000,
      },
      {
        id: 'tx_3',
        type: 'expense',
        amount: 42,
        category: 'Study & Books',
        date: today,
        description: 'Algorithms workbook',
        createdAt: Date.now() - 2_000,
      },
    ],
  };
}

export function computeExpenseSummary(
  transactions: ExpenseTransaction[],
  budgets: Record<string, number>,
  period: 'daily' | 'weekly' | 'monthly' | 'all',
  referenceDate = new Date(),
) {
  const todayStr = getTodayDateString(referenceDate);
  const monthPrefix = todayStr.slice(0, 7);
  const weekAgo = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() - 6);
  const weekStartStr = getTodayDateString(weekAgo);

  const filtered = transactions.filter((tx) => {
    if (period === 'all') return true;
    if (period === 'daily') return tx.date === todayStr;
    if (period === 'weekly') return tx.date >= weekStartStr && tx.date <= todayStr;
    return tx.date.startsWith(monthPrefix);
  });

  let totalIncome = 0;
  let totalExpense = 0;
  const byCategory: Record<string, number> = {};

  for (const tx of filtered) {
    const amt = Number.isFinite(tx.amount) && tx.amount > 0 ? tx.amount : 0;
    if (tx.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      byCategory[tx.category] = (byCategory[tx.category] || 0) + amt;
    }
  }

  // Monthly spend against monthly category budgets
  const monthlySpendByCat: Record<string, number> = {};
  for (const tx of transactions) {
    if (tx.type === 'expense' && tx.date.startsWith(monthPrefix)) {
      monthlySpendByCat[tx.category] = (monthlySpendByCat[tx.category] || 0) + tx.amount;
    }
  }

  const budgetRows = Object.entries(budgets)
    .filter(([, limit]) => Number.isFinite(limit) && limit > 0)
    .map(([category, limit]) => {
      const spent = monthlySpendByCat[category] || 0;
      return {
        category,
        limit,
        spent,
        remaining: limit - spent,
        percent: Math.min(100, Math.round((spent / limit) * 100)),
        overBudget: spent > limit,
      };
    })
    .sort((a, b) => b.percent - a.percent);

  const totalBudget = budgetRows.reduce((sum, r) => sum + r.limit, 0);
  const totalBudgetRemaining = budgetRows.reduce((sum, r) => sum + (r.limit - r.spent), 0);

  const categoryChart = Object.entries(byCategory)
    .map(([category, amount]) => ({
      category,
      amount,
      percent: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    filtered,
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
    categoryChart,
    budgetRows,
    totalBudget,
    totalBudgetRemaining,
  };
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function transactionsToCsv(transactions: ExpenseTransaction[]): string {
  const header = ['Date', 'Type', 'Category', 'Amount', 'Description'].join(',');
  const rows = transactions.map((tx) =>
    [
      escapeCsvCell(tx.date),
      escapeCsvCell(tx.type),
      escapeCsvCell(tx.category),
      tx.amount.toFixed(2),
      escapeCsvCell(tx.description || ''),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}

// ============================================================
// 3. QUIZ & LEARNING HELPERS & DEFAULTS
// ============================================================

export function getDefaultQuizAppState(): QuizAppState {
  const now = Date.now();
  const sampleQuiz: CustomQuiz = {
    id: 'quiz_sample_web',
    title: 'Web Fundamentals Quick Quiz',
    description: 'Test your knowledge of HTML, CSS, and JavaScript basics.',
    difficulty: 'easy',
    timeLimitSeconds: 90,
    randomizeOrder: true,
    createdAt: now - 86400_000,
    updatedAt: now - 86400_000,
    questions: [
      {
        id: 'q_1',
        question: 'Which HTML element defines the largest heading?',
        options: ['<h6>', '<head>', '<h1>', '<header>'],
        correctIndex: 2,
        explanation: '<h1> is the top-level heading element in HTML.',
      },
      {
        id: 'q_2',
        question: 'Which CSS property controls the text color of an element?',
        options: ['font-color', 'color', 'text-style', 'foreground'],
        correctIndex: 1,
        explanation: 'The standard CSS property for text color is color.',
      },
      {
        id: 'q_3',
        question: 'Which JavaScript keyword declares a block-scoped constant?',
        options: ['var', 'let', 'const', 'static'],
        correctIndex: 2,
        explanation: 'const declares a block-scoped variable that cannot be reassigned.',
      },
    ],
  };
  return {
    quizzes: [sampleQuiz],
    history: [],
  };
}

export function shuffleQuizQuestions(questions: QuizQuestion[], rng = Math.random): QuizQuestion[] {
  const copy = [...questions];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function scoreQuizAttempt(
  quiz: CustomQuiz,
  orderedQuestions: QuizQuestion[],
  selectedIndices: Record<string, number>,
  durationSeconds: number,
): QuizAttemptResult {
  const answers: QuizAttemptAnswer[] = orderedQuestions.map((q) => {
    const chosen = selectedIndices[q.id] ?? -1;
    const isCorrect = chosen === q.correctIndex;
    return {
      questionId: q.id,
      question: q.question,
      options: q.options,
      selectedIndex: chosen,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation,
    };
  });
  const score = answers.filter((a) => a.isCorrect).length;
  const total = orderedQuestions.length;
  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;

  return {
    id: createSuiteId('attempt'),
    quizId: quiz.id,
    quizTitle: quiz.title,
    difficulty: quiz.difficulty,
    score,
    total,
    percentage,
    durationSeconds: Math.max(0, Math.round(durationSeconds)),
    completedAt: Date.now(),
    answers,
  };
}

// ============================================================
// 4. SMART NOTES HELPERS & STRICT HTML SANITIZER
// ============================================================

export function getDefaultSmartNotesState(): SmartNotesState {
  const now = Date.now();
  return {
    folders: ['General', 'Study', 'Ideas', 'Projects'],
    notes: [
      {
        id: 'note_welcome',
        title: 'Welcome to Smart Notes',
        contentHtml:
          '<p>Capture ideas with <b>bold</b>, <i>italic</i>, <u>underline</u>, lists, and quotes. Notes autosave safely and can be exported as TXT, HTML, or JSON.</p><ul><li>Use folders &amp; tags to organize</li><li>Pin or favorite important notes</li><li>Archive older notes anytime</li></ul>',
        folder: 'General',
        tags: ['welcome', 'tips'],
        color: 'cyan',
        pinned: true,
        favorite: true,
        archived: false,
        createdAt: now - 3600_000,
        updatedAt: now - 3600_000,
      },
    ],
  };
}

const ALLOWED_NOTE_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  'p',
  'br',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'blockquote',
  'div',
  'code',
]);

export function sanitizeNoteHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  // Remove dangerous blocks completely before tag allowlist filtering
  const withoutScripts = rawHtml
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  // Strip attributes from allowed tags and remove disallowed tags while preserving text
  return withoutScripts.replace(/<\/?([a-z0-9]+)(?:\s[^>]*)?>/gi, (match, tagName: string) => {
    const lower = tagName.toLowerCase();
    if (!ALLOWED_NOTE_TAGS.has(lower)) return '';
    if (lower === 'br') return '<br />';
    return match.startsWith('</') ? `</${lower}>` : `<${lower}>`;
  });
}

export function noteHtmlToPlainText(contentHtml: string): string {
  return contentHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|li|blockquote)>/gi, '\n')
    .replace(/<li>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function filterAndSortNotes(
  notes: SmartNote[],
  options: {
    query?: string;
    folder?: string;
    showArchived?: boolean;
    onlyFavorites?: boolean;
  },
): SmartNote[] {
  const q = (options.query || '').trim().toLowerCase();
  const folder = options.folder || 'All';
  const showArchived = Boolean(options.showArchived);

  return notes
    .filter((note) => {
      if (Boolean(note.archived) !== showArchived) return false;
      if (options.onlyFavorites && !note.favorite) return false;
      if (folder !== 'All' && note.folder !== folder) return false;
      if (q) {
        const hay = `${note.title} ${noteHtmlToPlainText(note.contentHtml)} ${note.tags.join(' ')} ${note.folder}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
}

export function buildNoteExportHtml(note: SmartNote): string {
  const safeTitle = note.title.replace(/[<>&"]/g, '');
  const cleanBody = sanitizeNoteHtml(note.contentHtml);
  const tagLine = note.tags.length > 0 ? `<p><strong>Tags:</strong> ${note.tags.join(', ').replace(/[<>&]/g, '')}</p>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle || 'MAX Note'}</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 720px; margin: 2rem auto; padding: 0 1rem; color: #0f172a; line-height: 1.6; }
    blockquote { border-left: 3px solid #6366f1; margin: 1rem 0; padding: 0.25rem 1rem; color: #475569; }
    .meta { color: #64748b; font-size: 0.875rem; margin-bottom: 1.5rem; }
  </style>
</head>
<body>
  <h1>${safeTitle || 'Untitled Note'}</h1>
  <div class="meta">Folder: ${note.folder.replace(/[<>&]/g, '')} · Updated: ${new Date(note.updatedAt).toLocaleString()}</div>
  ${tagLine}
  <article>${cleanBody}</article>
</body>
</html>`;
}

// ============================================================
// 5. CUSTOM AI CHATBOT BUILDER DEFAULTS & HELPERS
// ============================================================

export function getDefaultChatbotBuilderState(): ChatbotBuilderState {
  const now = Date.now();
  const bots: CustomChatbotConfig[] = [
    {
      id: 'bot_study_tutor',
      name: 'Study Coach AI',
      purpose: 'Explains tough topics simply with step-by-step examples and mini quizzes.',
      personality: 'Encouraging, patient, clear teacher',
      language: 'english',
      systemInstruction:
        'You are a patient study coach. Break complex concepts into short numbered steps, give one concrete example, and end with one quick practice question.',
      welcomeMessage: 'Hi! Which subject or topic would you like to master today?',
      accentColor: '#38bdf8',
      createdAt: now - 86400_000,
      updatedAt: now - 86400_000,
    },
    {
      id: 'bot_tanglish_buddy',
      name: 'Tanglish Tech Buddy',
      purpose: 'Helps beginners understand coding and AI concepts in friendly Tanglish.',
      personality: 'Friendly, witty, approachable mentor',
      language: 'tanglish',
      systemInstruction:
        'Explain programming, web apps, and AI clearly in friendly Tanglish (Tamil written in English letters mixed with simple English technical terms). Keep replies practical and concise.',
      welcomeMessage: 'Vanakkam! Coding, AI, illa app idea pathi enna kekkanum? Solunga!',
      accentColor: '#a78bfa',
      createdAt: now - 43200_000,
      updatedAt: now - 43200_000,
    },
  ];
  const conversations: Record<string, CustomBotMessage[]> = {
    bot_study_tutor: [
      {
        id: 'welcome_bot_study_tutor',
        role: 'assistant',
        content: bots[0].welcomeMessage,
        timestamp: now - 86400_000,
      },
    ],
    bot_tanglish_buddy: [
      {
        id: 'welcome_bot_tanglish_buddy',
        role: 'assistant',
        content: bots[1].welcomeMessage,
        timestamp: now - 43200_000,
      },
    ],
  };
  return {
    bots,
    activeBotId: bots[0].id,
    conversations,
  };
}

export function buildBotLanguageDirective(language: BotLanguage): string {
  switch (language) {
    case 'tamil':
      return 'Respond in clear natural Tamil script (தமிழ்). Keep technical terms easy to understand.';
    case 'tanglish':
      return 'Respond in friendly Tanglish (Tamil written using English alphabet mixed with simple English terms).';
    case 'english':
      return 'Respond in clear, concise English.';
    default:
      return 'Detect and match the language used by the user (English, Tamil, or Tanglish).';
  }
}
