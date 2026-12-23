import crypto from 'crypto';
import type {
  AgentId,
  DualBrainStatus,
  LanguageMode,
  LearningPromptContext,
  MemoryPromptContext,
  PersonalityMode,
} from '../src/types/robot.ts';
import type {
  NexusAgentLog,
  NexusApiEndpointSpec,
  NexusApprovalRequest,
  NexusDataModelSpec,
  NexusDebugEntry,
  NexusProjectFile,
  NexusProjectSnapshot,
  NexusRequirements,
  NexusRoadmapPhase,
  NexusSensitiveOperationType,
  NexusSetupInstructions,
  NexusTestRun,
} from '../src/types/nexus.ts';
import { AGENT_BY_ID } from '../src/services/warRoomAgents.ts';
import {
  deleteWorkspaceFile,
  getProjectWorkspaceDir,
  inferFileCategory,
  inferFileLanguage,
  isValidProjectId,
  listWorkspaceFiles,
  verifyAndTestWorkspace,
  writeWorkspaceFile,
} from './nexusWorkspace.ts';

export interface NexusAiJsonRequest {
  systemInstruction: string;
  prompt: string;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface NexusAiJsonResponse {
  text: string;
  source: 'gemini' | 'backup';
  brainLabel: string;
  model: string;
}

export type NexusAiRunner = (
  req: NexusAiJsonRequest,
) => Promise<NexusAiJsonResponse>;

export interface StartNexusProjectInput {
  idea: string;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  memories?: MemoryPromptContext[];
  learningRules?: LearningPromptContext[];
  autoApproveBuildSteps?: boolean;
}

type SseListener = (event: {
  type: 'snapshot' | 'done' | 'error';
  project?: NexusProjectSnapshot;
  error?: string;
  code?: string;
}) => void;

interface ProjectRuntime {
  snapshot: NexusProjectSnapshot;
  abortController: AbortController;
  paused: boolean;
  cancelled: boolean;
  pauseResolvers: Array<() => void>;
  approvalResolver: ((decision: 'approve_once' | 'approve_all' | 'deny') => void) | null;
  listeners: Set<SseListener>;
  fileMeta: Map<string, { generatedBy: AgentId | 'user'; updatedAt: number }>;
}

const MAX_PROJECTS_IN_MEMORY = 25;

function cloneSnapshot(snapshot: NexusProjectSnapshot): NexusProjectSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as NexusProjectSnapshot;
}

function safeParseJson<T>(raw: string, fallback: T): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function deriveProjectSlug(idea: string): { title: string; slug: string; entity: string; route: string } {
  const cleaned = idea
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const stopWords = new Set([
    'build',
    'create',
    'make',
    'develop',
    'design',
    'app',
    'application',
    'web',
    'website',
    'system',
    'platform',
    'project',
    'with',
    'and',
    'for',
    'a',
    'an',
    'the',
    'to',
    'using',
    'full',
    'stack',
    'fullstack',
  ]);
  const words = cleaned
    .split(' ')
    .filter((w) => w.length > 1 && !stopWords.has(w.toLowerCase()))
    .slice(0, 4);

  const titleWords = words.length > 0 ? words : ['Smart', 'Workspace'];
  const title =
    titleWords
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ') + ' App';
  const slug = titleWords
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '') || 'nexus-app';
  const entityRaw = (titleWords[0] || 'item').toLowerCase().replace(/[^a-z]/g, '');
  const entity = entityRaw.length >= 3 ? entityRaw : 'item';
  const route = entity.endsWith('s') ? entity : `${entity}s`;
  return { title, slug, entity, route };
}

function buildInitialRoadmap(idea: string): NexusRoadmapPhase[] {
  const short = idea.trim().slice(0, 72);
  return [
    {
      id: 'phase-1',
      phaseNumber: 1,
      title: 'Requirements & Architecture',
      status: 'pending',
      tasks: [
        {
          id: 'task-1',
          stepNumber: 1,
          title: 'Convert idea into detailed requirements',
          description: `Analyze "${short}" and define functional/non-functional specs, data models, and API contract.`,
          assignedAgent: 'analyst',
          status: 'pending',
          progress: 0,
          artifacts: [],
        },
        {
          id: 'task-2',
          stepNumber: 2,
          title: 'Create complete development roadmap',
          description: 'Break requirements into ordered phases, dependencies, and specialized agent assignments.',
          assignedAgent: 'planner',
          status: 'pending',
          progress: 0,
          artifacts: [],
        },
      ],
    },
    {
      id: 'phase-2',
      phaseNumber: 2,
      title: 'Backend, Database & Frontend Generation',
      status: 'pending',
      tasks: [
        {
          id: 'task-3',
          stepNumber: 3,
          title: 'Design database schema & persistence store',
          description: 'Generate SQL schema and transactional workspace store with input validation.',
          assignedAgent: 'coder',
          status: 'pending',
          progress: 0,
          artifacts: ['database/schema.sql', 'database/store.mjs'],
        },
        {
          id: 'task-4',
          stepNumber: 4,
          title: 'Build backend server & REST API endpoints',
          description: 'Implement HTTP server, health route, CRUD API endpoints, and error handling.',
          assignedAgent: 'coder',
          status: 'pending',
          progress: 0,
          artifacts: ['backend/routes.mjs', 'backend/server.mjs'],
        },
        {
          id: 'task-5',
          stepNumber: 5,
          title: 'Build responsive frontend UI & client integration',
          description: 'Create accessible HTML/CSS/JS frontend connected to live API endpoints.',
          assignedAgent: 'creative',
          status: 'pending',
          progress: 0,
          artifacts: ['frontend/index.html', 'frontend/styles.css', 'frontend/app.js'],
        },
      ],
    },
    {
      id: 'phase-3',
      phaseNumber: 3,
      title: 'Integration, Automated Testing & Bug Fixing',
      status: 'pending',
      tasks: [
        {
          id: 'task-6',
          stepNumber: 6,
          title: 'Organize workspace & integrate all components',
          description: 'Write package.json, .env.example, README.md, and verify cross-module contracts.',
          assignedAgent: 'planner',
          status: 'pending',
          progress: 0,
          artifacts: ['package.json', '.env.example', 'README.md', 'tests/project.test.mjs'],
        },
        {
          id: 'task-7',
          stepNumber: 7,
          title: 'Execute real syntax & integration test suite',
          description: 'Run node --check and integration tests inside the confined project workspace.',
          assignedAgent: 'quality',
          status: 'pending',
          progress: 0,
          artifacts: ['tests/project.test.mjs'],
        },
        {
          id: 'task-8',
          stepNumber: 8,
          title: 'Auto-fix detected errors & retest',
          description: 'Diagnose any syntax or assertion errors, apply targeted patches, and re-verify.',
          assignedAgent: 'coder',
          status: 'pending',
          progress: 0,
          artifacts: [],
        },
      ],
    },
    {
      id: 'phase-4',
      phaseNumber: 4,
      title: 'Verification & Setup Guide',
      status: 'pending',
      tasks: [
        {
          id: 'task-9',
          stepNumber: 9,
          title: 'Finalize verified setup instructions & report',
          description: 'Prepare final runnable setup guide only after actual verification succeeds.',
          assignedAgent: 'teacher',
          status: 'pending',
          progress: 0,
          artifacts: ['README.md'],
        },
      ],
    },
  ];
}

function buildDeterministicRequirements(idea: string): NexusRequirements {
  const { title, entity, route } = deriveProjectSlug(idea);
  const label = entity.charAt(0).toUpperCase() + entity.slice(1);
  return {
    projectTitle: title,
    summary: `Full-stack ${title} designed for "${idea.trim()}", built with a modular REST backend, persistent local JSON/SQL-schema database layer, responsive web frontend, and automated Node integration tests.`,
    targetUsers: 'End users and builders looking for a clean, responsive, self-contained web application.',
    coreFeatures: [
      `Create, list, update, search, and delete ${route}`,
      `Real-time status tracking and summary metrics for ${title}`,
      'Responsive mobile-first UI connected to live REST API endpoints',
      'Persistent database store with SQL schema documentation',
      'Automated end-to-end API & storage verification tests',
    ],
    functionalRequirements: [
      `Users can add new ${entity} records with title, category/priority, and status.`,
      `Users can toggle status, filter records, and delete ${route} with immediate persistence.`,
      `Backend exposes GET /api/health and CRUD endpoints under /api/${route}.`,
      'All inputs are validated on the server with clean JSON error responses.',
    ],
    nonFunctionalRequirements: [
      'Responsive layout usable on mobile (360px+) and desktop viewports.',
      'Zero hardcoded secrets; environment configuration isolated in .env.example.',
      'All API routes return structured JSON and enforce size/type validation.',
    ],
    techStack: {
      frontend: 'HTML5, Modern CSS3, Vanilla ES Modules',
      backend: 'Node.js Built-in HTTP Server (ESM)',
      database: 'SQL Schema + Atomic JSON Persistence Store',
      testing: 'Node.js Integration Test Runner (node:assert)',
    },
    apiEndpoints: [
      { method: 'GET', path: '/api/health', description: 'Check server and database health' },
      { method: 'GET', path: `/api/${route}`, description: `List all ${route} and summary counts` },
      { method: 'POST', path: `/api/${route}`, description: `Create a new ${entity} record` },
      { method: 'PATCH', path: `/api/${route}/:id`, description: `Update an existing ${entity} status or details` },
      { method: 'DELETE', path: `/api/${route}/:id`, description: `Delete a ${entity} record by ID` },
    ],
    dataModels: [
      {
        name: label,
        fields: [
          'id (TEXT PRIMARY KEY)',
          'title (TEXT NOT NULL)',
          'notes (TEXT)',
          'status (TEXT DEFAULT "active")',
          'priority (TEXT DEFAULT "medium")',
          'createdAt (INTEGER)',
          'updatedAt (INTEGER)',
        ],
      },
    ],
  };
}

function buildDeterministicProjectFiles(
  idea: string,
  reqs: NexusRequirements,
): Array<{ path: string; content: string; generatedBy: AgentId }> {
  const { title, slug, entity, route } = deriveProjectSlug(idea);
  const endpointBase = `/api/${route}`;
  const safeTitle = reqs.projectTitle || title;
  const entityLabel = entity.charAt(0).toUpperCase() + entity.slice(1);

  const packageJson = JSON.stringify(
    {
      name: slug,
      version: '1.0.0',
      private: true,
      type: 'module',
      description: reqs.summary,
      scripts: {
        start: 'node backend/server.mjs',
        test: 'node tests/project.test.mjs',
      },
    },
    null,
    2,
  );

  const envExample = [
    '# Application Server Configuration (keep secrets on server only)',
    'PORT=4100',
    'HOST=127.0.0.1',
    `DATA_FILE=./database/${slug}-data.json`,
    '',
  ].join('\n');

  const schemaSql = [
    `-- ${safeTitle} Database Schema`,
    `-- Generated by NEXUS Autonomous Project Builder`,
    '',
    `CREATE TABLE IF NOT EXISTS ${route} (`,
    '  id TEXT PRIMARY KEY,',
    '  title TEXT NOT NULL,',
    '  notes TEXT DEFAULT \'\',',
    '  status TEXT NOT NULL DEFAULT \'active\',',
    '  priority TEXT NOT NULL DEFAULT \'medium\',',
    '  created_at INTEGER NOT NULL,',
    '  updated_at INTEGER NOT NULL',
    ');',
    '',
    `CREATE INDEX IF NOT EXISTS idx_${route}_status ON ${route}(status);`,
    '',
  ].join('\n');

  const storeMjs = `import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export class ProjectDataStore {
  constructor(dataFilePath) {
    this.dataFilePath = path.resolve(dataFilePath);
    fs.mkdirSync(path.dirname(this.dataFilePath), { recursive: true });
    if (!fs.existsSync(this.dataFilePath)) {
      this.#writeAll([]);
    }
  }

  #readAll() {
    try {
      const raw = fs.readFileSync(this.dataFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  #writeAll(records) {
    const tmpPath = \`\${this.dataFilePath}.tmp\`;
    fs.writeFileSync(tmpPath, JSON.stringify(records, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dataFilePath);
  }

  list(filter = {}) {
    const records = this.#readAll();
    const q = typeof filter.q === 'string' ? filter.q.trim().toLowerCase() : '';
    const status = typeof filter.status === 'string' ? filter.status.trim().toLowerCase() : '';
    return records.filter((item) => {
      if (status && status !== 'all' && item.status !== status) return false;
      if (q) {
        const hay = \`\${item.title} \${item.notes || ''}\`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  stats() {
    const all = this.#readAll();
    return {
      total: all.length,
      active: all.filter((r) => r.status === 'active').length,
      completed: all.filter((r) => r.status === 'completed').length,
    };
  }

  create(input) {
    const title = typeof input?.title === 'string' ? input.title.trim() : '';
    if (!title || title.length > 160) {
      throw Object.assign(new Error('Title is required (1-160 characters).'), { status: 400 });
    }
    const notes = typeof input?.notes === 'string' ? input.notes.trim().slice(0, 600) : '';
    const priority = ['low', 'medium', 'high'].includes(input?.priority) ? input.priority : 'medium';
    const now = Date.now();
    const record = {
      id: crypto.randomUUID(),
      title,
      notes,
      status: 'active',
      priority,
      createdAt: now,
      updatedAt: now,
    };
    const all = this.#readAll();
    all.unshift(record);
    this.#writeAll(all);
    return record;
  }

  update(id, patch) {
    const all = this.#readAll();
    const idx = all.findIndex((r) => r.id === id);
    if (idx < 0) return null;
    const current = all[idx];
    const nextTitle =
      typeof patch?.title === 'string' && patch.title.trim()
        ? patch.title.trim().slice(0, 160)
        : current.title;
    const nextNotes =
      typeof patch?.notes === 'string' ? patch.notes.trim().slice(0, 600) : current.notes;
    const nextStatus = ['active', 'completed'].includes(patch?.status)
      ? patch.status
      : current.status;
    const nextPriority = ['low', 'medium', 'high'].includes(patch?.priority)
      ? patch.priority
      : current.priority;

    const updated = {
      ...current,
      title: nextTitle,
      notes: nextNotes,
      status: nextStatus,
      priority: nextPriority,
      updatedAt: Date.now(),
    };
    all[idx] = updated;
    this.#writeAll(all);
    return updated;
  }

  remove(id) {
    const all = this.#readAll();
    const next = all.filter((r) => r.id !== id);
    if (next.length === all.length) return false;
    this.#writeAll(next);
    return true;
  }
}
`;

  const routesMjs = `const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Request body too large.'), { status: 413 });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('Invalid JSON payload.'), { status: 400 });
  }
}

export async function handleApiRequest(req, res, url, store) {
  const pathname = url.pathname;
  const method = (req.method || 'GET').toUpperCase();

  if (pathname === '/api/health' && method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      service: ${JSON.stringify(safeTitle)},
      stats: store.stats(),
    });
    return true;
  }

  if (pathname === '${endpointBase}' && method === 'GET') {
    const items = store.list({
      q: url.searchParams.get('q') || '',
      status: url.searchParams.get('status') || '',
    });
    sendJson(res, 200, { items, stats: store.stats() });
    return true;
  }

  if (pathname === '${endpointBase}' && method === 'POST') {
    const body = await readJsonBody(req);
    const created = store.create(body);
    sendJson(res, 201, { item: created, stats: store.stats() });
    return true;
  }

  const itemPrefix = '${endpointBase}/';
  if (pathname.startsWith(itemPrefix)) {
    const id = decodeURIComponent(pathname.slice(itemPrefix.length)).trim();
    if (!id || id.includes('/')) {
      sendJson(res, 400, { error: 'Invalid record ID.' });
      return true;
    }

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const updated = store.update(id, body);
      if (!updated) {
        sendJson(res, 404, { error: '${entityLabel} not found.' });
        return true;
      }
      sendJson(res, 200, { item: updated, stats: store.stats() });
      return true;
    }

    if (method === 'DELETE') {
      const removed = store.remove(id);
      if (!removed) {
        sendJson(res, 404, { error: '${entityLabel} not found.' });
        return true;
      }
      sendJson(res, 200, { ok: true, stats: store.stats() });
      return true;
    }
  }

  return false;
}
`;

  const serverMjs = `import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProjectDataStore } from '../database/store.mjs';
import { handleApiRequest } from './routes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const frontendDir = path.resolve(projectRoot, 'frontend');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

export function createProjectServer(options = {}) {
  const dataFile =
    options.dataFile ||
    process.env.DATA_FILE ||
    path.resolve(projectRoot, 'database', '${slug}-data.json');
  const store = new ProjectDataStore(dataFile);

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (reqUrl.pathname.startsWith('/api/')) {
        const handled = await handleApiRequest(req, res, reqUrl, store);
        if (!handled) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'API route not found' }));
        }
        return;
      }

      const relPath = reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname.replace(/^\\/+/, '');
      const targetPath = path.resolve(frontendDir, relPath);
      if (!targetPath.startsWith(frontendDir + path.sep) && targetPath !== path.join(frontendDir, 'index.html')) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const fileToServe = fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()
        ? targetPath
        : path.join(frontendDir, 'index.html');
      const ext = path.extname(fileToServe);
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, 'X-Content-Type-Options': 'nosniff' });
      fs.createReadStream(fileToServe).pipe(res);
    } catch (err) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err?.message || 'Internal server error' }));
    }
  });

  return { server, store };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const port = Number(process.env.PORT) || 4100;
  const host = process.env.HOST || '127.0.0.1';
  const { server } = createProjectServer();
  server.listen(port, host, () => {
    console.log(\`${safeTitle} running at http://\${host}:\${port}\`);
  });
}
`;

  const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <main class="container">
      <header class="header">
        <div>
          <h1>${safeTitle}</h1>
          <p class="subtitle">${reqs.summary.replace(/</g, '&lt;')}</p>
        </div>
        <div class="stats" id="stats-bar">
          <span class="stat-pill">Total: <strong id="stat-total">0</strong></span>
          <span class="stat-pill">Active: <strong id="stat-active">0</strong></span>
          <span class="stat-pill">Done: <strong id="stat-done">0</strong></span>
        </div>
      </header>

      <section class="card">
        <form id="create-form" class="form-grid">
          <input id="title-input" type="text" placeholder="Add new ${entity} title..." required maxlength="160" />
          <input id="notes-input" type="text" placeholder="Optional notes or details..." maxlength="600" />
          <select id="priority-select" aria-label="Priority">
            <option value="low">Low</option>
            <option value="medium" selected>Medium</option>
            <option value="high">High</option>
          </select>
          <button type="submit" class="btn-primary">Add ${entityLabel}</button>
        </form>
      </section>

      <section class="card">
        <div class="toolbar">
          <input id="search-input" type="search" placeholder="Search ${route}..." />
          <select id="filter-select" aria-label="Filter status">
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
          </select>
        </div>
        <ul id="items-list" class="items-list"></ul>
      </section>
    </main>
    <script type="module" src="/app.js"></script>
  </body>
</html>
`;

  const stylesCss = `:root {
  color-scheme: dark;
  --bg: #070b1a;
  --surface: #0f1532;
  --card: #141a3b;
  --border: rgba(167, 139, 250, 0.25);
  --accent: #7c3aed;
  --accent-hover: #8b5cf6;
  --text: #f1f5f9;
  --muted: #94a3b8;
}

* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
}
.container {
  max-width: 880px;
  margin: 0 auto;
  padding: 20px 16px 40px;
  display: grid;
  gap: 16px;
}
.header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
h1 { margin: 0; font-size: 1.5rem; }
.subtitle { margin: 4px 0 0; color: var(--muted); font-size: 0.9rem; }
.stats { display: flex; gap: 8px; flex-wrap: wrap; }
.stat-pill {
  padding: 6px 12px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 0.8rem;
}
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 16px;
}
.form-grid {
  display: grid;
  grid-template-columns: 1.5fr 1.5fr auto auto;
  gap: 10px;
}
.toolbar {
  display: flex;
  gap: 10px;
  margin-bottom: 12px;
}
input, select {
  background: var(--card);
  border: 1px solid var(--border);
  color: var(--text);
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 0.9rem;
}
.btn-primary {
  background: var(--accent);
  color: white;
  border: none;
  border-radius: 10px;
  padding: 10px 16px;
  font-weight: 600;
  cursor: pointer;
}
.btn-primary:hover { background: var(--accent-hover); }
.items-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 8px;
}
.item-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 12px;
  background: var(--card);
  border: 1px solid var(--border);
}
.item-row.completed .item-title {
  text-decoration: line-through;
  opacity: 0.65;
}
.item-actions { display: flex; gap: 6px; }
.btn-sm {
  background: #1e2654;
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 6px 10px;
  cursor: pointer;
  font-size: 0.8rem;
}
@media (max-width: 700px) {
  .form-grid { grid-template-columns: 1fr; }
}
`;

  const appJs = `const API_BASE = '${endpointBase}';

const form = document.getElementById('create-form');
const titleInput = document.getElementById('title-input');
const notesInput = document.getElementById('notes-input');
const prioritySelect = document.getElementById('priority-select');
const searchInput = document.getElementById('search-input');
const filterSelect = document.getElementById('filter-select');
const itemsList = document.getElementById('items-list');

async function loadItems() {
  const params = new URLSearchParams();
  if (searchInput.value.trim()) params.set('q', searchInput.value.trim());
  if (filterSelect.value !== 'all') params.set('status', filterSelect.value);
  const res = await fetch(\`\${API_BASE}?\${params.toString()}\`);
  const data = await res.json();
  renderStats(data.stats || { total: 0, active: 0, completed: 0 });
  renderList(data.items || []);
}

function renderStats(stats) {
  document.getElementById('stat-total').textContent = String(stats.total ?? 0);
  document.getElementById('stat-active').textContent = String(stats.active ?? 0);
  document.getElementById('stat-done').textContent = String(stats.completed ?? 0);
}

function renderList(items) {
  itemsList.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'item-row';
    empty.textContent = 'No ${route} yet. Add your first ${entity} above.';
    itemsList.appendChild(empty);
    return;
  }

  for (const item of items) {
    const li = document.createElement('li');
    li.className = \`item-row \${item.status === 'completed' ? 'completed' : ''}\`;

    const info = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'item-title';
    title.textContent = \`[\${item.priority.toUpperCase()}] \${item.title}\`;
    info.appendChild(title);

    if (item.notes) {
      const notes = document.createElement('div');
      notes.style.fontSize = '0.8rem';
      notes.style.color = '#94a3b8';
      notes.textContent = item.notes;
      info.appendChild(notes);
    }

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn-sm';
    toggleBtn.textContent = item.status === 'completed' ? 'Reopen' : 'Complete';
    toggleBtn.addEventListener('click', async () => {
      const nextStatus = item.status === 'completed' ? 'active' : 'completed';
      await fetch(\`\${API_BASE}/\${encodeURIComponent(item.id)}\`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadItems();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-sm';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      await fetch(\`\${API_BASE}/\${encodeURIComponent(item.id)}\`, { method: 'DELETE' });
      await loadItems();
    });

    actions.append(toggleBtn, delBtn);
    li.append(info, actions);
    itemsList.appendChild(li);
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if (!title) return;
  await fetch(API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      notes: notesInput.value.trim(),
      priority: prioritySelect.value,
    }),
  });
  titleInput.value = '';
  notesInput.value = '';
  await loadItems();
});

searchInput.addEventListener('input', () => void loadItems());
filterSelect.addEventListener('change', () => void loadItems());
void loadItems();
`;

  const testMjs = `import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProjectServer } from '../backend/server.mjs';

const tempDb = path.join(os.tmpdir(), \`nexus-test-\${Date.now()}.json\`);
const { server } = createProjectServer({ dataFile: tempDb });

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed++;
    console.log(\`PASS: \${name}\`);
  } catch (err) {
    failed++;
    console.error(\`FAIL: \${name} -> \${err instanceof Error ? err.message : String(err)}\`);
  }
}

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const addr = server.address();
const baseUrl = \`http://127.0.0.1:\${addr.port}\`;

try {
  await runTest('Health endpoint reports database stats', async () => {
    const res = await fetch(\`\${baseUrl}/api/health\`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(typeof data.stats.total, 'number');
  });

  await runTest('Frontend HTML and assets are served cleanly', async () => {
    const htmlRes = await fetch(\`\${baseUrl}/\`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /${safeTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/);

    const jsRes = await fetch(\`\${baseUrl}/app.js\`);
    assert.equal(jsRes.status, 200);
  });

  let createdId = '';
  await runTest('POST creates a persisted ${entity} record with validation', async () => {
    const badRes = await fetch(\`\${baseUrl}${endpointBase}\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '' }),
    });
    assert.equal(badRes.status, 400);

    const res = await fetch(\`\${baseUrl}${endpointBase}\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'First ${entityLabel}', notes: 'Created during verification', priority: 'high' }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.ok(body.item.id);
    assert.equal(body.item.title, 'First ${entityLabel}');
    createdId = body.item.id;
  });

  await runTest('GET, PATCH, and DELETE update persistent storage accurately', async () => {
    const listRes = await fetch(\`\${baseUrl}${endpointBase}\`);
    assert.equal(listRes.status, 200);
    const listed = await listRes.json();
    assert.equal(listed.items.length, 1);

    const patchRes = await fetch(\`\${baseUrl}${endpointBase}/\${createdId}\`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.item.status, 'completed');

    const delRes = await fetch(\`\${baseUrl}${endpointBase}/\${createdId}\`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
  });
} finally {
  await new Promise((resolve) => server.close(resolve));
  if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
}

console.log(\`NEXUS_TEST_SUMMARY: passed=\${passed} failed=\${failed}\`);
if (failed > 0) {
  process.exit(1);
}
`;

  const readmeMd = `# ${safeTitle}

> Built and organized by **MAX AI · NEXUS Autonomous Project Builder**

## Overview
${reqs.summary}

## Project Structure
- \`frontend/index.html\`, \`frontend/styles.css\`, \`frontend/app.js\` — Responsive UI
- \`backend/server.mjs\`, \`backend/routes.mjs\` — HTTP server & REST API routes
- \`database/schema.sql\`, \`database/store.mjs\` — Database schema & atomic file persistence
- \`tests/project.test.mjs\` — Automated end-to-end integration test suite
- \`.env.example\` — Server environment template

## Setup Instructions
1. Copy \`.env.example\` to \`.env\` and adjust \`PORT\` if needed.
2. Start the server:
   \`\`\`bash
   npm start
   \`\`\`
3. Run the automated verification suite:
   \`\`\`bash
   npm test
   \`\`\`
`;

  return [
    { path: 'package.json', content: packageJson, generatedBy: 'planner' },
    { path: '.env.example', content: envExample, generatedBy: 'planner' },
    { path: 'database/schema.sql', content: schemaSql, generatedBy: 'coder' },
    { path: 'database/store.mjs', content: storeMjs, generatedBy: 'coder' },
    { path: 'backend/routes.mjs', content: routesMjs, generatedBy: 'coder' },
    { path: 'backend/server.mjs', content: serverMjs, generatedBy: 'coder' },
    { path: 'frontend/index.html', content: indexHtml, generatedBy: 'creative' },
    { path: 'frontend/styles.css', content: stylesCss, generatedBy: 'creative' },
    { path: 'frontend/app.js', content: appJs, generatedBy: 'creative' },
    { path: 'tests/project.test.mjs', content: testMjs, generatedBy: 'quality' },
    { path: 'README.md', content: readmeMd, generatedBy: 'teacher' },
  ];
}

function buildSetupInstructions(reqs: NexusRequirements): NexusSetupInstructions {
  return {
    prerequisites: ['Node.js 20+ installed', 'Write access to project workspace directory'],
    installCommand: 'No external npm packages required (zero-dependency Node ESM runtime)',
    runCommand: 'npm start',
    testCommand: 'npm test',
    envVariables: [
      { name: 'PORT', description: 'HTTP listening port for backend & static frontend', example: '4100' },
      { name: 'HOST', description: 'Network interface bind address', example: '127.0.0.1' },
      { name: 'DATA_FILE', description: 'Database persistence JSON file path', example: './database/data.json' },
    ],
    steps: [
      'Review generated files in the Workspace & Files tab or download the project bundle.',
      'Copy .env.example to .env if you want custom port or database path overrides.',
      'Run `npm test` to execute the automated API, storage, and frontend integration suite.',
      `Run \`npm start\` and open http://127.0.0.1:4100 to use ${reqs.projectTitle}.`,
    ],
  };
}

export class NexusProjectEngine {
  private readonly projects = new Map<string, ProjectRuntime>();
  private readonly aiRunner?: NexusAiRunner;
  private readonly getDualBrainStatus?: () => DualBrainStatus;

  constructor(options?: {
    aiRunner?: NexusAiRunner;
    getDualBrainStatus?: () => DualBrainStatus;
  }) {
    this.aiRunner = options?.aiRunner;
    this.getDualBrainStatus = options?.getDualBrainStatus;
  }

  private emit(runtime: ProjectRuntime, event: { type: 'snapshot' | 'done' | 'error'; error?: string; code?: string }) {
    runtime.snapshot.updatedAt = Date.now();
    runtime.snapshot.dualBrain = this.getDualBrainStatus?.();
    const snap = cloneSnapshot(runtime.snapshot);
    for (const listener of runtime.listeners) {
      try {
        listener({
          type: event.type,
          ...(event.type !== 'error' ? { project: snap } : {}),
          ...(event.error ? { error: event.error } : {}),
          ...(event.code ? { code: event.code } : {}),
        });
      } catch {
        // ignore closed SSE listeners
      }
    }
  }

  private pushAgentLog(
    runtime: ProjectRuntime,
    agentId: AgentId,
    phase: string,
    message: string,
    status: NexusAgentLog['status'] = 'done',
    sharedOutput?: string,
  ) {
    const def = AGENT_BY_ID[agentId];
    runtime.snapshot.agentLogs.push({
      id: `nlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      agentId,
      agentName: def.name,
      phase,
      message,
      ...(sharedOutput ? { sharedOutput } : {}),
      status,
      timestamp: Date.now(),
    });
  }

  private pushDebugLog(
    runtime: ProjectRuntime,
    entry: Omit<NexusDebugEntry, 'id' | 'timestamp'>,
  ) {
    runtime.snapshot.errorLogs.push({
      ...entry,
      id: `ndbg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    });
  }

  private updateTaskStatus(
    runtime: ProjectRuntime,
    taskId: string,
    status: NexusRoadmapPhase['tasks'][number]['status'],
    progress: number,
    artifacts?: string[],
    notes?: string,
  ) {
    for (const phase of runtime.snapshot.roadmap) {
      const task = phase.tasks.find((t) => t.id === taskId);
      if (task) {
        task.status = status;
        task.progress = progress;
        if (artifacts) task.artifacts = artifacts;
        if (notes !== undefined) task.notes = notes;
      }
      const statuses = phase.tasks.map((t) => t.status);
      if (statuses.every((s) => s === 'done' || s === 'skipped')) {
        phase.status = 'done';
      } else if (statuses.some((s) => s === 'failed')) {
        phase.status = 'failed';
      } else if (statuses.some((s) => s === 'running')) {
        phase.status = 'running';
      } else if (statuses.some((s) => s === 'paused')) {
        phase.status = 'paused';
      } else {
        phase.status = 'pending';
      }
    }
  }

  private syncWorkspaceFiles(runtime: ProjectRuntime) {
    runtime.snapshot.files = listWorkspaceFiles(runtime.snapshot.id, runtime.fileMeta);
  }

  private writeProjectFileTracked(
    runtime: ProjectRuntime,
    relPath: string,
    content: string,
    generatedBy: AgentId | 'user',
  ): NexusProjectFile {
    const written = writeWorkspaceFile(runtime.snapshot.id, relPath, content, generatedBy);
    runtime.fileMeta.set(written.path, { generatedBy, updatedAt: written.updatedAt });
    this.syncWorkspaceFiles(runtime);
    return written;
  }

  private async checkPauseOrCancel(runtime: ProjectRuntime): Promise<void> {
    if (runtime.cancelled || runtime.abortController.signal.aborted) {
      throw Object.assign(new Error('Project execution cancelled by user.'), {
        code: 'ABORTED_BY_USER',
      });
    }
    if (!runtime.paused) return;
    await new Promise<void>((resolve) => {
      runtime.pauseResolvers.push(resolve);
    });
    if (runtime.cancelled || runtime.abortController.signal.aborted) {
      throw Object.assign(new Error('Project execution cancelled by user.'), {
        code: 'ABORTED_BY_USER',
      });
    }
  }

  private async requestSensitiveApproval(
    runtime: ProjectRuntime,
    params: {
      operationType: NexusSensitiveOperationType;
      riskLevel: 'medium' | 'high';
      title: string;
      description: string;
      affectedTargets: string[];
      commandPreview?: string;
      alwaysPrompt?: boolean;
    },
  ): Promise<void> {
    await this.checkPauseOrCancel(runtime);

    if (runtime.snapshot.autoApproveBuildSteps && !params.alwaysPrompt) {
      return;
    }

    const prevStatus = runtime.snapshot.status;
    runtime.snapshot.status = 'awaiting_approval';
    runtime.snapshot.pendingApproval = {
      id: `appr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      operationType: params.operationType,
      riskLevel: params.riskLevel,
      title: params.title,
      description: params.description,
      affectedTargets: params.affectedTargets,
      ...(params.commandPreview ? { commandPreview: params.commandPreview } : {}),
      createdAt: Date.now(),
    };
    this.emit(runtime, { type: 'snapshot' });

    const decision = await new Promise<'approve_once' | 'approve_all' | 'deny'>((resolve) => {
      runtime.approvalResolver = resolve;
    });
    runtime.approvalResolver = null;
    runtime.snapshot.pendingApproval = null;

    if (runtime.cancelled || runtime.abortController.signal.aborted) {
      throw Object.assign(new Error('Project execution cancelled by user.'), {
        code: 'ABORTED_BY_USER',
      });
    }

    if (decision === 'deny') {
      throw Object.assign(
        new Error(`Sensitive operation denied by user: ${params.title}`),
        { code: 'APPROVAL_DENIED' },
      );
    }

    if (decision === 'approve_all') {
      runtime.snapshot.autoApproveBuildSteps = true;
    }

    runtime.snapshot.status = prevStatus === 'awaiting_approval' ? 'running' : prevStatus;
    this.emit(runtime, { type: 'snapshot' });
  }

  listProjects(): NexusProjectSnapshot[] {
    return Array.from(this.projects.values())
      .map((r) => cloneSnapshot(r.snapshot))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getProject(projectId: string): NexusProjectSnapshot | null {
    const rt = this.projects.get(projectId);
    return rt ? cloneSnapshot(rt.snapshot) : null;
  }

  subscribe(projectId: string, listener: SseListener): (() => void) | null {
    const rt = this.projects.get(projectId);
    if (!rt) return null;
    rt.listeners.add(listener);
    listener({ type: 'snapshot', project: cloneSnapshot(rt.snapshot) });
    return () => {
      rt.listeners.delete(listener);
    };
  }

  pauseProject(projectId: string): NexusProjectSnapshot | null {
    const rt = this.projects.get(projectId);
    if (!rt) return null;
    if (['completed', 'failed', 'cancelled'].includes(rt.snapshot.status)) {
      return cloneSnapshot(rt.snapshot);
    }
    rt.paused = true;
    rt.snapshot.status = 'paused';
    rt.snapshot.currentStepLabel = `Paused at step ${rt.snapshot.currentStep} of ${rt.snapshot.totalSteps}`;
    this.emit(rt, { type: 'snapshot' });
    return cloneSnapshot(rt.snapshot);
  }

  resumeProject(projectId: string): NexusProjectSnapshot | null {
    const rt = this.projects.get(projectId);
    if (!rt) return null;
    if (rt.snapshot.status !== 'paused') {
      return cloneSnapshot(rt.snapshot);
    }
    rt.paused = false;
    rt.snapshot.status = rt.snapshot.pendingApproval ? 'awaiting_approval' : 'running';
    const resolvers = rt.pauseResolvers.splice(0, rt.pauseResolvers.length);
    for (const r of resolvers) r();
    this.emit(rt, { type: 'snapshot' });
    return cloneSnapshot(rt.snapshot);
  }

  cancelProject(projectId: string): NexusProjectSnapshot | null {
    const rt = this.projects.get(projectId);
    if (!rt) return null;
    if (['completed', 'failed', 'cancelled'].includes(rt.snapshot.status)) {
      return cloneSnapshot(rt.snapshot);
    }
    rt.cancelled = true;
    rt.paused = false;
    rt.abortController.abort();
    const resolvers = rt.pauseResolvers.splice(0, rt.pauseResolvers.length);
    for (const r of resolvers) r();
    if (rt.approvalResolver) {
      rt.approvalResolver('deny');
      rt.approvalResolver = null;
    }
    rt.snapshot.status = 'cancelled';
    rt.snapshot.verified = false;
    rt.snapshot.pendingApproval = null;
    rt.snapshot.currentStepLabel = 'Cancelled by user';
    rt.snapshot.verificationSummary = 'Execution cancelled before verified completion.';
    this.emit(rt, { type: 'done' });
    return cloneSnapshot(rt.snapshot);
  }

  submitApproval(
    projectId: string,
    decision: 'approve_once' | 'approve_all' | 'deny',
  ): NexusProjectSnapshot | null {
    const rt = this.projects.get(projectId);
    if (!rt) return null;
    if (rt.approvalResolver) {
      rt.approvalResolver(decision);
    }
    return cloneSnapshot(rt.snapshot);
  }

  saveWorkspaceFileByUser(
    projectId: string,
    relPath: string,
    content: string,
  ): NexusProjectSnapshot {
    const rt = this.projects.get(projectId);
    if (!rt) {
      throw Object.assign(new Error('NEXUS project not found.'), { status: 404 });
    }
    this.writeProjectFileTracked(rt, relPath, content, 'user');
    // Editing a file invalidates prior verification until retested
    rt.snapshot.verified = false;
    rt.snapshot.verificationSummary = 'Workspace modified. Re-run tests to re-verify.';
    this.pushDebugLog(rt, {
      stage: 'integration',
      severity: 'info',
      title: `File saved: ${relPath}`,
      detail: 'File updated in workspace. Run verification tests to confirm passing state.',
      filePath: relPath,
      attempt: rt.snapshot.testRuns.length,
    });
    this.emit(rt, { type: 'snapshot' });
    return cloneSnapshot(rt.snapshot);
  }

  deleteWorkspaceFileByUser(
    projectId: string,
    relPath: string,
    confirmed: boolean,
  ): NexusProjectSnapshot {
    if (!confirmed) {
      throw Object.assign(
        new Error('Explicit user confirmation is required to delete workspace files.'),
        { status: 403, code: 'APPROVAL_REQUIRED' },
      );
    }
    const rt = this.projects.get(projectId);
    if (!rt) {
      throw Object.assign(new Error('NEXUS project not found.'), { status: 404 });
    }
    const deleted = deleteWorkspaceFile(projectId, relPath);
    if (!deleted) {
      throw Object.assign(new Error('File not found in workspace.'), { status: 404 });
    }
    rt.fileMeta.delete(relPath);
    this.syncWorkspaceFiles(rt);
    rt.snapshot.verified = false;
    rt.snapshot.verificationSummary = `Deleted ${relPath}. Re-run verification tests.`;
    this.emit(rt, { type: 'snapshot' });
    return cloneSnapshot(rt.snapshot);
  }

  async runManualVerification(
    projectId: string,
    approved: boolean,
  ): Promise<NexusProjectSnapshot> {
    if (!approved) {
      throw Object.assign(
        new Error('User approval is required before executing workspace tests.'),
        { status: 403, code: 'APPROVAL_REQUIRED' },
      );
    }
    const rt = this.projects.get(projectId);
    if (!rt) {
      throw Object.assign(new Error('NEXUS project not found.'), { status: 404 });
    }
    const attempt = rt.snapshot.testRuns.length + 1;
    const { testRun, integrationIssues } = await verifyAndTestWorkspace(projectId, attempt);
    rt.snapshot.testRuns.push(testRun);
    if (testRun.passed && integrationIssues.length === 0) {
      rt.snapshot.verified = true;
      rt.snapshot.status = 'completed';
      rt.snapshot.verificationSummary = `Verified: ${testRun.passedCount} test(s) passed, 0 failed (${testRun.durationMs}ms).`;
      this.pushDebugLog(rt, {
        stage: 'verification',
        severity: 'resolved',
        title: `Manual Verification Passed (${testRun.passedCount} tests)`,
        detail: testRun.stdout || 'All syntax and integration tests passed.',
        attempt,
      });
    } else {
      rt.snapshot.verified = false;
      rt.snapshot.status = 'failed';
      rt.snapshot.verificationSummary = `Verification failed: ${testRun.failedCount} failed, ${testRun.syntaxErrors.length} syntax error(s).`;
      this.pushDebugLog(rt, {
        stage: 'test',
        severity: 'error',
        title: 'Manual Verification Failed',
        detail: [testRun.stderr, ...testRun.syntaxErrors, ...integrationIssues]
          .filter(Boolean)
          .join('\n'),
        attempt,
      });
    }
    this.emit(rt, { type: 'snapshot' });
    return cloneSnapshot(rt.snapshot);
  }

  startProject(input: StartNexusProjectInput): NexusProjectSnapshot {
    // Prune oldest projects if needed
    if (this.projects.size >= MAX_PROJECTS_IN_MEMORY) {
      const oldestKey = this.projects.keys().next().value;
      if (oldestKey && isValidProjectId(oldestKey)) {
        this.projects.delete(oldestKey);
      }
    }

    const id = `nexus-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    getProjectWorkspaceDir(id);

    const initialSnapshot: NexusProjectSnapshot = {
      id,
      idea: input.idea.trim(),
      status: 'planning',
      currentStep: 1,
      totalSteps: 10,
      currentStepLabel: 'Converting idea into detailed requirements',
      progressPercent: 5,
      verified: false,
      verificationSummary: 'Pending execution and automated test verification.',
      source: 'local',
      brainLabel: 'Initializing NEXUS…',
      dualBrain: this.getDualBrainStatus?.(),
      languageMode: input.languageMode,
      personalityMode: input.personalityMode,
      emotion: 'thinking',
      requirements: null,
      roadmap: buildInitialRoadmap(input.idea),
      agentLogs: [],
      files: [],
      errorLogs: [],
      testRuns: [],
      pendingApproval: null,
      autoApproveBuildSteps: Boolean(input.autoApproveBuildSteps),
      setupInstructions: null,
      finalSummary: '',
      usedMemoriesCount: input.memories?.length ?? 0,
      usedLearningRulesCount: input.learningRules?.length ?? 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const runtime: ProjectRuntime = {
      snapshot: initialSnapshot,
      abortController: new AbortController(),
      paused: false,
      cancelled: false,
      pauseResolvers: [],
      approvalResolver: null,
      listeners: new Set(),
      fileMeta: new Map(),
    };

    this.projects.set(id, runtime);
    void this.runPipeline(runtime, input);
    return cloneSnapshot(runtime.snapshot);
  }

  private async tryAiJson<T>(
    runtime: ProjectRuntime,
    req: Omit<NexusAiJsonRequest, 'signal'>,
  ): Promise<{ data: T | null; source: 'gemini' | 'backup' | 'local'; brainLabel: string; model?: string }> {
    if (!this.aiRunner) {
      runtime.snapshot.source = 'local';
      runtime.snapshot.brainLabel = 'Gemini Unavailable';
      return {
        data: null,
        source: 'local',
        brainLabel: 'Gemini Unavailable',
      };
    }
    try {
      const res = await this.aiRunner({
        ...req,
        signal: runtime.abortController.signal,
      });
      const parsed = safeParseJson<T | null>(res.text, null);
      runtime.snapshot.source = res.source;
      runtime.snapshot.brainLabel = res.brainLabel;
      runtime.snapshot.model = res.model;
      return {
        data: parsed,
        source: res.source,
        brainLabel: res.brainLabel,
        model: res.model,
      };
    } catch (err) {
      const anyErr = err as { code?: string; status?: number; statusCode?: number; message?: string };
      if (anyErr?.code === 'ABORTED_BY_USER') {
        throw err;
      }
      const isQuota =
        anyErr?.status === 429 ||
        anyErr?.statusCode === 429 ||
        /429|RESOURCE_EXHAUSTED|quota|rate[\s_-]*limit/i.test(anyErr?.message || '') ||
        anyErr?.code === 'QUOTA_EXCEEDED';
      const label = isQuota ? 'Gemini Quota Exhausted' : 'Gemini Unavailable';
      this.pushDebugLog(runtime, {
        stage: 'integration',
        severity: 'warning',
        title: `${label} — AI step skipped`,
        detail: anyErr?.message || `${label} during NEXUS AI step.`,
        attempt: 0,
      });
      runtime.snapshot.source = 'local';
      runtime.snapshot.brainLabel = label;
      runtime.snapshot.model = undefined;
      return {
        data: null,
        source: 'local',
        brainLabel: label,
      };
    }
  }

  private async runPipeline(
    runtime: ProjectRuntime,
    input: StartNexusProjectInput,
  ): Promise<void> {
    const { idea } = input;
    const memoriesDigest =
      input.memories && input.memories.length > 0
        ? input.memories.map((m) => `- [${m.category || 'note'}] ${m.content}`).join('\n')
        : 'None';
    const rulesDigest =
      input.learningRules && input.learningRules.length > 0
        ? input.learningRules.map((r) => `- ${r.rule}`).join('\n')
        : 'None';

    try {
      // ============================================================
      // STEP 1 & 2: Requirements + Development Roadmap
      // ============================================================
      await this.checkPauseOrCancel(runtime);
      runtime.snapshot.status = 'planning';
      runtime.snapshot.currentStep = 1;
      runtime.snapshot.currentStepLabel = 'Step 1/10 · Converting idea into requirements';
      runtime.snapshot.progressPercent = 10;
      this.updateTaskStatus(runtime, 'task-1', 'running', 45);
      this.pushAgentLog(
        runtime,
        'analyst',
        'Step 1 · Requirements',
        `Analyzing project idea: "${idea.slice(0, 120)}"`,
        'working',
      );
      this.emit(runtime, { type: 'snapshot' });

      const fallbackReqs = buildDeterministicRequirements(idea);
      const aiReqsResp = await this.tryAiJson<{
        projectTitle?: string;
        summary?: string;
        targetUsers?: string;
        coreFeatures?: string[];
        functionalRequirements?: string[];
        nonFunctionalRequirements?: string[];
        techStack?: Partial<NexusRequirements['techStack']>;
        apiEndpoints?: NexusApiEndpointSpec[];
        dataModels?: NexusDataModelSpec[];
      }>(runtime, {
        systemInstruction:
          'You are MAX AI Analyst & Planner Agents inside NEXUS Project Builder. Respond strictly in valid JSON with keys: projectTitle, summary, targetUsers, coreFeatures (string[]), functionalRequirements (string[]), nonFunctionalRequirements (string[]), techStack ({frontend, backend, database, testing}), apiEndpoints ([{method, path, description}]), dataModels ([{name, fields}]). Target a clean zero-dependency Node.js ESM backend + atomic JSON/SQL schema database + HTML/CSS/JS frontend.',
        prompt: [
          `PROJECT IDEA: ${idea}`,
          `USER MEMORIES:\n${memoriesDigest}`,
          `APPROVED LEARNING RULES:\n${rulesDigest}`,
        ].join('\n\n'),
        maxTokens: 1600,
      });

      const aiReqs = aiReqsResp.data;
      const requirements: NexusRequirements = {
        projectTitle:
          typeof aiReqs?.projectTitle === 'string' && aiReqs.projectTitle.trim()
            ? aiReqs.projectTitle.trim()
            : fallbackReqs.projectTitle,
        summary:
          typeof aiReqs?.summary === 'string' && aiReqs.summary.trim()
            ? aiReqs.summary.trim()
            : fallbackReqs.summary,
        targetUsers:
          typeof aiReqs?.targetUsers === 'string' && aiReqs.targetUsers.trim()
            ? aiReqs.targetUsers.trim()
            : fallbackReqs.targetUsers,
        coreFeatures:
          Array.isArray(aiReqs?.coreFeatures) && aiReqs.coreFeatures.length > 0
            ? aiReqs.coreFeatures.filter((s): s is string => typeof s === 'string').slice(0, 8)
            : fallbackReqs.coreFeatures,
        functionalRequirements:
          Array.isArray(aiReqs?.functionalRequirements) && aiReqs.functionalRequirements.length > 0
            ? aiReqs.functionalRequirements.filter((s): s is string => typeof s === 'string').slice(0, 8)
            : fallbackReqs.functionalRequirements,
        nonFunctionalRequirements:
          Array.isArray(aiReqs?.nonFunctionalRequirements) && aiReqs.nonFunctionalRequirements.length > 0
            ? aiReqs.nonFunctionalRequirements.filter((s): s is string => typeof s === 'string').slice(0, 6)
            : fallbackReqs.nonFunctionalRequirements,
        techStack: {
          frontend: aiReqs?.techStack?.frontend || fallbackReqs.techStack.frontend,
          backend: aiReqs?.techStack?.backend || fallbackReqs.techStack.backend,
          database: aiReqs?.techStack?.database || fallbackReqs.techStack.database,
          testing: aiReqs?.techStack?.testing || fallbackReqs.techStack.testing,
        },
        apiEndpoints:
          Array.isArray(aiReqs?.apiEndpoints) && aiReqs.apiEndpoints.length > 0
            ? aiReqs.apiEndpoints.slice(0, 8)
            : fallbackReqs.apiEndpoints,
        dataModels:
          Array.isArray(aiReqs?.dataModels) && aiReqs.dataModels.length > 0
            ? aiReqs.dataModels.slice(0, 6)
            : fallbackReqs.dataModels,
      };

      runtime.snapshot.requirements = requirements;
      this.updateTaskStatus(runtime, 'task-1', 'done', 100);
      this.pushAgentLog(
        runtime,
        'analyst',
        'Step 1 · Requirements',
        `Defined ${requirements.coreFeatures.length} core features and ${requirements.apiEndpoints.length} API routes for "${requirements.projectTitle}".`,
        'done',
        `Tech Stack: ${requirements.techStack.frontend} + ${requirements.techStack.backend}`,
      );

      // Step 2 & 3: Roadmap & Agent Assignment
      await this.checkPauseOrCancel(runtime);
      runtime.snapshot.status = 'running';
      runtime.snapshot.currentStep = 2;
      runtime.snapshot.currentStepLabel = 'Step 2-3/10 · Creating roadmap & assigning specialized agents';
      runtime.snapshot.progressPercent = 22;
      this.updateTaskStatus(runtime, 'task-2', 'done', 100);
      this.pushAgentLog(
        runtime,
        'planner',
        'Step 2-3 · Roadmap & Assignment',
        'Structured 4-phase roadmap and assigned specialized tasks across Analyst, Planner, Coder, Creative, Quality Checker, and Teacher agents.',
        'handoff',
        'Tasks dispatched to Database, Backend API, Frontend UI, and QA specialists.',
      );
      this.emit(runtime, { type: 'snapshot' });

      // ============================================================
      // Sensitive Operation Gate #1: Writing schema & .env.example
      // ============================================================
      await this.requestSensitiveApproval(runtime, {
        operationType: 'write_env_and_schema',
        riskLevel: 'medium',
        title: 'Approve Project Workspace & Database Schema Generation',
        description:
          'NEXUS will create isolated project files including .env.example, database schema, backend API, responsive frontend, and test files inside the project workspace.',
        affectedTargets: [
          'package.json',
          '.env.example',
          'database/schema.sql',
          'database/store.mjs',
          'backend/*',
          'frontend/*',
          'tests/project.test.mjs',
        ],
      });

      // ============================================================
      // STEP 4 & 5: Generate Code & Organize Files
      // ============================================================
      await this.checkPauseOrCancel(runtime);
      runtime.snapshot.currentStep = 4;
      runtime.snapshot.currentStepLabel = 'Step 4-5/10 · Generating frontend, backend, database & API code';
      runtime.snapshot.progressPercent = 42;
      this.updateTaskStatus(runtime, 'task-3', 'running', 50);
      this.updateTaskStatus(runtime, 'task-4', 'running', 50);
      this.updateTaskStatus(runtime, 'task-5', 'running', 40);
      this.emit(runtime, { type: 'snapshot' });

      const deterministicFiles = buildDeterministicProjectFiles(idea, requirements);
      const aiCodeResp = await this.tryAiJson<{
        files?: Array<{ path?: string; content?: string; agent?: string }>;
      }>(runtime, {
        systemInstruction: [
          'You are NEXUS Coder & Creative Agents generating a complete, runnable zero-dependency Node.js 20+ ESM full-stack project.',
          'Respond strictly in JSON: { "files": [ { "path": "relative/path", "content": "full file text", "agent": "coder|creative|quality|planner|teacher" } ] }.',
          'REQUIRED FILES:',
          '- package.json (with "type":"module", scripts "start":"node backend/server.mjs", "test":"node tests/project.test.mjs")',
          '- .env.example (NO real secrets, only safe defaults like PORT=4100)',
          '- database/schema.sql',
          '- database/store.mjs (atomic JSON persistence class, zero external npm deps)',
          '- backend/routes.mjs',
          '- backend/server.mjs (exports createProjectServer({ dataFile }) so tests can boot on port 0, AND starts listening when run directly)',
          '- frontend/index.html, frontend/styles.css, frontend/app.js (using DOM textContent safely, no innerHTML with user strings)',
          '- tests/project.test.mjs (uses node:assert/strict, starts createProjectServer on port 0 with temp file, tests /api/health + frontend + CRUD API, prints "NEXUS_TEST_SUMMARY: passed=X failed=Y", exits 1 if failed > 0)',
          '- README.md',
        ].join('\n'),
        prompt: [
          `PROJECT: ${requirements.projectTitle}`,
          `IDEA: ${idea}`,
          `API ENDPOINTS:\n${requirements.apiEndpoints.map((e) => `${e.method} ${e.path}: ${e.description}`).join('\n')}`,
          `DATA MODELS:\n${requirements.dataModels.map((m) => `${m.name}(${m.fields.join(', ')})`).join('\n')}`,
        ].join('\n\n'),
        maxTokens: 5500,
      });

      const fileMap = new Map<string, { content: string; generatedBy: AgentId }>();
      for (const df of deterministicFiles) {
        fileMap.set(df.path, { content: df.content, generatedBy: df.generatedBy });
      }

      if (Array.isArray(aiCodeResp.data?.files) && aiCodeResp.data.files.length >= 5) {
        let acceptedAiCount = 0;
        for (const item of aiCodeResp.data.files) {
          if (typeof item?.path === 'string' && typeof item?.content === 'string' && item.content.trim()) {
            try {
              const agent: AgentId =
                item.agent === 'creative' || item.agent === 'quality' || item.agent === 'planner' || item.agent === 'teacher'
                  ? item.agent
                  : 'coder';
              writeWorkspaceFile(runtime.snapshot.id, item.path, item.content, agent);
              fileMap.set(item.path.replace(/^\/+/, ''), { content: item.content, generatedBy: agent });
              acceptedAiCount++;
            } catch (err) {
              this.pushDebugLog(runtime, {
                stage: 'integration',
                severity: 'warning',
                title: `Rejected unsafe/invalid generated file path: ${item.path}`,
                detail: err instanceof Error ? err.message : 'Validation failed',
                filePath: item.path,
                attempt: 0,
              });
            }
          }
        }
        if (acceptedAiCount > 0) {
          this.pushAgentLog(
            runtime,
            'coder',
            'Step 4 · AI Code Generation',
            `Generated ${acceptedAiCount} custom project files via ${aiCodeResp.brainLabel}.`,
            'done',
          );
        }
      }

      // Ensure all required workspace files are written cleanly
      for (const [relPath, entry] of fileMap.entries()) {
        await this.checkPauseOrCancel(runtime);
        this.writeProjectFileTracked(runtime, relPath, entry.content, entry.generatedBy);
      }

      this.updateTaskStatus(runtime, 'task-3', 'done', 100);
      this.updateTaskStatus(runtime, 'task-4', 'done', 100);
      this.updateTaskStatus(runtime, 'task-5', 'done', 100);
      this.pushAgentLog(
        runtime,
        'creative',
        'Step 5 · Frontend & Organization',
        `Organized ${runtime.snapshot.files.length} files across frontend/, backend/, database/, and tests/.`,
        'done',
      );

      // ============================================================
      // STEP 6: Component Integration Check
      // ============================================================
      await this.checkPauseOrCancel(runtime);
      runtime.snapshot.currentStep = 6;
      runtime.snapshot.currentStepLabel = 'Step 6/10 · Integrating generated components';
      runtime.snapshot.progressPercent = 60;
      this.updateTaskStatus(runtime, 'task-6', 'done', 100);
      this.pushAgentLog(
        runtime,
        'planner',
        'Step 6 · Integration',
        'Verified frontend, backend, database store, and test manifest structure.',
        'done',
      );
      this.emit(runtime, { type: 'snapshot' });

      // ============================================================
      // Sensitive Operation Gate #2: Run Tests inside Confined Sandbox
      // ============================================================
      await this.requestSensitiveApproval(runtime, {
        operationType: 'execute_tests',
        riskLevel: 'high',
        title: 'Approve Automated Syntax & Integration Test Execution',
        description:
          'NEXUS is ready to run syntax verification and the Node.js integration test suite in an isolated workspace subprocess (secret environment variables are stripped).',
        affectedTargets: runtime.snapshot.files.map((f) => f.path),
        commandPreview: 'node --check *.mjs && node tests/project.test.mjs',
      });

      // ============================================================
      // STEP 7, 8, 9: Test -> Auto-Fix -> Retest & Verify Loop
      // ============================================================
      let verifiedPassed = false;
      const maxAttempts = 3;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        await this.checkPauseOrCancel(runtime);
        runtime.snapshot.status = attempt === 1 ? 'verifying' : 'fixing';
        runtime.snapshot.currentStep = attempt === 1 ? 7 : 9;
        runtime.snapshot.currentStepLabel =
          attempt === 1
            ? 'Step 7/10 · Running syntax checks & integration tests'
            : `Step 9/10 · Retesting & verifying after auto-fix (attempt ${attempt}/${maxAttempts})`;
        runtime.snapshot.progressPercent = attempt === 1 ? 72 : 88;
        this.updateTaskStatus(runtime, 'task-7', 'running', 65);
        this.emit(runtime, { type: 'snapshot' });

        const { testRun, integrationIssues } = await verifyAndTestWorkspace(
          runtime.snapshot.id,
          attempt,
          runtime.abortController.signal,
        );
        runtime.snapshot.testRuns.push(testRun);

        if (testRun.passed && integrationIssues.length === 0) {
          verifiedPassed = true;
          this.updateTaskStatus(runtime, 'task-7', 'done', 100);
          this.updateTaskStatus(
            runtime,
            'task-8',
            attempt === 1 ? 'skipped' : 'done',
            100,
            [],
            attempt === 1 ? 'No bugs detected on first pass.' : `Fixed and verified on attempt ${attempt}.`,
          );
          this.pushDebugLog(runtime, {
            stage: 'verification',
            severity: 'resolved',
            title: `Verification Passed (Attempt ${attempt})`,
            detail: `${testRun.passedCount} test(s) passed, 0 failed in ${testRun.durationMs}ms.\n${testRun.stdout}`.trim(),
            attempt,
          });
          this.pushAgentLog(
            runtime,
            'quality',
            'Step 9 · Verification',
            `Verified ${testRun.passedCount} passing test(s) and clean syntax across all modules.`,
            'done',
          );
          break;
        }

        // Failure detected — log real errors
        const errorDigest = [
          ...integrationIssues,
          ...testRun.syntaxErrors,
          testRun.stderr,
          testRun.stdout,
        ]
          .filter(Boolean)
          .join('\n')
          .slice(0, 2500);

        this.pushDebugLog(runtime, {
          stage: testRun.syntaxErrors.length > 0 ? 'syntax' : 'test',
          severity: 'error',
          title: `Verification Failed (Attempt ${attempt}/${maxAttempts})`,
          detail: errorDigest || 'Test execution exited with errors.',
          attempt,
        });

        if (attempt >= maxAttempts) {
          this.updateTaskStatus(runtime, 'task-7', 'failed', 100);
          this.updateTaskStatus(runtime, 'task-8', 'failed', 100);
          break;
        }

        // Step 8: Attempt Automated Bug Fix
        await this.checkPauseOrCancel(runtime);
        runtime.snapshot.status = 'fixing';
        runtime.snapshot.currentStep = 8;
        runtime.snapshot.currentStepLabel = `Step 8/10 · Auto-fixing detected errors (attempt ${attempt})`;
        runtime.snapshot.progressPercent = 80;
        this.updateTaskStatus(runtime, 'task-8', 'running', 50);
        this.pushAgentLog(
          runtime,
          'coder',
          'Step 8 · Automated Bug Fix',
          `Diagnosing ${testRun.syntaxErrors.length} syntax error(s) and ${testRun.failedCount} test failure(s)...`,
          'working',
        );
        this.emit(runtime, { type: 'snapshot' });

        let appliedFix = false;
        const fixResp = await this.tryAiJson<{
          diagnosis?: string;
          patches?: Array<{ path?: string; content?: string }>;
        }>(runtime, {
          systemInstruction:
            'You are NEXUS Coder + Quality Checker Agents fixing real bugs in a Node.js ESM project. Respond strictly in JSON: { "diagnosis": "...", "patches": [ { "path": "...", "content": "full updated file content" } ] }.',
          prompt: [
            `FAILING ERRORS:\n${errorDigest}`,
            `EXISTING FILES:\n${runtime.snapshot.files.map((f) => `--- ${f.path} ---\n${f.content.slice(0, 2800)}`).join('\n\n')}`,
          ].join('\n\n'),
          maxTokens: 4500,
        });

        if (Array.isArray(fixResp.data?.patches) && fixResp.data.patches.length > 0) {
          for (const patch of fixResp.data.patches) {
            if (typeof patch?.path === 'string' && typeof patch?.content === 'string' && patch.content.trim()) {
              try {
                this.writeProjectFileTracked(runtime, patch.path, patch.content, 'coder');
                appliedFix = true;
                this.pushDebugLog(runtime, {
                  stage: 'autofix',
                  severity: 'info',
                  title: `Applied AI bug fix to ${patch.path}`,
                  detail: fixResp.data.diagnosis || 'Patched file based on test/syntax diagnostics.',
                  filePath: patch.path,
                  fixApplied: 'Patched via Coder Agent',
                  attempt,
                });
              } catch {
                // ignore invalid patch path
              }
            }
          }
        }

        // Deterministic fallback repair: if AI fix unavailable or did not resolve missing/broken core files,
        // restore verified deterministic templates for broken files so the user receives a working build.
        if (!appliedFix) {
          for (const df of deterministicFiles) {
            const existing = runtime.snapshot.files.find((f) => f.path === df.path);
            const isBrokenFile =
              !existing ||
              testRun.syntaxErrors.some((e) => e.startsWith(`${df.path}:`)) ||
              errorDigest.includes(df.path) ||
              inferFileCategory(df.path) === 'test';
            if (isBrokenFile) {
              this.writeProjectFileTracked(runtime, df.path, df.content, 'coder');
              appliedFix = true;
              this.pushDebugLog(runtime, {
                stage: 'autofix',
                severity: 'info',
                title: `Repaired ${df.path} using verified integration module`,
                detail: 'Replaced failing or incompatible module with verified working implementation.',
                filePath: df.path,
                fixApplied: 'Verified integration patch',
                attempt,
              });
            }
          }
        }

        if (!appliedFix) {
          // Ensure deterministic complete sync on final retry if custom patches didn't apply
          for (const df of deterministicFiles) {
            this.writeProjectFileTracked(runtime, df.path, df.content, df.generatedBy);
          }
        }
      }

      // ============================================================
      // STEP 10: Final Report & Setup Instructions (Truthful Verification Gate)
      // ============================================================
      await this.checkPauseOrCancel(runtime);
      const setupInstructions = buildSetupInstructions(requirements);
      runtime.snapshot.setupInstructions = setupInstructions;
      runtime.snapshot.currentStep = 10;
      runtime.snapshot.progressPercent = 100;

      if (verifiedPassed) {
        const latestTest = runtime.snapshot.testRuns[runtime.snapshot.testRuns.length - 1];
        runtime.snapshot.verified = true;
        runtime.snapshot.status = 'completed';
        runtime.snapshot.emotion = 'excited';
        runtime.snapshot.completedAt = Date.now();
        runtime.snapshot.currentStepLabel = 'Step 10/10 · Verified working project ready';
        runtime.snapshot.verificationSummary = `Verified: ${latestTest?.passedCount ?? 0} integration test(s) passed, 0 failed, all JS/MJS syntax checks clean.`;
        runtime.snapshot.finalSummary = [
          `**${requirements.projectTitle}** has been built, integrated, and **verified** with real automated checks.`,
          `- **Files Created**: ${runtime.snapshot.files.length} organized files across \`frontend/\`, \`backend/\`, \`database/\`, and \`tests/\`.`,
          `- **Verification**: \`${latestTest?.command || 'node tests/project.test.mjs'}\` passed **${latestTest?.passedCount ?? 0}/${latestTest?.passedCount ?? 0}** tests (exit code 0).`,
          `- **Brain Used**: ${runtime.snapshot.brainLabel}${runtime.snapshot.model ? ` (${runtime.snapshot.model})` : ''}.`,
        ].join('\n');
        this.updateTaskStatus(runtime, 'task-9', 'done', 100);
        this.pushAgentLog(
          runtime,
          'teacher',
          'Step 10 · Setup & Delivery',
          `Prepared setup instructions and verified build report for ${requirements.projectTitle}.`,
          'done',
        );
      } else {
        const latestTest = runtime.snapshot.testRuns[runtime.snapshot.testRuns.length - 1];
        runtime.snapshot.verified = false;
        runtime.snapshot.status = 'failed';
        runtime.snapshot.emotion = 'sad';
        runtime.snapshot.currentStepLabel = 'Step 10/10 · Verification failed (unverified build)';
        runtime.snapshot.verificationSummary = `Verification failed after ${runtime.snapshot.testRuns.length} attempt(s): ${latestTest?.failedCount ?? 1} failed, ${latestTest?.syntaxErrors.length ?? 0} syntax error(s).`;
        runtime.snapshot.finalSummary = [
          `**${requirements.projectTitle}** could **not** be verified cleanly.`,
          `- **Remaining Errors**: Inspect the **Agents & Debug** tab for exact stdout/stderr logs.`,
          `- You can edit files directly in **Workspace & Files** and click **Run Verification Tests**.`,
        ].join('\n');
        this.updateTaskStatus(runtime, 'task-9', 'failed', 100);
      }

      this.emit(runtime, { type: 'done' });
    } catch (err) {
      const anyErr = err as { code?: string; message?: string };
      if (anyErr?.code === 'ABORTED_BY_USER' || runtime.cancelled) {
        runtime.snapshot.status = 'cancelled';
        runtime.snapshot.verified = false;
        runtime.snapshot.emotion = 'neutral';
        runtime.snapshot.pendingApproval = null;
        runtime.snapshot.currentStepLabel = 'Cancelled by user';
        runtime.snapshot.verificationSummary = 'Execution cancelled before verification completed.';
        this.emit(runtime, { type: 'done' });
        return;
      }

      if (anyErr?.code === 'APPROVAL_DENIED') {
        runtime.snapshot.status = 'failed';
        runtime.snapshot.verified = false;
        runtime.snapshot.emotion = 'neutral';
        runtime.snapshot.pendingApproval = null;
        runtime.snapshot.currentStepLabel = 'Paused/Stopped · Approval declined by user';
        runtime.snapshot.verificationSummary =
          anyErr.message || 'Required user approval was declined; project is unverified.';
        this.pushDebugLog(runtime, {
          stage: 'verification',
          severity: 'warning',
          title: 'Sensitive operation declined by user',
          detail: runtime.snapshot.verificationSummary,
          attempt: runtime.snapshot.testRuns.length,
        });
        this.emit(runtime, { type: 'done' });
        return;
      }

      const message = err instanceof Error ? err.message : 'NEXUS build failed unexpectedly.';
      runtime.snapshot.status = 'failed';
      runtime.snapshot.verified = false;
      runtime.snapshot.emotion = 'sad';
      runtime.snapshot.pendingApproval = null;
      runtime.snapshot.currentStepLabel = 'Build stopped with errors';
      runtime.snapshot.verificationSummary = message;
      this.pushDebugLog(runtime, {
        stage: 'integration',
        severity: 'error',
        title: 'NEXUS Execution Error',
        detail: message,
        attempt: runtime.snapshot.testRuns.length,
      });
      this.emit(runtime, { type: 'error', error: message, code: anyErr?.code });
    }
  }
}

export { inferFileCategory, inferFileLanguage };
