import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Play,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import {
  buildQuizRound,
  getCompanionReactionLine,
  getQuizPerformanceFeedback,
  QUIZ_CATEGORIES,
  QUIZ_CHALLENGE_SECONDS,
  QUIZ_DIFFICULTY_POINTS,
} from '../services/gameArenaData';
import { playGameSound } from '../services/gameSoundFx';
import type {
  CompanionMode,
  GameArenaStats,
  GameDifficulty,
  MaxGameReaction,
  QuizAnswerRecord,
  QuizCategory,
  QuizCategoryFilter,
  QuizGamePhase,
  QuizQuestion,
} from '../types/gameArena';

interface AiQuizBattleGameProps {
  companionMode: CompanionMode;
  soundEnabled: boolean;
  stats: GameArenaStats;
  onReaction: (reaction: MaxGameReaction) => void;
  onComplete: (result: {
    difficulty: GameDifficulty;
    score: number;
    correct: number;
    total: number;
    maxStreak: number;
  }) => boolean;
  onBackToHub: () => void;
  onSwitchToMemory: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;
const CONFETTI_COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#facc15', '#f472b6'];

export function AiQuizBattleGame({
  companionMode,
  soundEnabled,
  stats,
  onReaction,
  onComplete,
  onBackToHub,
  onSwitchToMemory,
}: AiQuizBattleGameProps) {
  const [phase, setPhase] = useState<QuizGamePhase>('menu');
  const [category, setCategory] = useState<QuizCategoryFilter>('All');
  const [difficulty, setDifficulty] = useState<GameDifficulty>('easy');
  const [roundSize, setRoundSize] = useState<5 | 8 | 10>(5);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswerRecord[]>([]);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [answeredCurrent, setAnsweredCurrent] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [timeLeft, setTimeLeft] = useState(QUIZ_CHALLENGE_SECONDS.easy);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);

  const currentQuestion = questions[currentIndex] || null;
  const maxSecondsForQuestion = QUIZ_CHALLENGE_SECONDS[difficulty];

  const startQuiz = useCallback(
    (
      nextCat: QuizCategoryFilter = category,
      nextDiff: GameDifficulty = difficulty,
      nextSize: 5 | 8 | 10 = roundSize,
    ) => {
      const round = buildQuizRound(nextCat, nextDiff, nextSize);
      setCategory(nextCat);
      setDifficulty(nextDiff);
      setRoundSize(nextSize);
      setQuestions(round);
      setCurrentIndex(0);
      setAnswers([]);
      setSelectedOption(null);
      setAnsweredCurrent(false);
      setTimedOut(false);
      setTimeLeft(QUIZ_CHALLENGE_SECONDS[nextDiff]);
      setScore(0);
      setStreak(0);
      setMaxStreak(0);
      setIsNewBest(false);
      setPhase('playing');
      playGameSound('click', soundEnabled);
      onReaction({
        text: getCompanionReactionLine('quiz_start', companionMode),
        expression: 'thinking',
        speak: true,
      });
    },
    [category, companionMode, difficulty, onReaction, roundSize, soundEnabled],
  );

  const recordAnswer = useCallback(
    (optionIdx: number | null) => {
      if (!currentQuestion || answeredCurrent) return;
      const isCorrect = optionIdx !== null && optionIdx === currentQuestion.correctIndex;
      const nextStreak = isCorrect ? streak + 1 : 0;
      const nextMaxStreak = Math.max(maxStreak, nextStreak);
      const basePts = QUIZ_DIFFICULTY_POINTS[difficulty];
      const streakBonus = isCorrect ? Math.max(0, nextStreak - 1) * 30 : 0;
      const speedBonus =
        isCorrect && companionMode === 'challenge' ? Math.max(0, Math.round(timeLeft * 3)) : 0;
      const pointsEarned = isCorrect ? basePts + streakBonus + speedBonus : 0;

      const record: QuizAnswerRecord = {
        questionId: currentQuestion.id,
        category: currentQuestion.category,
        selectedIndex: optionIdx,
        correctIndex: currentQuestion.correctIndex,
        isCorrect,
        pointsEarned,
      };

      setSelectedOption(optionIdx);
      setTimedOut(optionIdx === null);
      setAnsweredCurrent(true);
      setAnswers((prev) => [...prev, record]);
      setStreak(nextStreak);
      setMaxStreak(nextMaxStreak);
      setScore((prev) => prev + pointsEarned);

      if (isCorrect) {
        playGameSound('correct', soundEnabled);
        onReaction({
          text:
            nextStreak >= 3
              ? `${getCompanionReactionLine('quiz_streak', companionMode)} The answer is ${currentQuestion.options[currentQuestion.correctIndex]}.`
              : `${getCompanionReactionLine('quiz_correct', companionMode)} ${currentQuestion.options[currentQuestion.correctIndex]} is right!`,
          expression: nextStreak >= 3 ? 'celebrating' : 'happy',
          speak: true,
        });
      } else {
        playGameSound('wrong', soundEnabled);
        const lead =
          optionIdx === null
            ? getCompanionReactionLine('quiz_timeout', companionMode)
            : getCompanionReactionLine('quiz_wrong', companionMode);
        onReaction({
          text: `${lead} Correct answer: ${currentQuestion.options[currentQuestion.correctIndex]}. ${currentQuestion.explanation}`,
          expression: 'surprised',
          speak: true,
        });
      }
    },
    [
      answeredCurrent,
      companionMode,
      currentQuestion,
      difficulty,
      maxStreak,
      onReaction,
      soundEnabled,
      streak,
      timeLeft,
    ],
  );

  // Countdown timer in Challenge Mode only
  useEffect(() => {
    if (phase !== 'playing' || companionMode !== 'challenge' || answeredCurrent) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [answeredCurrent, companionMode, currentIndex, phase]);

  useEffect(() => {
    if (
      phase === 'playing' &&
      companionMode === 'challenge' &&
      !answeredCurrent &&
      timeLeft === 0
    ) {
      recordAnswer(null);
    }
  }, [answeredCurrent, companionMode, phase, recordAnswer, timeLeft]);

  const handleNext = useCallback(() => {
    if (currentIndex + 1 >= questions.length) {
      const correctCount = answers.filter((a) => a.isCorrect).length;
      const accuracy =
        questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
      const bestEarned = onComplete({
        difficulty,
        score,
        correct: correctCount,
        total: questions.length,
        maxStreak,
      });
      setIsNewBest(bestEarned);
      const feedback = getQuizPerformanceFeedback({
        accuracy,
        maxStreak,
        difficulty,
        companionMode,
      });
      setPhase('summary');
      playGameSound(accuracy >= 70 ? 'victory' : 'click', soundEnabled);
      onReaction({
        text: feedback.message,
        expression: feedback.expression,
        speak: true,
      });
      return;
    }

    setCurrentIndex((prev) => prev + 1);
    setSelectedOption(null);
    setAnsweredCurrent(false);
    setTimedOut(false);
    setTimeLeft(QUIZ_CHALLENGE_SECONDS[difficulty]);
    playGameSound('click', soundEnabled);
    onReaction({
      text: `Question ${currentIndex + 2} coming up! Put your thinking cap on.`,
      expression: 'thinking',
      speak: false,
    });
  }, [
    answers,
    companionMode,
    currentIndex,
    difficulty,
    maxStreak,
    onComplete,
    onReaction,
    questions.length,
    score,
    soundEnabled,
  ]);

  // Keyboard shortcuts (1-4 to pick option, Enter for Next)
  useEffect(() => {
    if (phase !== 'playing') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (!answeredCurrent && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault();
        recordAnswer(Number(event.key) - 1);
      } else if (answeredCurrent && event.key === 'Enter') {
        event.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answeredCurrent, handleNext, phase, recordAnswer]);

  const correctCount = answers.filter((a) => a.isCorrect).length;
  const wrongCount = answers.length - correctCount;

  const categoryBreakdown = useMemo(() => {
    const map = new Map<QuizCategory, { correct: number; total: number }>();
    for (const ans of answers) {
      const entry = map.get(ans.category) || { correct: 0, total: 0 };
      entry.total += 1;
      if (ans.isCorrect) entry.correct += 1;
      map.set(ans.category, entry);
    }
    return Array.from(map.entries());
  }, [answers]);

  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const angle = (idx / 24) * Math.PI * 2;
        const radius = 84 + (idx % 3) * 34;
        return {
          id: idx,
          style: {
            width: '8px',
            height: idx % 2 === 0 ? '12px' : '8px',
            borderRadius: idx % 2 === 0 ? '2px' : '9999px',
            backgroundColor: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
            animationDelay: `${(idx % 5) * 50}ms`,
            '--arena-dx': `${Math.round(Math.cos(angle) * radius)}px`,
            '--arena-dy': `${Math.round(Math.sin(angle) * radius * 0.7 + 50)}px`,
            '--arena-rot': `${(idx % 2 === 0 ? 1 : -1) * (200 + idx * 14)}deg`,
          } as CSSProperties,
        };
      }),
    [],
  );

  // ==================== MENU ====================
  if (phase === 'menu') {
    const best = stats.quizBestByDifficulty[difficulty];
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Arena</span>
          </button>
          <span className="text-xs text-slate-400">
            AI Quiz Battle · {companionMode === 'challenge' ? 'Timed Challenge' : 'Buddy Mode'}
          </span>
        </div>

        <div>
          <h3 className="font-display text-xl font-bold text-white tracking-tight">
            AI Quiz Battle
          </h3>
          <p className="text-sm text-slate-300 mt-1 leading-relaxed">
            Test your knowledge offline with MAX across Science, Tech, AI/ML, General Knowledge, and Computer Science.
          </p>
        </div>

        {/* Category selector */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-violet-200">Category</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Quiz category">
            {(['All', ...QUIZ_CATEGORIES] as QuizCategoryFilter[]).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setCategory(cat);
                    playGameSound('click', soundEnabled);
                  }}
                  className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    active
                      ? 'bg-sky-600/30 border-sky-400 text-white'
                      : 'bg-[#121836] hover:bg-[#19214A] border-violet-400/20 text-slate-300'
                  }`}
                >
                  {cat === 'All' ? 'All Categories' : cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Difficulty & Length */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-violet-200">Difficulty</p>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0A0F24] border border-violet-400/20">
              {(['easy', 'medium', 'hard'] as GameDifficulty[]).map((diffId) => {
                const active = difficulty === diffId;
                return (
                  <button
                    key={diffId}
                    type="button"
                    onClick={() => {
                      setDifficulty(diffId);
                      playGameSound('click', soundEnabled);
                    }}
                    className={`min-h-[36px] rounded-lg text-xs font-semibold capitalize transition-colors ${
                      active
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {diffId}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-violet-200">Questions</p>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0A0F24] border border-violet-400/20">
              {([5, 8, 10] as Array<5 | 8 | 10>).map((size) => {
                const active = roundSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => {
                      setRoundSize(size);
                      playGameSound('click', soundEnabled);
                    }}
                    className={`min-h-[36px] rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                      active
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {size} Qs
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 tabular-nums">
          {best
            ? `Personal best (${difficulty}): ${best.bestScore} pts · ${best.bestAccuracy}% accuracy · ${best.bestStreak} streak`
            : `${QUIZ_DIFFICULTY_POINTS[difficulty]} pts per right answer · Streak bonuses included`}
          {companionMode === 'challenge'
            ? ` · ${QUIZ_CHALLENGE_SECONDS[difficulty]}s timer`
            : ''}
        </p>

        <button
          type="button"
          onClick={() => startQuiz(category, difficulty, roundSize)}
          data-testid="start-quiz-battle"
          className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Start Quiz Battle</span>
        </button>
      </div>
    );
  }

  // ==================== SUMMARY ====================
  if (phase === 'summary') {
    const accuracy =
      questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    const feedback = getQuizPerformanceFeedback({
      accuracy,
      maxStreak,
      difficulty,
      companionMode,
    });
    return (
      <div className="relative overflow-hidden rounded-2xl border border-violet-400/35 bg-[#101836] p-5 flex flex-col items-center text-center gap-4">
        {accuracy >= 70 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {confettiPieces.map((piece) => (
              <span key={piece.id} className="arena-confetti-piece" style={piece.style} />
            ))}
          </div>
        )}

        <div className="relative z-10 w-14 h-14 rounded-2xl bg-violet-500/20 border border-violet-400/45 flex items-center justify-center">
          <Trophy className="w-7 h-7 text-amber-300" />
        </div>

        <div className="relative z-10 space-y-1">
          <h3 className="font-display text-2xl font-bold text-white">{feedback.title}</h3>
          <p className="text-xs text-sky-300 font-medium capitalize">
            {isNewBest ? 'New Personal Best · ' : ''}
            {category === 'All' ? 'Mixed Categories' : category} · {difficulty}
          </p>
          <p className="text-sm text-slate-200 max-w-sm leading-relaxed pt-1">
            {feedback.message}
          </p>
        </div>

        <div className="relative z-10 w-full grid grid-cols-4 gap-2 border-y border-violet-400/20 py-3">
          <div>
            <div className="text-[11px] text-slate-400">Score</div>
            <div className="text-lg font-bold text-white tabular-nums">{score}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Accuracy</div>
            <div className="text-lg font-bold text-sky-300 tabular-nums">{accuracy}%</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Right/Wrong</div>
            <div className="text-lg font-bold tabular-nums">
              <span className="text-emerald-300">{correctCount}</span>
              <span className="text-slate-500">/</span>
              <span className="text-rose-300">{wrongCount}</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Streak</div>
            <div className="text-lg font-bold text-amber-300 tabular-nums">{maxStreak}</div>
          </div>
        </div>

        {categoryBreakdown.length > 0 && (
          <div className="relative z-10 w-full text-left space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-400">Category breakdown</p>
            <div className="space-y-1">
              {categoryBreakdown.map(([cat, res]) => (
                <div key={cat} className="flex items-center justify-between text-xs text-slate-200">
                  <span>{cat}</span>
                  <span className="tabular-nums font-medium text-violet-200">
                    {res.correct}/{res.total}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="relative z-10 w-full flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={() => startQuiz(category, difficulty, roundSize)}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={() => setPhase('menu')}
            className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-[#161F45] hover:bg-[#1E2A5C] border border-violet-400/30 text-slate-100 text-sm font-medium transition-colors"
          >
            Settings
          </button>
        </div>

        <button
          type="button"
          onClick={onSwitchToMemory}
          className="relative z-10 text-xs font-medium text-violet-300 hover:text-violet-200 underline underline-offset-4"
        >
          Play Memory Match next
        </button>
      </div>
    );
  }

  // ==================== PLAYING ====================
  if (!currentQuestion) return null;
  const progressPct = ((currentIndex + (answeredCurrent ? 1 : 0)) / questions.length) * 100;
  const timerPct = (timeLeft / maxSecondsForQuestion) * 100;

  return (
    <div className="flex flex-col gap-3">
      {/* Unboxed scoreboard */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-200 tabular-nums">
          <span>
            Q <strong className="text-white">{currentIndex + 1}</strong>/{questions.length}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-emerald-300 font-semibold">{correctCount}✓</span>
          <span className="text-rose-300 font-semibold">{wrongCount}✗</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-sky-300 font-semibold">{score} pts</span>
        </div>
        <div className="flex items-center gap-2 tabular-nums">
          {streak >= 2 && (
            <span className="text-amber-300 font-semibold">{streak}x streak</span>
          )}
          {companionMode === 'challenge' && (
            <span
              className={`inline-flex items-center gap-1 font-mono font-semibold ${
                timeLeft <= 5 ? 'text-rose-300' : 'text-violet-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {timeLeft}s
            </span>
          )}
        </div>
      </div>

      {/* Round Progress Bar */}
      <div className="h-1.5 w-full rounded-full bg-[#141A3B] overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-sky-500 to-violet-500 transition-transform duration-300 origin-left"
          style={{ transform: `scaleX(${Math.max(0.04, progressPct / 100)})` }}
        />
      </div>

      {/* Challenge Timer Bar */}
      {companionMode === 'challenge' && !answeredCurrent && (
        <div className="h-1 w-full rounded-full bg-[#141A3B] overflow-hidden">
          <div
            className={`h-full transition-transform duration-500 origin-left ${
              timeLeft <= 5 ? 'bg-rose-400' : 'bg-amber-400'
            }`}
            style={{ transform: `scaleX(${Math.max(0, timerPct / 100)})` }}
          />
        </div>
      )}

      {/* Question Card */}
      <div className="space-y-1.5 pt-1">
        <p className="text-xs text-violet-300 capitalize">
          {currentQuestion.category} · {currentQuestion.difficulty}
        </p>
        <h3 className="font-display text-lg font-semibold text-white leading-snug">
          {currentQuestion.question}
        </h3>
      </div>

      {/* Answer Options */}
      <div className="grid grid-cols-1 gap-2" role="group" aria-label="Answer options">
        {currentQuestion.options.map((optText, idx) => {
          const isSelected = selectedOption === idx;
          const isRight = idx === currentQuestion.correctIndex;
          let optionClass =
            'bg-[#131939] hover:bg-[#1C2552] border-violet-400/25 text-slate-100';
          if (answeredCurrent) {
            if (isRight) {
              optionClass = 'bg-emerald-500/20 border-emerald-400 text-emerald-50';
            } else if (isSelected && !isRight) {
              optionClass = 'bg-rose-500/20 border-rose-400 text-rose-50';
            } else {
              optionClass = 'bg-[#0F142E] border-violet-400/15 text-slate-400';
            }
          }
          return (
            <button
              key={idx}
              type="button"
              disabled={answeredCurrent}
              onClick={() => recordAnswer(idx)}
              data-testid={`quiz-option-${idx}`}
              data-correct={isRight ? 'true' : 'false'}
              className={`flex items-center gap-3 min-h-[48px] w-full rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-default ${optionClass}`}
            >
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/10 text-xs font-bold shrink-0">
                {OPTION_LETTERS[idx]}
              </span>
              <span className="flex-1 leading-snug">{optText}</span>
              {answeredCurrent && isRight && (
                <Check className="w-4 h-4 text-emerald-300 shrink-0" />
              )}
              {answeredCurrent && isSelected && !isRight && (
                <X className="w-4 h-4 text-rose-300 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* Feedback & Explanation */}
      {answeredCurrent && (
        <div
          className={`rounded-xl border p-3 text-xs leading-relaxed ${
            selectedOption === currentQuestion.correctIndex
              ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-100'
              : 'bg-rose-500/12 border-rose-400/35 text-rose-100'
          }`}
          data-testid="quiz-explanation"
        >
          <p className="font-semibold mb-0.5">
            {timedOut
              ? `Time’s up! Answer: ${currentQuestion.options[currentQuestion.correctIndex]}`
              : selectedOption === currentQuestion.correctIndex
                ? `Correct! (+${answers[answers.length - 1]?.pointsEarned || 0} pts)`
                : `Not quite — correct answer is ${currentQuestion.options[currentQuestion.correctIndex]}`}
          </p>
          <p className="text-slate-200">{currentQuestion.explanation}</p>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => startQuiz(category, difficulty, roundSize)}
            data-testid="quiz-restart-button"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-slate-200 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={() => setPhase('menu')}
            className="inline-flex items-center justify-center min-h-[42px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-slate-300 transition-colors"
          >
            Topics
          </button>
        </div>

        {answeredCurrent && (
          <button
            type="button"
            onClick={handleNext}
            data-testid="quiz-next-button"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors"
          >
            <span>{currentIndex + 1 >= questions.length ? 'See Final Score' : 'Next Question'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
