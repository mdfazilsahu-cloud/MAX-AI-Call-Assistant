import type {
  AndroidPermissionItem,
  CallAssistantSettings,
  CallBridgeCapabilities,
  CallConversationTurn,
  CallSessionOrigin,
  CallSummaryRecord,
  IncomingCallEvent,
  IncomingCallSource,
  MaxNativeCallBridge,
  NativePermissionStatus,
} from '../types/callAssistant';
import type { LanguageMode } from '../types/robot';

export const CALL_ASSISTANT_SETTINGS_KEY = 'max_ai_call_assistant_settings_v1';
export const CALL_ASSISTANT_SUMMARIES_KEY = 'max_ai_call_assistant_summaries_v1';
const MAX_SAVED_SUMMARIES = 30;

export const DEFAULT_CALL_ASSISTANT_SETTINGS: CallAssistantSettings = {
  enabled: false,
  mode: 'permission_required',
  userDisplayName: '',
  languageMode: 'auto',
  customIntroScript: '',
  disclosureEnforced: true,
  summaryConsent: false,
  saveSummariesLocally: false,
  audioRecordingAllowed: false,
  allowFollowUpMessage: true,
};

export interface NativeRequirementSpec {
  id: string;
  component: string;
  layer: 'Android Native Service' | 'Android Role' | 'Backend Relay' | 'Web App (Included)';
  purpose: string;
  implemented: boolean;
}

export const NATIVE_INTEGRATION_REQUIREMENTS: NativeRequirementSpec[] = [
  {
    id: 'web-ui',
    component: 'Settings, Permission Screen, AI Disclosure, Voice Flow & Consent Logic',
    layer: 'Web App (Included)',
    purpose: 'User controls, explicit permission gate, live AI disclosure, speech I/O, and consented summaries.',
    implemented: true,
  },
  {
    id: 'screening-service',
    component: 'CallScreeningService (android/ MaxCallScreeningService.kt)',
    layer: 'Android Native Service',
    purpose: 'Detects incoming SIM calls with high-priority background alerts. Rebuild APK in GitHub Actions and verify on a physical Android phone.',
    implemented: false,
  },
  {
    id: 'in-call-service',
    component: 'InCallService (android/ MaxInCallService.kt)',
    layer: 'Android Native Service',
    purpose: 'Tracks incoming calls with foreground phoneCall notification and permission-gated answer/decline/handoff. Rebuild and test on a physical Android phone.',
    implemented: false,
  },
  {
    id: 'default-dialer-role',
    component: 'ROLE_DIALER / ROLE_CALL_SCREENING (AndroidRoleAndPermissionHelper.kt)',
    layer: 'Android Role',
    purpose: 'Required by Android 10+ to manage calls. User must explicitly grant role inside Android settings.',
    implemented: false,
  },
  {
    id: 'telephony-relay',
    component: 'Twilio Voice / SIP Webhook Relay (server/telephonyRelay.ts)',
    layer: 'Backend Relay',
    purpose: 'Server-side HMAC-verified TwiML relay for real bidirectional AI voice on forwarded SIM calls. Requires Twilio credentials & permanent HTTPS host to activate.',
    implemented: true,
  },
];

export const BASE_ANDROID_PERMISSIONS: Omit<AndroidPermissionItem, 'status'>[] = [
  {
    id: 'read_phone_state',
    name: 'Read Phone State',
    androidConstant: 'android.permission.READ_PHONE_STATE',
    purpose: 'Detects incoming call ring state changes on the device.',
    requiredFor: 'Incoming call detection',
  },
  {
    id: 'read_call_log',
    name: 'Read Call Log (Optional)',
    androidConstant: 'android.permission.READ_CALL_LOG',
    purpose: 'Reads incoming caller phone number when permitted by Android.',
    requiredFor: 'Caller identification',
  },
  {
    id: 'answer_phone_calls',
    name: 'Answer Phone Calls',
    androidConstant: 'android.permission.ANSWER_PHONE_CALLS',
    purpose: 'Executes answer only after the user taps "Allow MAX to Answer".',
    requiredFor: 'Permission-gated call answering',
  },
  {
    id: 'record_audio',
    name: 'Microphone Access',
    androidConstant: 'android.permission.RECORD_AUDIO',
    purpose: 'Real-time speech recognition during active sessions (never saved or secretly recorded).',
    requiredFor: 'Live voice conversation',
  },
  {
    id: 'modify_audio_settings',
    name: 'Audio Routing Control',
    androidConstant: 'android.permission.MODIFY_AUDIO_SETTINGS',
    purpose: 'Manages speakerphone / Bluetooth / call audio handoff when the user takes over.',
    requiredFor: 'Instant user takeover',
  },
  {
    id: 'post_notifications',
    name: 'Notifications',
    androidConstant: 'android.permission.POST_NOTIFICATIONS',
    purpose: 'Shows high-priority permission prompt notifications for incoming calls.',
    requiredFor: 'Permission screen alert',
  },
];

const VALID_SOURCES = new Set<IncomingCallSource>([
  'android_in_call_service',
  'android_call_screening',
  'android_notification',
]);

const VALID_PERM_STATUSES = new Set<NativePermissionStatus>([
  'granted',
  'denied',
  'not_requested',
  'unavailable_in_web',
]);

/**
 * Resolves the safe, non-auto-answering permission gate.
 * MAX MUST NEVER answer a call unless enabled, in permission_required mode,
 * AND explicit user permission has been granted for that specific call.
 */
export function canAnswerCall(
  settings: CallAssistantSettings,
  explicitUserPermissionGranted: boolean,
): boolean {
  if (!settings.enabled) return false;
  if (settings.mode !== 'permission_required') return false;
  return explicitUserPermissionGranted === true;
}

export function shouldGenerateCallSummary(
  settings: CallAssistantSettings,
  callSpecificConsent: boolean,
): boolean {
  return Boolean(settings.summaryConsent || callSpecificConsent);
}

export function shouldPersistCallSummary(
  settings: CallAssistantSettings,
  callSpecificSaveConsent: boolean,
): boolean {
  return Boolean(settings.saveSummariesLocally && callSpecificSaveConsent);
}

export function buildDefaultIntroScript(
  userDisplayName: string,
  language: Exclude<LanguageMode, 'auto'> = 'english',
): string {
  const owner = userDisplayName.trim();
  if (language === 'tamil') {
    const target = owner ? `${owner} அவர்களின்` : 'என் பயனரின்';
    return `வணக்கம்! நீங்கள் ${target} AI உதவியாளரான MAX உடன் பேசுகிறீர்கள். நீங்கள் ஒரு AI உதவியாளருடன் பேசுகிறீர்கள் என்பதைத் தெரிவித்துக் கொள்கிறேன். என்ன செய்தி தெரிவிக்க விரும்புகிறீர்கள்?`;
  }
  if (language === 'tanglish') {
    const target = owner ? `${owner}-oda` : 'en user-oda';
    return `Vanakkam! Neenga ${target} AI assistant MAX kooda pesuringa. Ithu oru AI assistant nu clear-ah solliduren. Enna message sollanum?`;
  }
  const target = owner ? `${owner}'s` : 'my user’s';
  return `Hello! You are speaking with MAX, ${target} AI assistant. I am an AI assistant answering with permission. How can I help or what message would you like me to pass along?`;
}

export function hasAiDisclosureText(text: string): boolean {
  const normalized = text.toLowerCase();
  return (
    /\bai\b/.test(normalized) ||
    /artificial intelligence/.test(normalized) ||
    /செயற்கை நுண்ணறிவு/.test(normalized) ||
    /எ\.ஐ/.test(normalized) ||
    /ai assistant/.test(normalized) ||
    /ai உதவியாளர்/.test(normalized)
  );
}

export function ensureAiDisclosure(
  customScript: string,
  userDisplayName: string,
  language: Exclude<LanguageMode, 'auto'> = 'english',
): string {
  const trimmed = customScript.trim();
  if (!trimmed) {
    return buildDefaultIntroScript(userDisplayName, language);
  }
  if (hasAiDisclosureText(trimmed)) {
    return trimmed;
  }
  if (language === 'tamil') {
    return `வணக்கம்! நீங்கள் ஒரு AI உதவியாளரான MAX உடன் பேசுகிறீர்கள். ${trimmed}`;
  }
  if (language === 'tanglish') {
    return `Vanakkam! Neenga AI assistant MAX kooda pesuringa. ${trimmed}`;
  }
  return `Hello, you are speaking with MAX, an AI assistant. ${trimmed}`;
}

export function sanitizeIncomingCallEvent(raw: unknown): IncomingCallEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const callId = typeof obj.callId === 'string' ? obj.callId.trim().slice(0, 128) : '';
  if (!callId) return null;

  const rawSource = typeof obj.source === 'string' ? obj.source : '';
  const source: IncomingCallSource = VALID_SOURCES.has(rawSource as IncomingCallSource)
    ? (rawSource as IncomingCallSource)
    : 'android_notification';

  const callerName =
    typeof obj.callerName === 'string' && obj.callerName.trim()
      ? obj.callerName.trim().slice(0, 120)
      : undefined;
  const callerNumber =
    typeof obj.callerNumber === 'string' && obj.callerNumber.trim()
      ? obj.callerNumber.trim().slice(0, 48)
      : undefined;
  const detectedAt =
    typeof obj.detectedAt === 'number' && Number.isFinite(obj.detectedAt)
      ? obj.detectedAt
      : Date.now();

  return {
    callId,
    ...(callerName ? { callerName } : {}),
    ...(callerNumber ? { callerNumber } : {}),
    source,
    detectedAt,
    hasAudioBridge: Boolean(obj.hasAudioBridge),
  };
}

export function formatCallerLabel(event: Pick<IncomingCallEvent, 'callerName' | 'callerNumber'> | null): string {
  if (!event) return 'Unknown Caller';
  if (event.callerName && event.callerNumber) {
    return `${event.callerName} (${event.callerNumber})`;
  }
  return event.callerName || event.callerNumber || 'Unknown Caller (not provided by Android)';
}

export function getNativeCallBridge(): MaxNativeCallBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = window.MAXCallAssistantBridge;
  if (!candidate || typeof candidate !== 'object') return null;
  if (
    typeof candidate.getCapabilities !== 'function' ||
    typeof candidate.answerCall !== 'function' ||
    typeof candidate.declineCall !== 'function' ||
    typeof candidate.endCall !== 'function' ||
    typeof candidate.handoffToUser !== 'function' ||
    typeof candidate.subscribeIncomingCall !== 'function'
  ) {
    return null;
  }
  return candidate;
}

export function detectCallBridgeCapabilities(
  bridge: MaxNativeCallBridge | null = getNativeCallBridge(),
): CallBridgeCapabilities {
  if (!bridge) {
    return {
      isConnected: false,
      platform: 'web_browser',
      supportsInCallAudio: false,
      supportsCallScreening: false,
      supportsAnswerControl: false,
      supportsCallerId: false,
      permissions: BASE_ANDROID_PERMISSIONS.map((p) => ({
        ...p,
        status: 'unavailable_in_web',
      })),
      statusNote:
        'No Android native telephony bridge is attached in this browser. Cellular incoming call detection and call answering require an Android native wrapper implementing CallScreeningService / InCallService.',
    };
  }

  let reported: ReturnType<MaxNativeCallBridge['getCapabilities']> = {};
  try {
    reported = bridge.getCapabilities() || {};
  } catch {
    reported = {};
  }

  const permMap = reported.permissions || {};
  const permissions: AndroidPermissionItem[] = BASE_ANDROID_PERMISSIONS.map((p) => {
    const raw = permMap[p.androidConstant] ?? permMap[p.id];
    const status: NativePermissionStatus = VALID_PERM_STATUSES.has(raw as NativePermissionStatus)
      ? (raw as NativePermissionStatus)
      : 'not_requested';
    return { ...p, status };
  });

  return {
    isConnected: true,
    platform: 'android_native',
    bridgeVersion: typeof bridge.version === 'string' ? bridge.version : 'unknown',
    ...(typeof reported.androidApiLevel === 'number'
      ? { androidApiLevel: reported.androidApiLevel }
      : {}),
    ...(typeof reported.deviceModel === 'string' ? { deviceModel: reported.deviceModel } : {}),
    hasTelephonyHardware: Boolean(reported.hasTelephonyHardware),
    dialerRoleHeld: Boolean(reported.dialerRoleHeld),
    callScreeningRoleHeld: Boolean(reported.callScreeningRoleHeld),
    ...(typeof reported.audioRestrictionNote === 'string'
      ? { audioRestrictionNote: reported.audioRestrictionNote }
      : {}),
    supportsInCallAudio: Boolean(reported.supportsInCallAudio),
    supportsCallScreening: Boolean(reported.supportsCallScreening),
    supportsAnswerControl: Boolean(reported.supportsAnswerControl),
    supportsCallerId: Boolean(reported.supportsCallerId),
    permissions,
    statusNote: `Android native telephony bridge connected (v${bridge.version || 'unknown'}). Permission Mode remains strictly enforced.`,
  };
}

/**
 * Prevents duplicate answer/decline bridge invocations for the same callId
 * (e.g., from rapid double-taps on mobile).
 */
export class CallActionGuard {
  private readonly answered = new Set<string>();
  private readonly declined = new Set<string>();

  public tryClaimAnswer(callId: string): boolean {
    const id = callId.trim();
    if (!id || this.answered.has(id) || this.declined.has(id)) return false;
    this.answered.add(id);
    return true;
  }

  public tryClaimDecline(callId: string): boolean {
    const id = callId.trim();
    if (!id || this.declined.has(id) || this.answered.has(id)) return false;
    this.declined.add(id);
    return true;
  }

  public release(callId: string): void {
    const id = callId.trim();
    this.answered.delete(id);
    this.declined.delete(id);
  }
}

export function buildLocalCallSummary(
  turns: CallConversationTurn[],
  meta: {
    origin: CallSessionOrigin;
    callerLabel: string;
    startedAt: number;
    endedAt: number;
    language: Exclude<LanguageMode, 'auto'>;
    outcome: 'completed' | 'user_taken_over' | 'stopped';
  },
): CallSummaryRecord {
  const callerTurns = turns.filter((t) => t.speaker === 'caller' || t.speaker === 'user');
  const durationSeconds = Math.max(0, Math.round((meta.endedAt - meta.startedAt) / 1000));

  let summary: string;
  const actionItems: string[] = [];

  if (callerTurns.length === 0) {
    summary =
      meta.outcome === 'user_taken_over'
        ? 'MAX introduced itself as an AI assistant, and you took over before any message was left.'
        : 'MAX introduced itself as an AI assistant. No spoken message was captured before ending.';
  } else {
    const snippets = callerTurns
      .map((t) => t.text.trim())
      .filter(Boolean)
      .slice(0, 4)
      .map((t) => (t.length > 140 ? `${t.slice(0, 137)}...` : t));
    summary = `Caller spoke ${callerTurns.length} time${callerTurns.length === 1 ? '' : 's'}. Main points: ${snippets.join(' | ')}`;
    if (snippets.length > 0) {
      actionItems.push(`Review message from ${meta.callerLabel}`);
    }
    if (meta.outcome === 'user_taken_over') {
      actionItems.push('Session handed over to you directly');
    }
  }

  return {
    id: `call-sum-${meta.endedAt}-${Math.random().toString(36).slice(2, 7)}`,
    origin: meta.origin,
    callerLabel: meta.callerLabel,
    startedAt: meta.startedAt,
    endedAt: meta.endedAt,
    durationSeconds,
    language: meta.language,
    summary,
    actionItems,
    outcome: meta.outcome,
    consentConfirmedAt: Date.now(),
    audioStored: false,
  };
}

export function normalizeLoadedCallAssistantSettings(raw: unknown): CallAssistantSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CALL_ASSISTANT_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const validLang = new Set<LanguageMode>(['auto', 'english', 'tamil', 'tanglish']);
  const languageMode: LanguageMode =
    typeof obj.languageMode === 'string' && validLang.has(obj.languageMode as LanguageMode)
      ? (obj.languageMode as LanguageMode)
      : 'auto';

  return {
    enabled: Boolean(obj.enabled),
    // Enforced invariants: permission_required, disclosure ON, audio recording OFF
    mode: 'permission_required',
    userDisplayName:
      typeof obj.userDisplayName === 'string' ? obj.userDisplayName.slice(0, 60) : '',
    languageMode,
    customIntroScript:
      typeof obj.customIntroScript === 'string' ? obj.customIntroScript.slice(0, 500) : '',
    disclosureEnforced: true,
    summaryConsent: Boolean(obj.summaryConsent),
    saveSummariesLocally: Boolean(obj.saveSummariesLocally),
    audioRecordingAllowed: false,
    allowFollowUpMessage: obj.allowFollowUpMessage !== false,
  };
}

export function loadCallAssistantSettings(): CallAssistantSettings {
  try {
    const raw = window.localStorage.getItem(CALL_ASSISTANT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_CALL_ASSISTANT_SETTINGS };
    return normalizeLoadedCallAssistantSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CALL_ASSISTANT_SETTINGS };
  }
}

export function saveCallAssistantSettings(settings: CallAssistantSettings): boolean {
  try {
    const safe = normalizeLoadedCallAssistantSettings(settings);
    window.localStorage.setItem(CALL_ASSISTANT_SETTINGS_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

export function loadCallSummaries(): CallSummaryRecord[] {
  try {
    const raw = window.localStorage.getItem(CALL_ASSISTANT_SUMMARIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is CallSummaryRecord => {
        return (
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.summary === 'string'
        );
      })
      .map((item) => ({
        ...item,
        audioStored: false as const,
      }))
      .slice(0, MAX_SAVED_SUMMARIES);
  } catch {
    return [];
  }
}

export function saveCallSummaries(records: CallSummaryRecord[]): boolean {
  try {
    const sanitized = records.slice(0, MAX_SAVED_SUMMARIES).map((r) => ({
      ...r,
      audioStored: false as const,
    }));
    window.localStorage.setItem(CALL_ASSISTANT_SUMMARIES_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

export function clearCallSummaries(): boolean {
  try {
    window.localStorage.removeItem(CALL_ASSISTANT_SUMMARIES_KEY);
    return true;
  } catch {
    return false;
  }
}

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
