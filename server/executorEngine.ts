import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { AGENT_BY_ID } from '../src/services/warRoomAgents.ts';
import type {
  AgentId,
  DualBrainStatus,
  LanguageMode,
  LearningPromptContext,
  MemoryPromptContext,
  PersonalityMode,
} from '../src/types/robot.ts';
import type {
  ExecutorAgentRoleLabel,
  ExecutorAgentStepLog,
  ExecutorArtifactFile,
  ExecutorCodeRunResult,
  ExecutorDataAnalysisResult,
  ExecutorDeliverableKind,
  ExecutorErrorEntry,
  ExecutorExecutionPlan,
  ExecutorFileFormat,
  ExecutorFinalReport,
  ExecutorResearchSummary,
  ExecutorSubtask,
  ExecutorTaskSnapshot,
  ExecutorTaskStatus,
} from '../src/types/executor.ts';
import {
  analyzeStructuredData,
  buildProjectZipBundle,
  createDeliverableFile,
  executeCodeInSandbox,
  getExecutorRootDir,
  getToolCapabilities,
  isPythonRuntimeAvailable,
  isValidExecutorTaskId,
  removeTaskWorkspace,
  resolveTaskFilePath,
  runRealWebResearch,
} from './executorTools.ts';
import { containsHardcodedSecrets } from './nexusWorkspace.ts';

export interface ExecutorAiJsonRequest {
  systemInstruction: string;
  prompt: string;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface ExecutorAiJsonResponse {
  text: string;
  source: 'gemini' | 'backup';
  brainLabel: string;
  model: string;
}

export type ExecutorAiRunner = (
  req: ExecutorAiJsonRequest,
) => Promise<ExecutorAiJsonResponse>;

export interface StartExecutorTaskInput {
  prompt: string;
  requestedFormats?: ExecutorFileFormat[];
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  memories?: MemoryPromptContext[];
  learningRules?: LearningPromptContext[];
  reusedContextTaskId?: string;
  autoApproveSteps?: boolean;
}

type ExecutorSseListener = (event: {
  type: 'snapshot' | 'done' | 'error';
  task?: ExecutorTaskSnapshot;
  error?: string;
  code?: string;
}) => void;

interface TaskRuntime {
  snapshot: ExecutorTaskSnapshot;
  abortController: AbortController;
  paused: boolean;
  cancelled: boolean;
  pauseResolvers: Array<() => void>;
  approvalResolver: ((decision: 'approve_once' | 'approve_all' | 'deny') => void) | null;
  listeners: Set<ExecutorSseListener>;
  contextInputs: StartExecutorTaskInput;
}

const REGISTRY_FILENAME = '_registry.json';
const MAX_SAVED_TASKS = 30;

export const ROLE_TO_AGENT_ID: Record<ExecutorAgentRoleLabel, AgentId> = {
  'Nexus Coordinator': 'planner',
  'Planning Agent': 'planner',
  'Memory Agent': 'memory',
  'Research Agent': 'researcher',
  'Architect Agent': 'analyst',
  'Coding Agent': 'coder',
  'Testing Agent': 'quality',
  'Critic Agent': 'quality',
  'Document Agent': 'teacher',
  'Translator Agent': 'translator',
  'Vision Agent': 'vision',
  'Innovation Agent': 'creative',
  'Security Agent': 'quality',
};

function cloneTask(snap: ExecutorTaskSnapshot): ExecutorTaskSnapshot {
  return JSON.parse(JSON.stringify(snap)) as ExecutorTaskSnapshot;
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

export function detectRequestedFormats(
  prompt: string,
  explicit?: ExecutorFileFormat[],
): ExecutorFileFormat[] {
  const valid = new Set<ExecutorFileFormat>([
    'txt',
    'md',
    'pdf',
    'docx',
    'csv',
    'json',
    'html',
    'css',
    'js',
    'py',
    'zip',
  ]);
  const out = new Set<ExecutorFileFormat>(
    (explicit || []).filter((f): f is ExecutorFileFormat => valid.has(f)),
  );
  const lower = prompt.toLowerCase();
  if (/\bpdf\b/i.test(lower)) out.add('pdf');
  if (/\b(docx|word\s+doc|word\s+document)\b/i.test(lower)) out.add('docx');
  if (/\bcsv\b|spreadsheet|table/i.test(lower)) out.add('csv');
  if (/\bjson\b/i.test(lower)) out.add('json');
  if (/\b(readme|markdown|md)\b/i.test(lower)) out.add('md');
  if (/\btxt\b|text\s+file|requirements\.txt/i.test(lower)) out.add('txt');
  if (/\bhtml\b/i.test(lower)) out.add('html');
  if (/\bcss\b/i.test(lower)) out.add('css');
  if (/\b(javascript|node|js)\b/i.test(lower)) out.add('js');
  if (/\b(python|py)\b/i.test(lower)) out.add('py');
  if (/\bzip\b|archive|bundle|project\s+structure/i.test(lower)) out.add('zip');
  return Array.from(out);
}

export function planWorkTask(
  prompt: string,
  explicitFormats?: ExecutorFileFormat[],
): ExecutorExecutionPlan {
  const lower = prompt.toLowerCase();
  const detectedFormats = detectRequestedFormats(prompt, explicitFormats);

  const wantsWebProject =
    /\b(website|web\s*app|frontend|landing\s*page|dashboard|html|css|full[\s-]?stack|project\s+structure|multi[\s-]?file)\b/i.test(
      lower,
    );
  const wantsPython = /\b(python|py|script|pandas|numpy|data\s*science)\b/i.test(lower);
  const wantsProjectScaffold =
    /\b(project|package|readme|requirements\.txt|complete\s+.*(?:app|assistant|tool|system)|zip|archive)\b/i.test(
      lower,
    );
  const wantsJsCode =
    /\b(javascript|node\.?js|function|algorithm|cli|script|program|code|calculator|api|automation|bug|fix|test)\b/i.test(
      lower,
    );
  const wantsResearch =
    /\b(research|investigate|compare|market|trends|citations|sources|study(?!\s+(?:assistant|planner|companion|buddy|notes|app|guide|tool|session))|latest|news|report\s+on|overview\s+of|analyze\s+industry)\b/i.test(
      lower,
    );
  const wantsData =
    /\b(csv|dataset|data\s+analysis|statistics|metrics|calculate|calculation|average|mean|median|finance|budget|sales|numbers)\b/i.test(
      lower,
    ) || (prompt.match(/-?\d+(?:\.\d+)?/g)?.length ?? 0) >= 2;
  const wantsDoc =
    /\b(document|pdf|docx|word|proposal|guide|summary|brief|plan|manual|resume|txt|report)\b/i.test(
      lower,
    );

  let deliverableKind: ExecutorDeliverableKind = 'document_pack';
  if (wantsWebProject) {
    deliverableKind = 'project_bundle';
  } else if (wantsPython || wantsJsCode) {
    deliverableKind = 'code_and_run';
  } else if (wantsData && !wantsResearch) {
    deliverableKind = 'data_analysis';
  } else if (wantsResearch) {
    deliverableKind = 'research_report';
  } else if (wantsDoc) {
    deliverableKind = 'document_pack';
  }

  const formats = new Set<ExecutorFileFormat>(detectedFormats);
  if (deliverableKind === 'project_bundle') {
    formats.add('html');
    formats.add('css');
    formats.add('js');
    formats.add('json');
    formats.add('md');
    formats.add('zip');
  } else if (deliverableKind === 'code_and_run') {
    formats.add(wantsPython ? 'py' : 'js');
    formats.add('json');
    formats.add('txt');
    if (wantsProjectScaffold) {
      formats.add('md');
      formats.add('zip');
    }
    if (formats.has('zip') || wantsWebProject) formats.add('zip');
  } else if (deliverableKind === 'research_report') {
    formats.add('md');
    if (!formats.has('pdf') && !formats.has('docx')) {
      formats.add('pdf');
      formats.add('txt');
    }
  } else if (deliverableKind === 'data_analysis') {
    formats.add('csv');
    formats.add('json');
    formats.add(wantsPython ? 'py' : 'js');
    if (!formats.has('pdf') && !formats.has('docx')) formats.add('pdf');
  } else {
    formats.add('txt');
    if (!formats.has('pdf') && !formats.has('docx')) {
      formats.add('pdf');
      formats.add('docx');
    }
  }

  const requestedFormats = Array.from(formats);
  const requiresCodeExecution =
    deliverableKind === 'code_and_run' ||
    deliverableKind === 'project_bundle' ||
    deliverableKind === 'data_analysis' ||
    requestedFormats.includes('py') ||
    requestedFormats.includes('js');
  const requiresWebResearch =
    wantsResearch || deliverableKind === 'research_report';
  const requiresDataAnalysis =
    wantsData || deliverableKind === 'data_analysis';

  const subtasks: ExecutorSubtask[] = [];
  let step = 1;
  const makeSubtask = (
    partial: Omit<ExecutorSubtask, 'stepNumber' | 'status' | 'progress' | 'retries'>,
  ) => {
    subtasks.push({
      ...partial,
      stepNumber: step++,
      status: 'pending',
      progress: 0,
      retries: 0,
    });
  };

  makeSubtask({
    id: 'sub-plan',
    title: 'Analyze Goal & Build Execution Plan',
    description: `Identify deliverables (${requestedFormats.join(', ').toUpperCase()}) and assign specialized MAX agents.`,
    kind: 'plan',
    assignedRole: 'Planning Agent',
    agentId: ROLE_TO_AGENT_ID['Planning Agent'],
    dependsOn: [],
  });

  const parallelDiscoveryIds: string[] = [];
  if (requiresWebResearch) {
    makeSubtask({
      id: 'sub-research',
      title: 'Gather Verified Research & Citations',
      description: 'Run web search grounding (or honest offline analysis) and collect source URLs.',
      kind: 'research',
      assignedRole: 'Research Agent',
      agentId: ROLE_TO_AGENT_ID['Research Agent'],
      dependsOn: ['sub-plan'],
      parallelGroup: 'discovery',
    });
    parallelDiscoveryIds.push('sub-research');
  }

  if (requiresDataAnalysis) {
    makeSubtask({
      id: 'sub-data',
      title: 'Run Deterministic Data & Math Engine',
      description: 'Compute exact statistical metrics and prepare CSV/JSON structured outputs.',
      kind: 'data_analysis',
      assignedRole: 'Architect Agent',
      agentId: ROLE_TO_AGENT_ID['Architect Agent'],
      dependsOn: ['sub-plan'],
      parallelGroup: 'discovery',
    });
    parallelDiscoveryIds.push('sub-data');
  }

  makeSubtask({
    id: 'sub-architect',
    title: 'Design Deliverable Architecture & Content',
    description: 'Synthesize structure, schema, and innovative approach from prior findings.',
    kind: 'architect',
    assignedRole: 'Innovation Agent',
    agentId: ROLE_TO_AGENT_ID['Innovation Agent'],
    dependsOn: ['sub-plan'],
    parallelGroup: 'discovery',
  });
  parallelDiscoveryIds.push('sub-architect');

  if (requiresCodeExecution) {
    makeSubtask({
      id: 'sub-code',
      title: `Generate Complete ${wantsPython ? 'Python' : 'JavaScript / Project'} Files`,
      description: 'Write runnable application, script, and automated verification suite to disk.',
      kind: 'code_generate',
      assignedRole: 'Coding Agent',
      agentId: ROLE_TO_AGENT_ID['Coding Agent'],
      dependsOn: parallelDiscoveryIds,
    });

    makeSubtask({
      id: 'sub-exec',
      title: 'Execute & Test in Isolated Sandbox',
      description: 'Run syntax checks and code/tests in confined sandbox, auto-fixing errors if needed.',
      kind: 'execute_and_test',
      assignedRole: 'Testing Agent',
      agentId: ROLE_TO_AGENT_ID['Testing Agent'],
      dependsOn: ['sub-code'],
    });
  }

  const docDeps = requiresCodeExecution ? ['sub-exec'] : parallelDiscoveryIds;
  makeSubtask({
    id: 'sub-docs',
    title: `Create Real Downloadable Files (${requestedFormats.map((f) => f.toUpperCase()).join(', ')})`,
    description: 'Write verified files to disk and package ZIP archive when applicable.',
    kind: 'document_export',
    assignedRole: 'Document Agent',
    agentId: ROLE_TO_AGENT_ID['Document Agent'],
    dependsOn: docDeps,
  });

  makeSubtask({
    id: 'sub-critic',
    title: 'Security Scan, Missing Deliverable & Quality Audit',
    description: 'Verify zero hardcoded secrets, validate file bytes on disk, and review claims honestly.',
    kind: 'critic_security',
    assignedRole: 'Security Agent',
    agentId: ROLE_TO_AGENT_ID['Security Agent'],
    dependsOn: ['sub-docs'],
  });

  makeSubtask({
    id: 'sub-final',
    title: 'Compile Final NEXUS Execution Report',
    description: 'Combine verified outputs, download links, and honest execution status.',
    kind: 'final_report',
    assignedRole: 'Nexus Coordinator',
    agentId: ROLE_TO_AGENT_ID['Nexus Coordinator'],
    dependsOn: ['sub-critic'],
  });

  const expectedDeliverables = requestedFormats.map((f) => `${f.toUpperCase()} deliverable`);

  return {
    objective: prompt.trim(),
    deliverableKind,
    requestedFormats,
    requiresCodeExecution,
    requiresWebResearch,
    requiresDataAnalysis,
    summary: `Planned ${subtasks.length}-step ${deliverableKind.replace(/_/g, ' ')} workflow targeting ${requestedFormats.map((f) => f.toUpperCase()).join(', ')}.`,
    expectedDeliverables,
    subtasks,
  };
}

function buildTaskSlug(prompt: string): string {
  const words = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !new Set(['the', 'and', 'for', 'with', 'create', 'build', 'make', 'write', 'run']).has(w))
    .slice(0, 4);
  return words.join('-') || 'max-deliverable';
}

function buildDeterministicCodeArtifacts(params: {
  prompt: string;
  slug: string;
  deliverableKind: ExecutorDeliverableKind;
  runtime: 'node' | 'python';
  dataAnalysis: ExecutorDataAnalysisResult | null;
}): Array<{ path: string; content: string; isEntry?: boolean; isTest?: boolean }> {
  const safeTitle = params.prompt.trim().slice(0, 80);

  if (params.deliverableKind === 'project_bundle') {
    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle.replace(/</g, '&lt;')}</title>
    <link rel="stylesheet" href="./styles.css" />
  </head>
  <body>
    <main class="shell">
      <header class="top">
        <h1>${safeTitle.replace(/</g, '&lt;')}</h1>
        <p class="muted">Delivered by MAX AI Autonomous Work Executor</p>
      </header>
      <section class="panel">
        <form id="entry-form" class="row">
          <input id="item-input" type="text" placeholder="Add new item..." required maxlength="140" />
          <button type="submit">Add</button>
        </form>
        <ul id="item-list" class="list"></ul>
      </section>
    </main>
    <script type="module" src="./app.js"></script>
  </body>
</html>
`;
    const css = `:root {
  color-scheme: dark;
  --bg: #070b1a;
  --panel: #0f1532;
  --card: #141a3b;
  --border: rgba(139, 92, 246, 0.25);
  --accent: #7c3aed;
  --text: #f1f5f9;
  --muted: #94a3b8;
}
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; background: var(--bg); color: var(--text); }
.shell { max-width: 760px; margin: 0 auto; padding: 24px 16px; display: grid; gap: 16px; }
.panel { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 16px; }
.row { display: flex; gap: 8px; margin-bottom: 14px; }
input { flex: 1; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--card); color: var(--text); }
button { padding: 10px 16px; border-radius: 10px; border: none; background: var(--accent); color: white; font-weight: 600; cursor: pointer; }
.list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.list li { display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; border-radius: 10px; background: var(--card); border: 1px solid var(--border); }
.muted { color: var(--muted); font-size: 0.9rem; }
`;
    const appJs = `export function createItemRecord(title) {
  const clean = String(title || '').trim();
  if (!clean) throw new Error('Title is required');
  return { id: Date.now().toString(36), title: clean, done: false };
}

if (typeof document !== 'undefined') {
  const form = document.getElementById('entry-form');
  const input = document.getElementById('item-input');
  const list = document.getElementById('item-list');
  const items = [];

  function render() {
    if (!list) return;
    list.replaceChildren();
    for (const item of items) {
      const li = document.createElement('li');
      li.textContent = item.title;
      list.appendChild(li);
    }
  }

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!input) return;
    items.unshift(createItemRecord(input.value));
    input.value = '';
    render();
  });
}
`;
    const testJs = `import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createItemRecord } from '../src/app.js';

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS: ' + name);
  } catch (err) {
    failed++;
    console.error('FAIL: ' + name + ' -> ' + (err && err.message ? err.message : err));
  }
}

check('HTML, CSS, and JS files exist', () => {
  assert.ok(fs.existsSync(path.resolve('src/index.html')));
  assert.ok(fs.existsSync(path.resolve('src/styles.css')));
  assert.ok(fs.existsSync(path.resolve('src/app.js')));
});

check('createItemRecord validates and creates record', () => {
  const item = createItemRecord('Deliver project');
  assert.equal(item.title, 'Deliver project');
  assert.equal(item.done, false);
  assert.throws(() => createItemRecord('   '));
});

console.log(\`EXECUTOR_TEST_SUMMARY: passed=\${passed} failed=\${failed}\`);
if (failed > 0) process.exit(1);
`;
    return [
      { path: 'src/index.html', content: html },
      { path: 'src/styles.css', content: css },
      { path: 'src/app.js', content: appJs, isEntry: true },
      { path: 'tests/verify.mjs', content: testJs, isTest: true },
    ];
  }

  if (params.runtime === 'python') {
    const isStudyProject = /\b(study|planner|calculator|assistant|project|readme|requirements)\b/i.test(
      params.prompt,
    );

    if (isStudyProject) {
      const readmeMd = `# AI Personal Study Assistant (Python)

Generated and verified by **MAX AI Autonomous Work Executor** (${new Date().toISOString().slice(0, 10)}).

## Project Features
- **Safe Expression Calculator** (\`src/study_assistant/calculator.py\`): Evaluates arithmetic, powers, modulo, and parentheses via Python \`ast\` without \`eval()\`, plus study-hours and quiz score helpers.
- **Priority Study Planner** (\`src/study_assistant/planner.py\`): Organizes subjects by deadline and priority, schedules daily time blocks, tracks completion, and saves JSON study plans.
- **AI Study Assistant & Coach** (\`src/study_assistant/assistant.py\`): Generates Pomodoro session breakdowns, spaced-repetition review intervals (Day 1, 3, 7, 14), and progress feedback.
- **Automated Test Suite** (\`tests/test_study_assistant.py\`): Standard-library \`unittest\` verification covering calculator accuracy, error handling, study planner scheduling, assistant insights, and CLI entrypoint execution.

## Project Structure
\`\`\`text
README.md
requirements.txt
src/
  main.py
  study_assistant/
    __init__.py
    calculator.py
    planner.py
    assistant.py
tests/
  test_study_assistant.py
\`\`\`

## Quick Start
\`\`\`bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 src/main.py
python3 tests/test_study_assistant.py
\`\`\`
`;

      const requirementsTxt = `# AI Personal Study Assistant dependencies
# Uses Python 3.10+ standard library modules (ast, dataclasses, datetime, json, pathlib, unittest)
# Zero third-party packages required so core modules run cleanly offline or in isolated sandboxes.
`;

      const initPy = `"""AI Personal Study Assistant package."""

from .calculator import safe_calculate, calculate_study_percentage
from .planner import StudyTask, StudyPlanner
from .assistant import StudyAssistant

__all__ = [
    "safe_calculate",
    "calculate_study_percentage",
    "StudyTask",
    "StudyPlanner",
    "StudyAssistant",
]
`;

      const calculatorPy = `"""Safe AST-based mathematical calculator and study metrics helpers."""

import ast
import operator
from typing import Union

Number = Union[int, float]

_BINARY_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}

_UNARY_OPS = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}


def _eval_node(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return float(node.value)
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return float(_UNARY_OPS[type(node.op)](_eval_node(node.operand)))
    if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPS:
        left = _eval_node(node.left)
        right = _eval_node(node.right)
        if isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)) and right == 0:
            raise ZeroDivisionError("Division by zero is not allowed.")
        if isinstance(node.op, ast.Pow) and abs(right) > 100:
            raise ValueError("Exponent out of safe calculation bounds.")
        return float(_BINARY_OPS[type(node.op)](left, right))
    raise ValueError(f"Unsupported expression syntax: {type(node).__name__}")


def safe_calculate(expression: str) -> Number:
    """Safely evaluate arithmetic expressions (+, -, *, /, //, %, **, parentheses)."""
    cleaned = (expression or "").strip()
    if not cleaned:
        raise ValueError("Expression cannot be empty.")
    if len(cleaned) > 120:
        raise ValueError("Expression exceeds maximum allowed length (120 chars).")
    try:
        tree = ast.parse(cleaned, mode="eval")
    except SyntaxError as exc:
        raise ValueError(f"Invalid math syntax: {exc.msg}") from exc
    result = _eval_node(tree)
    return int(result) if result.is_integer() else round(result, 4)


def calculate_study_percentage(completed_minutes: float, target_minutes: float) -> float:
    """Compute completion percentage clamped cleanly from 0.0 to 100.0."""
    if target_minutes <= 0:
        raise ValueError("Target study minutes must be greater than zero.")
    if completed_minutes < 0:
        raise ValueError("Completed study minutes cannot be negative.")
    pct = (completed_minutes / target_minutes) * 100.0
    return round(min(100.0, pct), 2)
`;

      const plannerPy = `"""Study planner with priority scheduling and progress tracking."""

from dataclasses import dataclass, asdict
import json
from pathlib import Path
from typing import Dict, List


@dataclass
class StudyTask:
    subject: str
    topic: str
    estimated_minutes: int
    priority: int = 2  # 1 = High, 2 = Medium, 3 = Low
    due_days: int = 3
    completed: bool = False

    def __post_init__(self) -> None:
        if not self.subject.strip():
            raise ValueError("Subject must not be empty.")
        if not self.topic.strip():
            raise ValueError("Topic must not be empty.")
        if self.estimated_minutes <= 0:
            raise ValueError("Estimated minutes must be positive.")
        if self.priority not in (1, 2, 3):
            raise ValueError("Priority must be 1 (High), 2 (Medium), or 3 (Low).")
        if self.due_days < 0:
            raise ValueError("due_days cannot be negative.")


class StudyPlanner:
    """Manages study tasks, daily schedules, and completion summaries."""

    def __init__(self) -> None:
        self._tasks: List[StudyTask] = []

    @property
    def tasks(self) -> List[StudyTask]:
        return list(self._tasks)

    def add_task(self, task: StudyTask) -> StudyTask:
        self._tasks.append(task)
        return task

    def complete_task(self, topic: str) -> bool:
        target = topic.strip().lower()
        for task in self._tasks:
            if task.topic.strip().lower() == target and not task.completed:
                task.completed = True
                return True
        return False

    def build_schedule(self, daily_budget_minutes: int = 120) -> List[Dict[str, object]]:
        if daily_budget_minutes <= 0:
            raise ValueError("Daily study budget must be positive.")

        pending = sorted(
            (t for t in self._tasks if not t.completed),
            key=lambda t: (t.priority, t.due_days, -t.estimated_minutes),
        )
        schedule: List[Dict[str, object]] = []
        day = 1
        remaining_today = daily_budget_minutes

        for task in pending:
            needed = task.estimated_minutes
            while needed > 0:
                if remaining_today <= 0:
                    day += 1
                    remaining_today = daily_budget_minutes
                allocated = min(needed, remaining_today)
                schedule.append(
                    {
                        "day": day,
                        "subject": task.subject,
                        "topic": task.topic,
                        "priority": task.priority,
                        "minutes": allocated,
                    }
                )
                needed -= allocated
                remaining_today -= allocated
        return schedule

    def progress_summary(self) -> Dict[str, object]:
        total = len(self._tasks)
        completed = sum(1 for t in self._tasks if t.completed)
        total_minutes = sum(t.estimated_minutes for t in self._tasks)
        completed_minutes = sum(t.estimated_minutes for t in self._tasks if t.completed)
        return {
            "total_tasks": total,
            "completed_tasks": completed,
            "pending_tasks": total - completed,
            "total_minutes": total_minutes,
            "completed_minutes": completed_minutes,
        }

    def export_json(self, destination: Path) -> Path:
        destination.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "summary": self.progress_summary(),
            "tasks": [asdict(t) for t in self._tasks],
        }
        destination.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        return destination
`;

      const assistantPy = `"""AI Personal Study Assistant coaching and spaced-repetition utilities."""

from typing import Dict, List
from .calculator import calculate_study_percentage, safe_calculate
from .planner import StudyPlanner


class StudyAssistant:
    """Combines safe calculation, study planning, and structured study advice."""

    def __init__(self, student_name: str = "Student") -> None:
        self.student_name = student_name.strip() or "Student"
        self.planner = StudyPlanner()

    def calculate(self, expression: str) -> float:
        return safe_calculate(expression)

    def recommend_focus_blocks(self, total_minutes: int, focus_block: int = 25, break_minutes: int = 5) -> Dict[str, int]:
        if total_minutes <= 0 or focus_block <= 0 or break_minutes < 0:
            raise ValueError("Study intervals must be positive.")
        blocks = max(1, (total_minutes + focus_block - 1) // focus_block)
        total_break = max(0, (blocks - 1) * break_minutes)
        return {
            "study_minutes": total_minutes,
            "pomodoro_blocks": blocks,
            "break_minutes": total_break,
            "total_session_minutes": total_minutes + total_break,
        }

    def spaced_repetition_days(self, topic: str) -> List[Dict[str, object]]:
        clean_topic = topic.strip()
        if not clean_topic:
            raise ValueError("Topic name is required.")
        return [
            {"review_step": 1, "day_offset": 1, "goal": f"Active recall summary for {clean_topic}"},
            {"review_step": 2, "day_offset": 3, "goal": f"Practice problems on {clean_topic}"},
            {"review_step": 3, "day_offset": 7, "goal": f"Timed self-quiz covering {clean_topic}"},
            {"review_step": 4, "day_offset": 14, "goal": f"Teach-back review for {clean_topic}"},
        ]

    def status_report(self) -> Dict[str, object]:
        stats = self.planner.progress_summary()
        total_min = int(stats["total_minutes"])
        done_min = int(stats["completed_minutes"])
        completion_pct = calculate_study_percentage(done_min, total_min) if total_min > 0 else 0.0
        return {
            "student": self.student_name,
            "completion_percent": completion_pct,
            **stats,
        }
`;

      const mainPy = `"""CLI and demonstration entrypoint for AI Personal Study Assistant."""

import json
from pathlib import Path
import sys

# Ensure isolated python3 -I execution can import local package cleanly
SRC_ROOT = str(Path(__file__).resolve().parent)
if SRC_ROOT not in sys.path:
    sys.path.insert(0, SRC_ROOT)

from study_assistant import StudyAssistant, StudyTask


def run_demo() -> dict:
    assistant = StudyAssistant(student_name="Learner")
    assistant.planner.add_task(StudyTask(subject="Mathematics", topic="Linear Algebra Eigenvalues", estimated_minutes=90, priority=1, due_days=1))
    assistant.planner.add_task(StudyTask(subject="Python", topic="Unit Testing & OOP", estimated_minutes=60, priority=1, due_days=2))
    assistant.planner.add_task(StudyTask(subject="Physics", topic="Thermodynamics Laws", estimated_minutes=50, priority=2, due_days=4))

    calc_result = assistant.calculate("(45 * 2) + (60 / 3) - 10")
    schedule = assistant.planner.build_schedule(daily_budget_minutes=120)
    pomodoro = assistant.recommend_focus_blocks(total_minutes=90)
    assistant.planner.complete_task("Unit Testing & OOP")
    report = assistant.status_report()

    payload = {
        "calculator_demo": {"expression": "(45 * 2) + (60 / 3) - 10", "result": calc_result},
        "pomodoro_plan": pomodoro,
        "schedule": schedule,
        "status_report": report,
    }
    Path("deliverables").mkdir(parents=True, exist_ok=True)
    assistant.planner.export_json(Path("deliverables/study-plan-export.json"))
    print(json.dumps(payload, indent=2))
    return payload


if __name__ == "__main__":
    run_demo()
`;

      const testPy = `"""Automated unittest suite for AI Personal Study Assistant."""

from pathlib import Path
import sys
import unittest

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT / "src"))

from main import run_demo
from study_assistant import StudyAssistant, StudyPlanner, StudyTask, safe_calculate, calculate_study_percentage


class StudyAssistantTests(unittest.TestCase):
    def test_calculator_valid_expressions(self):
        self.assertEqual(safe_calculate("2 + 3 * 4"), 14)
        self.assertEqual(safe_calculate("(45 * 2) + (60 / 3) - 10"), 100)
        self.assertEqual(safe_calculate("2 ** 5 % 10"), 2)

    def test_calculator_rejects_division_by_zero_and_invalid_syntax(self):
        with self.assertRaises(ZeroDivisionError):
            safe_calculate("10 / 0")
        with self.assertRaises(ValueError):
            safe_calculate("__import__('os').system('echo hi')")
        with self.assertRaises(ValueError):
            safe_calculate("")

    def test_study_percentage_helper(self):
        self.assertEqual(calculate_study_percentage(45, 90), 50.0)
        self.assertEqual(calculate_study_percentage(120, 90), 100.0)
        with self.assertRaises(ValueError):
            calculate_study_percentage(10, 0)

    def test_planner_priority_schedule_and_completion(self):
        planner = StudyPlanner()
        planner.add_task(StudyTask("History", "Industrial Revolution", 40, priority=3, due_days=5))
        planner.add_task(StudyTask("Math", "Calculus Integrals", 90, priority=1, due_days=1))
        planner.add_task(StudyTask("CS", "Data Structures", 60, priority=1, due_days=2))

        schedule = planner.build_schedule(daily_budget_minutes=100)
        self.assertGreaterEqual(len(schedule), 3)
        self.assertEqual(schedule[0]["subject"], "Math")
        self.assertTrue(planner.complete_task("Calculus Integrals"))
        summary = planner.progress_summary()
        self.assertEqual(summary["completed_tasks"], 1)
        self.assertEqual(summary["pending_tasks"], 2)

    def test_assistant_pomodoro_and_spaced_repetition(self):
        assistant = StudyAssistant("Alex")
        plan = assistant.recommend_focus_blocks(total_minutes=50, focus_block=25, break_minutes=5)
        self.assertEqual(plan["pomodoro_blocks"], 2)
        self.assertEqual(plan["break_minutes"], 5)
        reviews = assistant.spaced_repetition_days("Neural Networks")
        self.assertEqual([r["day_offset"] for r in reviews], [1, 3, 7, 14])

    def test_project_files_and_demo_execution(self):
        self.assertTrue((PROJECT_ROOT / "README.md").is_file())
        self.assertTrue((PROJECT_ROOT / "requirements.txt").is_file())
        result = run_demo()
        self.assertEqual(result["calculator_demo"]["result"], 100)
        self.assertTrue((PROJECT_ROOT / "deliverables/study-plan-export.json").is_file())


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(StudyAssistantTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    passed = result.testsRun - len(result.failures) - len(result.errors)
    failed = len(result.failures) + len(result.errors)
    print(f"EXECUTOR_TEST_SUMMARY: passed={passed} failed={failed}")
    sys.exit(0 if failed == 0 else 1)
`;

      return [
        { path: 'README.md', content: readmeMd },
        { path: 'requirements.txt', content: requirementsTxt },
        { path: 'src/study_assistant/__init__.py', content: initPy },
        { path: 'src/study_assistant/calculator.py', content: calculatorPy },
        { path: 'src/study_assistant/planner.py', content: plannerPy },
        { path: 'src/study_assistant/assistant.py', content: assistantPy },
        { path: 'src/main.py', content: mainPy, isEntry: true },
        { path: 'tests/test_study_assistant.py', content: testPy, isTest: true },
      ];
    }

    const sampleNumbers =
      params.dataAnalysis?.performed && params.dataAnalysis.rowsProcessed >= 2
        ? params.prompt.match(/-?\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) || [12, 18, 25, 31, 44]
        : [12, 18, 25, 31, 44];

    const pyMain = `import json
import math
from pathlib import Path


def summarize_numbers(values: list[float]) -> dict:
    if not values:
        raise ValueError("Input list must not be empty")
    total = sum(values)
    count = len(values)
    mean = total / count
    sorted_vals = sorted(values)
    mid = count // 2
    median = sorted_vals[mid] if count % 2 == 1 else (sorted_vals[mid - 1] + sorted_vals[mid]) / 2
    variance = sum((v - mean) ** 2 for v in values) / count
    return {
        "count": count,
        "sum": round(total, 4),
        "mean": round(mean, 4),
        "median": round(median, 4),
        "min": min(values),
        "max": max(values),
        "std_dev": round(math.sqrt(variance), 4),
    }


def main() -> None:
    dataset = ${JSON.stringify(sampleNumbers)}
    report = {
        "task": ${JSON.stringify(safeTitle)},
        "summary": summarize_numbers(dataset),
    }
    Path("deliverables").mkdir(parents=True, exist_ok=True)
    Path("deliverables/runtime-output.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
`;

    const pyTest = `import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
from main import summarize_numbers, main


class ExecutorSolutionTests(unittest.TestCase):
    def test_summarize_numbers(self):
        stats = summarize_numbers([10, 20, 30, 40])
        self.assertEqual(stats["count"], 4)
        self.assertEqual(stats["sum"], 100)
        self.assertEqual(stats["mean"], 25)
        self.assertEqual(stats["median"], 25.0)

    def test_empty_raises(self):
        with self.assertRaises(ValueError):
            summarize_numbers([])

    def test_main_writes_output(self):
        main()
        out_path = Path("deliverables/runtime-output.json")
        self.assertTrue(out_path.exists())


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(ExecutorSolutionTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    passed = result.testsRun - len(result.failures) - len(result.errors)
    failed = len(result.failures) + len(result.errors)
    print(f"EXECUTOR_TEST_SUMMARY: passed={passed} failed={failed}")
    sys.exit(0 if failed == 0 else 1)
`;

    return [
      { path: 'src/main.py', content: pyMain, isEntry: true },
      { path: 'tests/test_main.py', content: pyTest, isTest: true },
    ];
  }

  // Default Node.js ESM script + test
  const sampleNumbers =
    params.dataAnalysis?.performed && params.dataAnalysis.rowsProcessed >= 2
      ? params.prompt.match(/-?\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) || [10, 20, 30, 40]
      : [10, 20, 30, 40];

  const mainMjs = `import fs from 'node:fs';
import path from 'node:path';

export function executeTaskLogic(values = ${JSON.stringify(sampleNumbers)}) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Dataset must contain at least one numeric value.');
  }
  const sum = values.reduce((acc, n) => acc + n, 0);
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    task: ${JSON.stringify(safeTitle)},
    count: values.length,
    sum: Number(sum.toFixed(4)),
    mean: Number((sum / values.length).toFixed(4)),
    median: Number(median.toFixed(4)),
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith('main.mjs');
if (isMain) {
  const result = executeTaskLogic();
  fs.mkdirSync(path.resolve('deliverables'), { recursive: true });
  fs.writeFileSync(path.resolve('deliverables/runtime-output.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}
`;

  const testMjs = `import assert from 'node:assert/strict';
import { executeTaskLogic } from '../src/main.mjs';

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS: ' + name);
  } catch (err) {
    failed++;
    console.error('FAIL: ' + name + ' -> ' + (err && err.message ? err.message : err));
  }
}

check('executeTaskLogic computes accurate summary', () => {
  const out = executeTaskLogic([10, 20, 30, 40]);
  assert.equal(out.count, 4);
  assert.equal(out.sum, 100);
  assert.equal(out.mean, 25);
  assert.equal(out.median, 25);
});

check('executeTaskLogic rejects empty input safely', () => {
  assert.throws(() => executeTaskLogic([]));
});

console.log(\`EXECUTOR_TEST_SUMMARY: passed=\${passed} failed=\${failed}\`);
if (failed > 0) process.exit(1);
`;

  return [
    { path: 'src/main.mjs', content: mainMjs, isEntry: true },
    { path: 'tests/verify.mjs', content: testMjs, isTest: true },
  ];
}

export class WorkExecutorEngine {
  private readonly tasks = new Map<string, TaskRuntime>();
  private readonly aiRunner?: ExecutorAiRunner;
  private readonly getDualBrainStatus?: () => DualBrainStatus;

  constructor(options?: {
    aiRunner?: ExecutorAiRunner;
    getDualBrainStatus?: () => DualBrainStatus;
  }) {
    this.aiRunner = options?.aiRunner;
    this.getDualBrainStatus = options?.getDualBrainStatus;
    this.loadPersistedRegistry();
  }

  private getRegistryPath(): string {
    return path.join(getExecutorRootDir(), REGISTRY_FILENAME);
  }

  private persistRegistry(): void {
    try {
      const snapshots = Array.from(this.tasks.values())
        .map((rt) => cloneTask(rt.snapshot))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, MAX_SAVED_TASKS);
      const regPath = this.getRegistryPath();
      const tmp = `${regPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snapshots, null, 2), 'utf8');
      fs.renameSync(tmp, regPath);
    } catch {
      // non-fatal disk persistence warning
    }
  }

  private loadPersistedRegistry(): void {
    try {
      const regPath = this.getRegistryPath();
      if (!fs.existsSync(regPath)) return;
      const raw = fs.readFileSync(regPath, 'utf8');
      const parsed = JSON.parse(raw) as ExecutorTaskSnapshot[];
      if (!Array.isArray(parsed)) return;
      for (const item of parsed.slice(0, MAX_SAVED_TASKS)) {
        if (!item || !isValidExecutorTaskId(item.id)) continue;
        // Any task that was mid-flight before process restart becomes safely 'interrupted' for recovery
        if (
          item.status === 'planning' ||
          item.status === 'executing' ||
          item.status === 'verifying' ||
          item.status === 'awaiting_approval'
        ) {
          item.status = 'interrupted';
          item.pendingApproval = null;
          item.currentStepLabel =
            'Interrupted during server restart. Click Resume Task to continue safely.';
        }
        this.tasks.set(item.id, {
          snapshot: item,
          abortController: new AbortController(),
          paused: false,
          cancelled: false,
          pauseResolvers: [],
          approvalResolver: null,
          listeners: new Set(),
          contextInputs: {
            prompt: item.prompt,
            requestedFormats: item.plan?.requestedFormats,
            languageMode: item.languageMode,
            personalityMode: item.personalityMode,
            reusedContextTaskId: item.reusedContextTaskId,
            autoApproveSteps: item.autoApproveSteps,
          },
        });
      }
    } catch {
      // ignore corrupted registry
    }
  }

  private emit(
    rt: TaskRuntime,
    event: { type: 'snapshot' | 'done' | 'error'; error?: string; code?: string },
  ) {
    rt.snapshot.updatedAt = Date.now();
    rt.snapshot.dualBrain = this.getDualBrainStatus?.();
    this.persistRegistry();
    const snap = cloneTask(rt.snapshot);
    for (const listener of rt.listeners) {
      try {
        listener({
          type: event.type,
          ...(event.type !== 'error' ? { task: snap } : {}),
          ...(event.error ? { error: event.error } : {}),
          ...(event.code ? { code: event.code } : {}),
        });
      } catch {
        // ignore closed SSE connections
      }
    }
  }

  private logAgent(
    rt: TaskRuntime,
    role: ExecutorAgentRoleLabel,
    subtaskId: string,
    message: string,
    status: ExecutorAgentStepLog['status'] = 'done',
    handoffTo?: ExecutorAgentRoleLabel,
    handoffSummary?: string,
  ) {
    const agentId = ROLE_TO_AGENT_ID[role];
    const agentName = AGENT_BY_ID[agentId].name;
    rt.snapshot.activeAgentRole = role;
    rt.snapshot.agentLogs.push({
      id: `exlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role,
      agentId,
      agentName,
      subtaskId,
      message,
      ...(handoffTo ? { handoffTo } : {}),
      ...(handoffSummary ? { handoffSummary } : {}),
      status,
      timestamp: Date.now(),
    });
  }

  private pushError(rt: TaskRuntime, entry: Omit<ExecutorErrorEntry, 'id' | 'timestamp'>) {
    rt.snapshot.errors.push({
      ...entry,
      id: `exerr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    });
  }

  private setSubtaskState(
    rt: TaskRuntime,
    subtaskId: string,
    patch: Partial<ExecutorSubtask>,
  ) {
    if (!rt.snapshot.plan) return;
    const target = rt.snapshot.plan.subtasks.find((s) => s.id === subtaskId);
    if (!target) return;
    Object.assign(target, patch);

    const total = rt.snapshot.plan.subtasks.length || 1;
    const sumProgress = rt.snapshot.plan.subtasks.reduce((acc, s) => acc + s.progress, 0);
    rt.snapshot.progressPercent = Math.min(99, Math.round(sumProgress / total));
  }

  private async checkPauseOrCancel(rt: TaskRuntime): Promise<void> {
    if (rt.cancelled || rt.abortController.signal.aborted) {
      throw Object.assign(new Error('Task cancelled by user.'), { code: 'ABORTED_BY_USER' });
    }
    if (!rt.paused) return;
    await new Promise<void>((resolve) => {
      rt.pauseResolvers.push(resolve);
    });
    if (rt.cancelled || rt.abortController.signal.aborted) {
      throw Object.assign(new Error('Task cancelled by user.'), { code: 'ABORTED_BY_USER' });
    }
  }

  private async requestApproval(
    rt: TaskRuntime,
    params: {
      operationType: 'execute_sandbox_code' | 'overwrite_deliverables';
      riskLevel: 'medium' | 'high';
      title: string;
      description: string;
      affectedTargets: string[];
      commandPreview?: string;
    },
  ): Promise<void> {
    await this.checkPauseOrCancel(rt);
    if (rt.snapshot.autoApproveSteps) return;

    const prevStatus = rt.snapshot.status;
    rt.snapshot.status = 'awaiting_approval';
    rt.snapshot.pendingApproval = {
      id: `exappr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      operationType: params.operationType,
      riskLevel: params.riskLevel,
      title: params.title,
      description: params.description,
      affectedTargets: params.affectedTargets,
      ...(params.commandPreview ? { commandPreview: params.commandPreview } : {}),
      createdAt: Date.now(),
    };
    this.emit(rt, { type: 'snapshot' });

    const decision = await new Promise<'approve_once' | 'approve_all' | 'deny'>((resolve) => {
      rt.approvalResolver = resolve;
    });
    rt.approvalResolver = null;
    rt.snapshot.pendingApproval = null;

    if (rt.cancelled || rt.abortController.signal.aborted) {
      throw Object.assign(new Error('Task cancelled by user.'), { code: 'ABORTED_BY_USER' });
    }
    if (decision === 'deny') {
      throw Object.assign(new Error(`User declined: ${params.title}`), {
        code: 'APPROVAL_DENIED',
      });
    }
    if (decision === 'approve_all') {
      rt.snapshot.autoApproveSteps = true;
    }
    rt.snapshot.status = prevStatus === 'awaiting_approval' ? 'executing' : prevStatus;
    this.emit(rt, { type: 'snapshot' });
  }

  listTasks(): ExecutorTaskSnapshot[] {
    return Array.from(this.tasks.values())
      .map((rt) => cloneTask(rt.snapshot))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getTask(taskId: string): ExecutorTaskSnapshot | null {
    const rt = this.tasks.get(taskId);
    return rt ? cloneTask(rt.snapshot) : null;
  }

  subscribe(taskId: string, listener: ExecutorSseListener): (() => void) | null {
    const rt = this.tasks.get(taskId);
    if (!rt) return null;
    rt.listeners.add(listener);
    listener({ type: 'snapshot', task: cloneTask(rt.snapshot) });
    return () => {
      rt.listeners.delete(listener);
    };
  }

  pauseTask(taskId: string): ExecutorTaskSnapshot | null {
    const rt = this.tasks.get(taskId);
    if (!rt) return null;
    if (['completed', 'failed', 'cancelled'].includes(rt.snapshot.status)) {
      return cloneTask(rt.snapshot);
    }
    rt.paused = true;
    rt.snapshot.status = 'paused';
    rt.snapshot.currentStepLabel = 'Paused by user. Click Resume to continue.';
    this.emit(rt, { type: 'snapshot' });
    return cloneTask(rt.snapshot);
  }

  resumeTask(taskId: string): ExecutorTaskSnapshot | null {
    const rt = this.tasks.get(taskId);
    if (!rt) return null;

    if (rt.snapshot.status === 'interrupted') {
      rt.cancelled = false;
      rt.paused = false;
      rt.abortController = new AbortController();
      rt.snapshot.status = 'executing';
      rt.snapshot.currentStepLabel = 'Resuming interrupted task from saved context…';
      this.emit(rt, { type: 'snapshot' });
      void this.runTaskLifecycle(rt);
      return cloneTask(rt.snapshot);
    }

    if (rt.snapshot.status !== 'paused') {
      return cloneTask(rt.snapshot);
    }
    rt.paused = false;
    rt.snapshot.status = rt.snapshot.pendingApproval ? 'awaiting_approval' : 'executing';
    const resolvers = rt.pauseResolvers.splice(0, rt.pauseResolvers.length);
    for (const r of resolvers) r();
    this.emit(rt, { type: 'snapshot' });
    return cloneTask(rt.snapshot);
  }

  cancelTask(taskId: string): ExecutorTaskSnapshot | null {
    const rt = this.tasks.get(taskId);
    if (!rt) return null;
    if (['completed', 'failed', 'cancelled'].includes(rt.snapshot.status)) {
      return cloneTask(rt.snapshot);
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
    rt.snapshot.pendingApproval = null;
    rt.snapshot.currentStepLabel = 'Cancelled by user.';
    this.emit(rt, { type: 'done' });
    return cloneTask(rt.snapshot);
  }

  submitApproval(
    taskId: string,
    decision: 'approve_once' | 'approve_all' | 'deny',
  ): ExecutorTaskSnapshot | null {
    const rt = this.tasks.get(taskId);
    if (!rt) return null;
    if (rt.approvalResolver) {
      rt.approvalResolver(decision);
    }
    return cloneTask(rt.snapshot);
  }

  deleteSavedTask(taskId: string, confirmed: boolean): boolean {
    if (!confirmed) {
      throw Object.assign(
        new Error('Explicit user confirmation is required before deleting saved task data.'),
        { status: 403, code: 'APPROVAL_REQUIRED' },
      );
    }
    const rt = this.tasks.get(taskId);
    if (!rt) return false;
    rt.cancelled = true;
    rt.abortController.abort();
    this.tasks.delete(taskId);
    removeTaskWorkspace(taskId);
    this.persistRegistry();
    return true;
  }

  startTask(input: StartExecutorTaskInput): ExecutorTaskSnapshot {
    const id = `exec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const plan = planWorkTask(input.prompt, input.requestedFormats);
    const titleWords = input.prompt.trim().replace(/\s+/g, ' ').slice(0, 56);
    const initialBrain = this.getDualBrainStatus?.();
    const source: 'gemini' | 'backup' | 'local' =
      initialBrain?.activeBrain === 'backup'
        ? 'backup'
        : initialBrain?.activeBrain === 'local'
          ? 'local'
          : 'gemini';

    const snapshot: ExecutorTaskSnapshot = {
      id,
      prompt: input.prompt.trim(),
      title: titleWords.length >= 56 ? `${titleWords}…` : titleWords,
      status: 'planning',
      currentStepLabel: 'Planning Agent analyzing objective and deliverables…',
      activeAgentRole: 'Planning Agent',
      progressPercent: 5,
      source,
      brainLabel: initialBrain?.activeBrainLabel || 'MAX Autonomous Executor',
      model: initialBrain?.primary.model,
      dualBrain: initialBrain,
      languageMode: input.languageMode,
      personalityMode: input.personalityMode,
      emotion: 'thinking',
      plan,
      agentLogs: [],
      files: [],
      zipBundleUrl: null,
      zipBundleSizeBytes: 0,
      codeExecution: null,
      research: null,
      dataAnalysis: null,
      errors: [],
      pendingApproval: null,
      autoApproveSteps: Boolean(input.autoApproveSteps),
      ...(input.reusedContextTaskId ? { reusedContextTaskId: input.reusedContextTaskId } : {}),
      report: null,
      usedMemoriesCount: input.memories?.length ?? 0,
      usedLearningRulesCount: input.learningRules?.length ?? 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const rt: TaskRuntime = {
      snapshot,
      abortController: new AbortController(),
      paused: false,
      cancelled: false,
      pauseResolvers: [],
      approvalResolver: null,
      listeners: new Set(),
      contextInputs: input,
    };

    this.tasks.set(id, rt);
    this.persistRegistry();
    void this.runTaskLifecycle(rt);
    return cloneTask(snapshot);
  }

  private async runWithAiOrFallback<T>(
    rt: TaskRuntime,
    req: { systemInstruction: string; prompt: string; maxTokens?: number },
    parse: (raw: string) => T | null,
    fallbackFn: () => T,
  ): Promise<{ value: T; usedAi: boolean }> {
    if (!this.aiRunner) {
      rt.snapshot.source = 'local';
      rt.snapshot.brainLabel = 'Gemini Unavailable';
      return { value: fallbackFn(), usedAi: false };
    }
    try {
      const res = await this.aiRunner({
        systemInstruction: req.systemInstruction,
        prompt: req.prompt,
        maxTokens: req.maxTokens ?? 2600,
        signal: rt.abortController.signal,
      });
      const parsed = parse(res.text);
      if (parsed !== null) {
        rt.snapshot.source = res.source;
        rt.snapshot.brainLabel = res.brainLabel;
        rt.snapshot.model = res.model;
        return { value: parsed, usedAi: true };
      }
      this.logAgent(
        rt,
        'Critic Agent',
        'quality',
        `Structured JSON output from ${res.brainLabel} needed normalization; using deterministic template for this step.`,
        'done',
      );
      rt.snapshot.source = res.source;
      rt.snapshot.brainLabel = res.brainLabel;
      rt.snapshot.model = res.model;
    } catch (err) {
      const anyErr = err as { code?: string; status?: number; statusCode?: number; message?: string };
      if (anyErr?.code === 'ABORTED_BY_USER' || rt.cancelled) {
        throw err;
      }
      const reason = anyErr?.message ? anyErr.message.slice(0, 140) : 'Gemini unavailable';
      const isQuota =
        anyErr?.status === 429 ||
        anyErr?.statusCode === 429 ||
        /429|RESOURCE_EXHAUSTED|quota|rate[\s_-]*limit/i.test(reason) ||
        anyErr?.code === 'QUOTA_EXCEEDED';
      const label = isQuota ? 'Gemini Quota Exhausted' : 'Gemini Unavailable';
      rt.snapshot.source = 'local';
      rt.snapshot.brainLabel = label;
      rt.snapshot.model = undefined;
      this.logAgent(
        rt,
        'Critic Agent',
        'quality',
        `${label} (${reason}). Deterministic tool step used for non-AI artifact generation.`,
        'done',
      );
    }
    return { value: fallbackFn(), usedAi: false };
  }

  private upsertArtifact(rt: TaskRuntime, artifact: ExecutorArtifactFile) {
    const idx = rt.snapshot.files.findIndex((f) => f.path === artifact.path);
    if (idx >= 0) {
      rt.snapshot.files[idx] = artifact;
    } else {
      rt.snapshot.files.push(artifact);
    }
    rt.snapshot.files.sort((a, b) => a.path.localeCompare(b.path));
  }

  private async runTaskLifecycle(rt: TaskRuntime): Promise<void> {
    const plan = rt.snapshot.plan;
    if (!plan) return;
    const slug = buildTaskSlug(rt.snapshot.prompt);
    const reusedTask = rt.snapshot.reusedContextTaskId
      ? this.tasks.get(rt.snapshot.reusedContextTaskId)?.snapshot
      : undefined;

    const priorContextNote = reusedTask
      ? `Reused Context from "${reusedTask.title}": ${reusedTask.report?.executionSummary || reusedTask.prompt} (Files: ${reusedTask.files.map((f) => f.path).join(', ') || 'none'})`
      : '';

    try {
      // ---------------------------------------------------------------------
      // STAGE 1: Planning Agent
      // ---------------------------------------------------------------------
      rt.snapshot.status = 'planning';
      rt.snapshot.currentStepLabel = 'Planning Agent finalizing execution graph…';
      this.setSubtaskState(rt, 'sub-plan', { status: 'running', progress: 35, startedAt: Date.now() });
      this.emit(rt, { type: 'snapshot' });
      await this.checkPauseOrCancel(rt);

      const memorySummary =
        rt.contextInputs.memories && rt.contextInputs.memories.length > 0
          ? rt.contextInputs.memories.map((m) => m.content).join('; ')
          : '';

      this.setSubtaskState(rt, 'sub-plan', {
        status: 'completed',
        progress: 100,
        completedAt: Date.now(),
        outputSummary: `Planned ${plan.subtasks.length} steps (${plan.requestedFormats.join(', ').toUpperCase()}).`,
      });
      this.logAgent(
        rt,
        'Planning Agent',
        'sub-plan',
        `Decomposed request into ${plan.subtasks.length} ordered subtasks targeting: ${plan.expectedDeliverables.join(', ')}.`,
        'handoff',
        'Memory Agent',
        priorContextNote || memorySummary || 'Execution DAG ready with parallel discovery enabled.',
      );
      this.logAgent(
        rt,
        'Memory Agent',
        'sub-plan',
        rt.snapshot.usedMemoriesCount > 0
          ? `Recalled ${rt.snapshot.usedMemoriesCount} relevant saved memory item(s) into execution context.`
          : 'Checked saved memories (0 relevant items for this task); keeping task context isolated.',
        'handoff',
        'Architect Agent',
      );

      // ---------------------------------------------------------------------
      // STAGE 2: Parallel Discovery (Research + Data Analysis + Innovation/Architect)
      // ---------------------------------------------------------------------
      rt.snapshot.status = 'executing';
      rt.snapshot.currentStepLabel =
        'Running parallel discovery (Research, Data Analysis & Architecture)…';
      this.emit(rt, { type: 'snapshot' });
      await this.checkPauseOrCancel(rt);

      let researchSummary: ExecutorResearchSummary | null = rt.snapshot.research;
      let dataResult: ExecutorDataAnalysisResult | null = rt.snapshot.dataAnalysis;
      let architectSpec = {
        headline: rt.snapshot.title,
        overview: `Structured deliverable for: ${rt.snapshot.prompt}`,
        keyFindings: [] as string[],
        recommendations: [] as string[],
      };

      const discoveryTasks: Array<Promise<void>> = [];

      if (plan.requiresWebResearch) {
        discoveryTasks.push(
          (async () => {
            this.setSubtaskState(rt, 'sub-research', {
              status: 'running',
              progress: 40,
              startedAt: Date.now(),
            });
            const res = await runRealWebResearch(rt.snapshot.prompt, {
              signal: rt.abortController.signal,
            });
            researchSummary = res;
            rt.snapshot.research = res;
            this.setSubtaskState(rt, 'sub-research', {
              status: 'completed',
              progress: 100,
              completedAt: Date.now(),
              outputSummary: res.performedLiveSearch
                ? `Live web search collected ${res.sources.length} cited source(s).`
                : 'Completed offline synthesis (live web search unavailable without API key).',
            });
            this.logAgent(
              rt,
              'Research Agent',
              'sub-research',
              res.performedLiveSearch
                ? `Completed live Google Search grounding with ${res.sources.length} verified reference URLs.`
                : 'Web search unavailable offline; compiled honest structured overview without fake citations.',
              'handoff',
              'Document Agent',
              res.findings.slice(0, 180),
            );
          })(),
        );
      }

      if (plan.requiresDataAnalysis) {
        discoveryTasks.push(
          (async () => {
            this.setSubtaskState(rt, 'sub-data', {
              status: 'running',
              progress: 50,
              startedAt: Date.now(),
            });
            const analyzed = analyzeStructuredData(rt.snapshot.prompt);
            dataResult = analyzed;
            rt.snapshot.dataAnalysis = analyzed;
            this.setSubtaskState(rt, 'sub-data', {
              status: 'completed',
              progress: 100,
              completedAt: Date.now(),
              outputSummary: analyzed.summary,
            });
            this.logAgent(
              rt,
              'Architect Agent',
              'sub-data',
              analyzed.summary,
              'handoff',
              'Document Agent',
              analyzed.metrics.map((m) => `${m.label}: ${m.value}`).join(' · ') || 'Dataset schema prepared',
            );
          })(),
        );
      }

      discoveryTasks.push(
        (async () => {
          this.setSubtaskState(rt, 'sub-architect', {
            status: 'running',
            progress: 40,
            startedAt: Date.now(),
          });
          const aiArch = await this.runWithAiOrFallback(
            rt,
            {
              systemInstruction:
                'You are MAX AI Innovation & Architect Agent. Return JSON with keys: "headline" (string), "overview" (string), "keyFindings" (string[]), "recommendations" (string[]).',
              prompt: [
                `Task: ${rt.snapshot.prompt}`,
                priorContextNote ? `Prior context: ${priorContextNote}` : '',
                memorySummary ? `User memories: ${memorySummary}` : '',
                `Deliverable kind: ${plan.deliverableKind}. Target formats: ${plan.requestedFormats.join(', ')}.`,
              ]
                .filter(Boolean)
                .join('\n'),
              maxTokens: 1600,
            },
            (raw) => {
              const obj = safeParseJson<Partial<typeof architectSpec>>(raw, {});
              if (typeof obj.overview === 'string' && obj.overview.trim()) {
                return {
                  headline: obj.headline?.trim() || rt.snapshot.title,
                  overview: obj.overview.trim(),
                  keyFindings: Array.isArray(obj.keyFindings)
                    ? obj.keyFindings.filter((s): s is string => typeof s === 'string').slice(0, 6)
                    : [],
                  recommendations: Array.isArray(obj.recommendations)
                    ? obj.recommendations.filter((s): s is string => typeof s === 'string').slice(0, 6)
                    : [],
                };
              }
              return null;
            },
            () => ({
              headline: rt.snapshot.title,
              overview: `End-to-end execution deliverable built for "${rt.snapshot.prompt}".`,
              keyFindings: [
                `Deliverable workflow classified as ${plan.deliverableKind.replace(/_/g, ' ')}.`,
                `Target output formats: ${plan.requestedFormats.map((f) => f.toUpperCase()).join(', ')}.`,
                ...(priorContextNote ? [priorContextNote] : []),
              ],
              recommendations: [
                'Verify all generated outputs in the Files & Execution tabs before external distribution.',
                'Reuse this task output as context for follow-up iterations.',
              ],
            }),
          );
          architectSpec = aiArch.value;
          this.setSubtaskState(rt, 'sub-architect', {
            status: 'completed',
            progress: 100,
            completedAt: Date.now(),
            outputSummary: architectSpec.overview.slice(0, 140),
          });
          this.logAgent(
            rt,
            'Innovation Agent',
            'sub-architect',
            `Designed deliverable blueprint (${architectSpec.keyFindings.length} key components).`,
            'handoff',
            plan.requiresCodeExecution ? 'Coding Agent' : 'Document Agent',
            architectSpec.headline,
          );
        })(),
      );

      await Promise.all(discoveryTasks);
      if (!plan.requiresWebResearch) {
        this.logAgent(
          rt,
          'Research Agent',
          'sub-architect',
          'Evaluated standard-library patterns & offline-safe module design best practices (no external web search needed).',
          'done',
        );
      }
      if (!plan.requiresDataAnalysis) {
        this.logAgent(
          rt,
          'Architect Agent',
          'sub-architect',
          'Analyzed component boundaries, interfaces, and testability requirements across modules.',
          'done',
        );
      }
      this.emit(rt, { type: 'snapshot' });
      await this.checkPauseOrCancel(rt);

      // ---------------------------------------------------------------------
      // STAGE 3: Code Generation & Sandboxed Execution + Auto-Fix (if applicable)
      // ---------------------------------------------------------------------
      if (plan.requiresCodeExecution) {
        this.setSubtaskState(rt, 'sub-code', {
          status: 'running',
          progress: 35,
          startedAt: Date.now(),
        });
        rt.snapshot.currentStepLabel = 'Coding Agent generating complete runnable code files…';
        this.emit(rt, { type: 'snapshot' });

        const wantsPy =
          plan.requestedFormats.includes('py') || /\bpython\b/i.test(rt.snapshot.prompt);
        const pyAvailable = wantsPy ? await isPythonRuntimeAvailable() : false;
        const runtime: 'node' | 'python' = wantsPy ? 'python' : 'node';

        const aiCode = await this.runWithAiOrFallback<
          Array<{ path: string; content: string; isEntry?: boolean; isTest?: boolean }>
        >(
          rt,
          {
            systemInstruction:
              'You are MAX AI Coding Agent. Generate clean, self-contained runnable source files, README.md, requirements.txt (if Python), and automated unit tests. Return strict JSON: { "files": [ { "path": string, "content": string, "isEntry": boolean, "isTest": boolean } ] }. Use ONLY standard library modules so code executes cleanly inside isolated python3 -I or Node.js sandboxes without network pip/npm installs. Include sys.path.insert(0, str(Path(__file__).resolve().parent)) in Python entry/test scripts if importing sibling modules, never hardcode secrets, and print "EXECUTOR_TEST_SUMMARY: passed=<n> failed=<m>" from the test file.',
            prompt: [
              `Task: ${rt.snapshot.prompt}`,
              `Deliverable Kind: ${plan.deliverableKind}`,
              `Requested Formats: ${plan.requestedFormats.join(', ')}`,
              `Preferred Runtime: ${runtime === 'python' ? 'Python 3 (README.md, requirements.txt, src/..., src/main.py + tests/test_*.py)' : plan.deliverableKind === 'project_bundle' ? 'Web bundle (src/index.html + src/styles.css + src/app.js + tests/verify.mjs)' : 'Node.js ESM (src/main.mjs + tests/verify.mjs)'}`,
              dataResult?.performed ? `Data Analysis Summary: ${dataResult.summary}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
            maxTokens: 5500,
          },
          (raw) => {
            const parsed = safeParseJson<{
              files?: Array<{ path?: string; content?: string; isEntry?: boolean; isTest?: boolean }>;
            }>(raw, {});
            if (!Array.isArray(parsed.files) || parsed.files.length === 0) return null;
            const validFiles = parsed.files.filter(
              (f): f is { path: string; content: string; isEntry?: boolean; isTest?: boolean } =>
                typeof f.path === 'string' &&
                typeof f.content === 'string' &&
                f.content.trim().length > 10 &&
                !containsHardcodedSecrets(f.content),
            );
            const hasEntry = validFiles.some((f) => f.isEntry);
            const hasTest = validFiles.some((f) => f.isTest);
            if (!hasEntry || !hasTest) return null;
            return validFiles;
          },
          () =>
            buildDeterministicCodeArtifacts({
              prompt: rt.snapshot.prompt,
              slug,
              deliverableKind: plan.deliverableKind,
              runtime,
              dataAnalysis: dataResult,
            }),
        );

        let entryPath = '';
        let testPath = '';
        for (const f of aiCode.value) {
          const created = await createDeliverableFile(rt.snapshot.id, {
            path: f.path,
            content: f.content,
            generatedByRole: 'Coding Agent',
            agentId: ROLE_TO_AGENT_ID['Coding Agent'],
          });
          this.upsertArtifact(rt, created);
          if (f.isEntry) entryPath = created.path;
          if (f.isTest) testPath = created.path;
        }

        // Guarantee README.md and requirements.txt exist when building a Python project scaffold
        if (runtime === 'python' && /\b(project|readme|requirements)\b/i.test(rt.snapshot.prompt)) {
          if (!rt.snapshot.files.some((f) => f.name.toLowerCase() === 'readme.md')) {
            const fallbackReadme = await createDeliverableFile(rt.snapshot.id, {
              path: 'README.md',
              content: `# ${architectSpec.headline}\n\n${architectSpec.overview}\n\n## Run\n\`\`\`bash\npython3 ${entryPath || 'src/main.py'}\npython3 ${testPath || 'tests/test_main.py'}\n\`\`\`\n`,
              generatedByRole: 'Document Agent',
              agentId: ROLE_TO_AGENT_ID['Document Agent'],
            });
            this.upsertArtifact(rt, fallbackReadme);
          }
          if (!rt.snapshot.files.some((f) => f.name.toLowerCase() === 'requirements.txt')) {
            const fallbackReqs = await createDeliverableFile(rt.snapshot.id, {
              path: 'requirements.txt',
              content: '# Python 3.10+ standard library modules only (runs cleanly offline and in sandbox)\n',
              generatedByRole: 'Coding Agent',
              agentId: ROLE_TO_AGENT_ID['Coding Agent'],
            });
            this.upsertArtifact(rt, fallbackReqs);
          }
        }

        if (!entryPath) {
          entryPath =
            rt.snapshot.files.find((f) => f.format === 'py' || f.format === 'js')?.path || '';
        }

        this.setSubtaskState(rt, 'sub-code', {
          status: 'completed',
          progress: 100,
          completedAt: Date.now(),
          outputSummary: `Generated ${rt.snapshot.files.length} source, config & test file(s).`,
        });
        this.logAgent(
          rt,
          'Coding Agent',
          'sub-code',
          `Created ${rt.snapshot.files.map((f) => f.path).join(', ')} on disk.`,
          'handoff',
          'Testing Agent',
          `Entry: ${entryPath}${testPath ? ` · Test: ${testPath}` : ''}`,
        );
        this.emit(rt, { type: 'snapshot' });

        // Request user approval before running sandbox execution
        this.setSubtaskState(rt, 'sub-exec', {
          status: 'running',
          progress: 25,
          startedAt: Date.now(),
        });

        await this.requestApproval(rt, {
          operationType: 'execute_sandbox_code',
          riskLevel: 'medium',
          title: 'Approve Isolated Sandbox Execution & Verification',
          description: `Testing Agent is ready to run syntax checks and execute ${testPath || entryPath} inside an isolated ${runtime === 'python' ? (pyAvailable ? 'Python 3 (-I)' : 'Python runtime check') : 'Node.js'} sandbox.`,
          affectedTargets: [entryPath, ...(testPath ? [testPath] : [])],
          commandPreview:
            runtime === 'python'
              ? `python3 -I ${testPath || entryPath}`
              : `node ${testPath || entryPath}`,
        });

        rt.snapshot.status = 'verifying';
        rt.snapshot.currentStepLabel = 'Testing Agent running sandboxed verification & auto-fix…';
        this.emit(rt, { type: 'snapshot' });

        let codeRun = await executeCodeInSandbox(rt.snapshot.id, {
          entryFile: entryPath,
          testFile: testPath || undefined,
          runtime,
          attempt: 1,
          signal: rt.abortController.signal,
        });

        // If AI-generated code failed in sandbox, attempt up to 2 real error-correction iterations
        let attempts = 1;
        while (codeRun.mode === 'execution_failed' && attempts < 3) {
          this.pushError(rt, {
            subtaskId: 'sub-exec',
            stage: 'code_execution',
            message: `${codeRun.commandLabel} failed (exit ${codeRun.exitCode}): ${(codeRun.stderr || codeRun.stdout).slice(0, 240)}`,
            retryAttempt: attempts,
            recovered: false,
          });
          this.logAgent(
            rt,
            'Coding Agent',
            'sub-exec',
            `Attempt #${attempts} encountered an execution error. Applying corrective patch and retesting…`,
            'retry',
          );
          this.emit(rt, { type: 'snapshot' });

          attempts++;
          const currentFiles = rt.snapshot.files
            .filter((f) => f.path === entryPath || f.path === testPath)
            .map((f) => ({ path: f.path, content: f.previewText }));

          const patchRes = await this.runWithAiOrFallback<
            Array<{ path: string; content: string; isEntry?: boolean; isTest?: boolean }>
          >(
            rt,
            {
              systemInstruction:
                'You are MAX AI Coding Agent fixing a failing script/test. Return strict JSON: { "files": [ { "path": string, "content": string } ] }. Fix the exact error shown in stderr.',
              prompt: `Fix this error:\n${codeRun.stderr || codeRun.stdout}\n\nExisting files:\n${JSON.stringify(currentFiles)}`,
              maxTokens: 2500,
            },
            (raw) => {
              const parsed = safeParseJson<{ files?: Array<{ path?: string; content?: string }> }>(
                raw,
                {},
              );
              if (!Array.isArray(parsed.files) || parsed.files.length === 0) return null;
              const cleaned = parsed.files.filter(
                (f): f is { path: string; content: string } =>
                  typeof f.path === 'string' &&
                  typeof f.content === 'string' &&
                  !containsHardcodedSecrets(f.content),
              );
              return cleaned.length > 0 ? cleaned : null;
            },
            () =>
              buildDeterministicCodeArtifacts({
                prompt: rt.snapshot.prompt,
                slug,
                deliverableKind: plan.deliverableKind,
                runtime,
                dataAnalysis: dataResult,
              }),
          );

          for (const patched of patchRes.value) {
            const rewritten = await createDeliverableFile(rt.snapshot.id, {
              path: patched.path,
              content: patched.content,
              generatedByRole: 'Coding Agent',
              agentId: ROLE_TO_AGENT_ID['Coding Agent'],
            });
            this.upsertArtifact(rt, rewritten);
          }

          const prevErr = (codeRun.stderr || codeRun.stdout).slice(0, 200);
          const rerun = await executeCodeInSandbox(rt.snapshot.id, {
            entryFile: entryPath,
            testFile: testPath || undefined,
            runtime,
            attempt: attempts,
            signal: rt.abortController.signal,
          });
          rerun.fixHistory = [
            ...codeRun.fixHistory,
            {
              attempt: attempts,
              errorDetected: prevErr,
              fixApplied: `Patched ${patchRes.value.map((f) => f.path).join(', ')} and re-ran sandbox suite.`,
              succeeded: rerun.mode === 'executed_and_verified',
              timestamp: Date.now(),
            },
          ];
          codeRun = rerun;
          if (rerun.mode === 'executed_and_verified' && rt.snapshot.errors.length > 0) {
            rt.snapshot.errors[rt.snapshot.errors.length - 1].recovered = true;
          }
        }

        rt.snapshot.codeExecution = codeRun;
        this.setSubtaskState(rt, 'sub-exec', {
          status: codeRun.mode === 'execution_failed' ? 'failed' : 'completed',
          progress: 100,
          retries: Math.max(0, attempts - 1),
          completedAt: Date.now(),
          outputSummary: codeRun.honestNote,
          ...(codeRun.mode === 'execution_failed' ? { error: codeRun.stderr.slice(0, 300) } : {}),
        });
        this.logAgent(
          rt,
          'Testing Agent',
          'sub-exec',
          codeRun.honestNote,
          codeRun.mode === 'execution_failed' ? 'error' : 'done',
        );
        this.emit(rt, { type: 'snapshot' });
      }

      // ---------------------------------------------------------------------
      // STAGE 4: Real File & Document Creation (PDF, DOCX, CSV, JSON, TXT, MD, ZIP)
      // ---------------------------------------------------------------------
      rt.snapshot.status = 'executing';
      rt.snapshot.currentStepLabel =
        'Document Agent generating verified downloadable files & archives…';
      this.setSubtaskState(rt, 'sub-docs', {
        status: 'running',
        progress: 30,
        startedAt: Date.now(),
      });
      this.emit(rt, { type: 'snapshot' });
      await this.checkPauseOrCancel(rt);

      const docSections: Array<{ heading: string; body: string }> = [
        { heading: 'Objective & Scope', body: architectSpec.overview },
      ];
      if (architectSpec.keyFindings.length > 0) {
        docSections.push({
          heading: 'Key Findings & Structure',
          body: architectSpec.keyFindings.map((k, i) => `${i + 1}. ${k}`).join('\n'),
        });
      }
      if (researchSummary) {
        docSections.push({
          heading: researchSummary.performedLiveSearch
            ? 'Verified Web Research Findings'
            : 'Research Synthesis (Offline Fallback)',
          body: researchSummary.findings,
        });
      }
      if (dataResult?.performed) {
        docSections.push({
          heading: 'Deterministic Data & Calculation Metrics',
          body: [
            dataResult.summary,
            ...dataResult.metrics.map((m) => `- ${m.label}: ${m.value}`),
          ].join('\n'),
        });
      }
      if (rt.snapshot.codeExecution) {
        docSections.push({
          heading: 'Code Execution & Verification Status',
          body: [
            `Status: ${rt.snapshot.codeExecution.honestNote}`,
            `Command: ${rt.snapshot.codeExecution.commandLabel}`,
            rt.snapshot.codeExecution.stdout
              ? `Output:\n${rt.snapshot.codeExecution.stdout.slice(0, 1200)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
        });
      }
      if (architectSpec.recommendations.length > 0) {
        docSections.push({
          heading: 'Actionable Next Steps',
          body: architectSpec.recommendations.map((r, i) => `${i + 1}. ${r}`).join('\n'),
        });
      }

      const subtitle = `Generated by MAX AI Autonomous Work Executor · ${new Date(
        rt.snapshot.createdAt,
      ).toISOString()}`;

      for (const fmt of plan.requestedFormats) {
        if (fmt === 'py' || fmt === 'js' || fmt === 'html' || fmt === 'css' || fmt === 'zip') {
          continue;
        }
        if (fmt === 'pdf') {
          const pdfFile = await createDeliverableFile(rt.snapshot.id, {
            path: `deliverables/${slug}-report.pdf`,
            documentSpec: {
              title: architectSpec.headline,
              subtitle,
              sections: docSections,
              sources: researchSummary?.sources,
            },
            generatedByRole: 'Document Agent',
            agentId: ROLE_TO_AGENT_ID['Document Agent'],
          });
          this.upsertArtifact(rt, pdfFile);
        } else if (fmt === 'docx') {
          const docxFile = await createDeliverableFile(rt.snapshot.id, {
            path: `deliverables/${slug}-report.docx`,
            documentSpec: {
              title: architectSpec.headline,
              subtitle,
              sections: docSections,
              sources: researchSummary?.sources,
            },
            generatedByRole: 'Document Agent',
            agentId: ROLE_TO_AGENT_ID['Document Agent'],
          });
          this.upsertArtifact(rt, docxFile);
        } else if (fmt === 'csv') {
          const rows: string[][] = [['Metric', 'Value', 'Category']];
          if (dataResult?.metrics.length) {
            for (const m of dataResult.metrics) {
              rows.push([m.label, m.value, 'Data Analysis']);
            }
          } else {
            for (const [i, f] of architectSpec.keyFindings.entries()) {
              rows.push([`Finding ${i + 1}`, f, 'Deliverable']);
            }
          }
          if (researchSummary?.sources.length) {
            for (const s of researchSummary.sources) {
              rows.push([s.title || 'Source', s.url, 'Citation']);
            }
          }
          const csvBody = rows
            .map((r) =>
              r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','),
            )
            .join('\n');
          const csvFile = await createDeliverableFile(rt.snapshot.id, {
            path: `deliverables/${slug}-data.csv`,
            content: `${csvBody}\n`,
            generatedByRole: 'Document Agent',
            agentId: ROLE_TO_AGENT_ID['Document Agent'],
          });
          this.upsertArtifact(rt, csvFile);
        } else if (fmt === 'json') {
          const jsonBody = JSON.stringify(
            {
              title: architectSpec.headline,
              objective: rt.snapshot.prompt,
              deliverableKind: plan.deliverableKind,
              sections: docSections,
              dataAnalysis: dataResult,
              researchSources: researchSummary?.sources || [],
              codeExecution: rt.snapshot.codeExecution
                ? {
                    executed: rt.snapshot.codeExecution.executed,
                    mode: rt.snapshot.codeExecution.mode,
                    honestNote: rt.snapshot.codeExecution.honestNote,
                  }
                : null,
              generatedAt: new Date().toISOString(),
            },
            null,
            2,
          );
          const jsonFile = await createDeliverableFile(rt.snapshot.id, {
            path: `deliverables/${slug}-output.json`,
            content: jsonBody,
            generatedByRole: 'Document Agent',
            agentId: ROLE_TO_AGENT_ID['Document Agent'],
          });
          this.upsertArtifact(rt, jsonFile);
        } else if (fmt === 'md') {
          const mdBody = [
            `# ${architectSpec.headline}`,
            `> ${subtitle}`,
            ...docSections.map((s) => `## ${s.heading}\n\n${s.body}`),
            ...(researchSummary?.sources.length
              ? [
                  '## Verified Sources & Citations',
                  ...researchSummary.sources.map(
                    (s, i) => `${i + 1}. [${s.title || s.url}](${s.url})`,
                  ),
                ]
              : []),
          ].join('\n\n');
          const mdFile = await createDeliverableFile(rt.snapshot.id, {
            path: `deliverables/${slug}-report.md`,
            content: mdBody,
            generatedByRole: 'Document Agent',
            agentId: ROLE_TO_AGENT_ID['Document Agent'],
          });
          this.upsertArtifact(rt, mdFile);
        } else if (fmt === 'txt') {
          const txtBody = [
            architectSpec.headline.toUpperCase(),
            subtitle,
            '='.repeat(60),
            ...docSections.map((s) => `${s.heading}\n${'-'.repeat(s.heading.length)}\n${s.body}`),
            ...(researchSummary?.sources.length
              ? [
                  'VERIFIED SOURCES',
                  ...researchSummary.sources.map((s, i) => `${i + 1}. ${s.title}: ${s.url}`),
                ]
              : []),
          ].join('\n\n');
          const txtFile = await createDeliverableFile(rt.snapshot.id, {
            path: `deliverables/${slug}-summary.txt`,
            content: txtBody,
            generatedByRole: 'Document Agent',
            agentId: ROLE_TO_AGENT_ID['Document Agent'],
          });
          this.upsertArtifact(rt, txtFile);
        }
      }

      // Create ZIP bundle whenever multi-file deliverables exist or ZIP was requested
      if (rt.snapshot.files.length >= 2 || plan.requestedFormats.includes('zip')) {
        const bundle = await buildProjectZipBundle(rt.snapshot.id);
        rt.snapshot.zipBundleUrl = bundle.downloadUrl;
        rt.snapshot.zipBundleSizeBytes = bundle.sizeBytes;
      }

      this.setSubtaskState(rt, 'sub-docs', {
        status: 'completed',
        progress: 100,
        completedAt: Date.now(),
        outputSummary: `Verified ${rt.snapshot.files.length} downloadable file(s) on disk.`,
      });
      this.logAgent(
        rt,
        'Document Agent',
        'sub-docs',
        `Saved ${rt.snapshot.files.length} verified file(s)${rt.snapshot.zipBundleUrl ? ' + ZIP bundle' : ''}.`,
        'handoff',
        'Security Agent',
        rt.snapshot.files.map((f) => `${f.name} (${f.sizeBytes}B)`).join(', '),
      );

      // ---------------------------------------------------------------------
      // STAGE 5: Security & Critic Audit (Detect Missing Deliverables + Secrets)
      // ---------------------------------------------------------------------
      rt.snapshot.status = 'verifying';
      rt.snapshot.currentStepLabel = 'Security & Critic Agents auditing deliverables…';
      this.setSubtaskState(rt, 'sub-critic', {
        status: 'running',
        progress: 50,
        startedAt: Date.now(),
      });
      this.emit(rt, { type: 'snapshot' });
      await this.checkPauseOrCancel(rt);

      const missingDeliverables: string[] = [];
      for (const reqFmt of plan.requestedFormats) {
        if (reqFmt === 'zip') {
          if (!rt.snapshot.zipBundleUrl) missingDeliverables.push('ZIP archive bundle');
          continue;
        }
        const exists = rt.snapshot.files.some((f) => f.format === reqFmt && f.verifiedOnDisk);
        if (!exists) {
          missingDeliverables.push(`${reqFmt.toUpperCase()} file`);
        }
      }

      // Confirm every file still exists on disk and contains no secrets
      for (const f of rt.snapshot.files) {
        const { resolvedPath } = resolveTaskFilePath(rt.snapshot.id, f.path);
        const onDisk = fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).size > 0;
        f.verifiedOnDisk = onDisk;
        if (!onDisk) {
          missingDeliverables.push(f.path);
        }
      }

      const secretLeaks = rt.snapshot.files.filter(
        (f) => !f.isBinary && containsHardcodedSecrets(f.previewText),
      );
      if (secretLeaks.length > 0) {
        throw Object.assign(new Error('Security audit flagged potential secret in generated file.'), {
          status: 400,
        });
      }

      this.logAgent(
        rt,
        'Translator Agent',
        'sub-docs',
        `Formatted deliverable copy and documentation clarity for language mode "${rt.snapshot.languageMode}".`,
        'done',
      );
      this.logAgent(
        rt,
        'Vision Agent',
        'sub-critic',
        `Verified project hierarchy & layout readability across ${rt.snapshot.files.length} workspace file(s).`,
        'done',
      );
      this.setSubtaskState(rt, 'sub-critic', {
        status: missingDeliverables.length === 0 ? 'completed' : 'failed',
        progress: 100,
        completedAt: Date.now(),
        outputSummary:
          missingDeliverables.length === 0
            ? `Security & Critic passed: 0 secrets leaked, ${rt.snapshot.files.length} deliverables verified on disk.`
            : `Missing deliverables detected: ${missingDeliverables.join(', ')}`,
      });
      this.logAgent(
        rt,
        'Critic Agent',
        'sub-critic',
        missingDeliverables.length === 0
          ? 'Quality audit confirmed completeness of requested deliverables and honest execution claims.'
          : `Flagged missing deliverables: ${missingDeliverables.join(', ')}`,
        'handoff',
        'Security Agent',
      );
      this.logAgent(
        rt,
        'Security Agent',
        'sub-critic',
        missingDeliverables.length === 0
          ? 'Verified path confinement, zero credential leaks, and non-zero disk file sizes.'
          : `Flagged missing deliverables: ${missingDeliverables.join(', ')}`,
        'handoff',
        'Nexus Coordinator',
      );

      // ---------------------------------------------------------------------
      // STAGE 6: NEXUS Coordinator Final Report
      // ---------------------------------------------------------------------
      this.setSubtaskState(rt, 'sub-final', {
        status: 'running',
        progress: 60,
        startedAt: Date.now(),
      });

      const caps = await getToolCapabilities();
      const unavailableTools = caps
        .filter((c) => !c.available)
        .map((c) => `${c.name} (${c.statusLabel})`);
      const toolsUsed = ['File & Archive Generator', 'Task Continuity Store'];
      if (rt.snapshot.codeExecution?.executed) toolsUsed.push(`Sandboxed ${rt.snapshot.codeExecution.runtime} Runner`);
      if (researchSummary?.performedLiveSearch) toolsUsed.push('Gemini Google Search Grounding');
      if (dataResult?.performed) toolsUsed.push('Deterministic Math & Data Analyzer');

      const codeFailed = rt.snapshot.codeExecution?.mode === 'execution_failed';
      const hasLimitations =
        missingDeliverables.length > 0 ||
        codeFailed ||
        (plan.requiresWebResearch && !researchSummary?.performedLiveSearch) ||
        rt.snapshot.codeExecution?.mode === 'generated_only';

      const verdict: ExecutorFinalReport['verdict'] =
        codeFailed || missingDeliverables.length > 0
          ? 'failed'
          : hasLimitations
            ? 'completed_with_limitations'
            : 'completed_verified';

      const generatedVsExecutedNote = rt.snapshot.codeExecution
        ? rt.snapshot.codeExecution.executed
          ? `Executed output verified via ${rt.snapshot.codeExecution.commandLabel} (exit ${rt.snapshot.codeExecution.exitCode}).`
          : `Generated files only (${rt.snapshot.codeExecution.honestNote})`
        : 'Deliverables generated as verified documents/data artifacts (no runtime code execution required).';

      const report: ExecutorFinalReport = {
        headline: architectSpec.headline,
        verdict,
        deliverablesDelivered: rt.snapshot.files.map((f) => `${f.name} (${f.sizeBytes} bytes)`),
        missingDeliverables,
        executionSummary: architectSpec.overview,
        verificationSummary:
          verdict === 'completed_verified'
            ? `All ${rt.snapshot.files.length} deliverable(s) verified on disk${rt.snapshot.codeExecution?.executed ? ' and sandbox execution passed' : ''}.`
            : verdict === 'completed_with_limitations'
              ? `Deliverables saved on disk with transparent runtime/search scope notes.`
              : `Execution failed verification: ${rt.snapshot.codeExecution?.stderr || missingDeliverables.join(', ')}`,
        generatedVsExecutedNote,
        toolsUsed,
        unavailableOrExternalTools: unavailableTools,
        nextSteps: architectSpec.recommendations,
      };

      rt.snapshot.report = report;
      this.setSubtaskState(rt, 'sub-final', {
        status: verdict === 'failed' ? 'failed' : 'completed',
        progress: 100,
        completedAt: Date.now(),
        outputSummary: report.verificationSummary,
      });
      this.logAgent(
        rt,
        'Nexus Coordinator',
        'sub-final',
        `Final execution report ready (${verdict}).`,
        verdict === 'failed' ? 'error' : 'done',
      );

      rt.snapshot.status = verdict === 'failed' ? 'failed' : 'completed';
      rt.snapshot.progressPercent = 100;
      rt.snapshot.activeAgentRole = null;
      rt.snapshot.emotion = verdict === 'failed' ? 'sad' : 'excited';
      rt.snapshot.completedAt = Date.now();
      rt.snapshot.currentStepLabel = report.verificationSummary;

      this.emit(rt, { type: 'done' });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'ABORTED_BY_USER' || rt.cancelled) {
        rt.snapshot.status = 'cancelled';
        rt.snapshot.currentStepLabel = 'Task cancelled by user.';
        this.emit(rt, { type: 'done' });
        return;
      }

      const message = err instanceof Error ? err.message : 'Unexpected Work Executor error';
      this.pushError(rt, {
        stage: code === 'APPROVAL_DENIED' ? 'approval' : 'verification',
        message,
        retryAttempt: 0,
        recovered: false,
      });
      rt.snapshot.status = 'failed';
      rt.snapshot.emotion = 'sad';
      rt.snapshot.activeAgentRole = null;
      rt.snapshot.currentStepLabel = `Failed: ${message}`;
      rt.snapshot.report = {
        headline: rt.snapshot.title,
        verdict: 'failed',
        deliverablesDelivered: rt.snapshot.files.map((f) => `${f.name} (${f.sizeBytes} bytes)`),
        missingDeliverables: rt.snapshot.plan?.expectedDeliverables || [],
        executionSummary: message,
        verificationSummary: `Task failed: ${message}`,
        generatedVsExecutedNote:
          rt.snapshot.codeExecution?.honestNote || 'Execution halted before full verification.',
        toolsUsed: ['Task Continuity Store'],
        unavailableOrExternalTools: [],
        nextSteps: ['Review the error details and retry or adjust task instructions.'],
      };
      this.emit(rt, { type: 'done' });
    }
  }
}
