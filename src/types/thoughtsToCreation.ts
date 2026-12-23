export type CreationType =
  | 'website'
  | 'mobile_app'
  | 'game'
  | 'poster'
  | 'presentation'
  | 'storyboard'
  | 'story'
  | 'business_plan'
  | 'software';

export type CreationAgentId =
  | 'developer'
  | 'designer'
  | 'research'
  | 'writer'
  | 'presentation'
  | 'qa';

export type CreationInputSource = 'text' | 'voice' | 'multimodal';

export interface IdeaAttachment {
  kind: 'image' | 'document';
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64?: string;
  textContent?: string;
}

export interface CreationTask {
  id: string;
  title: string;
  agent: CreationAgentId;
  status: 'pending' | 'in_progress' | 'done';
}

export interface CreationPlan {
  title: string;
  summary: string;
  creationType: CreationType;
  goal: string;
  targetAudience: string;
  keyFeatures: string[];
  technologies: string[];
  roadmapSteps: string[];
  tasks: CreationTask[];
  clarifyingQuestions: string[];
  assumptions: string[];
  estimatedComplexity: 'simple' | 'moderate' | 'advanced';
}

export interface AgentContribution {
  agent: CreationAgentId;
  name: string;
  role: string;
  status: 'done' | 'error';
  summary: string;
  deliverables: string[];
  durationMs: number;
}

export interface CreationTestCheck {
  id: string;
  name: string;
  passed: boolean;
  severity: 'error' | 'warning' | 'info';
  message: string;
  suggestion?: string;
}

export interface CreationSlide {
  title: string;
  subtitle?: string;
  bullets: string[];
  speakerNotes?: string;
  layout?: 'title' | 'bullets' | 'two_column' | 'closing';
}

export interface StoryboardScene {
  sceneNumber: number;
  title: string;
  durationSec: number;
  visual: string;
  narration: string;
  cameraShot: string;
  aiPrompt: string;
}

export interface CreationFiles {
  html: string;
  css: string;
  js: string;
}

export interface CreationVersion {
  id: string;
  label: string;
  createdAt: string;
  summary: string;
  files?: CreationFiles;
  slides?: CreationSlide[];
  storyboardScenes?: StoryboardScene[];
  documentMarkdown?: string;
  agents: AgentContribution[];
  testReport: CreationTestCheck[];
}

export interface SavedCreationProject {
  id: string;
  createdAt: string;
  updatedAt: string;
  rawIdea: string;
  inputSource: CreationInputSource;
  attachmentsSummary: string[];
  plan: CreationPlan;
  versions: CreationVersion[];
  activeVersionId: string;
  model: string;
}

export interface CreationTypeMeta {
  id: CreationType;
  label: string;
  shortLabel: string;
  description: string;
  outputBadge: string;
  exampleIdea: string;
  usesCodePreview: boolean;
  honestNote?: string;
}

export interface CreationAgentMeta {
  id: CreationAgentId;
  name: string;
  role: string;
  focus: string;
  accentClass: string;
}

export interface PlanCreationRequest {
  ideaText: string;
  creationTypeHint?: CreationType | 'auto';
  inputSource: CreationInputSource;
  imageAttachment?: {
    mimeType: string;
    data: string;
    name?: string;
  };
  documentText?: string;
  documentName?: string;
  answersToQuestions?: Record<string, string>;
  forceRetry?: boolean;
}

export interface PlanCreationResponse {
  plan: CreationPlan;
  model: string;
  usedFallback?: boolean;
}

export interface BuildCreationRequest {
  plan: CreationPlan;
  ideaText: string;
  refinementInstruction?: string;
  currentVersion?: Pick<
    CreationVersion,
    'files' | 'slides' | 'storyboardScenes' | 'documentMarkdown'
  >;
  imageAttachment?: {
    mimeType: string;
    data: string;
    name?: string;
  };
  documentText?: string;
  answersToQuestions?: Record<string, string>;
  forceRetry?: boolean;
}

export interface BuildCreationResponse {
  version: CreationVersion;
  model: string;
  usedFallback?: boolean;
}

export interface AutoFixCreationRequest {
  plan: CreationPlan;
  files: CreationFiles;
  testReport: CreationTestCheck[];
  forceRetry?: boolean;
}

export interface AutoFixCreationResponse {
  files: CreationFiles;
  summary: string;
  testReport: CreationTestCheck[];
  model: string;
  usedFallback?: boolean;
}
