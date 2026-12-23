import type {
  AutoFixCreationRequest,
  AutoFixCreationResponse,
  BuildCreationRequest,
  BuildCreationResponse,
  PlanCreationRequest,
  PlanCreationResponse,
} from '../types/thoughtsToCreation';
import { ApiError } from './api';

const CREATION_PLAN_TIMEOUT_MS = 45_000;
const CREATION_BUILD_TIMEOUT_MS = 70_000;

async function postCreationJson<T>(
  url: string,
  payload: unknown,
  timeoutMs: number,
  timeoutLabel: string,
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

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
      throw new ApiError(
        message,
        res.status,
        typeof data.code === 'string' ? data.code : undefined,
        typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined,
      );
    }

    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(timeoutLabel, 504, 'TIMEOUT');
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

export function planCreationProject(
  payload: PlanCreationRequest,
): Promise<PlanCreationResponse> {
  return postCreationJson<PlanCreationResponse>(
    '/api/creation/plan',
    payload,
    CREATION_PLAN_TIMEOUT_MS,
    'Project planning timed out before Gemini finished. Please retry.',
  );
}

export function buildCreationProject(
  payload: BuildCreationRequest,
): Promise<BuildCreationResponse> {
  return postCreationJson<BuildCreationResponse>(
    '/api/creation/build',
    payload,
    CREATION_BUILD_TIMEOUT_MS,
    'Project creation timed out before Gemini finished. Try simplifying the request or retry.',
  );
}

export function autoFixCreationErrors(
  payload: AutoFixCreationRequest,
): Promise<AutoFixCreationResponse> {
  return postCreationJson<AutoFixCreationResponse>(
    '/api/creation/autofix',
    payload,
    CREATION_BUILD_TIMEOUT_MS,
    'Auto-fix timed out before Gemini finished. Please retry.',
  );
}
