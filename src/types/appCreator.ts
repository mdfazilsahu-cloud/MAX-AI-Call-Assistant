export interface GeneratedAppFiles {
  html: string;
  css: string;
  js: string;
}

export interface AppValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  requiresBackend: boolean;
  backendNotes: string[];
}

export interface SavedGeneratedApp {
  id: string;
  name: string;
  description: string;
  files: GeneratedAppFiles;
  lastPrompt: string;
  requiresBackend: boolean;
  backendNotes: string[];
  model?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AppCreatorApiResponse {
  name: string;
  description: string;
  changeSummary: string;
  files: GeneratedAppFiles;
  requiresBackend: boolean;
  backendNotes: string[];
  model: string;
  validation: AppValidationResult;
}
