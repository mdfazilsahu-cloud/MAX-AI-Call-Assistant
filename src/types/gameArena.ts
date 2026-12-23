import type { RobotEmotion } from './robot';

export type GameArenaTab = 'hub' | 'memory' | 'quiz';

export type GameDifficulty = 'easy' | 'medium' | 'hard';

export type CompanionMode = 'buddy' | 'challenge';

export type GameExpressionCue =
  | 'neutral'
  | 'thinking'
  | 'happy'
  | 'surprised'
  | 'celebrating';

export interface MaxGameReaction {
  text: string;
  expression: GameExpressionCue;
  speak?: boolean;
  /** Optional override for live 3D face emotion; defaults from expression cue */
  robotEmotion?: RobotEmotion;
}

export interface MemoryCardItem {
  uid: string;
  pairId: string;
  symbol: string;
  label: string;
  accent: string;
  bgClass: string;
  borderClass: string;
  isFlipped: boolean;
  isMatched: boolean;
  seenBefore: boolean;
}

export interface MemoryDifficultyConfig {
  id: GameDifficulty;
  label: string;
  pairs: number;
  columnsMobile: number;
  columnsDesktop: number;
  parMoves: number;
  parSeconds: number;
  baseMatchPoints: number;
}

export type MemoryGamePhase = 'menu' | 'playing' | 'victory';

export interface MemoryBestRecord {
  bestScore: number;
  bestMoves: number;
  bestSeconds: number;
  wins: number;
}

export type QuizCategory =
  | 'Science'
  | 'Technology'
  | 'AI/ML'
  | 'General Knowledge'
  | 'Computer Science';

export type QuizCategoryFilter = 'All' | QuizCategory;

export interface QuizQuestion {
  id: string;
  category: QuizCategory;
  difficulty: GameDifficulty;
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
}

export interface QuizAnswerRecord {
  questionId: string;
  category: QuizCategory;
  selectedIndex: number | null; // null indicates timeout
  correctIndex: number;
  isCorrect: boolean;
  pointsEarned: number;
}

export type QuizGamePhase = 'menu' | 'playing' | 'summary';

export interface QuizBestRecord {
  bestScore: number;
  bestAccuracy: number;
  bestStreak: number;
  played: number;
}

export interface GameArenaStats {
  totalGamesPlayed: number;
  memoryWins: number;
  quizRoundsCompleted: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  allTimeBestStreak: number;
  memoryBestByDifficulty: Partial<Record<GameDifficulty, MemoryBestRecord>>;
  quizBestByDifficulty: Partial<Record<GameDifficulty, QuizBestRecord>>;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  preferredCompanionMode: CompanionMode;
  lastUpdatedAt: number;
}
