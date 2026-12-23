import type { RobotEmotion } from './robot';

export type BuiltInUniverseAgentId =
  | 'researcher'
  | 'inventor'
  | 'strategist'
  | 'explorer'
  | 'commander';

export type UniverseAgentId = BuiltInUniverseAgentId | string;

export type UniverseRunStatus = 'idle' | 'working' | 'done' | 'error';

export type UniverseSource = 'gemini' | 'local';

export type UniverseViewMode = 'universe' | 'agent' | 'compare' | 'synthesis' | 'history' | 'create_agent';

export interface UniverseAgentProfile {
  id: UniverseAgentId;
  name: string;
  shortName: string;
  role: string;
  specialty: string;
  personality: string;
  systemPrompt: string;
  accentHex: string;
  secondaryHex: string;
  isCommander: boolean;
  isCustom: boolean;
  chamberIndex: number; // 0..4 for 3D positions (custom agents reuse orbital slot)
  capabilities: string[];
  suggestedPrompts: string[];
  defaultEmotion: RobotEmotion;
}

export interface UniverseAgentRunResult {
  agentId: UniverseAgentId;
  agentName: string;
  role: string;
  accentHex: string;
  status: UniverseRunStatus;
  summary: string;
  keyPoints: string[];
  detailedOutput: string;
  nextSteps: string[];
  source: UniverseSource;
  model?: string;
  usedFallbackModel?: boolean;
  fallbackReason?: string;
  durationMs: number;
  timestamp: string;
  error?: string;
}

export interface UniverseComparisonReport {
  headline: string;
  agreements: string[];
  differences: string[];
  strengths: Array<{ agentName: string; strength: string }>;
  tradeoffs: string[];
  recommendedApproach: string;
  confidenceNote: string;
  source: UniverseSource;
  model?: string;
  fallbackReason?: string;
  timestamp: string;
}

export interface UniverseSynthesisReport {
  finalAnswer: string;
  executiveSummary: string;
  actionPlan: string[];
  agentContributions: Array<{ agentName: string; contribution: string }>;
  source: UniverseSource;
  model?: string;
  fallbackReason?: string;
  timestamp: string;
}

export interface UniverseHistoryEntry {
  id: string;
  prompt: string;
  mode: 'single' | 'parallel';
  agentIds: UniverseAgentId[];
  results: Record<UniverseAgentId, UniverseAgentRunResult>;
  comparison?: UniverseComparisonReport;
  synthesis?: UniverseSynthesisReport;
  createdAt: string;
}

export interface UniverseSavedComparison {
  id: string;
  title: string;
  prompt: string;
  agentNames: string[];
  results: UniverseAgentRunResult[];
  comparison: UniverseComparisonReport;
  synthesis?: UniverseSynthesisReport;
  savedAt: string;
}

export interface UniversePersistenceState {
  version: 1;
  customAgents: UniverseAgentProfile[];
  history: UniverseHistoryEntry[];
  savedComparisons: UniverseSavedComparison[];
}

export interface CreateCustomAgentInput {
  name: string;
  role: string;
  specialty?: string;
  personality: string;
  systemPrompt: string;
  accentHex?: string;
}
