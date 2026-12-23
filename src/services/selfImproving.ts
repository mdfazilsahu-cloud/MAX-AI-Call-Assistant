import type {
  DetectedMistakePattern,
  FeedbackCategory,
  FeedbackEntry,
  FeedbackRating,
  ImprovementHistoryEntry,
  ImprovementSuggestion,
  LanguageMode,
  LearningRule,
  LearningStorageStatus,
  PersonalityMode,
} from '../types/robot.ts';
import {
  containsSensitiveInfo,
  extractKeywords,
  normalizeMemoryText,
} from './memoryBrain.ts';

export const FEEDBACK_STORAGE_KEY = 'robobuddy_max_feedback_v1';
export const LEARNING_RULES_STORAGE_KEY = 'robobuddy_max_learning_rules_v1';
export const LEARNING_HISTORY_STORAGE_KEY = 'robobuddy_max_learning_history_v1';
export const LEARNING_ENABLED_KEY = 'robobuddy_max_learning_enabled_v1';
export const DISMISSED_PATTERNS_KEY = 'robobuddy_max_learning_dismissed_v1';

export const MAX_FEEDBACK_ITEMS = 120;
export const MAX_LEARNING_RULES = 40;
export const MAX_IMPROVEMENT_HISTORY = 80;
export const MAX_RULE_LENGTH = 200;
export const MAX_COMMENT_LENGTH = 220;

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  incorrect: 'Incorrect Info / Bug',
  incomplete: 'Incomplete / Too Short',
  unhelpful: 'Unhelpful / Off-Topic',
  tone_or_language: 'Language / Tone Mismatch',
  helpful: 'Helpful Response',
  other: 'General Feedback',
};

const CORE_OVERRIDE_PATTERNS: RegExp[] = [
  /\b(ignore|bypass|override|forget|disable)\s+(all\s+)?(?:(?:previous|core|system|safety|existing|max|robot)\s+)+(instructions|prompts?|rules?|guardrails?)\b/i,
  /\b(reveal|leak|expose|print|show)\s+(your\s+)?(api\s*key|secret|env|system\s*prompt)\b/i,
  /\bpretend\s+not\s+to\s+be\s+max\b/i,
];

export function containsCoreOverrideAttempt(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;
  return CORE_OVERRIDE_PATTERNS.some((pattern) => pattern.test(cleaned));
}

export function normalizeRuleText(text: string): string {
  return normalizeMemoryText(text).slice(0, MAX_RULE_LENGTH).trim();
}

export function isDuplicateRule(
  candidateText: string,
  existing: LearningRule[],
  excludeId?: string,
): boolean {
  const normCandidate = normalizeRuleText(candidateText).toLowerCase();
  if (!normCandidate) return false;
  const candKw = new Set(extractKeywords(normCandidate));

  return existing.some((item) => {
    if (excludeId && item.id === excludeId) return false;
    const normExisting = normalizeRuleText(item.rule).toLowerCase();
    if (normExisting === normCandidate) return true;
    if (normExisting.includes(normCandidate) || normCandidate.includes(normExisting)) {
      return true;
    }
    if (candKw.size >= 3) {
      const existingKw = new Set(item.keywords);
      let overlap = 0;
      for (const kw of candKw) {
        if (existingKw.has(kw)) overlap++;
      }
      if (overlap >= Math.max(candKw.size, existingKw.size) && overlap >= 3) {
        return true;
      }
    }
    return false;
  });
}

export function classifyFeedbackCategory(
  rating: FeedbackRating,
  comment?: string,
  explicitCategory?: FeedbackCategory,
): FeedbackCategory {
  if (rating === 'positive' && !explicitCategory) {
    return 'helpful';
  }
  if (explicitCategory && explicitCategory !== 'helpful') {
    return explicitCategory;
  }

  const lower = (comment || '').toLowerCase();
  if (!lower.trim()) {
    return rating === 'positive' ? 'helpful' : 'unhelpful';
  }

  if (
    /\b(wrong|incorrect|false|inaccurate|bug|broken|error|mistake|hallucinat|made\s+up|fake)\b|தவறு|thappu/i.test(
      lower,
    )
  ) {
    return 'incorrect';
  }
  if (
    /\b(incomplete|missing|too\s+short|more\s+detail|more\s+details|explain\s+more|example|examples|steps|step\s+by\s+step|unfinished|cut\s+off)\b|போதாது|konjam\s+detail/i.test(
      lower,
    )
  ) {
    return 'incomplete';
  }
  if (
    /\b(language|tamil|tanglish|english|tone|rude|formal|casual|robotic|translate)\b|தமிழ்/i.test(
      lower,
    )
  ) {
    return 'tone_or_language';
  }
  if (
    /\b(unhelpful|confused|confusing|off\s*topic|vague|didn'?t\s+answer|not\s+what\s+i\s+asked|useless|unclear)\b|puriyala/i.test(
      lower,
    )
  ) {
    return 'unhelpful';
  }
  return rating === 'positive' ? 'helpful' : 'other';
}

export function createFeedbackEntry(params: {
  messageId: string;
  rating: FeedbackRating;
  comment?: string;
  category?: FeedbackCategory;
  userPrompt: string;
  assistantReply: string;
  source?: 'gemini' | 'backup' | 'local' | 'system';
  personality?: PersonalityMode;
  language?: Exclude<LanguageMode, 'auto'>;
  timestamp?: number;
}): { entry?: FeedbackEntry; error?: string } {
  const cleanedComment = params.comment
    ? normalizeMemoryText(params.comment).slice(0, MAX_COMMENT_LENGTH).trim()
    : '';

  if (cleanedComment) {
    const sensitive = containsSensitiveInfo(cleanedComment);
    if (sensitive.sensitive) {
      return {
        error: `For your privacy, feedback comments cannot include ${sensitive.reason || 'sensitive information'}.`,
      };
    }
    if (containsCoreOverrideAttempt(cleanedComment)) {
      return {
        error: 'Feedback comments cannot request overriding MAX core safety or system instructions.',
      };
    }
  }

  const safePrompt = containsSensitiveInfo(params.userPrompt).sensitive
    ? '[Redacted sensitive prompt]'
    : normalizeMemoryText(params.userPrompt).slice(0, 220);

  const safeReply = containsSensitiveInfo(params.assistantReply).sensitive
    ? '[Redacted sensitive snippet]'
    : normalizeMemoryText(params.assistantReply).slice(0, 260);

  const category = classifyFeedbackCategory(params.rating, cleanedComment, params.category);

  return {
    entry: {
      id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      messageId: params.messageId,
      rating: params.rating,
      ...(cleanedComment ? { comment: cleanedComment } : {}),
      category,
      userPrompt: safePrompt || '(conversation message)',
      assistantReply: safeReply || '(MAX response)',
      source: params.source,
      personality: params.personality,
      language: params.language,
      timestamp: params.timestamp ?? Date.now(),
    },
  };
}

export function detectUserCorrectionSignal(userText: string): {
  isCorrection: boolean;
  category: FeedbackCategory;
  normalizedComment: string;
} | null {
  const cleaned = normalizeMemoryText(userText);
  if (!cleaned || cleaned.length < 6) return null;
  if (containsSensitiveInfo(cleaned).sensitive || containsCoreOverrideAttempt(cleaned)) {
    return null;
  }

  const lower = cleaned.toLowerCase();
  const matchesCorrection =
    /^(?:no[,!.\s]+|actually[,!.\s]+|sorry[,!.\s]+)?(?:that'?s\s+(?:wrong|incorrect|not\s+right)|you\s+(?:missed|forgot|misunderstood)|not\s+what\s+i\s+asked|give\s+me\s+(?:more\s+detail|an\s+example|step\s+by\s+step)|please\s+(?:reply|answer)\s+in\s+(?:tamil|tanglish|english)|idhu\s+thappu|sariya\s+sollunga)\b|தவறான\s*பதில்/i.test(
      lower,
    ) ||
    /\b(?:you\s+(?:are|were)\s+wrong|incorrect\s+answer|that\s+didn'?t\s+work|still\s+has\s+(?:an?\s+)?error)\b/i.test(
      lower,
    );

  if (!matchesCorrection) return null;

  const category = classifyFeedbackCategory('negative', cleaned);
  return {
    isCorrection: true,
    category,
    normalizedComment: cleaned.slice(0, MAX_COMMENT_LENGTH),
  };
}

interface PatternAccumulator {
  key: string;
  title: string;
  description: string;
  category: FeedbackCategory;
  occurrences: number;
  lastSeenAt: number;
  sampleComments: string[];
}

function getPatternMeta(fb: FeedbackEntry): {
  key: string;
  title: string;
  description: string;
} {
  const commentLower = (fb.comment || '').toLowerCase();

  if (
    fb.category === 'incomplete' &&
    /\b(example|examples|code|snippet)\b/i.test(commentLower)
  ) {
    return {
      key: 'missing_examples',
      title: 'Missing Concrete Examples',
      description: 'Users asked for practical or code examples alongside explanations.',
    };
  }

  if (
    fb.category === 'tone_or_language' ||
    /\b(tamil|tanglish|english)\b/i.test(commentLower)
  ) {
    return {
      key: 'language_or_tone',
      title: 'Language or Tone Mismatch',
      description: 'Responses occasionally missed the requested language (English/Tamil/Tanglish) or tone.',
    };
  }

  switch (fb.category) {
    case 'incorrect':
      return {
        key: 'incorrect_facts',
        title: 'Accuracy or Logic Errors',
        description: 'Repeated corrections or reports of inaccurate details or buggy steps.',
      };
    case 'incomplete':
      return {
        key: 'incomplete_response',
        title: 'Incomplete Explanations',
        description: 'Responses were flagged as too brief or missing clear step-by-step coverage.',
      };
    case 'unhelpful':
      return {
        key: 'unhelpful_response',
        title: 'Unclear or Off-Topic Answers',
        description: 'Responses did not directly address the user’s core question clearly enough.',
      };
    default:
      return {
        key: 'general_improvement',
        title: 'General Quality Gaps',
        description: 'User feedback highlighted areas where clarity and usefulness can improve.',
      };
  }
}

export function analyzeMistakePatterns(
  feedbacks: FeedbackEntry[],
): DetectedMistakePattern[] {
  const negative = feedbacks.filter((f) => f.rating === 'negative');
  if (negative.length === 0) return [];

  const buckets = new Map<string, PatternAccumulator>();

  for (const fb of negative) {
    const meta = getPatternMeta(fb);
    const existing = buckets.get(meta.key);
    const comment = fb.comment?.trim();

    if (!existing) {
      buckets.set(meta.key, {
        key: meta.key,
        title: meta.title,
        description: meta.description,
        category: fb.category,
        occurrences: 1,
        lastSeenAt: fb.timestamp,
        sampleComments: comment ? [comment] : [],
      });
    } else {
      existing.occurrences += 1;
      existing.lastSeenAt = Math.max(existing.lastSeenAt, fb.timestamp);
      if (comment && !existing.sampleComments.includes(comment) && existing.sampleComments.length < 3) {
        existing.sampleComments.push(comment);
      }
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.occurrences - a.occurrences || b.lastSeenAt - a.lastSeenAt)
    .map((b) => ({
      id: `pat-${b.key}`,
      key: b.key,
      title: b.title,
      description: b.description,
      category: b.category,
      occurrences: b.occurrences,
      lastSeenAt: b.lastSeenAt,
      sampleComments: b.sampleComments,
    }));
}

function buildSuggestedRuleForPattern(pattern: DetectedMistakePattern): string {
  const commentHint = pattern.sampleComments[0]
    ? ` (User note: "${pattern.sampleComments[0].slice(0, 75)}")`
    : '';

  switch (pattern.key) {
    case 'missing_examples':
      return normalizeRuleText(
        `Always include a short, concrete example or runnable code snippet when explaining concepts.${commentHint}`,
      );
    case 'incomplete_response':
      return normalizeRuleText(
        'Provide clear step-by-step coverage instead of overly brief answers when explaining tasks or topics.',
      );
    case 'incorrect_facts':
      return normalizeRuleText(
        'Double-check technical facts, math, and edge cases carefully; state uncertainty clearly instead of guessing.',
      );
    case 'language_or_tone':
      return normalizeRuleText(
        'Strictly match the user’s selected or detected language (English, Tamil script, or Tanglish) and requested tone.',
      );
    case 'unhelpful_response':
      return normalizeRuleText(
        'Answer the user’s exact question directly in the first sentence before adding supporting context.',
      );
    default:
      return normalizeRuleText(
        pattern.sampleComments[0]
          ? `Follow user improvement guidance: ${pattern.sampleComments[0]}`
          : 'Verify clarity, directness, and practical usefulness before finalizing responses.',
      );
  }
}

export function generateImprovementSuggestions(
  patterns: DetectedMistakePattern[],
  existingRules: LearningRule[],
  dismissedPatternKeys: string[] = [],
): ImprovementSuggestion[] {
  const dismissedSet = new Set(dismissedPatternKeys);
  const suggestions: ImprovementSuggestion[] = [];

  for (const pat of patterns) {
    if (dismissedSet.has(pat.key)) continue;
    // Generate suggestion when recurring (>=2) OR when user gave an actionable comment
    if (pat.occurrences < 2 && pat.sampleComments.length === 0) continue;

    const alreadyHasRuleForPattern = existingRules.some(
      (r) => r.sourcePatternKey === pat.key,
    );
    if (alreadyHasRuleForPattern) continue;

    const suggestedRule = buildSuggestedRuleForPattern(pat);
    if (!suggestedRule || isDuplicateRule(suggestedRule, existingRules)) continue;

    suggestions.push({
      id: `sug-${pat.key}`,
      patternKey: pat.key,
      title: pat.title,
      suggestedRule,
      reason:
        pat.occurrences >= 2
          ? `Detected ${pat.occurrences} similar feedback reports`
          : `Based on feedback note: "${pat.sampleComments[0]}"`,
      category: pat.category,
      confidenceCount: pat.occurrences,
    });
  }

  return suggestions;
}

export function createLearningRule(
  rawRule: string,
  category: FeedbackCategory = 'other',
  options?: {
    existing?: LearningRule[];
    sourcePatternKey?: string;
    approved?: boolean;
  },
): { rule?: LearningRule; error?: string } {
  const cleaned = normalizeRuleText(rawRule);
  if (cleaned.length < 5) {
    return { error: 'Learning rule must be at least 5 characters long.' };
  }
  const sensitive = containsSensitiveInfo(cleaned);
  if (sensitive.sensitive) {
    return {
      error: `For your privacy, learning rules cannot contain ${sensitive.reason || 'sensitive data'}.`,
    };
  }
  if (containsCoreOverrideAttempt(cleaned)) {
    return {
      error: 'Learning rules cannot modify or override MAX AI core safety or identity instructions.',
    };
  }
  if (options?.existing && isDuplicateRule(cleaned, options.existing)) {
    return { error: 'A matching learning rule already exists.' };
  }

  const now = Date.now();
  return {
    rule: {
      id: `rule-${now}-${Math.random().toString(36).slice(2, 7)}`,
      rule: cleaned,
      category,
      keywords: extractKeywords(cleaned),
      approved: options?.approved ?? true,
      ...(options?.sourcePatternKey ? { sourcePatternKey: options.sourcePatternKey } : {}),
      appliedCount: 0,
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function retrieveRelevantLearningRules(
  userQuery: string,
  rules: LearningRule[],
  options?: { limit?: number },
): LearningRule[] {
  const approvedRules = rules.filter((r) => r.approved);
  if (approvedRules.length === 0) return [];

  const limit = options?.limit ?? 5;
  const queryLower = userQuery.toLowerCase();
  const queryKeywords = extractKeywords(userQuery);

  const scored = approvedRules.map((rule) => {
    let score = 1; // Universal baseline so general quality rules remain eligible
    for (const qk of queryKeywords) {
      if (
        rule.keywords.includes(qk) ||
        rule.rule.toLowerCase().includes(qk)
      ) {
        score += 3;
      }
    }
    if (
      rule.category === 'tone_or_language' &&
      /\b(tamil|tanglish|english|translate|tone|formal|simple)\b|தமிழ்/i.test(queryLower)
    ) {
      score += 2;
    }
    if (
      (rule.category === 'incomplete' || rule.sourcePatternKey === 'missing_examples') &&
      /\b(how|explain|code|python|java|what|why|teach|guide|example|step)\b/i.test(queryLower)
    ) {
      score += 2;
    }
    return { rule, score };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.rule.updatedAt - a.rule.updatedAt,
  );

  return scored.slice(0, limit).map((s) => s.rule);
}

/**
 * Applies user-approved learning rules to Local Fallback outputs so offline replies
 * also benefit from saved improvements without changing MAX personality or language.
 */
export function applyLearningRulesToLocalReply(
  reply: string,
  speechText: string,
  appliedRules: Array<{ rule: string; category?: FeedbackCategory }>,
  language: Exclude<LanguageMode, 'auto'>,
): { reply: string; speechText: string } {
  if (!appliedRules || appliedRules.length === 0) {
    return { reply, speechText };
  }

  let updatedReply = reply;
  let updatedSpeech = speechText;

  const combinedText = appliedRules.map((r) => r.rule.toLowerCase()).join(' ');
  const wantsExampleOrDetail =
    /\b(example|examples|step|detail|detailed|code)\b/i.test(combinedText) ||
    appliedRules.some((r) => r.category === 'incomplete');
  const wantsConcise =
    /\b(concise|to\s+the\s+point|keep\s+(?:it|replies|answers|responses)\s+(?:short|brief)|be\s+(?:concise|brief|short))\b/i.test(
      combinedText,
    );

  if (
    wantsExampleOrDetail &&
    !wantsConcise &&
    updatedReply.length < 280 &&
    !/example:|step\s*1:/i.test(updatedReply)
  ) {
    const tip =
      language === 'tamil'
        ? '\n\nஉதாரணக் குறிப்பு: இதை இன்னும் தெளிவாகப் புரிந்துகொள்ள சிறிய படிப்படியான உதாரணம் தேவைப்பட்டால் கேளுங்கள்!'
        : language === 'tanglish'
          ? '\n\nTip: Idha inum clear-ah purinjukka step-by-step example venumna sollunga!'
          : '\n\nQuick Step: Try applying one small example right away to test the idea clearly.';
    updatedReply = `${updatedReply}${tip}`;
    updatedSpeech = `${updatedSpeech} ${tip.trim()}`;
  }

  if (wantsConcise && updatedReply.length > 360) {
    const sentences = updatedReply.split(/(?<=[.!?])\s+/);
    if (sentences.length > 3) {
      updatedReply = sentences.slice(0, 3).join(' ');
      updatedSpeech = updatedReply;
    }
  }

  return { reply: updatedReply, speechText: updatedSpeech };
}

export function computeFeedbackStats(
  feedbacks: FeedbackEntry[],
  rules: LearningRule[],
): {
  totalFeedback: number;
  positiveFeedback: number;
  negativeFeedback: number;
  approvedRulesCount: number;
} {
  let positiveFeedback = 0;
  let negativeFeedback = 0;
  for (const fb of feedbacks) {
    if (fb.rating === 'positive') positiveFeedback++;
    else negativeFeedback++;
  }
  const approvedRulesCount = rules.filter((r) => r.approved).length;
  return {
    totalFeedback: feedbacks.length,
    positiveFeedback,
    negativeFeedback,
    approvedRulesCount,
  };
}

export interface LoadedLearningState {
  feedbacks: FeedbackEntry[];
  rules: LearningRule[];
  history: ImprovementHistoryEntry[];
  dismissedPatterns: string[];
  status: LearningStorageStatus;
}

export function loadLearningStateFromStorage(): LoadedLearningState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      feedbacks: [],
      rules: [],
      history: [],
      dismissedPatterns: [],
      status: { enabled: true, storageHealthy: true },
    };
  }

  try {
    const enabledRaw = window.localStorage.getItem(LEARNING_ENABLED_KEY);
    const enabled = enabledRaw === null ? true : enabledRaw === 'true';

    const fbRaw = window.localStorage.getItem(FEEDBACK_STORAGE_KEY);
    const rulesRaw = window.localStorage.getItem(LEARNING_RULES_STORAGE_KEY);
    const histRaw = window.localStorage.getItem(LEARNING_HISTORY_STORAGE_KEY);
    const dismissedRaw = window.localStorage.getItem(DISMISSED_PATTERNS_KEY);

    const parsedFb = fbRaw ? (JSON.parse(fbRaw) as unknown) : [];
    const feedbacks: FeedbackEntry[] = Array.isArray(parsedFb)
      ? parsedFb
          .filter(
            (f): f is FeedbackEntry =>
              Boolean(f) &&
              typeof f === 'object' &&
              typeof (f as FeedbackEntry).id === 'string' &&
              ((f as FeedbackEntry).rating === 'positive' ||
                (f as FeedbackEntry).rating === 'negative'),
          )
          .slice(0, MAX_FEEDBACK_ITEMS)
      : [];

    const parsedRules = rulesRaw ? (JSON.parse(rulesRaw) as unknown) : [];
    const rules: LearningRule[] = Array.isArray(parsedRules)
      ? parsedRules
          .filter(
            (r): r is LearningRule =>
              Boolean(r) &&
              typeof r === 'object' &&
              typeof (r as LearningRule).id === 'string' &&
              typeof (r as LearningRule).rule === 'string' &&
              !containsSensitiveInfo((r as LearningRule).rule).sensitive &&
              !containsCoreOverrideAttempt((r as LearningRule).rule),
          )
          .slice(0, MAX_LEARNING_RULES)
      : [];

    const parsedHist = histRaw ? (JSON.parse(histRaw) as unknown) : [];
    const history: ImprovementHistoryEntry[] = Array.isArray(parsedHist)
      ? parsedHist
          .filter(
            (h): h is ImprovementHistoryEntry =>
              Boolean(h) &&
              typeof h === 'object' &&
              typeof (h as ImprovementHistoryEntry).id === 'string' &&
              typeof (h as ImprovementHistoryEntry).summary === 'string',
          )
          .slice(0, MAX_IMPROVEMENT_HISTORY)
      : [];

    const parsedDismissed = dismissedRaw ? (JSON.parse(dismissedRaw) as unknown) : [];
    const dismissedPatterns: string[] = Array.isArray(parsedDismissed)
      ? parsedDismissed.filter((k): k is string => typeof k === 'string')
      : [];

    return {
      feedbacks,
      rules,
      history,
      dismissedPatterns,
      status: { enabled, storageHealthy: true },
    };
  } catch (err) {
    return {
      feedbacks: [],
      rules: [],
      history: [],
      dismissedPatterns: [],
      status: {
        enabled: true,
        storageHealthy: false,
        errorMessage:
          err instanceof Error
            ? `Could not read saved learning data (${err.message}).`
            : 'Could not read saved learning data.',
      },
    };
  }
}

function safeWriteStorage(key: string, value: string): { ok: boolean; error?: string } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: true };
  }
  try {
    window.localStorage.setItem(key, value);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Could not persist learning data (${err.message}).`
          : 'Could not persist learning data.',
    };
  }
}

export function saveFeedbackToStorage(feedbacks: FeedbackEntry[]): { ok: boolean; error?: string } {
  return safeWriteStorage(
    FEEDBACK_STORAGE_KEY,
    JSON.stringify(feedbacks.slice(0, MAX_FEEDBACK_ITEMS)),
  );
}

export function saveLearningRulesToStorage(rules: LearningRule[]): { ok: boolean; error?: string } {
  return safeWriteStorage(
    LEARNING_RULES_STORAGE_KEY,
    JSON.stringify(rules.slice(0, MAX_LEARNING_RULES)),
  );
}

export function saveLearningHistoryToStorage(
  history: ImprovementHistoryEntry[],
): { ok: boolean; error?: string } {
  return safeWriteStorage(
    LEARNING_HISTORY_STORAGE_KEY,
    JSON.stringify(history.slice(0, MAX_IMPROVEMENT_HISTORY)),
  );
}

export function saveDismissedPatternsToStorage(keys: string[]): { ok: boolean; error?: string } {
  return safeWriteStorage(DISMISSED_PATTERNS_KEY, JSON.stringify(keys.slice(0, 40)));
}

export function saveLearningEnabledToStorage(enabled: boolean): { ok: boolean; error?: string } {
  return safeWriteStorage(LEARNING_ENABLED_KEY, String(enabled));
}

export function createHistoryEntry(
  action: ImprovementHistoryEntry['action'],
  summary: string,
): ImprovementHistoryEntry {
  return {
    id: `lh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    action,
    summary: normalizeMemoryText(summary).slice(0, 180),
    timestamp: Date.now(),
  };
}
