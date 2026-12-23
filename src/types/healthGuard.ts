import type { LanguageMode } from './robot.ts';

export type HealthUrgencyLevel = 'critical' | 'urgent' | 'moderate' | 'non_emergency';

export type HealthEmergencyCategory =
  | 'cardiac_chest'
  | 'breathing'
  | 'stroke_neuro'
  | 'unconscious'
  | 'bleeding_trauma'
  | 'allergic_anaphylaxis'
  | 'burn_poison'
  | 'mental_crisis'
  | 'general_urgent'
  | 'voice_sos'
  | 'none';

export interface EmergencyDetectionResult {
  triggered: boolean;
  triggerType: 'voice_command' | 'symptom_text' | 'manual_sos' | 'none';
  category: HealthEmergencyCategory;
  matchedSignals: string[];
  falseAlarmSuppressed: boolean;
  falseAlarmReason?: string;
  detectedLanguage: Exclude<LanguageMode, 'auto'>;
  confidence: 'high' | 'moderate' | 'low';
}

export interface EmergencyTriageResult {
  urgency: HealthUrgencyLevel;
  immediateCareRecommended: boolean;
  triageTitle: string;
  triageReason: string;
  nonDiagnosticDisclaimer: string;
}

export interface FirstAidGuidance {
  headline: string;
  priorityAction: string;
  immediateSteps: string[];
  doNotDo: string[];
  whenToCallEmergency: string;
  helplines: Array<{ label: string; number: string; note: string }>;
}

export interface HealthSafetyGuardAudit {
  safe: boolean;
  violationsBlocked: string[];
  disclaimerEnforced: boolean;
}

export interface HealthGuardResponse {
  id: string;
  timestamp: number;
  sourceInput: string;
  isVoice: boolean;
  offlineCapable: true;
  detection: EmergencyDetectionResult;
  triage: EmergencyTriageResult;
  firstAid: FirstAidGuidance;
  safetyAudit: HealthSafetyGuardAudit;
  chatAlertText: string;
  speechText: string;
}

export interface TrustedEmergencyContact {
  name: string;
  phone: string;
  relationship?: string;
}

export interface HealthGuardPrivacySettings {
  saveTrustedContactConsent: boolean;
  shareLocationConsent: boolean;
  trustedContact: TrustedEmergencyContact | null;
}
