export type BackupProviderId =
  | 'openai'
  | 'groq'
  | 'openrouter'
  | 'together'
  | 'anthropic'
  | 'custom';

export interface BackupBrainConfig {
  configured: boolean;
  provider: BackupProviderId;
  label: string;
  apiKey: string;
  model: string;
  baseUrl: string;
  wireFormat: 'openai' | 'anthropic';
  configError?: string;
}

export interface BackupChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface BackupImageInput {
  mimeType: string;
  base64: string;
}

export interface BackupCompletionParams {
  systemInstruction: string;
  history: BackupChatTurn[];
  currentMessage: string;
  responseFormat?: 'json' | 'text';
  image?: BackupImageInput | null;
  temperature?: number;
  maxTokens?: number;
}

export interface BackupCompletionResult {
  text: string;
  model: string;
  provider: BackupProviderId;
  label: string;
}

interface ProviderPreset {
  label: string;
  baseUrl: string;
  defaultModel: string;
  wireFormat: 'openai' | 'anthropic';
}

const PROVIDER_PRESETS: Record<BackupProviderId, ProviderPreset> = {
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    wireFormat: 'openai',
  },
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    wireFormat: 'openai',
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct',
    wireFormat: 'openai',
  },
  together: {
    label: 'Together AI',
    baseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    wireFormat: 'openai',
  },
  anthropic: {
    label: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-haiku-latest',
    wireFormat: 'anthropic',
  },
  custom: {
    label: 'Custom LLM',
    baseUrl: '',
    defaultModel: 'gpt-4o-mini',
    wireFormat: 'openai',
  },
};

function sanitizeBaseUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'Backup LLM base URL is empty.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Backup LLM base URL must use http or https.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (host === '169.254.169.254' || host === 'metadata.google.internal') {
      return { ok: false, error: 'Backup LLM base URL host is not permitted.' };
    }
    return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
  } catch {
    return { ok: false, error: 'Backup LLM base URL is invalid.' };
  }
}

export function resolveBackupBrainConfig(
  env: Record<string, string | undefined> = process.env,
): BackupBrainConfig {
  const explicitProvider = (env.BACKUP_LLM_PROVIDER || '').trim().toLowerCase();
  const validProviders = new Set<BackupProviderId>([
    'openai',
    'groq',
    'openrouter',
    'together',
    'anthropic',
    'custom',
  ]);

  let provider: BackupProviderId = validProviders.has(explicitProvider as BackupProviderId)
    ? (explicitProvider as BackupProviderId)
    : 'openai';

  let apiKey = (env.BACKUP_LLM_API_KEY || '').trim();

  if (!apiKey) {
    if (provider === 'groq' && env.GROQ_API_KEY?.trim()) {
      apiKey = env.GROQ_API_KEY.trim();
    } else if (provider === 'openrouter' && env.OPENROUTER_API_KEY?.trim()) {
      apiKey = env.OPENROUTER_API_KEY.trim();
    } else if (provider === 'together' && env.TOGETHER_API_KEY?.trim()) {
      apiKey = env.TOGETHER_API_KEY.trim();
    } else if (provider === 'anthropic' && env.ANTHROPIC_API_KEY?.trim()) {
      apiKey = env.ANTHROPIC_API_KEY.trim();
    } else if (provider === 'openai' && env.OPENAI_API_KEY?.trim()) {
      apiKey = env.OPENAI_API_KEY.trim();
    } else if (!explicitProvider) {
      if (env.GROQ_API_KEY?.trim()) {
        provider = 'groq';
        apiKey = env.GROQ_API_KEY.trim();
      } else if (env.OPENROUTER_API_KEY?.trim()) {
        provider = 'openrouter';
        apiKey = env.OPENROUTER_API_KEY.trim();
      } else if (env.ANTHROPIC_API_KEY?.trim()) {
        provider = 'anthropic';
        apiKey = env.ANTHROPIC_API_KEY.trim();
      } else if (env.TOGETHER_API_KEY?.trim()) {
        provider = 'together';
        apiKey = env.TOGETHER_API_KEY.trim();
      } else if (env.OPENAI_API_KEY?.trim()) {
        provider = 'openai';
        apiKey = env.OPENAI_API_KEY.trim();
      }
    }
  }

  const preset = PROVIDER_PRESETS[provider];
  const rawBaseUrl = (env.BACKUP_LLM_BASE_URL || '').trim() || preset.baseUrl;
  const model = (env.BACKUP_LLM_MODEL || '').trim() || preset.defaultModel;
  const customLabel = (env.BACKUP_LLM_LABEL || '').trim();
  const label = customLabel || `Backup Brain (${preset.label})`;

  if (!apiKey) {
    return {
      configured: false,
      provider,
      label,
      apiKey: '',
      model,
      baseUrl: rawBaseUrl,
      wireFormat: preset.wireFormat,
    };
  }

  const urlCheck = sanitizeBaseUrl(rawBaseUrl);
  if (!urlCheck.ok) {
    return {
      configured: false,
      provider,
      label,
      apiKey: '',
      model,
      baseUrl: '',
      wireFormat: preset.wireFormat,
      configError: urlCheck.error,
    };
  }

  return {
    configured: true,
    provider,
    label,
    apiKey,
    model,
    baseUrl: urlCheck.url,
    wireFormat: preset.wireFormat,
  };
}

function buildOpenAiMessages(params: BackupCompletionParams) {
  const messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content:
      | string
      | Array<
          | { type: 'text'; text: string }
          | { type: 'image_url'; image_url: { url: string } }
        >;
  }> = [
    {
      role: 'system',
      content:
        params.responseFormat === 'json'
          ? `${params.systemInstruction}\n\nRespond strictly with a single valid JSON object matching the required fields. Do not wrap JSON in commentary.`
          : params.systemInstruction,
    },
  ];

  for (const turn of params.history) {
    const clean = turn.text.trim();
    if (!clean) continue;
    messages.push({
      role: turn.role === 'assistant' ? 'assistant' : 'user',
      content: clean,
    });
  }

  if (params.image) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: params.currentMessage },
        {
          type: 'image_url',
          image_url: {
            url: `data:${params.image.mimeType};base64,${params.image.base64}`,
          },
        },
      ],
    });
  } else {
    messages.push({
      role: 'user',
      content: params.currentMessage,
    });
  }

  return messages;
}

function buildAnthropicMessages(params: BackupCompletionParams) {
  const messages: Array<{
    role: 'user' | 'assistant';
    content:
      | string
      | Array<
          | { type: 'text'; text: string }
          | {
              type: 'image';
              source: { type: 'base64'; media_type: string; data: string };
            }
        >;
  }> = [];

  for (const turn of params.history) {
    const clean = turn.text.trim();
    if (!clean) continue;
    const role: 'user' | 'assistant' = turn.role === 'assistant' ? 'assistant' : 'user';
    if (messages.length === 0 && role === 'assistant') continue;
    const prev = messages[messages.length - 1];
    if (prev && prev.role === role && typeof prev.content === 'string') {
      prev.content = `${prev.content}\n${clean}`;
    } else {
      messages.push({ role, content: clean });
    }
  }

  const finalContent:
    | string
    | Array<
        | { type: 'text'; text: string }
        | {
            type: 'image';
            source: { type: 'base64'; media_type: string; data: string };
          }
      > = params.image
    ? [
        {
          type: 'image',
          source: {
            type: 'base64',
            media_type: params.image.mimeType,
            data: params.image.base64,
          },
        },
        { type: 'text', text: params.currentMessage },
      ]
    : params.currentMessage;

  const last = messages[messages.length - 1];
  if (last && last.role === 'user' && typeof last.content === 'string' && typeof finalContent === 'string') {
    last.content = `${last.content}\n${finalContent}`;
  } else {
    messages.push({ role: 'user', content: finalContent });
  }

  return {
    system:
      params.responseFormat === 'json'
        ? `${params.systemInstruction}\n\nRespond strictly with a single valid JSON object.`
        : params.systemInstruction,
    messages,
  };
}

function createBackupHttpError(status: number, rawBody: string, providerLabel: string): Error {
  let extracted = rawBody.trim();
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: string; type?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string' && parsed.error) {
      extracted = parsed.error;
    } else if (parsed.error && typeof parsed.error === 'object' && parsed.error.message) {
      extracted = parsed.error.message;
    } else if (parsed.message) {
      extracted = parsed.message;
    }
  } catch {
    // keep rawBody excerpt
  }
  const msg = extracted
    ? `${providerLabel} error (${status}): ${extracted.slice(0, 220)}`
    : `${providerLabel} request failed with HTTP ${status}.`;
  return Object.assign(new Error(msg), { status });
}

function isRetryableBackupError(err: unknown): boolean {
  const anyErr = err as { status?: number; name?: string };
  if (anyErr?.name === 'AbortError') return false;
  const status = anyErr?.status;
  if (status === 401 || status === 403 || status === 400 || status === 404) return false;
  return status === 429 || (typeof status === 'number' && status >= 500) || status === undefined;
}

async function fetchWithAbortAndTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const handleAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }
    externalSignal.addEventListener('abort', handleAbort, { once: true });
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }
    if ((err as { name?: string })?.name === 'AbortError') {
      throw Object.assign(new Error('Backup Brain request timed out.'), { status: 504 });
    }
    throw Object.assign(
      new Error('Unable to reach Backup Brain endpoint.'),
      { status: 503 },
    );
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', handleAbort);
  }
}

export async function generateBackupCompletion(
  params: BackupCompletionParams,
  options?: {
    config?: BackupBrainConfig;
    timeoutMs?: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  },
): Promise<BackupCompletionResult> {
  const config = options?.config ?? resolveBackupBrainConfig();
  if (!config.configured) {
    throw Object.assign(
      new Error(config.configError || 'Backup Brain provider is not configured.'),
      { status: 503, code: 'BACKUP_UNCONFIGURED' },
    );
  }

  const timeoutMs = options?.timeoutMs ?? 24000;
  const maxAttempts = 2;
  let lastErr: unknown;
  let useResponseFormatJson =
    params.responseFormat === 'json' &&
    config.wireFormat === 'openai' &&
    (config.provider === 'openai' || config.provider === 'groq' || config.provider === 'together');

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (options?.signal?.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }

    try {
      if (config.wireFormat === 'anthropic') {
        const anthropicPayload = buildAnthropicMessages(params);
        const res = await fetchWithAbortAndTimeout(
          `${config.baseUrl}/messages`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': config.apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model: config.model,
              max_tokens: params.maxTokens ?? 1400,
              temperature: params.temperature ?? 0.6,
              system: anthropicPayload.system,
              messages: anthropicPayload.messages,
            }),
          },
          timeoutMs,
          options?.signal,
        );

        const raw = await res.text();
        if (!res.ok) {
          throw createBackupHttpError(res.status, raw, config.label);
        }
        const json = JSON.parse(raw) as {
          content?: Array<{ type?: string; text?: string }>;
          model?: string;
        };
        const text = (json.content || [])
          .filter((c) => c.type === 'text' && typeof c.text === 'string')
          .map((c) => c.text)
          .join('')
          .trim();
        if (!text) {
          throw Object.assign(new Error(`${config.label} returned an empty response.`), { status: 502 });
        }
        return {
          text,
          model: json.model || config.model,
          provider: config.provider,
          label: config.label,
        };
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      };
      if (config.provider === 'openrouter') {
        headers['X-Title'] = 'RoboBuddy AI (MAX AI)';
      }

      const requestBody: Record<string, unknown> = {
        model: config.model,
        messages: buildOpenAiMessages(params),
        temperature: params.temperature ?? 0.6,
        max_tokens: params.maxTokens ?? 1400,
      };
      if (useResponseFormatJson) {
        requestBody.response_format = { type: 'json_object' };
      }

      const res = await fetchWithAbortAndTimeout(
        `${config.baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
        },
        timeoutMs,
        options?.signal,
      );

      const raw = await res.text();
      if (!res.ok) {
        if (
          res.status === 400 &&
          useResponseFormatJson &&
          /response_format|json_object/i.test(raw)
        ) {
          useResponseFormatJson = false;
          continue;
        }
        throw createBackupHttpError(res.status, raw, config.label);
      }

      const json = JSON.parse(raw) as {
        choices?: Array<{ message?: { content?: string | null } }>;
        model?: string;
      };
      const text = (json.choices?.[0]?.message?.content || '').trim();
      if (!text) {
        throw Object.assign(new Error(`${config.label} returned an empty response.`), { status: 502 });
      }
      return {
        text,
        model: json.model || config.model,
        provider: config.provider,
        label: config.label,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts - 1 && isRetryableBackupError(err)) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
}

export async function* streamBackupCompletion(
  params: BackupCompletionParams,
  options?: {
    config?: BackupBrainConfig;
    timeoutMs?: number;
    signal?: AbortSignal;
  },
): AsyncGenerator<{ delta: string; model: string; provider: BackupProviderId; label: string }> {
  const config = options?.config ?? resolveBackupBrainConfig();
  if (!config.configured) {
    throw Object.assign(
      new Error(config.configError || 'Backup Brain provider is not configured.'),
      { status: 503, code: 'BACKUP_UNCONFIGURED' },
    );
  }

  const timeoutMs = options?.timeoutMs ?? 28000;
  let res: Response;

  if (config.wireFormat === 'anthropic') {
    const anthropicPayload = buildAnthropicMessages(params);
    res = await fetchWithAbortAndTimeout(
      `${config.baseUrl}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: params.maxTokens ?? 1400,
          temperature: params.temperature ?? 0.6,
          stream: true,
          system: anthropicPayload.system,
          messages: anthropicPayload.messages,
        }),
      },
      timeoutMs,
      options?.signal,
    );
  } else {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    };
    if (config.provider === 'openrouter') {
      headers['X-Title'] = 'RoboBuddy AI (MAX AI)';
    }
    res = await fetchWithAbortAndTimeout(
      `${config.baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: config.model,
          messages: buildOpenAiMessages(params),
          temperature: params.temperature ?? 0.6,
          max_tokens: params.maxTokens ?? 1400,
          stream: true,
        }),
      },
      timeoutMs,
      options?.signal,
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw createBackupHttpError(res.status, errText, config.label);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw Object.assign(new Error(`${config.label} stream body unavailable.`), { status: 502 });
  }

  const decoder = new TextDecoder();
  let sseBuffer = '';
  let resolvedModel = config.model;
  let emittedAny = false;

  try {
    while (true) {
      if (options?.signal?.aborted) {
        await reader.cancel();
        throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      }
      const { value, done } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const lines = sseBuffer.split(/\r?\n/);
      sseBuffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.slice(5).trim();
        if (dataStr === '[DONE]') {
          return;
        }
        try {
          const parsed = JSON.parse(dataStr) as {
            model?: string;
            type?: string;
            delta?: { text?: string };
            choices?: Array<{ delta?: { content?: string | null } }>;
            error?: { message?: string };
          };
          if (parsed.error?.message) {
            throw Object.assign(new Error(parsed.error.message), { status: 502 });
          }
          if (parsed.model) {
            resolvedModel = parsed.model;
          }
          const delta =
            config.wireFormat === 'anthropic'
              ? parsed.type === 'content_block_delta'
                ? parsed.delta?.text || ''
                : ''
              : parsed.choices?.[0]?.delta?.content || '';
          if (delta) {
            emittedAny = true;
            yield {
              delta,
              model: resolvedModel,
              provider: config.provider,
              label: config.label,
            };
          }
        } catch (err) {
          if (err instanceof Error && (err as { status?: number }).status) {
            throw err;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!emittedAny) {
    throw Object.assign(new Error(`${config.label} returned an empty stream.`), { status: 502 });
  }
}
