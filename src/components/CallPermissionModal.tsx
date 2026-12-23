import React from 'react';
import { PhoneIncoming, PhoneOff, ShieldCheck, User, Volume2 } from 'lucide-react';
import { formatCallerLabel } from '../services/callAssistantUtils';
import type { IncomingCallEvent } from '../types/callAssistant';

interface CallPermissionModalProps {
  event: IncomingCallEvent | null;
  onAllow: (event: IncomingCallEvent) => void;
  onDecline: (event: IncomingCallEvent) => void;
}

const SOURCE_LABELS: Record<IncomingCallEvent['source'], string> = {
  android_in_call_service: 'Android InCallService',
  android_call_screening: 'Android CallScreeningService',
  android_notification: 'Android Incoming Call Notification',
};

/**
 * Permission screen shown ONLY when a real incoming call event is delivered
 * by a connected Android native telephony bridge. MAX never answers a call
 * without an explicit user tap on "Allow MAX to Answer".
 */
export const CallPermissionModal: React.FC<CallPermissionModalProps> = ({
  event,
  onAllow,
  onDecline,
}) => {
  if (!event) return null;

  const callerLabel = formatCallerLabel(event);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#040714]/92"
      role="dialog"
      aria-modal="true"
      aria-labelledby="max-call-permission-title"
      data-testid="call-permission-modal"
    >
      <div className="w-full max-w-md rounded-2xl border border-violet-400/50 bg-[#0B112B] p-6 space-y-5 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl border border-violet-400/45 bg-violet-600/20 flex items-center justify-center">
            <PhoneIncoming className="w-8 h-8 text-violet-300" />
          </div>
          <span className="px-2.5 py-1 rounded-md border border-sky-400/35 bg-sky-500/15 text-[11px] font-semibold text-sky-200">
            {SOURCE_LABELS[event.source]}
          </span>
          <h2 id="max-call-permission-title" className="text-lg font-bold text-white">
            Incoming Call Permission Request
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            MAX AI will never answer a call automatically. Grant permission below if you want MAX
            to answer this call as your AI assistant.
          </p>
        </div>

        <div className="rounded-xl border border-violet-500/30 bg-[#121A3D] p-4 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-violet-500/20 border border-violet-400/30 flex items-center justify-center shrink-0">
            <User className="w-5 h-5 text-violet-200" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Caller Information
            </div>
            <div className="text-sm font-bold text-white truncate" data-testid="permission-caller-label">
              {callerLabel}
            </div>
            {event.callerName && event.callerNumber && (
              <div className="text-xs text-slate-300">{event.callerNumber}</div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-400/25 bg-[#0C1D28] p-3.5 space-y-1.5 text-[11px] text-emerald-100">
          <div className="flex items-center gap-2 font-semibold text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>AI Disclosure &amp; Privacy Active</span>
          </div>
          <p className="leading-relaxed text-slate-200">
            If allowed, MAX will clearly tell the caller they are speaking with an AI assistant.
            No call audio is recorded or stored. You can interrupt, stop, or take over at any time.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => onDecline(event)}
            className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-rose-400/45 bg-rose-950/80 hover:bg-rose-900 text-sm font-bold text-rose-100 transition-colors"
            data-testid="call-permission-decline"
          >
            <PhoneOff className="w-4 h-4" />
            <span>Decline</span>
          </button>
          <button
            type="button"
            onClick={() => onAllow(event)}
            className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-bold text-white transition-colors"
            data-testid="call-permission-allow"
          >
            <Volume2 className="w-4 h-4" />
            <span>Allow MAX to Answer</span>
          </button>
        </div>
      </div>
    </div>
  );
};
