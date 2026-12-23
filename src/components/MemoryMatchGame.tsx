import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  Lightbulb,
  Play,
  RotateCcw,
  Star,
  Trophy,
} from 'lucide-react';
import {
  calculateMemoryMatchScore,
  calculateMemoryVictoryBonus,
  createMemoryDeck,
  findHintPair,
  formatArenaTimer,
  getCompanionReactionLine,
  MEMORY_DIFFICULTY_CONFIGS,
} from '../services/gameArenaData';
import { playGameSound } from '../services/gameSoundFx';
import type {
  CompanionMode,
  GameArenaStats,
  GameDifficulty,
  MaxGameReaction,
  MemoryCardItem,
  MemoryGamePhase,
} from '../types/gameArena';

interface MemoryMatchGameProps {
  companionMode: CompanionMode;
  soundEnabled: boolean;
  stats: GameArenaStats;
  onReaction: (reaction: MaxGameReaction) => void;
  onWin: (result: {
    difficulty: GameDifficulty;
    score: number;
    moves: number;
    seconds: number;
    maxStreak: number;
  }) => boolean;
  onBackToHub: () => void;
  onSwitchToQuiz: () => void;
}

const CONFETTI_COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#facc15', '#f472b6', '#fb923c'];

export function MemoryMatchGame({
  companionMode,
  soundEnabled,
  stats,
  onReaction,
  onWin,
  onBackToHub,
  onSwitchToQuiz,
}: MemoryMatchGameProps) {
  const [phase, setPhase] = useState<MemoryGamePhase>('menu');
  const [difficulty, setDifficulty] = useState<GameDifficulty>('easy');
  const [cards, setCards] = useState<MemoryCardItem[]>([]);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [moves, setMoves] = useState(0);
  const [matches, setMatches] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintUids, setHintUids] = useState<string[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [victoryInfo, setVictoryInfo] = useState<{
    bonus: number;
    stars: 1 | 2 | 3;
    isNewBest: boolean;
    finalScore: number;
  } | null>(null);

  const mismatchTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const victoryReportedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  useEffect(() => {
    if (phase !== 'playing') return;
    const id = window.setInterval(() => {
      setSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const config = MEMORY_DIFFICULTY_CONFIGS[difficulty];

  const startGame = useCallback(
    (nextDifficulty: GameDifficulty = difficulty) => {
      clearTimers();
      victoryReportedRef.current = false;
      setDifficulty(nextDifficulty);
      setCards(createMemoryDeck(nextDifficulty));
      setSelectedUids([]);
      setMoves(0);
      setMatches(0);
      setScore(0);
      setStreak(0);
      setMaxStreak(0);
      setSeconds(0);
      setHintsUsed(0);
      setHintUids([]);
      setIsChecking(false);
      setVictoryInfo(null);
      setPhase('playing');
      playGameSound('click', soundEnabled);
      onReaction({
        text: getCompanionReactionLine('memory_start', companionMode),
        expression: 'happy',
        speak: true,
      });
    },
    [clearTimers, companionMode, difficulty, onReaction, soundEnabled],
  );

  const handleCardPress = useCallback(
    (uid: string) => {
      if (phase !== 'playing' || isChecking) return;
      const target = cards.find((c) => c.uid === uid);
      if (!target || target.isMatched || target.isFlipped) return;

      playGameSound('flip', soundEnabled);
      setHintUids((prev) => (prev.length > 0 ? [] : prev));

      const nextSelected = [...selectedUids, uid];
      const nextCards = cards.map((c) =>
        c.uid === uid ? { ...c, isFlipped: true, seenBefore: true } : c,
      );
      setCards(nextCards);
      setSelectedUids(nextSelected);

      if (nextSelected.length === 1) {
        onReaction({
          text: 'Nice pick — now find its matching twin!',
          expression: 'thinking',
          speak: false,
        });
        return;
      }

      if (nextSelected.length === 2) {
        const [firstUid, secondUid] = nextSelected;
        const firstCard = nextCards.find((c) => c.uid === firstUid);
        const secondCard = nextCards.find((c) => c.uid === secondUid);
        const nextMoves = moves + 1;
        setMoves(nextMoves);

        if (firstCard && secondCard && firstCard.pairId === secondCard.pairId) {
          const nextStreak = streak + 1;
          const nextMaxStreak = Math.max(maxStreak, nextStreak);
          const gained = calculateMemoryMatchScore({
            difficulty,
            streak: nextStreak,
            companionMode,
            movesSoFar: nextMoves,
          });
          const nextScore = score + gained;
          const nextMatches = matches + 1;

          const matchedCards = nextCards.map((c) =>
            c.uid === firstUid || c.uid === secondUid
              ? { ...c, isMatched: true, isFlipped: true }
              : c,
          );
          setCards(matchedCards);
          setSelectedUids([]);
          setMatches(nextMatches);
          setStreak(nextStreak);
          setMaxStreak(nextMaxStreak);
          setScore(nextScore);

          if (nextMatches >= config.pairs && !victoryReportedRef.current) {
            victoryReportedRef.current = true;
            const { bonus, stars } = calculateMemoryVictoryBonus({
              difficulty,
              moves: nextMoves,
              seconds,
              companionMode,
            });
            const finalScore = nextScore + bonus;
            setScore(finalScore);
            const isNewBest = onWin({
              difficulty,
              score: finalScore,
              moves: nextMoves,
              seconds,
              maxStreak: nextMaxStreak,
            });
            setVictoryInfo({ bonus, stars, isNewBest, finalScore });
            setPhase('victory');
            playGameSound('victory', soundEnabled);
            onReaction({
              text: getCompanionReactionLine('memory_win', companionMode),
              expression: 'celebrating',
              speak: true,
            });
          } else {
            playGameSound('match', soundEnabled);
            onReaction({
              text:
                nextStreak >= 2
                  ? `${getCompanionReactionLine('memory_streak', companionMode)} (+${gained})`
                  : `${getCompanionReactionLine('memory_match', companionMode)} (+${gained})`,
              expression: nextStreak >= 2 ? 'celebrating' : 'happy',
              speak: true,
            });
          }
        } else {
          setIsChecking(true);
          setStreak(0);
          playGameSound('mismatch', soundEnabled);
          onReaction({
            text: getCompanionReactionLine('memory_miss', companionMode),
            expression: 'surprised',
            speak: false,
          });

          mismatchTimerRef.current = window.setTimeout(() => {
            setCards((prev) =>
              prev.map((c) =>
                c.uid === firstUid || c.uid === secondUid
                  ? { ...c, isFlipped: false }
                  : c,
              ),
            );
            setSelectedUids([]);
            setIsChecking(false);
            mismatchTimerRef.current = null;
          }, 720);
        }
      }
    },
    [
      cards,
      companionMode,
      config.pairs,
      difficulty,
      isChecking,
      matches,
      maxStreak,
      moves,
      onReaction,
      onWin,
      phase,
      score,
      seconds,
      selectedUids,
      soundEnabled,
      streak,
    ],
  );

  const handleHint = useCallback(() => {
    if (phase !== 'playing' || isChecking) return;
    const pair = findHintPair(cards);
    if (!pair) return;
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    setHintUids(pair);
    setHintsUsed((prev) => prev + 1);
    if (companionMode === 'challenge') {
      setScore((prev) => Math.max(0, prev - 25));
    }
    playGameSound('hint', soundEnabled);
    onReaction({
      text: getCompanionReactionLine('memory_hint', companionMode),
      expression: 'happy',
      speak: true,
    });
    hintTimerRef.current = window.setTimeout(() => {
      setHintUids([]);
      hintTimerRef.current = null;
    }, 2200);
  }, [cards, companionMode, isChecking, onReaction, phase, soundEnabled]);

  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 28 }, (_, idx) => {
        const angle = (idx / 28) * Math.PI * 2;
        const radius = 90 + (idx % 4) * 38;
        const dx = Math.round(Math.cos(angle) * radius);
        const dy = Math.round(Math.sin(angle) * radius * 0.72 + 55);
        return {
          id: idx,
          style: {
            width: idx % 2 === 0 ? '9px' : '7px',
            height: idx % 3 === 0 ? '9px' : '12px',
            borderRadius: idx % 3 === 0 ? '9999px' : '2px',
            backgroundColor: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
            animationDelay: `${(idx % 6) * 45}ms`,
            '--arena-dx': `${dx}px`,
            '--arena-dy': `${dy}px`,
            '--arena-rot': `${(idx % 2 === 0 ? 1 : -1) * (240 + idx * 18)}deg`,
          } as CSSProperties,
        };
      }),
    [],
  );

  const gridClass =
    difficulty === 'easy'
      ? 'grid-cols-3 sm:grid-cols-4'
      : difficulty === 'medium'
        ? 'grid-cols-4'
        : 'grid-cols-4 sm:grid-cols-5';

  // ==================== MENU ====================
  if (phase === 'menu') {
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
            Memory Match · {companionMode === 'challenge' ? 'Challenge (+25%)' : 'Buddy'}
          </span>
        </div>

        <div>
          <h3 className="font-display text-xl font-bold text-white tracking-tight">
            Memory Match
          </h3>
          <p className="text-sm text-slate-300 mt-1 leading-relaxed">
            Flip two cards at a time to pair every glowing icon. Faster clears and streaks earn bonus points.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-violet-200">Select difficulty</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Memory Match difficulty">
            {(['easy', 'medium', 'hard'] as GameDifficulty[]).map((diffId) => {
              const cfg = MEMORY_DIFFICULTY_CONFIGS[diffId];
              const best = stats.memoryBestByDifficulty[diffId];
              const active = difficulty === diffId;
              return (
                <button
                  key={diffId}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setDifficulty(diffId);
                    playGameSound('click', soundEnabled);
                  }}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors min-h-[82px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                    active
                      ? 'bg-violet-600/25 border-violet-400 text-white'
                      : 'bg-[#121836] hover:bg-[#19214A] border-violet-400/20 text-slate-200'
                  }`}
                >
                  <span className="text-sm font-semibold">{cfg.label}</span>
                  <span className="text-[11px] text-slate-300 tabular-nums">
                    {cfg.pairs} pairs · {cfg.pairs * 2} cards
                  </span>
                  <span className="text-[11px] text-sky-300/90 tabular-nums mt-auto">
                    {best ? `Best ${best.bestScore}` : `Par ${cfg.parMoves} moves`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => startGame(difficulty)}
          data-testid="start-memory-match"
          className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Start {config.label} Game</span>
        </button>
      </div>
    );
  }

  // ==================== VICTORY ====================
  if (phase === 'victory' && victoryInfo) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-emerald-400/35 bg-[#101836] p-5 flex flex-col items-center text-center gap-4">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {confettiPieces.map((piece) => (
            <span key={piece.id} className="arena-confetti-piece" style={piece.style} />
          ))}
        </div>

        <div className="relative z-10 w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/45 flex items-center justify-center">
          <Trophy className="w-7 h-7 text-amber-300" />
        </div>

        <div className="relative z-10 space-y-1">
          <h3 className="font-display text-2xl font-bold text-white">
            All Pairs Matched!
          </h3>
          <p className="text-xs text-emerald-300 font-medium">
            {victoryInfo.isNewBest ? 'New Personal Best · ' : ''}
            {config.label} · {companionMode === 'challenge' ? 'Challenge Mode' : 'Buddy Mode'}
          </p>
          <div className="flex items-center justify-center gap-1 pt-1" aria-label={`${victoryInfo.stars} out of 3 stars`}>
            {[1, 2, 3].map((n) => (
              <Star
                key={n}
                className={`w-5 h-5 ${
                  n <= victoryInfo.stars
                    ? 'text-amber-300 fill-amber-300'
                    : 'text-slate-600'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="relative z-10 w-full grid grid-cols-3 gap-2 border-y border-violet-400/20 py-3">
          <div>
            <div className="text-[11px] text-slate-400">Score</div>
            <div className="text-lg font-bold text-white tabular-nums">{victoryInfo.finalScore}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Moves</div>
            <div className="text-lg font-bold text-sky-300 tabular-nums">{moves}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Time</div>
            <div className="text-lg font-bold text-violet-200 tabular-nums">
              {formatArenaTimer(seconds)}
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-300 tabular-nums">
          Time & move bonus: +{victoryInfo.bonus} pts · Best streak: {maxStreak}
          {hintsUsed > 0 ? ` · Hints used: ${hintsUsed}` : ''}
        </p>

        <div className="relative z-10 w-full flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={() => startGame(difficulty)}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={() => setPhase('menu')}
            className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-[#161F45] hover:bg-[#1E2A5C] border border-violet-400/30 text-slate-100 text-sm font-medium transition-colors"
          >
            Difficulty
          </button>
        </div>

        <button
          type="button"
          onClick={onSwitchToQuiz}
          className="relative z-10 text-xs font-medium text-sky-300 hover:text-sky-200 underline underline-offset-4"
        >
          Try AI Quiz Battle next
        </button>
      </div>
    );
  }

  // ==================== ACTIVE PLAY ====================
  return (
    <div className="flex flex-col gap-3">
      {/* Unboxed scoreboard bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-violet-400/20 text-xs">
        <div className="flex items-center gap-2.5 text-slate-200 tabular-nums">
          <span>
            <strong className="text-white">{matches}</strong>/{config.pairs} matched
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>
            <strong className="text-sky-300">{moves}</strong> moves
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>
            <strong className="text-emerald-300">{score}</strong> pts
          </span>
        </div>
        <div className="flex items-center gap-2 text-slate-300 tabular-nums">
          {streak >= 2 && (
            <span className="text-amber-300 font-semibold">{streak}x streak</span>
          )}
          <span className="font-mono text-violet-200">{formatArenaTimer(seconds)}</span>
        </div>
      </div>

      {/* Card Grid */}
      <div
        className={`grid ${gridClass} gap-2 sm:gap-2.5`}
        role="grid"
        aria-label="Memory Match cards"
      >
        {cards.map((card, idx) => {
          const isHinted = hintUids.includes(card.uid);
          const revealed = card.isFlipped || card.isMatched;
          return (
            <button
              key={card.uid}
              type="button"
              onClick={() => handleCardPress(card.uid)}
              disabled={card.isMatched || isChecking}
              aria-label={
                revealed
                  ? `Card ${idx + 1}: ${card.label}${card.isMatched ? ', matched' : ''}`
                  : `Card ${idx + 1}: face down`
              }
              data-testid={`memory-card-${idx}`}
              data-pair-id={card.pairId}
              className={`arena-card-perspective aspect-[4/4.3] min-h-[58px] rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-default ${
                isHinted ? 'arena-hint-pulse ring-2 ring-amber-300' : ''
              }`}
            >
              <div className={`arena-card-inner ${revealed ? 'is-flipped' : ''}`}>
                {/* Card Front (face-down back design) */}
                <div className="arena-card-face rounded-xl border border-violet-400/35 bg-gradient-to-br from-[#19214D] to-[#101634] hover:border-sky-400/60 flex items-center justify-center transition-colors">
                  <span className="font-display text-lg font-bold text-violet-300/70 select-none">
                    ?
                  </span>
                </div>

                {/* Card Back (revealed symbol face) */}
                <div
                  className={`arena-card-face arena-card-back rounded-xl border bg-gradient-to-br ${card.bgClass} ${
                    card.isMatched ? 'border-emerald-400/80 opacity-90' : card.borderClass
                  } flex flex-col items-center justify-center gap-0.5 p-1`}
                >
                  <span className="text-2xl sm:text-3xl leading-none select-none" aria-hidden="true">
                    {card.symbol}
                  </span>
                  <span className="text-[10px] font-medium text-white/90 truncate max-w-full">
                    {card.label}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={handleHint}
          disabled={isChecking || matches >= config.pairs}
          data-testid="memory-hint-button"
          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-200 disabled:opacity-45 transition-colors"
        >
          <Lightbulb className="w-4 h-4" />
          <span>Hint{companionMode === 'challenge' ? ' (-25)' : ''}</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => startGame(difficulty)}
            data-testid="memory-restart-button"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-slate-100 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={() => {
              clearTimers();
              setPhase('menu');
            }}
            className="inline-flex items-center justify-center min-h-[42px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-slate-300 transition-colors"
          >
            Levels
          </button>
        </div>
      </div>
    </div>
  );
}
