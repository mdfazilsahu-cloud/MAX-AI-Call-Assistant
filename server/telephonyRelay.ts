import crypto from 'crypto';
import { ensureAiDisclosure } from '../src/services/callAssistantUtils.ts';
import type { LanguageMode } from '../src/types/robot.ts';

export interface TelephonyRelayConfig {
  provider: 'twilio' | 'none';
  accountSid: string;
  authToken: string;
  phoneNumber: string;
  webhookBaseUrl: string;
  userForwardingNumber: string;
  assistantOwnerName: string;
  defaultLanguage: Exclude<LanguageMode, 'auto'>;
}

export interface TelephonyRelayStatus {
  configured: boolean;
  provider: 'twilio' | 'none';
  hasAccountSid: boolean;
  hasAuthToken: boolean;
  hasPhoneNumber: boolean;
  hasWebhookBaseUrl: boolean;
  hasUserForwardingNumber: boolean;
  maskedPhoneNumber: string | null;
  supportsBidirectionalAudio: boolean;
  supportsHumanHandoff: boolean;
  webhookUrls: {
    incomingVoice: string;
    speechGather: string;
    callStatus: string;
  } | null;
  forwardingCodes: {
    noAnswer: string;
    busy: string;
    unreachable: string;
    cancelAll: string;
  } | null;
  requiredEnvVars: string[];
  estimatedCostNote: string;
  statusMessage: string;
}

interface RelayCallTurn {
  speaker: 'max' | 'caller';
  text: string;
  timestamp: number;
}

interface RelayCallSession {
  callSid: string;
  from: string;
  language: Exclude<LanguageMode, 'auto'>;
  startedAt: number;
  turns: RelayCallTurn[];
}

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_ACTIVE_SESSIONS = 100;
const E164_PATTERN = /^\+[1-9][0-9]{6,15}$/;
const AI_STUDIO_PREVIEW_HOST_PATTERN = /^ais-(dev|pre)-[a-z0-9-]+\..*run\.app$/i;
const BLOCKED_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2', '0.0.0.0', '::1', '[::1]']);

export const REQUIRED_TELEPHONY_ENV_VARS = [
  'TELEPHONY_PROVIDER',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_PHONE_NUMBER',
  'TELEPHONY_WEBHOOK_BASE_URL',
];

export function isValidPublicHttpsBaseUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || BLOCKED_HOSTS.has(host) || host.endsWith('.local')) return false;
    if (AI_STUDIO_PREVIEW_HOST_PATTERN.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

export function normalizeE164(raw: string): string {
  const compact = raw.replace(/[\s()-]/g, '').trim();
  return E164_PATTERN.test(compact) ? compact : '';
}

export function maskPhoneNumber(e164: string): string | null {
  if (!e164) return null;
  if (e164.length <= 5) return '••••';
  return `${e164.slice(0, 3)}••••${e164.slice(-3)}`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function getTelephonyRelayConfig(env: NodeJS.ProcessEnv = process.env): TelephonyRelayConfig {
  const rawProvider = (env.TELEPHONY_PROVIDER || '').trim().toLowerCase();
  const accountSid = (env.TWILIO_ACCOUNT_SID || '').trim();
  const authToken = (env.TWILIO_AUTH_TOKEN || '').trim();
  const phoneNumber = normalizeE164(env.TWILIO_PHONE_NUMBER || '');
  const rawBaseUrl = (env.TELEPHONY_WEBHOOK_BASE_URL || env.APP_URL || '').trim().replace(/\/+$/, '');
  const webhookBaseUrl = isValidPublicHttpsBaseUrl(rawBaseUrl) ? rawBaseUrl : '';
  const userForwardingNumber = normalizeE164(env.USER_FORWARDING_NUMBER || '');
  const assistantOwnerName = (env.CALL_ASSISTANT_OWNER_NAME || '').trim().slice(0, 60);
  const rawLang = (env.CALL_ASSISTANT_LANGUAGE || 'english').trim().toLowerCase();
  const defaultLanguage: Exclude<LanguageMode, 'auto'> =
    rawLang === 'tamil' || rawLang === 'tanglish' ? rawLang : 'english';

  const provider: 'twilio' | 'none' =
    rawProvider === 'twilio' || (accountSid && authToken) ? 'twilio' : 'none';

  return {
    provider,
    accountSid,
    authToken,
    phoneNumber,
    webhookBaseUrl,
    userForwardingNumber,
    assistantOwnerName,
    defaultLanguage,
  };
}

export function getTelephonyRelayStatus(env: NodeJS.ProcessEnv = process.env): TelephonyRelayStatus {
  const cfg = getTelephonyRelayConfig(env);
  const hasAccountSid = cfg.accountSid.length > 0;
  const hasAuthToken = cfg.authToken.length > 0;
  const hasPhoneNumber = cfg.phoneNumber.length > 0;
  const hasWebhookBaseUrl = cfg.webhookBaseUrl.length > 0;
  const configured =
    cfg.provider === 'twilio' && hasAccountSid && hasAuthToken && hasPhoneNumber && hasWebhookBaseUrl;

  const webhookUrls = hasWebhookBaseUrl
    ? {
        incomingVoice: `${cfg.webhookBaseUrl}/api/telephony/twilio/voice`,
        speechGather: `${cfg.webhookBaseUrl}/api/telephony/twilio/gather`,
        callStatus: `${cfg.webhookBaseUrl}/api/telephony/twilio/status`,
      }
    : null;

  const forwardingCodes = hasPhoneNumber
    ? {
        noAnswer: `*61*${cfg.phoneNumber}#`,
        busy: `*67*${cfg.phoneNumber}#`,
        unreachable: `*62*${cfg.phoneNumber}#`,
        cancelAll: '##002#',
      }
    : null;

  let statusMessage: string;
  if (configured) {
    statusMessage =
      'Twilio Voice relay credentials and HTTPS webhook base URL are configured. Point your Twilio number webhook to the URLs below and verify with a test call before relying on it for SIM forwarding.';
  } else if (cfg.provider === 'twilio') {
    const missing: string[] = [];
    if (!hasAccountSid) missing.push('TWILIO_ACCOUNT_SID');
    if (!hasAuthToken) missing.push('TWILIO_AUTH_TOKEN');
    if (!hasPhoneNumber) missing.push('TWILIO_PHONE_NUMBER (E.164)');
    if (!hasWebhookBaseUrl) missing.push('TELEPHONY_WEBHOOK_BASE_URL (public HTTPS, non-preview)');
    statusMessage = `Twilio Voice relay is partially configured. Missing: ${missing.join(', ')}.`;
  } else {
    statusMessage =
      'Cloud telephony relay is not configured yet. Direct SIM call audio is blocked by Android 10–15 OS restrictions; configure Twilio Programmable Voice credentials on your deployed HTTPS backend to enable real two-way AI voice via conditional SIM call forwarding.';
  }

  return {
    configured,
    provider: cfg.provider,
    hasAccountSid,
    hasAuthToken,
    hasPhoneNumber,
    hasWebhookBaseUrl,
    hasUserForwardingNumber: cfg.userForwardingNumber.length > 0,
    maskedPhoneNumber: maskPhoneNumber(cfg.phoneNumber),
    supportsBidirectionalAudio: configured,
    supportsHumanHandoff: configured && cfg.userForwardingNumber.length > 0,
    webhookUrls,
    forwardingCodes,
    requiredEnvVars: REQUIRED_TELEPHONY_ENV_VARS,
    estimatedCostNote:
      'Requires an active Twilio (or compatible SIP) phone number (~$1–$2+/month depending on country) plus per-minute voice charges (~$0.0085–$0.04+/min depending on region), carrier forwarding fees if any, and your permanent HTTPS server + Gemini API usage.',
    statusMessage,
  };
}

/**
 * Verifies Twilio's X-Twilio-Signature header using HMAC-SHA1 and constant-time comparison.
 * See: https://www.twilio.com/docs/usage/security#validating-requests
 */
export function verifyTwilioSignature(params: {
  authToken: string;
  signatureHeader: string | undefined;
  fullUrl: string;
  postParams: Record<string, string>;
}): boolean {
  const { authToken, signatureHeader, fullUrl, postParams } = params;
  if (!authToken || !signatureHeader || !fullUrl) return false;

  const sortedKeys = Object.keys(postParams).sort();
  let data = fullUrl;
  for (const key of sortedKeys) {
    data += key + (postParams[key] ?? '');
  }

  const expected = crypto.createHmac('sha1', authToken).update(data, 'utf8').digest('base64');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function isHandoffRequest(utterance: string): boolean {
  const text = utterance.toLowerCase();
  return (
    /\b(talk to|speak (to|with)|connect me to|transfer to|call)\s+((the|a|an)\s+)?(owner|human|person|user|him|her)\b/.test(text) ||
    /\b(human please|real person|transfer call|emergency)\b/.test(text) ||
    /மனிதருடன்|உரிமையாளரிடம்|நேரடியாக பேச/.test(utterance) ||
    /owner kooda|direct-?ah? pesanum|human kooda/.test(text)
  );
}

export function isGoodbyeUtterance(utterance: string): boolean {
  const text = utterance.toLowerCase().trim();
  return (
    /\b(bye|goodbye|thank you so much|thanks,? bye|that's all|nothing else|hang up|end call)\b/.test(text) ||
    /நன்றி|போய் வருகிறேன்/.test(utterance) ||
    /\b(nandri|ok bye|seri bye)\b/.test(text)
  );
}

function getSpeechLocale(language: Exclude<LanguageMode, 'auto'>): { voice: string; gatherLang: string } {
  if (language === 'tamil') {
    return { voice: 'Polly.Aditi', gatherLang: 'ta-IN' };
  }
  return { voice: 'Polly.Aditi', gatherLang: 'en-IN' };
}

export function buildUnconfiguredTwiml(message?: string): string {
  const safeMsg = escapeXml(
    message ||
      'MAX AI Call Assistant relay is not configured yet on this server. Please try calling again later.',
  );
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="Polly.Aditi">${safeMsg}</Say><Hangup/></Response>`;
}

export function buildIncomingCallTwiml(params: {
  gatherActionUrl: string;
  ownerName: string;
  language: Exclude<LanguageMode, 'auto'>;
  customIntro?: string;
}): string {
  const intro = ensureAiDisclosure(params.customIntro || '', params.ownerName, params.language);
  const { voice, gatherLang } = getSpeechLocale(params.language);
  const safeAction = escapeXml(params.gatherActionUrl);
  const safeIntro = escapeXml(intro);
  const safeFallback = escapeXml('I did not hear anything. Goodbye.');

  // Strictly NO <Record> tag — zero call recording or audio storage
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<Response>` +
    `<Gather input="speech" speechTimeout="auto" timeout="6" language="${gatherLang}" action="${safeAction}" method="POST">` +
    `<Say voice="${voice}" language="${gatherLang}">${safeIntro}</Say>` +
    `</Gather>` +
    `<Say voice="${voice}" language="${gatherLang}">${safeFallback}</Say>` +
    `<Hangup/>` +
    `</Response>`
  );
}

export function buildReplyTwiml(params: {
  replyText: string;
  gatherActionUrl: string;
  language: Exclude<LanguageMode, 'auto'>;
  endAfterReply?: boolean;
  handoffToNumber?: string;
}): string {
  const { voice, gatherLang } = getSpeechLocale(params.language);
  const safeReply = escapeXml(params.replyText.slice(0, 600));

  if (params.handoffToNumber && E164_PATTERN.test(params.handoffToNumber)) {
    const safeTarget = escapeXml(params.handoffToNumber);
    return (
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<Response>` +
      `<Say voice="${voice}" language="${gatherLang}">${safeReply}</Say>` +
      `<Dial timeout="25">${safeTarget}</Dial>` +
      `<Hangup/>` +
      `</Response>`
    );
  }

  if (params.endAfterReply) {
    return (
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<Response>` +
      `<Say voice="${voice}" language="${gatherLang}">${safeReply}</Say>` +
      `<Hangup/>` +
      `</Response>`
    );
  }

  const safeAction = escapeXml(params.gatherActionUrl);
  const safeSilence = escapeXml('Thank you for calling. Goodbye.');
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<Response>` +
    `<Gather input="speech" speechTimeout="auto" timeout="6" language="${gatherLang}" action="${safeAction}" method="POST">` +
    `<Say voice="${voice}" language="${gatherLang}">${safeReply}</Say>` +
    `</Gather>` +
    `<Say voice="${voice}" language="${gatherLang}">${safeSilence}</Say>` +
    `<Hangup/>` +
    `</Response>`
  );
}

/**
 * Ephemeral in-memory transcript state for active forwarded calls ONLY.
 * Strictly zero audio is stored, and every session expires automatically on hangup or TTL.
 */
export class TelephonySessionStore {
  private readonly sessions = new Map<string, RelayCallSession>();

  private prune(now: number): void {
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.startedAt > SESSION_TTL_MS) {
        this.sessions.delete(id);
      }
    }
    while (this.sessions.size > MAX_ACTIVE_SESSIONS) {
      const oldestKey = this.sessions.keys().next().value;
      if (!oldestKey) break;
      this.sessions.delete(oldestKey);
    }
  }

  public startOrGet(params: {
    callSid: string;
    from: string;
    language: Exclude<LanguageMode, 'auto'>;
  }): RelayCallSession {
    const now = Date.now();
    this.prune(now);
    const id = params.callSid.trim().slice(0, 128);
    const existing = this.sessions.get(id);
    if (existing) return existing;
    const created: RelayCallSession = {
      callSid: id,
      from: params.from.trim().slice(0, 48) || 'Unknown Caller',
      language: params.language,
      startedAt: now,
      turns: [],
    };
    this.sessions.set(id, created);
    return created;
  }

  public appendTurn(callSid: string, speaker: 'max' | 'caller', text: string): void {
    const session = this.sessions.get(callSid.trim());
    if (!session) return;
    const clean = text.trim().slice(0, 600);
    if (!clean) return;
    session.turns.push({ speaker, text: clean, timestamp: Date.now() });
    if (session.turns.length > 20) {
      session.turns = session.turns.slice(-20);
    }
  }

  public getTurns(callSid: string): RelayCallTurn[] {
    return this.sessions.get(callSid.trim())?.turns ?? [];
  }

  public delete(callSid: string): void {
    this.sessions.delete(callSid.trim());
  }

  public getActiveCount(): number {
    this.prune(Date.now());
    return this.sessions.size;
  }
}

export const telephonySessionStore = new TelephonySessionStore();
