import type {
  MemoryCategory,
  MemoryItem,
  MemoryStatusState,
  PendingMemoryCandidate,
} from '../types/robot.ts';

export const MEMORY_STORAGE_KEY = 'robobuddy_max_memory_brain_v1';
export const MEMORY_ENABLED_KEY = 'robobuddy_max_memory_enabled_v1';
export const MAX_SAVED_MEMORIES = 60;
export const MAX_MEMORY_LENGTH = 200;

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preference: 'Preference',
  learning: 'Learning',
  profile: 'Profile',
  goal: 'Goal',
  note: 'Note',
};

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'that',
  'with',
  'this',
  'from',
  'have',
  'what',
  'when',
  'where',
  'which',
  'while',
  'about',
  'into',
  'your',
  'you',
  'are',
  'was',
  'were',
  'can',
  'could',
  'would',
  'should',
  'will',
  'does',
  'did',
  'just',
  'very',
  'really',
  'like',
  'love',
  'prefer',
  'want',
  'need',
  'user',
  'max',
  'please',
  'help',
  'tell',
  'give',
  'explain',
  'enna',
  'naan',
  'unga',
  'path',
  'pathi',
  'sollu',
  'sollunga',
]);

const SENSITIVE_PATTERNS: Array<{ reason: string; pattern: RegExp }> = [
  {
    reason: 'passwords, PINs, or passcodes',
    pattern:
      /\b(password|passcode|passphrase|pin\s*(?:is|number|code)|otp|secret\s*key|private\s*key|cvv|cvc)\b/i,
  },
  {
    reason: 'API keys or secret tokens',
    pattern: /\b(AIza[0-9A-Za-z_-]{16,}|sk-[0-9A-Za-z]{16,}|ghp_[0-9A-Za-z]{16,}|Bearer\s+[A-Za-z0-9._-]{16,})\b/,
  },
  {
    reason: 'credit card or bank account numbers',
    pattern: /\b(?:\d[ -]*?){13,19}\b|\b(bank\s*account|account\s*number|routing\s*number|ifsc)\b/i,
  },
  {
    reason: 'government ID numbers (SSN, Aadhaar, PAN, Passport)',
    pattern:
      /\b\d{3}-\d{2}-\d{4}\b|\b[A-Z]{5}\d{4}[A-Z]\b|\b(aadhaar|aadhar|ssn|social\s*security|passport\s*number|pan\s*card)\b/i,
  },
  {
    reason: 'private contact details (email address or phone number)',
    pattern:
      /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\b(?:phone|mobile|cell)\s*(?:number|no|#)?\s*(?:is|:)\s*[+\d()\s-]{7,}|(?:\+\d{1,3}[\s.-]?)(?:\d[\s.-]?){8,12}\d\b|\b\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|\b\d{10}\b/i,
  },
  {
    reason: 'home address or exact street location',
    pattern: /\b(my\s+(?:home|house|street)\s+address|i\s+live\s+at\s+\d+)\b/i,
  },
];

export function containsSensitiveInfo(text: string): {
  sensitive: boolean;
  reason?: string;
} {
  const cleaned = text.trim();
  if (!cleaned) return { sensitive: false };
  for (const rule of SENSITIVE_PATTERNS) {
    if (rule.pattern.test(cleaned)) {
      return { sensitive: true, reason: rule.reason };
    }
  }
  return { sensitive: false };
}

export function normalizeMemoryText(text: string): string {
  return text
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MEMORY_LENGTH);
}

export function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF\s+#]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  return Array.from(new Set(tokens)).slice(0, 12);
}

function normalizedComparable(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, ' ')
    .replace(/\b(the|a|an|that|my|user|prefers|likes|is|are|learning)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isDuplicateMemory(
  candidateText: string,
  existingMemories: MemoryItem[],
  ignoreId?: string,
): boolean {
  const cleanCandidate = normalizeMemoryText(candidateText);
  const compCandidate = normalizedComparable(cleanCandidate);
  const candTokens = new Set(extractKeywords(cleanCandidate));

  for (const item of existingMemories) {
    if (ignoreId && item.id === ignoreId) continue;
    const cleanExisting = normalizeMemoryText(item.content);
    if (cleanCandidate.toLowerCase() === cleanExisting.toLowerCase()) {
      return true;
    }

    const compExisting = normalizedComparable(cleanExisting);
    if (compCandidate && compExisting && compCandidate === compExisting) {
      return true;
    }

    const existTokens = new Set(item.keywords.length > 0 ? item.keywords : extractKeywords(cleanExisting));
    if (candTokens.size >= 2 && existTokens.size >= 2) {
      let overlap = 0;
      for (const tok of candTokens) {
        if (existTokens.has(tok)) overlap++;
      }
      const union = new Set([...candTokens, ...existTokens]).size;
      if (union > 0 && overlap / union >= 0.78) {
        return true;
      }
    }
  }

  return false;
}

const TEMPORARY_MESSAGE_PATTERN =
  /^(hi|hello|hey|yo|vanakkam|thanks|thank you|thx|ok|okay|seri|bye|good morning|good night|how are you|what time|what date|tell me a joke|fun fact|look\s+\w+|be\s+\w+)[\s!.?]*$/i;

function formatCandidateContent(rawClause: string, prefix = ''): string {
  const stripped = rawClause
    .replace(/^(please\s+)?(remember|save|note|store|don't forget|do not forget)\s+(that\s+)?/i, '')
    .replace(/^(nyabagam\s+vachiko|நினைவில்\s+வைத்துக்கொள்)\s*/i, '')
    .replace(/[.!?]+$/g, '')
    .trim();

  const combined = prefix ? `${prefix} ${stripped}` : stripped;
  const cleaned = normalizeMemoryText(combined);
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function detectMemoryCandidate(
  rawUserText: string,
  existingMemories: MemoryItem[],
): PendingMemoryCandidate | null {
  const text = normalizeMemoryText(rawUserText);
  if (text.length < 6 || TEMPORARY_MESSAGE_PATTERN.test(text)) {
    return null;
  }

  // Never propose saving sensitive personal data
  if (containsSensitiveInfo(text).sensitive) {
    return null;
  }

  // Skip pure math / short transient questions unless explicitly educational or recall-worthy
  if (/^[0-9\s+\-*/%().=x×÷?]+$/i.test(text)) {
    return null;
  }

  let content = '';
  let category: MemoryCategory = 'note';
  let reason = 'Useful note';

  // 1. Explicit "remember that..." / "save..." commands
  const explicitMatch = text.match(
    /^(?:please\s+)?(?:remember(?:\s+that)?|don'?t\s+forget(?:\s+that)?|save(?:\s+this|\s+in\s+memory)?(?:\s+that)?|nyabagam\s+vachiko|நினைவில்\s+வைத்துக்கொள்)\s+(.{4,180})$/i,
  );
  if (explicitMatch) {
    const clause = explicitMatch[1].trim();
    const isLearning = /\b(learn|learning|study|studying|course|exam|python|java|ml|ai|coding)\b/i.test(
      clause,
    );
    const isPref = /\b(prefer|like|love|favorite|favourite|dislike|hate|style)\b/i.test(clause);
    category = isLearning ? 'learning' : isPref ? 'preference' : 'note';
    reason = 'Requested to remember';
    content = formatCandidateContent(
      clause
        .replace(/^my\s+/i, "User's ")
        .replace(/^i\s+am\s+/i, 'User is ')
        .replace(/^i'm\s+/i, 'User is ')
        .replace(/^i\s+like\b/i, 'User likes')
        .replace(/^i\s+love\b/i, 'User loves')
        .replace(/^i\s+prefer\b/i, 'User prefers')
        .replace(/^i\s+want\b/i, 'User wants')
        .replace(/^i\s+/i, 'User '),
    );
  }

  // 2. Learning interests & study focus
  if (!content) {
    const learningMatch = text.match(
      /\b(?:i\s+am|i'm|im|naan|நான்)\s+(?:currently\s+)?(?:learning|studying|practicing|preparing\s+for|exploring|kathukkuren|padikkiren)\s+([^.!?\n]{2,110})/i,
    );
    const wantLearnMatch = text.match(
      /\b(?:i\s+want\s+to\s+learn|interested\s+in\s+learning|my\s+interest\s+is)\s+([^.!?\n]{2,110})/i,
    );
    const tamilLearnMatch = text.match(/நான்\s+([^\n.!?]{2,80}?)\s*(?:கற்கிறேன்|படிக்கிறேன்)/);
    const matchedClause = learningMatch?.[1] || wantLearnMatch?.[1] || tamilLearnMatch?.[1];
    if (matchedClause && !/\b(now|today|nothing|tired|sad)\b/i.test(matchedClause)) {
      category = 'learning';
      reason = 'Learning interest';
      content = formatCandidateContent(matchedClause, 'Learning focus:');
    }
  }

  // 3. Goals & projects
  if (!content) {
    const goalMatch = text.match(
      /\b(?:my\s+(?:main\s+)?goal\s+is\s+(?:to\s+)?|i\s+am\s+building\s+|i'm\s+working\s+on\s+)([^.!?\n]{3,110})/i,
    );
    if (goalMatch?.[1]) {
      category = 'goal';
      reason = 'Goal or project';
      content = formatCandidateContent(goalMatch[1], 'Goal / Project:');
    }
  }

  // 4. Preferences & explanation style
  if (!content) {
    const prefMatch = text.match(
      /\b(?:i\s+(?:really\s+)?(?:prefer|like|love)|my\s+fav(?:ou)?rite\s+\w+\s+is|explain\s+(?:things\s+)?(?:to\s+me\s+)?(?:with|using))\s+([^.!?\n]{2,110})/i,
    );
    const tanglishPref = text.match(/\benakku\s+([^\n.!?]{2,80}?)\s+pidikkum\b/i);
    const tamilPref = text.match(/எனக்கு\s+([^\n.!?]{2,80}?)\s+பிடிக்கும்/);
    const clause = prefMatch?.[1] || tanglishPref?.[1] || tamilPref?.[1];
    // Skip transient emotions or greetings ("I like talking to you right now")
    if (
      clause &&
      !/\b(today|right now|this moment|being sad|being angry|feeling)\b/i.test(clause)
    ) {
      category = 'preference';
      reason = 'User preference';
      if (prefMatch && /fav(?:ou)?rite/i.test(prefMatch[0])) {
        content = formatCandidateContent(prefMatch[0].replace(/^my\s+/i, "User's "));
      } else if (prefMatch && /explain/i.test(prefMatch[0])) {
        content = formatCandidateContent(clause, 'Prefers explanations with');
      } else {
        content = formatCandidateContent(clause, 'Prefers / likes');
      }
    }
  }

  // 5. Non-sensitive profile (preferred name or role)
  if (!content) {
    const nameMatch = text.match(
      /\b(?:my\s+name\s+is|call\s+me|i\s+am\s+called|en\s+peru)\s+([A-Za-z\u0B80-\u0BFF][A-Za-z\u0B80-\u0BFF\s]{1,30})(?:$|[.,!?])/i,
    );
    const roleMatch = text.match(
      /\b(?:i\s+am|i'm)\s+(?:a|an)\s+(student|beginner|developer|engineer|designer|teacher|data\s+scientist|college\s+student|school\s+student)\b/i,
    );
    if (nameMatch?.[1]) {
      const candidateName = nameMatch[1].trim();
      if (candidateName.split(/\s+/).length <= 3 && candidateName.toLowerCase() !== 'max') {
        category = 'profile';
        reason = 'Preferred name';
        content = `User's name is ${candidateName}`;
      }
    } else if (roleMatch?.[1]) {
      category = 'profile';
      reason = 'Learning profile';
      content = `User is a ${roleMatch[1].toLowerCase()}`;
    }
  }

  if (!content || content.length < 6) {
    return null;
  }

  if (containsSensitiveInfo(content).sensitive) {
    return null;
  }

  if (isDuplicateMemory(content, existingMemories)) {
    return null;
  }

  return {
    id: `cand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    content,
    category,
    reason,
    sourceText: text,
  };
}

export function isMemoryRecallQuery(query: string): boolean {
  return /\b(what\s+do\s+you\s+remember|do\s+you\s+remember|remember\s+about\s+me|what\s+is\s+my\s+(?:name|fav|favorite|favourite|goal)|what\s+am\s+i\s+learning|my\s+preferences|my\s+memories|about\s+me|nyabagam\s+iruk)\b|என்னைப்\s*பற்றி|நினைவிருக்கிறதா/i.test(
    query,
  );
}

export function retrieveRelevantMemories(
  query: string,
  memories: MemoryItem[],
  options?: { limit?: number; recentContext?: string },
): { relevantMemories: MemoryItem[]; isRecallQuery: boolean } {
  const limit = options?.limit ?? 5;
  if (!Array.isArray(memories) || memories.length === 0) {
    return { relevantMemories: [], isRecallQuery: isMemoryRecallQuery(query) };
  }

  const recallQuery = isMemoryRecallQuery(query);
  const queryKeywords = new Set(
    extractKeywords(`${query} ${options?.recentContext || ''}`),
  );
  const lowerQuery = query.toLowerCase();

  const scored = memories.map((mem) => {
    let score = 0;
    const memKeywords = mem.keywords.length > 0 ? mem.keywords : extractKeywords(mem.content);
    const lowerContent = mem.content.toLowerCase();

    for (const kw of memKeywords) {
      if (queryKeywords.has(kw)) {
        score += 3;
      } else if (lowerQuery.includes(kw)) {
        score += 1.5;
      }
    }

    for (const qk of queryKeywords) {
      if (qk.length >= 4 && lowerContent.includes(qk)) {
        score += 1;
      }
    }

    // Broad personalization match for teaching/example requests
    if (
      (mem.category === 'preference' || mem.category === 'learning' || mem.category === 'profile') &&
      /\b(explain|teach|example|recommend|suggest|help|project|study|learn|hello|hi)\b/i.test(
        lowerQuery,
      )
    ) {
      score += 1.2;
    }

    if (recallQuery) {
      score += 2.5;
    }

    // Slight boost for profile/preference context
    if (mem.category === 'profile' || mem.category === 'preference') {
      score += 0.4;
    }

    // Slight penalty if purely keyword query has 0 direct overlap and isn't a recall query
    if (!recallQuery && score < 1.2) {
      score = 0;
    }

    return { mem, score };
  });

  const matched = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.mem.updatedAt - a.mem.updatedAt)
    .slice(0, limit)
    .map((item) => item.mem);

  return { relevantMemories: matched, isRecallQuery: recallQuery };
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadMemoriesFromStorage(): {
  memories: MemoryItem[];
  status: MemoryStatusState;
} {
  const storage = getSafeLocalStorage();
  if (!storage) {
    return {
      memories: [],
      status: {
        enabled: true,
        storageMode: 'local',
        storageHealthy: false,
        errorMessage: 'Browser storage is unavailable; memories will stay in this session only.',
      },
    };
  }

  let enabled = true;
  try {
    const rawEnabled = storage.getItem(MEMORY_ENABLED_KEY);
    if (rawEnabled === 'false') {
      enabled = false;
    }
  } catch {
    // ignore flag read failure
  }

  try {
    const raw = storage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) {
      return {
        memories: [],
        status: { enabled, storageMode: 'local', storageHealthy: true },
      };
    }

    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return {
        memories: [],
        status: { enabled, storageMode: 'local', storageHealthy: true },
      };
    }

    const validCategories = new Set<MemoryCategory>([
      'preference',
      'learning',
      'profile',
      'goal',
      'note',
    ]);

    const clean: MemoryItem[] = parsed
      .filter(
        (m): m is MemoryItem =>
          Boolean(m) &&
          typeof m === 'object' &&
          typeof (m as MemoryItem).id === 'string' &&
          typeof (m as MemoryItem).content === 'string' &&
          normalizeMemoryText((m as MemoryItem).content).length > 0 &&
          !containsSensitiveInfo((m as MemoryItem).content).sensitive,
      )
      .slice(0, MAX_SAVED_MEMORIES)
      .map((m) => {
        const content = normalizeMemoryText(m.content);
        return {
          id: m.id,
          content,
          category: validCategories.has(m.category) ? m.category : 'note',
          keywords:
            Array.isArray(m.keywords) && m.keywords.length > 0
              ? m.keywords.slice(0, 12)
              : extractKeywords(content),
          createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
          updatedAt: typeof m.updatedAt === 'number' ? m.updatedAt : Date.now(),
          ...(typeof m.lastRecalledAt === 'number' ? { lastRecalledAt: m.lastRecalledAt } : {}),
        };
      });

    return {
      memories: clean,
      status: { enabled, storageMode: 'local', storageHealthy: true },
    };
  } catch {
    return {
      memories: [],
      status: {
        enabled,
        storageMode: 'local',
        storageHealthy: false,
        errorMessage: 'Could not read saved memories from storage.',
      },
    };
  }
}

export function saveMemoriesToStorage(memories: MemoryItem[]): {
  ok: boolean;
  errorMessage?: string;
} {
  const storage = getSafeLocalStorage();
  if (!storage) {
    return {
      ok: false,
      errorMessage: 'Persistent browser storage is unavailable.',
    };
  }

  try {
    const trimmed = memories.slice(0, MAX_SAVED_MEMORIES);
    storage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(trimmed));
    return { ok: true };
  } catch {
    return {
      ok: false,
      errorMessage: 'Unable to persist memory update (storage quota or permissions blocked).',
    };
  }
}

export function saveMemoryEnabledToStorage(enabled: boolean): boolean {
  const storage = getSafeLocalStorage();
  if (!storage) return false;
  try {
    storage.setItem(MEMORY_ENABLED_KEY, enabled ? 'true' : 'false');
    return true;
  } catch {
    return false;
  }
}

export function createMemoryItem(
  content: string,
  category: MemoryCategory = 'note',
): { item?: MemoryItem; error?: string } {
  const clean = normalizeMemoryText(content);
  if (clean.length < 3) {
    return { error: 'Please enter at least 3 characters to save a memory.' };
  }
  const sensitiveCheck = containsSensitiveInfo(clean);
  if (sensitiveCheck.sensitive) {
    return {
      error: `For your privacy, MAX does not store ${sensitiveCheck.reason || 'sensitive personal details'}.`,
    };
  }
  const now = Date.now();
  return {
    item: {
      id: `mem-${now}-${Math.random().toString(36).slice(2, 6)}`,
      content: clean,
      category,
      keywords: extractKeywords(clean),
      createdAt: now,
      updatedAt: now,
    },
  };
}
