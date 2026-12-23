import type { PersonalityMode } from '../types/robot';
import { fetchSpeechAudio } from './api';

export interface LipSyncFrame {
  level: number;
  roundness: number;
}

export interface SpeechCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onLipSync?: (frame: LipSyncFrame) => void;
  onAutoplayBlocked?: () => void;
  onError?: (message: string) => void;
}

export interface SpeakOptions {
  preferBrowserSynth?: boolean;
  personalityMode?: PersonalityMode;
  voiceRate?: number;
  suppressAutoplayError?: boolean;
}

type PendingPlayback =
  | {
      kind: 'gemini';
      audioBase64: string;
      mimeType: string;
      text: string;
      language?: string;
      callbacks: SpeechCallbacks;
      voiceRate: number;
      personalityMode: PersonalityMode;
      suppressAutoplayError: boolean;
    }
  | {
      kind: 'synth';
      text: string;
      language?: string;
      callbacks: SpeechCallbacks;
      voiceRate: number;
      personalityMode: PersonalityMode;
      suppressAutoplayError: boolean;
    };

// 1-sample silent PCM WAV used to unlock HTMLAudioElement inside a user gesture on iOS/Android
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function clampVoiceRate(rate?: number): number {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return 1;
  return Math.min(1.5, Math.max(0.7, rate));
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export class MaxSpeechPlayer {
  private audioCtx: AudioContext | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private rafId = 0;
  private synthStartTimer: number | null = null;
  private synthWatchdogTimer: number | null = null;
  private synthScheduleTimer: number | null = null;
  private freqData = new Uint8Array(64);
  private timeData = new Uint8Array(64);
  private muted = false;
  private speechGeneration = 0;
  private pendingPlayback: PendingPlayback | null = null;
  private synthFallbackActive = false;
  private audioElUnlocked = false;
  private synthUnlocked = false;
  private audioElPlaying = false;
  private hasUserGesture = false;
  private voicesListener: (() => void) | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      if (typeof Audio !== 'undefined') {
        const el = new Audio();
        el.preload = 'auto';
        el.volume = 1;
        el.muted = false;
        el.setAttribute('playsinline', 'true');
        el.setAttribute('webkit-playsinline', 'true');
        this.audioEl = el;
      }

      if ('speechSynthesis' in window) {
        const refreshVoices = () => {
          try {
            const list = window.speechSynthesis.getVoices?.() || [];
            if (list.length > 0) {
              this.cachedVoices = list;
            }
          } catch {
            // ignore getVoices errors
          }
        };
        refreshVoices();
        this.voicesListener = refreshVoices;
        if (typeof window.speechSynthesis.addEventListener === 'function') {
          window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
        }
      }
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stop();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioCtx();
    }
    return this.audioCtx;
  }

  /**
   * Synchronously primes Web Audio, HTMLAudioElement, and SpeechSynthesis inside a user gesture
   * so asynchronous Gemini replies can play audibly on iOS Safari and Android Chrome.
   */
  public unlockAudio() {
    this.hasUserGesture = true;
    try {
      const ctx = this.ensureAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // ignore resume errors
        });
      }
    } catch {
      // ignore AudioContext init errors
    }

    if (this.audioEl && !this.audioElUnlocked && !this.audioElPlaying) {
      try {
        const el = this.audioEl;
        el.muted = true;
        el.src = SILENT_WAV_DATA_URI;
        const p = el.play();
        if (p && typeof p.then === 'function') {
          void p
            .then(() => {
              this.audioElUnlocked = true;
              if (!this.audioElPlaying && el.src === SILENT_WAV_DATA_URI) {
                el.pause();
                el.currentTime = 0;
                el.muted = false;
              }
            })
            .catch(() => {
              if (!this.audioElPlaying) {
                el.muted = false;
              }
            });
        } else {
          this.audioElUnlocked = true;
          el.muted = false;
        }
      } catch {
        if (this.audioEl && !this.audioElPlaying) {
          this.audioEl.muted = false;
        }
      }
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const synth = window.speechSynthesis;
        if (synth.paused) {
          synth.resume();
        }
        // Prime iOS/mobile WebKit SpeechSynthesis synchronously inside user gesture once per session
        if (!this.synthUnlocked && typeof SpeechSynthesisUtterance !== 'undefined' && !synth.speaking && !synth.pending) {
          this.synthUnlocked = true;
          const primer = new SpeechSynthesisUtterance('');
          primer.volume = 0;
          synth.speak(primer);
        }
        // Pre-warm voices list inside gesture
        const list = synth.getVoices?.() || [];
        if (list.length > 0) {
          this.cachedVoices = list;
        }
      } catch {
        // ignore speechSynthesis unlock errors
      }
    }
  }

  public async unlockAndPlayPending(): Promise<boolean> {
    this.unlockAudio();

    try {
      const ctx = this.ensureAudioContext();
      if (ctx && ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      // continue even if AudioContext cannot resume
    }

    const pending = this.pendingPlayback;
    if (!pending || this.muted) {
      return false;
    }

    this.pendingPlayback = null;
    const myGen = ++this.speechGeneration;

    if (pending.kind === 'gemini') {
      await this.playGeminiAudio(
        pending.audioBase64,
        pending.mimeType,
        pending.text,
        pending.language,
        pending.callbacks,
        myGen,
        pending.voiceRate,
        pending.personalityMode,
        false,
      );
      return true;
    }

    const started = this.speakWithBrowserSynthesis(
      pending.text,
      pending.language,
      pending.callbacks,
      myGen,
      pending.voiceRate,
      pending.personalityMode,
      false,
    );
    if (!started) {
      const msg =
        'Voice output is unavailable on this browser because both Gemini TTS and SpeechSynthesis failed.';
      pending.callbacks.onError?.(msg);
      pending.callbacks.onEnd?.();
    }
    return true;
  }

  private clearSynthTimers() {
    if (this.synthStartTimer !== null) {
      window.clearTimeout(this.synthStartTimer);
      this.synthStartTimer = null;
    }
    if (this.synthWatchdogTimer !== null) {
      window.clearInterval(this.synthWatchdogTimer);
      this.synthWatchdogTimer = null;
    }
    if (this.synthScheduleTimer !== null) {
      window.clearTimeout(this.synthScheduleTimer);
      this.synthScheduleTimer = null;
    }
  }

  private releaseObjectUrl() {
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  public stop() {
    this.speechGeneration++;
    cancelAnimationFrame(this.rafId);
    this.clearSynthTimers();

    if (this.audioEl) {
      try {
        this.audioEl.onplaying = null;
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
        if (!this.audioEl.paused) {
          this.audioEl.pause();
        }
        this.audioEl.currentTime = 0;
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {
        // ignore audio element reset errors
      }
    }
    this.audioElPlaying = false;
    this.releaseObjectUrl();

    if (this.currentSource) {
      try {
        this.currentSource.onended = null;
        this.currentSource.stop();
        this.currentSource.disconnect();
      } catch {
        // ignore if already stopped
      }
      this.currentSource = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // ignore
      }
      this.analyser = null;
    }

    if (this.currentUtterance) {
      this.currentUtterance.onstart = null;
      this.currentUtterance.onend = null;
      this.currentUtterance.onerror = null;
      this.currentUtterance.onboundary = null;
      this.currentUtterance = null;
    }

    if (this.synthFallbackActive && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors
      }
      this.synthFallbackActive = false;
    }

    this.pendingPlayback = null;
  }

  public dispose() {
    this.stop();
    if (
      this.voicesListener &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.speechSynthesis.removeEventListener === 'function'
    ) {
      window.speechSynthesis.removeEventListener('voiceschanged', this.voicesListener);
      this.voicesListener = null;
    }
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {
          // ignore close errors during teardown
        });
      }
    }
    this.audioEl = null;
  }

  public async speak(
    text: string,
    language: string | undefined,
    callbacks: SpeechCallbacks,
    options?: SpeakOptions,
  ) {
    this.stop();
    const myGen = this.speechGeneration;
    const voiceRate = clampVoiceRate(options?.voiceRate);
    const personalityMode = options?.personalityMode || 'friendly';
    const suppressAutoplayError = Boolean(options?.suppressAutoplayError);

    if (this.muted || !text.trim()) {
      callbacks.onEnd?.();
      return;
    }

    if (options?.preferBrowserSynth) {
      const playedLocal = this.speakWithBrowserSynthesis(
        text,
        language,
        callbacks,
        myGen,
        voiceRate,
        personalityMode,
        suppressAutoplayError,
      );
      if (!playedLocal) {
        if (!suppressAutoplayError) {
          callbacks.onError?.('Browser voice synthesis is unavailable on this device.');
        }
        callbacks.onEnd?.();
      }
      return;
    }

    try {
      const { audioBase64, mimeType } = await fetchSpeechAudio(text, language, personalityMode);
      if (myGen !== this.speechGeneration || this.muted) return;

      await this.playGeminiAudio(
        audioBase64,
        mimeType,
        text,
        language,
        callbacks,
        myGen,
        voiceRate,
        personalityMode,
        suppressAutoplayError,
      );
    } catch (err) {
      if (myGen !== this.speechGeneration) return;
      const playedFallback = this.speakWithBrowserSynthesis(
        text,
        language,
        callbacks,
        myGen,
        voiceRate,
        personalityMode,
        suppressAutoplayError,
      );
      if (!playedFallback) {
        const baseErr =
          err instanceof Error ? err.message : 'Gemini voice service is unavailable.';
        callbacks.onError?.(
          `Voice playback failed: ${baseErr} Browser SpeechSynthesis is also unavailable.`,
        );
        callbacks.onEnd?.();
      }
    }
  }

  private async playGeminiAudio(
    audioBase64: string,
    mimeType: string,
    text: string,
    language: string | undefined,
    callbacks: SpeechCallbacks,
    myGen: number,
    voiceRate: number,
    personalityMode: PersonalityMode,
    suppressAutoplayError: boolean,
  ) {
    const bytes = base64ToUint8Array(audioBase64);

    // Optional decode for accurate waveform/amplitude lip-sync while HTMLAudioElement handles reliable mobile output
    let decodedBuffer: AudioBuffer | null = null;
    try {
      const ctx = this.ensureAudioContext();
      if (ctx) {
        decodedBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
      }
    } catch {
      decodedBuffer = null;
    }
    if (myGen !== this.speechGeneration || this.muted) return;

    // Primary playback path: properly initialized HTMLAudioElement (immune to AudioContext silent-switch quirks on mobile)
    if (this.audioEl) {
      const el = this.audioEl;
      this.releaseObjectUrl();
      const blob = new Blob([bytes.buffer.slice(0)], { type: mimeType || 'audio/wav' });
      const objectUrl = URL.createObjectURL(blob);
      this.activeObjectUrl = objectUrl;

      let finished = false;
      let started = false;

      const cleanupEl = () => {
        cancelAnimationFrame(this.rafId);
        el.onplaying = null;
        el.onended = null;
        el.onerror = null;
        this.audioElPlaying = false;
        this.releaseObjectUrl();
      };

      const finishEl = () => {
        if (finished) return;
        finished = true;
        cleanupEl();
        callbacks.onLipSync?.({ level: 0, roundness: 0.5 });
        callbacks.onEnd?.();
      };

      const sampleBufferLipSync = (now: number) => {
        if (finished || myGen !== this.speechGeneration || el.paused || el.ended) return;

        let level = 0;
        let roundness = 0.5;

        if (decodedBuffer) {
          const channel = decodedBuffer.getChannelData(0);
          const center = Math.floor(el.currentTime * decodedBuffer.sampleRate);
          const windowSize = 512;
          const start = Math.max(0, center - windowSize / 2);
          const end = Math.min(channel.length, start + windowSize);
          let sumSq = 0;
          let zeroCrossings = 0;
          let prev = 0;

          for (let i = start; i < end; i++) {
            const s = channel[i];
            sumSq += s * s;
            if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) {
              zeroCrossings++;
            }
            prev = s;
          }

          const count = Math.max(1, end - start);
          const rms = Math.sqrt(sumSq / count);
          level = Math.min(1, Math.max(0, (rms - 0.01) * 4.8));
          const zcr = zeroCrossings / count;
          roundness = Math.min(1, Math.max(0.18, 0.85 - zcr * 2.2));
        } else {
          level = 0.35 + Math.abs(Math.sin(now * 0.018)) * 0.45;
          roundness = 0.42 + Math.sin(now * 0.01) * 0.22;
        }

        callbacks.onLipSync?.({ level, roundness });
        this.rafId = requestAnimationFrame(sampleBufferLipSync);
      };

      el.onplaying = () => {
        if (finished || myGen !== this.speechGeneration) return;
        started = true;
        this.audioElUnlocked = true;
        this.audioElPlaying = true;
        callbacks.onStart?.();
        this.rafId = requestAnimationFrame(sampleBufferLipSync);
      };

      el.onended = () => {
        finishEl();
      };

      el.onerror = () => {
        if (finished || myGen !== this.speechGeneration) return;
        finished = true;
        cleanupEl();
        callbacks.onLipSync?.({ level: 0, roundness: 0.5 });

        const playedFallback = this.speakWithBrowserSynthesis(
          text,
          language,
          callbacks,
          myGen,
          voiceRate,
          personalityMode,
          suppressAutoplayError,
        );
        if (!playedFallback) {
          callbacks.onError?.(
            'Unable to decode Gemini voice audio and browser speech synthesis is unavailable.',
          );
          callbacks.onEnd?.();
        }
      };

      try {
        this.audioElPlaying = true;
        el.muted = false;
        el.volume = 1;
        el.playbackRate = clampVoiceRate(voiceRate);
        el.src = objectUrl;
        await el.play();
        if (!started && myGen === this.speechGeneration && !finished) {
          started = true;
          this.audioElUnlocked = true;
          this.audioElPlaying = true;
          callbacks.onStart?.();
          this.rafId = requestAnimationFrame(sampleBufferLipSync);
        }
        return;
      } catch (playErr) {
        if (myGen !== this.speechGeneration) {
          cleanupEl();
          return;
        }
        cleanupEl();
        const isNotAllowed =
          (playErr instanceof DOMException && playErr.name === 'NotAllowedError') ||
          /notallowed|user gesture|autoplay|interact/i.test(
            playErr instanceof Error ? playErr.message : '',
          );

        if (isNotAllowed) {
          this.pendingPlayback = {
            kind: 'gemini',
            audioBase64,
            mimeType,
            text,
            language,
            callbacks,
            voiceRate,
            personalityMode,
            suppressAutoplayError,
          };
          callbacks.onAutoplayBlocked?.();
          callbacks.onEnd?.();
          return;
        }

        // Try Web Audio buffer playback if HTMLAudioElement rejected for non-autoplay reason
        if (decodedBuffer && this.audioCtx && this.audioCtx.state === 'running') {
          this.playDecodedBuffer(decodedBuffer, callbacks, voiceRate);
          return;
        }

        const playedFallback = this.speakWithBrowserSynthesis(
          text,
          language,
          callbacks,
          myGen,
          voiceRate,
          personalityMode,
          suppressAutoplayError,
        );
        if (!playedFallback) {
          const msg =
            playErr instanceof Error ? playErr.message : 'Unable to play voice audio.';
          callbacks.onError?.(`Voice playback failed: ${msg}`);
          callbacks.onEnd?.();
        }
        return;
      }
    }

    // Fallback when HTMLAudioElement is unavailable
    if (decodedBuffer) {
      const ctx = this.ensureAudioContext();
      if (ctx) {
        if (ctx.state === 'suspended') {
          try {
            await ctx.resume();
          } catch {
            // blocked without user gesture
          }
        }
        if (ctx.state === 'suspended') {
          this.pendingPlayback = {
            kind: 'gemini',
            audioBase64,
            mimeType,
            text,
            language,
            callbacks,
            voiceRate,
            personalityMode,
            suppressAutoplayError,
          };
          callbacks.onAutoplayBlocked?.();
          callbacks.onEnd?.();
          return;
        }
        this.playDecodedBuffer(decodedBuffer, callbacks, voiceRate);
        return;
      }
    }

    const playedFallback = this.speakWithBrowserSynthesis(
      text,
      language,
      callbacks,
      myGen,
      voiceRate,
      personalityMode,
      suppressAutoplayError,
    );
    if (!playedFallback) {
      callbacks.onError?.('No audio playback engine is available in this browser.');
      callbacks.onEnd?.();
    }
  }

  private playDecodedBuffer(
    audioBuffer: AudioBuffer,
    callbacks: SpeechCallbacks,
    voiceRate = 1,
  ) {
    const ctx = this.ensureAudioContext();
    if (!ctx) {
      callbacks.onEnd?.();
      return;
    }
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = clampVoiceRate(voiceRate);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.55;

    source.connect(analyser);
    analyser.connect(ctx.destination);

    this.currentSource = source;
    this.analyser = analyser;
    this.freqData = new Uint8Array(analyser.frequencyBinCount);
    this.timeData = new Uint8Array(analyser.frequencyBinCount);

    callbacks.onStart?.();

    const sampleLipSync = () => {
      if (!this.analyser || this.currentSource !== source) return;
      this.analyser.getByteTimeDomainData(this.timeData);
      this.analyser.getByteFrequencyData(this.freqData);

      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const norm = (this.timeData[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / this.timeData.length);
      const level = Math.min(1, Math.max(0, (rms - 0.015) * 4.4));

      let lowBand = 0;
      let midBand = 0;
      const split = Math.min(12, this.freqData.length);
      for (let i = 1; i < split; i++) {
        if (i < 5) lowBand += this.freqData[i];
        else midBand += this.freqData[i];
      }
      const roundness =
        lowBand + midBand > 10
          ? Math.min(1, Math.max(0.15, lowBand / (lowBand + midBand * 0.85)))
          : 0.5;

      callbacks.onLipSync?.({ level, roundness });
      this.rafId = requestAnimationFrame(sampleLipSync);
    };

    this.rafId = requestAnimationFrame(sampleLipSync);

    source.onended = () => {
      if (this.currentSource === source) {
        cancelAnimationFrame(this.rafId);
        this.currentSource = null;
        this.analyser = null;
        callbacks.onLipSync?.({ level: 0, roundness: 0.5 });
        callbacks.onEnd?.();
      }
    };

    source.start(0);
  }

  private selectBrowserVoice(
    voices: SpeechSynthesisVoice[],
    targetLang: string,
  ): SpeechSynthesisVoice | null {
    if (!voices.length) return null;
    const normalizedTarget = targetLang.toLowerCase();
    const prefix = normalizedTarget.split('-')[0];

    const exact = voices.find((v) => v.lang.toLowerCase() === normalizedTarget);
    if (exact) return exact;

    if (prefix === 'ta') {
      const anyTamil = voices.find((v) => v.lang.toLowerCase().startsWith('ta'));
      if (anyTamil) return anyTamil;
      return null;
    }

    if (prefix === 'en') {
      const enIn = voices.find((v) => v.lang.toLowerCase() === 'en-in');
      const enUs = voices.find((v) => v.lang.toLowerCase() === 'en-us');
      if (normalizedTarget === 'en-in' && enIn) return enIn;
      if (normalizedTarget === 'en-us' && enUs) return enUs;
      if (enIn) return enIn;
      if (enUs) return enUs;
    }

    return voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ?? null;
  }

  private speakWithBrowserSynthesis(
    text: string,
    language: string | undefined,
    callbacks: SpeechCallbacks,
    myGen: number,
    voiceRate = 1,
    personalityMode: PersonalityMode = 'friendly',
    suppressAutoplayError = false,
  ): boolean {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return false;
    }

    const synth = window.speechSynthesis;

    try {
      const wasActive = Boolean(synth.speaking || synth.pending);
      if (wasActive) {
        synth.cancel();
      }
      if (synth.paused) {
        synth.resume();
      }

      const hasTamilChars = /[\u0B80-\u0BFF]/.test(text);
      const targetLang =
        language === 'tamil' || hasTamilChars
          ? 'ta-IN'
          : language === 'tanglish'
            ? 'en-IN'
            : 'en-US';

      const freshVoices =
        typeof synth.getVoices === 'function' ? synth.getVoices() || [] : [];
      if (freshVoices.length > 0) {
        this.cachedVoices = freshVoices;
      }
      const voices = this.cachedVoices;

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = targetLang;
      utterance.volume = 1;

      const matchedVoice = this.selectBrowserVoice(voices, targetLang);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      } else if (targetLang === 'ta-IN') {
        // Fallback voice hint if device lacks a dedicated Tamil voice while keeping ta-IN lang
        const indianVoice = this.selectBrowserVoice(voices, 'en-IN');
        if (indianVoice && !hasTamilChars) {
          utterance.lang = 'en-IN';
          utterance.voice = indianVoice;
        }
      }

      const personalityRateBias =
        personalityMode === 'teacher'
          ? 0.96
          : personalityMode === 'funny'
            ? 1.06
            : personalityMode === 'professional'
              ? 0.99
              : 1.02;
      const personalityPitch =
        personalityMode === 'funny'
          ? 1.18
          : personalityMode === 'professional'
            ? 1.0
            : personalityMode === 'teacher'
              ? 1.08
              : 1.12;

      utterance.rate = Math.min(2, Math.max(0.5, voiceRate * personalityRateBias));
      utterance.pitch = personalityPitch;

      let active = true;
      let started = false;
      let finished = false;
      let pulse = 0;
      let retriedDefaultLang = false;

      this.currentUtterance = utterance;
      this.synthFallbackActive = true;

      const finish = (outcome: 'done' | 'autoplay-blocked' | 'error', errorMessage?: string) => {
        if (finished) return;
        finished = true;
        active = false;
        this.synthFallbackActive = false;
        this.clearSynthTimers();
        cancelAnimationFrame(this.rafId);

        if (this.currentUtterance === utterance) {
          utterance.onstart = null;
          utterance.onend = null;
          utterance.onerror = null;
          utterance.onboundary = null;
          this.currentUtterance = null;
        }

        callbacks.onLipSync?.({ level: 0, roundness: 0.5 });

        if (outcome === 'autoplay-blocked') {
          this.pendingPlayback = {
            kind: 'synth',
            text,
            language,
            callbacks,
            voiceRate,
            personalityMode,
            suppressAutoplayError,
          };
          callbacks.onAutoplayBlocked?.();
        } else if (outcome === 'error' && errorMessage && !suppressAutoplayError) {
          callbacks.onError?.(errorMessage);
        }

        callbacks.onEnd?.();
      };

      const animateSynth = (now: number) => {
        if (!active || finished || myGen !== this.speechGeneration) return;
        const base = 0.28 + Math.abs(Math.sin(now * 0.016)) * 0.44;
        pulse = Math.max(0, pulse - 0.06);
        callbacks.onLipSync?.({
          level: Math.min(1, base + pulse * 0.35),
          roundness: 0.4 + Math.sin(now * 0.008) * 0.25,
        });
        this.rafId = requestAnimationFrame(animateSynth);
      };

      const markStarted = () => {
        if (myGen !== this.speechGeneration || finished || started) return;
        started = true;
        if (this.synthStartTimer !== null) {
          window.clearTimeout(this.synthStartTimer);
          this.synthStartTimer = null;
        }
        callbacks.onStart?.();
        this.rafId = requestAnimationFrame(animateSynth);
      };

      utterance.onstart = () => {
        markStarted();
      };

      utterance.onboundary = () => {
        if (!started) {
          markStarted();
        }
        pulse = 0.65;
      };

      utterance.onend = () => {
        finish('done');
      };

      utterance.onerror = (ev) => {
        if (finished || myGen !== this.speechGeneration) return;
        const errCode = (ev as SpeechSynthesisErrorEvent | undefined)?.error || 'unknown';

        if (errCode === 'canceled' || errCode === 'interrupted') {
          finish('done');
          return;
        }

        if (errCode === 'not-allowed') {
          finish('autoplay-blocked');
          return;
        }

        // If a language-specific voice is unavailable for non-Tamil text, retry once with default voice
        if (
          !retriedDefaultLang &&
          !hasTamilChars &&
          (errCode === 'language-unavailable' || errCode === 'voice-unavailable')
        ) {
          retriedDefaultLang = true;
          const fallbackVoice =
            this.selectBrowserVoice(this.cachedVoices, 'en-IN') ||
            this.selectBrowserVoice(this.cachedVoices, 'en-US') ||
            this.cachedVoices[0] ||
            null;
          utterance.lang = fallbackVoice?.lang || 'en-US';
          utterance.voice = fallbackVoice;
          try {
            synth.speak(utterance);
            return;
          } catch {
            // proceed to error handling below
          }
        }

        if (hasTamilChars && (errCode === 'language-unavailable' || errCode === 'voice-unavailable')) {
          finish(
            'error',
            'Tamil voice output is unavailable because Gemini TTS quota is reached and no Tamil (ta-IN) browser voice is installed.',
          );
          return;
        }

        finish(
          'error',
          `Voice output failed (${errCode}). Check device volume or browser speech settings.`,
        );
      };

      const dispatchSpeak = () => {
        if (finished || myGen !== this.speechGeneration) return;
        synth.speak(utterance);

        // Watchdog: keep Chrome from pausing long utterances & guarantee mouth animation stops when speech finishes
        this.synthWatchdogTimer = window.setInterval(() => {
          if (finished || myGen !== this.speechGeneration) {
            this.clearSynthTimers();
            return;
          }
          if (synth.paused) {
            try {
              synth.resume();
            } catch {
              // ignore resume error
            }
          }
          if (!started && synth.speaking) {
            markStarted();
          } else if (started && !synth.speaking && !synth.pending) {
            finish('done');
          }
        }, 250);

        this.synthStartTimer = window.setTimeout(() => {
          if (!finished && !started && myGen === this.speechGeneration) {
            if (synth.speaking || synth.pending) {
              markStarted();
              return;
            }
            if (!this.hasUserGesture && suppressAutoplayError) {
              finish('autoplay-blocked');
            } else {
              finish(
                'error',
                'Voice playback could not start. Tap "Replay" or check your browser audio & TTS voice settings.',
              );
            }
          }
        }, 1800);
      };

      if (wasActive) {
        // Brief yield after cancel() prevents Chromium from dropping the new utterance
        this.synthScheduleTimer = window.setTimeout(dispatchSpeak, 25);
      } else {
        // Synchronous speak preserves mobile Safari/Chrome user-gesture activation
        dispatchSpeak();
      }

      return true;
    } catch {
      return false;
    }
  }
}
