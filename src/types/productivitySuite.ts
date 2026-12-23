export type SuiteAppId = 'dashboard' | 'study' | 'expenses' | 'quiz' | 'notes' | 'chatbot';

export type StudyPriority = 'high' | 'medium' | 'low';

export interface StudySubject {
  id: string;
  name: string;
  color: string;
}

export interface StudyTopic {
  id: string;
  subjectId: string;
  title: string;
  priority: StudyPriority;
  estimatedMinutes: number;
  completed: boolean;
  createdAt: number;
  completedAt?: number;
}

export interface StudySession {
  id: string;
  subjectId: string;
  title: string;
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  completed: boolean;
}

export interface StudyExam {
  id: string;
  subjectId: string;
  title: string;
  examDate: string; // YYYY-MM-DD
  priority: StudyPriority;
  notes?: string;
}

export interface StudyPlannerState {
  subjects: StudySubject[];
  topics: StudyTopic[];
  sessions: StudySession[];
  exams: StudyExam[];
  dailyGoalMinutes: number;
  studyLogByDate: Record<string, number>; // YYYY-MM-DD -> minutes logged
  remindersEnabled: boolean;
}

export type TransactionType = 'income' | 'expense';

export interface ExpenseTransaction {
  id: string;
  type: TransactionType;
  amount: number;
  category: string;
  date: string; // YYYY-MM-DD
  description: string;
  createdAt: number;
}

export interface ExpenseTrackerState {
  transactions: ExpenseTransaction[];
  budgets: Record<string, number>; // category -> monthly budget
  currency: string;
}

export type QuizDifficulty = 'easy' | 'medium' | 'hard';

export interface QuizQuestion {
  id: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number; // 0..3
  explanation?: string;
}

export interface CustomQuiz {
  id: string;
  title: string;
  description: string;
  difficulty: QuizDifficulty;
  timeLimitSeconds: number; // 0 = untimed
  randomizeOrder: boolean;
  questions: QuizQuestion[];
  createdAt: number;
  updatedAt: number;
}

export interface QuizAttemptAnswer {
  questionId: string;
  question: string;
  options: [string, string, string, string];
  selectedIndex: number; // -1 if skipped/timed out
  correctIndex: number;
  isCorrect: boolean;
  explanation?: string;
}

export interface QuizAttemptResult {
  id: string;
  quizId: string;
  quizTitle: string;
  difficulty: QuizDifficulty;
  score: number;
  total: number;
  percentage: number;
  durationSeconds: number;
  completedAt: number;
  answers: QuizAttemptAnswer[];
}

export interface QuizAppState {
  quizzes: CustomQuiz[];
  history: QuizAttemptResult[];
}

export type NoteColor = 'slate' | 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose';

export interface SmartNote {
  id: string;
  title: string;
  contentHtml: string; // sanitized rich HTML
  folder: string;
  tags: string[];
  color: NoteColor;
  pinned: boolean;
  favorite: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SmartNotesState {
  notes: SmartNote[];
  folders: string[];
}

export type BotLanguage = 'english' | 'tamil' | 'tanglish' | 'auto';

export interface CustomBotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  model?: string;
}

export interface CustomChatbotConfig {
  id: string;
  name: string;
  purpose: string;
  personality: string;
  language: BotLanguage;
  systemInstruction: string;
  welcomeMessage: string;
  accentColor: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatbotBuilderState {
  bots: CustomChatbotConfig[];
  activeBotId: string | null;
  conversations: Record<string, CustomBotMessage[]>;
}

export interface StorageWriteResult {
  ok: boolean;
  mode: 'localStorage' | 'memory';
  error?: string;
}
