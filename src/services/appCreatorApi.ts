import type { AppCreatorApiResponse, GeneratedAppFiles } from '../types/appCreator';
import { ApiError } from './api';

const APP_CREATOR_TIMEOUT_MS = 45_000;

async function postAppCreatorJson(
  url: string,
  payload: Record<string, unknown>,
): Promise<AppCreatorApiResponse> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), APP_CREATOR_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const raw = await res.text();
    let data: Record<string, unknown> = {};
    if (raw) {
      try {
        data = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        data = {};
      }
    }

    if (!res.ok) {
      const message =
        typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : `Request failed (HTTP ${res.status}).`;
      const code = typeof data.code === 'string' ? data.code : undefined;
      const retryAfterSeconds =
        typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined;
      throw new ApiError(message, res.status, code, retryAfterSeconds);
    }

    const files = data.files as GeneratedAppFiles | undefined;
    if (!files || typeof files.html !== 'string' || typeof files.css !== 'string' || typeof files.js !== 'string') {
      throw new ApiError(
        'Server returned incomplete application files. Please try again.',
        502,
        'INVALID_GENERATED_CODE',
      );
    }

    return data as unknown as AppCreatorApiResponse;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'App generation timed out before Gemini finished. Please try a simpler prompt or retry.',
        504,
        'TIMEOUT',
      );
    }
    throw new ApiError(
      err instanceof Error ? err.message : 'Network error reaching MAX backend.',
      0,
      'NETWORK_ERROR',
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function generateAppWithGemini(
  prompt: string,
  options?: { forceRetry?: boolean },
): Promise<AppCreatorApiResponse> {
  return postAppCreatorJson('/api/app-creator/generate', {
    prompt,
    forceRetry: Boolean(options?.forceRetry),
  });
}

export function editAppWithGemini(
  instruction: string,
  currentApp: { name: string; description?: string; files: GeneratedAppFiles },
  options?: { forceRetry?: boolean },
): Promise<AppCreatorApiResponse> {
  return postAppCreatorJson('/api/app-creator/edit', {
    instruction,
    currentApp,
    forceRetry: Boolean(options?.forceRetry),
  });
}

export async function sendCustomChatbotMessage(payload: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  bot: {
    name: string;
    purpose: string;
    personality: string;
    language: string;
    systemInstruction: string;
  };
  forceRetry?: boolean;
}): Promise<{ reply: string; model: string }> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch('/api/app-creator/chatbot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await res.text();
    let data: Record<string, unknown> = {};
    if (raw) {
      try {
        data = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        data = {};
      }
    }
    if (!res.ok) {
      const msg =
        typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : `Chatbot request failed (HTTP ${res.status}).`;
      throw new ApiError(
        msg,
        res.status,
        typeof data.code === 'string' ? data.code : undefined,
        typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined,
      );
    }
    const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
    if (!reply) {
      throw new ApiError('Gemini returned an empty reply.', 502, 'EMPTY_RESPONSE');
    }
    return {
      reply,
      model: typeof data.model === 'string' ? data.model : 'gemini',
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'Chatbot response timed out before Gemini replied. Please retry.',
        504,
        'TIMEOUT',
      );
    }
    throw new ApiError(
      err instanceof Error ? err.message : 'Network error reaching MAX backend.',
      0,
      'NETWORK_ERROR',
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}
