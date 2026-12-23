/**
 * Lightweight synthesized Web Audio API sound effects for MAX Game Arena.
 * Zero external asset requests; fails silently if audio is blocked or disabled.
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  frequency: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delaySec = 0,
  endFrequency?: number,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const startTime = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, startTime);
    if (endFrequency !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFrequency), startTime + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  } catch {
    // Ignore audio errors on restricted environments
  }
}

export function playGameSound(
  effect: 'click' | 'flip' | 'match' | 'mismatch' | 'hint' | 'correct' | 'wrong' | 'victory',
  enabled: boolean,
): void {
  if (!enabled) return;

  switch (effect) {
    case 'click':
      playTone(520, 0.06, 'triangle', 0.05, 0, 620);
      break;
    case 'flip':
      playTone(340, 0.08, 'sine', 0.055, 0, 560);
      break;
    case 'match':
      playTone(523.25, 0.14, 'triangle', 0.08, 0);
      playTone(659.25, 0.16, 'triangle', 0.08, 0.08);
      playTone(783.99, 0.22, 'triangle', 0.085, 0.16);
      break;
    case 'mismatch':
      playTone(290, 0.12, 'sawtooth', 0.04, 0, 220);
      playTone(220, 0.16, 'sawtooth', 0.035, 0.1, 180);
      break;
    case 'hint':
      playTone(660, 0.12, 'sine', 0.06, 0);
      playTone(880, 0.18, 'sine', 0.055, 0.09);
      break;
    case 'correct':
      playTone(587.33, 0.13, 'triangle', 0.08, 0);
      playTone(880, 0.22, 'triangle', 0.085, 0.09);
      break;
    case 'wrong':
      playTone(260, 0.14, 'triangle', 0.06, 0, 200);
      playTone(196, 0.22, 'triangle', 0.055, 0.11, 160);
      break;
    case 'victory':
      playTone(523.25, 0.16, 'triangle', 0.085, 0);
      playTone(659.25, 0.16, 'triangle', 0.085, 0.11);
      playTone(783.99, 0.18, 'triangle', 0.085, 0.22);
      playTone(1046.5, 0.36, 'triangle', 0.1, 0.34);
      break;
  }
}
