import type {
  AgentExecutionResult,
  AgentId,
  BrainUiStatus,
  ChatApiResponse,
  ChatMessage,
  ChatSource,
  CrossReviewNote,
  DualBrainStatus,
  ImageAttachment,
  LanguageMode,
  LearningPromptContext,
  MemoryPromptContext,
  PersonalityMode,
  ProactiveInitiatePayload,
  ProactiveInitiateResponse,
  ProactivePushCapabilities,
  QualityCheckResult,
  UserTextEmotion,
  WarRoomActivityEvent,
  WarRoomMode,
  WarRoomResponse,
  WarRoomTaskAnalysis,
} from '../types/robot';

const DEFAULT_TIMEOUT_MS = 35000;

export function deriveBrainUiState(
  status: DualBrainStatus | null,
  options?: {
    geminiError?: { message: string; isQuota?: boolean } | null;
    isRetryingGemini?: boolean;
  },
): {
  state: BrainUiStatus;
  label:
    | 'Gemini Primary'
    | 'Gemini Reconnecting'
    | 'Gemini Quota Exhausted'
    | 'Gemini Unavailable';
  detail: string;
} {
  if (options?.isRetryingGemini || status?.isReconnecting) {
    return {
      state: 'gemini_reconnecting',
      label: 'Gemini Reconnecting',
      detail:
        status?.diagnostics?.detail ||
        'Testing Gemini API key, backend connectivity, model availability, and response health…',
    };
  }

  if (options?.geminiError) {
    if (options.geminiError.isQuota) {
      return {
        state: 'gemini_quota_exhausted',
        label: 'Gemini Quota Exhausted',
        detail: options.geminiError.message,
      };
    }
    return {
      state: 'gemini_unavailable',
      label: 'Gemini Unavailable',
      detail: options.geminiError.message,
    };
  }

  if (!status) {
    return {
      state: 'gemini_reconnecting',
      label: 'Gemini Reconnecting',
      detail: 'Verifying Gemini API connection…',
    };
  }

  if (status.uiState === 'gemini_primary' && status.primary.verifiedWorking) {
    return {
      state: 'gemini_primary',
      label: 'Gemini Primary',
      detail:
        status.diagnostics?.detail ||
        `Gemini Primary verified (${status.primary.model || 'gemini-3.5-flash-lite'}).`,
    };
  }

  if (status.uiState === 'gemini_reconnecting') {
    return {
      state: 'gemini_reconnecting',
      label: 'Gemini Reconnecting',
      detail: status.diagnostics?.detail || 'Verifying Gemini Primary…',
    };
  }

  if (status.uiState === 'gemini_quota_exhausted') {
    return {
      state: 'gemini_quota_exhausted',
      label: 'Gemini Quota Exhausted',
      detail:
        status.diagnostics?.detail ||
        status.primary.lastErrorReason ||
        'Gemini API quota limit reached. A billing-enabled Google Cloud API tier provides higher limits.',
    };
  }

  return {
    state: 'gemini_unavailable',
    label: 'Gemini Unavailable',
    detail:
      status.diagnostics?.detail ||
      status.primary.lastErrorReason ||
      'Gemini API is currently unavailable. Click Retry Gemini to reconnect.',
  };
}

export class ApiError extends Error {
  status: number;
  code?: string;
  retryAfterSeconds?: number;
  dualBrain?: DualBrainStatus;

  constructor(
    message: string,
    status: number,
    code?: string,
    retryAfterSeconds?: number,
    dualBrain?: DualBrainStatus,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.dualBrain = dualBrain;
  }
}

type EndpointKey = 'chat' | 'tts' | 'transcribe';

const clientCooldowns: Record<EndpointKey, { until: number; message: string } | null> = {
  chat: null,
  tts: null,
  transcribe: null,
};

export function isQuotaBlocked(endpoint: EndpointKey): {
  message: string;
  remainingSeconds: number;
} | null {
  const entry = clientCooldowns[endpoint];
  if (!entry) return null;
  const remainingMs = entry.until - Date.now();
  if (remainingMs <= 0) {
    clientCooldowns[endpoint] = null;
    return null;
  }
  return {
    message: entry.message,
    remainingSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
  };
}

function recordClientQuotaBlock(
  endpoint: EndpointKey,
  message: string,
  retryAfterSeconds?: number,
) {
  const seconds = Math.min(Math.max(retryAfterSeconds || 45, 10), 120);
  clientCooldowns[endpoint] = {
    until: Date.now() + seconds * 1000,
    message,
  };
}

export function clearChatCooldown() {
  clientCooldowns.chat = null;
}

export function clearClientCooldowns() {
  clientCooldowns.chat = null;
  clientCooldowns.tts = null;
  clientCooldowns.transcribe = null;
}

export function isQuotaError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return err.status === 429 || err.code === 'QUOTA_EXCEEDED';
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  let abortedByUser = false;

  const handleExternalAbort = () => {
    abortedByUser = true;
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new ApiError('Generation stopped by user.', 0, 'ABORTED_BY_USER');
    }
    externalSignal.addEventListener('abort', handleExternalAbort, { once: true });
  }

  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (abortedByUser) {
      throw new ApiError('Generation stopped by user.', 0, 'ABORTED_BY_USER');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Request timed out. Please try again.', 504, 'TIMEOUT');
    }
    throw new ApiError(
      'Network connection failed. Please check your connection and try again.',
      0,
      'NETWORK_ERROR',
    );
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', handleExternalAbort);
  }
}

interface ErrorJsonShape {
  error?: string;
  code?: string;
  retryAfterSeconds?: number;
  dualBrain?: DualBrainStatus;
}

async function parseJsonResponse<T>(
  res: Response,
  endpointLabel: string,
): Promise<T & ErrorJsonShape> {
  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();
  const trimmed = rawText.trim();

  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.toLowerCase().startsWith('<html');

  if (looksLikeHtml) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new ApiError(
        `MAX's server is warming up or temporarily unavailable (HTTP ${res.status}). Please try again in a moment.`,
        res.status,
        'SERVER_WARMUP',
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new ApiError(
        `Session authorization expired (HTTP ${res.status}). Please refresh the page.`,
        res.status,
        'AUTH_ERROR',
      );
    }
    throw new ApiError(
      `The ${endpointLabel} endpoint returned HTML instead of JSON (HTTP ${res.status}). Please refresh or retry.`,
      res.status,
      'INVALID_RESPONSE',
    );
  }

  if (!trimmed) {
    throw new ApiError(
      `The ${endpointLabel} endpoint returned an empty response (HTTP ${res.status}).`,
      res.status,
      'EMPTY_RESPONSE',
    );
  }

  try {
    return JSON.parse(trimmed) as T & ErrorJsonShape;
  } catch {
    throw new ApiError(
      `Invalid JSON received from ${endpointLabel} (HTTP ${res.status}).`,
      res.status,
      'INVALID_JSON',
    );
  }
}

function isWarmupHtmlResponse(res: Response): boolean {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json') || ct.includes('text/event-stream')) return false;
  const isTransientStatus = res.status === 502 || res.status === 503 || res.status === 504;
  return isTransientStatus || ct.includes('text/html');
}

export async function sendChatMessage(
  message: string,
  history: ChatMessage[],
  languageMode: LanguageMode,
  options?: {
    forceRetry?: boolean;
    personalityMode?: PersonalityMode;
    userEmotion?: UserTextEmotion;
    memories?: MemoryPromptContext[];
    learningRules?: LearningPromptContext[];
    useSearch?: boolean;
  },
): Promise<ChatApiResponse> {
  if (!options?.forceRetry) {
    const blocked = isQuotaBlocked('chat');
    if (blocked) {
      throw new ApiError(blocked.message, 429, 'QUOTA_EXCEEDED', blocked.remainingSeconds);
    }
  }

  const payload = JSON.stringify({
    message,
    languageMode,
    personalityMode: options?.personalityMode || 'friendly',
    ...(options?.userEmotion ? { userEmotion: options.userEmotion } : {}),
    ...(options?.memories && options.memories.length > 0 ? { memories: options.memories } : {}),
    ...(options?.learningRules && options.learningRules.length > 0
      ? { learningRules: options.learningRules }
      : {}),
    ...(options?.useSearch ? { useSearch: true } : {}),
    ...(options?.forceRetry ? { forceRetry: true } : {}),
    history: history.map((m) => ({
      role: m.role,
      text: m.text,
    })),
  });

  const makeRequest = () =>
    fetchWithTimeout('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: payload,
    });

  let res = await makeRequest();
  if (isWarmupHtmlResponse(res)) {
    await new Promise((r) => setTimeout(r, 700));
    res = await makeRequest();
  }

  const data = await parseJsonResponse<ChatApiResponse>(res, 'chat');
  if (!res.ok) {
    const errMsg = data.error || `Chat request failed (HTTP ${res.status}).`;
    if (res.status === 429 || data.code === 'QUOTA_EXCEEDED') {
      recordClientQuotaBlock('chat', errMsg, data.retryAfterSeconds);
      throw new ApiError(errMsg, 429, 'QUOTA_EXCEEDED', data.retryAfterSeconds, data.dualBrain);
    }
    if (res.status === 401 || res.status === 403) {
      recordClientQuotaBlock('chat', errMsg, data.retryAfterSeconds || 30);
    }
    throw new ApiError(errMsg, res.status, data.code, data.retryAfterSeconds, data.dualBrain);
  }
  if (!data.reply || typeof data.reply !== 'string') {
    throw new ApiError('MAX returned an incomplete chat response.', 502, 'INVALID_RESPONSE', undefined, data.dualBrain);
  }
  clearChatCooldown();
  return data;
}

export async function fetchBrainStatus(): Promise<DualBrainStatus | null> {
  try {
    const res = await fetchWithTimeout(
      '/api/brain/status',
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      12000,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; dualBrain?: DualBrainStatus };
    return data.dualBrain ?? null;
  } catch {
    return null;
  }
}

export async function recoverPrimaryBrain(): Promise<{
  recovered: boolean;
  geminiVerified: boolean;
  reason?: string;
  dualBrain: DualBrainStatus | null;
}> {
  const res = await fetchWithTimeout(
    '/api/brain/recover',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: '{}',
    },
    16000,
  );
  const data = await parseJsonResponse<{
    recovered?: boolean;
    geminiVerified?: boolean;
    reason?: string;
    dualBrain?: DualBrainStatus;
  }>(
    res,
    'brain recover',
  );
  if (!res.ok) {
    throw new ApiError(
      data.error || `Recovery probe failed (HTTP ${res.status}).`,
      res.status,
      data.code,
      data.retryAfterSeconds,
      data.dualBrain,
    );
  }
  if (data.recovered) {
    clearChatCooldown();
  }
  return {
    recovered: Boolean(data.recovered),
    geminiVerified: Boolean(data.geminiVerified ?? data.recovered),
    reason: data.reason,
    dualBrain: data.dualBrain ?? null,
  };
}

export interface StreamChatOptions {
  forceRetry?: boolean;
  personalityMode?: PersonalityMode;
  userEmotion?: UserTextEmotion;
  memories?: MemoryPromptContext[];
  learningRules?: LearningPromptContext[];
  useSearch?: boolean;
  signal?: AbortSignal;
  onStatus?: (phase: 'searching' | 'failover', detail?: string, brainLabel?: string) => void;
  onDelta?: (deltaText: string, fullText: string) => void;
}

interface SseStreamEvent {
  type: 'status' | 'delta' | 'done' | 'error';
  phase?: 'searching' | 'failover';
  detail?: string;
  text?: string;
  reply?: string;
  speechText?: string;
  emotion?: ChatApiResponse['emotion'];
  detectedLanguage?: ChatApiResponse['detectedLanguage'];
  source?: ChatApiResponse['source'];
  brainLabel?: string;
  brainProvider?: string;
  model?: string;
  failoverUsed?: boolean;
  dualBrain?: DualBrainStatus;
  sources?: ChatSource[];
  error?: string;
  code?: string;
  status?: number;
  retryAfterSeconds?: number;
}

export async function streamChatMessage(
  message: string,
  history: ChatMessage[],
  languageMode: LanguageMode,
  options?: StreamChatOptions,
): Promise<ChatApiResponse> {
  if (!options?.forceRetry) {
    const blocked = isQuotaBlocked('chat');
    if (blocked) {
      throw new ApiError(blocked.message, 429, 'QUOTA_EXCEEDED', blocked.remainingSeconds);
    }
  }

  const payload = JSON.stringify({
    message,
    languageMode,
    personalityMode: options?.personalityMode || 'friendly',
    ...(options?.userEmotion ? { userEmotion: options.userEmotion } : {}),
    ...(options?.memories && options.memories.length > 0 ? { memories: options.memories } : {}),
    ...(options?.learningRules && options.learningRules.length > 0
      ? { learningRules: options.learningRules }
      : {}),
    ...(options?.useSearch ? { useSearch: true } : {}),
    ...(options?.forceRetry ? { forceRetry: true } : {}),
    history: history.slice(-12).map((m, idx, arr) => {
      const isOlder = idx < arr.length - 4;
      const cap = m.role === 'assistant' ? (isOlder ? 900 : 1800) : 2000;
      return {
        role: m.role,
        text: m.text.length > cap ? m.text.slice(0, cap) : m.text,
      };
    }),
  });

  const makeRequest = () =>
    fetchWithTimeout(
      '/api/chat/stream',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        body: payload,
      },
      45000,
      options?.signal,
    );

  let res = await makeRequest();
  if (isWarmupHtmlResponse(res)) {
    await new Promise((r) => setTimeout(r, 700));
    res = await makeRequest();
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok || !contentType.includes('text/event-stream')) {
    const data = await parseJsonResponse<ChatApiResponse>(res, 'chat stream');
    if (!res.ok) {
      const errMsg = data.error || `Chat stream failed (HTTP ${res.status}).`;
      if (res.status === 429 || data.code === 'QUOTA_EXCEEDED') {
        recordClientQuotaBlock('chat', errMsg, data.retryAfterSeconds);
        throw new ApiError(errMsg, 429, 'QUOTA_EXCEEDED', data.retryAfterSeconds, data.dualBrain);
      }
      if (res.status === 401 || res.status === 403) {
        recordClientQuotaBlock('chat', errMsg, data.retryAfterSeconds || 30);
      }
      throw new ApiError(errMsg, res.status, data.code, data.retryAfterSeconds, data.dualBrain);
    }
    if (!data.reply || typeof data.reply !== 'string') {
      throw new ApiError('MAX returned an incomplete chat response.', 502, 'INVALID_RESPONSE', undefined, data.dualBrain);
    }
    clearChatCooldown();
    return data;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new ApiError('Streaming response body unavailable.', 502, 'EMPTY_RESPONSE');
  }

  const decoder = new TextDecoder();
  let sseBuffer = '';
  let accumulatedText = '';
  let finalResult: ChatApiResponse | null = null;
  let streamBrainMeta: Pick<
    ChatApiResponse,
    'source' | 'brainLabel' | 'brainProvider' | 'model' | 'failoverUsed'
  > = {};

  try {
    while (true) {
      if (options?.signal?.aborted) {
        await reader.cancel();
        throw new ApiError('Generation stopped by user.', 0, 'ABORTED_BY_USER');
      }

      const { value, done } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const blocks = sseBuffer.split(/\r?\n\r?\n/);
      sseBuffer = blocks.pop() ?? '';

      for (const block of blocks) {
        const dataLines = block
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim());
        if (dataLines.length === 0) continue;

        const rawJson = dataLines.join('\n');
        let ev: SseStreamEvent;
        try {
          ev = JSON.parse(rawJson) as SseStreamEvent;
        } catch {
          continue;
        }

        if (ev.type === 'status' && ev.phase) {
          if (ev.phase === 'failover') {
            streamBrainMeta = {
              source: 'backup',
              brainLabel: ev.brainLabel,
              brainProvider: ev.brainProvider,
              failoverUsed: true,
            };
          }
          options?.onStatus?.(ev.phase, ev.detail, ev.brainLabel);
        } else if (ev.type === 'delta' && ev.text) {
          accumulatedText += ev.text;
          options?.onDelta?.(ev.text, accumulatedText);
        } else if (ev.type === 'error') {
          const errStatus = ev.status || 500;
          const errMsg = ev.error || 'AI stream interrupted.';
          if (errStatus === 429 || ev.code === 'QUOTA_EXCEEDED') {
            recordClientQuotaBlock('chat', errMsg, ev.retryAfterSeconds);
          }
          throw new ApiError(errMsg, errStatus, ev.code, ev.retryAfterSeconds, ev.dualBrain);
        } else if (ev.type === 'done') {
          finalResult = {
            reply: ev.reply || accumulatedText,
            speechText: ev.speechText || ev.reply || accumulatedText,
            emotion: ev.emotion || 'happy',
            detectedLanguage: ev.detectedLanguage || 'english',
            source: ev.source || streamBrainMeta.source || 'gemini',
            brainLabel: ev.brainLabel || streamBrainMeta.brainLabel,
            brainProvider: ev.brainProvider || streamBrainMeta.brainProvider,
            model: ev.model,
            failoverUsed: ev.failoverUsed ?? streamBrainMeta.failoverUsed,
            dualBrain: ev.dualBrain,
            ...(ev.sources && ev.sources.length > 0 ? { sources: ev.sources } : {}),
          };
        }
      }
    }
  } catch (err) {
    if (options?.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new ApiError('Generation stopped by user.', 0, 'ABORTED_BY_USER');
    }
    throw err;
  }

  if (!finalResult) {
    if (accumulatedText.trim()) {
      clearChatCooldown();
      return {
        reply: accumulatedText.trim(),
        speechText: accumulatedText.trim(),
        emotion: 'happy',
        detectedLanguage: 'english',
        source: streamBrainMeta.source || 'gemini',
        brainLabel: streamBrainMeta.brainLabel,
        brainProvider: streamBrainMeta.brainProvider,
      };
    }
    throw new ApiError('MAX returned an empty stream.', 502, 'EMPTY_RESPONSE');
  }

  clearChatCooldown();
  return finalResult;
}

export async function initiateProactiveConversation(
  payload: ProactiveInitiatePayload & { forceRetry?: boolean },
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<ProactiveInitiateResponse> {
  const res = await fetchWithTimeout(
    '/api/proactive/initiate',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    },
    options?.timeoutMs ?? 24_000,
    options?.signal,
  );

  const data = (await res.json()) as ProactiveInitiateResponse & {
    error?: string;
    code?: string;
    retryAfterSeconds?: number;
  };
  if (!res.ok) {
    const errMsg = data?.error || 'Could not generate proactive conversation greeting.';
    if (res.status === 429 || data?.code === 'QUOTA_EXCEEDED') {
      recordClientQuotaBlock('chat', errMsg, data?.retryAfterSeconds);
      throw new ApiError(errMsg, 429, 'QUOTA_EXCEEDED', data?.retryAfterSeconds, data?.dualBrain);
    }
    throw new ApiError(errMsg, res.status, data?.code, data?.retryAfterSeconds, data?.dualBrain);
  }
  clearChatCooldown();
  return data;
}

export async function fetchProactivePushCapabilities(): Promise<ProactivePushCapabilities> {
  const res = await fetchWithTimeout(
    '/api/proactive/push/status',
    { headers: { Accept: 'application/json' } },
    8000,
  );
  if (!res.ok) {
    return { supported: false, activeSubscriptionsCount: 0 };
  }
  return (await res.json()) as ProactivePushCapabilities;
}

export async function subscribeProactivePush(params: {
  subscription: PushSubscriptionJSON;
  preferredTime: string;
  timezoneOffsetMinutes: number;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  userName?: string;
  topicHint?: string;
}): Promise<{ ok: boolean; preferredTime?: string; error?: string }> {
  const res = await fetchWithTimeout(
    '/api/proactive/push/subscribe',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(params),
    },
    10000,
  );
  return (await res.json()) as { ok: boolean; preferredTime?: string; error?: string };
}

export async function unsubscribeProactivePush(
  endpoint: string,
): Promise<{ ok: boolean; removed?: boolean }> {
  const res = await fetchWithTimeout(
    '/api/proactive/push/unsubscribe',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ endpoint }),
    },
    10000,
  );
  return (await res.json()) as { ok: boolean; removed?: boolean };
}

export async function sendTestProactivePush(
  endpoint: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchWithTimeout(
    '/api/proactive/push/test',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ endpoint }),
    },
    12000,
  );
  return (await res.json()) as { ok: boolean; error?: string };
}


export async function fetchSpeechAudio(
  text: string,
  language?: string,
  personalityMode?: PersonalityMode,
): Promise<{ audioBase64: string; mimeType: string }> {
  const blocked = isQuotaBlocked('tts');
  if (blocked) {
    throw new ApiError(blocked.message, 429, 'QUOTA_EXCEEDED', blocked.remainingSeconds);
  }

  const res = await fetchWithTimeout(
    '/api/tts',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        text,
        language,
        ...(personalityMode ? { personalityMode } : {}),
      }),
    },
    14000,
  );

  const data = await parseJsonResponse<{
    audioBase64?: string;
    mimeType?: string;
  }>(res, 'speech');

  if (!res.ok || !data.audioBase64) {
    const errMsg = data.error || `Speech generation failed (HTTP ${res.status}).`;
    if (res.status === 429 || data.code === 'QUOTA_EXCEEDED') {
      recordClientQuotaBlock('tts', errMsg, data.retryAfterSeconds);
      throw new ApiError(errMsg, 429, 'QUOTA_EXCEEDED', data.retryAfterSeconds);
    }
    if (res.status === 408 || res.status >= 500 || res.status === 401 || res.status === 404) {
      recordClientQuotaBlock('tts', errMsg, data.retryAfterSeconds || 60);
    }
    throw new ApiError(errMsg, res.status, data.code);
  }
  clientCooldowns.tts = null;
  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav',
  };
}

export async function transcribeAudio(
  audioBase64: string,
  mimeType: string,
  languageMode: LanguageMode,
): Promise<string> {
  const blocked = isQuotaBlocked('transcribe');
  if (blocked) {
    throw new ApiError(blocked.message, 429, 'QUOTA_EXCEEDED', blocked.remainingSeconds);
  }

  const res = await fetchWithTimeout('/api/transcribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ audioBase64, mimeType, languageMode }),
  });

  const data = await parseJsonResponse<{ text?: string }>(res, 'transcription');
  if (!res.ok) {
    const errMsg = data.error || `Audio transcription failed (HTTP ${res.status}).`;
    if (res.status === 429 || data.code === 'QUOTA_EXCEEDED') {
      recordClientQuotaBlock('transcribe', errMsg, data.retryAfterSeconds);
      throw new ApiError(errMsg, 429, 'QUOTA_EXCEEDED', data.retryAfterSeconds);
    }
    throw new ApiError(errMsg, res.status, data.code);
  }
  return data.text || '';
}

export interface RunWarRoomOptions {
  message: string;
  mode: WarRoomMode;
  manualAgents?: AgentId[];
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  userEmotion?: UserTextEmotion;
  memories?: MemoryPromptContext[];
  learningRules?: LearningPromptContext[];
  image?: ImageAttachment | null;
  forceRetry?: boolean;
  signal?: AbortSignal;
  onActivity?: (event: WarRoomActivityEvent) => void;
  onAnalysis?: (analysis: WarRoomTaskAnalysis) => void;
  onAgentUpdate?: (agentResult: AgentExecutionResult) => void;
  onCrossReview?: (crossReviews: CrossReviewNote[]) => void;
  onQualityCheck?: (qualityCheck: QualityCheckResult) => void;
}

interface WarRoomSseEvent {
  type: 'activity' | 'analysis' | 'agent_update' | 'cross_review' | 'quality_check' | 'done' | 'error';
  event?: WarRoomActivityEvent;
  analysis?: WarRoomTaskAnalysis;
  agentResult?: AgentExecutionResult;
  crossReviews?: CrossReviewNote[];
  qualityCheck?: QualityCheckResult;
  result?: WarRoomResponse;
  error?: string;
  code?: string;
  status?: number;
  retryAfterSeconds?: number;
  dualBrain?: DualBrainStatus;
}

export async function runWarRoomStream(options: RunWarRoomOptions): Promise<WarRoomResponse> {
  if (!options.forceRetry) {
    const blocked = isQuotaBlocked('chat');
    if (blocked) {
      throw new ApiError(blocked.message, 429, 'QUOTA_EXCEEDED', blocked.remainingSeconds);
    }
  }

  const payload = JSON.stringify({
    message: options.message,
    mode: options.mode,
    ...(options.manualAgents && options.manualAgents.length > 0
      ? { manualAgents: options.manualAgents }
      : {}),
    languageMode: options.languageMode,
    personalityMode: options.personalityMode,
    ...(options.userEmotion ? { userEmotion: options.userEmotion } : {}),
    ...(options.memories && options.memories.length > 0 ? { memories: options.memories } : {}),
    ...(options.learningRules && options.learningRules.length > 0
      ? { learningRules: options.learningRules }
      : {}),
    ...(options.image
      ? {
          image: {
            base64: options.image.base64,
            mimeType: options.image.mimeType,
            name: options.image.name,
          },
        }
      : {}),
    ...(options.forceRetry ? { forceRetry: true } : {}),
  });

  const makeRequest = () =>
    fetchWithTimeout(
      '/api/war-room/stream',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        body: payload,
      },
      65000,
      options.signal,
    );

  let res = await makeRequest();
  if (isWarmupHtmlResponse(res)) {
    await new Promise((r) => setTimeout(r, 700));
    res = await makeRequest();
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok || !contentType.includes('text/event-stream')) {
    const data = await parseJsonResponse<WarRoomResponse>(res, 'war-room stream');
    if (!res.ok) {
      const errMsg = data.error || `War Room request failed (HTTP ${res.status}).`;
      if (res.status === 429 || data.code === 'QUOTA_EXCEEDED') {
        recordClientQuotaBlock('chat', errMsg, data.retryAfterSeconds);
        throw new ApiError(errMsg, 429, 'QUOTA_EXCEEDED', data.retryAfterSeconds, data.dualBrain);
      }
      if (res.status === 401 || res.status === 403) {
        recordClientQuotaBlock('chat', errMsg, data.retryAfterSeconds || 30);
      }
      throw new ApiError(errMsg, res.status, data.code, data.retryAfterSeconds, data.dualBrain);
    }
    clearChatCooldown();
    return data;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new ApiError('War Room streaming response body unavailable.', 502, 'EMPTY_RESPONSE');
  }

  const decoder = new TextDecoder();
  let sseBuffer = '';
  let finalResult: WarRoomResponse | null = null;

  try {
    while (true) {
      if (options.signal?.aborted) {
        await reader.cancel();
        throw new ApiError('War Room execution stopped by user.', 0, 'ABORTED_BY_USER');
      }

      const { value, done } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const blocks = sseBuffer.split(/\r?\n\r?\n/);
      sseBuffer = blocks.pop() ?? '';

      for (const block of blocks) {
        const dataLines = block
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim());
        if (dataLines.length === 0) continue;

        let ev: WarRoomSseEvent;
        try {
          ev = JSON.parse(dataLines.join('\n')) as WarRoomSseEvent;
        } catch {
          continue;
        }

        if (ev.type === 'activity' && ev.event) {
          options.onActivity?.(ev.event);
        } else if (ev.type === 'analysis' && ev.analysis) {
          options.onAnalysis?.(ev.analysis);
        } else if (ev.type === 'agent_update' && ev.agentResult) {
          options.onAgentUpdate?.(ev.agentResult);
        } else if (ev.type === 'cross_review' && ev.crossReviews) {
          options.onCrossReview?.(ev.crossReviews);
        } else if (ev.type === 'quality_check' && ev.qualityCheck) {
          options.onQualityCheck?.(ev.qualityCheck);
        } else if (ev.type === 'error') {
          const errStatus = ev.status || 500;
          const errMsg = ev.error || 'Agent War Room stream interrupted.';
          if (errStatus === 429 || ev.code === 'QUOTA_EXCEEDED') {
            recordClientQuotaBlock('chat', errMsg, ev.retryAfterSeconds);
          }
          throw new ApiError(errMsg, errStatus, ev.code, ev.retryAfterSeconds, ev.dualBrain);
        } else if (ev.type === 'done' && ev.result) {
          finalResult = ev.result;
        }
      }
    }
  } catch (err) {
    if (options.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new ApiError('War Room execution stopped by user.', 0, 'ABORTED_BY_USER');
    }
    throw err;
  }

  if (!finalResult) {
    throw new ApiError('War Room stream ended without final result.', 502, 'EMPTY_RESPONSE');
  }

  clearChatCooldown();
  return finalResult;
}
