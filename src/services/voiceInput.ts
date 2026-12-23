import type { LanguageMode } from '../types/robot';
import { isQuotaBlocked, transcribeAudio } from './api';

interface SpeechRecognitionResultEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [subIndex: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export interface VoiceInputCallbacks {
  onInterim?: (text: string) => void;
  onFinal: (text: string) => void;
  onStatusChange?: (status: 'listening' | 'transcribing' | 'idle') => void;
  onError: (message: string) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function resolveSpeechRecognitionLang(languageMode: LanguageMode): string {
  if (languageMode === 'tamil') return 'ta-IN';
  if (languageMode === 'english') return 'en-US';
  if (languageMode === 'tanglish') return 'en-IN';
  // Automatic mode: respect Tamil browser locale if set, otherwise en-IN (supports English & Tanglish)
  const navLang = typeof navigator !== 'undefined' ? navigator.language || '' : '';
  return navLang.toLowerCase().startsWith('ta') ? 'ta-IN' : 'en-IN';
}

function canUseMediaRecorder(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

export class MaxVoiceInput {
  private recognition: SpeechRecognitionLike | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private mediaStream: MediaStream | null = null;
  private recordedChunks: Blob[] = [];
  private active = false;
  private mode: 'speech-api' | 'recorder' | null = null;

  public isActive(): boolean {
    return this.active;
  }

  public async start(languageMode: LanguageMode, callbacks: VoiceInputCallbacks) {
    if (this.active) {
      this.stop();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    // Use browser's built-in Web Speech API first whenever supported
    if (SpeechRec) {
      this.startSpeechRecognition(SpeechRec, languageMode, callbacks);
      return;
    }

    // Graceful fallback when Web Speech API is unavailable
    if (canUseMediaRecorder()) {
      await this.startMediaRecorder(languageMode, callbacks);
      return;
    }

    callbacks.onError(
      'Voice input is not supported in this browser. You can type your message to MAX below.',
    );
  }

  private startSpeechRecognition(
    SpeechRec: SpeechRecognitionCtor,
    languageMode: LanguageMode,
    callbacks: VoiceInputCallbacks,
  ) {
    try {
      const rec = new SpeechRec();
      rec.lang = resolveSpeechRecognitionLang(languageMode);
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      let latestFinal = '';
      let latestInterim = '';
      let handledError = false;

      this.recognition = rec;
      this.mode = 'speech-api';
      this.active = true;
      callbacks.onStatusChange?.('listening');

      rec.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const txt = res[0]?.transcript || '';
          if (res.isFinal) {
            finalText += `${txt} `;
          } else {
            interim += txt;
          }
        }
        latestFinal = finalText.trim();
        latestInterim = interim.trim();
        const combined = `${latestFinal} ${latestInterim}`.trim();
        if (combined) {
          callbacks.onInterim?.(combined);
        }
      };

      rec.onerror = (ev) => {
        handledError = true;
        this.cleanup();
        callbacks.onStatusChange?.('idle');

        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          callbacks.onError('Microphone permission was denied. Please allow mic access or type your message.');
          return;
        }
        if (ev.error === 'no-speech') {
          callbacks.onError("I didn't hear anything. Please tap the mic and speak clearly.");
          return;
        }
        if (ev.error === 'audio-capture') {
          callbacks.onError('No microphone was found. Please check your device or type your message.');
          return;
        }
        if (
          (ev.error === 'network' || ev.error === 'language-not-supported') &&
          canUseMediaRecorder()
        ) {
          // Graceful fallback to audio recording if browser speech service fails
          void this.startMediaRecorder(languageMode, callbacks);
          return;
        }
        if (ev.error !== 'aborted') {
          callbacks.onError(`Voice recognition unavailable (${ev.error}). Please type your message.`);
        }
      };

      rec.onend = () => {
        const result = `${latestFinal} ${latestInterim}`.trim();
        this.cleanup();
        callbacks.onStatusChange?.('idle');
        if (!handledError && result) {
          callbacks.onFinal(result);
        }
      };

      rec.start();
    } catch {
      this.cleanup();
      callbacks.onStatusChange?.('idle');
      if (canUseMediaRecorder()) {
        void this.startMediaRecorder(languageMode, callbacks);
      } else {
        callbacks.onError('Could not start browser voice recognition. Please type your message.');
      }
    }
  }

  private async startMediaRecorder(
    languageMode: LanguageMode,
    callbacks: VoiceInputCallbacks,
  ) {
    const blocked = isQuotaBlocked('transcribe');
    if (blocked) {
      callbacks.onStatusChange?.('idle');
      callbacks.onError(
        `${blocked.message} (Or use a browser with Web Speech recognition, or type your message below.)`,
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      this.mediaStream = stream;
      this.mediaRecorder = recorder;
      this.recordedChunks = [];
      this.mode = 'recorder';
      this.active = true;
      callbacks.onStatusChange?.('listening');

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = [...this.recordedChunks];
        const recMime = recorder.mimeType || 'audio/webm';
        this.cleanup();

        if (chunks.length === 0) {
          callbacks.onStatusChange?.('idle');
          return;
        }

        try {
          callbacks.onStatusChange?.('transcribing');
          const blob = new Blob(chunks, { type: recMime });
          if (blob.size < 400) {
            callbacks.onStatusChange?.('idle');
            return;
          }
          const base64 = await blobToBase64(blob);
          const cleanMime = recMime.split(';')[0] || 'audio/webm';
          const text = await transcribeAudio(base64, cleanMime, languageMode);
          callbacks.onStatusChange?.('idle');
          if (text.trim()) {
            callbacks.onFinal(text.trim());
          } else {
            callbacks.onError("Didn't catch any speech. Please try speaking again.");
          }
        } catch (err) {
          callbacks.onStatusChange?.('idle');
          const msg = err instanceof Error ? err.message : 'Voice transcription failed. Please type your message.';
          callbacks.onError(msg);
        }
      };

      recorder.start();
    } catch {
      this.cleanup();
      callbacks.onStatusChange?.('idle');
      callbacks.onError(
        'Microphone access was denied or unavailable. You can type your message to MAX.',
      );
    }
  }

  public stop() {
    if (!this.active) return;
    if (this.mode === 'speech-api' && this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        this.cleanup();
      }
      return;
    }
    if (this.mode === 'recorder' && this.mediaRecorder) {
      try {
        if (this.mediaRecorder.state !== 'inactive') {
          this.mediaRecorder.stop();
        }
      } catch {
        this.cleanup();
      }
    }
  }

  public cancel() {
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.onstop = null;
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.cleanup();
  }

  private cleanup() {
    this.active = false;
    this.mode = null;
    this.recognition = null;
    this.mediaRecorder = null;
    this.recordedChunks = [];
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
  }
}
