import type {
  CallConversationTurn,
  CallSummaryApiResponse,
  TelephonyStatusResponse,
} from '../types/callAssistant';
import type { LanguageMode } from '../types/robot';

/**
 * Requests a short, privacy-safe post-call summary from MAX AI.
 * Strictly refuses to call the backend unless explicit consent has been granted.
 * Zero audio data is ever sent or stored.
 */
export async function requestCallSummary(params: {
  consentGiven: boolean;
  callerLabel: string;
  language: Exclude<LanguageMode, 'auto'>;
  turns: CallConversationTurn[];
}): Promise<CallSummaryApiResponse> {
  if (!params.consentGiven) {
    throw new Error('Explicit user consent is required before generating a call summary.');
  }

  const res = await fetch('/api/call-assistant/summary', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      consentGiven: true,
      callerLabel: params.callerLabel.slice(0, 120),
      language: params.language,
      turns: params.turns.slice(-24).map((t) => ({
        speaker: t.speaker,
        text: t.text.slice(0, 600),
      })),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<CallSummaryApiResponse> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Summary request failed (HTTP ${res.status}).`);
  }
  if (!data.summary || typeof data.summary !== 'string') {
    throw new Error('MAX returned an incomplete summary.');
  }
  return {
    summary: data.summary,
    actionItems: Array.isArray(data.actionItems)
      ? data.actionItems.filter((a): a is string => typeof a === 'string').slice(0, 6)
      : [],
    source: data.source || 'local',
    ...(data.model ? { model: data.model } : {}),
  };
}

/**
 * Reads honest server-side status for the optional Twilio Voice / SIP relay
 * and AI brain availability. Never returns or exposes API keys or secrets.
 */
export async function fetchTelephonyStatus(): Promise<TelephonyStatusResponse> {
  const res = await fetch('/api/telephony/status', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = (await res.json().catch(() => ({}))) as Partial<TelephonyStatusResponse> & {
    error?: string;
  };
  if (!res.ok || !data.relay || !data.ai) {
    throw new Error(data.error || `Failed to load telephony status (HTTP ${res.status}).`);
  }
  return {
    relay: data.relay,
    ai: data.ai,
    activeRelayCalls: typeof data.activeRelayCalls === 'number' ? data.activeRelayCalls : 0,
    checkedAt: typeof data.checkedAt === 'number' ? data.checkedAt : Date.now(),
  };
}
