import { useMemo, useState, type CSSProperties } from 'react';
import {
  Cake,
  Check,
  Copy,
  PartyPopper,
  Pencil,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  buildBirthdayWish,
  type BirthdayEntry,
} from '../services/birthdaySurprise';

interface BirthdayCelebrationEffectsProps {
  open: boolean;
}

export interface BirthdayWishCardProps {
  open: boolean;
  birthday: BirthdayEntry | null;
  allTodaysBirthdays?: BirthdayEntry[];
  isSpeaking: boolean;
  needsAudioUnlock: boolean;
  onReplay: () => void;
  onSelectBirthday?: (entry: BirthdayEntry) => void;
  onEditBirthdays: () => void;
  onClose: () => void;
}

const CONFETTI_COLORS = [
  '#f472b6', // pink
  '#facc15', // gold
  '#38bdf8', // sky
  '#a78bfa', // violet
  '#34d399', // emerald
  '#fb7185', // rose
  '#fb923c', // orange
];

const BALLOON_PALETTES = [
  { fill: 'linear-gradient(145deg, #f472b6, #db2777)', glow: 'rgba(244,114,182,0.45)' },
  { fill: 'linear-gradient(145deg, #a78bfa, #7c3aed)', glow: 'rgba(167,139,250,0.45)' },
  { fill: 'linear-gradient(145deg, #38bdf8, #0284c7)', glow: 'rgba(56,189,248,0.45)' },
  { fill: 'linear-gradient(145deg, #facc15, #d97706)', glow: 'rgba(250,204,21,0.45)' },
  { fill: 'linear-gradient(145deg, #34d399, #059669)', glow: 'rgba(52,211,153,0.45)' },
  { fill: 'linear-gradient(145deg, #fb7185, #e11d48)', glow: 'rgba(251,113,133,0.45)' },
];

/**
 * Full-viewport non-blocking confetti & side-framed balloon celebration layer.
 * Uses pointer-events-none and positions balloons along the outer edges so
 * MAX AI's 3D robot face, eyes, and mouth remain completely unobstructed.
 */
export function BirthdayCelebrationEffects({ open }: BirthdayCelebrationEffectsProps) {
  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 42 }, (_, idx) => {
        const left = ((idx * 37) % 98) + 1;
        const sizeW = idx % 3 === 0 ? 10 : idx % 3 === 1 ? 8 : 6;
        const sizeH = idx % 4 === 0 ? 10 : idx % 2 === 0 ? 15 : 8;
        const isCircle = idx % 5 === 0;
        const duration = 3.8 + ((idx * 13) % 32) / 10;
        const delay = ((idx * 7) % 35) / 10;
        const drift = (idx % 2 === 0 ? 1 : -1) * (20 + ((idx * 11) % 52));
        const spin = (idx % 2 === 0 ? 1 : -1) * (540 + ((idx * 23) % 360));
        return {
          id: idx,
          style: {
            left: `${left}%`,
            width: `${sizeW}px`,
            height: `${isCircle ? sizeW : sizeH}px`,
            borderRadius: isCircle ? '9999px' : '3px',
            backgroundColor: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
            animationDuration: `${duration}s`,
            animationDelay: `-${delay}s`,
            '--bday-drift': `${drift}px`,
            '--bday-spin': `${spin}deg`,
          } as CSSProperties,
        };
      }),
    [],
  );

  // Keep balloons framing the outer left/right edges so they never cover MAX's face
  const balloons = useMemo(
    () =>
      Array.from({ length: 6 }, (_, idx) => {
        const leftPositions = [2, 10, 82, 90, 5, 86];
        const sizes = [42, 36, 40, 44, 32, 34];
        const durations = [9.5, 11.2, 10.4, 12.1, 13.0, 10.8];
        const delays = [0.2, 3.4, 6.2, 1.8, 4.9, 7.6];
        const palette = BALLOON_PALETTES[idx % BALLOON_PALETTES.length];
        return {
          id: idx,
          palette,
          size: sizes[idx],
          style: {
            left: `${leftPositions[idx]}%`,
            animationDuration: `${durations[idx]}s`,
            animationDelay: `-${delays[idx]}s`,
            '--bday-sway': `${idx % 2 === 0 ? 12 : -12}px`,
          } as CSSProperties,
        };
      }),
    [],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Subtle festive edge vignette while keeping MAX's 3D WebGL robot face completely clear */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 12% 20%, rgba(244,114,182,0.12), transparent 38%), radial-gradient(circle at 88% 22%, rgba(250,204,21,0.10), transparent 36%), radial-gradient(circle at 50% 94%, rgba(167,139,250,0.14), transparent 45%)',
        }}
      />

      {/* Falling colorful confetti */}
      {confettiPieces.map((piece) => (
        <span key={piece.id} className="bday-confetti-piece" style={piece.style} />
      ))}

      {/* Edge-framed floating colorful balloons */}
      {balloons.map((b) => (
        <div key={b.id} className="bday-balloon flex flex-col items-center" style={b.style}>
          <div
            style={{
              width: `${b.size}px`,
              height: `${Math.round(b.size * 1.18)}px`,
              borderRadius: '50% 50% 48% 48%',
              background: b.palette.fill,
              boxShadow: `0 10px 26px ${b.palette.glow}, inset -8px -10px 18px rgba(0,0,0,0.2), inset 6px 8px 14px rgba(255,255,255,0.4)`,
            }}
          />
          <div className="w-[2px] h-14 bg-gradient-to-b from-white/50 to-transparent" />
        </div>
      ))}
    </div>
  );
}

/**
 * Compact, scrollable Birthday Wish Card rendered in-flow below MAX's 3D robot
 * viewport on mobile, and inside the right-hand panel on desktop — guaranteeing
 * the entire 3D robot face, eyes, and mouth are always 100% visible.
 */
export function BirthdayWishCard({
  open,
  birthday,
  allTodaysBirthdays = [],
  isSpeaking,
  needsAudioUnlock,
  onReplay,
  onSelectBirthday,
  onEditBirthdays,
  onClose,
}: BirthdayWishCardProps) {
  const [copied, setCopied] = useState(false);

  if (!open || !birthday) return null;

  const wish = buildBirthdayWish(birthday.friendName);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(wish.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  return (
    <div
      role="region"
      aria-label={`Birthday Surprise Mode for ${birthday.friendName}`}
      className="bday-card-enter w-full h-full max-h-full flex flex-col overflow-hidden bg-gradient-to-br from-[#1B123A] via-[#15183C] to-[#0E1330]"
    >
      {/* Colorful celebratory top ribbon */}
      <div
        className="h-1.5 w-full shrink-0"
        style={{
          background:
            'linear-gradient(90deg, #f472b6, #facc15, #38bdf8, #a78bfa, #34d399, #f472b6)',
        }}
        aria-hidden="true"
      />

      <div className="flex flex-col flex-1 min-h-0 p-3 sm:p-4 lg:p-5 gap-2.5 sm:gap-3.5">
        {/* Header row (pinned) */}
        <div className="flex items-start justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-br from-pink-500 to-amber-400 flex items-center justify-center shadow-lg shadow-pink-500/30 shrink-0">
              <Cake className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-white" />
              <Sparkles
                className="bday-sparkle absolute -top-1.5 -right-1.5 w-3.5 h-3.5 sm:w-4 sm:h-4 text-yellow-300"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-pink-300">
                <PartyPopper className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300 shrink-0" />
                <span>Birthday Surprise Mode</span>
              </div>
              <h2 className="font-display text-base sm:text-lg lg:text-xl font-bold text-white leading-tight truncate">
                {wish.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
            aria-label="Close Birthday Surprise Mode"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Multiple birthdays today switcher (pinned) */}
        {allTodaysBirthdays.length > 1 && onSelectBirthday && (
          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {allTodaysBirthdays.map((entry) => {
              const active = entry.id === birthday.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSelectBirthday(entry)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors border ${
                    active
                      ? 'bg-pink-500/25 border-pink-400/60 text-pink-100'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {entry.friendName}
                </button>
              );
            })}
          </div>
        )}

        {/* Scrollable wish message area */}
        <div className="flex-1 min-h-0 overflow-y-auto chat-scroll rounded-2xl border border-pink-300/20 bg-[#0A0F24]/80 p-3 sm:p-4">
          <p className="text-[13px] sm:text-sm lg:text-[15px] leading-relaxed text-slate-100">
            {wish.text}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-pink-200/80">
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              <Volume2
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSpeaking ? 'text-emerald-300 animate-pulse' : 'text-pink-300'
                }`}
              />
              <span className="truncate">
                {isSpeaking
                  ? 'MAX is speaking this wish…'
                  : needsAudioUnlock
                    ? 'Tap Replay to hear MAX’s wish'
                    : 'Voice ready · Happy Birthday!'}
              </span>
            </span>
            <span className="text-amber-300 font-medium shrink-0">From MAX AI</span>
          </div>
        </div>

        {/* Autoplay-blocked friendly prompt (pinned) */}
        {needsAudioUnlock && (
          <button
            type="button"
            onClick={onReplay}
            className="w-full min-h-[36px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-xs font-semibold flex items-center justify-center gap-2 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <Volume2 className="w-4 h-4 text-amber-300" />
            <span>Tap to hear MAX&apos;s wish</span>
          </button>
        )}

        {/* Action buttons (always pinned and visible without scrolling) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onReplay}
            className="flex-1 min-w-0 min-h-[40px] px-3.5 rounded-xl bg-gradient-to-r from-pink-600 via-fuchsia-600 to-violet-600 hover:from-pink-500 hover:via-fuchsia-500 hover:to-violet-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-pink-600/25 flex items-center justify-center gap-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-300"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span className="truncate">Replay Wish</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[40px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-slate-100 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            title="Copy birthday wish"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-300" />
                <span className="text-emerald-200">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-violet-300" />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onEditBirthdays}
            className="min-h-[40px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-slate-100 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            title="Edit saved birthdays"
          >
            <Pencil className="w-4 h-4 text-pink-300" />
            <span className="hidden sm:inline">Edit</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Legacy combined overlay export kept for compatibility.
 */
export function BirthdaySurpriseOverlay(props: BirthdayWishCardProps) {
  if (!props.open || !props.birthday) return null;
  return (
    <>
      <BirthdayCelebrationEffects open={props.open} />
      <div className="fixed inset-x-0 bottom-0 z-40 lg:left-auto lg:top-[56px] lg:w-[430px] xl:w-[470px] border-t lg:border-t-0 lg:border-l border-pink-400/35 shadow-2xl">
        <BirthdayWishCard {...props} />
      </div>
    </>
  );
}
