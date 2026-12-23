import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HeartPulse,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  buildHospitalSearchUrl,
  NON_DIAGNOSTIC_DISCLAIMER,
  sanitizePhoneNumber,
} from '../services/healthGuard';
import type {
  HealthGuardPrivacySettings,
  HealthGuardResponse,
  TrustedEmergencyContact,
} from '../types/healthGuard';
import type { LanguageMode } from '../types/robot';

interface HealthGuardModalProps {
  open: boolean;
  response: HealthGuardResponse | null;
  privacySettings: HealthGuardPrivacySettings;
  onClose: () => void;
  onFalseAlarm: () => void;
  onReplayAlertSpeech: (text: string, lang: Exclude<LanguageMode, 'auto'>) => void;
  onSaveTrustedContact: (
    contact: TrustedEmergencyContact,
    consentGranted: boolean,
  ) => { ok: boolean; error?: string };
  onDeleteTrustedContact: () => void;
  onClearAllHealthPrivacyData: () => void;
}

export function HealthGuardModal({
  open,
  response,
  privacySettings,
  onClose,
  onFalseAlarm,
  onReplayAlertSpeech,
  onSaveTrustedContact,
  onDeleteTrustedContact,
  onClearAllHealthPrivacyData,
}: HealthGuardModalProps) {
  const [editingContact, setEditingContact] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRelation, setContactRelation] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSuccess, setContactSuccess] = useState<string | null>(null);

  const [locationConsent, setLocationConsent] = useState(privacySettings.shareLocationConsent);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

  useEffect(() => {
    setLocationConsent(privacySettings.shareLocationConsent);
  }, [privacySettings.shareLocationConsent]);

  useEffect(() => {
    if (!open) {
      // Clear transient in-memory coordinates & messages when closing for strict privacy
      setCoords(null);
      setLocationStatus(null);
      setContactError(null);
      setContactSuccess(null);
      setEditingContact(false);
    }
  }, [open]);

  if (!open || !response) return null;

  const { detection, triage, firstAid, safetyAudit } = response;
  const isCritical = triage.urgency === 'critical';
  const savedContact = privacySettings.saveTrustedContactConsent
    ? privacySettings.trustedContact
    : null;

  const hospitalUrl = buildHospitalSearchUrl(coords);
  const smsBody = encodeURIComponent(
    coords
      ? `Emergency SOS: I may need urgent medical assistance right now. Approximate location: https://maps.google.com/?q=${coords.lat.toFixed(5)},${coords.lng.toFixed(5)}`
      : 'Emergency SOS: I may need urgent medical assistance right now. Please contact me immediately.',
  );

  const handleOpenContactForm = () => {
    setContactName(savedContact?.name || '');
    setContactPhone(savedContact?.phone || '');
    setContactRelation(savedContact?.relationship || '');
    setContactConsent(privacySettings.saveTrustedContactConsent);
    setContactError(null);
    setContactSuccess(null);
    setEditingContact(true);
  };

  const handleContactSubmit = (e: FormEvent) => {
    e.preventDefault();
    setContactError(null);
    setContactSuccess(null);

    if (!contactConsent) {
      setContactError(
        'Please check the privacy consent box before storing an emergency contact on this device.',
      );
      return;
    }

    const res = onSaveTrustedContact(
      {
        name: contactName.trim(),
        phone: sanitizePhoneNumber(contactPhone),
        relationship: contactRelation.trim() || undefined,
      },
      contactConsent,
    );

    if (!res.ok) {
      setContactError(res.error || 'Could not save trusted contact.');
      return;
    }

    setEditingContact(false);
    setContactSuccess('Trusted contact saved locally with your explicit consent.');
  };

  const handleLocateHospital = () => {
    setLocationStatus(null);
    if (!locationConsent) {
      setLocationStatus(
        'Check the location consent option below to use GPS for hospital search, or open the general map search link directly.',
      );
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationStatus('Device geolocation is unavailable. Use the general hospital search link below.');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocationStatus(
          'Approximate GPS coordinates prepared in memory only (not saved) for your hospital map link.',
        );
      },
      () => {
        setIsLocating(false);
        setLocationStatus(
          'Location permission unavailable. Tap Open Nearby Hospitals below to search manually.',
        );
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 },
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="NEXUS HEALTH GUARD Emergency SOS Interface"
    >
      <div className="w-full sm:max-w-2xl h-[96dvh] sm:h-auto sm:max-h-[92dvh] rounded-t-3xl sm:rounded-2xl border border-rose-500/45 bg-[#090D1F] text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* High-Contrast Emergency Header */}
        <div
          className={`px-4 py-3.5 sm:px-5 border-b flex items-center justify-between gap-3 shrink-0 ${
            isCritical
              ? 'bg-rose-950/90 border-rose-500/50'
              : 'bg-amber-950/85 border-amber-500/45'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isCritical
                  ? 'bg-rose-600 text-white'
                  : 'bg-amber-600 text-white'
              }`}
            >
              <HeartPulse className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-sm sm:text-base font-bold tracking-tight text-white">
                  NEXUS HEALTH GUARD
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                    isCritical
                      ? 'bg-rose-500/30 border border-rose-300/50 text-rose-100'
                      : 'bg-amber-500/30 border border-amber-300/50 text-amber-100'
                  }`}
                >
                  {triage.urgency}
                </span>
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 border border-slate-500/40 text-[10px] font-semibold text-slate-200">
                    <WifiOff className="w-3 h-3" />
                    Offline Safety Mode
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-rose-100/90 truncate">
                {detection.triggerType === 'voice_command'
                  ? 'Voice Emergency Triggered · Instant Response'
                  : detection.triggerType === 'manual_sos'
                    ? 'Manual SOS Activated · Offline Ready'
                    : 'Urgent Health Safety Protocol Active'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/30 hover:bg-black/50 text-white shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
            aria-label="Close Health Guard Emergency Screen"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Mobile-First Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {/* Clear Emergency Alert Banner */}
          <section
            aria-label="Emergency Alert Summary"
            className={`rounded-2xl border p-3.5 sm:p-4 space-y-2 ${
              isCritical
                ? 'bg-rose-950/60 border-rose-500/50'
                : 'bg-amber-950/50 border-amber-500/45'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <ShieldAlert
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    isCritical ? 'text-rose-300' : 'text-amber-300'
                  }`}
                />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                    {triage.triageTitle}
                  </h3>
                  <p className="text-xs text-slate-200 mt-1 leading-relaxed">
                    {firstAid.priorityAction}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onReplayAlertSpeech(response.speechText, detection.detectedLanguage)
                }
                className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
                aria-label="Speak emergency guidance aloud"
                title="Hear alert guidance aloud"
              >
                <Volume2 className="w-4 h-4" />
                <span className="hidden sm:inline">Speak</span>
              </button>
            </div>

            <div className="text-[11px] text-rose-100/85 bg-black/25 rounded-xl px-3 py-2 border border-white/10 leading-snug">
              <strong className="text-white">Medical Safety Notice:</strong>{' '}
              {triage.nonDiagnosticDisclaimer || NON_DIAGNOSTIC_DISCLAIMER}
            </div>
          </section>

          {/* Primary Action: Call 112 (India) & Ambulance 108 */}
          <section aria-label="Emergency Calling Actions" className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href="tel:112"
                className="min-h-[56px] px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white font-bold text-base flex items-center justify-center gap-2.5 shadow-lg shadow-rose-950/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
              >
                <PhoneCall className="w-5 h-5 shrink-0" />
                <span>Call 112 · India Emergency</span>
              </a>

              <a
                href="tel:108"
                className="min-h-[56px] px-4 py-3 rounded-2xl bg-[#141A3B] hover:bg-[#1E2654] border border-rose-400/40 text-white font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
              >
                <Phone className="w-5 h-5 text-rose-300 shrink-0" />
                <span>Call 108 · Ambulance</span>
              </a>
            </div>

            {firstAid.helplines
              .filter((h) => h.number !== '112' && h.number !== '108')
              .map((helpline) => (
                <a
                  key={helpline.number}
                  href={`tel:${sanitizePhoneNumber(helpline.number)}`}
                  className="min-h-[48px] w-full px-4 py-2.5 rounded-xl bg-violet-950/70 hover:bg-violet-900/70 border border-violet-400/40 text-violet-100 text-sm font-semibold flex items-center justify-between gap-2 transition-colors"
                >
                  <span>
                    {helpline.label} · {helpline.number}
                  </span>
                  <span className="text-xs text-violet-300">{helpline.note}</span>
                </a>
              ))}

            <div className="rounded-xl bg-rose-950/40 border border-rose-500/35 px-3 py-2 text-[11px] text-rose-100 leading-snug">
              <strong className="text-white">Call Status: Not contacted by MAX AI.</strong>{' '}
              Tapping Call 112 opens your device&apos;s phone dialer so you can place the call. MAX
              AI never claims emergency services were contacted automatically.
            </div>
          </section>

          {/* Basic Emergency First-Aid Steps + WHEN TO CALL 112 + WHAT NOT TO DO */}
          <section
            aria-label="Basic First Aid Guidance"
            className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{firstAid.headline}</span>
              </h3>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-200">
                Safety Guard Verified
              </span>
            </div>

            <div className="rounded-xl bg-amber-950/50 border border-amber-500/40 p-3 text-xs text-amber-100 leading-snug">
              <strong className="text-white uppercase tracking-wide">When to call 112:</strong>{' '}
              {firstAid.whenToCallEmergency}
            </div>

            <ol className="space-y-2">
              {firstAid.immediateSteps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-100 leading-relaxed bg-[#141A3B] border border-violet-400/15 rounded-xl p-3"
                >
                  <span className="w-6 h-6 rounded-lg bg-violet-600/40 border border-violet-400/40 text-violet-100 text-xs font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            {firstAid.doNotDo.length > 0 && (
              <div className="rounded-xl bg-rose-950/50 border border-rose-500/35 p-3 space-y-1.5">
                <div className="text-xs font-bold text-rose-200 flex items-center gap-1.5 uppercase tracking-wide">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>What NOT to do</span>
                </div>
                <ul className="space-y-1 text-xs text-rose-100/95 list-disc pl-4">
                  {firstAid.doNotDo.map((warn, idx) => (
                    <li key={idx}>{warn}</li>
                  ))}
                </ul>
              </div>
            )}

            {safetyAudit.violationsBlocked.length > 0 && (
              <p className="text-[11px] text-amber-200">
                Health Safety Guard filtered {safetyAudit.violationsBlocked.length} unsafe cue(s).
              </p>
            )}
          </section>

          {/* Trusted Emergency Contact (Opt-in Consent Gated) */}
          <section
            aria-label="Trusted Emergency Contact"
            className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <UserPlus className="w-4 h-4 text-violet-300 shrink-0" />
                <h3 className="text-sm font-semibold text-white">Trusted Emergency Contact</h3>
              </div>
              {savedContact && !editingContact && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleOpenContactForm}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs text-slate-200"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteTrustedContact();
                      setContactSuccess('Saved contact removed from this device.');
                    }}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/30 text-rose-200"
                    aria-label="Delete saved trusted contact"
                    title="Delete trusted contact"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {savedContact && !editingContact ? (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-[#141A3B] border border-violet-400/20 px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {savedContact.name}
                      {savedContact.relationship ? ` (${savedContact.relationship})` : ''}
                    </div>
                    <div className="text-xs text-violet-200 tabular-nums">{savedContact.phone}</div>
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 shrink-0">
                    Consented Local
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <a
                    href={`tel:${savedContact.phone}`}
                    className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Call {savedContact.name}</span>
                  </a>
                  <a
                    href={`sms:${savedContact.phone}?body=${smsBody}`}
                    className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/30 text-violet-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 text-violet-300" />
                    <span>Draft SOS Text</span>
                  </a>
                </div>
              </div>
            ) : !editingContact ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-xs text-slate-300 leading-snug">
                  No trusted contact stored. You can add one locally with your explicit consent.
                </p>
                <button
                  type="button"
                  onClick={handleOpenContactForm}
                  className="min-h-[48px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  Add Trusted Contact
                </button>
              </div>
            ) : (
              <form onSubmit={handleContactSubmit} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Contact name (e.g., Amma)"
                    className="min-h-[44px] px-3 rounded-xl bg-[#141A3B] border border-violet-400/25 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
                    required
                  />
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="Phone (e.g., +91 9876543210)"
                    className="min-h-[44px] px-3 rounded-xl bg-[#141A3B] border border-violet-400/25 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
                    required
                  />
                </div>
                <input
                  type="text"
                  value={contactRelation}
                  onChange={(e) => setContactRelation(e.target.value)}
                  placeholder="Relationship (optional, e.g., Parent, Spouse)"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#141A3B] border border-violet-400/25 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
                />

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/20 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contactConsent}
                    onChange={(e) => setContactConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-500 rounded shrink-0"
                  />
                  <span className="text-xs text-slate-200 leading-snug">
                    I explicitly consent to saving this trusted contact in this browser&apos;s local
                    storage only (never uploaded to any server).
                  </span>
                </label>

                {contactError && (
                  <p className="text-xs text-rose-300 font-medium">{contactError}</p>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
                  >
                    Save With Consent
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingContact(false);
                      setContactError(null);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] text-slate-200 text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {contactSuccess && (
              <p className="text-xs text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{contactSuccess}</span>
              </p>
            )}
          </section>

          {/* Nearby Hospital Search */}
          <section
            aria-label="Nearby Hospital Search"
            className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-3.5 sm:p-4 space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-sky-300 shrink-0" />
              <h3 className="text-sm font-semibold text-white">Nearby Emergency Hospital Search</h3>
            </div>

            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#141A3B] border border-violet-400/20 cursor-pointer">
              <input
                type="checkbox"
                checked={locationConsent}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setLocationConsent(checked);
                  if (!checked) {
                    setCoords(null);
                    setLocationStatus('Location sharing turned off; coordinates cleared.');
                  }
                }}
                className="mt-0.5 h-4 w-4 accent-sky-500 rounded shrink-0"
              />
              <span className="text-xs text-slate-200 leading-snug">
                Optional: Allow using my current GPS location in memory only to pre-fill nearby
                hospital search (never stored or logged).
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleLocateHospital}
                disabled={isLocating || !locationConsent}
                className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] disabled:opacity-50 border border-sky-400/35 text-sky-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <MapPin className="w-4 h-4 text-sky-300" />
                <span>{isLocating ? 'Checking GPS…' : 'Use GPS Coordinates'}</span>
              </button>

              <a
                href={hospitalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <span>Open Nearby Hospitals</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>

            {locationStatus && <p className="text-xs text-sky-200 leading-snug">{locationStatus}</p>}
            {!isOnline && (
              <p className="text-xs text-amber-300 leading-snug">
                You appear offline. Map search links need an internet connection—call 112 or ask
                anyone nearby to direct you to the closest emergency hospital.
              </p>
            )}
          </section>

          {/* Privacy Guarantee + Clear Controls */}
          <section
            aria-label="Health Privacy Protection"
            className="rounded-2xl border border-violet-400/20 bg-[#0B1026] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2 min-w-0">
              <Lock className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
              <div className="text-[11px] text-slate-300 leading-snug">
                <strong className="text-slate-100">Privacy Protected:</strong> Emergency symptoms
                and voice alerts stay on-device only, are excluded from Smart Memory Brain, and
                nothing is stored without your explicit consent.
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  onClearAllHealthPrivacyData();
                  setCoords(null);
                  setContactConsent(false);
                  setLocationConsent(false);
                  setContactSuccess('All Health Guard device data cleared.');
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                Clear Stored Data
              </button>
              <button
                type="button"
                onClick={onFalseAlarm}
                className="min-h-[40px] px-3.5 rounded-xl bg-violet-600/30 hover:bg-violet-600/45 border border-violet-400/40 text-xs font-semibold text-white whitespace-nowrap"
              >
                Exit Emergency Mode
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
