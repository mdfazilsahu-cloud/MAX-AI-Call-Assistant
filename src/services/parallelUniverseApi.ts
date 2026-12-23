import type { LanguageMode } from '../types/robot';
import type {
  UniverseAgentProfile,
  UniverseAgentRunResult,
  UniverseComparisonReport,
  UniverseSynthesisReport,
} from '../types/parallelUniverse';
import {
  buildLocalComparisonFallback,
  buildLocalSynthesisFallback,
  buildLocalUniverseFallback,
  normalizeAgentRunPayload,
  normalizeComparisonPayload,
  normalizeSynthesisPayload,
} from './parallelUniverseData';

function extractErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object' && 'error' in payload) {
    const err = (payload as { error?: unknown }).error;
    if (typeof err === 'string' && err.trim()) return err.trim();
  }
  return status === 429
    ? 'Gemini quota reached temporarily.'
    : `Request failed (HTTP ${status}).`;
}

export async function runUniverseAgent(
  agent: UniverseAgentProfile,
  prompt: string,
  languageMode: LanguageMode,
  options?: { forceRetry?: boolean },
): Promise<UniverseAgentRunResult> {
  const startedAt = Date.now();
  try {
    const res = await fetch('/api/universe/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent: {
          id: agent.id,
          name: agent.name,
          role: agent.role,
          specialty: agent.specialty,
          personality: agent.personality,
          systemPrompt: agent.systemPrompt,
          accentHex: agent.accentHex,
          isCommander: agent.isCommander,
          isCustom: agent.isCustom,
        },
        prompt,
        languageMode,
        forceRetry: Boolean(options?.forceRetry),
      }),
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || !data.result || typeof data.result !== 'object') {
      const reason = extractErrorMessage(data, res.status);
      return buildLocalUniverseFallback(agent, prompt, reason);
    }

    return normalizeAgentRunPayload(data.result as Record<string, unknown>, agent, {
      source: 'gemini',
      model: typeof data.model === 'string' ? data.model : undefined,
      usedFallbackModel: Boolean(data.usedFallback),
      durationMs: Date.now() - startedAt,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network unavailable';
    return buildLocalUniverseFallback(agent, prompt, reason);
  }
}

export async function compareUniverseResults(
  prompt: string,
  results: UniverseAgentRunResult[],
  languageMode: LanguageMode,
  options?: { forceRetry?: boolean },
): Promise<UniverseComparisonReport> {
  try {
    const res = await fetch('/api/universe/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        languageMode,
        forceRetry: Boolean(options?.forceRetry),
        results: results.map((r) => ({
          agentName: r.agentName,
          role: r.role,
          summary: r.summary,
          keyPoints: r.keyPoints,
          detailedOutput: r.detailedOutput,
          source: r.source,
        })),
      }),
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || !data.comparison || typeof data.comparison !== 'object') {
      const reason = extractErrorMessage(data, res.status);
      return buildLocalComparisonFallback(prompt, results, reason);
    }

    return normalizeComparisonPayload(data.comparison as Record<string, unknown>, {
      source: 'gemini',
      model: typeof data.model === 'string' ? data.model : undefined,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network unavailable';
    return buildLocalComparisonFallback(prompt, results, reason);
  }
}

export async function synthesizeUniverseResults(
  prompt: string,
  results: UniverseAgentRunResult[],
  commander: UniverseAgentProfile,
  languageMode: LanguageMode,
  options?: { forceRetry?: boolean },
): Promise<UniverseSynthesisReport> {
  try {
    const res = await fetch('/api/universe/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        languageMode,
        forceRetry: Boolean(options?.forceRetry),
        commanderName: commander.name,
        commanderPrompt: commander.systemPrompt,
        results: results.map((r) => ({
          agentName: r.agentName,
          role: r.role,
          summary: r.summary,
          keyPoints: r.keyPoints,
          detailedOutput: r.detailedOutput,
          nextSteps: r.nextSteps,
          source: r.source,
        })),
      }),
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || !data.synthesis || typeof data.synthesis !== 'object') {
      const reason = extractErrorMessage(data, res.status);
      return buildLocalSynthesisFallback(prompt, results, reason);
    }

    return normalizeSynthesisPayload(data.synthesis as Record<string, unknown>, {
      source: 'gemini',
      model: typeof data.model === 'string' ? data.model : undefined,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network unavailable';
    return buildLocalSynthesisFallback(prompt, results, reason);
  }
}
