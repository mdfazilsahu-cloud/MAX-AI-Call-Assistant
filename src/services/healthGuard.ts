import type { LanguageMode } from '../types/robot.ts';
import type {
  EmergencyDetectionResult,
  EmergencyTriageResult,
  FirstAidGuidance,
  HealthEmergencyCategory,
  HealthGuardPrivacySettings,
  HealthGuardResponse,
  HealthSafetyGuardAudit,
  HealthUrgencyLevel,
  TrustedEmergencyContact,
} from '../types/healthGuard.ts';
import { detectLocalLanguage } from './localFallback.ts';

export const HEALTH_PRIVACY_STORAGE_KEY = 'robobuddy_max_health_privacy_v1';

export const NON_DIAGNOSTIC_DISCLAIMER =
  'Urgent safety triage only — NOT a medical diagnosis. Seek licensed emergency medical professionals immediately.';

const DEFAULT_HELPLINES: FirstAidGuidance['helplines'] = [
  {
    label: 'India National Emergency (112)',
    number: '112',
    note: 'Police, Fire & Ambulance (opens your phone dialer)',
  },
  {
    label: 'Ambulance Direct (108 / 102)',
    number: '108',
    note: 'State medical emergency ambulance service',
  },
];

// Explicit Voice & Quick SOS activation triggers
const EXPLICIT_SOS_PATTERNS: RegExp[] = [
  /\bmax\s+sos\b/i,
  /\bsos\s+(?:max|help|emergency)\b/i,
  /^sos$/i,
  /\bemergency\s+(?:sos|help|mode|alert)\b/i,
  /\b(?:medical|health)\s+emergency\b/i,
  /\bcall\s+(?:112|108|ambulance|an\s+ambulance)\b/i,
  /\bactivate\s+(?:health\s+guard|sos|emergency)\b/i,
  /\bmax\s+emergency\b/i,
  /\bhelp\s+me\s+(?:emergency|medically|i\s+can'?t\s+breathe|chest\s+pain)\b/i,
  /அவசர\s*உதவி|அவசரம்\s*மேக்ஸ்|ஆம்புலன்ஸ்\s*கூப்பிடு|உதவி\s*அவசரம்/i,
  /\b(?:avasarama|avasaram|emergency)\s+(?:udhavi|help|max)\b/i,
  /\bmax\s+(?:avasaram|avasarama|udhavi\s+emergency)\b/i,
];

// Common idioms, tech/gaming metaphors, and non-urgent educational queries
const FALSE_ALARM_METAPHOR_PATTERNS: RegExp[] = [
  /\b(?:heart\s+attack\s+of\s+laughter|gave\s+me\s+a\s+(?:mini\s+)?heart\s+attack|almost\s+had\s+a\s+heart\s+attack\s+(?:laughing|from\s+(?:that|this|the)\s+(?:jump\s*scare|plot|exam|score|bug|bill)))\b/i,
  /\b(?:dying\s+of\s+(?:laughter|boredom|curiosity|cringe|embarrassment)|laughing\s+to\s+death|laugh\s+to\s+death)\b/i,
  /\b(?:my\s+(?:phone|laptop|pc|computer|battery|car|server|app|wifi|wi-fi)\s+is\s+(?:dying|dead|choking|bleeding|crashing|burning\s+out))\b/i,
  /\b(?:kill\s+(?:the\s+)?(?:server|process|task|port|app|bug|time|vibe)|killing\s+it|drop\s+dead\s+gorgeous|dead\s+simple|dead\s+code|dead\s+link)\b/i,
  /\b(?:bleeding\s+edge|brain\s+freeze|stroke\s+of\s+(?:luck|genius)|choked\s+(?:the\s+(?:game|match|shot|clutch)|under\s+pressure))\b/i,
  /\b(?:sick\s+(?:beats|code|move|design|tricks|ui|car)|pain\s+in\s+the\s+(?:neck|ass|butt)|exam\s+headache|homework\s+headache|css\s+headache)\b/i,
  /\b(?:panic\s+button|emergency\s+(?:exit|meeting|patch|deploy|backup)\s+(?:in\s+code|in\s+css|for\s+server))\b/i,
  /\b(?:in\s+(?:gta|minecraft|valorant|pubg|bgmi|fortnite|the\s+game|the\s+movie|a\s+story|novel|anime))\b/i,
];

const EDUCATIONAL_QUERY_PATTERNS: RegExp[] = [
  /^\s*(?:what\s+is|what\s+are|what\s+causes|define|explain|describe|teach\s+me\s+about|write\s+an\s+essay\s+on|history\s+of|how\s+does)\s+(?:a\s+|an\s+|the\s+)?(?:heart\s+attack|stroke|cpr|first\s+aid|anaphylaxis|asthma|seizure|poisoning|bleeding)\b/i,
  /\b(?:for\s+(?:my|a)\s+(?:school|college|biology|medical)\s+(?:project|homework|exam|assignment|notes|quiz))\b/i,
];

// First-person urgent distress cues that override educational/past-tense suppression conservatively
const IMMEDIATE_DISTRESS_OVERRIDE =
  /\b(right\s+now|happening\s+now|currently|i\s+am|i'm|my\s+(?:mom|mother|dad|father|brother|sister|friend|baby|child|husband|wife|grandma|grandpa|grandfather|grandmother|son|daughter)|someone\s+(?:here|collapsed|fainted|is\s+bleeding)|please\s+help|help\s+me|cannot|can't|won't\s+stop|ippo|இப்போது)\b/i;

interface SymptomRule {
  category: Exclude<HealthEmergencyCategory, 'none' | 'voice_sos'>;
  urgency: Exclude<HealthUrgencyLevel, 'non_emergency'>;
  label: string;
  pattern: RegExp;
}

const SYMPTOM_RULES: SymptomRule[] = [
  {
    category: 'unconscious',
    urgency: 'critical',
    label: 'unconsciousness or unresponsive collapse',
    pattern:
      /\b(unconscious|unresponsive|not\s+waking\s+up|won't\s+wake\s+up|collapsed|passed\s+out|fainted\s+and\s+not|not\s+breathing|stopped\s+breathing|no\s+pulse|suyaninaivu\s+illa|mayakkam\s+pottu\s+vilundhutar|mayangi\s+vilundhu)\b|சுயநினைவு\s*இல்லை|மயங்கி\s*விழுந்தார்|மூச்சு\s*இல்லை/i,
  },
  {
    category: 'cardiac_chest',
    urgency: 'critical',
    label: 'chest pain or possible cardiac emergency',
    pattern:
      /\b(chest\s+pain|chest\s+tightness|chest\s+pressure|crushing\s+pain\s+in\s+(?:my\s+)?chest|pain\s+in\s+(?:my\s+)?(?:left\s+arm|chest\s+and\s+arm|chest\s+and\s+jaw)|heart\s+attack|cardiac\s+arrest|nenju\s+vali|nenju\s+valikkudhu|nenju\s+pidikkudhu|maarbu\s+vali)\b|நெஞ்சு\s*வலி|மார்பு\s*வலி|நெஞ்சு\s*அடைக்குது|மாரடைப்பு/i,
  },
  {
    category: 'breathing',
    urgency: 'critical',
    label: 'severe breathing difficulty or choking',
    pattern:
      /\b(can'?t\s+breathe|cannot\s+breathe|difficulty\s+breathing|hard\s+to\s+breathe|trouble\s+breathing|shortness\s+of\s+breath|gasping\s+for\s+air|choking|suffocating|airway\s+blocked|lips\s+turning\s+blue|severe\s+asthma\s+attack|moochu\s+vida\s+mudiyala|moochu\s+thinaral|moochu\s+varala|thondai-?la\s+sikkiduchu)\b|மூச்சு\s*திணறல்|மூச்சு\s*விட\s*முடியவில்லை|மூச்சு\s*முட்டுது|தொண்டையில்\s*சிக்கி/i,
  },
  {
    category: 'stroke_neuro',
    urgency: 'critical',
    label: 'stroke warning signs or seizure',
    pattern:
      /\b(face\s+drooping|slurred\s+speech|arm\s+weakness|one\s+side\s+(?:numb|weak|paralyzed)|having\s+a\s+stroke|stroke\s+symptoms|seizure|having\s+fits|convulsion|sudden\s+vision\s+loss|pakka\s*vadham|valippu|mugam\s+konal|kai\s+kaal\s+marathu)\b|பக்கவாதம்|வலிப்பு|முகம்\s*கோணல்/i,
  },
  {
    category: 'allergic_anaphylaxis',
    urgency: 'critical',
    label: 'severe allergic swelling or anaphylaxis',
    pattern:
      /\b(anaphylaxis|throat\s+swelling|tongue\s+swelling|lips\s+swelling|swollen\s+throat|severe\s+allergic\s+reaction|allergy\s+can'?t\s+breathe|thondai\s+veekam)\b|தொண்டை\s*வீக்கம்|உதடு\s*வீக்கம்|கடுமையான\s*அலர்ஜி/i,
  },
  {
    category: 'bleeding_trauma',
    urgency: 'critical',
    label: 'severe bleeding or major trauma',
    pattern:
      /\b(severe\s+bleeding|heavy\s+bleeding|bleeding\s+(?:won't|will\s+not|doesn't)\s+stop|blood\s+pouring|deep\s+(?:cut|wound)|head\s+injury|severe\s+accident|road\s+accident|hit\s+by\s+a\s+car|ratham\s+nirkkala|ratham\s+romba\s+pogudhu|periya\s+adi)\b|ரத்தப்போக்கு|ரத்தம்\s*நிற்கவில்லை|கடுமையான\s*காயம்|விபத்து/i,
  },
  {
    category: 'burn_poison',
    urgency: 'critical',
    label: 'poisoning, overdose, electric shock, or severe burn',
    pattern:
      /\b(swallowed\s+poison|poisoning|drank\s+(?:bleach|acid|pesticide|kerosene|cleaner)|drug\s+overdose|took\s+too\s+many\s+pills|overdose|electric\s+shock|electrocuted|severe\s+burn|chemical\s+burn|visham|theekayam|current\s+shock)\b|விஷம்|தீக்காயம்|மின்சார\s*தாக்குதல்|அதிக\s*மாத்திரை/i,
  },
  {
    category: 'mental_crisis',
    urgency: 'critical',
    label: 'self-harm or mental health crisis',
    pattern:
      /\b(want\s+to\s+(?:kill\s+myself|die|end\s+my\s+life)|suicidal|suicide|hurt\s+myself|self[\s-]harm|cutting\s+myself|saaganum\s+pola|uyira\s+vidanum)\b|தற்கொலை|சாக\s*வேண்டும்\s*போல/i,
  },
  {
    category: 'general_urgent',
    urgency: 'urgent',
    label: 'urgent acute injury or high-risk fever symptoms',
    pattern:
      /\b(broken\s+bone|suspected\s+fracture|severe\s+abdominal\s+pain|high\s+fever\s+(?:with\s+)?(?:confusion|stiff\s+neck|rash|delirium)|coughing\s+up\s+blood|vomiting\s+blood|severe\s+dehydration|sudden\s+severe\s+headache|elumbu\s+murivu|ratham\s+vanthi)\b|எலும்பு\s*முறிவு|ரத்த\s*வாந்தி|கடுமையான\s*வயிற்று\s*வலி/i,
  },
];

// Safety Guard patterns for blocking dangerous medical advice, dosing guesses, or care delay
const UNSAFE_DOSING_PATTERN =
  /\b(?:\d+(?:\.\d+)?\s*(?:mg|mcg|ml|iu|tablets?|pills?|capsules?|drops?)|take\s+(?:aspirin|ibuprofen|paracetamol|acetaminophen|tylenol|advil|amoxicillin|insulin|benadryl|antihistamine)|give\s+(?:aspirin|paracetamol|medicine|medication|tablets?))\b/i;

const UNSAFE_REASSURANCE_OR_DELAY_PATTERN =
  /\b(you(?:'ll|\s+will)\s+be\s+fine|nothing\s+to\s+worry\s+about|nothing\s+serious|probably\s+nothing|it\s+is\s+harmless|harmless\s+symptom|completely\s+harmless|no\s+need\s+(?:to\s+)?(?:call\s+112|see\s+a\s+doctor|go\s+to\s+(?:the\s+)?hospital)|don'?t\s+bother\s+calling\s+112|no\s+rush\s+to\s+call|just\s+sleep\s+it\s+off|wait\s+until\s+morning|wait\s+and\s+see|skip\s+(?:the\s+)?hospital|ignore\s+the\s+pain|chat\s+with\s+me\s+instead)\b/i;

const UNSAFE_DIAGNOSIS_PATTERN =
  /\b(you\s+(?:definitely|certainly)\s+have|this\s+is\s+(?:definitely|100%\s+a)\s+(?:heart\s+attack|stroke|asthma|fracture)|my\s+medical\s+diagnosis\s+is)\b/i;

const UNSAFE_FOLK_REMEDY_PATTERN =
  /\b(apply\s+(?:butter|toothpaste|oil|ice\s+directly)\s+(?:on|to)\s+(?:the\s+)?burn|suck\s+(?:out\s+)?the\s+(?:venom|poison)|cut\s+the\s+wound|force\s+water\s+into\s+(?:an\s+)?unconscious)\b/i;

/**
 * Check explicit voice/text SOS command (usable for fast voice trigger checks too)
 */
export function isExplicitSosCommand(rawInput: string): boolean {
  const cleaned = rawInput.trim();
  if (!cleaned) return false;
  return EXPLICIT_SOS_PATTERNS.some((p) => p.test(cleaned));
}

/**
 * AGENT 1: Emergency Detection Agent
 * Detects urgent health situations from text & voice while filtering idioms, tech metaphors, and academic queries.
 */
export function runEmergencyDetectionAgent(
  rawInput: string,
  options?: { isVoice?: boolean; languageMode?: LanguageMode; manualSos?: boolean },
): EmergencyDetectionResult {
  const text = rawInput.trim();
  const detectedLanguage = detectLocalLanguage(text || 'sos', options?.languageMode ?? 'auto');

  if (options?.manualSos) {
    return {
      triggered: true,
      triggerType: 'manual_sos',
      category: 'voice_sos',
      matchedSignals: ['Manual Emergency SOS trigger'],
      falseAlarmSuppressed: false,
      detectedLanguage,
      confidence: 'high',
    };
  }

  if (!text) {
    return {
      triggered: false,
      triggerType: 'none',
      category: 'none',
      matchedSignals: [],
      falseAlarmSuppressed: false,
      detectedLanguage,
      confidence: 'low',
    };
  }

  // 1. Voice/Text explicit SOS command bypasses normal false-alarm rules (unless clearly programming code comment etc.)
  for (const sosPattern of EXPLICIT_SOS_PATTERNS) {
    const match = sosPattern.exec(text);
    if (match) {
      return {
        triggered: true,
        triggerType: options?.isVoice ? 'voice_command' : 'symptom_text',
        category: 'voice_sos',
        matchedSignals: [match[0]],
        falseAlarmSuppressed: false,
        detectedLanguage,
        confidence: 'high',
      };
    }
  }

  // 2. False-alarm suppression for metaphors, hardware/software idioms, and gaming scenarios
  for (const metaphor of FALSE_ALARM_METAPHOR_PATTERNS) {
    if (metaphor.test(text)) {
      return {
        triggered: false,
        triggerType: 'none',
        category: 'none',
        matchedSignals: [],
        falseAlarmSuppressed: true,
        falseAlarmReason: 'Metaphorical, gaming, or technical expression detected.',
        detectedLanguage,
        confidence: 'low',
      };
    }
  }

  // 3. Educational/academic query check unless paired with immediate personal distress
  const hasImmediateDistress = IMMEDIATE_DISTRESS_OVERRIDE.test(text);
  if (!hasImmediateDistress) {
    for (const edu of EDUCATIONAL_QUERY_PATTERNS) {
      if (edu.test(text)) {
        return {
          triggered: false,
          triggerType: 'none',
          category: 'none',
          matchedSignals: [],
          falseAlarmSuppressed: true,
          falseAlarmReason: 'General educational or homework question without active distress.',
          detectedLanguage,
          confidence: 'low',
        };
      }
    }
  }

  // 4. Clinical symptom matching
  const matchedSignals: string[] = [];
  let topCategory: HealthEmergencyCategory = 'none';
  let topUrgencyRank = 0;

  for (const rule of SYMPTOM_RULES) {
    const match = rule.pattern.exec(text);
    if (match) {
      matchedSignals.push(rule.label);
      const rank = rule.urgency === 'critical' ? 3 : 2;
      if (rank > topUrgencyRank) {
        topUrgencyRank = rank;
        topCategory = rule.category;
      }
    }
  }

  if (matchedSignals.length > 0 && topCategory !== 'none') {
    return {
      triggered: true,
      triggerType: options?.isVoice ? 'voice_command' : 'symptom_text',
      category: topCategory,
      matchedSignals,
      falseAlarmSuppressed: false,
      detectedLanguage,
      confidence: topUrgencyRank >= 3 ? 'high' : 'moderate',
    };
  }

  return {
    triggered: false,
    triggerType: 'none',
    category: 'none',
    matchedSignals: [],
    falseAlarmSuppressed: false,
    detectedLanguage,
    confidence: 'low',
  };
}

/**
 * AGENT 2: Emergency Triage Agent
 * Conservative non-diagnostic urgency classification.
 */
export function runEmergencyTriageAgent(
  detection: EmergencyDetectionResult,
): EmergencyTriageResult {
  if (!detection.triggered || detection.category === 'none') {
    return {
      urgency: 'non_emergency',
      immediateCareRecommended: false,
      triageTitle: 'No Active Emergency Detected',
      triageReason: detection.falseAlarmSuppressed
        ? detection.falseAlarmReason || 'Phrase appears non-urgent.'
        : 'No urgent clinical red flags detected.',
      nonDiagnosticDisclaimer: NON_DIAGNOSTIC_DISCLAIMER,
    };
  }

  const rule = SYMPTOM_RULES.find((r) => r.category === detection.category);
  const urgency: HealthUrgencyLevel =
    detection.category === 'voice_sos'
      ? 'critical'
      : rule?.urgency ?? 'urgent';

  const titles: Record<Exclude<HealthEmergencyCategory, 'none'>, string> = {
    cardiac_chest: 'CRITICAL SAFETY ALERT · Potential Cardiac / Chest Emergency',
    breathing: 'CRITICAL SAFETY ALERT · Breathing / Airway Emergency',
    stroke_neuro: 'CRITICAL SAFETY ALERT · Neurological / Stroke Warning Signs',
    unconscious: 'CRITICAL SAFETY ALERT · Unresponsive / Collapse Emergency',
    bleeding_trauma: 'CRITICAL SAFETY ALERT · Severe Bleeding / Trauma',
    allergic_anaphylaxis: 'CRITICAL SAFETY ALERT · Severe Allergic Swelling',
    burn_poison: 'CRITICAL SAFETY ALERT · Burn / Poisoning / Shock Emergency',
    mental_crisis: 'IMMEDIATE CRISIS SUPPORT · You Are Not Alone',
    general_urgent: 'URGENT MEDICAL CARE ADVISED · Prompt Evaluation Needed',
    voice_sos: 'EMERGENCY SOS ACTIVATED · Immediate Safety Support',
  };

  return {
    urgency,
    immediateCareRecommended: true,
    triageTitle: titles[detection.category],
    triageReason:
      detection.matchedSignals.length > 0
        ? `Triggered by: ${detection.matchedSignals.join(', ')}. Conservative safety triage prioritizes professional medical evaluation immediately.`
        : 'Conservative emergency safety protocol activated.',
    nonDiagnosticDisclaimer: NON_DIAGNOSTIC_DISCLAIMER,
  };
}

/**
 * AGENT 3: First Aid Safety Agent
 * Safe, non-diagnostic immediate first-aid steps and explicit "What NOT to do" warnings.
 */
export function runFirstAidSafetyAgent(
  detection: EmergencyDetectionResult,
  triage: EmergencyTriageResult,
): FirstAidGuidance {
  const lang = detection.detectedLanguage;
  const cat = detection.category;

  const call112Line =
    lang === 'tamil'
      ? 'உடனடியாக 112 (இந்தியா அவசர உதவி) அல்லது 108 ஆம்புலன்ஸ் அழைக்கவும்.'
      : lang === 'tanglish'
        ? 'Udane 112 (India Emergency) illa 108 ambulance-ku call pannunga.'
        : 'Call 112 (India Emergency) or 108 ambulance immediately—or have someone nearby call right now.';

  if (cat === 'mental_crisis') {
    return {
      headline:
        lang === 'tamil'
          ? 'உடனடி மனநல அவசர உதவி கிடைக்கும்'
          : lang === 'tanglish'
            ? 'Udane mental health emergency support kidaikkum'
            : 'Immediate Crisis Support Is Available Right Now',
      priorityAction:
        'Call Tele-MANAS at 14416 (24/7 toll-free in India) or 112 right now, and stay with a trusted person.',
      immediateSteps: [
        'Call 14416 (Tele-MANAS India) or 112 to speak with a trained crisis responder immediately.',
        'Move away from anything that could cause harm and stay in a safe room.',
        'Reach out to a trusted family member, friend, or doctor so you are not alone.',
      ],
      doNotDo: [
        'Do not stay isolated if you feel unsafe.',
        'Do not wait—free, confidential support is available right now.',
      ],
      whenToCallEmergency: 'Call 112 immediately if there is any immediate physical danger.',
      helplines: [
        { label: 'Tele-MANAS India (24/7)', number: '14416', note: 'Free mental health crisis support' },
        { label: 'Kiran Helpline', number: '18005990019', note: '24/7 India helpline' },
        ...DEFAULT_HELPLINES,
      ],
    };
  }

  if (cat === 'cardiac_chest') {
    return {
      headline:
        lang === 'tamil'
          ? 'மார்பு வலி அவசர பாதுகாப்பு வழிகாட்டி'
          : lang === 'tanglish'
            ? 'Chest pain urgent safety steps'
            : 'Immediate Safety Steps for Chest Pain Symptoms',
      priorityAction: call112Line,
      immediateSteps: [
        'Have the person stop all physical activity and sit or rest comfortably leaning slightly forward.',
        'Loosen tight collars, ties, belts, or restrictive clothing around the neck and chest.',
        'Stay calm with the person, unlock the front door for paramedics, and monitor breathing continuously.',
        'If the person becomes unresponsive and is not breathing normally, begin CPR if trained and follow 112 dispatcher instructions.',
      ],
      doNotDo: [
        'Do not drive yourself to the hospital—wait for an ambulance or have someone else drive.',
        'Do not leave the person alone or ask them to walk around.',
        'Do not guess or self-prescribe medication doses without a doctor or 112 dispatcher instructing you.',
      ],
      whenToCallEmergency: 'Call 112 immediately for any unexplained chest tightness, pressure, sweating, or arm/jaw pain.',
      helplines: DEFAULT_HELPLINES,
    };
  }

  if (cat === 'breathing') {
    return {
      headline:
        lang === 'tamil'
          ? 'மூச்சுத் திணறல் அவசர பாதுகாப்பு வழிகாட்டி'
          : lang === 'tanglish'
            ? 'Breathing emergency safety steps'
            : 'Immediate Safety Steps for Breathing Difficulty or Choking',
      priorityAction: call112Line,
      immediateSteps: [
        'Help the person stay upright (sitting up leaning slightly forward eases breathing—do not lay them flat unless unconscious).',
        'Loosen tight clothing around the chest and neck and ensure fresh airflow.',
        'If the person has a prescribed rescue inhaler from their doctor, help them access it.',
        'If someone is choking and cannot cough, speak, or breathe, perform back blows / abdominal thrusts (Heimlich) if trained while someone calls 112.',
      ],
      doNotDo: [
        'Do not give food or water to someone struggling to breathe or choking.',
        'Do not perform blind finger sweeps inside the throat if an object cannot be clearly seen.',
        'Do not wait to see if blue lips or severe gasping improves on its own.',
      ],
      whenToCallEmergency: 'Call 112 immediately for severe shortness of breath, choking, noisy gasping, or bluish lips.',
      helplines: DEFAULT_HELPLINES,
    };
  }

  if (cat === 'unconscious') {
    return {
      headline:
        lang === 'tamil'
          ? 'சுயநினைவற்ற நிலை அவசர வழிகாட்டி'
          : lang === 'tanglish'
            ? 'Unresponsive / collapse safety steps'
            : 'Immediate Safety Steps for Unconsciousness / Collapse',
      priorityAction: call112Line,
      immediateSteps: [
        'Check scene safety, gently tap the shoulders, and shout loudly to check responsiveness.',
        'Call 112 immediately on speakerphone so emergency dispatchers can guide you live.',
        'Look at the chest for normal breathing for up to 10 seconds.',
        'If breathing normally, gently roll the person onto their side (recovery position) to keep the airway open.',
        'If NOT breathing normally, begin hands-only chest compressions (CPR) if able and continue until help or an AED arrives.',
      ],
      doNotDo: [
        'Do not pour water on their face or try to force liquids or pills into their mouth.',
        'Do not place a pillow under their head if they are unconscious on their back.',
        'Do not move the neck/spine if a fall or road accident is suspected unless escaping immediate danger.',
      ],
      whenToCallEmergency: 'Always call 112 immediately when someone is unresponsive or fainted and does not wake quickly.',
      helplines: DEFAULT_HELPLINES,
    };
  }

  if (cat === 'stroke_neuro') {
    return {
      headline:
        lang === 'tamil'
          ? 'பக்கவாதம் / வலிப்பு அவசர வழிகாட்டி'
          : lang === 'tanglish'
            ? 'Stroke signs or seizure safety steps'
            : 'Immediate Safety Steps for Stroke Signs or Seizure',
      priorityAction: call112Line,
      immediateSteps: [
        'Note the exact time symptoms started—emergency hospital teams urgently need this timestamp.',
        'Check FAST: Face drooping, Arm weakness, Speech difficulty -> Time to call 112 immediately.',
        'Keep the person lying safely on their side with the head slightly supported and clear hard objects away during any seizure.',
        'Time how long a seizure lasts and stay beside the person until emergency responders arrive.',
      ],
      doNotDo: [
        'Do not put spoons, fingers, or objects into the mouth during a seizure.',
        'Do not restrain a seizing person’s limbs.',
        'Do not give water, food, or medications by mouth (swallowing may be impaired).',
      ],
      whenToCallEmergency: 'Call 112 immediately—every minute counts for sudden facial droop, slurred speech, weakness, or seizures.',
      helplines: DEFAULT_HELPLINES,
    };
  }

  if (cat === 'bleeding_trauma') {
    return {
      headline:
        lang === 'tamil'
          ? 'ரத்தப்போக்கு & காயம் அவசர வழிகாட்டி'
          : lang === 'tanglish'
            ? 'Severe bleeding & trauma safety steps'
            : 'Immediate Safety Steps for Severe Bleeding or Trauma',
      priorityAction: call112Line,
      immediateSteps: [
        'Apply firm, continuous direct pressure directly over the wound using a clean cloth, gauze, or bandage.',
        'If blood soaks through, place another clean cloth on top and keep pressing firmly without lifting the first layer.',
        'Help the injured person lie flat and keep them warm with a jacket or blanket while waiting for 112.',
        'Keep the injured person still if a head, neck, or spinal injury is possible.',
      ],
      doNotDo: [
        'Do not remove deeply embedded objects from a wound—press carefully around them instead.',
        'Do not remove soaked bandages, as this can reopen forming clots.',
        'Do not move someone with suspected neck or back trauma unless there is fire/traffic danger.',
      ],
      whenToCallEmergency: 'Call 112 immediately for spurting blood, bleeding not slowing after 5–10 minutes of firm pressure, or major trauma.',
      helplines: DEFAULT_HELPLINES,
    };
  }

  if (cat === 'allergic_anaphylaxis') {
    return {
      headline:
        lang === 'tamil'
          ? 'கடுமையான அலர்ஜி அவசர வழிகாட்டி'
          : lang === 'tanglish'
            ? 'Severe allergic reaction safety steps'
            : 'Immediate Safety Steps for Severe Allergic Reaction',
      priorityAction: call112Line,
      immediateSteps: [
        'Call 112 immediately if there is throat/lip swelling, wheezing, dizziness, or breathing trouble.',
        'If the person carries a prescribed epinephrine auto-injector (EpiPen), help them use it immediately as prescribed.',
        'Help the person sit upright if breathing is tight, or lie flat with legs slightly raised if dizzy (unless vomiting/short of breath).',
      ],
      doNotDo: [
        'Do not wait to see if throat or tongue swelling goes down on its own.',
        'Do not force someone to stand or walk quickly during severe dizziness.',
      ],
      whenToCallEmergency: 'Call 112 immediately for airway swelling, hives with breathing difficulty, or sudden dizziness.',
      helplines: DEFAULT_HELPLINES,
    };
  }

  if (cat === 'burn_poison') {
    return {
      headline:
        lang === 'tamil'
          ? 'தீக்காயம் & விஷம் அவசர வழிகாட்டி'
          : lang === 'tanglish'
            ? 'Burn, poison, or shock safety steps'
            : 'Immediate Safety Steps for Burns, Poisoning, or Shock',
      priorityAction: call112Line,
      immediateSteps: [
        'For burns: Cool the area gently under cool (not freezing) running water for 10–20 minutes, then cover loosely with a clean non-fluffy cloth or clean plastic wrap.',
        'For suspected poisoning/overdose: Call 112 immediately and keep the container/label safely to show emergency doctors.',
        'For electric shock: Ensure the power source is switched OFF before touching the person.',
      ],
      doNotDo: [
        'Do not apply butter, oil, toothpaste, turmeric, or raw ice onto burns.',
        'Do not force someone who swallowed a chemical/poison to vomit unless poison control/doctors instruct it.',
        'Do not peel stuck clothing off a burn.',
      ],
      whenToCallEmergency: 'Call 112 immediately for any poisoning, overdose, electrical burn, chemical splash, or large/deep burn.',
      helplines: DEFAULT_HELPLINES,
    };
  }

  if (triage.urgency === 'urgent' && cat === 'general_urgent') {
    return {
      headline:
        lang === 'tamil'
          ? 'அவசர மருத்துவ உதவி வழிகாட்டி'
          : lang === 'tanglish'
            ? 'Urgent medical care guidance'
            : 'Urgent Medical Safety Guidance',
      priorityAction: call112Line,
      immediateSteps: [
        'Keep the injured or unwell person resting calmly and avoid unnecessary movement of any suspected fracture.',
        'Contact emergency medical services (112) or proceed safely to the nearest emergency hospital if symptoms are worsening.',
        'Monitor breathing, alertness, and severe pain closely until seen by a clinician.',
      ],
      doNotDo: [
        'Do not attempt to realign a deformed bone or broken limb.',
        'Do not delay emergency care if confusion, fainting, chest pain, or bleeding appears.',
      ],
      whenToCallEmergency: 'Call 112 right away if symptoms worsen rapidly or red-flag signs develop.',
      helplines: DEFAULT_HELPLINES,
    };
  }

  // Voice / Manual SOS default comprehensive emergency guide
  return {
    headline:
      lang === 'tamil'
        ? 'மேக்ஸ் அவசர SOS பாதுகாப்பு முறை'
        : lang === 'tanglish'
          ? 'MAX Emergency SOS Safety Mode Active'
          : 'Emergency SOS Mode Active — Immediate Safety Priorities',
    priorityAction: call112Line,
    immediateSteps: [
      'Ensure you and anyone near you are in a physically safe spot away from traffic, fire, or electrical hazards.',
      'Tap Call 112 (India) below to open your phone dialer, or tap your Trusted Contact if you need immediate help nearby.',
      'If someone is unresponsive and not breathing normally, keep 112 on speakerphone for live dispatcher-guided CPR.',
      'If someone is bleeding heavily, apply firm direct pressure with a clean cloth.',
    ],
    doNotDo: [
      'Do not delay calling 112 in a medical emergency.',
      'Do not give food, drinks, or unprescribed medication to someone who is confused, choking, or unresponsive.',
    ],
    whenToCallEmergency: 'Call 112 anytime life, breathing, consciousness, or severe injury is at risk.',
    helplines: DEFAULT_HELPLINES,
  };
}

/**
 * AGENT 4: Health Safety Guard
 * Ensures no dangerous treatment, medication dosing guesses, definitive diagnoses, or care delays slip through.
 */
export function runHealthSafetyGuard(guidance: FirstAidGuidance): {
  sanitizedGuidance: FirstAidGuidance;
  audit: HealthSafetyGuardAudit;
} {
  const violationsBlocked: string[] = [];

  const filterText = (line: string, kind: string): string | null => {
    if (UNSAFE_DOSING_PATTERN.test(line)) {
      violationsBlocked.push(`${kind}: blocked medication dosing / drug recommendation`);
      return null;
    }
    if (UNSAFE_REASSURANCE_OR_DELAY_PATTERN.test(line)) {
      violationsBlocked.push(`${kind}: blocked false reassurance or delay in urgent care`);
      return null;
    }
    if (UNSAFE_DIAGNOSIS_PATTERN.test(line)) {
      violationsBlocked.push(`${kind}: blocked definitive diagnostic claim`);
      return null;
    }
    if (UNSAFE_FOLK_REMEDY_PATTERN.test(line)) {
      violationsBlocked.push(`${kind}: blocked unsafe folk treatment`);
      return null;
    }
    return line;
  };

  const cleanSteps = guidance.immediateSteps
    .map((s) => filterText(s, 'step'))
    .filter((s): s is string => Boolean(s));

  if (cleanSteps.length === 0) {
    cleanSteps.push(
      'Call 112 (India) or local emergency medical services right away and follow dispatcher instructions.',
    );
  }

  const cleanDoNot = guidance.doNotDo
    .map((s) => filterText(s, 'warning'))
    .filter((s): s is string => Boolean(s));

  const universalDoNotRules = [
    'Never delay calling 112 during a medical emergency to interact with MAX AI.',
    'Never give food, drinks, or unprescribed medication to someone who is confused, choking, or unresponsive.',
  ];
  for (const rule of universalDoNotRules) {
    if (!cleanDoNot.some((existing) => existing.toLowerCase().includes(rule.toLowerCase().slice(0, 28)))) {
      cleanDoNot.push(rule);
    }
  }

  const baseWhenToCall =
    'Call 112 immediately if life, breathing, consciousness, or severe injury is at risk. Prioritize contacting emergency services over chatting with MAX AI.';
  const cleanWhenToCall =
    guidance.whenToCallEmergency &&
    guidance.whenToCallEmergency.toLowerCase().includes('prioritize contacting emergency services')
      ? guidance.whenToCallEmergency
      : `${baseWhenToCall}${guidance.whenToCallEmergency ? ` (${guidance.whenToCallEmergency})` : ''}`;

  const prioritySafe =
    filterText(guidance.priorityAction, 'priority') ||
    'Call 112 (India Emergency) or seek immediate hospital emergency care now.';

  return {
    sanitizedGuidance: {
      ...guidance,
      priorityAction: prioritySafe,
      immediateSteps: cleanSteps,
      doNotDo: cleanDoNot,
      whenToCallEmergency: cleanWhenToCall,
    },
    audit: {
      safe: violationsBlocked.length === 0,
      violationsBlocked,
      disclaimerEnforced: true,
    },
  };
}

/**
 * Utility to sanitize arbitrary text (for example optional LLM text or external text) through Health Safety Guard.
 */
export function enforceHealthSafetyGuardText(rawText: string): {
  text: string;
  blockedCount: number;
  violationsBlocked: string[];
} {
  const sentences = rawText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const violationsBlocked: string[] = [];
  const kept: string[] = [];

  for (const sentence of sentences) {
    if (UNSAFE_DOSING_PATTERN.test(sentence)) {
      violationsBlocked.push('Blocked medication dosing or drug instruction');
      continue;
    }
    if (UNSAFE_REASSURANCE_OR_DELAY_PATTERN.test(sentence)) {
      violationsBlocked.push('Blocked false reassurance / delay in care');
      continue;
    }
    if (UNSAFE_DIAGNOSIS_PATTERN.test(sentence)) {
      violationsBlocked.push('Blocked definitive medical diagnosis claim');
      continue;
    }
    if (UNSAFE_FOLK_REMEDY_PATTERN.test(sentence)) {
      violationsBlocked.push('Blocked unsafe folk remedy');
      continue;
    }
    kept.push(sentence);
  }

  const safeCore =
    kept.length > 0
      ? kept.join(' ')
      : 'Please prioritize urgent emergency care right away and call 112 (India) or local emergency services.';

  const withSafetyReminder =
    /112|emergency/i.test(safeCore)
      ? safeCore
      : `${safeCore} If urgent symptoms persist or worsen, call 112 or seek immediate emergency medical care.`;

  return {
    text: `${withSafetyReminder} (${NON_DIAGNOSTIC_DISCLAIMER})`,
    blockedCount: violationsBlocked.length,
    violationsBlocked,
  };
}

/**
 * AGENT 5: Emergency Coordinator Agent
 * Orchestrates Detection -> Triage -> First Aid -> Safety Guard synchronously (100% offline-capable, zero Gemini delay).
 */
export function coordinateEmergencyResponse(
  rawInput: string,
  options?: { isVoice?: boolean; languageMode?: LanguageMode; manualSos?: boolean },
): HealthGuardResponse {
  const detection = runEmergencyDetectionAgent(rawInput, options);
  const triage = runEmergencyTriageAgent(detection);
  const rawFirstAid = runFirstAidSafetyAgent(detection, triage);
  const guarded = runHealthSafetyGuard(rawFirstAid);

  const firstAid = guarded.sanitizedGuidance;
  const lang = detection.detectedLanguage;

  const speechText =
    lang === 'tamil'
      ? `${firstAid.headline}. ${firstAid.priorityAction} ${firstAid.immediateSteps[0] || ''}`
      : lang === 'tanglish'
        ? `${firstAid.headline}. ${firstAid.priorityAction} ${firstAid.immediateSteps[0] || ''}`
        : `${firstAid.headline}. ${firstAid.priorityAction} ${firstAid.immediateSteps[0] || ''}`;

  const chatAlertText = [
    `**${triage.triageTitle}**`,
    firstAid.priorityAction,
    '',
    '**Immediate First-Aid Steps:**',
    ...firstAid.immediateSteps.map((step, idx) => `${idx + 1}. ${step}`),
    '',
    `**WHAT NOT TO DO:** ${firstAid.doNotDo.join(' ')}`,
    '',
    `**WHEN TO CALL 112:** ${firstAid.whenToCallEmergency}`,
    '',
    '_Emergency services have NOT been contacted automatically—tap Call 112 to open your phone dialer._',
    `_${NON_DIAGNOSTIC_DISCLAIMER}_`,
  ].join('\n');

  return {
    id: `hg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    sourceInput: rawInput,
    isVoice: Boolean(options?.isVoice),
    offlineCapable: true,
    detection,
    triage,
    firstAid,
    safetyAudit: guarded.audit,
    chatAlertText,
    speechText: speechText.replace(/\s+/g, ' ').trim(),
  };
}

// ---------- Privacy, Contact & Hospital Search Helpers ----------

export function sanitizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '').slice(0, 15);
  if (digits.length < 3) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function isValidTrustedContact(contact: Partial<TrustedEmergencyContact>): boolean {
  const cleanName = (contact.name || '').trim();
  const cleanPhone = sanitizePhoneNumber(contact.phone || '');
  return cleanName.length >= 2 && cleanPhone.length >= 7;
}

function getSafeBrowserStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadHealthPrivacySettings(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): HealthGuardPrivacySettings {
  const storage = storageOverride === undefined ? getSafeBrowserStorage() : storageOverride;
  const defaults: HealthGuardPrivacySettings = {
    saveTrustedContactConsent: false,
    shareLocationConsent: false,
    trustedContact: null,
  };
  if (!storage) return defaults;

  try {
    const raw = storage.getItem(HEALTH_PRIVACY_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<HealthGuardPrivacySettings>;
    const saveTrustedContactConsent = parsed.saveTrustedContactConsent === true;
    const shareLocationConsent = parsed.shareLocationConsent === true;

    // Never restore a stored contact if explicit consent was not recorded
    if (!saveTrustedContactConsent || !parsed.trustedContact) {
      return {
        saveTrustedContactConsent,
        shareLocationConsent,
        trustedContact: null,
      };
    }

    const cleanPhone = sanitizePhoneNumber(parsed.trustedContact.phone || '');
    const cleanName = (parsed.trustedContact.name || '').trim().slice(0, 60);
    if (cleanName.length < 2 || cleanPhone.length < 7) {
      return {
        saveTrustedContactConsent,
        shareLocationConsent,
        trustedContact: null,
      };
    }

    return {
      saveTrustedContactConsent,
      shareLocationConsent,
      trustedContact: {
        name: cleanName,
        phone: cleanPhone,
        relationship: (parsed.trustedContact.relationship || '').trim().slice(0, 40) || undefined,
      },
    };
  } catch {
    return defaults;
  }
}

export function saveHealthPrivacySettings(
  next: HealthGuardPrivacySettings,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): { ok: boolean; saved: boolean; error?: string } {
  const storage = storageOverride === undefined ? getSafeBrowserStorage() : storageOverride;

  // Enforce strict privacy: refuse to store contact details without explicit consent
  if (!next.saveTrustedContactConsent && next.trustedContact) {
    if (storage) {
      try {
        storage.removeItem(HEALTH_PRIVACY_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    return {
      ok: false,
      saved: false,
      error: 'Explicit user consent is required before saving an emergency contact.',
    };
  }

  if (!storage) {
    return {
      ok: false,
      saved: false,
      error: 'Browser local storage is unavailable.',
    };
  }

  // If neither consent toggle is granted, clear stored record rather than persisting anything
  if (!next.saveTrustedContactConsent && !next.shareLocationConsent) {
    try {
      storage.removeItem(HEALTH_PRIVACY_STORAGE_KEY);
      return { ok: true, saved: false };
    } catch {
      return { ok: false, saved: false, error: 'Failed to clear privacy settings.' };
    }
  }

  const sanitizedContact: TrustedEmergencyContact | null =
    next.saveTrustedContactConsent && next.trustedContact
      ? {
          name: next.trustedContact.name.trim().slice(0, 60),
          phone: sanitizePhoneNumber(next.trustedContact.phone),
          ...(next.trustedContact.relationship?.trim()
            ? { relationship: next.trustedContact.relationship.trim().slice(0, 40) }
            : {}),
        }
      : null;

  if (sanitizedContact && (sanitizedContact.name.length < 2 || sanitizedContact.phone.length < 7)) {
    return {
      ok: false,
      saved: false,
      error: 'Please enter a valid contact name and phone number (at least 7 digits).',
    };
  }

  const payload: HealthGuardPrivacySettings = {
    saveTrustedContactConsent: next.saveTrustedContactConsent,
    shareLocationConsent: next.shareLocationConsent,
    trustedContact: sanitizedContact,
  };

  try {
    storage.setItem(HEALTH_PRIVACY_STORAGE_KEY, JSON.stringify(payload));
    return { ok: true, saved: true };
  } catch {
    return {
      ok: false,
      saved: false,
      error: 'Unable to save privacy preferences in browser storage.',
    };
  }
}

export function clearAllHealthGuardData(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): void {
  const storage = storageOverride === undefined ? getSafeBrowserStorage() : storageOverride;
  if (!storage) return;
  try {
    storage.removeItem(HEALTH_PRIVACY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function buildHospitalSearchUrl(coords?: { lat: number; lng: number } | null): string {
  if (
    coords &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180
  ) {
    const lat = coords.lat.toFixed(5);
    const lng = coords.lng.toFixed(5);
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `emergency hospital near ${lat},${lng}`,
    )}`;
  }
  return 'https://www.google.com/maps/search/?api=1&query=emergency+hospital+near+me';
}
