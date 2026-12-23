export type UserTextEmotion =
  | 'happy'
  | 'sad'
  | 'angry'
  | 'confused'
  | 'excited'
  | 'neutral';

export type RobotEmotion =
  | UserTextEmotion
  | 'surprised'
  | 'thinking';

export type LanguageMode = 'auto' | 'english' | 'tamil' | 'tanglish';

export type PersonalityMode = 'friendly' | 'funny' | 'teacher' | 'professional';

export const PERSONALITY_LABELS: Record<PersonalityMode, string> = {
  friendly: 'Friendly',
  funny: 'Funny',
  teacher: 'Teacher',
  professional: 'Professional',
};

export const PERSONALITY_EMOTIONS: Record<PersonalityMode, RobotEmotion> = {
  friendly: 'happy',
  funny: 'surprised',
  teacher: 'thinking',
  professional: 'thinking',
};

export type MemoryCategory = 'preference' | 'learning' | 'profile' | 'goal' | 'note';

export interface MemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  keywords: string[];
  createdAt: number;
  updatedAt: number;
  lastRecalledAt?: number;
}

export interface PendingMemoryCandidate {
  id: string;
  content: string;
  category: MemoryCategory;
  reason: string;
  sourceText: string;
}

export interface MemoryStatusState {
  enabled: boolean;
  storageMode: 'local';
  storageHealthy: boolean;
  errorMessage?: string;
}

export interface MemoryPromptContext {
  id?: string;
  category?: MemoryCategory;
  content: string;
}

export interface ChatSource {
  title: string;
  url: string;
}

export type ActiveBrain = 'primary' | 'backup' | 'local';

export type BrainUiStatus =
  | 'gemini_primary'
  | 'gemini_reconnecting'
  | 'gemini_quota_exhausted'
  | 'gemini_unavailable';

export type GeminiFailureKind =
  | 'quota'
  | 'auth'
  | 'timeout'
  | 'network'
  | 'model'
  | 'service'
  | 'abort'
  | 'bad_request';

export interface GeminiDiagnostics {
  apiKeyConfigured: boolean;
  backendConnected: boolean;
  modelAvailable: boolean | null;
  quotaStatus: 'ok' | 'exceeded' | 'unknown';
  timeoutMs: number;
  verifiedByRealRequest: boolean;
  checkedModel?: string;
  lastCheckedAt?: number;
  failureKind?: Exclude<GeminiFailureKind, 'abort' | 'bad_request'>;
  detail: string;
}

export interface BrainProviderHealth {
  configured: boolean;
  provider: string;
  label: string;
  model?: string;
  state: 'online' | 'checking' | 'degraded' | 'offline' | 'unconfigured';
  verifiedWorking: boolean;
  lastSuccessAt?: number;
  lastErrorAt?: number;
  lastErrorReason?: string;
  lastFailureKind?: GeminiFailureKind;
  cooldownRemainingSeconds: number;
}

export interface BrainSwitchEvent {
  from: ActiveBrain;
  to: ActiveBrain;
  reason: string;
  timestamp: number;
}

export interface DualBrainStatus {
  activeBrain: ActiveBrain;
  activeBrainLabel: string;
  uiState: BrainUiStatus;
  uiLabel:
    | 'Gemini Primary'
    | 'Gemini Reconnecting'
    | 'Gemini Quota Exhausted'
    | 'Gemini Unavailable';
  isReconnecting: boolean;
  failoverActive: boolean;
  lastSwitchAt?: number;
  lastSwitchReason?: string;
  primary: BrainProviderHealth;
  backup: BrainProviderHealth;
  diagnostics: GeminiDiagnostics;
  recentSwitches: BrainSwitchEvent[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  speechText?: string;
  emotion?: RobotEmotion;
  detectedLanguage?: Exclude<LanguageMode, 'auto'>;
  personality?: PersonalityMode;
  source?: 'gemini' | 'backup' | 'local' | 'system';
  brainLabel?: string;
  brainProvider?: string;
  model?: string;
  sources?: ChatSource[];
  recalledCount?: number;
  feedbackRating?: FeedbackRating;
  appliedRulesCount?: number;
  isStreaming?: boolean;
  isEmergencyEphemeral?: boolean;
  isProactive?: boolean;
  proactiveDate?: string;
  proactiveTopic?: string;
  followUpTopics?: string[];
  timestamp: number;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface AssistantSettings {
  webSearchEnabled: boolean;
  autoListen: boolean;
  voiceSpeed: number;
}

export interface ChatApiResponse {
  reply: string;
  speechText: string;
  emotion: RobotEmotion;
  detectedLanguage: Exclude<LanguageMode, 'auto'>;
  source?: 'gemini' | 'backup' | 'local';
  brainLabel?: string;
  brainProvider?: string;
  model?: string;
  failoverUsed?: boolean;
  dualBrain?: DualBrainStatus;
  sources?: ChatSource[];
}

export interface ProactiveInitiatePayload {
  dateKey: string;
  localHour: number;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  userName?: string;
  daysSinceLastActive?: number;
  lastActiveDateKey?: string;
  lastConversationSummary?: string;
  lastTopics?: string[];
  ongoingProjects?: string[];
  preferences?: string[];
  memories?: MemoryPromptContext[];
  learningRules?: LearningPromptContext[];
  recentOpenings?: string[];
  isMissedDayReturn?: boolean;
  isFirstVisitEver?: boolean;
  fromPushNotification?: boolean;
}

export interface ProactiveInitiateResponse extends ChatApiResponse {
  proactiveTopic: string;
  followUpTopics: string[];
  recalledCount: number;
}

export interface ProactivePushCapabilities {
  supported: boolean;
  vapidPublicKey?: string;
  activeSubscriptionsCount: number;
}

export type AgentId =
  | 'teacher'
  | 'coder'
  | 'researcher'
  | 'planner'
  | 'memory'
  | 'creative'
  | 'translator'
  | 'analyst'
  | 'vision'
  | 'quality';

export type WarRoomMode = 'auto' | 'team' | 'manual';

export type AgentStatus =
  | 'idle'
  | 'queued'
  | 'working'
  | 'reviewing'
  | 'done'
  | 'error'
  | 'skipped';

export interface AgentDefinition {
  id: AgentId;
  name: string;
  role: string;
  specialty: string;
  systemRolePrompt: string;
}

export interface AgentExecutionResult {
  agentId: AgentId;
  assignedTask: string;
  output: string;
  sharedFindings: string;
  progress: number;
  status: AgentStatus;
}

export interface CrossReviewNote {
  reviewerId: AgentId;
  targetAgentId: AgentId;
  note: string;
  severity: 'ok' | 'gap' | 'conflict';
}

export interface QualityCheckResult {
  approved: boolean;
  score: number;
  notes: string;
  improvements: string[];
}

export interface WarRoomActivityEvent {
  id: string;
  step: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  label: string;
  detail?: string;
  status: 'running' | 'done' | 'error' | 'local';
  timestamp: number;
}

export interface ImageAttachment {
  base64: string;
  mimeType: string;
  name: string;
  previewUrl?: string;
}

export interface WarRoomTaskAnalysis {
  complexity: 'simple' | 'multi' | 'complex';
  summary: string;
  reasoning: string;
  mode: WarRoomMode;
  selectedAgents: AgentId[];
  agentTasks: Partial<Record<AgentId, string>>;
}

export interface WarRoomResponse {
  mode: WarRoomMode;
  analysis: WarRoomTaskAnalysis;
  agentResults: AgentExecutionResult[];
  crossReviews: CrossReviewNote[];
  qualityCheck: QualityCheckResult;
  finalReply: string;
  speechText: string;
  emotion: RobotEmotion;
  detectedLanguage: Exclude<LanguageMode, 'auto'>;
  source: 'gemini' | 'backup' | 'local';
  brainLabel?: string;
  brainProvider?: string;
  model?: string;
  failoverUsed?: boolean;
  dualBrain?: DualBrainStatus;
  usedMemoriesCount: number;
  usedLearningRulesCount?: number;
  activityLog: WarRoomActivityEvent[];
}

export type FeedbackRating = 'positive' | 'negative';

export type FeedbackCategory =
  | 'incorrect'
  | 'incomplete'
  | 'unhelpful'
  | 'tone_or_language'
  | 'helpful'
  | 'other';

export interface FeedbackEntry {
  id: string;
  messageId: string;
  rating: FeedbackRating;
  comment?: string;
  category: FeedbackCategory;
  userPrompt: string;
  assistantReply: string;
  source?: 'gemini' | 'backup' | 'local' | 'system';
  personality?: PersonalityMode;
  language?: Exclude<LanguageMode, 'auto'>;
  timestamp: number;
}

export interface DetectedMistakePattern {
  id: string;
  key: string;
  title: string;
  description: string;
  category: FeedbackCategory;
  occurrences: number;
  lastSeenAt: number;
  sampleComments: string[];
}

export interface LearningRule {
  id: string;
  rule: string;
  category: FeedbackCategory;
  keywords: string[];
  approved: boolean;
  sourcePatternKey?: string;
  appliedCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ImprovementSuggestion {
  id: string;
  patternKey: string;
  title: string;
  suggestedRule: string;
  reason: string;
  category: FeedbackCategory;
  confidenceCount: number;
}

export interface ImprovementHistoryEntry {
  id: string;
  action:
    | 'feedback_recorded'
    | 'mistake_detected'
    | 'suggestion_created'
    | 'rule_approved'
    | 'rule_edited'
    | 'rule_deleted'
    | 'rule_applied';
  summary: string;
  timestamp: number;
}

export interface LearningPromptContext {
  id?: string;
  category?: FeedbackCategory;
  rule: string;
}

export interface LearningStorageStatus {
  enabled: boolean;
  storageHealthy: boolean;
  errorMessage?: string;
}
