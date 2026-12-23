import type {
  LanguageMode,
  LearningPromptContext,
  MemoryPromptContext,
  PersonalityMode,
} from '../types/robot';
import type { NexusProjectSnapshot, NexusSseEvent } from '../types/nexus';

interface NexusResponseEnvelope {
  ok?: boolean;
  project?: NexusProjectSnapshot;
  projects?: NexusProjectSnapshot[];
  error?: string;
  code?: string;
}

async function parseNexusJson(res: Response, label: string): Promise<NexusResponseEnvelope> {
  const raw = await res.text();
  let data: NexusResponseEnvelope = {};
  try {
    data = raw ? (JSON.parse(raw) as NexusResponseEnvelope) : {};
  } catch {
    throw new Error(`Invalid response from ${label} (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(data.error || `${label} failed (HTTP ${res.status}).`);
  }
  return data;
}

export async function listNexusProjects(): Promise<NexusProjectSnapshot[]> {
  const res = await fetch('/api/nexus/projects', {
    headers: { Accept: 'application/json' },
  });
  const data = await parseNexusJson(res, 'NEXUS projects');
  return data.projects || [];
}

export async function startNexusProject(params: {
  idea: string;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  memories?: MemoryPromptContext[];
  learningRules?: LearningPromptContext[];
  autoApproveBuildSteps?: boolean;
}): Promise<NexusProjectSnapshot> {
  const res = await fetch('/api/nexus/projects', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = await parseNexusJson(res, 'start NEXUS project');
  if (!data.project) {
    throw new Error('Server did not return a NEXUS project snapshot.');
  }
  return data.project;
}

export async function fetchNexusProject(projectId: string): Promise<NexusProjectSnapshot> {
  const res = await fetch(`/api/nexus/projects/${encodeURIComponent(projectId)}`, {
    headers: { Accept: 'application/json' },
  });
  const data = await parseNexusJson(res, 'get NEXUS project');
  if (!data.project) {
    throw new Error('NEXUS project not found.');
  }
  return data.project;
}

export function subscribeNexusEvents(
  projectId: string,
  handlers: {
    onSnapshot: (project: NexusProjectSnapshot) => void;
    onDone?: (project?: NexusProjectSnapshot) => void;
    onError?: (message: string) => void;
  },
): () => void {
  const url = `/api/nexus/projects/${encodeURIComponent(projectId)}/events`;
  const source = new EventSource(url);

  source.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as NexusSseEvent;
      if (parsed.type === 'snapshot' && parsed.project) {
        handlers.onSnapshot(parsed.project);
      } else if (parsed.type === 'done') {
        if (parsed.project) handlers.onSnapshot(parsed.project);
        handlers.onDone?.(parsed.project);
        source.close();
      } else if (parsed.type === 'error') {
        handlers.onError?.(parsed.error || 'NEXUS execution failed.');
        source.close();
      }
    } catch {
      // ignore malformed keepalive
    }
  };

  source.onerror = () => {
    // EventSource may fire onerror when stream closes after completion; fetch latest snapshot instead of blindly alarming
    source.close();
  };

  return () => {
    source.close();
  };
}

export async function pauseNexusProject(projectId: string): Promise<NexusProjectSnapshot> {
  const res = await fetch(`/api/nexus/projects/${encodeURIComponent(projectId)}/pause`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  const data = await parseNexusJson(res, 'pause project');
  if (!data.project) throw new Error('Missing project snapshot.');
  return data.project;
}

export async function resumeNexusProject(projectId: string): Promise<NexusProjectSnapshot> {
  const res = await fetch(`/api/nexus/projects/${encodeURIComponent(projectId)}/resume`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  const data = await parseNexusJson(res, 'resume project');
  if (!data.project) throw new Error('Missing project snapshot.');
  return data.project;
}

export async function cancelNexusProject(projectId: string): Promise<NexusProjectSnapshot> {
  const res = await fetch(`/api/nexus/projects/${encodeURIComponent(projectId)}/cancel`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  const data = await parseNexusJson(res, 'cancel project');
  if (!data.project) throw new Error('Missing project snapshot.');
  return data.project;
}

export async function approveNexusOperation(
  projectId: string,
  decision: 'approve_once' | 'approve_all' | 'deny',
): Promise<NexusProjectSnapshot> {
  const res = await fetch(`/api/nexus/projects/${encodeURIComponent(projectId)}/approve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ decision }),
  });
  const data = await parseNexusJson(res, 'approve sensitive operation');
  if (!data.project) throw new Error('Missing project snapshot.');
  return data.project;
}

export async function saveNexusWorkspaceFile(
  projectId: string,
  path: string,
  content: string,
): Promise<NexusProjectSnapshot> {
  const res = await fetch(`/api/nexus/projects/${encodeURIComponent(projectId)}/files`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ path, content }),
  });
  const data = await parseNexusJson(res, 'save workspace file');
  if (!data.project) throw new Error('Missing project snapshot.');
  return data.project;
}

export async function deleteNexusWorkspaceFile(
  projectId: string,
  path: string,
  confirmed: boolean,
): Promise<NexusProjectSnapshot> {
  const res = await fetch(`/api/nexus/projects/${encodeURIComponent(projectId)}/files`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ path, confirmed }),
  });
  const data = await parseNexusJson(res, 'delete workspace file');
  if (!data.project) throw new Error('Missing project snapshot.');
  return data.project;
}

export async function runNexusManualTests(
  projectId: string,
  approved: boolean,
): Promise<NexusProjectSnapshot> {
  const res = await fetch(`/api/nexus/projects/${encodeURIComponent(projectId)}/test`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ approved }),
  });
  const data = await parseNexusJson(res, 'run verification tests');
  if (!data.project) throw new Error('Missing project snapshot.');
  return data.project;
}
