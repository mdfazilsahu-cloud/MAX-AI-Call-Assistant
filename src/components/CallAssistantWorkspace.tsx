import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Lock,
  Mic,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { fetchTelephonyStatus } from '../services/callAssistantApi';
import {
  NATIVE_INTEGRATION_REQUIREMENTS,
  buildDefaultIntroScript,
  clearCallSummaries,
  formatCallDuration,
  getNativeCallBridge,
  hasAiDisclosureText,
} from '../services/callAssistantUtils';
import type {
  CallAssistantSettings,
  CallBridgeCapabilities,
  CallSummaryRecord,
  IncomingCallEvent,
  TelephonyStatusResponse,
} from '../types/callAssistant';
import type { LanguageMode, PersonalityMode } from '../types/robot';
import { CallAssistantSessionPanel } from './CallAssistantSessionPanel';

type CallAssistantTab = 'settings' | 'android' | 'relay' | 'voice_test' | 'summaries';

interface CallAssistantWorkspaceProps {
  open: boolean;
  settings: CallAssistantSettings;
  bridgeCapabilities: CallBridgeCapabilities;
  summaries: CallSummaryRecord[];
  activeNativeCall: IncomingCallEvent | null;
  personalityMode: PersonalityMode;
  isSpeaking: boolean;
  onUpdateSettings: (next: CallAssistantSettings) => void;
  onSaveSummary: (record: CallSummaryRecord, persist: boolean) => void;
  onDeleteSummary: (id: string) => void;
  onClearAllSummaries: () => void;
  onSpeakText: (
    text: string,
    lang: Exclude<LanguageMode, 'auto'>,
    options?: { onEnded?: () => void },
  ) => void;
  onStopSpeaking: () => void;
  onHandoffNativeCall: () => Promise<void>;
  onEndNativeCall: () => Promise<void>;
  onCloseNativeSession: () => void;
  onRefreshCapabilities?: () => void;
  onClose: () => void;
}

const PERM_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  granted: {
    label: 'Granted',
    cls: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200',
  },
  denied: {
    label: 'Denied',
    cls: 'border-rose-400/45 bg-rose-500/15 text-rose-200',
  },
  not_requested: {
    label: 'Not Requested',
    cls: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
  },
  unavailable_in_web: {
    label: 'Requires Android Native',
    cls: 'border-slate-600/70 bg-slate-800/60 text-slate-300',
  },
};

export const CallAssistantWorkspace: React.FC<CallAssistantWorkspaceProps> = ({
  open,
  settings,
  bridgeCapabilities,
  summaries,
  activeNativeCall,
  personalityMode,
  isSpeaking,
  onUpdateSettings,
  onSaveSummary,
  onDeleteSummary,
  onClearAllSummaries,
  onSpeakText,
  onStopSpeaking,
  onHandoffNativeCall,
  onEndNativeCall,
  onCloseNativeSession,
  onRefreshCapabilities,
  onClose,
}) => {
  const [tab, setTab] = useState<CallAssistantTab>('settings');
  const [localVoiceTestActive, setLocalVoiceTestActive] = useState(false);
  const [telephonyStatus, setTelephonyStatus] = useState<TelephonyStatusResponse | null>(null);
  const [telephonyLoading, setTelephonyLoading] = useState(false);
  const [telephonyError, setTelephonyError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setTelephonyLoading(true);
    setTelephonyError(null);
    try {
      const next = await fetchTelephonyStatus();
      setTelephonyStatus(next);
    } catch (err) {
      setTelephonyError(err instanceof Error ? err.message : 'Unable to check server status.');
    } finally {
      setTelephonyLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadStatus();
  }, [open, loadStatus]);

  const handleCopy = (key: string, value: string) => {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1600);
    });
  };

  const grantedPermCount = useMemo(
    () => bridgeCapabilities.permissions.filter((p) => p.status === 'granted').length,
    [bridgeCapabilities.permissions],
  );
  const totalPermCount = bridgeCapabilities.permissions.length;

  const previewLang: Exclude<LanguageMode, 'auto'> =
    settings.languageMode === 'auto' ? 'english' : settings.languageMode;

  const introMissingDisclosure = useMemo(() => {
    const trimmed = settings.customIntroScript.trim();
    return trimmed.length > 0 && !hasAiDisclosureText(trimmed);
  }, [settings.customIntroScript]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#070B1A] text-slate-100 overflow-hidden"
      data-testid="call-assistant-workspace"
    >
      {/* Top Bar */}
      <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-violet-500/25 bg-[#0A0F24]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl border border-violet-400/45 bg-violet-600/20 flex items-center justify-center shrink-0">
            <PhoneCall className="w-5 h-5 text-violet-300" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              MAX AI Call Assistant
            </h2>
            <p className="text-[11px] text-violet-200/80 truncate">
              Permission Mode · Mandatory AI Disclosure · Zero Call Recording
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
              settings.enabled
                ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-600/70 bg-slate-800/70 text-slate-300'
            }`}
          >
            {settings.enabled ? 'Enabled · Permission Mode' : 'Disabled'}
          </span>
          <button
            type="button"
            onClick={() => {
              setLocalVoiceTestActive(false);
              onStopSpeaking();
              onClose();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-600/70 bg-[#141A3B] hover:bg-[#1E2654] text-xs font-semibold text-slate-100"
            data-testid="call-assistant-close"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="shrink-0 flex items-center gap-1.5 px-4 py-2 border-b border-violet-500/15 bg-[#090E22] overflow-x-auto">
        {(
          [
            { id: 'settings', label: 'Settings & Privacy' },
            { id: 'android', label: 'Android Integration' },
            { id: 'relay', label: 'Cloud Voice / SIP' },
            { id: 'voice_test', label: 'Voice & Disclosure Test' },
            { id: 'summaries', label: `Summaries (${summaries.length})` },
          ] as Array<{ id: CallAssistantTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === item.id
                ? 'border-violet-400/70 bg-violet-600/30 text-white'
                : 'border-transparent bg-transparent text-slate-300 hover:bg-[#131B3C]'
            }`}
            data-testid={`call-tab-${item.id}`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Scrollable Body */}
      <main className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-3xl mx-auto space-y-5">
          {/* 4-Pillar Honest Live Status Strip */}
          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            data-testid="call-status-strip"
          >
            <div className="rounded-xl border border-slate-700/70 bg-[#0B122B] p-3 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Permissions
              </div>
              <div
                className={`text-xs font-bold ${
                  !bridgeCapabilities.isConnected
                    ? 'text-slate-300'
                    : grantedPermCount === totalPermCount
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                }`}
              >
                {bridgeCapabilities.isConnected
                  ? `${grantedPermCount}/${totalPermCount} Granted`
                  : 'Web Browser'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/70 bg-[#0B122B] p-3 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Call Detection
              </div>
              <div
                className={`text-xs font-bold ${
                  bridgeCapabilities.dialerRoleHeld || bridgeCapabilities.callScreeningRoleHeld
                    ? 'text-emerald-300'
                    : bridgeCapabilities.isConnected
                      ? 'text-amber-300'
                      : 'text-slate-300'
                }`}
              >
                {bridgeCapabilities.dialerRoleHeld
                  ? 'InCallService Active'
                  : bridgeCapabilities.callScreeningRoleHeld
                    ? 'Screening Active'
                    : bridgeCapabilities.isConnected
                      ? 'Role Needed'
                      : 'Android Required'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/70 bg-[#0B122B] p-3 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Audio Connection
              </div>
              <div
                className={`text-xs font-bold ${
                  telephonyStatus?.relay.supportsBidirectionalAudio
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }`}
              >
                {telephonyStatus?.relay.supportsBidirectionalAudio
                  ? 'Twilio Relay Ready'
                  : 'Relay Not Configured'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/70 bg-[#0B122B] p-3 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                AI Availability
              </div>
              <div
                className={`text-xs font-bold ${
                  telephonyLoading
                    ? 'text-sky-300'
                    : telephonyStatus?.ai.available
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                }`}
              >
                {telephonyLoading
                  ? 'Checking…'
                  : telephonyStatus?.ai.primaryConfigured
                    ? 'Gemini Ready'
                    : telephonyStatus?.ai.backupConfigured
                      ? 'Backup Ready'
                      : 'Not Configured'}
              </div>
            </div>
          </div>
          {/* Active Android Native Call Session (only appears when real native bridge granted permission) */}
          {activeNativeCall && (
            <CallAssistantSessionPanel
              origin="android_native_call"
              callerLabel={
                activeNativeCall.callerName ||
                activeNativeCall.callerNumber ||
                'Unknown Caller (Android)'
              }
              hasAudioBridge={activeNativeCall.hasAudioBridge}
              settings={settings}
              personalityMode={personalityMode}
              isSpeaking={isSpeaking}
              onSpeakText={onSpeakText}
              onStopSpeaking={onStopSpeaking}
              onHandoffToUser={onHandoffNativeCall}
              onEndNativeCall={onEndNativeCall}
              onSummaryConfirmed={(rec, persist) => onSaveSummary(rec, persist)}
              onCloseSession={onCloseNativeSession}
            />
          )}

          {/* Honest Android Native Status Banner */}
          {!bridgeCapabilities.isConnected && (
            <div className="rounded-xl border border-amber-400/35 bg-[#1B1624] p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-amber-200">
                  Android Native Telephony Integration Not Connected
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {bridgeCapabilities.statusNote} This web app does not simulate cellular phone
                  answering or claim live phone-network control.
                </p>
              </div>
            </div>
          )}

          {/* TAB 1: SETTINGS & PRIVACY */}
          {tab === 'settings' && (
            <div className="space-y-4">
              {/* Enable/Disable Card */}
              <div className="rounded-2xl border border-violet-500/30 bg-[#0C122E] p-5 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-bold text-white">Enable MAX Call Assistant</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    When connected to a supported Android native integration, MAX asks your
                    permission before answering any incoming call.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.enabled}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      enabled: !settings.enabled,
                      mode: 'permission_required',
                    })
                  }
                  className={`relative w-14 h-8 rounded-full border transition-colors shrink-0 ${
                    settings.enabled
                      ? 'bg-violet-600 border-violet-300'
                      : 'bg-slate-800 border-slate-600'
                  }`}
                  data-testid="call-assistant-enable-toggle"
                >
                  <span
                    className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white transition-transform ${
                      settings.enabled ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Default Locked Permission Mode */}
              <div className="rounded-2xl border border-sky-400/30 bg-[#0B1432] p-5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-sky-300" />
                  <h3 className="text-sm font-bold text-white">
                    Permission Mode (Default &amp; Enforced)
                  </h3>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  MAX will <strong className="text-white">never</strong> answer an incoming call
                  without your explicit tap on <span className="text-violet-200">“Allow MAX to Answer”</span>.
                  Auto-answering is intentionally disabled for safety and caller privacy.
                </p>
              </div>

              {/* Introduction & AI Disclosure Script */}
              <div className="rounded-2xl border border-violet-500/30 bg-[#0C122E] p-5 space-y-4">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-white">
                    AI Identity &amp; Greeting Script
                  </h3>
                  <p className="text-xs text-slate-400">
                    MAX always introduces itself clearly as your AI assistant.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300">
                      Your Name (optional)
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      value={settings.userDisplayName}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, userDisplayName: e.target.value })
                      }
                      placeholder="e.g., Fazil"
                      className="w-full h-9 px-3 rounded-lg border border-violet-500/30 bg-[#080D24] text-xs text-white focus:outline-none focus:border-violet-400"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300">
                      Preferred Call Language
                    </span>
                    <select
                      value={settings.languageMode}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          languageMode: e.target.value as LanguageMode,
                        })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-violet-500/30 bg-[#080D24] text-xs text-white focus:outline-none focus:border-violet-400"
                    >
                      <option value="auto">Auto (EN / தமிழ் / Tanglish)</option>
                      <option value="english">English</option>
                      <option value="tamil">தமிழ் (Tamil)</option>
                      <option value="tanglish">Tanglish</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300">
                    Custom Greeting (optional — AI disclosure is enforced automatically)
                  </span>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={settings.customIntroScript}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, customIntroScript: e.target.value })
                    }
                    placeholder={buildDefaultIntroScript(settings.userDisplayName, previewLang)}
                    className="w-full p-3 rounded-lg border border-violet-500/30 bg-[#080D24] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                  />
                </label>

                {introMissingDisclosure && (
                  <div className="rounded-lg border border-amber-400/35 bg-amber-950/50 px-3 py-2 text-[11px] text-amber-100">
                    Your custom greeting does not explicitly mention that MAX is an AI assistant.
                    MAX will automatically prepend the AI disclosure before speaking your greeting.
                  </div>
                )}
              </div>

              {/* Privacy & Consent Controls */}
              <div className="rounded-2xl border border-emerald-400/25 bg-[#0A1726] p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-300" />
                  <h3 className="text-sm font-bold text-white">Privacy &amp; Consent Controls</h3>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/20 bg-[#0D2130] p-3">
                    <div>
                      <div className="font-semibold text-white">Mandatory AI Disclosure</div>
                      <div className="text-[11px] text-slate-300">
                        Always tells callers they are speaking with an AI assistant.
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-200 shrink-0">
                      ALWAYS ON
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-400/25 bg-[#1B1224] p-3">
                    <div>
                      <div className="font-semibold text-white">Call Audio Recording</div>
                      <div className="text-[11px] text-slate-300">
                        Secret recording and sensitive audio storage are strictly prohibited.
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-[10px] font-bold text-rose-200 shrink-0">
                      DISABLED
                    </span>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-xl border border-violet-500/25 bg-[#0E1534] p-3 cursor-pointer">
                    <div>
                      <div className="font-semibold text-white">Default Post-Call Summary Consent</div>
                      <div className="text-[11px] text-slate-300">
                        Pre-check consent for generating a short text summary after a call ends.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.summaryConsent}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, summaryConsent: e.target.checked })
                      }
                      className="w-4 h-4 accent-violet-500 shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 rounded-xl border border-violet-500/25 bg-[#0E1534] p-3 cursor-pointer">
                    <div>
                      <div className="font-semibold text-white">Save Summaries Locally (Opt-In)</div>
                      <div className="text-[11px] text-slate-300">
                        Store consented text summaries only inside this browser. Off by default.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.saveSummariesLocally}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          saveSummariesLocally: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-sky-500 shrink-0"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ANDROID NATIVE INTEGRATION */}
          {tab === 'android' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-sky-400/30 bg-[#0B1432] p-5 space-y-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-sky-300" />
                  <h3 className="text-sm font-bold text-white">
                    Native Bridge Status:{' '}
                    {bridgeCapabilities.isConnected ? 'Connected' : 'Not Connected (Web Browser)'}
                  </h3>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {bridgeCapabilities.statusNote}
                </p>

                {bridgeCapabilities.isConnected && (
                  <div className="pt-2 space-y-2 border-t border-sky-400/20 text-[11px] text-slate-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <div>
                        <span className="text-slate-400">Device: </span>
                        <span className="font-semibold text-white">
                          {bridgeCapabilities.deviceModel || 'Android Device'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Android API: </span>
                        <span className="font-semibold text-white">
                          {bridgeCapabilities.androidApiLevel ?? 'Unknown'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">ROLE_DIALER: </span>
                        <span className={bridgeCapabilities.dialerRoleHeld ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                          {bridgeCapabilities.dialerRoleHeld ? 'Granted' : 'Not Granted'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">ROLE_CALL_SCREENING: </span>
                        <span className={bridgeCapabilities.callScreeningRoleHeld ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                          {bridgeCapabilities.callScreeningRoleHeld ? 'Granted' : 'Not Granted'}
                        </span>
                      </div>
                    </div>

                    {bridgeCapabilities.audioRestrictionNote && (
                      <div className="rounded-lg border border-amber-400/30 bg-amber-950/40 px-3 py-2 text-amber-100">
                        {bridgeCapabilities.audioRestrictionNote}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void getNativeCallBridge()
                            ?.requestRole?.('call_screening')
                            .then(() => onRefreshCapabilities?.())
                        }
                        className="px-3 py-1.5 rounded-lg border border-sky-400/45 bg-sky-600/25 hover:bg-sky-600/40 text-xs font-semibold text-sky-100"
                      >
                        Request Call Screening Role
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void getNativeCallBridge()
                            ?.requestRole?.('dialer')
                            .then(() => onRefreshCapabilities?.())
                        }
                        className="px-3 py-1.5 rounded-lg border border-violet-400/45 bg-violet-600/25 hover:bg-violet-600/40 text-xs font-semibold text-violet-100"
                      >
                        Request Default Dialer Role
                      </button>
                      <button
                        type="button"
                        onClick={() => getNativeCallBridge()?.openAppSettings?.()}
                        className="px-3 py-1.5 rounded-lg border border-slate-600 bg-[#121B3D] hover:bg-[#1B2858] text-xs font-semibold text-slate-200"
                      >
                        Open App Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => onRefreshCapabilities?.()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-600 bg-[#121B3D] hover:bg-[#1B2858] text-xs font-semibold text-slate-200"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Refresh</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-violet-500/30 bg-[#0C122E] p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-violet-300" />
                  <h3 className="text-sm font-bold text-white">
                    Required Components for Real Cellular Call Integration
                  </h3>
                </div>
                <div className="space-y-2">
                  {NATIVE_INTEGRATION_REQUIREMENTS.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl border border-slate-700/70 bg-[#0A1026] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold text-white">{req.component}</div>
                        <div className="text-[11px] text-slate-400">{req.layer}</div>
                        <div className="text-[11px] text-slate-300">{req.purpose}</div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-md border text-[10px] font-bold whitespace-nowrap shrink-0 self-start sm:self-center ${
                          req.implemented
                            ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                            : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        {req.implemented ? 'Included' : 'Scaffolded / Unverified'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-violet-500/30 bg-[#0C122E] p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Required Android Permissions</h3>
                <div className="space-y-2">
                  {bridgeCapabilities.permissions.map((perm) => {
                    const badge = PERM_BADGE_MAP[perm.status] || PERM_BADGE_MAP.unavailable_in_web;
                    const canRequest =
                      bridgeCapabilities.isConnected &&
                      perm.status !== 'granted' &&
                      Boolean(getNativeCallBridge()?.requestPermission);
                    return (
                      <div
                        key={perm.id}
                        className="rounded-xl border border-slate-700/70 bg-[#0A1026] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-xs font-bold text-white">{perm.name}</div>
                          <div className="text-[10px] font-mono text-sky-300 truncate">
                            {perm.androidConstant}
                          </div>
                          <div className="text-[11px] text-slate-300">{perm.purpose}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                          {canRequest && (
                            <button
                              type="button"
                              onClick={() =>
                                void getNativeCallBridge()
                                  ?.requestPermission?.(perm.androidConstant)
                                  .then(() => onRefreshCapabilities?.())
                              }
                              className="px-2 py-0.5 rounded-md border border-sky-400/45 bg-sky-600/25 hover:bg-sky-600/40 text-[10px] font-semibold text-sky-100"
                            >
                              Request
                            </button>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2.5: CLOUD VOICE / SIP RELAY (TWILIO) */}
          {tab === 'relay' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-cyan-400/30 bg-[#0A152C] p-5 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Wifi className="w-5 h-5 text-cyan-300" />
                    <h3 className="text-sm font-bold text-white">
                      Twilio Programmable Voice / SIP Relay
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void loadStatus();
                      onRefreshCapabilities?.();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-400/40 bg-cyan-950/50 hover:bg-cyan-900/60 text-xs font-semibold text-cyan-100"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${telephonyLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh Status</span>
                  </button>
                </div>

                {telephonyError && (
                  <div className="rounded-lg border border-rose-400/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-100">
                    {telephonyError}
                  </div>
                )}

                <p className="text-xs text-slate-300 leading-relaxed">
                  {telephonyStatus?.relay.statusMessage ||
                    'Checking server-side Twilio Voice / SIP relay status…'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl border border-slate-700/70 bg-[#080F22] p-3 flex items-center justify-between">
                    <span className="text-slate-300">Provider Credentials</span>
                    <span className={telephonyStatus?.relay.hasAccountSid && telephonyStatus?.relay.hasAuthToken ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                      {telephonyStatus?.relay.hasAccountSid && telephonyStatus?.relay.hasAuthToken ? 'Set' : 'Missing'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-700/70 bg-[#080F22] p-3 flex items-center justify-between">
                    <span className="text-slate-300">Cloud Phone Number</span>
                    <span className={telephonyStatus?.relay.hasPhoneNumber ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                      {telephonyStatus?.relay.maskedPhoneNumber || 'Not Set'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-700/70 bg-[#080F22] p-3 flex items-center justify-between">
                    <span className="text-slate-300">Public HTTPS Webhook URL</span>
                    <span className={telephonyStatus?.relay.hasWebhookBaseUrl ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                      {telephonyStatus?.relay.hasWebhookBaseUrl ? 'Valid HTTPS' : 'Not Set'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-700/70 bg-[#080F22] p-3 flex items-center justify-between">
                    <span className="text-slate-300">Direct Human Handoff</span>
                    <span className={telephonyStatus?.relay.supportsHumanHandoff ? 'text-emerald-300 font-bold' : 'text-slate-400 font-bold'}>
                      {telephonyStatus?.relay.supportsHumanHandoff ? 'Enabled' : 'Optional / Off'}
                    </span>
                  </div>
                </div>
              </div>

              {telephonyStatus?.relay.webhookUrls && (
                <div className="rounded-2xl border border-violet-500/30 bg-[#0C122E] p-5 space-y-2.5">
                  <h4 className="text-xs font-bold text-white">
                    Twilio Console Webhook URLs (HTTP POST)
                  </h4>
                  {(
                    [
                      ['Incoming Voice Webhook', 'voice', telephonyStatus.relay.webhookUrls.incomingVoice],
                      ['Speech Gather Callback', 'gather', telephonyStatus.relay.webhookUrls.speechGather],
                      ['Call Status Callback', 'status', telephonyStatus.relay.webhookUrls.callStatus],
                    ] as const
                  ).map(([label, key, url]) => (
                    <div key={key} className="rounded-xl border border-slate-700/70 bg-[#070D20] p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-300">{label}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(key, url)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-600 text-[10px] text-slate-200 hover:bg-slate-800"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{copiedKey === key ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <div className="text-[11px] font-mono text-cyan-200 break-all">{url}</div>
                    </div>
                  ))}
                </div>
              )}

              {telephonyStatus?.relay.forwardingCodes && (
                <div className="rounded-2xl border border-emerald-400/25 bg-[#0A1726] p-5 space-y-2.5">
                  <h4 className="text-xs font-bold text-white">
                    Optional Conditional SIM Call Forwarding Codes
                  </h4>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Dial these standard GSM codes from your phone app only if you want missed or
                    busy normal SIM calls forwarded to your Twilio AI number. Carrier fees may apply.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="rounded-lg border border-slate-700/70 bg-[#070D20] px-3 py-2 text-emerald-200">
                      No Answer: {telephonyStatus.relay.forwardingCodes.noAnswer}
                    </div>
                    <div className="rounded-lg border border-slate-700/70 bg-[#070D20] px-3 py-2 text-emerald-200">
                      Busy: {telephonyStatus.relay.forwardingCodes.busy}
                    </div>
                    <div className="rounded-lg border border-slate-700/70 bg-[#070D20] px-3 py-2 text-emerald-200">
                      Unreachable: {telephonyStatus.relay.forwardingCodes.unreachable}
                    </div>
                    <div className="rounded-lg border border-rose-500/35 bg-[#1B1020] px-3 py-2 text-rose-200">
                      Cancel All: {telephonyStatus.relay.forwardingCodes.cancelAll}
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-amber-400/30 bg-[#181422] p-5 space-y-2.5 text-xs">
                <div className="font-bold text-amber-200">
                  Required Server Variables &amp; Estimated External Costs
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {telephonyStatus?.relay.estimatedCostNote ||
                    'Requires a Twilio phone number plus per-minute voice charges and a permanent HTTPS server.'}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(
                    telephonyStatus?.relay.requiredEnvVars || [
                      'TELEPHONY_PROVIDER',
                      'TWILIO_ACCOUNT_SID',
                      'TWILIO_AUTH_TOKEN',
                      'TWILIO_PHONE_NUMBER',
                      'TELEPHONY_WEBHOOK_BASE_URL',
                    ]
                  ).map((envName) => (
                    <span
                      key={envName}
                      className="px-2 py-0.5 rounded border border-slate-600/80 bg-[#0A0F24] font-mono text-[10px] text-sky-200"
                    >
                      {envName}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-emerald-200 pt-1">
                  Privacy: TwiML responses strictly contain zero &lt;Record&gt; tags, enforce AI
                  disclosure on the first greeting, and verify X-Twilio-Signature HMAC headers.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: HONEST LOCAL MIC/SPEAKER VOICE FLOW TEST (NOT A PHONE CALL SIMULATOR) */}
          {tab === 'voice_test' && (
            <div className="space-y-4">
              {!localVoiceTestActive ? (
                <div className="rounded-2xl border border-sky-400/30 bg-[#0B1432] p-5 space-y-4">
                  <div className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">
                      Local Mic &amp; Speaker Voice Flow Test (No Cellular Call)
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Test MAX&apos;s AI introduction script, mandatory disclosure, live speech
                      recognition, text-to-speech, Interrupt / Take Over buttons, and consent-gated
                      summary directly using this device&apos;s microphone and speaker.{' '}
                      <strong className="text-amber-200">
                        This does NOT place, receive, or answer real phone calls.
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLocalVoiceTestActive(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
                    data-testid="call-start-local-voice-test"
                  >
                    <Mic className="w-4 h-4" />
                    <span>Test Voice &amp; Disclosure Flow (Mic/Speaker Only)</span>
                  </button>
                </div>
              ) : (
                <CallAssistantSessionPanel
                  origin="local_voice_test"
                  callerLabel="Local Mic/Speaker Voice Test"
                  settings={settings}
                  personalityMode={personalityMode}
                  isSpeaking={isSpeaking}
                  onSpeakText={onSpeakText}
                  onStopSpeaking={onStopSpeaking}
                  onSummaryConfirmed={(rec, persist) => onSaveSummary(rec, persist)}
                  onCloseSession={() => setLocalVoiceTestActive(false)}
                />
              )}
            </div>
          )}

          {/* TAB 4: SAVED SUMMARIES */}
          {tab === 'summaries' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">Saved Consented Summaries</h3>
                  <p className="text-[11px] text-slate-400">
                    Text only. Zero audio recordings are ever stored.
                  </p>
                </div>
                {summaries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearCallSummaries();
                      onClearAllSummaries();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-400/40 bg-rose-950/60 hover:bg-rose-900 text-xs font-semibold text-rose-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All</span>
                  </button>
                )}
              </div>

              {summaries.length === 0 ? (
                <div className="rounded-2xl border border-slate-700/70 bg-[#0C122E] p-8 text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-slate-500 mx-auto" />
                  <div className="text-sm font-semibold text-slate-300">No Saved Summaries</div>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    Summaries are only saved here when you explicitly consent after a session and
                    enable local opt-in storage.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {summaries.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-violet-500/30 bg-[#0C122E] p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-white">{item.callerLabel}</div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(item.startedAt).toLocaleString()} ·{' '}
                            {formatCallDuration(item.durationSeconds)} ·{' '}
                            {item.origin === 'android_native_call'
                              ? 'Android Native Call'
                              : 'Local Voice Test'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteSummary(item.id)}
                          className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-rose-200 hover:border-rose-400/40"
                          aria-label="Delete summary"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-200">{item.summary}</p>
                      {item.actionItems.length > 0 && (
                        <ul className="list-disc list-inside text-[11px] text-sky-200 space-y-0.5">
                          {item.actionItems.map((a) => (
                            <li key={a}>{a}</li>
                          ))}
                        </ul>
                      )}
                      <div className="text-[10px] text-emerald-300">
                        Consent confirmed · Audio stored: No
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
