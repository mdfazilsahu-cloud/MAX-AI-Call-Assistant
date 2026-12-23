import type {
  ExecutorFileFormat,
  ExecutorSavedContextSummary,
  ExecutorSseEvent,
  ExecutorTaskSnapshot,
  ExecutorToolCapability,
} from '../types/executor';
import type { HealthGuardResponse } from '../types/healthGuard';
import type {
  LanguageMode,
  LearningPromptContext,
  MemoryPromptContext,
  PersonalityMode,
} from '../types/robot';

const EXECUTOR_HISTORY_STORAGE_KEY = 'robobuddy_executor_history_v1';

interface ExecutorResponseEnvelope {
  ok?: boolean;
  emergencyTriggered?: boolean;
  healthGuard?: HealthGuardResponse;
  task?: ExecutorTaskSnapshot;
  tasks?: ExecutorTaskSnapshot[];
  capabilities?: ExecutorToolCapability[];
  deleted?: boolean;
  error?: string;
  code?: string;
}

async function parseExecutorJson(
  res: Response,
  label: string,
): Promise<ExecutorResponseEnvelope> {
  const raw = await res.text();
  let data: ExecutorResponseEnvelope = {};
  try {
    data = raw ? (JSON.parse(raw) as ExecutorResponseEnvelope) : {};
  } catch {
    throw new Error(`Invalid response from ${label} (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(data.error || `${label} failed (HTTP ${res.status}).`);
  }
  return data;
}

export async function fetchExecutorCapabilities(): Promise<ExecutorToolCapability[]> {
  const res = await fetch('/api/executor/tools', {
    headers: { Accept: 'application/json' },
  });
  const data = await parseExecutorJson(res, 'executor tool capabilities');
  return data.capabilities || [];
}

export async function listExecutorTasks(): Promise<ExecutorTaskSnapshot[]> {
  const res = await fetch('/api/executor/tasks', {
    headers: { Accept: 'application/json' },
  });
  const data = await parseExecutorJson(res, 'executor tasks');
  return data.tasks || [];
}

export async function startExecutorTask(params: {
  prompt: string;
  requestedFormats?: ExecutorFileFormat[];
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  memories?: MemoryPromptContext[];
  learningRules?: LearningPromptContext[];
  reusedContextTaskId?: string;
  autoApproveSteps?: boolean;
}): Promise<
  | { emergencyTriggered: true; healthGuard: HealthGuardResponse }
  | { emergencyTriggered: false; task: ExecutorTaskSnapshot }
> {
  const res = await fetch('/api/executor/tasks', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = await parseExecutorJson(res, 'start Work Executor task');
  if (data.emergencyTriggered && data.healthGuard) {
    return {
      emergencyTriggered: true,
      healthGuard: data.healthGuard,
    };
  }
  if (!data.task) {
    throw new Error('Server did not return a Work Executor task snapshot.');
  }
  return {
    emergencyTriggered: false,
    task: data.task,
  };
}

export async function fetchExecutorTask(taskId: string): Promise<ExecutorTaskSnapshot> {
  const res = await fetch(`/api/executor/tasks/${encodeURIComponent(taskId)}`, {
    headers: { Accept: 'application/json' },
  });
  const data = await parseExecutorJson(res, 'get Work Executor task');
  if (!data.task) {
    throw new Error('Work Executor task not found.');
  }
  return data.task;
}

export function subscribeExecutorEvents(
  taskId: string,
  handlers: {
    onSnapshot: (task: ExecutorTaskSnapshot) => void;
    onDone?: (task?: ExecutorTaskSnapshot) => void;
    onError?: (message: string) => void;
  },
): () => void {
  const url = `/api/executor/tasks/${encodeURIComponent(taskId)}/events`;
  const source = new EventSource(url);

  source.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as ExecutorSseEvent;
      if (parsed.type === 'snapshot' && parsed.task) {
        handlers.onSnapshot(parsed.task);
      } else if (parsed.type === 'done') {
        if (parsed.task) handlers.onSnapshot(parsed.task);
        handlers.onDone?.(parsed.task);
        source.close();
      } else if (parsed.type === 'error') {
        handlers.onError?.(parsed.error || 'Work Executor encountered an error.');
        source.close();
      }
    } catch {
      // ignore malformed keepalive
    }
  };

  source.onerror = () => {
    source.close();
  };

  return () => {
    source.close();
  };
}

export async function pauseExecutorTask(taskId: string): Promise<ExecutorTaskSnapshot> {
  const res = await fetch(`/api/executor/tasks/${encodeURIComponent(taskId)}/pause`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  const data = await parseExecutorJson(res, 'pause task');
  if (!data.task) throw new Error('Missing task snapshot.');
  return data.task;
}

export async function resumeExecutorTask(taskId: string): Promise<ExecutorTaskSnapshot> {
  const res = await fetch(`/api/executor/tasks/${encodeURIComponent(taskId)}/resume`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  const data = await parseExecutorJson(res, 'resume task');
  if (!data.task) throw new Error('Missing task snapshot.');
  return data.task;
}

export async function cancelExecutorTask(taskId: string): Promise<ExecutorTaskSnapshot> {
  const res = await fetch(`/api/executor/tasks/${encodeURIComponent(taskId)}/cancel`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  const data = await parseExecutorJson(res, 'cancel task');
  if (!data.task) throw new Error('Missing task snapshot.');
  return data.task;
}

export async function approveExecutorOperation(
  taskId: string,
  decision: 'approve_once' | 'approve_all' | 'deny',
): Promise<ExecutorTaskSnapshot> {
  const res = await fetch(`/api/executor/tasks/${encodeURIComponent(taskId)}/approve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ decision }),
  });
  const data = await parseExecutorJson(res, 'submit approval decision');
  if (!data.task) throw new Error('Missing task snapshot.');
  return data.task;
}

export async function deleteSavedExecutorTask(
  taskId: string,
  confirmed: boolean,
): Promise<void> {
  const res = await fetch(`/api/executor/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ confirmed }),
  });
  await parseExecutorJson(res, 'delete saved task');
}

export function getExecutorFileDownloadUrl(taskId: string, relPath: string): string {
  return `/api/executor/tasks/${encodeURIComponent(taskId)}/files/download?path=${encodeURIComponent(relPath)}`;
}

export function getExecutorZipBundleUrl(taskId: string): string {
  return `/api/executor/tasks/${encodeURIComponent(taskId)}/bundle.zip`;
}

export function loadExecutorContextHistory(): ExecutorSavedContextSummary[] {
  try {
    const raw = localStorage.getItem(EXECUTOR_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ExecutorSavedContextSummary[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.taskId === 'string' && typeof item.title === 'string')
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function saveExecutorContextHistory(tasks: ExecutorTaskSnapshot[]): void {
  try {
    const summaries: ExecutorSavedContextSummary[] = tasks.slice(0, 20).map((t) => ({
      taskId: t.id,
      title: t.title,
      prompt: t.prompt,
      deliverableSummary:
        t.report?.executionSummary || t.plan?.summary || t.currentStepLabel,
      fileNames: t.files.map((f) => f.name),
      updatedAt: t.updatedAt,
    }));
    localStorage.setItem(EXECUTOR_HISTORY_STORAGE_KEY, JSON.stringify(summaries));
  } catch {
    // ignore storage errors
  }
}
