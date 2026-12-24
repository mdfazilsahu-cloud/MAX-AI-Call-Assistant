import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Bell,
  BellOff,
  Boxes,
  Brain,
  Briefcase,
  Cake,
  Camera,
  Gamepad2,
  Globe,
  Headphones,
  HeartPulse,
  History,
  Layers,
  LayoutGrid,
  Lightbulb,
  Mic,
  MicOff,
  Orbit,
  PhoneCall,
  RefreshCw,
  Rocket,
  ScanSearch,
  Send,
  SlidersHorizontal,
  Square,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import { BirthdayModal } from './components/BirthdayModal';
import {
  BirthdayCelebrationEffects,
  BirthdayWishCard,
} from './components/BirthdaySurpriseOverlay';
import { ChatPanel } from './components/ChatPanel';
import { DigitalTwinWorkspace } from './components/DigitalTwinWorkspace';
import { HealthGuardModal } from './components/HealthGuardModal';
import { LearningDashboard } from './components/LearningDashboard';
import { MaxAppCreator } from './components/MaxAppCreator';
import { MaxGameArena } from './components/MaxGameArena';
import { MaxUltimateHub } from './components/MaxUltimateHub';
import { MemoryDashboard } from './components/MemoryDashboard';
import { NexusProjectBuilder } from './components/NexusProjectBuilder';
import { RobotViewport } from './components/RobotViewport';
import { MaxWorldWorkspace } from './components/MaxWorldWorkspace';
import { LostAndFoundWorkspace } from './components/LostAndFoundWorkspace';
import { ParallelUniverseWorkspace } from './components/ParallelUniverseWorkspace';
import { ArCompanionWorkspace } from './components/ArCompanionWorkspace';
import { CallAssistantWorkspace } from './components/CallAssistantWorkspace';
import { CallPermissionModal } from './components/CallPermissionModal';
import { ThoughtsToCreationWorkspace } from './components/ThoughtsToCreationWorkspace';
import { WarRoomDashboard } from './components/WarRoomDashboard';
import { WorkExecutorWorkspace } from './components/WorkExecutorWorkspace';
import {
  buildBirthdayWish,
  createBirthdayEntry,
  getTodaysBirthdays,
  loadBirthdaysFromStorage,
  saveBirthdaysToStorage,
  updateBirthdayEntry,
  type BirthdayEntry,
} from './services/birthdaySurprise';
import {
  CallActionGuard,
  canAnswerCall,
  detectCallBridgeCapabilities,
  getNativeCallBridge,
  loadCallAssistantSettings,
  loadCallSummaries,
  sanitizeIncomingCallEvent,
  saveCallAssistantSettings,
  saveCallSummaries,
} from './services/callAssistantUtils';
import type {
  CallAssistantSettings,
  CallSummaryRecord,
  IncomingCallEvent,
} from './types/callAssistant';
import type { ExecutorTaskSnapshot } from './types/executor';
import type {
  HealthGuardPrivacySettings,
  HealthGuardResponse,
  TrustedEmergencyContact,
} from './types/healthGuard';
import { EXPRESSION_TO_ROBOT_EMOTION } from './services/gameArenaData';
import type { MaxGameReaction } from './types/gameArena';
import type { NexusProjectSnapshot } from './types/nexus';
import {
  ApiError,
  clearClientCooldowns,
  deriveBrainUiState,
  fetchBrainStatus,
  fetchProactivePushCapabilities,
  initiateProactiveConversation,
  isQuotaError,
  recoverPrimaryBrain,
  sendTestProactivePush,
  streamChatMessage,
  subscribeProactivePush,
  unsubscribeProactivePush,
} from './services/api';
import {
  buildProactiveContextPayload,
  detectBrowserPushSupport,
  extractUserNameFromMemories,
  getLocalDateKey,
  loadProactiveLedger,
  saveProactiveLedger,
  shouldInitiateProactiveConversation,
  urlBase64ToUint8Array,
  type ProactiveLedgerState,
} from './services/proactiveConversation';
import { detectTextEmotion } from './services/emotionDetection';
import {
  clearAllHealthGuardData,
  coordinateEmergencyResponse,
  isExplicitSosCommand,
  loadHealthPrivacySettings,
  saveHealthPrivacySettings,
} from './services/healthGuard';
import {
  containsSensitiveInfo,
  createMemoryItem,
  detectMemoryCandidate,
  extractKeywords,
  isDuplicateMemory,
  loadMemoriesFromStorage,
  normalizeMemoryText,
  retrieveRelevantMemories,
  saveMemoriesToStorage,
  saveMemoryEnabledToStorage,
} from './services/memoryBrain';
import {
  analyzeMistakePatterns,
  containsCoreOverrideAttempt,
  createFeedbackEntry,
  createHistoryEntry,
  createLearningRule,
  detectUserCorrectionSignal,
  generateImprovementSuggestions,
  isDuplicateRule,
  loadLearningStateFromStorage,
  MAX_FEEDBACK_ITEMS,
  MAX_IMPROVEMENT_HISTORY,
  MAX_LEARNING_RULES,
  normalizeRuleText,
  retrieveRelevantLearningRules,
  saveDismissedPatternsToStorage,
  saveFeedbackToStorage,
  saveLearningEnabledToStorage,
  saveLearningHistoryToStorage,
  saveLearningRulesToStorage,
} from './services/selfImproving';
import { MaxSpeechPlayer } from './services/speechAudio';
import { MaxVoiceInput } from './services/voiceInput';
import {
  PERSONALITY_EMOTIONS,
  PERSONALITY_LABELS,
  type AssistantSettings,
  type ChatMessage,
  type ChatSession,
  type DualBrainStatus,
  type FeedbackCategory,
  type FeedbackEntry,
  type FeedbackRating,
  type ImprovementHistoryEntry,
  type ImprovementSuggestion,
  type LanguageMode,
  type LearningRule,
  type LearningStorageStatus,
  type MemoryCategory,
  type MemoryItem,
  type MemoryStatusState,
  type PendingMemoryCandidate,
  type PersonalityMode,
  type ProactiveInitiateResponse,
  type RobotEmotion,
  type WarRoomResponse,
} from './types/robot';

const LEGACY_STORAGE_KEY = 'robobuddy_max_history_v1';
const SESSIONS_STORAGE_KEY = 'robobuddy_max_sessions_v1';
const ACTIVE_SESSION_KEY = 'robobuddy_max_active_session_v1';
const PERSONALITY_STORAGE_KEY = 'robobuddy_max_personality_v1';
const LANGUAGE_STORAGE_KEY = 'robobuddy_max_language_v1';
const SETTINGS_STORAGE_KEY = 'robobuddy_max_settings_v1';

const WELCOME_GREETING = "Hi! I'm MAX, your AI buddy!";

const PERSONALITY_MODES: Array<{ id: PersonalityMode; label: string }> = [
  { id: 'friendly', label: PERSONALITY_LABELS.friendly },
  { id: 'funny', label: PERSONALITY_LABELS.funny },
  { id: 'teacher', label: PERSONALITY_LABELS.teacher },
  { id: 'professional', label: PERSONALITY_LABELS.professional },
];

const LANGUAGE_MODES: Array<{ id: LanguageMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'english', label: 'English' },
  { id: 'tamil', label: 'தமிழ்' },
  { id: 'tanglish', label: 'Tanglish' },
];

const VOICE_SPEED_OPTIONS = [0.85, 1, 1.15, 1.3];

const DEFAULT_SETTINGS: AssistantSettings = {
  webSearchEnabled: false,
  autoListen: false,
  voiceSpeed: 1,
};

interface LocalModeState {
  active: boolean;
  reason: string;
  isQuota?: boolean;
  retryAt: number;
}

// StrictMode-safe module lock so opening MAX AI executes at most one proactive startup initiation per day/load
let activeProactiveBootRun: {
  dateKey: string;
  promise: Promise<{
    startedInLocalMode: boolean;
    proactiveResult: ProactiveInitiateResponse | null;
    proactiveDateKey: string;
    skipped: boolean;
  }>;
} | null = null;

function createWelcomeMessage(): ChatMessage {
  return {
    id: `max-welcome-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'assistant',
    text: WELCOME_GREETING,
    speechText: WELCOME_GREETING,
    emotion: 'happy',
    detectedLanguage: 'english',
    source: 'system',
    timestamp: Date.now(),
  };
}

function createSession(title = 'New Chat'): ChatSession {
  const now = Date.now();
  return {
    id: `session-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    createdAt: now,
    updatedAt: now,
    messages: [createWelcomeMessage()],
  };
}

function sanitizeMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is ChatMessage =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof (m as ChatMessage).id === 'string' &&
        ((m as ChatMessage).role === 'user' || (m as ChatMessage).role === 'assistant') &&
        typeof (m as ChatMessage).text === 'string' &&
        (m as ChatMessage).text.trim().length > 0,
    )
    .map((m) => ({ ...m, isStreaming: false }));
}

function loadInitialSessions(): { sessions: ChatSession[]; activeId: string } {
  try {
    const rawSessions = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (rawSessions) {
      const parsed = JSON.parse(rawSessions) as ChatSession[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const cleanSessions = parsed
          .filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages))
          .map((s) => {
            const validMsgs = sanitizeMessages(s.messages);
            return {
              id: s.id,
              title: typeof s.title === 'string' && s.title.trim() ? s.title : 'Chat',
              createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
              updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(),
              messages: validMsgs.length > 0 ? validMsgs : [createWelcomeMessage()],
            };
          });
        if (cleanSessions.length > 0) {
          const savedActive = localStorage.getItem(ACTIVE_SESSION_KEY);
          const matchedActive = cleanSessions.find((s) => s.id === savedActive)?.id;
          return {
            sessions: cleanSessions,
            activeId: matchedActive || cleanSessions[0].id,
          };
        }
      }
    }

    // Seamless migration from legacy single-history storage
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacyMsgs = sanitizeMessages(JSON.parse(legacyRaw));
      if (legacyMsgs.length > 0) {
        const firstUserMsg = legacyMsgs.find((m) => m.role === 'user')?.text.trim();
        const title = firstUserMsg ? firstUserMsg.slice(0, 34) : 'Main Chat';
        const migrated: ChatSession = {
          id: `session-${Date.now()}`,
          title,
          createdAt: legacyMsgs[0].timestamp || Date.now(),
          updatedAt: legacyMsgs[legacyMsgs.length - 1].timestamp || Date.now(),
          messages: legacyMsgs,
        };
        return { sessions: [migrated], activeId: migrated.id };
      }
    }
  } catch {
    // ignore storage errors
  }

  const initial = createSession('Main Chat');
  return { sessions: [initial], activeId: initial.id };
}

function loadInitialPersonalityMode(): PersonalityMode {
  try {
    const saved = localStorage.getItem(PERSONALITY_STORAGE_KEY);
    if (
      saved === 'friendly' ||
      saved === 'funny' ||
      saved === 'teacher' ||
      saved === 'professional'
    ) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'friendly';
}

function loadInitialLanguageMode(): LanguageMode {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (
      saved === 'auto' ||
      saved === 'english' ||
      saved === 'tamil' ||
      saved === 'tanglish'
    ) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function loadInitialSettings(): AssistantSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
      return {
        webSearchEnabled: false,
        autoListen: Boolean(parsed.autoListen),
        voiceSpeed:
          typeof parsed.voiceSpeed === 'number' &&
          parsed.voiceSpeed >= 0.7 &&
          parsed.voiceSpeed <= 1.5
            ? parsed.voiceSpeed
            : 1,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_SETTINGS };
}

function toCaptionPreview(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '[Code snippet]')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function App() {
  const initialSessionBundle = useRef(loadInitialSessions()).current;
  const initialMemoryBundle = useRef(loadMemoriesFromStorage()).current;
  const initialLearningBundle = useRef(loadLearningStateFromStorage()).current;
  const [sessions, setSessions] = useState<ChatSession[]>(initialSessionBundle.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(initialSessionBundle.activeId);
  const [memories, setMemories] = useState<MemoryItem[]>(initialMemoryBundle.memories);
  const [memoryStatus, setMemoryStatus] = useState<MemoryStatusState>(initialMemoryBundle.status);
  const [memoryDashboardOpen, setMemoryDashboardOpen] = useState(false);
  const [warRoomOpen, setWarRoomOpen] = useState(false);
  const [nexusBuilderOpen, setNexusBuilderOpen] = useState(false);
  const [workExecutorOpen, setWorkExecutorOpen] = useState(false);
  const [digitalTwinOpen, setDigitalTwinOpen] = useState(false);
  const [gameArenaOpen, setGameArenaOpen] = useState(false);
  const [ultimateHubOpen, setUltimateHubOpen] = useState(false);
  const [appCreatorOpen, setAppCreatorOpen] = useState(false);
  const [thoughtsToCreationOpen, setThoughtsToCreationOpen] = useState(false);
  const [maxWorldOpen, setMaxWorldOpen] = useState(false);
  const [parallelUniverseOpen, setParallelUniverseOpen] = useState(false);
  const [lostFoundOpen, setLostFoundOpen] = useState(false);
  const [arCompanionOpen, setArCompanionOpen] = useState(false);
  const [callAssistantOpen, setCallAssistantOpen] = useState(false);
  const [bridgeRefreshTick, setBridgeRefreshTick] = useState(0);
  const [callAssistantSettings, setCallAssistantSettings] = useState<CallAssistantSettings>(() =>
    loadCallAssistantSettings(),
  );
  const [callSummaries, setCallSummaries] = useState<CallSummaryRecord[]>(() =>
    loadCallSummaries(),
  );
  const [pendingIncomingCall, setPendingIncomingCall] = useState<IncomingCallEvent | null>(null);
  const [activeNativeCall, setActiveNativeCall] = useState<IncomingCallEvent | null>(null);
  const callActionGuardRef = useRef(new CallActionGuard());
  const callAssistantSettingsRef = useRef(callAssistantSettings);
  callAssistantSettingsRef.current = callAssistantSettings;
  const [healthGuardOpen, setHealthGuardOpen] = useState(false);
  const [healthGuardResponse, setHealthGuardResponse] = useState<HealthGuardResponse | null>(null);
  const [healthPrivacySettings, setHealthPrivacySettings] = useState<HealthGuardPrivacySettings>(
    () => loadHealthPrivacySettings(),
  );
  const [birthdays, setBirthdays] = useState<BirthdayEntry[]>(() => loadBirthdaysFromStorage());
  const [birthdayModalOpen, setBirthdayModalOpen] = useState(false);
  const [birthdaySurpriseOpen, setBirthdaySurpriseOpen] = useState(false);
  const [celebratingBirthday, setCelebratingBirthday] = useState<BirthdayEntry | null>(null);
  const [birthdayStorageError, setBirthdayStorageError] = useState<string | null>(null);
  const [pendingMemory, setPendingMemory] = useState<PendingMemoryCandidate | null>(null);

  const [feedbacks, setFeedbacks] = useState<FeedbackEntry[]>(initialLearningBundle.feedbacks);
  const [learningRules, setLearningRules] = useState<LearningRule[]>(initialLearningBundle.rules);
  const [learningHistory, setLearningHistory] = useState<ImprovementHistoryEntry[]>(
    initialLearningBundle.history,
  );
  const [dismissedPatterns, setDismissedPatterns] = useState<string[]>(
    initialLearningBundle.dismissedPatterns,
  );
  const [learningStatus, setLearningStatus] = useState<LearningStorageStatus>(
    initialLearningBundle.status,
  );
  const [learningDashboardOpen, setLearningDashboardOpen] = useState(false);

  const mistakePatterns = useMemo(() => analyzeMistakePatterns(feedbacks), [feedbacks]);
  const improvementSuggestions = useMemo(
    () => generateImprovementSuggestions(mistakePatterns, learningRules, dismissedPatterns),
    [mistakePatterns, learningRules, dismissedPatterns],
  );
  const pendingSuggestion: ImprovementSuggestion | null =
    learningStatus.enabled && improvementSuggestions.length > 0
      ? improvementSuggestions[0]
      : null;
  const approvedRulesCount = useMemo(
    () => learningRules.filter((r) => r.approved).length,
    [learningRules],
  );

  const [inputText, setInputText] = useState('');
  const [languageMode, setLanguageMode] = useState<LanguageMode>(loadInitialLanguageMode);
  const [personalityMode, setPersonalityMode] = useState<PersonalityMode>(
    loadInitialPersonalityMode,
  );
  const [settings, setSettings] = useState<AssistantSettings>(loadInitialSettings);
  const [emotion, setEmotion] = useState<RobotEmotion>(
    () => PERSONALITY_EMOTIONS[loadInitialPersonalityMode()],
  );
  const [isThinking, setIsThinking] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'listening' | 'transcribing'>('idle');
  const [speechLevel, setSpeechLevel] = useState(0);
  const [speechRoundness, setSpeechRoundness] = useState(0.5);
  const [isMuted, setIsMuted] = useState(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [featuresMenuOpen, setFeaturesMenuOpen] = useState(false);
  const [hologramMode, setHologramMode] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [localMode, setLocalMode] = useState<LocalModeState>({
    active: false,
    reason: '',
    retryAt: 0,
  });
  const [localBannerDismissed, setLocalBannerDismissed] = useState(false);
  const [dualBrainStatus, setDualBrainStatus] = useState<DualBrainStatus | null>(null);
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);
  const [isRetryingGemini, setIsRetryingGemini] = useState(false);
  const [proactiveLedger, setProactiveLedger] = useState<ProactiveLedgerState>(() =>
    loadProactiveLedger(),
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [pushBrowserSupport, setPushBrowserSupport] = useState(() =>
    detectBrowserPushSupport(),
  );

  const speechPlayerRef = useRef<MaxSpeechPlayer | null>(null);
  const voiceInputRef = useRef<MaxVoiceInput | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const proactiveAbortRef = useRef<AbortController | null>(null);
  const userSubmittedDuringBootRef = useRef(false);
  const autoListenTimerRef = useRef<number | null>(null);
  const birthdayAutoTriggeredRef = useRef(false);
  const birthdayActiveRef = useRef(false);
  birthdayActiveRef.current = birthdaySurpriseOpen;
  const birthdaysRef = useRef(birthdays);
  birthdaysRef.current = birthdays;

  const todaysBirthdays = useMemo(() => getTodaysBirthdays(birthdays), [birthdays]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  const messages = activeSession?.messages ?? [createWelcomeMessage()];

  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSession?.id || activeSessionId;
  const memoriesRef = useRef(memories);
  memoriesRef.current = memories;
  const memoryStatusRef = useRef(memoryStatus);
  memoryStatusRef.current = memoryStatus;
  const feedbacksRef = useRef(feedbacks);
  feedbacksRef.current = feedbacks;
  const learningRulesRef = useRef(learningRules);
  learningRulesRef.current = learningRules;
  const learningHistoryRef = useRef(learningHistory);
  learningHistoryRef.current = learningHistory;
  const dismissedPatternsRef = useRef(dismissedPatterns);
  dismissedPatternsRef.current = dismissedPatterns;
  const learningStatusRef = useRef(learningStatus);
  learningStatusRef.current = learningStatus;
  const localModeRef = useRef(localMode);
  localModeRef.current = localMode;
  const personalityModeRef = useRef(personalityMode);
  personalityModeRef.current = personalityMode;
  const languageModeRef = useRef(languageMode);
  languageModeRef.current = languageMode;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const isThinkingRef = useRef(isThinking);
  isThinkingRef.current = isThinking;
  const dualBrainStatusRef = useRef(dualBrainStatus);
  dualBrainStatusRef.current = dualBrainStatus;

  // Persist sessions & active session (excluding ephemeral health emergency notices for strict privacy).
  // Skip synchronous JSON.stringify/localStorage writes while actively streaming tokens so 3D animations stay smooth.
  useEffect(() => {
    if (isStreaming) return;
    try {
      const trimmedSessions = sessions.slice(0, 20).map((s) => ({
        ...s,
        messages: s.messages
          .filter((m) => !m.isEmergencyEphemeral)
          .slice(-60)
          .map((m) => ({ ...m, isStreaming: false })),
      }));
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(trimmedSessions));
      localStorage.setItem(ACTIVE_SESSION_KEY, activeSessionId);
    } catch {
      // ignore storage quota errors
    }
  }, [sessions, activeSessionId, isStreaming]);

  // Persist personality mode across reloads
  useEffect(() => {
    try {
      localStorage.setItem(PERSONALITY_STORAGE_KEY, personalityMode);
    } catch {
      // ignore storage errors
    }
  }, [personalityMode]);

  // Persist language mode across reloads
  useEffect(() => {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, languageMode);
    } catch {
      // ignore storage errors
    }
  }, [languageMode]);

  // Persist assistant settings across reloads
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  const updateSessionMessages = useCallback(
    (
      sessionId: string,
      updater: (prev: ChatMessage[]) => ChatMessage[],
      firstUserTitleHint?: string,
    ) => {
      setSessions((prevSessions) =>
        prevSessions.map((session) => {
          if (session.id !== sessionId) return session;
          const nextMsgs = updater(session.messages);
          let nextTitle = session.title;
          if (
            firstUserTitleHint &&
            (session.title === 'New Chat' || session.title === 'Main Chat') &&
            !session.messages.some((m) => m.role === 'user')
          ) {
            const cleanHint = firstUserTitleHint.trim().replace(/\s+/g, ' ');
            nextTitle = cleanHint.length > 34 ? `${cleanHint.slice(0, 34)}…` : cleanHint;
          }
          return {
            ...session,
            title: nextTitle,
            updatedAt: Date.now(),
            messages: nextMsgs,
          };
        }),
      );
    },
    [],
  );

  const handleSelectPersonality = useCallback((nextMode: PersonalityMode) => {
    setPersonalityMode(nextMode);
    setEmotion(PERSONALITY_EMOTIONS[nextMode]);
  }, []);

  const handleSelectRobotEmotion = useCallback((next: RobotEmotion) => {
    setIsThinking(false);
    setEmotion(next);
  }, []);

  const clearAutoListenTimer = useCallback(() => {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  }, []);

  const startVoiceCaptureRef = useRef<() => Promise<void>>(async () => {});

  const speakMessage = useCallback(
    (
      text: string,
      lang?: string,
      preferLocalVoice = false,
      options?: {
        triggerAutoListenOnEnd?: boolean;
        personality?: PersonalityMode;
        suppressAutoplayError?: boolean;
        onEnded?: () => void;
      },
    ) => {
      const player = speechPlayerRef.current;
      if (!player) return;

      clearAutoListenTimer();

      player.speak(
        text,
        lang,
        {
          onStart: () => {
            setIsSpeaking(true);
            setNeedsAudioUnlock(false);
          },
          onLipSync: ({ level, roundness }) => {
            setSpeechLevel(level);
            setSpeechRoundness(roundness);
          },
          onEnd: () => {
            setIsSpeaking(false);
            setSpeechLevel(0);
            setSpeechRoundness(0.5);
            options?.onEnded?.();

            if (
              options?.triggerAutoListenOnEnd &&
              settingsRef.current.autoListen &&
              !isMutedRef.current &&
              !isThinkingRef.current &&
              !voiceInputRef.current?.isActive()
            ) {
              clearAutoListenTimer();
              autoListenTimerRef.current = window.setTimeout(() => {
                autoListenTimerRef.current = null;
                if (
                  settingsRef.current.autoListen &&
                  !isMutedRef.current &&
                  !isThinkingRef.current &&
                  !voiceInputRef.current?.isActive()
                ) {
                  void startVoiceCaptureRef.current();
                }
              }, 380);
            }
          },
          onAutoplayBlocked: () => {
            setIsSpeaking(false);
            setSpeechLevel(0);
            setSpeechRoundness(0.5);
            setNeedsAudioUnlock(true);
          },
          onError: (msg) => {
            setIsSpeaking(false);
            setSpeechLevel(0);
            setSpeechRoundness(0.5);
            setErrorBanner(msg);
          },
        },
        {
          preferBrowserSynth: preferLocalVoice || localModeRef.current.active,
          personalityMode: options?.personality || personalityModeRef.current,
          voiceRate: settingsRef.current.voiceSpeed,
          suppressAutoplayError: Boolean(options?.suppressAutoplayError),
        },
      );
    },
    [clearAutoListenTimer],
  );

  // Initialize speech & voice controllers, verify Gemini health, and automatically trigger Proactive Daily Conversation
  useEffect(() => {
    const player = new MaxSpeechPlayer();
    const voice = new MaxVoiceInput();
    speechPlayerRef.current = player;
    voiceInputRef.current = voice;

    setPushBrowserSupport(detectBrowserPushSupport());

    const urlParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const fromPushNotification = urlParams?.get('proactive_push') === '1';
    if (fromPushNotification && typeof window !== 'undefined') {
      try {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl || '/');
      } catch {
        // ignore history error
      }
    }

    let cancelled = false;
    const todayKey = getLocalDateKey();

    if (!activeProactiveBootRun || activeProactiveBootRun.dateKey !== todayKey) {
      const bootPromise = (async () => {
        let startInLocalMode = false;
        let resolvedStatus: DualBrainStatus | null = null;
        let hasApiKey = false;
        let chatCooldownSec = 0;

        try {
          const res = await fetch('/api/health', { headers: { Accept: 'application/json' } });
          if (res.ok) {
            const health = (await res.json()) as {
              hasApiKey?: boolean;
              geminiVerified?: boolean;
              chatCooldownSeconds?: number;
              dualBrain?: DualBrainStatus;
            };
            hasApiKey = Boolean(health.hasApiKey);
            chatCooldownSec = health.chatCooldownSeconds ?? 0;
            if (health.dualBrain) {
              resolvedStatus = health.dualBrain;
              if (!cancelled) setDualBrainStatus(health.dualBrain);
            }

            if (!hasApiKey) {
              startInLocalMode = true;
              if (!cancelled) {
                setLocalMode({
                  active: true,
                  reason:
                    health.dualBrain?.primary.lastErrorReason ||
                    'Gemini API key is not configured on the server.',
                  isQuota: false,
                  retryAt: Date.now() + 60_000,
                });
              }
            } else if (!health.dualBrain?.primary.verifiedWorking || health.dualBrain.activeBrain !== 'primary') {
              if (!cancelled) setIsRetryingGemini(true);
              try {
                const recovery = await recoverPrimaryBrain();
                if (recovery.dualBrain) {
                  resolvedStatus = recovery.dualBrain;
                  if (!cancelled) setDualBrainStatus(recovery.dualBrain);
                }
                if (!recovery.recovered && recovery.dualBrain?.activeBrain !== 'backup') {
                  startInLocalMode = true;
                  const cooldownSec =
                    recovery.dualBrain?.primary.cooldownRemainingSeconds ||
                    chatCooldownSec ||
                    45;
                  const reasonText =
                    recovery.reason ||
                    recovery.dualBrain?.primary.lastErrorReason ||
                    'Gemini API verification failed.';
                  if (!cancelled) {
                    setLocalMode({
                      active: true,
                      reason: reasonText,
                      isQuota:
                        recovery.dualBrain?.uiState === 'gemini_quota_exhausted' ||
                        /quota|429/i.test(reasonText),
                      retryAt: Date.now() + cooldownSec * 1000,
                    });
                  }
                }
              } catch (probeErr) {
                startInLocalMode = true;
                if (!cancelled) {
                  setLocalMode({
                    active: true,
                    reason:
                      probeErr instanceof Error
                        ? probeErr.message
                        : 'Unable to reach Gemini backend verification.',
                    isQuota: isQuotaError(probeErr),
                    retryAt: Date.now() + 45_000,
                  });
                }
              } finally {
                if (!cancelled) setIsRetryingGemini(false);
              }
            }
          }
        } catch {
          startInLocalMode = true;
          if (!cancelled) {
            setLocalMode({
              active: true,
              reason: 'Backend connectivity check failed.',
              isQuota: false,
              retryAt: Date.now() + 30_000,
            });
          }
        }

        const currentLedger = loadProactiveLedger();
        const decision = shouldInitiateProactiveConversation({
          todayKey,
          ledger: currentLedger,
          sessions: sessionsRef.current,
          fromPushNotification,
        });

        // Always update lastOpened ledger honestly even when today's proactive greeting already ran
        const openedLedger: ProactiveLedgerState = {
          ...currentLedger,
          lastOpenedDate: todayKey,
          lastOpenedAt: Date.now(),
        };
        saveProactiveLedger(openedLedger);

        if (!decision.shouldInitiate || userSubmittedDuringBootRef.current) {
          return {
            startedInLocalMode: startInLocalMode,
            proactiveResult: null,
            proactiveDateKey: todayKey,
            skipped: true,
          };
        }

        // Real automatic proactive initiation via Gemini Primary (Local Fallback only if unavailable)
        const contextPayload = buildProactiveContextPayload({
          todayKey,
          localHour: new Date().getHours(),
          languageMode: languageModeRef.current,
          personalityMode: personalityModeRef.current,
          memories: memoriesRef.current,
          learningRules: learningRulesRef.current.filter((r) => r.approved),
          sessions: sessionsRef.current,
          ledger: openedLedger,
          daysSinceLastActive: decision.daysSinceLastActive,
          lastActiveDateKey: decision.lastActiveDateKey,
          isMissedDayReturn: decision.reason === 'missed_day_return',
          fromPushNotification,
        });

        if (!cancelled) {
          setIsThinking(true);
        }

        let proactiveResult: ProactiveInitiateResponse | null = null;
        const canTryBackend = !startInLocalMode || Boolean(resolvedStatus?.backup.configured);

        if (canTryBackend) {
          const abortCtrl = new AbortController();
          proactiveAbortRef.current = abortCtrl;
          try {
            proactiveResult = await initiateProactiveConversation(contextPayload, {
              signal: abortCtrl.signal,
            });
            if (proactiveResult.dualBrain && !cancelled) {
              setDualBrainStatus(proactiveResult.dualBrain);
            }
          } catch (proErr) {
            if (proErr instanceof ApiError && proErr.dualBrain && !cancelled) {
              setDualBrainStatus(proErr.dualBrain);
            }
            if (proErr instanceof ApiError && proErr.code === 'ABORTED_BY_USER') {
              return {
                startedInLocalMode: startInLocalMode,
                proactiveResult: null,
                proactiveDateKey: todayKey,
                skipped: true,
              };
            }
            startInLocalMode = true;
            if (!cancelled) {
              const reason =
                proErr instanceof Error ? proErr.message : 'Gemini unavailable for proactive greeting.';
              const retrySec =
                proErr instanceof ApiError && proErr.retryAfterSeconds
                  ? proErr.retryAfterSeconds
                  : 45;
              setLocalMode({
                active: true,
                reason,
                isQuota: isQuotaError(proErr),
                retryAt: Date.now() + retrySec * 1000,
              });
            }
          } finally {
            if (proactiveAbortRef.current === abortCtrl) {
              proactiveAbortRef.current = null;
            }
          }
        }

        // Never fabricate a local proactive greeting when Gemini is unavailable.
        return {
          startedInLocalMode: startInLocalMode,
          proactiveResult,
          proactiveDateKey: todayKey,
          skipped: false,
        };
      })();

      activeProactiveBootRun = { dateKey: todayKey, promise: bootPromise };
    }

    void activeProactiveBootRun.promise.then((bootOutcome) => {
      if (cancelled) return;
      setIsThinking(false);

      if (
        bootOutcome.skipped ||
        !bootOutcome.proactiveResult ||
        userSubmittedDuringBootRef.current
      ) {
        return;
      }

      const res = bootOutcome.proactiveResult;
      const msgId = `max-proactive-${bootOutcome.proactiveDateKey}-${Date.now()}`;
      const proactiveMsg: ChatMessage = {
        id: msgId,
        role: 'assistant',
        text: res.reply,
        speechText: res.speechText,
        emotion: res.emotion || 'happy',
        detectedLanguage: res.detectedLanguage,
        personality: personalityModeRef.current,
        source: res.source || 'gemini',
        ...(res.brainLabel ? { brainLabel: res.brainLabel } : {}),
        ...(res.brainProvider ? { brainProvider: res.brainProvider } : {}),
        ...(res.model ? { model: res.model } : {}),
        ...(res.recalledCount > 0 ? { recalledCount: res.recalledCount } : {}),
        isProactive: true,
        proactiveDate: bootOutcome.proactiveDateKey,
        proactiveTopic: res.proactiveTopic,
        followUpTopics: res.followUpTopics,
        timestamp: Date.now(),
      };

      const latestLedger = loadProactiveLedger();
      const targetAlreadyHasToday = sessionsRef.current.some((s) =>
        s.messages.some((m) => m.isProactive && m.proactiveDate === bootOutcome.proactiveDateKey),
      );

      if (!targetAlreadyHasToday && latestLedger.lastInitiatedDate !== bootOutcome.proactiveDateKey) {
        const targetSessionId = activeSessionIdRef.current;
        updateSessionMessages(targetSessionId, (prev) => {
          // If this session only has the static placeholder greeting, replace it smoothly with MAX's personalized daily opener
          if (prev.length === 1 && prev[0]?.source === 'system') {
            return [proactiveMsg];
          }
          return [...prev, proactiveMsg];
        });

        const updatedLedger: ProactiveLedgerState = {
          ...latestLedger,
          lastInitiatedDate: bootOutcome.proactiveDateKey,
          lastOpenedDate: bootOutcome.proactiveDateKey,
          lastOpenedAt: Date.now(),
          lastGreetingMessageId: msgId,
          recentOpenings: [res.reply, ...latestLedger.recentOpenings].slice(0, 6),
        };
        saveProactiveLedger(updatedLedger);
        setProactiveLedger(updatedLedger);
        if (!birthdayActiveRef.current && getTodaysBirthdays(birthdaysRef.current).length === 0) {
          setEmotion(proactiveMsg.emotion || 'happy');

          if (!isMutedRef.current) {
            speakMessage(
              res.speechText || res.reply,
              res.detectedLanguage,
              res.source === 'local' || bootOutcome.startedInLocalMode,
              { suppressAutoplayError: true, personality: personalityModeRef.current },
            );
          }
        }
      }
    });

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; body?: string; topic?: string } | null;
      if (payload?.type === 'MAX_PROACTIVE_PUSH_OPENED' && payload.body) {
        setEmotion('happy');
      }
    };
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    }

    const handleFirstUnlock = async () => {
      if (!speechPlayerRef.current) return;
      speechPlayerRef.current.unlockAudio();
      const resumed = await speechPlayerRef.current.unlockAndPlayPending();
      if (resumed) {
        setNeedsAudioUnlock(false);
      }
    };

    window.addEventListener('pointerdown', handleFirstUnlock, { passive: true });
    window.addEventListener('keydown', handleFirstUnlock);

    return () => {
      cancelled = true;
      clearAutoListenTimer();
      streamAbortRef.current?.abort();
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
      }
      window.removeEventListener('pointerdown', handleFirstUnlock);
      window.removeEventListener('keydown', handleFirstUnlock);
      player.dispose();
      voice.cancel();
    };
  }, [clearAutoListenTimer, speakMessage, updateSessionMessages]);

  // Trigger Birthday Surprise celebration with happy expression + personalized MAX voice wish
  const triggerBirthdayCelebration = useCallback(
    (entry: BirthdayEntry, options?: { auto?: boolean }) => {
      setCelebratingBirthday(entry);
      setBirthdaySurpriseOpen(true);
      birthdayActiveRef.current = true;
      setBirthdayModalOpen(false);
      setEmotion('happy');

      const wish = buildBirthdayWish(entry.friendName);
      const isAuto = Boolean(options?.auto);

      if (!isAuto && isMutedRef.current) {
        setIsMuted(false);
        isMutedRef.current = false;
        speechPlayerRef.current?.setMuted(false);
      }

      if (!isAuto) {
        speechPlayerRef.current?.unlockAudio();
      }

      if (!isMutedRef.current) {
        speakMessage(wish.speechText, 'english', localModeRef.current.active, {
          suppressAutoplayError: isAuto,
          personality: 'friendly',
        });
      }
    },
    [speakMessage],
  );

  // Automatically activate Birthday Surprise Mode on startup when a saved friend's birthday arrives
  useEffect(() => {
    if (birthdayAutoTriggeredRef.current) return;
    const matches = getTodaysBirthdays(birthdaysRef.current);
    if (matches.length === 0) return;

    birthdayAutoTriggeredRef.current = true;
    const first = matches[0];
    setEmotion('happy');
    setCelebratingBirthday(first);
    setBirthdaySurpriseOpen(true);
    birthdayActiveRef.current = true;

    const timer = window.setTimeout(() => {
      if (!isMutedRef.current) {
        const wish = buildBirthdayWish(first.friendName);
        speakMessage(wish.speechText, 'english', localModeRef.current.active, {
          suppressAutoplayError: true,
          personality: 'friendly',
        });
      }
    }, 650);

    return () => {
      window.clearTimeout(timer);
    };
  }, [speakMessage]);

  const handleAddBirthday = useCallback(
    (friendName: string, birthdayDate: string): { error?: string } => {
      const result = createBirthdayEntry(friendName, birthdayDate, birthdaysRef.current);
      if (result.error || !result.entry) {
        return { error: result.error || 'Could not save birthday.' };
      }
      const next = [result.entry, ...birthdaysRef.current];
      setBirthdays(next);
      const persisted = saveBirthdaysToStorage(next);
      setBirthdayStorageError(persisted.ok ? null : persisted.errorMessage || null);
      return {};
    },
    [],
  );

  const handleUpdateBirthday = useCallback(
    (id: string, friendName: string, birthdayDate: string): { error?: string } => {
      const result = updateBirthdayEntry(id, friendName, birthdayDate, birthdaysRef.current);
      if (result.error || !result.entries || !result.updated) {
        return { error: result.error || 'Could not update birthday.' };
      }
      setBirthdays(result.entries);
      if (celebratingBirthday?.id === id) {
        setCelebratingBirthday(result.updated);
      }
      const persisted = saveBirthdaysToStorage(result.entries);
      setBirthdayStorageError(persisted.ok ? null : persisted.errorMessage || null);
      return {};
    },
    [celebratingBirthday],
  );

  const handleDeleteBirthday = useCallback(
    (id: string) => {
      const next = birthdaysRef.current.filter((entry) => entry.id !== id);
      setBirthdays(next);
      const persisted = saveBirthdaysToStorage(next);
      setBirthdayStorageError(persisted.ok ? null : persisted.errorMessage || null);
      if (celebratingBirthday?.id === id) {
        const remainingToday = getTodaysBirthdays(next);
        if (remainingToday.length > 0 && birthdaySurpriseOpen) {
          setCelebratingBirthday(remainingToday[0]);
        } else {
          setBirthdaySurpriseOpen(false);
          setCelebratingBirthday(null);
        }
      }
    },
    [birthdaySurpriseOpen, celebratingBirthday],
  );

  const handleCloseBirthdaySurprise = useCallback(() => {
    setBirthdaySurpriseOpen(false);
    birthdayActiveRef.current = false;
  }, []);

  // Only poll passively while an active server boot probe is still running (stops immediately once settled; no infinite reconnect loop).
  const isServerProbing = Boolean(
    dualBrainStatus?.primary.configured && dualBrainStatus?.primary.state === 'checking',
  );

  useEffect(() => {
    if (!isServerProbing) return;
    let cancelled = false;
    let polls = 0;

    const timer = window.setInterval(() => {
      if (cancelled || isThinkingRef.current) return;
      polls++;
      if (polls > 4) {
        window.clearInterval(timer);
        return;
      }
      void fetchBrainStatus().then((status) => {
        if (cancelled || !status) return;
        setDualBrainStatus(status);
        if (status.primary.state !== 'checking') {
          window.clearInterval(timer);
        }
        if (status.activeBrain === 'primary' && status.primary.verifiedWorking) {
          clearClientCooldowns();
          if (localModeRef.current.active) {
            const restored: LocalModeState = { active: false, reason: '', isQuota: false, retryAt: 0 };
            localModeRef.current = restored;
            setLocalMode(restored);
          }
          setBackupBannerDismissed(false);
          setLocalBannerDismissed(false);
        }
      });
    }, 3_500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isServerProbing]);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    speechPlayerRef.current?.setMuted(nextMuted);
    if (!nextMuted) {
      speechPlayerRef.current?.unlockAudio();
    } else {
      clearAutoListenTimer();
      setIsSpeaking(false);
      setSpeechLevel(0);
      setNeedsAudioUnlock(false);
    }
  };

  const handleUnlockGreeting = async () => {
    if (!speechPlayerRef.current) return;
    setErrorBanner(null);
    speechPlayerRef.current.unlockAudio();
    const played = await speechPlayerRef.current.unlockAndPlayPending();
    if (!played) {
      speakMessage(WELCOME_GREETING, 'english', localModeRef.current.active);
    }
    setNeedsAudioUnlock(false);
  };

  const recordGeminiError = useCallback((err: unknown): LocalModeState => {
    const retrySec =
      err instanceof ApiError && err.retryAfterSeconds
        ? Math.min(Math.max(err.retryAfterSeconds, 15), 180)
        : 45;
    const quota = isQuotaError(err);

    let reason =
      err instanceof Error && err.message.trim()
        ? err.message.trim()
        : 'Gemini AI is currently unavailable.';
    if (err instanceof ApiError) {
      if (quota) {
        reason =
          'Gemini API quota limit reached. Please wait a moment and click Retry Gemini. Higher limits require a billing-enabled Google Cloud API tier.';
      } else if (err.code === 'AUTH_ERROR') {
        reason = 'Gemini API authorization failed. Check server-side GEMINI_API_KEY configuration.';
      } else if (err.code === 'NETWORK_ERROR' || err.code === 'SERVER_WARMUP') {
        reason = 'Unable to reach the Gemini AI service. Please click Retry Gemini.';
      } else if (err.code === 'TIMEOUT') {
        reason = 'Gemini AI timed out. Please click Retry Gemini.';
      }
    }

    const nextState: LocalModeState = {
      active: true,
      reason,
      isQuota: quota,
      retryAt: Date.now() + retrySec * 1000,
    };
    localModeRef.current = nextState;
    setLocalMode(nextState);
    setLocalBannerDismissed(false);
    return nextState;
  }, []);

  const persistMemories = useCallback((nextList: MemoryItem[]) => {
    memoriesRef.current = nextList;
    setMemories(nextList);
    const saveRes = saveMemoriesToStorage(nextList);
    setMemoryStatus((prev) => ({
      ...prev,
      storageHealthy: saveRes.ok,
      errorMessage: saveRes.errorMessage,
    }));
    return saveRes;
  }, []);

  const handleToggleMemoryEnabled = useCallback((enabled: boolean) => {
    saveMemoryEnabledToStorage(enabled);
    if (!enabled) {
      setPendingMemory(null);
    }
    setMemoryStatus((prev) => ({ ...prev, enabled }));
  }, []);

  const handleSaveMemory = useCallback(
    (rawContent: string, category: MemoryCategory): { ok: boolean; error?: string } => {
      const created = createMemoryItem(rawContent, category);
      if (!created.item) {
        return { ok: false, error: created.error };
      }
      if (isDuplicateMemory(created.item.content, memoriesRef.current)) {
        return { ok: false, error: 'That memory is already saved.' };
      }
      const next = [created.item, ...memoriesRef.current];
      const persisted = persistMemories(next);
      setPendingMemory((cur) =>
        cur && cur.content.toLowerCase() === created.item!.content.toLowerCase() ? null : cur,
      );
      if (!persisted.ok) {
        return { ok: true, error: persisted.errorMessage };
      }
      return { ok: true };
    },
    [persistMemories],
  );

  const handleEditMemory = useCallback(
    (id: string, rawContent: string, category: MemoryCategory): { ok: boolean; error?: string } => {
      const clean = normalizeMemoryText(rawContent);
      if (clean.length < 3) {
        return { ok: false, error: 'Memory text must be at least 3 characters.' };
      }
      const sensitiveCheck = containsSensitiveInfo(clean);
      if (sensitiveCheck.sensitive) {
        return {
          ok: false,
          error: `For your privacy, MAX cannot store ${sensitiveCheck.reason || 'sensitive details'}.`,
        };
      }
      if (isDuplicateMemory(clean, memoriesRef.current, id)) {
        return { ok: false, error: 'Another saved memory already matches this.' };
      }
      const now = Date.now();
      const next = memoriesRef.current.map((m) =>
        m.id === id
          ? {
              ...m,
              content: clean,
              category,
              keywords: extractKeywords(clean),
              updatedAt: now,
            }
          : m,
      );
      persistMemories(next);
      return { ok: true };
    },
    [persistMemories],
  );

  const handleDeleteMemory = useCallback(
    (id: string) => {
      const next = memoriesRef.current.filter((m) => m.id !== id);
      persistMemories(next);
    },
    [persistMemories],
  );

  const handleClearAllMemories = useCallback(() => {
    persistMemories([]);
    setPendingMemory(null);
  }, [persistMemories]);

  const markMemoriesRecalled = useCallback(
    (recalledIds: string[]) => {
      if (recalledIds.length === 0) return;
      const idSet = new Set(recalledIds);
      const now = Date.now();
      const next = memoriesRef.current.map((m) =>
        idSet.has(m.id) ? { ...m, lastRecalledAt: now } : m,
      );
      persistMemories(next);
    },
    [persistMemories],
  );

  const persistFeedbacks = useCallback((nextList: FeedbackEntry[]) => {
    const trimmed = nextList.slice(0, MAX_FEEDBACK_ITEMS);
    feedbacksRef.current = trimmed;
    setFeedbacks(trimmed);
    const res = saveFeedbackToStorage(trimmed);
    setLearningStatus((prev) => ({
      ...prev,
      storageHealthy: res.ok,
      errorMessage: res.error,
    }));
    return res;
  }, []);

  const persistLearningRules = useCallback((nextList: LearningRule[]) => {
    const trimmed = nextList.slice(0, MAX_LEARNING_RULES);
    learningRulesRef.current = trimmed;
    setLearningRules(trimmed);
    const res = saveLearningRulesToStorage(trimmed);
    setLearningStatus((prev) => ({
      ...prev,
      storageHealthy: res.ok,
      errorMessage: res.error,
    }));
    return res;
  }, []);

  const persistLearningHistory = useCallback((nextList: ImprovementHistoryEntry[]) => {
    const trimmed = nextList.slice(0, MAX_IMPROVEMENT_HISTORY);
    learningHistoryRef.current = trimmed;
    setLearningHistory(trimmed);
    const res = saveLearningHistoryToStorage(trimmed);
    setLearningStatus((prev) => ({
      ...prev,
      storageHealthy: res.ok,
      errorMessage: res.error,
    }));
    return res;
  }, []);

  const persistDismissedPatterns = useCallback((keys: string[]) => {
    dismissedPatternsRef.current = keys;
    setDismissedPatterns(keys);
    saveDismissedPatternsToStorage(keys);
  }, []);

  const appendLearningHistory = useCallback(
    (action: ImprovementHistoryEntry['action'], summary: string) => {
      const entry = createHistoryEntry(action, summary);
      persistLearningHistory([entry, ...learningHistoryRef.current]);
    },
    [persistLearningHistory],
  );

  const handleToggleLearningEnabled = useCallback((enabled: boolean) => {
    const res = saveLearningEnabledToStorage(enabled);
    setLearningStatus((prev) => ({
      ...prev,
      enabled,
      storageHealthy: res.ok,
      errorMessage: res.error,
    }));
  }, []);

  const markLearningRulesApplied = useCallback(
    (ruleIds: string[]) => {
      if (ruleIds.length === 0) return;
      const idSet = new Set(ruleIds);
      const now = Date.now();
      const next = learningRulesRef.current.map((r) =>
        idSet.has(r.id) ? { ...r, appliedCount: r.appliedCount + 1, updatedAt: now } : r,
      );
      persistLearningRules(next);
    },
    [persistLearningRules],
  );

  const handleSubmitChatFeedback = useCallback(
    (
      assistantMsg: ChatMessage,
      rating: FeedbackRating,
      comment?: string,
      category?: FeedbackCategory,
    ): { ok: boolean; error?: string } => {
      const targetSession =
        sessionsRef.current.find((s) => s.messages.some((m) => m.id === assistantMsg.id)) ??
        sessionsRef.current.find((s) => s.id === activeSessionIdRef.current) ??
        sessionsRef.current[0];

      let userPrompt = '(conversation prompt)';
      if (targetSession) {
        const msgIdx = targetSession.messages.findIndex((m) => m.id === assistantMsg.id);
        for (let i = msgIdx - 1; i >= 0; i--) {
          if (targetSession.messages[i].role === 'user') {
            userPrompt = targetSession.messages[i].text;
            break;
          }
        }
      }

      const created = createFeedbackEntry({
        messageId: assistantMsg.id,
        rating,
        comment,
        category,
        userPrompt,
        assistantReply: assistantMsg.text,
        source: assistantMsg.source,
        personality: assistantMsg.personality || personalityModeRef.current,
        language: assistantMsg.detectedLanguage,
      });

      if (!created.entry) {
        return { ok: false, error: created.error || 'Could not record feedback.' };
      }

      const filtered = feedbacksRef.current.filter((f) => f.messageId !== assistantMsg.id);
      const saveRes = persistFeedbacks([created.entry, ...filtered]);
      appendLearningHistory(
        'feedback_recorded',
        `${rating === 'positive' ? 'Helpful' : 'Needs improvement'}: ${
          created.entry.comment || created.entry.category
        }`,
      );

      if (targetSession) {
        updateSessionMessages(targetSession.id, (prev) =>
          prev.map((m) => (m.id === assistantMsg.id ? { ...m, feedbackRating: rating } : m)),
        );
      }

      if (!saveRes.ok) {
        return { ok: true, error: saveRes.error };
      }
      return { ok: true };
    },
    [appendLearningHistory, persistFeedbacks, updateSessionMessages],
  );

  const handleSubmitWarRoomFeedback = useCallback(
    (
      promptText: string,
      replyText: string,
      rating: FeedbackRating,
      source: 'gemini' | 'backup' | 'local',
      comment?: string,
      category?: FeedbackCategory,
    ): { ok: boolean; error?: string } => {
      const created = createFeedbackEntry({
        messageId: `wr-fb-${Date.now()}`,
        rating,
        comment,
        category,
        userPrompt: promptText,
        assistantReply: replyText,
        source,
        personality: personalityModeRef.current,
      });
      if (!created.entry) {
        return { ok: false, error: created.error || 'Could not record War Room feedback.' };
      }
      const saveRes = persistFeedbacks([created.entry, ...feedbacksRef.current]);
      appendLearningHistory(
        'feedback_recorded',
        `War Room (${rating}): ${created.entry.comment || created.entry.category}`,
      );
      if (!saveRes.ok) {
        return { ok: true, error: saveRes.error };
      }
      return { ok: true };
    },
    [appendLearningHistory, persistFeedbacks],
  );

  const handleApproveSuggestion = useCallback(
    (suggestion: ImprovementSuggestion, editedRule?: string): { ok: boolean; error?: string } => {
      const ruleText = editedRule ?? suggestion.suggestedRule;
      const created = createLearningRule(ruleText, suggestion.category, {
        existing: learningRulesRef.current,
        sourcePatternKey: suggestion.patternKey,
        approved: true,
      });
      if (!created.rule) {
        return { ok: false, error: created.error };
      }
      const saveRes = persistLearningRules([created.rule, ...learningRulesRef.current]);
      appendLearningHistory('rule_approved', `Approved rule: "${created.rule.rule}"`);
      if (!saveRes.ok) {
        return { ok: true, error: saveRes.error };
      }
      return { ok: true };
    },
    [appendLearningHistory, persistLearningRules],
  );

  const handleDismissSuggestion = useCallback(
    (patternKey: string) => {
      if (dismissedPatternsRef.current.includes(patternKey)) return;
      persistDismissedPatterns([...dismissedPatternsRef.current, patternKey]);
      appendLearningHistory('feedback_recorded', `Dismissed improvement suggestion (${patternKey}).`);
    },
    [appendLearningHistory, persistDismissedPatterns],
  );

  const handleAddLearningRule = useCallback(
    (ruleText: string, category: FeedbackCategory): { ok: boolean; error?: string } => {
      const created = createLearningRule(ruleText, category, {
        existing: learningRulesRef.current,
        approved: true,
      });
      if (!created.rule) {
        return { ok: false, error: created.error };
      }
      const saveRes = persistLearningRules([created.rule, ...learningRulesRef.current]);
      appendLearningHistory('rule_approved', `Added learning rule: "${created.rule.rule}"`);
      if (!saveRes.ok) {
        return { ok: true, error: saveRes.error };
      }
      return { ok: true };
    },
    [appendLearningHistory, persistLearningRules],
  );

  const handleEditLearningRule = useCallback(
    (id: string, ruleText: string, category: FeedbackCategory): { ok: boolean; error?: string } => {
      const cleaned = normalizeRuleText(ruleText);
      if (cleaned.length < 5) {
        return { ok: false, error: 'Learning rule must be at least 5 characters long.' };
      }
      const sensitive = containsSensitiveInfo(cleaned);
      if (sensitive.sensitive) {
        return {
          ok: false,
          error: `For your privacy, learning rules cannot contain ${sensitive.reason || 'sensitive details'}.`,
        };
      }
      if (containsCoreOverrideAttempt(cleaned)) {
        return {
          ok: false,
          error: 'Learning rules cannot modify or override MAX AI core instructions.',
        };
      }
      if (isDuplicateRule(cleaned, learningRulesRef.current, id)) {
        return { ok: false, error: 'Another saved learning rule already matches this.' };
      }
      const now = Date.now();
      const next = learningRulesRef.current.map((r) =>
        r.id === id
          ? {
              ...r,
              rule: cleaned,
              category,
              keywords: extractKeywords(cleaned),
              updatedAt: now,
            }
          : r,
      );
      const saveRes = persistLearningRules(next);
      appendLearningHistory('rule_edited', `Updated learning rule: "${cleaned}"`);
      if (!saveRes.ok) {
        return { ok: true, error: saveRes.error };
      }
      return { ok: true };
    },
    [appendLearningHistory, persistLearningRules],
  );

  const handleDeleteLearningRule = useCallback(
    (id: string) => {
      const target = learningRulesRef.current.find((r) => r.id === id);
      persistLearningRules(learningRulesRef.current.filter((r) => r.id !== id));
      if (target) {
        appendLearningHistory('rule_deleted', `Deleted learning rule: "${target.rule}"`);
      }
    },
    [appendLearningHistory, persistLearningRules],
  );

  const handleClearAllRules = useCallback(() => {
    persistLearningRules([]);
    appendLearningHistory('rule_deleted', 'Cleared all approved learning rules.');
  }, [appendLearningHistory, persistLearningRules]);

  const handleDeleteFeedback = useCallback(
    (id: string) => {
      persistFeedbacks(feedbacksRef.current.filter((f) => f.id !== id));
    },
    [persistFeedbacks],
  );

  const handleClearAllFeedbackAndHistory = useCallback(() => {
    persistFeedbacks([]);
    persistLearningHistory([]);
    persistDismissedPatterns([]);
  }, [persistDismissedPatterns, persistFeedbacks, persistLearningHistory]);

  const handleStopGenerating = useCallback(() => {
    clearAutoListenTimer();
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsThinking(false);
    setIsSearching(false);
    setIsStreaming(false);
    setSessions((prevSessions) =>
      prevSessions.map((s) => ({
        ...s,
        messages: s.messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)),
      })),
    );
  }, [clearAutoListenTimer]);

  const handleRetryGeminiNow = async () => {
    if (isRetryingGemini || isThinking) return;
    setIsRetryingGemini(true);
    setErrorBanner(null);
    clearClientCooldowns();

    try {
      const recovery = await recoverPrimaryBrain();
      if (recovery.dualBrain) {
        setDualBrainStatus(recovery.dualBrain);
      }
      if (
        (recovery.recovered && recovery.geminiVerified) ||
        (recovery.dualBrain?.activeBrain === 'primary' &&
          recovery.dualBrain?.primary.verifiedWorking)
      ) {
        const restored: LocalModeState = { active: false, reason: '', retryAt: 0 };
        localModeRef.current = restored;
        setLocalMode(restored);
        setLocalBannerDismissed(false);
        setBackupBannerDismissed(false);
      } else if (recovery.dualBrain?.activeBrain === 'backup') {
        const restored: LocalModeState = { active: false, reason: '', retryAt: 0 };
        localModeRef.current = restored;
        setLocalMode(restored);
        setLocalBannerDismissed(false);
        setBackupBannerDismissed(false);
      } else {
        const reason =
          recovery.reason ||
          recovery.dualBrain?.primary.lastErrorReason ||
          'Gemini is currently unavailable. Please try again shortly.';
        const retrySec = recovery.dualBrain?.primary.cooldownRemainingSeconds || 45;
        const isQuota =
          recovery.dualBrain?.uiState === 'gemini_quota_exhausted' ||
          /quota|429/i.test(reason);
        const nextLocal: LocalModeState = {
          active: true,
          reason,
          isQuota,
          retryAt: Date.now() + retrySec * 1000,
        };
        localModeRef.current = nextLocal;
        setLocalMode(nextLocal);
        setLocalBannerDismissed(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.dualBrain) {
        setDualBrainStatus(err.dualBrain);
      }
      recordGeminiError(err);
    } finally {
      setIsRetryingGemini(false);
    }
  };

  const handleEnableProactivePush = async () => {
    const support = detectBrowserPushSupport();
    setPushBrowserSupport(support);
    setPushFeedback(null);
    if (!support.supported) {
      setPushFeedback(support.reason || 'Push notifications are unavailable in this browser.');
      return;
    }

    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      setPushBrowserSupport(detectBrowserPushSupport());
      if (permission !== 'granted') {
        setPushFeedback(
          permission === 'denied'
            ? 'Notification permission denied by browser. Allow notifications in site settings.'
            : 'Notification permission was dismissed.',
        );
        return;
      }

      const caps = await fetchProactivePushCapabilities();
      if (!caps.supported || !caps.vapidPublicKey) {
        setPushFeedback('Server Web Push VAPID keys are unavailable.');
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const existingSub = await reg.pushManager.getSubscription();
      const applicationServerKey = urlBase64ToUint8Array(caps.vapidPublicKey);
      const sub =
        existingSub ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey as BufferSource,
        }));

      const userName = extractUserNameFromMemories(memoriesRef.current);
      const topicHint = memoriesRef.current.find(
        (m) => m.category === 'goal' || m.category === 'learning',
      )?.content;

      const saveRes = await subscribeProactivePush({
        subscription: sub.toJSON(),
        preferredTime: proactiveLedger.pushScheduleTime,
        timezoneOffsetMinutes: new Date().getTimezoneOffset(),
        languageMode: languageModeRef.current,
        personalityMode: personalityModeRef.current,
        ...(userName ? { userName } : {}),
        ...(topicHint ? { topicHint } : {}),
      });

      if (!saveRes.ok) {
        setPushFeedback(saveRes.error || 'Failed to register push subscription on server.');
        return;
      }

      const nextLedger: ProactiveLedgerState = {
        ...loadProactiveLedger(),
        pushEnabled: true,
        pushScheduleTime: proactiveLedger.pushScheduleTime,
      };
      saveProactiveLedger(nextLedger);
      setProactiveLedger(nextLedger);
      setPushFeedback(`Daily push enabled (${proactiveLedger.pushScheduleTime} local time).`);
    } catch (err) {
      setPushFeedback(
        err instanceof Error
          ? `Could not enable push: ${err.message}`
          : 'Could not enable background push notifications.',
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisableProactivePush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          await unsubscribeProactivePush(sub.endpoint);
          await sub.unsubscribe();
        }
      }
      const nextLedger: ProactiveLedgerState = {
        ...loadProactiveLedger(),
        pushEnabled: false,
      };
      saveProactiveLedger(nextLedger);
      setProactiveLedger(nextLedger);
      setPushFeedback('Daily push notifications turned off.');
    } catch {
      setPushFeedback('Could not disable push cleanly.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestProactivePush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      if (!('serviceWorker' in navigator)) {
        setPushFeedback('Service Worker is not supported here.');
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) {
        setPushFeedback('No active browser push subscription. Click Enable first.');
        return;
      }
      const testRes = await sendTestProactivePush(sub.endpoint);
      setPushFeedback(
        testRes.ok
          ? 'Test push sent! Check your system notification tray.'
          : testRes.error || 'Push delivery failed.',
      );
    } catch (err) {
      setPushFeedback(err instanceof Error ? err.message : 'Test push failed.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleScheduleTimeChange = async (nextTime: string) => {
    const nextLedger: ProactiveLedgerState = {
      ...loadProactiveLedger(),
      pushScheduleTime: nextTime,
    };
    saveProactiveLedger(nextLedger);
    setProactiveLedger(nextLedger);
    if (nextLedger.pushEnabled && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          await subscribeProactivePush({
            subscription: sub.toJSON(),
            preferredTime: nextTime,
            timezoneOffsetMinutes: new Date().getTimezoneOffset(),
            languageMode: languageModeRef.current,
            personalityMode: personalityModeRef.current,
          });
          setPushFeedback(`Schedule updated to ${nextTime} local time.`);
        }
      } catch {
        // ignore background sync failure
      }
    }
  };

  const runAssistantTurn = useCallback(
    async (
      sessionId: string,
      userText: string,
      historySnapshot: ChatMessage[],
      options?: { appendUserMessage?: boolean },
    ) => {
      userSubmittedDuringBootRef.current = true;
      proactiveAbortRef.current?.abort();
      proactiveAbortRef.current = null;
      const activePersonality = personalityModeRef.current;
      const activeLang = languageModeRef.current;
      const useSearch = false;
      const detected = detectTextEmotion(userText);
      const memoryEnabled = memoryStatusRef.current.enabled;
      const activeMemories = memoryEnabled ? memoriesRef.current : [];
      const { relevantMemories } = memoryEnabled
        ? retrieveRelevantMemories(userText, activeMemories, { limit: 5 })
        : { relevantMemories: [] as MemoryItem[] };

      const learningEnabled = learningStatusRef.current.enabled;
      const relevantRules = learningEnabled
        ? retrieveRelevantLearningRules(userText, learningRulesRef.current, { limit: 5 })
        : [];

      // Automatic Mistake Detection from repeated user corrections in chat
      if (learningEnabled && options?.appendUserMessage !== false) {
        const correction = detectUserCorrectionSignal(userText);
        if (correction) {
          const prevAssistant = [...historySnapshot]
            .reverse()
            .find((m) => m.role === 'assistant' && m.source !== 'system');
          if (
            prevAssistant &&
            !feedbacksRef.current.some(
              (f) => f.messageId === prevAssistant.id && f.rating === 'negative',
            )
          ) {
            const prevIdx = historySnapshot.findIndex((m) => m.id === prevAssistant.id);
            let origPrompt = '(previous message)';
            for (let i = prevIdx - 1; i >= 0; i--) {
              if (historySnapshot[i].role === 'user') {
                origPrompt = historySnapshot[i].text;
                break;
              }
            }
            const correctionFb = createFeedbackEntry({
              messageId: prevAssistant.id,
              rating: 'negative',
              comment: correction.normalizedComment,
              category: correction.category,
              userPrompt: origPrompt,
              assistantReply: prevAssistant.text,
              source: prevAssistant.source,
              personality: prevAssistant.personality || activePersonality,
              language: prevAssistant.detectedLanguage,
            });
            if (correctionFb.entry) {
              persistFeedbacks([correctionFb.entry, ...feedbacksRef.current]);
              appendLearningHistory(
                'mistake_detected',
                `User correction detected (${correction.category}): "${correction.normalizedComment}"`,
              );
              updateSessionMessages(sessionId, (prev) =>
                prev.map((m) =>
                  m.id === prevAssistant.id ? { ...m, feedbackRating: 'negative' } : m,
                ),
              );
            }
          }
        }
      }

      // Intelligent memory detection (always asks user consent before storing)
      if (memoryEnabled) {
        const candidate = detectMemoryCandidate(userText, memoriesRef.current);
        if (candidate) {
          setPendingMemory(candidate);
        }
      }

      // Update robot facial expression in real time after each user message
      setEmotion(detected.emotion);

      let userMsgId: string | null = null;
      if (options?.appendUserMessage !== false) {
        const userMsg: ChatMessage = {
          id: `user-${Date.now()}`,
          role: 'user',
          text: userText,
          emotion: detected.emotion,
          timestamp: Date.now(),
        };
        userMsgId = userMsg.id;
        updateSessionMessages(sessionId, (prev) => [...prev, userMsg], userText);
      }

      const recoveringFromLocal = localModeRef.current.active;
      if (recoveringFromLocal) {
        const restored: LocalModeState = { active: false, reason: '', isQuota: false, retryAt: 0 };
        localModeRef.current = restored;
        setLocalMode(restored);
      }
      setErrorBanner(null);

      clearAutoListenTimer();
      speechPlayerRef.current?.stop();
      setIsSpeaking(false);
      setSpeechLevel(0);

      const abortController = new AbortController();
      streamAbortRef.current = abortController;
      const streamMsgId = `max-${Date.now()}`;
      let streamMsgInserted = false;
      let pendingStreamText = '';
      let streamRafId: number | null = null;

      const flushStreamText = () => {
        streamRafId = null;
        if (!pendingStreamText) return;
        const textSnapshot = pendingStreamText;
        if (!streamMsgInserted) {
          streamMsgInserted = true;
          const initialMsg: ChatMessage = {
            id: streamMsgId,
            role: 'assistant',
            text: textSnapshot,
            emotion: detected.emotion,
            personality: activePersonality,
            source: turnStreamSource,
            ...(turnStreamBrainLabel ? { brainLabel: turnStreamBrainLabel } : {}),
            isStreaming: true,
            timestamp: Date.now(),
          };
          updateSessionMessages(sessionId, (prev) => [...prev, initialMsg]);
        } else {
          updateSessionMessages(sessionId, (prev) =>
            prev.map((m) =>
              m.id === streamMsgId
                ? {
                    ...m,
                    text: textSnapshot,
                    source: turnStreamSource,
                    ...(turnStreamBrainLabel ? { brainLabel: turnStreamBrainLabel } : {}),
                  }
                : m,
            ),
          );
        }
      };

      setIsThinking(true);
      setIsSearching(useSearch);
      setIsStreaming(false);

      let turnStreamSource: 'gemini' | 'backup' =
        dualBrainStatusRef.current?.activeBrain === 'backup' ? 'backup' : 'gemini';
      let turnStreamBrainLabel: string | undefined =
        turnStreamSource === 'backup'
          ? dualBrainStatusRef.current?.backup.label
          : undefined;

      try {
        const result = await streamChatMessage(userText, historySnapshot, activeLang, {
          forceRetry: recoveringFromLocal,
          personalityMode: activePersonality,
          useSearch,
          userEmotion: detected.emotion,
          memories: relevantMemories.map((m) => ({
            id: m.id,
            category: m.category,
            content: m.content,
          })),
          learningRules: relevantRules.map((r) => ({
            id: r.id,
            rule: r.rule,
            category: r.category,
          })),
          signal: abortController.signal,
          onStatus: (phase, _detail, brainLabel) => {
            if (phase === 'searching') {
              setIsSearching(true);
            } else if (phase === 'failover') {
              setIsSearching(false);
              turnStreamSource = 'backup';
              if (brainLabel) {
                turnStreamBrainLabel = brainLabel;
              }
            }
          },
          onDelta: (_delta, fullText) => {
            setIsSearching(false);
            setIsStreaming(true);
            pendingStreamText = fullText;
            if (!streamMsgInserted) {
              // Flush the very first token immediately for lowest perceived time-to-first-response
              flushStreamText();
            } else if (streamRafId === null) {
              streamRafId = window.requestAnimationFrame(flushStreamText);
            }
          },
        });

        if (streamRafId !== null) {
          window.cancelAnimationFrame(streamRafId);
          streamRafId = null;
        }

        if (streamAbortRef.current === abortController) {
          streamAbortRef.current = null;
        }

        if (result.dualBrain) {
          setDualBrainStatus(result.dualBrain);
        }

        if (localModeRef.current.active && result.source !== 'local') {
          const restored: LocalModeState = { active: false, reason: '', retryAt: 0 };
          localModeRef.current = restored;
          setLocalMode(restored);
          setLocalBannerDismissed(false);
        }

        if (result.source === 'gemini') {
          setBackupBannerDismissed(false);
        } else if (result.failoverUsed) {
          setBackupBannerDismissed(false);
        }

        if (relevantMemories.length > 0) {
          markMemoriesRecalled(relevantMemories.map((m) => m.id));
        }
        if (relevantRules.length > 0) {
          markLearningRulesApplied(relevantRules.map((r) => r.id));
        }

        const finalEmotion: RobotEmotion =
          result.emotion === 'thinking'
            ? detected.emotion
            : detected.isClear &&
                (detected.emotion === 'sad' ||
                  detected.emotion === 'angry' ||
                  detected.emotion === 'confused') &&
                result.emotion === 'happy'
              ? detected.emotion
              : result.emotion;

        const replySource: 'gemini' | 'backup' | 'local' = result.source || 'gemini';

        const finalizedMsg: ChatMessage = {
          id: streamMsgId,
          role: 'assistant',
          text: result.reply,
          speechText: result.speechText,
          emotion: finalEmotion,
          detectedLanguage: result.detectedLanguage,
          personality: activePersonality,
          source: replySource,
          ...(result.brainLabel ? { brainLabel: result.brainLabel } : {}),
          ...(result.brainProvider ? { brainProvider: result.brainProvider } : {}),
          ...(result.model ? { model: result.model } : {}),
          ...(relevantMemories.length > 0 ? { recalledCount: relevantMemories.length } : {}),
          ...(relevantRules.length > 0 ? { appliedRulesCount: relevantRules.length } : {}),
          ...(result.sources && result.sources.length > 0 ? { sources: result.sources } : {}),
          isStreaming: false,
          timestamp: Date.now(),
        };

        updateSessionMessages(sessionId, (prev) =>
          streamMsgInserted
            ? prev.map((m) => (m.id === streamMsgId ? finalizedMsg : m))
            : [...prev, finalizedMsg],
        );

        setEmotion(finalEmotion);
        setIsThinking(false);
        setIsSearching(false);
        setIsStreaming(false);

        if (!isMutedRef.current) {
          speakMessage(result.speechText || result.reply, result.detectedLanguage, false, {
            triggerAutoListenOnEnd: true,
            personality: activePersonality,
          });
        }
      } catch (err) {
        if (streamRafId !== null) {
          window.cancelAnimationFrame(streamRafId);
          streamRafId = null;
        }
        if (streamAbortRef.current === abortController) {
          streamAbortRef.current = null;
        }
        setIsSearching(false);
        setIsStreaming(false);

        if (err instanceof ApiError && err.dualBrain) {
          setDualBrainStatus(err.dualBrain);
        }

        if (err instanceof ApiError && err.code === 'ABORTED_BY_USER') {
          setIsThinking(false);
          if (streamMsgInserted) {
            updateSessionMessages(sessionId, (prev) =>
              prev.map((m) => (m.id === streamMsgId ? { ...m, isStreaming: false } : m)),
            );
          }
          setEmotion(PERSONALITY_EMOTIONS[activePersonality]);
          return;
        }

        if (streamMsgInserted) {
          updateSessionMessages(sessionId, (prev) => prev.filter((m) => m.id !== streamMsgId));
        }

        const recorded = recordGeminiError(err);
        setIsThinking(false);
        if (userMsgId) {
          updateSessionMessages(sessionId, (prev) => prev.filter((m) => m.id !== userMsgId));
          setInputText((cur) => (cur.trim() ? cur : userText));
        }
        setEmotion('confused');
        setErrorBanner(recorded.reason);
      }
    },
    [
      appendLearningHistory,
      clearAutoListenTimer,
      markLearningRulesApplied,
      markMemoriesRecalled,
      persistFeedbacks,
      recordGeminiError,
      speakMessage,
      updateSessionMessages,
    ],
  );

  const activateEmergencyResponseMode = useCallback(
    (
      rawInput: string,
      options?: { isVoice?: boolean; manualSos?: boolean; addEphemeralNotice?: boolean },
    ): HealthGuardResponse | null => {
      const hgResult = coordinateEmergencyResponse(rawInput, {
        isVoice: options?.isVoice,
        languageMode: languageModeRef.current,
        manualSos: options?.manualSos,
      });

      if (!hgResult.detection.triggered && !options?.manualSos) {
        return null;
      }

      if (isThinkingRef.current) {
        handleStopGenerating();
      }

      clearAutoListenTimer();
      speechPlayerRef.current?.stop();
      setIsThinking(false);
      setIsSearching(false);
      setIsStreaming(false);
      setPendingMemory(null);
      setSettingsOpen(false);
      setMemoryDashboardOpen(false);
      setLearningDashboardOpen(false);
      setWarRoomOpen(false);
      setNexusBuilderOpen(false);
      setHistoryOpen(false);

      setHealthGuardResponse(hgResult);
      setHealthGuardOpen(true);

      const alertEmotion: RobotEmotion =
        hgResult.detection.category === 'mental_crisis' ? 'sad' : 'surprised';
      setEmotion(alertEmotion);

      if (options?.addEphemeralNotice !== false) {
        const targetSession =
          sessionsRef.current.find((s) => s.id === activeSessionIdRef.current) ??
          sessionsRef.current[0];
        if (targetSession) {
          const now = Date.now();
          const emergencyAssistantMsg: ChatMessage = {
            id: `max-hg-${now}`,
            role: 'assistant',
            text: hgResult.chatAlertText,
            speechText: hgResult.speechText,
            emotion: alertEmotion,
            detectedLanguage: hgResult.detection.detectedLanguage,
            personality: personalityModeRef.current,
            source: 'local',
            isEmergencyEphemeral: true,
            timestamp: now,
          };
          updateSessionMessages(targetSession.id, (prev) => [...prev, emergencyAssistantMsg]);
        }
      }

      if (!isMutedRef.current) {
        speakMessage(hgResult.speechText, hgResult.detection.detectedLanguage, true, {
          personality: personalityModeRef.current,
          suppressAutoplayError: true,
        });
      }

      return hgResult;
    },
    [clearAutoListenTimer, handleStopGenerating, speakMessage, updateSessionMessages],
  );

  const handleOpenManualHealthGuard = useCallback(() => {
    activateEmergencyResponseMode('MAX SOS', {
      manualSos: true,
      addEphemeralNotice: false,
    });
  }, [activateEmergencyResponseMode]);

  const handleSaveHealthTrustedContact = useCallback(
    (
      contact: TrustedEmergencyContact,
      consentGranted: boolean,
    ): { ok: boolean; error?: string } => {
      const next: HealthGuardPrivacySettings = {
        ...healthPrivacySettings,
        saveTrustedContactConsent: consentGranted,
        trustedContact: consentGranted ? contact : null,
      };
      const res = saveHealthPrivacySettings(next);
      if (res.ok) {
        setHealthPrivacySettings(next);
      }
      return { ok: res.ok, error: res.error };
    },
    [healthPrivacySettings],
  );

  const handleDeleteHealthTrustedContact = useCallback(() => {
    const next: HealthGuardPrivacySettings = {
      ...healthPrivacySettings,
      saveTrustedContactConsent: false,
      trustedContact: null,
    };
    saveHealthPrivacySettings(next);
    setHealthPrivacySettings(next);
  }, [healthPrivacySettings]);

  const handleClearAllHealthPrivacyData = useCallback(() => {
    clearAllHealthGuardData();
    setHealthPrivacySettings({
      saveTrustedContactConsent: false,
      shareLocationConsent: false,
      trustedContact: null,
    });
  }, []);

  const handleSendText = useCallback(
    async (rawText: string, options?: { isVoice?: boolean }) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;

      // Emergency Response Mode: synchronously intercept before Gemini, War Room, or Memory Brain
      const emergencyTriggered = activateEmergencyResponseMode(trimmed, {
        isVoice: options?.isVoice,
        addEphemeralNotice: true,
      });
      if (emergencyTriggered) {
        setErrorBanner(null);
        setInputText('');
        return;
      }

      if (isThinkingRef.current) return;

      if (!isMutedRef.current) {
        speechPlayerRef.current?.unlockAudio();
      }
      setErrorBanner(null);
      setInputText('');

      const targetSession =
        sessionsRef.current.find((s) => s.id === activeSessionIdRef.current) ??
        sessionsRef.current[0];
      if (!targetSession) return;

      await runAssistantTurn(targetSession.id, trimmed, targetSession.messages, {
        appendUserMessage: true,
      });
    },
    [activateEmergencyResponseMode, runAssistantTurn],
  );

  const handleRegenerateMessage = useCallback(
    async (assistantMsg: ChatMessage) => {
      if (isThinkingRef.current) return;
      const targetSession =
        sessionsRef.current.find((s) => s.id === activeSessionIdRef.current) ??
        sessionsRef.current[0];
      if (!targetSession) return;

      const idx = targetSession.messages.findIndex((m) => m.id === assistantMsg.id);
      if (idx <= 0) return;

      let precedingUserIdx = idx - 1;
      while (precedingUserIdx >= 0 && targetSession.messages[precedingUserIdx].role !== 'user') {
        precedingUserIdx--;
      }
      if (precedingUserIdx < 0) return;

      const userPrompt = targetSession.messages[precedingUserIdx].text;
      const priorHistory = targetSession.messages.slice(0, precedingUserIdx);
      const keptMessages = targetSession.messages.slice(0, precedingUserIdx + 1);

      if (!isMutedRef.current) {
        speechPlayerRef.current?.unlockAudio();
      }
      setErrorBanner(null);
      updateSessionMessages(targetSession.id, () => keptMessages);

      await runAssistantTurn(targetSession.id, userPrompt, priorHistory, {
        appendUserMessage: false,
      });
    },
    [runAssistantTurn, updateSessionMessages],
  );

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleSendText(inputText);
  };

  const handleToggleMic = useCallback(async () => {
    const voice = voiceInputRef.current;
    if (!voice) return;

    clearAutoListenTimer();
    setErrorBanner(null);

    if (!isMutedRef.current) {
      speechPlayerRef.current?.unlockAudio();
    }

    if (voice.isActive()) {
      voice.stop();
      return;
    }

    speechPlayerRef.current?.stop();
    setIsSpeaking(false);
    setSpeechLevel(0);

    await voice.start(languageModeRef.current, {
      onStatusChange: (status) => {
        setVoiceStatus(status);
      },
      onInterim: (interim) => {
        setInputText(interim);
        if (isExplicitSosCommand(interim)) {
          voice.stop();
        }
      },
      onFinal: (finalText) => {
        setInputText('');
        void handleSendText(finalText, { isVoice: true });
      },
      onError: (msg) => {
        setVoiceStatus('idle');
        setErrorBanner(msg);
      },
    });
  }, [clearAutoListenTimer, handleSendText]);

  useEffect(() => {
    startVoiceCaptureRef.current = handleToggleMic;
  }, [handleToggleMic]);

  useEffect(() => {
    if (!settingsOpen && !featuresMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSettingsOpen(false);
        setFeaturesMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, featuresMenuOpen]);

  const handleGameArenaReaction = useCallback(
    (reaction: MaxGameReaction, voiceEnabled: boolean) => {
      const targetEmotion =
        reaction.robotEmotion || EXPRESSION_TO_ROBOT_EMOTION[reaction.expression];
      setEmotion(targetEmotion);
      if (reaction.speak && voiceEnabled && !isMutedRef.current) {
        speechPlayerRef.current?.unlockAudio();
        // Use local SpeechSynthesis voice so Game Arena stays fast, offline-ready, and avoids Gemini API calls
        speakMessage(reaction.text, 'english', true, {
          triggerAutoListenOnEnd: false,
          suppressAutoplayError: true,
          personality: personalityMode,
        });
      }
    },
    [personalityMode, speakMessage],
  );

  const handleReplayMessage = (msg: ChatMessage) => {
    if (isMuted) {
      setIsMuted(false);
      isMutedRef.current = false;
      speechPlayerRef.current?.setMuted(false);
    }
    setErrorBanner(null);
    speechPlayerRef.current?.unlockAudio();
    if (msg.emotion) {
      setEmotion(msg.emotion);
    }
    speakMessage(
      msg.speechText || toCaptionPreview(msg.text),
      msg.detectedLanguage,
      msg.source === 'local' || localMode.active,
      { personality: msg.personality || personalityMode },
    );
  };

  const handleClearHistory = () => {
    handleStopGenerating();
    speechPlayerRef.current?.stop();
    setIsSpeaking(false);
    setSpeechLevel(0);
    const freshWelcome = createWelcomeMessage();
    updateSessionMessages(activeSession.id, () => [freshWelcome]);
    setEmotion(PERSONALITY_EMOTIONS[personalityMode]);
    setErrorBanner(null);
    if (!isMuted) {
      speechPlayerRef.current?.unlockAudio();
      speakMessage(WELCOME_GREETING, 'english', localMode.active);
    }
  };

  const handleCreateSession = () => {
    if (isThinking) return;
    clearAutoListenTimer();
    speechPlayerRef.current?.stop();
    setIsSpeaking(false);
    setSpeechLevel(0);
    const fresh = createSession('New Chat');
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setEmotion(PERSONALITY_EMOTIONS[personalityMode]);
    setErrorBanner(null);
  };

  const handleSelectSession = (sessionId: string) => {
    if (isThinking) return;
    clearAutoListenTimer();
    speechPlayerRef.current?.stop();
    setIsSpeaking(false);
    setSpeechLevel(0);
    setActiveSessionId(sessionId);
    setErrorBanner(null);
  };

  const handleDeleteSession = (sessionId: string) => {
    if (isThinking || sessions.length <= 1) return;
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    if (activeSessionId === sessionId && remaining[0]) {
      setActiveSessionId(remaining[0].id);
    }
  };

  const latestMaxMessage =
    [...messages].reverse().find((m) => m.role === 'assistant') ?? messages[0];

  const captionText = isSearching
    ? 'Searching live web sources…'
    : isThinking && !isStreaming
      ? 'Thinking about that…'
      : toCaptionPreview(latestMaxMessage?.text || WELCOME_GREETING);

  const brainUi = deriveBrainUiState(dualBrainStatus, {
    geminiError: localMode.active
      ? { message: localMode.reason, isQuota: localMode.isQuota }
      : null,
    isRetryingGemini,
  });

  const closeAllPanels = () => {
    setSettingsOpen(false);
    setFeaturesMenuOpen(false);
    setMemoryDashboardOpen(false);
    setLearningDashboardOpen(false);
    setWarRoomOpen(false);
    setNexusBuilderOpen(false);
    setWorkExecutorOpen(false);
    setBirthdayModalOpen(false);
    setDigitalTwinOpen(false);
    setGameArenaOpen(false);
    setUltimateHubOpen(false);
    setAppCreatorOpen(false);
    setThoughtsToCreationOpen(false);
    setMaxWorldOpen(false);
    setParallelUniverseOpen(false);
    setLostFoundOpen(false);
    setArCompanionOpen(false);
    setCallAssistantOpen(false);
  };

  // Subscribe only to real Android native call bridge events (no fake call simulation)
  const callBridgeCapabilities = useMemo(
    () => detectCallBridgeCapabilities(getNativeCallBridge()),
    [callAssistantOpen, bridgeRefreshTick],
  );

  useEffect(() => {
    const refresh = () => setBridgeRefreshTick((t) => t + 1);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('max-call-bridge-ready', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('max-call-bridge-ready', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    let cleanup: (() => void) | undefined;

    const attach = () => {
      cleanup?.();
      cleanup = undefined;
      const bridge = getNativeCallBridge();
      if (!bridge) return;

      const handleIncoming = (rawEvent: unknown) => {
        if (!callAssistantSettingsRef.current.enabled) return;
        const sanitized = sanitizeIncomingCallEvent(rawEvent);
        if (!sanitized) return;
        setPendingIncomingCall(sanitized);
      };

      const unsubIncoming = bridge.subscribeIncomingCall(handleIncoming);
      const unsubEnded = bridge.subscribeCallEnded?.((callId) => {
        callActionGuardRef.current.release(callId);
        setPendingIncomingCall((curr) => (curr?.callId === callId ? null : curr));
        setActiveNativeCall((curr) => (curr?.callId === callId ? null : curr));
      });

      const pendingRaw = bridge.getPendingIncomingCall?.();
      if (pendingRaw) {
        handleIncoming(pendingRaw);
      }

      cleanup = () => {
        unsubIncoming();
        unsubEnded?.();
      };
    };

    attach();
    window.addEventListener('max-call-bridge-ready', attach);
    return () => {
      window.removeEventListener('max-call-bridge-ready', attach);
      cleanup?.();
    };
  }, []);

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[#070B1A] text-slate-100">
      {/* Compact Top Bar (<= 52px mobile height) — right controls always visible on mobile */}
      <header className="relative h-[52px] shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 px-2 sm:px-4 lg:px-6 border-b border-violet-500/20 bg-[#0A0F24]">
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
          <span className="font-display text-sm sm:text-lg font-bold tracking-tight text-white whitespace-nowrap">
            <span className="sm:hidden">MAX AI</span>
            <span className="hidden sm:inline">RoboBuddy AI</span>
          </span>
          <span className="hidden lg:inline text-xs text-violet-300/80 whitespace-nowrap shrink-0">
            · MAX AI Companion
          </span>
        </div>

        {/* Mobile quick controls: labeled Features launcher + quick SOS (all features reachable with zero clipping) */}
        <div className="flex md:hidden items-center gap-1.5 shrink-0 ml-auto mr-0.5">
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setFeaturesMenuOpen((prev) => !prev);
            }}
            className={`relative inline-flex items-center justify-center gap-1 min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              featuresMenuOpen ||
              birthdayModalOpen ||
              birthdaySurpriseOpen ||
              nexusBuilderOpen ||
              digitalTwinOpen ||
              gameArenaOpen ||
              ultimateHubOpen ||
              appCreatorOpen ||
              thoughtsToCreationOpen ||
              maxWorldOpen ||
              parallelUniverseOpen ||
              lostFoundOpen ||
              arCompanionOpen ||
              callAssistantOpen ||
              warRoomOpen ||
              workExecutorOpen ||
              memoryDashboardOpen ||
              learningDashboardOpen
                ? 'bg-violet-600/35 border-violet-400/60 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/30 text-slate-100'
            }`}
            aria-label="Open all MAX AI features"
            aria-expanded={featuresMenuOpen}
            data-testid="mobile-features-button"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-violet-300" />
            <span>Features</span>
            {(todaysBirthdays.length > 0 || pendingSuggestion) && (
              <span
                className="absolute top-1 right-1 w-2 h-2 rounded-full bg-pink-400 ring-2 ring-[#0A0F24]"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setFeaturesMenuOpen(false);
              handleOpenManualHealthGuard();
            }}
            className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-lg border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
              healthGuardOpen
                ? 'bg-rose-600 border-rose-400 text-white'
                : 'bg-rose-950/75 hover:bg-rose-900/80 border-rose-500/45 text-rose-200'
            }`}
            aria-label="Open NEXUS HEALTH GUARD Emergency SOS"
            title="NEXUS HEALTH GUARD · Emergency SOS (or say MAX SOS)"
          >
            <HeartPulse className="w-4 h-4 text-rose-300" />
          </button>
        </div>

        {/* Desktop/tablet workspace toolbar — justify-start prevents unreachable left-edge scroll clipping */}
        <nav
          aria-label="MAX AI features"
          className="hidden md:flex items-center justify-start gap-1.5 min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-1"
        >
          <button
            type="button"
            onClick={() => {
              if (
                brainUi.state === 'gemini_quota_exhausted' ||
                brainUi.state === 'gemini_unavailable'
              ) {
                setLocalBannerDismissed(false);
              }
              setFeaturesMenuOpen(false);
              setSettingsOpen((prev) => !prev);
            }}
            title={`${brainUi.label}: ${brainUi.detail}`}
            className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold tracking-wide whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              brainUi.state === 'gemini_primary'
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/35 text-emerald-200'
                : brainUi.state === 'gemini_reconnecting'
                  ? 'bg-violet-500/15 hover:bg-violet-500/25 border-violet-400/35 text-violet-200'
                  : brainUi.state === 'gemini_quota_exhausted'
                    ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-amber-200'
                    : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-rose-200'
            }`}
            aria-label={`AI status: ${brainUi.label}`}
          >
            {brainUi.state === 'gemini_quota_exhausted' ? (
              <WifiOff className="w-3.5 h-3.5 text-amber-300" />
            ) : brainUi.state === 'gemini_unavailable' ? (
              <WifiOff className="w-3.5 h-3.5 text-rose-300" />
            ) : brainUi.state === 'gemini_reconnecting' ? (
              <RefreshCw className="w-3.5 h-3.5 text-violet-300 animate-spin" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden 2xl:inline">{brainUi.label}</span>
          </button>

          {brainUi.state !== 'gemini_primary' && (
            <button
              type="button"
              onClick={() => void handleRetryGeminiNow()}
              disabled={isRetryingGemini || isThinking}
              title="Retry Gemini API connection now"
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/35 text-[11px] font-semibold text-violet-100 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              aria-label="Retry Gemini"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRetryingGemini ? 'animate-spin' : ''}`} />
              <span>Retry Gemini</span>
            </button>
          )}

          {settings.autoListen && (
            <button
              type="button"
              onClick={() => setSettings((s) => ({ ...s, autoListen: false }))}
              title="Hands-free auto-listen is active. Click to turn off."
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[11px] font-medium text-emerald-200 whitespace-nowrap shrink-0 transition-colors"
              aria-label="Hands-free auto-listen enabled"
            >
              <Headphones className="w-3.5 h-3.5 text-emerald-300" />
              <span className="hidden xl:inline">Hands-Free</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setFeaturesMenuOpen(false);
              handleOpenManualHealthGuard();
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
              healthGuardOpen
                ? 'bg-rose-600 border-rose-400 text-white'
                : 'bg-rose-950/75 hover:bg-rose-900/80 border-rose-500/45 text-rose-200'
            }`}
            aria-label="Open NEXUS HEALTH GUARD Emergency SOS"
            title="NEXUS HEALTH GUARD · Emergency SOS (or say MAX SOS)"
          >
            <HeartPulse className="w-4 h-4 text-rose-300" />
            <span className="hidden xl:inline">SOS</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setBirthdayModalOpen(true);
            }}
            className={`relative inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 ${
              birthdayModalOpen || birthdaySurpriseOpen
                ? 'bg-pink-600/30 border-pink-400/55 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-pink-400/25 text-slate-100'
            }`}
            aria-label="Open Birthday Surprise Mode"
            title="Birthday Surprise Mode"
          >
            <Cake className="w-4 h-4 text-pink-300" />
            <span className="hidden xl:inline">Birthday</span>
            {todaysBirthdays.length > 0 && (
              <span
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-pink-400 ring-2 ring-[#070B1A]"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setWorkExecutorOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              workExecutorOpen
                ? 'bg-violet-600/30 border-violet-400/50 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/20 text-slate-100'
            }`}
            aria-label="Open Autonomous Work Executor"
            title="Autonomous Work Executor (Plan, Run Code & Deliver Files)"
          >
            <Briefcase className="w-4 h-4 text-emerald-300" />
            <span className="hidden xl:inline">Work</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setDigitalTwinOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              digitalTwinOpen
                ? 'bg-sky-600/30 border-sky-400/50 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-sky-400/25 text-slate-100'
            }`}
            aria-label="Open Digital Twin MAX Virtual Lab"
            title="Digital Twin MAX (3D Virtual Lab & Simulations)"
          >
            <Boxes className="w-4 h-4 text-sky-300" />
            <span className="hidden xl:inline">Twin</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (gameArenaOpen) {
                speechPlayerRef.current?.stop();
                setIsSpeaking(false);
                setGameArenaOpen(false);
                setEmotion(PERSONALITY_EMOTIONS[personalityMode]);
              } else {
                closeAllPanels();
                setBirthdaySurpriseOpen(false);
                birthdayActiveRef.current = false;
                setGameArenaOpen(true);
              }
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              gameArenaOpen
                ? 'bg-amber-500/25 border-amber-400/60 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-amber-400/25 text-slate-100'
            }`}
            aria-label="Open MAX Game Arena"
            title="MAX Game Arena (Memory Match & AI Quiz Battle)"
            data-testid="header-game-arena-button"
          >
            <Gamepad2 className="w-4 h-4 text-amber-300" />
            <span className="hidden xl:inline">Arena</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setUltimateHubOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              ultimateHubOpen
                ? 'bg-violet-600/35 border-violet-400 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/30 text-slate-100'
            }`}
            aria-label="Open MAX Ultimate Hub"
            title="MAX Ultimate Hub (Science, Manager, World, Coding & Creative)"
            data-testid="header-ultimate-hub-button"
          >
            <Layers className="w-4 h-4 text-violet-300" />
            <span className="hidden xl:inline">Hub</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setAppCreatorOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              appCreatorOpen
                ? 'bg-cyan-500/25 border-cyan-400/70 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-cyan-400/30 text-slate-100'
            }`}
            aria-label="Open MAX App Creator"
            title="MAX App Creator (AI Web App Builder & Live Sandbox)"
            data-testid="header-app-creator-button"
          >
            <Wand2 className="w-4 h-4 text-cyan-300" />
            <span className="hidden xl:inline">Creator</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setThoughtsToCreationOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              thoughtsToCreationOpen
                ? 'bg-gradient-to-r from-violet-600/40 to-cyan-500/30 border-cyan-300/70 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/35 text-slate-100'
            }`}
            aria-label="Open Thoughts to Creation Studio"
            title="THOUGHTS TO CREATION (Multi-Agent Idea-to-Product Studio)"
            data-testid="header-thoughts-to-creation-button"
          >
            <Lightbulb className="w-4 h-4 text-amber-300" />
            <span className="hidden xl:inline">Create</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setMaxWorldOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              maxWorldOpen
                ? 'bg-gradient-to-r from-sky-600/40 to-violet-500/35 border-sky-300/70 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-sky-400/35 text-slate-100'
            }`}
            aria-label="Open MAX WORLD 3D Explorer"
            title="MAX WORLD (Interactive 3D World, Mini-Games, Quests & Science Sim)"
            data-testid="header-max-world-button"
          >
            <Globe className="w-4 h-4 text-sky-300" />
            <span className="hidden xl:inline">World</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setParallelUniverseOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              parallelUniverseOpen
                ? 'bg-gradient-to-r from-violet-600/45 to-cyan-500/35 border-cyan-300/70 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/35 text-slate-100'
            }`}
            aria-label="Open MAX Parallel Universe"
            title="MAX PARALLEL UNIVERSE (5-Robot Multi-Agent Research Lab)"
            data-testid="header-parallel-universe-button"
          >
            <Orbit className="w-4 h-4 text-cyan-300" />
            <span className="hidden xl:inline">Universe</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setLostFoundOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400 ${
              lostFoundOpen
                ? 'bg-gradient-to-r from-violet-600/45 to-fuchsia-600/35 border-fuchsia-300/70 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-fuchsia-400/35 text-slate-100'
            }`}
            aria-label="Open MAX Universal Object Finder"
            title="MAX Universal Object Finder (Scan Any Place & Locate Objects)"
            data-testid="header-lost-found-button"
          >
            <ScanSearch className="w-4 h-4 text-fuchsia-300" />
            <span className="hidden xl:inline">Finder</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setArCompanionOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              arCompanionOpen
                ? 'bg-sky-600/40 border-sky-300/75 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-sky-400/35 text-slate-100'
            }`}
            aria-label="Open MAX AR Companion Mode"
            title="MAX AR Companion Mode (WebXR AR / Camera Overlay / Full-Body 3D Robot)"
            data-testid="header-ar-companion-button"
          >
            <Camera className="w-4 h-4 text-sky-300" />
            <span className="hidden xl:inline">AR</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setCallAssistantOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              callAssistantOpen
                ? 'bg-violet-600/40 border-violet-300/75 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/35 text-slate-100'
            }`}
            aria-label="Open MAX AI Call Assistant Settings"
            title="MAX AI Call Assistant (Permission Mode & Privacy Controls)"
            data-testid="header-call-assistant-button"
          >
            <PhoneCall className="w-4 h-4 text-violet-300" />
            <span className="hidden xl:inline">Calls</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setNexusBuilderOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              nexusBuilderOpen
                ? 'bg-violet-600/30 border-violet-400/50 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/20 text-slate-100'
            }`}
            aria-label="Open NEXUS Project Builder"
            title="NEXUS Autonomous Project Builder"
          >
            <Rocket className="w-4 h-4 text-violet-300" />
            <span className="hidden xl:inline">NEXUS</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setWarRoomOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              warRoomOpen
                ? 'bg-violet-600/30 border-violet-400/50 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/20 text-slate-100'
            }`}
            aria-label="Open Agent War Room"
            title="Agent War Room (10 AI Agents)"
          >
            <Users className="w-4 h-4 text-sky-300" />
            <span className="hidden xl:inline">War Room</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setMemoryDashboardOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              memoryDashboardOpen
                ? 'bg-violet-600/30 border-violet-400/50 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/20 text-slate-100'
            }`}
            aria-label="Open Smart Memory Brain"
            title="Smart Memory Brain"
          >
            <Brain className="w-4 h-4 text-violet-300" />
            <span className="hidden xl:inline">Memory</span>
            {memories.length > 0 && (
              <span className="text-[11px] text-emerald-300 tabular-nums">
                {memories.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPanels();
              setLearningDashboardOpen(true);
            }}
            className={`relative inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              learningDashboardOpen
                ? 'bg-violet-600/30 border-violet-400/50 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/20 text-slate-100'
            }`}
            aria-label="Open Self-Improving AI Learning Dashboard"
            title="Self-Improving AI 1.0 Learning Dashboard"
          >
            <TrendingUp className="w-4 h-4 text-emerald-300" />
            <span className="hidden xl:inline">Learning</span>
            {approvedRulesCount > 0 && (
              <span className="text-[11px] text-emerald-300 tabular-nums">
                {approvedRulesCount}
              </span>
            )}
            {pendingSuggestion && (
              <span
                className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-400"
                aria-hidden="true"
              />
            )}
          </button>
        </nav>

        {/* Always-visible pinned right controls on mobile & desktop */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 pl-1 border-l border-violet-500/20">
          <button
            type="button"
            onClick={() => {
              setFeaturesMenuOpen(false);
              setSettingsOpen((prev) => !prev);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[34px] min-w-[34px] sm:min-h-[38px] sm:min-w-[38px] px-2 sm:px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
              settingsOpen || hologramMode
                ? 'bg-sky-600/25 border-sky-400/55 text-white'
                : 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/20 text-slate-100'
            }`}
            aria-label="Open Settings and Hologram Mode"
            aria-expanded={settingsOpen}
            title="Settings (Hologram Mode, Voice & AI Status)"
          >
            <SlidersHorizontal className={`w-4 h-4 ${hologramMode ? 'text-sky-300' : 'text-violet-300'}`} />
            <span className="hidden lg:inline">Settings</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className="inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] px-2 sm:px-3 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            aria-label={isMuted ? 'Unmute MAX voice' : 'Mute MAX voice'}
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-violet-300" />
            )}
            <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Voice On'}</span>
          </button>

          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="lg:hidden inline-flex items-center justify-center gap-1 min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] px-2 sm:px-3 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            aria-label="Open chat history"
          >
            <History className="w-4 h-4 text-violet-300" />
            <span className="tabular-nums">{messages.length}</span>
          </button>
        </div>

        {/* Settings Panel (fixed inside viewport so it is always visible on mobile & desktop) */}
        {settingsOpen && (
          <div
            role="dialog"
            aria-label="MAX AI Settings"
            className="fixed left-3 right-3 sm:left-auto sm:right-4 top-[58px] z-50 sm:w-[320px] max-h-[calc(100dvh-74px)] overflow-y-auto rounded-2xl border border-violet-400/30 bg-[#0F1532] p-4 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-white">
                Settings
              </h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                aria-label="Close settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Hologram Mode ON/OFF switch — prominently placed at the top of Settings */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-400/25 bg-[#11193B] p-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">Hologram Mode</div>
                <div className="text-[11px] text-slate-300">
                  {hologramMode
                    ? 'Active: glowing blue & purple 3D hologram'
                    : 'Off: normal MAX 3D robot appearance'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hologramMode}
                aria-label="Hologram Mode"
                data-testid="hologram-mode-toggle"
                onClick={() => setHologramMode((prev) => !prev)}
                className={`relative inline-flex items-center shrink-0 min-h-[38px] w-[78px] rounded-full border p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  hologramMode
                    ? 'bg-gradient-to-r from-sky-500/80 to-violet-500/80 border-sky-300/80 justify-end'
                    : 'bg-[#0A0F24] border-violet-400/35 justify-start'
                }`}
              >
                <span
                  className={`absolute text-[10px] font-bold tracking-wide pointer-events-none ${
                    hologramMode ? 'left-2.5 text-white' : 'right-2.5 text-slate-300'
                  }`}
                >
                  {hologramMode ? 'ON' : 'OFF'}
                </span>
                <span
                  aria-hidden="true"
                  className={`h-7 w-7 rounded-full shadow-md transition-transform ${
                    hologramMode ? 'bg-white' : 'bg-slate-300'
                  }`}
                />
              </button>
            </div>

            <label className="flex items-center justify-between gap-3 cursor-pointer pt-1 border-t border-violet-400/15">
              <div>
                <div className="text-xs font-medium text-slate-100">Hands-Free Auto-Listen</div>
                <div className="text-[11px] text-slate-400">
                  Automatically listen after MAX speaks
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoListen}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  if (!enabled) clearAutoListenTimer();
                  setSettings((s) => ({ ...s, autoListen: enabled }));
                }}
                className="h-4 w-4 accent-emerald-500 rounded"
              />
            </label>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-100">Voice Speed</span>
                <span className="text-violet-300 tabular-nums">{settings.voiceSpeed}x</span>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#141A3B] border border-violet-400/15">
                {VOICE_SPEED_OPTIONS.map((spd) => {
                  const active = settings.voiceSpeed === spd;
                  return (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, voiceSpeed: spd }))}
                      className={`min-h-[30px] rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-violet-600 text-white'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {spd}x
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dual-Brain Status Panel */}
            <div className="pt-2.5 border-t border-violet-400/15 space-y-2">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-medium text-slate-100">AI Brain Status</span>
                <span
                  className={`text-[11px] font-semibold ${
                    brainUi.state === 'gemini_primary'
                      ? 'text-emerald-300'
                      : brainUi.state === 'gemini_reconnecting'
                        ? 'text-violet-300'
                        : 'text-amber-300'
                  }`}
                >
                  {brainUi.label}
                </span>
              </div>

              <div className="rounded-xl bg-[#141A3B] border border-violet-400/15 p-2.5 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">Primary (Gemini)</span>
                  <span
                    className={
                      dualBrainStatus?.primary.verifiedWorking
                        ? 'text-emerald-300 font-medium'
                        : brainUi.state === 'gemini_reconnecting'
                          ? 'text-violet-300 font-medium'
                          : 'text-amber-300 font-medium'
                    }
                  >
                    {dualBrainStatus?.primary.verifiedWorking
                      ? `verified (${dualBrainStatus.primary.model || 'gemini'})`
                      : dualBrainStatus?.primary.state || 'checking'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">API Key & Model</span>
                  <span className="text-slate-200 font-medium">
                    {dualBrainStatus?.diagnostics.apiKeyConfigured
                      ? dualBrainStatus.diagnostics.modelAvailable === true
                        ? 'Key + Model OK'
                        : dualBrainStatus.diagnostics.modelAvailable === false
                          ? 'Model 404'
                          : 'Key set · Probing'
                      : 'Missing Key'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">Quota & Timeout</span>
                  <span className="text-slate-200 font-medium">
                    {dualBrainStatus?.diagnostics.quotaStatus === 'exceeded'
                      ? 'Quota Exceeded'
                      : dualBrainStatus?.diagnostics.failureKind === 'timeout'
                        ? 'Timed Out'
                        : `${Math.round((dualBrainStatus?.diagnostics.timeoutMs ?? 22000) / 1000)}s limit`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">Secondary Backup</span>
                  <span
                    className={
                      dualBrainStatus?.backup.configured
                        ? dualBrainStatus.backup.state === 'online'
                          ? 'text-violet-200 font-medium'
                          : 'text-amber-300 font-medium'
                        : 'text-slate-400'
                    }
                  >
                    {dualBrainStatus?.backup.configured
                      ? `${dualBrainStatus.backup.label} (${dualBrainStatus.backup.state})`
                      : 'Disabled (Gemini Only)'}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 leading-snug pt-0.5 border-t border-white/5">
                  {brainUi.detail}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleRetryGeminiNow()}
                disabled={isRetryingGemini || isThinking}
                className="w-full min-h-[32px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/35 text-[11px] font-semibold text-violet-100 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                <span>{isRetryingGemini ? 'Gemini Reconnecting…' : 'Retry Gemini'}</span>
              </button>
            </div>

            {/* Proactive Daily AI & Genuine Background Push Settings */}
            <div className="pt-2.5 border-t border-violet-400/15 space-y-2">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-medium text-slate-100">Daily Proactive Push</span>
                <span
                  className={`text-[11px] font-semibold ${
                    proactiveLedger.pushEnabled
                      ? 'text-emerald-300'
                      : pushBrowserSupport.supported
                        ? 'text-slate-400'
                        : 'text-amber-300'
                  }`}
                >
                  {proactiveLedger.pushEnabled
                    ? `On · ${proactiveLedger.pushScheduleTime}`
                    : pushBrowserSupport.supported
                      ? 'Off'
                      : 'Unavailable'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-300">Daily check-in time</span>
                <input
                  type="time"
                  value={proactiveLedger.pushScheduleTime}
                  onChange={(e) => void handleScheduleTimeChange(e.target.value || '09:00')}
                  className="px-2 py-1 rounded-lg bg-[#141A3B] border border-violet-400/25 text-slate-100 text-[11px] tabular-nums"
                  aria-label="Daily proactive push schedule time"
                />
              </div>

              {pushBrowserSupport.supported ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={() =>
                      void (proactiveLedger.pushEnabled
                        ? handleDisableProactivePush()
                        : handleEnableProactivePush())
                    }
                    className={`flex-1 min-h-[30px] inline-flex items-center justify-center gap-1.5 rounded-lg border text-[11px] font-semibold disabled:opacity-50 transition-colors ${
                      proactiveLedger.pushEnabled
                        ? 'bg-[#141A3B] hover:bg-[#1E2654] border-violet-400/25 text-slate-200'
                        : 'bg-violet-600/25 hover:bg-violet-600/40 border-violet-400/35 text-violet-100'
                    }`}
                  >
                    {proactiveLedger.pushEnabled ? (
                      <>
                        <BellOff className="w-3 h-3" />
                        <span>Turn Off</span>
                      </>
                    ) : (
                      <>
                        <Bell className="w-3 h-3" />
                        <span>{pushBusy ? 'Enabling…' : 'Enable Push'}</span>
                      </>
                    )}
                  </button>
                  {proactiveLedger.pushEnabled && (
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => void handleTestProactivePush()}
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-[11px] font-medium text-violet-200 disabled:opacity-50 transition-colors"
                    >
                      Test
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-[10px] text-amber-200/80 leading-snug">
                  {pushBrowserSupport.reason}
                </p>
              )}

              {pushFeedback && (
                <p className="text-[10px] text-slate-300 leading-snug">{pushFeedback}</p>
              )}
            </div>
          </div>
        )}

        {/* All MAX Features Launcher Sheet — guarantees every special feature is discoverable and reachable on mobile */}
        {featuresMenuOpen && (
          <div
            className="fixed inset-0 z-50 bg-[#050814]/70 backdrop-blur-sm flex items-start justify-center p-3 pt-[58px]"
            onClick={() => setFeaturesMenuOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="All MAX AI Features"
              data-testid="features-launcher-dialog"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[calc(100dvh-74px)] overflow-y-auto rounded-2xl border border-violet-400/35 bg-[#0F1532] p-4 shadow-2xl space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    All MAX Features
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Launch any mode or tool directly
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFeaturesMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                  aria-label="Close features menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Hologram Mode live switch */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-400/25 bg-[#11193B] p-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">Hologram Mode</div>
                  <div className="text-[11px] text-slate-300">
                    {hologramMode
                      ? 'Active: glowing blue & purple 3D hologram'
                      : 'Off: normal MAX 3D robot appearance'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hologramMode}
                  aria-label="Hologram Mode"
                  data-testid="hologram-mode-toggle-menu"
                  onClick={() => setHologramMode((prev) => !prev)}
                  className={`relative inline-flex items-center shrink-0 min-h-[38px] w-[78px] rounded-full border p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    hologramMode
                      ? 'bg-gradient-to-r from-sky-500/80 to-violet-500/80 border-sky-300/80 justify-end'
                      : 'bg-[#0A0F24] border-violet-400/35 justify-start'
                  }`}
                >
                  <span
                    className={`absolute text-[10px] font-bold tracking-wide pointer-events-none ${
                      hologramMode ? 'left-2.5 text-white' : 'right-2.5 text-slate-300'
                    }`}
                  >
                    {hologramMode ? 'ON' : 'OFF'}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`h-7 w-7 rounded-full shadow-md transition-transform ${
                      hologramMode ? 'bg-white' : 'bg-slate-300'
                    }`}
                  />
                </button>
              </div>

              {/* Feature grid */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setBirthdayModalOpen(true);
                  }}
                  className="relative flex flex-col items-start gap-1.5 rounded-xl border border-pink-400/30 bg-[#141A3B] hover:bg-[#1E2654] p-3 text-left transition-colors"
                >
                  <Cake className="w-4 h-4 text-pink-300" />
                  <div className="text-xs font-semibold text-white">Birthday Wishes</div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    {todaysBirthdays.length > 0
                      ? `${todaysBirthdays.length} birthday${todaysBirthdays.length === 1 ? '' : 's'} today!`
                      : 'Surprise card & voice'}
                  </div>
                  {todaysBirthdays.length > 0 && (
                    <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-pink-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setNexusBuilderOpen(true);
                  }}
                  className="flex flex-col items-start gap-1.5 rounded-xl border border-violet-400/30 bg-[#141A3B] hover:bg-[#1E2654] p-3 text-left transition-colors"
                >
                  <Rocket className="w-4 h-4 text-violet-300" />
                  <div className="text-xs font-semibold text-white">NEXUS Builder</div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    Autonomous project builder
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setDigitalTwinOpen(true);
                  }}
                  className="flex flex-col items-start gap-1.5 rounded-xl border border-sky-400/30 bg-[#141A3B] hover:bg-[#1E2654] p-3 text-left transition-colors"
                >
                  <Boxes className="w-4 h-4 text-sky-300" />
                  <div className="text-xs font-semibold text-white">Digital Twin MAX</div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    3D Virtual AI Lab
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setBirthdaySurpriseOpen(false);
                    birthdayActiveRef.current = false;
                    setGameArenaOpen(true);
                  }}
                  data-testid="mobile-menu-game-arena"
                  className="flex flex-col items-start gap-1.5 rounded-xl border border-amber-400/35 bg-[#141A3B] hover:bg-[#1E2654] p-3 text-left transition-colors"
                >
                  <Gamepad2 className="w-4 h-4 text-amber-300" />
                  <div className="text-xs font-semibold text-white">Game Arena</div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    Memory Match & Quiz
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setUltimateHubOpen(true);
                  }}
                  data-testid="mobile-menu-ultimate-hub"
                  className="col-span-2 flex items-center gap-3 rounded-xl border border-violet-400/40 bg-gradient-to-r from-[#19204A] to-[#112046] hover:border-sky-400/60 p-3 text-left transition-colors"
                >
                  <Layers className="w-5 h-5 text-violet-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">MAX Ultimate Hub</div>
                    <div className="text-[10px] text-slate-300">
                      Science Lab · Manager · 3D World · Coding · Creative
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setAppCreatorOpen(true);
                  }}
                  data-testid="mobile-menu-app-creator"
                  className="col-span-2 flex items-center gap-3 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-[#0F1F3E] to-[#1A1642] hover:border-cyan-300/70 p-3 text-left transition-colors"
                >
                  <Wand2 className="w-5 h-5 text-cyan-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">MAX App Creator</div>
                    <div className="text-[10px] text-slate-300">
                      Build, edit, preview & export HTML/CSS/JS apps
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setThoughtsToCreationOpen(true);
                  }}
                  data-testid="mobile-menu-thoughts-to-creation"
                  className="col-span-2 flex items-center gap-3 rounded-xl border border-amber-400/40 bg-gradient-to-r from-[#1A1440] to-[#0E2440] hover:border-cyan-300/70 p-3 text-left transition-colors"
                >
                  <Lightbulb className="w-5 h-5 text-amber-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">THOUGHTS TO CREATION</div>
                    <div className="text-[10px] text-slate-300">
                      Turn ideas, voice, images & docs into apps, decks & stories
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setMaxWorldOpen(true);
                  }}
                  data-testid="mobile-menu-max-world"
                  className="col-span-2 flex items-center gap-3 rounded-xl border border-sky-400/40 bg-gradient-to-r from-[#0C203D] to-[#1A1440] hover:border-sky-300/70 p-3 text-left transition-colors"
                >
                  <Globe className="w-5 h-5 text-sky-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">MAX WORLD</div>
                    <div className="text-[10px] text-slate-300">
                      Interactive 3D world, MAX avatar, games, quests & science lab
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setParallelUniverseOpen(true);
                  }}
                  data-testid="mobile-menu-parallel-universe"
                  className="col-span-2 flex items-center gap-3 rounded-xl border border-violet-400/45 bg-gradient-to-r from-[#1A103D] to-[#0B2340] hover:border-cyan-300/70 p-3 text-left transition-colors"
                >
                  <Orbit className="w-5 h-5 text-cyan-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">MAX PARALLEL UNIVERSE</div>
                    <div className="text-[10px] text-slate-300">
                      5 AI robots in holographic chambers, parallel runs & synthesis
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setLostFoundOpen(true);
                  }}
                  data-testid="mobile-menu-lost-found"
                  className="col-span-2 flex items-center gap-3 rounded-xl border border-fuchsia-400/40 bg-gradient-to-r from-[#22103B] to-[#0D213B] hover:border-fuchsia-300/70 p-3 text-left transition-colors"
                >
                  <ScanSearch className="w-5 h-5 text-fuchsia-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">MAX Universal Object Finder</div>
                    <div className="text-[10px] text-slate-300">
                      Scan any place, highlight objects &amp; find items in EN / தமிழ் / Tanglish
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setArCompanionOpen(true);
                  }}
                  data-testid="mobile-menu-ar-companion"
                  className="col-span-2 flex items-center gap-3 rounded-xl border border-sky-400/45 bg-gradient-to-r from-[#0C1D3F] to-[#0B2B45] hover:border-sky-300/80 p-3 text-left transition-colors"
                >
                  <Camera className="w-5 h-5 text-sky-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">MAX AR Companion Mode</div>
                    <div className="text-[10px] text-slate-300">
                      Full-body 3D MAX in WebXR AR, camera overlay, or 3D studio with live voice
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setCallAssistantOpen(true);
                  }}
                  data-testid="mobile-menu-call-assistant"
                  className="col-span-2 flex items-center gap-3 rounded-xl border border-violet-400/45 bg-gradient-to-r from-[#171238] to-[#0D1E3E] hover:border-violet-300/80 p-3 text-left transition-colors"
                >
                  <PhoneCall className="w-5 h-5 text-violet-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">MAX AI Call Assistant</div>
                    <div className="text-[10px] text-slate-300">
                      Permission-gated AI call handling, disclosure script &amp; privacy controls
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setWarRoomOpen(true);
                  }}
                  className="flex flex-col items-start gap-1.5 rounded-xl border border-sky-400/25 bg-[#141A3B] hover:bg-[#1E2654] p-3 text-left transition-colors"
                >
                  <Users className="w-4 h-4 text-sky-300" />
                  <div className="text-xs font-semibold text-white">Agent War Room</div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    10 specialist AI agents
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setWorkExecutorOpen(true);
                  }}
                  className="flex flex-col items-start gap-1.5 rounded-xl border border-emerald-400/25 bg-[#141A3B] hover:bg-[#1E2654] p-3 text-left transition-colors"
                >
                  <Briefcase className="w-4 h-4 text-emerald-300" />
                  <div className="text-xs font-semibold text-white">Work Executor</div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    Plan, run code & files
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFeaturesMenuOpen(false);
                    setSettingsOpen(false);
                    handleOpenManualHealthGuard();
                  }}
                  className="flex flex-col items-start gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/60 hover:bg-rose-900/70 p-3 text-left transition-colors"
                >
                  <HeartPulse className="w-4 h-4 text-rose-300" />
                  <div className="text-xs font-semibold text-rose-100">Health Guard SOS</div>
                  <div className="text-[10px] text-rose-200/75 leading-snug">
                    Emergency triage & 112
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setMemoryDashboardOpen(true);
                  }}
                  className="flex flex-col items-start gap-1.5 rounded-xl border border-violet-400/25 bg-[#141A3B] hover:bg-[#1E2654] p-3 text-left transition-colors"
                >
                  <Brain className="w-4 h-4 text-violet-300" />
                  <div className="text-xs font-semibold text-white">Memory Brain</div>
                  <div className="text-[10px] text-slate-400 leading-snug tabular-nums">
                    {memories.length} saved memories
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeAllPanels();
                    setLearningDashboardOpen(true);
                  }}
                  className="relative flex flex-col items-start gap-1.5 rounded-xl border border-emerald-400/25 bg-[#141A3B] hover:bg-[#1E2654] p-3 text-left transition-colors"
                >
                  <TrendingUp className="w-4 h-4 text-emerald-300" />
                  <div className="text-xs font-semibold text-white">Self-Improving AI</div>
                  <div className="text-[10px] text-slate-400 leading-snug tabular-nums">
                    {approvedRulesCount} active rules
                  </div>
                  {pendingSuggestion && (
                    <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-amber-400" />
                  )}
                </button>
              </div>

              {/* Live AI Status + Retry Gemini */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-400/20 bg-[#0A0F24] p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        brainUi.state === 'gemini_primary'
                          ? 'bg-emerald-400'
                          : brainUi.state === 'gemini_quota_exhausted'
                            ? 'bg-amber-400'
                            : brainUi.state === 'gemini_reconnecting'
                              ? 'bg-violet-400 animate-pulse'
                              : 'bg-rose-400'
                      }`}
                    />
                    <span className="truncate">{brainUi.label}</span>
                  </div>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">{brainUi.detail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRetryGeminiNow()}
                  disabled={isRetryingGemini || isThinking}
                  className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/35 text-[11px] font-semibold text-violet-100 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                >
                  <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                  <span>{brainUi.state === 'gemini_primary' ? 'Verify' : 'Retry Gemini'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Persistent Critical Emergency Safety Bar (keeps Call 112 visible even if full SOS modal is minimized) */}
      {healthGuardResponse &&
        healthGuardResponse.triage.urgency === 'critical' &&
        !healthGuardOpen && (
          <div
            role="alert"
            aria-label="Critical Emergency Safety Bar"
            className="shrink-0 bg-rose-950/95 border-b border-rose-500/60 px-3 py-2 sm:px-5 flex flex-wrap items-center justify-between gap-2 z-30"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <HeartPulse className="w-4 h-4 text-rose-300 shrink-0" />
              <div className="min-w-0 text-xs sm:text-sm text-rose-50 leading-snug">
                <strong className="text-white uppercase tracking-wide mr-1.5">
                  Critical Safety Alert:
                </strong>
                <span>
                  Prioritize calling 112 over chatting with MAX AI. Not contacted automatically.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href="tel:112"
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors shadow"
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span>Call 112</span>
              </a>
              <button
                type="button"
                onClick={() => setHealthGuardOpen(true)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-black/35 hover:bg-black/55 border border-rose-300/40 text-rose-100 text-xs font-semibold transition-colors"
              >
                View Steps
              </button>
              <button
                type="button"
                onClick={() => {
                  speechPlayerRef.current?.stop();
                  setIsSpeaking(false);
                  setHealthGuardResponse(null);
                  setEmotion(PERSONALITY_EMOTIONS[personalityMode]);
                }}
                className="min-h-[40px] min-w-[40px] px-2 rounded-xl text-rose-200 hover:text-white hover:bg-white/10 text-xs transition-colors"
                aria-label="Exit active emergency alert bar"
              >
                Exit
              </button>
            </div>
          </div>
        )}

      {/* Main Responsive Workspace: Mobile vertical stack, Desktop 2-column split */}
      <main
        className={`flex-1 min-h-0 flex flex-col lg:grid ${
          gameArenaOpen
            ? 'lg:grid-cols-[minmax(320px,0.72fr)_minmax(540px,1fr)] xl:grid-cols-[440px_1fr]'
            : 'lg:grid-cols-[1fr_430px] xl:grid-cols-[1fr_470px]'
        }`}
      >
        {/* Primary 3D MAX Stage */}
        <section
          className={`flex flex-col relative ${
            gameArenaOpen
              ? 'flex-none h-[225px] sm:h-[250px] lg:flex-1 lg:h-auto lg:min-h-0'
              : birthdaySurpriseOpen && celebratingBirthday
                ? 'flex-1 min-h-[260px] lg:min-h-0'
                : 'flex-1 min-h-0'
          }`}
        >
          <RobotViewport
            emotion={emotion}
            personalityMode={personalityMode}
            isSpeaking={isSpeaking}
            isListening={voiceStatus === 'listening'}
            isThinking={isThinking}
            isSearching={isSearching}
            isStreaming={isStreaming}
            isLocalMode={brainUi.state === 'gemini_quota_exhausted' || brainUi.state === 'gemini_unavailable'}
            brainUiState={brainUi.state}
            brainUiLabel={brainUi.label}
            speechLevel={speechLevel}
            speechRoundness={speechRoundness}
            hologramMode={hologramMode}
            onSelectEmotion={handleSelectRobotEmotion}
          />

          {/* Live Speech Bubble Caption under 3D MAX (hidden on mobile during Birthday Surprise Mode or Game Arena so full robot face gets max room) */}
          <div
            className={`shrink-0 px-4 py-2.5 bg-[#0A0F24] border-t border-violet-500/20 ${
              gameArenaOpen || (birthdaySurpriseOpen && celebratingBirthday)
                ? 'hidden lg:block'
                : ''
            }`}
          >
            <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-violet-300 flex items-center gap-1.5">
                  <span>
                    MAX{' '}
                    {isSpeaking
                      ? 'is speaking'
                      : isSearching
                        ? 'is searching'
                        : isStreaming
                          ? 'is responding'
                          : isThinking
                            ? 'is thinking'
                            : 'says'}
                  </span>
                  {latestMaxMessage?.source === 'backup' && !localMode.active && (
                    <span className="text-[11px] font-semibold text-violet-200">
                      · {latestMaxMessage.brainLabel || 'Backup Brain'}
                    </span>
                  )}
                </p>
                <p className="text-sm sm:text-base text-slate-100 leading-snug line-clamp-2 mt-0.5">
                  {captionText}
                </p>
              </div>

              {needsAudioUnlock ? (
                <button
                  type="button"
                  onClick={handleUnlockGreeting}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
                >
                  Tap to hear MAX
                </button>
              ) : (
                latestMaxMessage && (
                  <button
                    type="button"
                    onClick={() => handleReplayMessage(latestMaxMessage)}
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] px-3 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-xs font-medium text-violet-200 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                    aria-label="Replay MAX greeting or last reply"
                  >
                    <Volume2 className="w-4 h-4 sm:mr-1.5" />
                    <span className="hidden sm:inline">Replay</span>
                  </button>
                )
              )}
            </div>
          </div>
        </section>

        {/* Conversational Panel (Always visible on Desktop, Drawer on Mobile) + Shared Composer, Birthday Wish Card, or MAX Game Arena */}
        <aside
          className={`lg:h-full lg:min-h-0 flex flex-col border-t lg:border-t-0 lg:border-l border-violet-500/20 bg-[#0B1026] ${
            gameArenaOpen
              ? 'flex-1 min-h-0 overflow-hidden'
              : birthdaySurpriseOpen && celebratingBirthday
                ? 'shrink-0 max-h-[46dvh] lg:max-h-none overflow-hidden'
                : 'shrink-0'
          }`}
        >
          {gameArenaOpen ? (
            <MaxGameArena
              onClose={() => {
                speechPlayerRef.current?.stop();
                setIsSpeaking(false);
                setGameArenaOpen(false);
                setEmotion(PERSONALITY_EMOTIONS[personalityMode]);
              }}
              onMaxReaction={handleGameArenaReaction}
            />
          ) : birthdaySurpriseOpen && celebratingBirthday ? (
            <BirthdayWishCard
              open={birthdaySurpriseOpen}
              birthday={celebratingBirthday}
              allTodaysBirthdays={todaysBirthdays}
              isSpeaking={isSpeaking}
              needsAudioUnlock={needsAudioUnlock}
              onReplay={() => triggerBirthdayCelebration(celebratingBirthday)}
              onSelectBirthday={(entry) => triggerBirthdayCelebration(entry)}
              onEditBirthdays={() => {
                setBirthdaySurpriseOpen(false);
                birthdayActiveRef.current = false;
                setBirthdayModalOpen(true);
              }}
              onClose={handleCloseBirthdaySurprise}
            />
          ) : (
            <>
              {/* Desktop Chat History */}
              <div className="hidden lg:flex lg:flex-1 lg:min-h-0 lg:flex-col">
            <ChatPanel
              sessions={sessions}
              activeSessionId={activeSession.id}
              messages={messages}
              personalityMode={personalityMode}
              isThinking={isThinking}
              isSearching={isSearching}
              onSelectSession={handleSelectSession}
              onCreateSession={handleCreateSession}
              onDeleteSession={handleDeleteSession}
              onReplayVoice={handleReplayMessage}
              onRegenerateMessage={(msg) => void handleRegenerateMessage(msg)}
              onSubmitFeedback={handleSubmitChatFeedback}
              onClearHistory={handleClearHistory}
              onQuickPrompt={(prompt) => void handleSendText(prompt)}
              onOpenEmergencySos={() => setHealthGuardOpen(true)}
            />
          </div>

          {/* Backup Brain Failover Notice */}
          {dualBrainStatus?.activeBrain === 'backup' &&
            !localMode.active &&
            !backupBannerDismissed && (
              <div
                role="status"
                className="mx-3 mt-2 px-3 py-2 rounded-xl bg-violet-950/75 border border-violet-400/40 text-xs text-violet-100 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 leading-snug">
                  <span className="font-semibold text-violet-200">{brainUi.label}:</span>{' '}
                  <span>
                    {dualBrainStatus.backup.label} active while Gemini recovers (
                    {dualBrainStatus.lastSwitchReason || 'Automatic failover'}).
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleRetryGeminiNow()}
                    disabled={isRetryingGemini || isThinking}
                    className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/30 text-[11px] font-medium text-violet-100 disabled:opacity-50 whitespace-nowrap transition-colors"
                  >
                    <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                    <span>{isRetryingGemini ? 'Retrying…' : 'Retry Gemini'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackupBannerDismissed(true)}
                    className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg hover:bg-white/10 shrink-0"
                    aria-label="Hide backup brain notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

          {/* Gemini Quota Exhausted / Unavailable / Reconnecting Notice */}
          {(localMode.active ||
            brainUi.state === 'gemini_reconnecting' ||
            brainUi.state === 'gemini_quota_exhausted' ||
            brainUi.state === 'gemini_unavailable') &&
            !localBannerDismissed && (
              <div
                role="status"
                className={`mx-3 mt-2 px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  brainUi.state === 'gemini_reconnecting'
                    ? 'bg-violet-950/75 border-violet-400/40 text-violet-100'
                    : brainUi.state === 'gemini_quota_exhausted'
                      ? 'bg-amber-950/75 border-amber-500/35 text-amber-100'
                      : 'bg-rose-950/75 border-rose-500/35 text-rose-100'
                }`}
              >
                <div className="min-w-0 leading-snug">
                  <span
                    className={`font-semibold ${
                      brainUi.state === 'gemini_reconnecting'
                        ? 'text-violet-200'
                        : brainUi.state === 'gemini_quota_exhausted'
                          ? 'text-amber-300'
                          : 'text-rose-300'
                    }`}
                  >
                    {brainUi.label}:
                  </span>{' '}
                  <span>{brainUi.detail}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleRetryGeminiNow()}
                    disabled={isRetryingGemini || isThinking}
                    className={`inline-flex items-center gap-1 min-h-[30px] px-2 rounded-lg border text-[11px] font-medium disabled:opacity-50 whitespace-nowrap ${
                      brainUi.state === 'gemini_reconnecting'
                        ? 'bg-violet-600/25 hover:bg-violet-600/40 border-violet-400/35 text-violet-100'
                        : brainUi.state === 'gemini_quota_exhausted'
                          ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/30 text-amber-100'
                          : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/30 text-rose-100'
                    }`}
                  >
                    <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                    <span>{isRetryingGemini ? 'Retrying…' : 'Retry Gemini'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocalBannerDismissed(true)}
                    className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg hover:bg-white/10 shrink-0"
                    aria-label="Hide AI status notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

          {/* Memory Save Consent Prompt */}
          {pendingMemory && memoryStatus.enabled && (
            <div
              role="region"
              aria-label="Permission to save memory"
              className="mx-3 mt-2 px-3 py-2 rounded-xl bg-violet-950/75 border border-violet-400/40 text-xs text-violet-100 flex items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <Brain className="w-3.5 h-3.5 text-violet-300 shrink-0 mt-0.5" />
                <div className="min-w-0 leading-snug">
                  <span className="font-semibold text-violet-200">
                    Remember {pendingMemory.reason}?
                  </span>{' '}
                  <span className="text-slate-200 break-words">
                    "{pendingMemory.content}"
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleSaveMemory(pendingMemory.content, pendingMemory.category);
                    setPendingMemory(null);
                  }}
                  className="min-h-[30px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold whitespace-nowrap transition-colors"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setPendingMemory(null)}
                  className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white shrink-0"
                  aria-label="Dismiss memory suggestion"
                  title="Don't save"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Controlled Self-Improvement Suggestion Consent Prompt */}
          {pendingSuggestion && !pendingMemory && (
            <div
              role="region"
              aria-label="Approve learning improvement suggestion"
              className="mx-3 mt-2 px-3 py-2 rounded-xl bg-emerald-950/75 border border-emerald-400/35 text-xs text-emerald-100 flex items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-300 shrink-0 mt-0.5" />
                <div className="min-w-0 leading-snug">
                  <span className="font-semibold text-emerald-200">
                    Approve improvement rule?
                  </span>{' '}
                  <span className="text-slate-200 break-words">
                    "{pendingSuggestion.suggestedRule}"
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleApproveSuggestion(pendingSuggestion);
                  }}
                  className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold whitespace-nowrap transition-colors"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleDismissSuggestion(pendingSuggestion.patternKey)}
                  className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white shrink-0"
                  aria-label="Dismiss learning suggestion"
                  title="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Error Notice */}
          {errorBanner && (
            <div
              role="alert"
              className="mx-3 mt-2 px-3 py-2 rounded-xl bg-rose-950/90 border border-rose-500/40 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2"
            >
              <span className="leading-snug flex-1 min-w-[180px]">{errorBanner}</span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleRetryGeminiNow()}
                  disabled={isRetryingGemini || isThinking}
                  className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3 h-3 ${isRetryingGemini ? 'animate-spin' : ''}`} />
                  <span>{isRetryingGemini ? 'Retrying…' : 'Retry Gemini'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg hover:bg-white/10 shrink-0"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Personality & Language Selectors + Thumb-Zone Composer */}
          <div className="p-3 sm:p-4 bg-[#0B1026] border-t border-violet-500/15 space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {/* Personality Mode Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-violet-300/80 whitespace-nowrap shrink-0">
                Mode
              </span>
              <div
                className="flex items-center gap-1 p-1 rounded-xl bg-[#131938] border border-violet-400/15 flex-1 min-w-0"
                role="group"
                aria-label="MAX personality mode"
              >
                {PERSONALITY_MODES.map((mode) => {
                  const active = personalityMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectPersonality(mode.id)}
                      className={`flex-1 min-w-0 min-h-[34px] px-1.5 sm:px-2 py-1 rounded-lg text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                        active
                          ? 'bg-violet-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Language Mode Segmented Control */}
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-1 p-1 rounded-xl bg-[#131938] border border-violet-400/15 w-full"
                role="group"
                aria-label="Conversation language mode"
              >
                {LANGUAGE_MODES.map((mode) => {
                  const active = languageMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setLanguageMode(mode.id)}
                      className={`flex-1 min-h-[34px] px-2 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                        active
                          ? 'bg-violet-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Text Input + Mic + Web Search Toggle + Send/Stop */}
            <form onSubmit={handleFormSubmit} className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => void handleToggleMic()}
                disabled={voiceStatus === 'transcribing' || isThinking}
                className={`min-h-[44px] min-w-[42px] px-2.5 rounded-xl flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  voiceStatus === 'listening'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : voiceStatus === 'transcribing'
                      ? 'bg-amber-600 text-white opacity-80'
                      : 'bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-violet-200'
                }`}
                aria-label={
                  voiceStatus === 'listening'
                    ? 'Stop voice recording'
                    : 'Speak to MAX using microphone'
                }
              >
                {voiceStatus === 'listening' ? (
                  <MicOff className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  voiceStatus === 'listening'
                    ? 'Listening… tap mic to send'
                    : voiceStatus === 'transcribing'
                      ? 'Transcribing voice…'
                      : 'Talk to MAX in English, தமிழ், or Tanglish…'
                }
                disabled={isThinking || voiceStatus === 'transcribing'}
                className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#131938] border border-violet-400/25 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-500/30"
              />

              {isThinking ? (
                <button
                  type="button"
                  onClick={handleStopGenerating}
                  className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                  aria-label="Stop generating response"
                  title="Stop generating"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim() || voiceStatus === 'transcribing'}
                  className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:hover:bg-violet-600 text-white flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
                  aria-label="Send message to MAX"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
          </div>
            </>
          )}
        </aside>
      </main>

      {/* Mobile Slide-Up Chat History Sheet */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-black/70"
          role="dialog"
          aria-modal="true"
          aria-label="MAX Chat History"
        >
          <div
            className="flex-1"
            onClick={() => setHistoryOpen(false)}
          />
          <div className="h-[80dvh] rounded-t-3xl border-t border-violet-400/25 bg-[#0B1026] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 pt-3 pb-1 shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-slate-600 mx-auto" />
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10"
                aria-label="Close chat history"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <ChatPanel
                sessions={sessions}
                activeSessionId={activeSession.id}
                messages={messages}
                personalityMode={personalityMode}
                isThinking={isThinking}
                isSearching={isSearching}
                onSelectSession={handleSelectSession}
                onCreateSession={handleCreateSession}
                onDeleteSession={handleDeleteSession}
                onReplayVoice={(msg) => {
                  handleReplayMessage(msg);
                  setHistoryOpen(false);
                }}
                onRegenerateMessage={(msg) => {
                  setHistoryOpen(false);
                  void handleRegenerateMessage(msg);
                }}
                onSubmitFeedback={handleSubmitChatFeedback}
                onClearHistory={handleClearHistory}
                onQuickPrompt={(prompt) => {
                  setHistoryOpen(false);
                  void handleSendText(prompt);
                }}
                onOpenEmergencySos={() => {
                  setHistoryOpen(false);
                  setHealthGuardOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      <MemoryDashboard
        open={memoryDashboardOpen}
        memories={memories}
        status={memoryStatus}
        onClose={() => setMemoryDashboardOpen(false)}
        onToggleEnabled={handleToggleMemoryEnabled}
        onSaveMemory={handleSaveMemory}
        onEditMemory={handleEditMemory}
        onDeleteMemory={handleDeleteMemory}
        onClearAllMemories={handleClearAllMemories}
      />

      <LearningDashboard
        open={learningDashboardOpen}
        status={learningStatus}
        feedbacks={feedbacks}
        patterns={mistakePatterns}
        suggestions={improvementSuggestions}
        rules={learningRules}
        history={learningHistory}
        onClose={() => setLearningDashboardOpen(false)}
        onToggleEnabled={handleToggleLearningEnabled}
        onApproveSuggestion={handleApproveSuggestion}
        onDismissSuggestion={handleDismissSuggestion}
        onAddRule={handleAddLearningRule}
        onEditRule={handleEditLearningRule}
        onDeleteRule={handleDeleteLearningRule}
        onClearAllRules={handleClearAllRules}
        onDeleteFeedback={handleDeleteFeedback}
        onClearAllFeedbackAndHistory={handleClearAllFeedbackAndHistory}
      />

      <WarRoomDashboard
        open={warRoomOpen}
        memories={memories}
        memoryEnabled={memoryStatus.enabled}
        learningRules={learningRules}
        learningEnabled={learningStatus.enabled}
        languageMode={languageMode}
        personalityMode={personalityMode}
        isLocalModeActive={localMode.active}
        localModeRetryAt={localMode.retryAt}
        brainUiState={brainUi.state}
        brainUiLabel={brainUi.label}
        isRetryingGemini={isRetryingGemini}
        onRetryGemini={() => void handleRetryGeminiNow()}
        onClose={() => setWarRoomOpen(false)}
        onGeminiError={recordGeminiError}
        onDualBrainStatusChange={setDualBrainStatus}
        onGeminiRestored={() => {
          if (localModeRef.current.active) {
            const restored: LocalModeState = { active: false, reason: '', retryAt: 0 };
            localModeRef.current = restored;
            setLocalMode(restored);
            setLocalBannerDismissed(false);
          }
          setBackupBannerDismissed(false);
        }}
        onMemoriesRecalled={markMemoriesRecalled}
        onLearningRulesApplied={markLearningRulesApplied}
        onSubmitFeedback={handleSubmitWarRoomFeedback}
        onApplyRobotEmotion={(nextEmotion) => setEmotion(nextEmotion)}
        onSpeakFinalReply={(textToSpeak, lang, isLocal) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, lang, isLocal, { personality: personalityMode });
        }}
        onSaveToChatHistory={(promptText, response: WarRoomResponse) => {
          const targetId = activeSessionIdRef.current || activeSession.id;
          const now = Date.now();
          const userMsg: ChatMessage = {
            id: `user-wr-${now}`,
            role: 'user',
            text: `[War Room · ${response.mode.toUpperCase()}] ${promptText}`,
            emotion: detectTextEmotion(promptText).emotion,
            timestamp: now,
          };
          const maxMsg: ChatMessage = {
            id: `max-wr-${now + 1}`,
            role: 'assistant',
            text: response.finalReply,
            speechText: response.speechText,
            emotion: response.emotion,
            detectedLanguage: response.detectedLanguage,
            personality: personalityMode,
            source: response.source,
            ...(response.brainLabel ? { brainLabel: response.brainLabel } : {}),
            ...(response.brainProvider ? { brainProvider: response.brainProvider } : {}),
            ...(response.model ? { model: response.model } : {}),
            ...(response.usedMemoriesCount > 0 ? { recalledCount: response.usedMemoriesCount } : {}),
            ...(response.usedLearningRulesCount && response.usedLearningRulesCount > 0
              ? { appliedRulesCount: response.usedLearningRulesCount }
              : {}),
            timestamp: now + 1,
          };
          updateSessionMessages(targetId, (prev) => [...prev, userMsg, maxMsg], promptText);
          setEmotion(response.emotion);
        }}
        onEmergencyDetected={(rawTaskText) => {
          const triggered = activateEmergencyResponseMode(rawTaskText, {
            addEphemeralNotice: true,
          });
          return Boolean(triggered);
        }}
      />

      <NexusProjectBuilder
        open={nexusBuilderOpen}
        memories={memories}
        memoryEnabled={memoryStatus.enabled}
        learningRules={learningRules}
        learningEnabled={learningStatus.enabled}
        languageMode={languageMode}
        personalityMode={personalityMode}
        brainUiState={brainUi.state}
        brainUiLabel={brainUi.label}
        isRetryingGemini={isRetryingGemini}
        onRetryGemini={() => void handleRetryGeminiNow()}
        onClose={() => setNexusBuilderOpen(false)}
        onDualBrainStatusChange={setDualBrainStatus}
        onMemoriesRecalled={markMemoriesRecalled}
        onLearningRulesApplied={markLearningRulesApplied}
        onApplyRobotEmotion={(nextEmotion) => setEmotion(nextEmotion)}
        onSpeakStatus={(textToSpeak, lang, isLocal) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, lang, isLocal, { personality: personalityMode });
        }}
        onSaveProjectToChat={(nexusProject: NexusProjectSnapshot) => {
          const targetId = activeSessionIdRef.current || activeSession.id;
          const now = Date.now();
          const userMsg: ChatMessage = {
            id: `user-nx-${now}`,
            role: 'user',
            text: `[NEXUS PROJECT BUILDER] ${nexusProject.idea}`,
            emotion: detectTextEmotion(nexusProject.idea).emotion,
            timestamp: now,
          };
          const maxMsg: ChatMessage = {
            id: `max-nx-${now + 1}`,
            role: 'assistant',
            text:
              nexusProject.finalSummary ||
              `NEXUS Project "${nexusProject.requirements?.projectTitle || nexusProject.idea}" status: ${nexusProject.status} (${nexusProject.verificationSummary}).`,
            speechText: `NEXUS finished ${nexusProject.requirements?.projectTitle || 'the project'}. ${nexusProject.verificationSummary}`,
            emotion: nexusProject.verified ? 'excited' : 'neutral',
            detectedLanguage: 'english',
            personality: personalityMode,
            source: nexusProject.source,
            brainLabel: nexusProject.brainLabel,
            ...(nexusProject.model ? { model: nexusProject.model } : {}),
            ...(nexusProject.usedMemoriesCount > 0 ? { recalledCount: nexusProject.usedMemoriesCount } : {}),
            ...(nexusProject.usedLearningRulesCount > 0
              ? { appliedRulesCount: nexusProject.usedLearningRulesCount }
              : {}),
            timestamp: now + 1,
          };
          updateSessionMessages(
            targetId,
            (prev) => [...prev, userMsg, maxMsg],
            nexusProject.requirements?.projectTitle || nexusProject.idea,
          );
          setEmotion(nexusProject.verified ? 'excited' : 'neutral');
        }}
      />

      <WorkExecutorWorkspace
        open={workExecutorOpen}
        memories={memories}
        memoryEnabled={memoryStatus.enabled}
        learningRules={learningRules}
        learningEnabled={learningStatus.enabled}
        languageMode={languageMode}
        personalityMode={personalityMode}
        brainUiState={brainUi.state}
        brainUiLabel={brainUi.label}
        isRetryingGemini={isRetryingGemini}
        onRetryGemini={() => void handleRetryGeminiNow()}
        onClose={() => setWorkExecutorOpen(false)}
        onDualBrainStatusChange={setDualBrainStatus}
        onMemoriesRecalled={markMemoriesRecalled}
        onLearningRulesApplied={markLearningRulesApplied}
        onApplyRobotEmotion={(nextEmotion) => setEmotion(nextEmotion)}
        onSpeakStatus={(textToSpeak, lang, isLocal) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, lang, isLocal, { personality: personalityMode });
        }}
        onSaveTaskToChat={(execTask: ExecutorTaskSnapshot) => {
          const targetId = activeSessionIdRef.current || activeSession.id;
          const now = Date.now();
          const userMsg: ChatMessage = {
            id: `user-ex-${now}`,
            role: 'user',
            text: `[WORK EXECUTOR] ${execTask.prompt}`,
            emotion: detectTextEmotion(execTask.prompt).emotion,
            timestamp: now,
          };
          const reportSummary = execTask.report
            ? `${execTask.report.headline}\n\n${execTask.report.executionSummary}\n\n${execTask.report.verificationSummary}\n\nDeliverables: ${execTask.report.deliverablesDelivered.join(', ') || 'None'}`
            : `Task "${execTask.title}" status: ${execTask.status}.`;
          const maxMsg: ChatMessage = {
            id: `max-ex-${now + 1}`,
            role: 'assistant',
            text: reportSummary,
            speechText: execTask.report?.headline || execTask.currentStepLabel,
            emotion: execTask.status === 'completed' ? 'excited' : 'neutral',
            detectedLanguage: 'english',
            personality: personalityMode,
            source: execTask.source,
            brainLabel: execTask.brainLabel,
            ...(execTask.model ? { model: execTask.model } : {}),
            ...(execTask.usedMemoriesCount > 0 ? { recalledCount: execTask.usedMemoriesCount } : {}),
            ...(execTask.usedLearningRulesCount > 0
              ? { appliedRulesCount: execTask.usedLearningRulesCount }
              : {}),
            timestamp: now + 1,
          };
          updateSessionMessages(
            targetId,
            (prev) => [...prev, userMsg, maxMsg],
            execTask.title,
          );
          setEmotion(execTask.status === 'completed' ? 'excited' : 'neutral');
        }}
        onEmergencyDetected={(rawTaskText) => {
          const triggered = activateEmergencyResponseMode(rawTaskText, {
            addEphemeralNotice: true,
          });
          return Boolean(triggered);
        }}
      />

      <HealthGuardModal
        open={healthGuardOpen}
        response={healthGuardResponse}
        privacySettings={healthPrivacySettings}
        onClose={() => setHealthGuardOpen(false)}
        onFalseAlarm={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setHealthGuardOpen(false);
          setHealthGuardResponse(null);
          setEmotion(PERSONALITY_EMOTIONS[personalityMode]);
        }}
        onReplayAlertSpeech={(textToSpeak, lang) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, lang, true, { personality: personalityMode });
        }}
        onSaveTrustedContact={handleSaveHealthTrustedContact}
        onDeleteTrustedContact={handleDeleteHealthTrustedContact}
        onClearAllHealthPrivacyData={handleClearAllHealthPrivacyData}
      />

      <BirthdayModal
        open={birthdayModalOpen}
        birthdays={birthdays}
        storageError={birthdayStorageError}
        onClose={() => setBirthdayModalOpen(false)}
        onAddBirthday={handleAddBirthday}
        onUpdateBirthday={handleUpdateBirthday}
        onDeleteBirthday={handleDeleteBirthday}
        onCelebrateNow={(entry) => triggerBirthdayCelebration(entry)}
      />

      <BirthdayCelebrationEffects open={birthdaySurpriseOpen} />

      <DigitalTwinWorkspace
        open={digitalTwinOpen}
        languageMode={languageMode}
        personalityMode={personalityMode}
        memories={memories}
        memoryEnabled={memoryStatus.enabled}
        learningRules={learningRules}
        learningEnabled={learningStatus.enabled}
        onClose={() => setDigitalTwinOpen(false)}
        onApplyRobotEmotion={handleSelectRobotEmotion}
        onSpeakText={(textToSpeak, lang) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, lang, false, { personality: personalityMode });
        }}
        onSaveToChat={(userPrompt, maxReply, replyEmotion, lang, meta) => {
          const targetId = activeSessionIdRef.current || activeSession.id;
          const now = Date.now();
          const userMsg: ChatMessage = {
            id: `user-dt-${now}`,
            role: 'user',
            text: userPrompt,
            emotion: detectTextEmotion(userPrompt).emotion,
            timestamp: now,
          };
          const maxMsg: ChatMessage = {
            id: `max-dt-${now + 1}`,
            role: 'assistant',
            text: maxReply,
            speechText: maxReply,
            emotion: replyEmotion,
            detectedLanguage: lang,
            personality: personalityMode,
            source: meta?.source || 'gemini',
            ...(meta?.model ? { model: meta.model } : {}),
            timestamp: now + 1,
          };
          updateSessionMessages(targetId, (prev) => [...prev, userMsg, maxMsg], 'Digital Twin MAX');
          setEmotion(replyEmotion);
        }}
        onGeminiError={recordGeminiError}
        onGeminiRestored={() => {
          if (localModeRef.current.active) {
            const restored: LocalModeState = { active: false, reason: '', retryAt: 0 };
            localModeRef.current = restored;
            setLocalMode(restored);
            setLocalBannerDismissed(false);
          }
          setBackupBannerDismissed(false);
        }}
        onDualBrainStatusChange={setDualBrainStatus}
      />

      <MaxUltimateHub
        open={ultimateHubOpen}
        languageMode={languageMode}
        personalityMode={personalityMode}
        onClose={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setUltimateHubOpen(false);
        }}
        onSpeakText={(textToSpeak) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          // Use local SpeechSynthesis voice so Hub explanations are instant and free of API quota cost
          speakMessage(textToSpeak, 'english', true, {
            triggerAutoListenOnEnd: false,
            suppressAutoplayError: true,
            personality: personalityMode,
          });
        }}
      />

      <MaxAppCreator
        open={appCreatorOpen}
        onClose={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setAppCreatorOpen(false);
        }}
        onSpeakText={(textToSpeak) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, 'english', true, {
            triggerAutoListenOnEnd: false,
            suppressAutoplayError: true,
            personality: personalityMode,
          });
        }}
      />

      <ThoughtsToCreationWorkspace
        open={thoughtsToCreationOpen}
        onClose={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setThoughtsToCreationOpen(false);
        }}
        onSpeakText={(textToSpeak) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, 'english', true, {
            triggerAutoListenOnEnd: false,
            suppressAutoplayError: true,
            personality: personalityMode,
          });
        }}
      />

      <MaxWorldWorkspace
        open={maxWorldOpen}
        onClose={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setMaxWorldOpen(false);
        }}
        hologramMode={hologramMode}
        onToggleHologramMode={() => setHologramMode((prev) => !prev)}
        personalityMode={personalityMode}
        languageMode={languageMode}
        emotion={emotion}
        speechLevel={speechLevel}
        speechRoundness={speechRoundness}
        isSpeaking={isSpeaking}
        onSpeakText={(textToSpeak) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, languageMode === 'auto' ? 'english' : languageMode, true, {
            triggerAutoListenOnEnd: false,
            suppressAutoplayError: true,
            personality: personalityMode,
          });
        }}
      />

      <ParallelUniverseWorkspace
        open={parallelUniverseOpen}
        onClose={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setParallelUniverseOpen(false);
        }}
        hologramMode={hologramMode}
        onToggleHologramMode={() => setHologramMode((prev) => !prev)}
        languageMode={languageMode}
        emotion={emotion}
        speechLevel={speechLevel}
        speechRoundness={speechRoundness}
        isSpeaking={isSpeaking}
        onSpeakText={(textToSpeak) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, languageMode === 'auto' ? 'english' : languageMode, true, {
            triggerAutoListenOnEnd: false,
            suppressAutoplayError: true,
            personality: personalityMode,
          });
        }}
      />

      <LostAndFoundWorkspace
        open={lostFoundOpen}
        onClose={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setLostFoundOpen(false);
        }}
        languageMode={languageMode}
        onSpeakText={(textToSpeak) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, languageMode === 'auto' ? 'english' : languageMode, true, {
            triggerAutoListenOnEnd: false,
            suppressAutoplayError: true,
            personality: personalityMode,
          });
        }}
      />

      <ArCompanionWorkspace
        open={arCompanionOpen}
        languageMode={languageMode}
        personalityMode={personalityMode}
        isSpeaking={isSpeaking}
        speechLevel={speechLevel}
        speechRoundness={speechRoundness}
        onClose={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setArCompanionOpen(false);
        }}
        onLanguageModeChange={(nextLang) => {
          setLanguageMode(nextLang);
        }}
        onSpeakText={(textToSpeak, lang, speakOpts) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, lang, false, {
            triggerAutoListenOnEnd: false,
            suppressAutoplayError: true,
            personality: personalityMode,
            onEnded: speakOpts?.onEnded,
          });
        }}
        onStopSpeaking={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setSpeechLevel(0);
          setSpeechRoundness(0.5);
        }}
      />

      <CallAssistantWorkspace
        open={callAssistantOpen}
        settings={callAssistantSettings}
        bridgeCapabilities={callBridgeCapabilities}
        summaries={callSummaries}
        activeNativeCall={activeNativeCall}
        personalityMode={personalityMode}
        isSpeaking={isSpeaking}
        onUpdateSettings={(next) => {
          setCallAssistantSettings(next);
          saveCallAssistantSettings(next);
        }}
        onSaveSummary={(record, persist) => {
          if (!persist) return;
          setCallSummaries((prev) => {
            const next = [record, ...prev].slice(0, 30);
            saveCallSummaries(next);
            return next;
          });
        }}
        onDeleteSummary={(id) => {
          setCallSummaries((prev) => {
            const next = prev.filter((item) => item.id !== id);
            saveCallSummaries(next);
            return next;
          });
        }}
        onClearAllSummaries={() => setCallSummaries([])}
        onSpeakText={(textToSpeak, lang, speakOpts) => {
          if (isMuted) {
            setIsMuted(false);
            isMutedRef.current = false;
            speechPlayerRef.current?.setMuted(false);
          }
          speechPlayerRef.current?.unlockAudio();
          speakMessage(textToSpeak, lang, false, {
            triggerAutoListenOnEnd: false,
            suppressAutoplayError: true,
            personality: personalityMode,
            onEnded: speakOpts?.onEnded,
          });
        }}
        onStopSpeaking={() => {
          speechPlayerRef.current?.stop();
          setIsSpeaking(false);
          setSpeechLevel(0);
          setSpeechRoundness(0.5);
        }}
        onHandoffNativeCall={async () => {
          const bridge = getNativeCallBridge();
          if (bridge && activeNativeCall) {
            await bridge.handoffToUser(activeNativeCall.callId);
          }
        }}
        onEndNativeCall={async () => {
          const bridge = getNativeCallBridge();
          if (bridge && activeNativeCall) {
            await bridge.endCall(activeNativeCall.callId);
          }
        }}
        onCloseNativeSession={() => setActiveNativeCall(null)}
        onRefreshCapabilities={() => setBridgeRefreshTick((t) => t + 1)}
        onClose={() => setCallAssistantOpen(false)}
      />

      <CallPermissionModal
        event={pendingIncomingCall}
        onAllow={(evt) => {
          if (!canAnswerCall(callAssistantSettingsRef.current, true)) {
            setPendingIncomingCall(null);
            return;
          }
          if (!callActionGuardRef.current.tryClaimAnswer(evt.callId)) {
            return;
          }
          setPendingIncomingCall(null);
          const bridge = getNativeCallBridge();
          if (!bridge) return;
          void bridge.answerCall(evt.callId).then((res) => {
            if (res.ok) {
              setActiveNativeCall(evt);
              setCallAssistantOpen(true);
            } else {
              callActionGuardRef.current.release(evt.callId);
            }
          });
        }}
        onDecline={(evt) => {
          if (!callActionGuardRef.current.tryClaimDecline(evt.callId)) {
            return;
          }
          setPendingIncomingCall(null);
          const bridge = getNativeCallBridge();
          if (bridge) {
            void bridge.declineCall(evt.callId);
          }
        }}
      />
    </div>
  );
}
