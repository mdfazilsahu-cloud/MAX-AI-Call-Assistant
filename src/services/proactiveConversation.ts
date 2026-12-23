import type {
  ChatMessage,
  ChatSession,
  LanguageMode,
  LearningRule,
  MemoryItem,
  PersonalityMode,
  ProactiveInitiatePayload,
  ProactiveInitiateResponse,
  RobotEmotion,
} from '../types/robot';
import { PERSONALITY_EMOTIONS } from '../types/robot';
import {
  containsSensitiveInfo,
  extractKeywords,
  normalizeMemoryText,
} from './memoryBrain';
import { detectLocalLanguage } from './localFallback';

export const PROACTIVE_STATE_STORAGE_KEY = 'robobuddy_max_proactive_state_v1';

export interface ProactiveLedgerState {
  lastInitiatedDate: string | null;
  lastOpenedDate: string | null;
  lastOpenedAt: number | null;
  lastGreetingMessageId: string | null;
  recentOpenings: string[];
  pushEnabled: boolean;
  pushScheduleTime: string;
}

const DEFAULT_LEDGER: ProactiveLedgerState = {
  lastInitiatedDate: null,
  lastOpenedDate: null,
  lastOpenedAt: null,
  lastGreetingMessageId: null,
  recentOpenings: [],
  pushEnabled: false,
  pushScheduleTime: '09:00',
};

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDaysBetweenDateKeys(olderKey: string, newerKey: string): number {
  const olderMatch = olderKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const newerMatch = newerKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!olderMatch || !newerMatch) return 0;

  const olderMs = Date.UTC(
    Number(olderMatch[1]),
    Number(olderMatch[2]) - 1,
    Number(olderMatch[3]),
  );
  const newerMs = Date.UTC(
    Number(newerMatch[1]),
    Number(newerMatch[2]) - 1,
    Number(newerMatch[3]),
  );
  return Math.max(0, Math.round((newerMs - olderMs) / 86_400_000));
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadProactiveLedger(): ProactiveLedgerState {
  const storage = getSafeStorage();
  if (!storage) return { ...DEFAULT_LEDGER };
  try {
    const raw = storage.getItem(PROACTIVE_STATE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LEDGER };
    const parsed = JSON.parse(raw) as Partial<ProactiveLedgerState>;
    return {
      lastInitiatedDate:
        typeof parsed.lastInitiatedDate === 'string' ? parsed.lastInitiatedDate : null,
      lastOpenedDate:
        typeof parsed.lastOpenedDate === 'string' ? parsed.lastOpenedDate : null,
      lastOpenedAt: typeof parsed.lastOpenedAt === 'number' ? parsed.lastOpenedAt : null,
      lastGreetingMessageId:
        typeof parsed.lastGreetingMessageId === 'string' ? parsed.lastGreetingMessageId : null,
      recentOpenings: Array.isArray(parsed.recentOpenings)
        ? parsed.recentOpenings.filter((x): x is string => typeof x === 'string').slice(0, 6)
        : [],
      pushEnabled: Boolean(parsed.pushEnabled),
      pushScheduleTime:
        typeof parsed.pushScheduleTime === 'string' &&
        /^\d{2}:\d{2}$/.test(parsed.pushScheduleTime)
          ? parsed.pushScheduleTime
          : '09:00',
    };
  } catch {
    return { ...DEFAULT_LEDGER };
  }
}

export function saveProactiveLedger(next: ProactiveLedgerState): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(
      PROACTIVE_STATE_STORAGE_KEY,
      JSON.stringify({
        ...next,
        recentOpenings: next.recentOpenings.slice(0, 6),
      }),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function shouldInitiateProactiveConversation(params: {
  todayKey: string;
  ledger: ProactiveLedgerState;
  sessions: ChatSession[];
  fromPushNotification?: boolean;
}): {
  shouldInitiate: boolean;
  reason:
    | 'new_day'
    | 'missed_day_return'
    | 'first_visit'
    | 'push_opened'
    | 'already_initiated_today'
    | 'already_active_today';
  daysSinceLastActive: number;
  lastActiveDateKey?: string;
} {
  const { todayKey, ledger, sessions, fromPushNotification } = params;

  const alreadyHasTodayProactiveMessage = sessions.some((s) =>
    s.messages.some((m) => m.isProactive && m.proactiveDate === todayKey),
  );

  const hasUserSpokenToday = sessions.some((s) =>
    s.messages.some(
      (m) =>
        m.role === 'user' &&
        typeof m.timestamp === 'number' &&
        getLocalDateKey(new Date(m.timestamp)) === todayKey,
    ),
  );

  // Determine the user's most recent active date across persisted open ledger or real user messages
  let lastActiveDateKey = ledger.lastOpenedDate || ledger.lastInitiatedDate || undefined;
  let latestUserTimestamp = 0;
  for (const s of sessions) {
    for (const m of s.messages) {
      if (m.role === 'user' && typeof m.timestamp === 'number' && m.timestamp > latestUserTimestamp) {
        latestUserTimestamp = m.timestamp;
      }
    }
  }
  if (latestUserTimestamp > 0) {
    const userMsgDateKey = getLocalDateKey(new Date(latestUserTimestamp));
    if (!lastActiveDateKey || userMsgDateKey > lastActiveDateKey) {
      lastActiveDateKey = userMsgDateKey;
    }
  }

  const daysSinceLastActive = lastActiveDateKey
    ? getDaysBetweenDateKeys(lastActiveDateKey, todayKey)
    : 0;

  if (alreadyHasTodayProactiveMessage || ledger.lastInitiatedDate === todayKey) {
    return {
      shouldInitiate: false,
      reason: 'already_initiated_today',
      daysSinceLastActive,
      lastActiveDateKey,
    };
  }

  if (fromPushNotification) {
    return {
      shouldInitiate: true,
      reason: 'push_opened',
      daysSinceLastActive,
      lastActiveDateKey,
    };
  }

  if (hasUserSpokenToday) {
    return {
      shouldInitiate: false,
      reason: 'already_active_today',
      daysSinceLastActive,
      lastActiveDateKey,
    };
  }

  const hasAnyRealHistory = sessions.some((s) =>
    s.messages.some((m) => m.role === 'user' || (m.role === 'assistant' && m.source !== 'system')),
  );

  if (!hasAnyRealHistory && !lastActiveDateKey) {
    return {
      shouldInitiate: true,
      reason: 'first_visit',
      daysSinceLastActive: 0,
    };
  }

  if (daysSinceLastActive >= 2) {
    return {
      shouldInitiate: true,
      reason: 'missed_day_return',
      daysSinceLastActive,
      lastActiveDateKey,
    };
  }

  return {
    shouldInitiate: true,
    reason: 'new_day',
    daysSinceLastActive,
    lastActiveDateKey,
  };
}

export function extractUserNameFromMemories(memories: MemoryItem[]): string | undefined {
  for (const mem of memories) {
    const content = mem.content.trim();
    const m =
      content.match(/user(?:'s|s)?\s+name\s+is\s+([A-Za-z\u0B80-\u0BFF][A-Za-z\u0B80-\u0BFF\s]{0,28})/i) ||
      content.match(/\bname\s*:\s*([A-Za-z\u0B80-\u0BFF][A-Za-z\u0B80-\u0BFF\s]{0,28})/i) ||
      content.match(/call\s+(?:me|user)\s+([A-Za-z\u0B80-\u0BFF][A-Za-z\u0B80-\u0BFF\s]{0,28})/i);
    if (m?.[1]) {
      const candidate = m[1].replace(/[.,!?;:]+$/, '').trim();
      if (candidate && candidate.toLowerCase() !== 'max' && !containsSensitiveInfo(candidate).sensitive) {
        return candidate;
      }
    }
  }
  return undefined;
}

function summarizeConversationForContext(sessions: ChatSession[], todayKey: string): {
  summary?: string;
  lastTopics: string[];
  inferredLanguage: Exclude<LanguageMode, 'auto'>;
  isFirstVisitEver: boolean;
} {
  let latestUserMsg: ChatMessage | null = null;
  let latestReplyMsg: ChatMessage | null = null;
  let inferredLanguage: Exclude<LanguageMode, 'auto'> = 'english';
  const topicBag = new Set<string>();
  let hasRealHistory = false;

  const sortedSessions = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);

  for (const session of sortedSessions) {
    const msgs = session.messages;
    for (let i = msgs.length - 1; i >= 0; i--) {
      const msg = msgs[i];
      if (msg.isEmergencyEphemeral) continue;
      if (msg.role === 'user') {
        hasRealHistory = true;
        if (containsSensitiveInfo(msg.text).sensitive) continue;
        if (!latestUserMsg || msg.timestamp > latestUserMsg.timestamp) {
          latestUserMsg = msg;
          latestReplyMsg =
            msgs[i + 1] && msgs[i + 1].role === 'assistant' && !msgs[i + 1].isEmergencyEphemeral
              ? msgs[i + 1]
              : null;
          inferredLanguage = detectLocalLanguage(msg.text, 'auto');
        }
        for (const kw of extractKeywords(msg.text).slice(0, 4)) {
          topicBag.add(kw);
        }
      } else if (msg.role === 'assistant' && msg.source !== 'system' && msg.proactiveTopic) {
        hasRealHistory = true;
      }
    }
    if (session.title && session.title !== 'New Chat' && session.title !== 'Main Chat') {
      const cleanTitle = normalizeMemoryText(session.title).slice(0, 60);
      if (cleanTitle && !containsSensitiveInfo(cleanTitle).sensitive) {
        topicBag.add(cleanTitle);
      }
    }
  }

  let summary: string | undefined;
  if (latestUserMsg) {
    const msgDateKey = getLocalDateKey(new Date(latestUserMsg.timestamp));
    const deltaDays = getDaysBetweenDateKeys(msgDateKey, todayKey);
    const whenLabel =
      deltaDays === 0
        ? 'Earlier today'
        : deltaDays === 1
          ? 'Yesterday'
          : `${deltaDays} days ago`;
    const cleanUserText = normalizeMemoryText(latestUserMsg.text).slice(0, 140);
    const cleanReplyText = latestReplyMsg
      ? normalizeMemoryText(latestReplyMsg.text).slice(0, 110)
      : '';
    summary = cleanReplyText
      ? `${whenLabel}: User discussed "${cleanUserText}" (MAX helped with "${cleanReplyText}").`
      : `${whenLabel}: User asked "${cleanUserText}".`;
  }

  return {
    summary,
    lastTopics: Array.from(topicBag).slice(0, 6),
    inferredLanguage,
    isFirstVisitEver: !hasRealHistory,
  };
}

export function buildProactiveContextPayload(params: {
  todayKey?: string;
  localHour?: number;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  memories: MemoryItem[];
  learningRules: LearningRule[];
  sessions: ChatSession[];
  ledger: ProactiveLedgerState;
  daysSinceLastActive?: number;
  lastActiveDateKey?: string;
  isMissedDayReturn?: boolean;
  fromPushNotification?: boolean;
}): ProactiveInitiatePayload {
  const todayKey = params.todayKey || getLocalDateKey();
  const localHour = params.localHour ?? new Date().getHours();
  const userName = extractUserNameFromMemories(params.memories);

  const ongoingProjects = params.memories
    .filter((m) => m.category === 'goal' || /\b(project|app|build|upgrade|assistant|study|website|api)\b/i.test(m.content))
    .map((m) => m.content)
    .slice(0, 5);

  const preferences = params.memories
    .filter((m) => m.category === 'preference' || m.category === 'learning')
    .map((m) => m.content)
    .slice(0, 5);

  const convCtx = summarizeConversationForContext(params.sessions, todayKey);
  const resolvedLanguageMode: LanguageMode =
    params.languageMode === 'auto' ? convCtx.inferredLanguage : params.languageMode;

  return {
    dateKey: todayKey,
    localHour,
    languageMode: resolvedLanguageMode,
    personalityMode: params.personalityMode,
    ...(userName ? { userName } : {}),
    daysSinceLastActive: params.daysSinceLastActive ?? 0,
    ...(params.lastActiveDateKey ? { lastActiveDateKey: params.lastActiveDateKey } : {}),
    ...(convCtx.summary ? { lastConversationSummary: convCtx.summary } : {}),
    lastTopics: convCtx.lastTopics,
    ongoingProjects,
    preferences,
    memories: params.memories.slice(0, 10).map((m) => ({
      id: m.id,
      category: m.category,
      content: m.content,
    })),
    learningRules: params.learningRules
      .filter((r) => r.approved)
      .slice(0, 8)
      .map((r) => ({ id: r.id, category: r.category, rule: r.rule })),
    recentOpenings: params.ledger.recentOpenings.slice(0, 4),
    isMissedDayReturn: Boolean(params.isMissedDayReturn || (params.daysSinceLastActive ?? 0) >= 2),
    isFirstVisitEver: convCtx.isFirstVisitEver,
    fromPushNotification: Boolean(params.fromPushNotification),
  };
}

export function generateLocalProactiveGreeting(
  payload: ProactiveInitiatePayload,
): ProactiveInitiateResponse {
  const effectiveLang: Exclude<LanguageMode, 'auto'> =
    payload.languageMode === 'auto' ? 'english' : payload.languageMode;

  const greetingTime =
    payload.localHour < 12
      ? { en: 'Good morning', ta: 'காலை வணக்கம்', tg: 'Good morning' }
      : payload.localHour < 17
        ? { en: 'Good afternoon', ta: 'மதிய வணக்கம்', tg: 'Good afternoon' }
        : { en: 'Good evening', ta: 'மாலை வணக்கம்', tg: 'Good evening' };

  const namePart = payload.userName ? ` ${payload.userName}` : '';
  const projectHint = payload.ongoingProjects?.[0]
    ?.replace(/^Goal\s*\/\s*Project:\s*/i, '')
    .replace(/^Learning\s*focus:\s*/i, '')
    .trim();
  const topicHint = projectHint || payload.lastTopics?.[0] || payload.preferences?.[0];
  const missedDays = payload.daysSinceLastActive ?? 0;

  let reply = '';
  let proactiveTopic = topicHint || 'Daily Tech & Goals';
  let followUpTopics: string[] = [];

  if (effectiveLang === 'tanglish') {
    if (missedDays >= 2 && topicHint) {
      reply = `Hey${namePart}! Konja naal kalichu paakuren — unga ${topicHint} work epdi pogudhu? Inniku adha continue pannalama, illa oru pudhu AI topic explore pannalama?`;
    } else if (topicHint) {
      reply = `Hey${namePart}! Last time namma ${topicHint} pathi pesinom. Inniku adha next level-ku eduthutu pogalama, illa vera oru interesting technology explore pannalama?`;
    } else {
      reply = `${greetingTime.tg}${namePart}! Naan MAX AI, unga buddy ready-ah irukken. Inniku coding, AI tools, illa oru pudhu idea pathi pesalama?`;
      proactiveTopic = 'Daily AI Exploration';
    }
    followUpTopics = [
      topicHint ? `${topicHint} continue pannalam` : 'New AI tech explore pannalam',
      'Oru quick coding project start pannalam',
      'Today oru smart tip sollunga MAX',
    ];
  } else if (effectiveLang === 'tamil') {
    if (missedDays >= 2 && topicHint) {
      reply = `${greetingTime.ta}${namePart}! சில நாட்களுக்குப் பிறகு உங்களைச் சந்திப்பதில் மகிழ்ச்சி. உங்கள் "${topicHint}" முயற்சி எப்படி போகிறது? இன்று அதைத் தொடரலாமா அல்லது புதிய தொழில்நுட்பம் ஒன்றைப் பார்க்கலாமா?`;
    } else if (topicHint) {
      reply = `${greetingTime.ta}${namePart}! முன்பு நாம் "${topicHint}" பற்றிப் பேசினோம். இன்று அதைத் தொடர்ந்து செய்யலாமா அல்லது வேறு ஏதேனும் புதிய தலைப்பைப் பற்றி உரையாடலாமா?`;
    } else {
      reply = `${greetingTime.ta}${namePart}! நான் மேக்ஸ். இன்று நாம் ஒரு புதிய AI யோசனை, கோடிங், அல்லது உங்களுக்குப் பிடித்த தலைப்பைப் பற்றிப் பேசலாமா?`;
      proactiveTopic = 'தினசரி AI உரையாடல்';
    }
    followUpTopics = [
      'புதிய தொழில்நுட்பம் பற்றி பேசலாம்',
      'ஒரு சிறிய கோடிங் பயிற்சி செய்வோம்',
      'இன்று ஒரு சுவாரஸ்யமான தகவல் சொல்லு',
    ];
  } else {
    if (missedDays >= 2 && topicHint) {
      reply = `Welcome back${namePart}! It has been ${missedDays} days since we last caught up — how is "${topicHint}" coming along? Want to pick up where we left off or explore something fresh today?`;
    } else if (topicHint && !payload.isFirstVisitEver) {
      reply = `${greetingTime.en}${namePart}! Last time we touched on "${topicHint}". Would you like to build on that today or explore an exciting new idea together?`;
    } else {
      reply = `${greetingTime.en}${namePart}! I'm MAX, ready to jump in whenever you are. What would you like to explore, build, or learn together today?`;
      proactiveTopic = 'Daily Discovery';
    }
    followUpTopics = [
      topicHint ? `Continue with ${topicHint}` : 'Explore a new AI trend today',
      'Build a quick practical project',
      'Share an interesting tech idea',
    ];
  }

  const emotion: RobotEmotion =
    payload.personalityMode === 'funny'
      ? 'excited'
      : PERSONALITY_EMOTIONS[payload.personalityMode] || 'happy';

  return {
    reply,
    speechText: reply,
    emotion,
    detectedLanguage: effectiveLang,
    proactiveTopic,
    followUpTopics,
    recalledCount: payload.memories?.length ?? 0,
    source: 'local',
    brainLabel: 'Local Fallback Active',
  };
}

export interface BrowserPushSupportReport {
  supported: boolean;
  reason?: string;
  permission: NotificationPermission | 'unsupported';
  inRestrictedIframe: boolean;
}

export function detectBrowserPushSupport(): BrowserPushSupportReport {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      permission: 'unsupported',
      inRestrictedIframe: false,
      reason: 'Browser window is unavailable.',
    };
  }

  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (!window.isSecureContext) {
    return {
      supported: false,
      permission: 'unsupported',
      inRestrictedIframe: inIframe,
      reason: 'Push notifications require HTTPS or localhost.',
    };
  }

  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return {
      supported: false,
      permission: 'unsupported',
      inRestrictedIframe: inIframe,
      reason: 'This browser does not support Service Worker Web Push notifications.',
    };
  }

  const permission = Notification.permission;
  if (permission === 'denied') {
    return {
      supported: false,
      permission,
      inRestrictedIframe: inIframe,
      reason: inIframe
        ? 'Notifications are blocked inside this embedded preview or browser permissions. Open MAX AI in a standalone browser tab and allow notifications.'
        : 'Browser notifications are blocked. Allow notifications in site settings to receive proactive check-ins while closed.',
    };
  }

  return {
    supported: true,
    permission,
    inRestrictedIframe: inIframe,
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
