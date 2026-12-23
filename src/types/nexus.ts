import type {
  AgentId,
  DualBrainStatus,
  LanguageMode,
  PersonalityMode,
  RobotEmotion,
} from './robot.ts';

export type NexusProjectStatus =
  | 'idle'
  | 'planning'
  | 'awaiting_approval'
  | 'running'
  | 'paused'
  | 'fixing'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type NexusTaskStatus =
  | 'pending'
  | 'running'
  | 'paused'
  | 'done'
  | 'failed'
  | 'skipped';

export type NexusFileCategory =
  | 'frontend'
  | 'backend'
  | 'database'
  | 'api'
  | 'test'
  | 'config'
  | 'docs';

export interface NexusApiEndpointSpec {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  description: string;
}

export interface NexusDataModelSpec {
  name: string;
  fields: string[];
}

export interface NexusRequirements {
  projectTitle: string;
  summary: string;
  targetUsers: string;
  coreFeatures: string[];
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  techStack: {
    frontend: string;
    backend: string;
    database: string;
    testing: string;
  };
  apiEndpoints: NexusApiEndpointSpec[];
  dataModels: NexusDataModelSpec[];
}

export interface NexusRoadmapTask {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  assignedAgent: AgentId;
  status: NexusTaskStatus;
  progress: number;
  artifacts: string[];
  notes?: string;
}

export interface NexusRoadmapPhase {
  id: string;
  phaseNumber: number;
  title: string;
  status: NexusTaskStatus;
  tasks: NexusRoadmapTask[];
}

export interface NexusAgentLog {
  id: string;
  agentId: AgentId;
  agentName: string;
  phase: string;
  message: string;
  sharedOutput?: string;
  status: 'working' | 'handoff' | 'done' | 'error';
  timestamp: number;
}

export interface NexusProjectFile {
  path: string;
  category: NexusFileCategory;
  language: string;
  content: string;
  size: number;
  updatedAt: number;
  generatedBy: AgentId | 'user';
}

export interface NexusDebugEntry {
  id: string;
  stage: 'syntax' | 'integration' | 'test' | 'autofix' | 'verification';
  severity: 'info' | 'warning' | 'error' | 'resolved';
  title: string;
  detail: string;
  filePath?: string;
  fixApplied?: string;
  attempt: number;
  timestamp: number;
}

export interface NexusTestRun {
  id: string;
  attempt: number;
  command: string;
  exitCode: number | null;
  passedCount: number;
  failedCount: number;
  syntaxErrors: string[];
  stdout: string;
  stderr: string;
  passed: boolean;
  durationMs: number;
  timestamp: number;
}

export type NexusSensitiveOperationType =
  | 'overwrite_workspace'
  | 'write_env_and_schema'
  | 'execute_tests'
  | 'apply_autofix'
  | 'delete_file';

export interface NexusApprovalRequest {
  id: string;
  operationType: NexusSensitiveOperationType;
  riskLevel: 'medium' | 'high';
  title: string;
  description: string;
  affectedTargets: string[];
  commandPreview?: string;
  createdAt: number;
}

export interface NexusSetupInstructions {
  prerequisites: string[];
  installCommand: string;
  runCommand: string;
  testCommand: string;
  envVariables: Array<{ name: string; description: string; example: string }>;
  steps: string[];
}

export interface NexusProjectSnapshot {
  id: string;
  idea: string;
  status: NexusProjectStatus;
  currentStep: number;
  totalSteps: number;
  currentStepLabel: string;
  progressPercent: number;
  verified: boolean;
  verificationSummary: string;
  source: 'gemini' | 'backup' | 'local';
  brainLabel: string;
  model?: string;
  dualBrain?: DualBrainStatus;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  emotion: RobotEmotion;
  requirements: NexusRequirements | null;
  roadmap: NexusRoadmapPhase[];
  agentLogs: NexusAgentLog[];
  files: NexusProjectFile[];
  errorLogs: NexusDebugEntry[];
  testRuns: NexusTestRun[];
  pendingApproval: NexusApprovalRequest | null;
  autoApproveBuildSteps: boolean;
  setupInstructions: NexusSetupInstructions | null;
  finalSummary: string;
  usedMemoriesCount: number;
  usedLearningRulesCount: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface NexusSseEvent {
  type: 'snapshot' | 'done' | 'error';
  project?: NexusProjectSnapshot;
  error?: string;
  code?: string;
}
