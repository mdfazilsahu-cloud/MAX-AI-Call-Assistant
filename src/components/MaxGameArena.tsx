import { useCallback, useEffect, useState } from 'react';
import {
  BrainCircuit,
  Gamepad2,
  Grid2x2,
  Swords,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  EXPRESSION_LABELS,
  loadGameArenaStats,
  recordMemoryWin,
  recordQuizCompletion,
  resetGameArenaStats,
  saveGameArenaStats,
} from '../services/gameArenaData';
import { playGameSound } from '../services/gameSoundFx';
import type {
  CompanionMode,
  GameArenaStats,
  GameArenaTab,
  GameDifficulty,
  GameExpressionCue,
  MaxGameReaction,
} from '../types/gameArena';
import { AiQuizBattleGame } from './AiQuizBattleGame';
import { MemoryMatchGame } from './MemoryMatchGame';

interface MaxGameArenaProps {
  onClose: () => void;
  onMaxReaction: (reaction: MaxGameReaction, voiceEnabled: boolean) => void;
}

export function MaxGameArena({ onClose, onMaxReaction }: MaxGameArenaProps) {
  const [activeTab, setActiveTab] = useState<GameArenaTab>('hub');
  const [stats, setStats] = useState<GameArenaStats>(() => loadGameArenaStats());
  const [confirmReset, setConfirmReset] = useState(false);
  const [lastReaction, setLastReaction] = useState<{
    text: string;
    expression: GameExpressionCue;
  }>({
    text: 'Welcome to MAX Game Arena! Pick Memory Match or AI Quiz Battle.',
    expression: 'happy',
  });

  const companionMode: CompanionMode = stats.preferredCompanionMode;
  const soundEnabled = stats.soundEnabled;
  const voiceEnabled = stats.voiceEnabled;

  // Persist stats safely whenever updated
  useEffect(() => {
    saveGameArenaStats(stats);
  }, [stats]);

  // Greet the player softly on open
  useEffect(() => {
    onMaxReaction(
      {
        text: 'Welcome to MAX Game Arena! Choose Memory Match or AI Quiz Battle.',
        expression: 'happy',
        speak: true,
      },
      stats.voiceEnabled,
    );
    // Only run once when Arena opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleReaction = useCallback(
    (reaction: MaxGameReaction) => {
      setLastReaction({ text: reaction.text, expression: reaction.expression });
      onMaxReaction(reaction, voiceEnabled);
    },
    [onMaxReaction, voiceEnabled],
  );

  const handleMemoryWin = useCallback(
    (result: {
      difficulty: GameDifficulty;
      score: number;
      moves: number;
      seconds: number;
      maxStreak: number;
    }): boolean => {
      let isNewBest = false;
      setStats((prev) => {
        const next = recordMemoryWin(prev, result);
        isNewBest = next.isNewBest;
        return next.stats;
      });
      return isNewBest;
    },
    [],
  );

  const handleQuizComplete = useCallback(
    (result: {
      difficulty: GameDifficulty;
      score: number;
      correct: number;
      total: number;
      maxStreak: number;
    }): boolean => {
      let isNewBest = false;
      setStats((prev) => {
        const next = recordQuizCompletion(prev, result);
        isNewBest = next.isNewBest;
        return next.stats;
      });
      return isNewBest;
    },
    [],
  );

  const bestMemoryScore = Math.max(
    0,
    ...Object.values(stats.memoryBestByDifficulty).map((r) => r?.bestScore || 0),
  );
  const bestQuizScore = Math.max(
    0,
    ...Object.values(stats.quizBestByDifficulty).map((r) => r?.bestScore || 0),
  );

  return (
    <div
      className="flex flex-col h-full min-h-0 bg-[#0B1026] text-slate-100"
      data-testid="max-game-arena"
    >
      {/* Arena Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-violet-500/20 bg-[#0A0F24]">
        <div className="flex items-center gap-2 min-w-0">
          <Gamepad2 className="w-4 h-4 text-violet-300 shrink-0" />
          <h2 className="font-display text-sm font-bold text-white truncate">
            MAX Game Arena
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setStats((prev) => {
                const nextSound = !prev.soundEnabled;
                if (nextSound) playGameSound('click', true);
                return { ...prev, soundEnabled: nextSound };
              });
            }}
            aria-label={soundEnabled ? 'Mute game sound effects' : 'Enable game sound effects'}
            title={soundEnabled ? 'Sound FX On' : 'Sound FX Off'}
            className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-lg border text-xs transition-colors ${
              soundEnabled
                ? 'bg-[#141A3B] border-violet-400/25 text-sky-300 hover:bg-[#1E2654]'
                : 'bg-[#0F142E] border-slate-700 text-slate-500 hover:text-slate-300'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setStats((prev) => ({ ...prev, voiceEnabled: !prev.voiceEnabled }));
            }}
            aria-label={voiceEnabled ? 'Turn off MAX game voice' : 'Turn on MAX game voice'}
            title={voiceEnabled ? 'MAX Voice Cues On' : 'MAX Voice Cues Off'}
            className={`inline-flex items-center justify-center min-h-[34px] px-2 rounded-lg border text-[11px] font-medium whitespace-nowrap transition-colors ${
              voiceEnabled
                ? 'bg-violet-600/25 border-violet-400/45 text-violet-100'
                : 'bg-[#0F142E] border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            Voice {voiceEnabled ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close MAX Game Arena"
            className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mode Bar: Buddy Mode vs Challenge Mode */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-violet-500/15 bg-[#0D1330]">
        <div
          className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#080C1E] border border-violet-400/20"
          role="radiogroup"
          aria-label="Companion Mode"
        >
          <button
            type="button"
            role="radio"
            aria-checked={companionMode === 'buddy'}
            data-testid="companion-mode-buddy"
            onClick={() => {
              setStats((prev) => ({ ...prev, preferredCompanionMode: 'buddy' }));
              playGameSound('click', soundEnabled);
              handleReaction({
                text: 'Buddy Mode on! Relaxed pace, friendly hints, and good vibes.',
                expression: 'happy',
                speak: true,
              });
            }}
            className={`inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
              companionMode === 'buddy'
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Buddy Mode
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={companionMode === 'challenge'}
            data-testid="companion-mode-challenge"
            onClick={() => {
              setStats((prev) => ({ ...prev, preferredCompanionMode: 'challenge' }));
              playGameSound('click', soundEnabled);
              handleReaction({
                text: 'Challenge Mode activated! Bonus points, timers, and epic streaks!',
                expression: 'celebrating',
                speak: true,
              });
            }}
            className={`inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
              companionMode === 'challenge'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Swords className="w-3 h-3" />
            <span>Challenge</span>
          </button>
        </div>

        <span className="text-[11px] text-violet-200/90 whitespace-nowrap">
          MAX · {EXPRESSION_LABELS[lastReaction.expression]}
        </span>
      </div>

      {/* Live MAX reaction line (compact, never blocks board) */}
      <div className="shrink-0 px-3.5 py-2 border-b border-violet-500/15 bg-[#0A0F24]/70">
        <p className="text-xs text-slate-200 leading-snug line-clamp-2" data-testid="arena-max-reaction">
          {lastReaction.text}
        </p>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto chat-scroll p-3.5 sm:p-4">
        {activeTab === 'hub' && (
          <div className="flex flex-col gap-4">
            {/* Compact Career Stats */}
            <div className="grid grid-cols-4 gap-2 pb-3 border-b border-violet-400/20 text-center">
              <div>
                <div className="text-[10px] text-slate-400">Played</div>
                <div className="text-base font-bold text-white tabular-nums">
                  {stats.totalGamesPlayed}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Match Best</div>
                <div className="text-base font-bold text-violet-300 tabular-nums">
                  {bestMemoryScore}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Quiz Best</div>
                <div className="text-base font-bold text-sky-300 tabular-nums">
                  {bestQuizScore}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Streak</div>
                <div className="text-base font-bold text-amber-300 tabular-nums">
                  {stats.allTimeBestStreak}
                </div>
              </div>
            </div>

            {/* Game Launcher Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('memory');
                  playGameSound('click', soundEnabled);
                }}
                data-testid="open-memory-match"
                className="group flex flex-col items-start gap-2.5 rounded-2xl border border-violet-400/35 bg-gradient-to-br from-[#171E46] to-[#101634] hover:border-violet-300 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-400/40 flex items-center justify-center">
                  <Grid2x2 className="w-5 h-5 text-violet-300" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-white">
                    Memory Match
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Flip colorful pairs across Easy, Medium, and Hard grids with hints, streaks, and timer bonuses.
                  </p>
                </div>
                <div className="mt-auto pt-1 flex items-center justify-between w-full text-xs">
                  <span className="text-violet-300 font-semibold group-hover:text-white transition-colors">
                    Play now →
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {stats.memoryWins} {stats.memoryWins === 1 ? 'win' : 'wins'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('quiz');
                  playGameSound('click', soundEnabled);
                }}
                data-testid="open-quiz-battle"
                className="group flex flex-col items-start gap-2.5 rounded-2xl border border-sky-400/35 bg-gradient-to-br from-[#112046] to-[#0E1632] hover:border-sky-300 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center">
                  <BrainCircuit className="w-5 h-5 text-sky-300" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-white">
                    AI Quiz Battle
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    60 curated questions across Science, Tech, AI/ML, General Knowledge & CS with explanations.
                  </p>
                </div>
                <div className="mt-auto pt-1 flex items-center justify-between w-full text-xs">
                  <span className="text-sky-300 font-semibold group-hover:text-white transition-colors">
                    Play now →
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {stats.quizRoundsCompleted} {stats.quizRoundsCompleted === 1 ? 'round' : 'rounds'}
                  </span>
                </div>
              </button>
            </div>

            {/* Footer info & local score reset */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-violet-400/15 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                Scores saved locally · Offline ready
              </span>

              {stats.totalGamesPlayed > 0 && (
                confirmReset ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setStats((prev) => resetGameArenaStats(prev));
                        setConfirmReset(false);
                      }}
                      className="text-rose-300 hover:text-rose-200 font-semibold underline"
                    >
                      Confirm reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {activeTab === 'memory' && (
          <MemoryMatchGame
            companionMode={companionMode}
            soundEnabled={soundEnabled}
            stats={stats}
            onReaction={handleReaction}
            onWin={handleMemoryWin}
            onBackToHub={() => setActiveTab('hub')}
            onSwitchToQuiz={() => setActiveTab('quiz')}
          />
        )}

        {activeTab === 'quiz' && (
          <AiQuizBattleGame
            companionMode={companionMode}
            soundEnabled={soundEnabled}
            stats={stats}
            onReaction={handleReaction}
            onComplete={handleQuizComplete}
            onBackToHub={() => setActiveTab('hub')}
            onSwitchToMemory={() => setActiveTab('memory')}
          />
        )}
      </div>
    </div>
  );
}
