import type { LanguageMode } from './robot';

export type CallAssistantMode = 'permission_required';

export type CallSessionOrigin = 'android_native_call' | 'local_voice_test';

export type IncomingCallSource =
  | 'android_in_call_service'
  | 'android_call_screening'
  | 'android_notification';

export type NativePermissionStatus =
  | 'granted'
  | 'denied'
  | 'not_requested'
  | 'unavailable_in_web';

export type CallSessionPhase =
  | 'idle'
  | 'permission_pending'
  | 'declined'
  | 'introducing'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'user_taken_over'
  | 'stopped'
  | 'summarizing'
  | 'completed';

export interface CallAssistantSettings {
  enabled: boolean;
  /** Default and enforced mode: MAX must never answer without explicit user permission. */
  mode: CallAssistantMode;
  userDisplayName: string;
  languageMode: LanguageMode;
  customIntroScript: string;
  /** Locked ON: MAX must always tell callers they are speaking with an AI assistant. */
  disclosureEnforced: true;
  /** Explicit consent required before generating any post-call summary. */
  summaryConsent: boolean;
  /** Explicit opt-in required before saving summaries to localStorage. */
  saveSummariesLocally: boolean;
  /** Locked OFF: secret recording or raw audio storage is strictly disabled. */
  audioRecordingAllowed: false;
  allowFollowUpMessage: boolean;
}

export interface IncomingCallEvent {
  callId: string;
  callerName?: string;
  callerNumber?: string;
  source: IncomingCallSource;
  detectedAt: number;
  hasAudioBridge: boolean;
}

export interface AndroidPermissionItem {
  id: string;
  name: string;
  androidConstant: string;
  purpose: string;
  requiredFor: string;
  status: NativePermissionStatus;
}

export interface CallBridgeCapabilities {
  isConnected: boolean;
  platform: 'android_native' | 'web_browser';
  bridgeVersion?: string;
  androidApiLevel?: number;
  deviceModel?: string;
  hasTelephonyHardware?: boolean;
  dialerRoleHeld?: boolean;
  callScreeningRoleHeld?: boolean;
  audioRestrictionNote?: string;
  supportsInCallAudio: boolean;
  supportsCallScreening: boolean;
  supportsAnswerControl: boolean;
  supportsCallerId: boolean;
  permissions: AndroidPermissionItem[];
  statusNote: string;
}

export interface CallConversationTurn {
  id: string;
  speaker: 'max' | 'caller' | 'user';
  text: string;
  timestamp: number;
  isDisclosure?: boolean;
}

export interface CallSummaryRecord {
  id: string;
  origin: CallSessionOrigin;
  callerLabel: string;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  language: Exclude<LanguageMode, 'auto'>;
  summary: string;
  actionItems: string[];
  outcome: 'completed' | 'user_taken_over' | 'stopped';
  consentConfirmedAt: number;
  /** Always false: zero raw call audio is ever recorded or stored. */
  audioStored: false;
}

export interface CallSummaryApiResponse {
  summary: string;
  actionItems: string[];
  source: 'gemini' | 'backup' | 'local';
  model?: string;
}

export interface TelephonyStatusResponse {
  relay: {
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
  };
  ai: {
    primaryConfigured: boolean;
    backupConfigured: boolean;
    activeBrain: string;
    available: boolean;
  };
  activeRelayCalls: number;
  checkedAt: number;
}

/**
 * Clean contract to be implemented by an Android native host (e.g., Kotlin
 * WebView JavascriptInterface or Capacitor plugin backed by CallScreeningService
 * / InCallService). Standard web browsers do not implement this bridge.
 */
export interface MaxNativeCallBridge {
  version: string;
  getCapabilities: () => Partial<Omit<CallBridgeCapabilities, 'isConnected' | 'platform' | 'permissions'>> & {
    permissions?: Record<string, NativePermissionStatus>;
  };
  answerCall: (callId: string) => Promise<{ ok: boolean; error?: string }>;
  declineCall: (callId: string) => Promise<{ ok: boolean; error?: string }>;
  endCall: (callId: string) => Promise<{ ok: boolean; error?: string }>;
  handoffToUser: (callId: string) => Promise<{ ok: boolean; error?: string }>;
  requestPermission?: (androidConstant: string) => Promise<NativePermissionStatus>;
  requestRole?: (roleType: 'dialer' | 'call_screening') => Promise<boolean>;
  getPendingIncomingCall?: () => unknown;
  openAppSettings?: () => void;
  subscribeIncomingCall: (handler: (rawEvent: unknown) => void) => () => void;
  subscribeCallEnded?: (handler: (callId: string) => void) => () => void;
}

declare global {
  interface Window {
    MAXCallAssistantBridge?: MaxNativeCallBridge;
  }
}
