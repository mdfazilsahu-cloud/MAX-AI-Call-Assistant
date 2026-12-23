import type {
  AgentId,
  DualBrainStatus,
  LanguageMode,
  PersonalityMode,
  RobotEmotion,
} from './robot.ts';

export type ExecutorTaskStatus =
  | 'planning'
  | 'awaiting_approval'
  | 'executing'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'paused'
  | 'cancelled'
  | 'interrupted';

export type ExecutorSubtaskStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'paused';

export type ExecutorDeliverableKind =
  | 'code_and_run'
  | 'project_bundle'
  | 'research_report'
  | 'document_pack'
  | 'data_analysis'
  | 'calculation';

export type ExecutorFileFormat =
  | 'txt'
  | 'md'
  | 'pdf'
  | 'docx'
  | 'csv'
  | 'json'
  | 'html'
  | 'css'
  | 'js'
  | 'py'
  | 'zip';

export type ExecutorAgentRoleLabel =
  | 'Nexus Coordinator'
  | 'Planning Agent'
  | 'Memory Agent'
  | 'Research Agent'
  | 'Architect Agent'
  | 'Coding Agent'
  | 'Testing Agent'
  | 'Critic Agent'
  | 'Document Agent'
  | 'Translator Agent'
  | 'Vision Agent'
  | 'Innovation Agent'
  | 'Security Agent';

export interface ExecutorSubtask {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  kind:
    | 'plan'
    | 'research'
    | 'data_analysis'
    | 'architect'
    | 'code_generate'
    | 'execute_and_test'
    | 'document_export'
    | 'critic_security'
    | 'final_report';
  assignedRole: ExecutorAgentRoleLabel;
  agentId: AgentId;
  dependsOn: string[];
  parallelGroup?: string;
  status: ExecutorSubtaskStatus;
  progress: number;
  retries: number;
  outputSummary?: string;
  error?: string;
  startedAt?: number;
  completedAt?: number;
}

export interface ExecutorExecutionPlan {
  objective: string;
  deliverableKind: ExecutorDeliverableKind;
  requestedFormats: ExecutorFileFormat[];
  requiresCodeExecution: boolean;
  requiresWebResearch: boolean;
  requiresDataAnalysis: boolean;
  summary: string;
  expectedDeliverables: string[];
  subtasks: ExecutorSubtask[];
}

export interface ExecutorAgentStepLog {
  id: string;
  role: ExecutorAgentRoleLabel;
  agentId: AgentId;
  agentName: string;
  subtaskId: string;
  message: string;
  handoffTo?: ExecutorAgentRoleLabel;
  handoffSummary?: string;
  status: 'working' | 'handoff' | 'done' | 'retry' | 'error';
  timestamp: number;
}

export interface ExecutorArtifactFile {
  path: string;
  name: string;
  format: ExecutorFileFormat;
  mimeType: string;
  sizeBytes: number;
  verifiedOnDisk: boolean;
  downloadUrl: string;
  previewText: string;
  isBinary: boolean;
  generatedByRole: ExecutorAgentRoleLabel;
  agentId: AgentId;
  createdAt: number;
}

export interface ExecutorFixAttempt {
  attempt: number;
  errorDetected: string;
  fixApplied: string;
  succeeded: boolean;
  timestamp: number;
}

export interface ExecutorCodeRunResult {
  executed: boolean;
  mode: 'executed_and_verified' | 'generated_only' | 'execution_failed';
  runtime: 'node' | 'python' | 'none';
  entryFile: string;
  commandLabel: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  passedTests: number;
  failedTests: number;
  durationMs: number;
  attempts: number;
  fixHistory: ExecutorFixAttempt[];
  honestNote: string;
}

export interface ExecutorResearchSource {
  title: string;
  url: string;
  snippet?: string;
  verifiedBySearch: boolean;
}

export interface ExecutorResearchSummary {
  performedLiveSearch: boolean;
  modeLabel: 'live_web_search' | 'offline_knowledge_fallback' | 'not_requested';
  query: string;
  findings: string;
  sources: ExecutorResearchSource[];
  limitationNote?: string;
}

export interface ExecutorDataAnalysisResult {
  performed: boolean;
  summary: string;
  metrics: Array<{ label: string; value: string }>;
  rowsProcessed: number;
}

export interface ExecutorApprovalRequest {
  id: string;
  operationType: 'execute_sandbox_code' | 'overwrite_deliverables' | 'delete_saved_task';
  riskLevel: 'medium' | 'high';
  title: string;
  description: string;
  affectedTargets: string[];
  commandPreview?: string;
  createdAt: number;
}

export interface ExecutorErrorEntry {
  id: string;
  subtaskId?: string;
  stage: 'planning' | 'research' | 'code_execution' | 'file_creation' | 'verification' | 'approval';
  message: string;
  retryAttempt: number;
  recovered: boolean;
  timestamp: number;
}

export interface ExecutorToolCapability {
  id:
    | 'file_generation'
    | 'code_execution'
    | 'web_research'
    | 'document_processing'
    | 'data_analysis'
    | 'task_persistence'
    | 'external_publisher'
    | 'cloud_storage_sync';
  name: string;
  category: 'core' | 'external_integration';
  available: boolean;
  statusLabel: 'Connected' | 'Offline / Key Needed' | 'Requires Integration Setup';
  description: string;
  details: string;
  supportedFormatsOrRuntimes?: string[];
}

export interface ExecutorFinalReport {
  headline: string;
  verdict: 'completed_verified' | 'completed_with_limitations' | 'failed';
  deliverablesDelivered: string[];
  missingDeliverables: string[];
  executionSummary: string;
  verificationSummary: string;
  generatedVsExecutedNote: string;
  toolsUsed: string[];
  unavailableOrExternalTools: string[];
  nextSteps: string[];
}

export interface ExecutorTaskSnapshot {
  id: string;
  prompt: string;
  title: string;
  status: ExecutorTaskStatus;
  currentStepLabel: string;
  activeAgentRole: ExecutorAgentRoleLabel | null;
  progressPercent: number;
  source: 'gemini' | 'backup' | 'local';
  brainLabel: string;
  model?: string;
  dualBrain?: DualBrainStatus;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  emotion: RobotEmotion;
  plan: ExecutorExecutionPlan | null;
  agentLogs: ExecutorAgentStepLog[];
  files: ExecutorArtifactFile[];
  zipBundleUrl: string | null;
  zipBundleSizeBytes: number;
  codeExecution: ExecutorCodeRunResult | null;
  research: ExecutorResearchSummary | null;
  dataAnalysis: ExecutorDataAnalysisResult | null;
  errors: ExecutorErrorEntry[];
  pendingApproval: ExecutorApprovalRequest | null;
  autoApproveSteps: boolean;
  reusedContextTaskId?: string;
  report: ExecutorFinalReport | null;
  usedMemoriesCount: number;
  usedLearningRulesCount: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface ExecutorSseEvent {
  type: 'snapshot' | 'done' | 'error';
  task?: ExecutorTaskSnapshot;
  error?: string;
  code?: string;
}

export interface ExecutorSavedContextSummary {
  taskId: string;
  title: string;
  prompt: string;
  deliverableSummary: string;
  fileNames: string[];
  updatedAt: number;
}
