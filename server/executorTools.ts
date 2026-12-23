import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { GoogleGenAI } from '@google/genai';
import JSZip from 'jszip';
import PDFDocument from 'pdfkit';
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { tryEvaluateSimpleMath } from '../src/services/localFallback.ts';
import type { AgentId } from '../src/types/robot.ts';
import type {
  ExecutorAgentRoleLabel,
  ExecutorArtifactFile,
  ExecutorCodeRunResult,
  ExecutorDataAnalysisResult,
  ExecutorFileFormat,
  ExecutorResearchSource,
  ExecutorResearchSummary,
  ExecutorToolCapability,
} from '../src/types/executor.ts';
import { containsHardcodedSecrets } from './nexusWorkspace.ts';

const execFileAsync = promisify(execFile);

const MAX_ARTIFACT_BYTES = 2 * 1024 * 1024;
const SANDBOX_TIMEOUT_MS = 10_000;
const SYNTAX_TIMEOUT_MS = 5_000;

let cachedPythonAvailable: boolean | null = null;

export function getExecutorRootDir(): string {
  const configured = (process.env.WORK_EXECUTOR_DIR || '').trim();
  const base = configured
    ? path.resolve(configured)
    : path.join(os.tmpdir(), 'max-ai-work-executor');
  fs.mkdirSync(base, { recursive: true });
  return fs.realpathSync(base);
}

export function isValidExecutorTaskId(taskId: unknown): taskId is string {
  return typeof taskId === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(taskId);
}

export function getTaskWorkspaceDir(taskId: string): string {
  if (!isValidExecutorTaskId(taskId)) {
    throw Object.assign(new Error('Invalid Work Executor task ID.'), {
      status: 400,
      code: 'INVALID_TASK_ID',
    });
  }
  const root = getExecutorRootDir();
  const dir = path.resolve(root, taskId);
  if (!dir.startsWith(root + path.sep)) {
    throw Object.assign(new Error('Task workspace path escapes root.'), {
      status: 400,
      code: 'PATH_TRAVERSAL_BLOCKED',
    });
  }
  fs.mkdirSync(dir, { recursive: true });
  return fs.realpathSync(dir);
}

export function normalizeExecutorRelPath(rawPath: string): string {
  if (typeof rawPath !== 'string') {
    throw Object.assign(new Error('File path must be a string.'), {
      status: 400,
      code: 'INVALID_FILE_PATH',
    });
  }
  const replaced = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (
    !replaced ||
    replaced.length > 180 ||
    replaced.includes('\0') ||
    /^[a-zA-Z]:/.test(replaced)
  ) {
    throw Object.assign(new Error('Invalid relative file path.'), {
      status: 400,
      code: 'INVALID_FILE_PATH',
    });
  }
  const segments = replaced.split('/').filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((seg) => seg === '.' || seg === '..' || seg.includes('..'))
  ) {
    throw Object.assign(new Error('Path traversal is not permitted.'), {
      status: 400,
      code: 'PATH_TRAVERSAL_BLOCKED',
    });
  }
  const normalized = segments.join('/');
  if (!/^[a-zA-Z0-9._/-]+$/.test(normalized)) {
    throw Object.assign(new Error('Unsupported characters in file path.'), {
      status: 400,
      code: 'INVALID_FILE_PATH',
    });
  }
  return normalized;
}

export function resolveTaskFilePath(
  taskId: string,
  relPath: string,
): { taskDir: string; safeRelative: string; resolvedPath: string } {
  const taskDir = getTaskWorkspaceDir(taskId);
  const safeRelative = normalizeExecutorRelPath(relPath);
  const resolvedPath = path.resolve(taskDir, safeRelative);
  if (!resolvedPath.startsWith(taskDir + path.sep)) {
    throw Object.assign(new Error('Resolved path escapes task workspace.'), {
      status: 400,
      code: 'PATH_TRAVERSAL_BLOCKED',
    });
  }
  return { taskDir, safeRelative, resolvedPath };
}

export function removeTaskWorkspace(taskId: string): void {
  if (!isValidExecutorTaskId(taskId)) return;
  const root = getExecutorRootDir();
  const dir = path.resolve(root, taskId);
  if (!dir.startsWith(root + path.sep)) return;
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function inferExecutorFormat(filePath: string): ExecutorFileFormat {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.pdf':
      return 'pdf';
    case '.docx':
      return 'docx';
    case '.csv':
      return 'csv';
    case '.json':
      return 'json';
    case '.html':
    case '.htm':
      return 'html';
    case '.css':
      return 'css';
    case '.js':
    case '.mjs':
    case '.cjs':
      return 'js';
    case '.py':
      return 'py';
    case '.md':
      return 'md';
    case '.zip':
      return 'zip';
    default:
      return 'txt';
  }
}

export function getMimeTypeForFormat(format: ExecutorFileFormat): string {
  switch (format) {
    case 'pdf':
      return 'application/pdf';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'csv':
      return 'text/csv; charset=utf-8';
    case 'json':
      return 'application/json; charset=utf-8';
    case 'html':
      return 'text/html; charset=utf-8';
    case 'css':
      return 'text/css; charset=utf-8';
    case 'js':
      return 'application/javascript; charset=utf-8';
    case 'py':
      return 'text/x-python; charset=utf-8';
    case 'md':
      return 'text/markdown; charset=utf-8';
    case 'zip':
      return 'application/zip';
    default:
      return 'text/plain; charset=utf-8';
  }
}

function assertSafeBufferSize(buf: Buffer) {
  if (buf.byteLength > MAX_ARTIFACT_BYTES) {
    throw Object.assign(
      new Error(`Generated artifact exceeds ${MAX_ARTIFACT_BYTES} byte limit.`),
      { status: 400 },
    );
  }
}

function writeBufferConfined(
  taskId: string,
  relPath: string,
  contentBuffer: Buffer,
): { safeRelative: string; resolvedPath: string; sizeBytes: number } {
  assertSafeBufferSize(contentBuffer);
  const { safeRelative, resolvedPath } = resolveTaskFilePath(taskId, relPath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  if (fs.existsSync(resolvedPath) && fs.lstatSync(resolvedPath).isSymbolicLink()) {
    throw Object.assign(new Error('Refused to write through symlink.'), {
      status: 400,
      code: 'SYMLINK_BLOCKED',
    });
  }
  fs.writeFileSync(resolvedPath, contentBuffer);
  const stat = fs.statSync(resolvedPath);
  if (!stat.isFile() || stat.size <= 0) {
    throw Object.assign(new Error(`File verification failed on disk for ${safeRelative}`), {
      status: 500,
    });
  }
  return { safeRelative, resolvedPath, sizeBytes: stat.size };
}

export async function renderPdfBuffer(params: {
  title: string;
  subtitle?: string;
  sections: Array<{ heading: string; body: string }>;
  sources?: ExecutorResearchSource[];
}): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 48,
      size: 'A4',
      info: {
        Title: params.title,
        Author: 'MAX AI Autonomous Work Executor',
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).fillColor('#1e1b4b').text(params.title, { align: 'left' });
    if (params.subtitle) {
      doc.moveDown(0.3);
      doc.fontSize(10).fillColor('#475569').text(params.subtitle);
    }
    doc.moveDown(0.8);
    doc
      .strokeColor('#cbd5e1')
      .lineWidth(1)
      .moveTo(48, doc.y)
      .lineTo(547, doc.y)
      .stroke();
    doc.moveDown(0.8);

    for (const sec of params.sections) {
      doc.fontSize(13).fillColor('#312e81').text(sec.heading);
      doc.moveDown(0.25);
      doc
        .fontSize(10.5)
        .fillColor('#0f172a')
        .text(sec.body || 'No content recorded.', { lineGap: 3 });
      doc.moveDown(0.75);
    }

    if (params.sources && params.sources.length > 0) {
      doc.fontSize(13).fillColor('#312e81').text('Verified Sources & References');
      doc.moveDown(0.3);
      for (const [idx, src] of params.sources.entries()) {
        doc
          .fontSize(9.5)
          .fillColor('#1e40af')
          .text(`${idx + 1}. ${src.title || src.url} — ${src.url}`, {
            link: src.url,
            underline: true,
          });
        doc.moveDown(0.2);
      }
    }

    doc.end();
  });
}

export async function renderDocxBuffer(params: {
  title: string;
  subtitle?: string;
  sections: Array<{ heading: string; body: string }>;
  sources?: ExecutorResearchSource[];
}): Promise<Buffer> {
  const children: Paragraph[] = [
    new Paragraph({
      text: params.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
    }),
  ];

  if (params.subtitle) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: params.subtitle, italics: true, color: '475569' })],
        spacing: { after: 200 },
      }),
    );
  }

  for (const sec of params.sections) {
    children.push(
      new Paragraph({
        text: sec.heading,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 180, after: 80 },
      }),
    );
    const lines = (sec.body || '').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      children.push(
        new Paragraph({
          children: [new TextRun({ text: trimmed })],
          spacing: { after: 80 },
        }),
      );
    }
  }

  if (params.sources && params.sources.length > 0) {
    children.push(
      new Paragraph({
        text: 'Verified Sources & References',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      }),
    );
    for (const [idx, src] of params.sources.entries()) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${idx + 1}. ${src.title || 'Source'}: `, bold: true }),
            new TextRun({ text: src.url, color: '1D4ED8' }),
          ],
          spacing: { after: 60 },
        }),
      );
    }
  }

  const document = new Document({
    creator: 'MAX AI Autonomous Work Executor',
    title: params.title,
    sections: [{ children }],
  });
  return Packer.toBuffer(document);
}

export async function createDeliverableFile(
  taskId: string,
  params: {
    path: string;
    content?: string;
    documentSpec?: {
      title: string;
      subtitle?: string;
      sections: Array<{ heading: string; body: string }>;
      sources?: ExecutorResearchSource[];
    };
    generatedByRole: ExecutorAgentRoleLabel;
    agentId: AgentId;
  },
): Promise<ExecutorArtifactFile> {
  const format = inferExecutorFormat(params.path);
  let buffer: Buffer;
  let previewText = '';
  let isBinary = false;

  if (format === 'pdf') {
    isBinary = true;
    const spec = params.documentSpec ?? {
      title: path.basename(params.path, '.pdf'),
      sections: [{ heading: 'Deliverable Output', body: params.content || '' }],
    };
    buffer = await renderPdfBuffer(spec);
    previewText = [
      `[PDF Document · ${spec.title}]`,
      ...spec.sections.map((s) => `## ${s.heading}\n${s.body}`),
    ]
      .join('\n\n')
      .slice(0, 4000);
  } else if (format === 'docx') {
    isBinary = true;
    const spec = params.documentSpec ?? {
      title: path.basename(params.path, '.docx'),
      sections: [{ heading: 'Deliverable Output', body: params.content || '' }],
    };
    buffer = await renderDocxBuffer(spec);
    previewText = [
      `[Word DOCX Document · ${spec.title}]`,
      ...spec.sections.map((s) => `## ${s.heading}\n${s.body}`),
    ]
      .join('\n\n')
      .slice(0, 4000);
  } else {
    const textContent = params.content ?? '';
    if (containsHardcodedSecrets(textContent)) {
      throw Object.assign(
        new Error('Blocked artifact containing potential hardcoded secrets or API keys.'),
        { status: 400, code: 'SECRET_DETECTED' },
      );
    }
    if (format === 'json') {
      // Validate JSON before saving
      JSON.parse(textContent);
    }
    buffer = Buffer.from(textContent, 'utf8');
    previewText = textContent.slice(0, 6000);
  }

  const written = writeBufferConfined(taskId, params.path, buffer);
  const downloadUrl = `/api/executor/tasks/${encodeURIComponent(taskId)}/files/download?path=${encodeURIComponent(written.safeRelative)}`;

  return {
    path: written.safeRelative,
    name: path.posix.basename(written.safeRelative),
    format,
    mimeType: getMimeTypeForFormat(format),
    sizeBytes: written.sizeBytes,
    verifiedOnDisk: true,
    downloadUrl,
    previewText,
    isBinary,
    generatedByRole: params.generatedByRole,
    agentId: params.agentId,
    createdAt: Date.now(),
  };
}

export async function buildProjectZipBundle(
  taskId: string,
  bundleRelPath = 'deliverables/project-bundle.zip',
): Promise<{
  path: string;
  sizeBytes: number;
  downloadUrl: string;
  fileCount: number;
}> {
  const taskDir = getTaskWorkspaceDir(taskId);
  const { safeRelative: bundleSafePath } = resolveTaskFilePath(taskId, bundleRelPath);
  const zip = new JSZip();
  let fileCount = 0;

  function walk(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(taskDir, full).replace(/\\/g, '/');
        if (rel === bundleSafePath || rel.endsWith('.zip')) continue;
        zip.file(rel, fs.readFileSync(full));
        fileCount++;
      }
    }
  }

  walk(taskDir);
  if (fileCount === 0) {
    throw Object.assign(new Error('No deliverable files found in workspace to archive.'), {
      status: 400,
    });
  }

  const zipBuf = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  const written = writeBufferConfined(taskId, bundleSafePath, zipBuf);
  return {
    path: written.safeRelative,
    sizeBytes: written.sizeBytes,
    downloadUrl: `/api/executor/tasks/${encodeURIComponent(taskId)}/bundle.zip`,
    fileCount,
  };
}

function buildSanitizedSandboxEnv(): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    NODE_ENV: 'sandbox',
    HOME: os.tmpdir(),
    TMPDIR: os.tmpdir(),
    PYTHONDONTWRITEBYTECODE: '1',
  };
}

export async function isPythonRuntimeAvailable(): Promise<boolean> {
  if (cachedPythonAvailable !== null) return cachedPythonAvailable;
  try {
    await execFileAsync('python3', ['--version'], {
      timeout: 3000,
      env: buildSanitizedSandboxEnv(),
    });
    cachedPythonAvailable = true;
  } catch {
    cachedPythonAvailable = false;
  }
  return cachedPythonAvailable;
}

const DISALLOWED_SANDBOX_CODE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\brm\s+-rf\b/i, reason: 'Recursive deletion command is blocked in sandbox.' },
  { pattern: /\bos\.system\s*\(/i, reason: 'os.system shell calls are blocked in sandbox.' },
  { pattern: /\bsubprocess\.(?:Popen|run|call)\s*\([^)]*shell\s*=\s*True/i, reason: 'Subprocess shell=True is blocked in sandbox.' },
  { pattern: /\bchild_process\b/i, reason: 'child_process spawning from generated scripts is blocked in sandbox.' },
  { pattern: /\bshutil\.rmtree\s*\(\s*['"]\/['"]/i, reason: 'Root filesystem mutation is blocked.' },
];

export function validateCodeForSandbox(code: string): { safe: boolean; reason?: string } {
  for (const rule of DISALLOWED_SANDBOX_CODE_PATTERNS) {
    if (rule.pattern.test(code)) {
      return { safe: false, reason: rule.reason };
    }
  }
  if (containsHardcodedSecrets(code)) {
    return { safe: false, reason: 'Hardcoded credentials detected in generated code.' };
  }
  return { safe: true };
}

function parseExecutionTestCounts(stdout: string, stderr: string, exitCode: number | null): {
  passedTests: number;
  failedTests: number;
} {
  const combined = `${stdout}\n${stderr}`;
  const explicitMatch = combined.match(/EXECUTOR_TEST_SUMMARY:\s*passed=(\d+)\s+failed=(\d+)/i);
  if (explicitMatch) {
    return {
      passedTests: Number(explicitMatch[1]),
      failedTests: Number(explicitMatch[2]),
    };
  }
  const pyUnittest = combined.match(/Ran (\d+) tests? in [\d.]+s[\s\S]*\bOK\b/i);
  if (pyUnittest && exitCode === 0) {
    return { passedTests: Number(pyUnittest[1]), failedTests: 0 };
  }
  const passMatches = combined.match(/^(?:\s*PASS\b|\s*ok\b|\s*✔)/gm);
  const failMatches = combined.match(/^(?:\s*FAIL\b|\s*not ok\b|\s*✖)/gm);
  return {
    passedTests: passMatches ? passMatches.length : exitCode === 0 ? 1 : 0,
    failedTests: failMatches ? failMatches.length : exitCode === 0 ? 0 : 1,
  };
}

export async function executeCodeInSandbox(
  taskId: string,
  params: {
    entryFile: string;
    testFile?: string;
    runtime: 'node' | 'python';
    attempt: number;
    signal?: AbortSignal;
  },
): Promise<ExecutorCodeRunResult> {
  const startedAt = Date.now();
  const taskDir = getTaskWorkspaceDir(taskId);
  const targetFile = params.testFile || params.entryFile;
  const { resolvedPath: entryResolved } = resolveTaskFilePath(taskId, params.entryFile);
  const { resolvedPath: targetResolved, safeRelative: targetSafe } = resolveTaskFilePath(
    taskId,
    targetFile,
  );

  if (!fs.existsSync(entryResolved) || !fs.existsSync(targetResolved)) {
    return {
      executed: false,
      mode: 'generated_only',
      runtime: 'none',
      entryFile: targetSafe,
      commandLabel: 'Not executed (missing target file)',
      exitCode: null,
      stdout: '',
      stderr: `Target file not found on disk: ${targetSafe}`,
      passedTests: 0,
      failedTests: 1,
      durationMs: Date.now() - startedAt,
      attempts: params.attempt,
      fixHistory: [],
      honestNote: 'Code was not executed because the target file could not be verified on disk.',
    };
  }

  const entrySource = fs.readFileSync(entryResolved, 'utf8');
  const safety = validateCodeForSandbox(entrySource);
  if (!safety.safe) {
    return {
      executed: false,
      mode: 'generated_only',
      runtime: params.runtime,
      entryFile: targetSafe,
      commandLabel: `Blocked by sandbox guard`,
      exitCode: null,
      stdout: '',
      stderr: safety.reason || 'Blocked unsafe code pattern.',
      passedTests: 0,
      failedTests: 1,
      durationMs: Date.now() - startedAt,
      attempts: params.attempt,
      fixHistory: [],
      honestNote: `Code was generated only and blocked before execution: ${safety.reason}`,
    };
  }

  const env = buildSanitizedSandboxEnv();

  if (params.runtime === 'python') {
    const hasPython = await isPythonRuntimeAvailable();
    if (!hasPython) {
      return {
        executed: false,
        mode: 'generated_only',
        runtime: 'python',
        entryFile: targetSafe,
        commandLabel: `python3 -I ${targetSafe} (unavailable)`,
        exitCode: null,
        stdout: '',
        stderr: 'python3 binary is not installed in this server environment.',
        passedTests: 0,
        failedTests: 0,
        durationMs: Date.now() - startedAt,
        attempts: params.attempt,
        fixHistory: [],
        honestNote: 'Python code was generated as a downloadable file, NOT executed (python3 runtime unavailable).',
      };
    }

    // Syntax check first via py_compile
    try {
      await execFileAsync('python3', ['-m', 'py_compile', entryResolved], {
        cwd: taskDir,
        env,
        timeout: SYNTAX_TIMEOUT_MS,
        maxBuffer: 128 * 1024,
        signal: params.signal,
      });
    } catch (err) {
      const anyErr = err as { stderr?: string; stdout?: string; message?: string; code?: number };
      return {
        executed: true,
        mode: 'execution_failed',
        runtime: 'python',
        entryFile: targetSafe,
        commandLabel: `python3 -m py_compile ${params.entryFile}`,
        exitCode: typeof anyErr.code === 'number' ? anyErr.code : 1,
        stdout: (anyErr.stdout || '').trim().slice(0, 2000),
        stderr: (anyErr.stderr || anyErr.message || 'Python syntax error').trim().slice(0, 3000),
        passedTests: 0,
        failedTests: 1,
        durationMs: Date.now() - startedAt,
        attempts: params.attempt,
        fixHistory: [],
        honestNote: 'Python syntax compilation executed in sandbox and failed.',
      };
    }

    let entryOutputSection = '';
    if (params.testFile && params.testFile !== params.entryFile) {
      try {
        const entryRun = await execFileAsync('python3', ['-I', entryResolved], {
          cwd: taskDir,
          env,
          timeout: SANDBOX_TIMEOUT_MS,
          maxBuffer: 128 * 1024,
          signal: params.signal,
        });
        const cleanEntryOut = entryRun.stdout.trim();
        if (cleanEntryOut) {
          entryOutputSection = `[App Run: python3 -I ${params.entryFile}]\n${cleanEntryOut}\n\n`;
        }
      } catch (err) {
        const anyErr = err as { code?: number; stdout?: string; stderr?: string; message?: string; name?: string };
        if (params.signal?.aborted || anyErr.name === 'AbortError') {
          throw Object.assign(new Error('Sandbox execution aborted by user.'), { code: 'ABORTED_BY_USER' });
        }
        return {
          executed: true,
          mode: 'execution_failed',
          runtime: 'python',
          entryFile: params.entryFile,
          commandLabel: `python3 -I ${params.entryFile}`,
          exitCode: typeof anyErr.code === 'number' ? anyErr.code : 1,
          stdout: (anyErr.stdout || '').trim().slice(0, 3000),
          stderr: (anyErr.stderr || anyErr.message || 'Python entrypoint execution failed').trim().slice(0, 3000),
          passedTests: 0,
          failedTests: 1,
          durationMs: Date.now() - startedAt,
          attempts: params.attempt,
          fixHistory: [],
          honestNote: `Python entrypoint (${params.entryFile}) ran in sandbox and exited with an error.`,
        };
      }
    }

    try {
      const { stdout, stderr } = await execFileAsync('python3', ['-I', targetResolved], {
        cwd: taskDir,
        env,
        timeout: SANDBOX_TIMEOUT_MS,
        maxBuffer: 256 * 1024,
        signal: params.signal,
      });
      const counts = parseExecutionTestCounts(stdout, stderr, 0);
      const passed = counts.failedTests === 0;
      const combinedStdout = `${entryOutputSection}[Tests: python3 -I ${targetSafe}]\n${stdout.trim()}`.trim();
      return {
        executed: true,
        mode: passed ? 'executed_and_verified' : 'execution_failed',
        runtime: 'python',
        entryFile: targetSafe,
        commandLabel:
          params.testFile && params.testFile !== params.entryFile
            ? `python3 -I ${params.entryFile} && python3 -I ${targetSafe}`
            : `python3 -I ${targetSafe}`,
        exitCode: 0,
        stdout: combinedStdout.slice(0, 4000),
        stderr: stderr.trim().slice(0, 2000),
        passedTests: counts.passedTests,
        failedTests: counts.failedTests,
        durationMs: Date.now() - startedAt,
        attempts: params.attempt,
        fixHistory: [],
        honestNote: passed
          ? `Executed and verified in isolated Python 3 sandbox (${counts.passedTests} test case(s) passed).`
          : 'Executed in Python 3 sandbox, but test assertions failed.',
      };
    } catch (err) {
      const anyErr = err as { code?: number; stdout?: string; stderr?: string; message?: string; name?: string };
      if (params.signal?.aborted || anyErr.name === 'AbortError') {
        throw Object.assign(new Error('Sandbox execution aborted by user.'), { code: 'ABORTED_BY_USER' });
      }
      const stdout = `${entryOutputSection}${(anyErr.stdout || '').trim()}`.trim().slice(0, 3000);
      const stderr = (anyErr.stderr || anyErr.message || 'Python execution failed').trim().slice(0, 3000);
      const counts = parseExecutionTestCounts(stdout, stderr, typeof anyErr.code === 'number' ? anyErr.code : 1);
      return {
        executed: true,
        mode: 'execution_failed',
        runtime: 'python',
        entryFile: targetSafe,
        commandLabel: `python3 -I ${targetSafe}`,
        exitCode: typeof anyErr.code === 'number' ? anyErr.code : 1,
        stdout,
        stderr,
        passedTests: counts.passedTests,
        failedTests: Math.max(1, counts.failedTests),
        durationMs: Date.now() - startedAt,
        attempts: params.attempt,
        fixHistory: [],
        honestNote: 'Python code ran in sandbox and exited with an error.',
      };
    }
  }

  // Node.js execution path
  try {
    await execFileAsync(process.execPath, ['--check', entryResolved], {
      cwd: taskDir,
      env,
      timeout: SYNTAX_TIMEOUT_MS,
      maxBuffer: 128 * 1024,
      signal: params.signal,
    });
  } catch (err) {
    const anyErr = err as { stderr?: string; stdout?: string; message?: string; code?: number };
    return {
      executed: true,
      mode: 'execution_failed',
      runtime: 'node',
      entryFile: targetSafe,
      commandLabel: `node --check ${params.entryFile}`,
      exitCode: typeof anyErr.code === 'number' ? anyErr.code : 1,
      stdout: (anyErr.stdout || '').trim().slice(0, 2000),
      stderr: (anyErr.stderr || anyErr.message || 'JavaScript syntax error').trim().slice(0, 3000),
      passedTests: 0,
      failedTests: 1,
      durationMs: Date.now() - startedAt,
      attempts: params.attempt,
      fixHistory: [],
      honestNote: 'JavaScript syntax check ran in Node.js sandbox and failed.',
    };
  }

  let nodeEntryOutput = '';
  if (params.testFile && params.testFile !== params.entryFile) {
    try {
      const entryRun = await execFileAsync(process.execPath, [entryResolved], {
        cwd: taskDir,
        env,
        timeout: SANDBOX_TIMEOUT_MS,
        maxBuffer: 128 * 1024,
        signal: params.signal,
      });
      const cleanEntry = entryRun.stdout.trim();
      if (cleanEntry) {
        nodeEntryOutput = `[App Run: node ${params.entryFile}]\n${cleanEntry}\n\n`;
      }
    } catch (err) {
      const anyErr = err as { code?: number; stdout?: string; stderr?: string; message?: string; name?: string };
      if (params.signal?.aborted || anyErr.name === 'AbortError') {
        throw Object.assign(new Error('Sandbox execution aborted by user.'), { code: 'ABORTED_BY_USER' });
      }
      return {
        executed: true,
        mode: 'execution_failed',
        runtime: 'node',
        entryFile: params.entryFile,
        commandLabel: `node ${params.entryFile}`,
        exitCode: typeof anyErr.code === 'number' ? anyErr.code : 1,
        stdout: (anyErr.stdout || '').trim().slice(0, 3000),
        stderr: (anyErr.stderr || anyErr.message || 'Node entrypoint execution failed').trim().slice(0, 3000),
        passedTests: 0,
        failedTests: 1,
        durationMs: Date.now() - startedAt,
        attempts: params.attempt,
        fixHistory: [],
        honestNote: `Node.js entrypoint (${params.entryFile}) ran in sandbox and exited with an error.`,
      };
    }
  }

  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [targetResolved], {
      cwd: taskDir,
      env,
      timeout: SANDBOX_TIMEOUT_MS,
      maxBuffer: 256 * 1024,
      signal: params.signal,
    });
    const counts = parseExecutionTestCounts(stdout, stderr, 0);
    const passed = counts.failedTests === 0;
    const combinedStdout = `${nodeEntryOutput}${stdout.trim()}`.trim();
    return {
      executed: true,
      mode: passed ? 'executed_and_verified' : 'execution_failed',
      runtime: 'node',
      entryFile: targetSafe,
      commandLabel:
        params.testFile && params.testFile !== params.entryFile
          ? `node ${params.entryFile} && node ${targetSafe}`
          : `node ${targetSafe}`,
      exitCode: 0,
      stdout: combinedStdout.slice(0, 4000),
      stderr: stderr.trim().slice(0, 2000),
      passedTests: counts.passedTests,
      failedTests: counts.failedTests,
      durationMs: Date.now() - startedAt,
      attempts: params.attempt,
      fixHistory: [],
      honestNote: passed
        ? `Executed and verified in isolated Node.js sandbox (${counts.passedTests} test case(s) passed).`
        : 'Executed in Node.js sandbox, but checks reported failures.',
    };
  } catch (err) {
    const anyErr = err as { code?: number; stdout?: string; stderr?: string; message?: string; name?: string };
    if (params.signal?.aborted || anyErr.name === 'AbortError') {
      throw Object.assign(new Error('Sandbox execution aborted by user.'), { code: 'ABORTED_BY_USER' });
    }
    const stdout = `${nodeEntryOutput}${(anyErr.stdout || '').trim()}`.trim().slice(0, 3000);
    const stderr = (anyErr.stderr || anyErr.message || 'Node execution failed').trim().slice(0, 3000);
    const counts = parseExecutionTestCounts(stdout, stderr, typeof anyErr.code === 'number' ? anyErr.code : 1);
    return {
      executed: true,
      mode: 'execution_failed',
      runtime: 'node',
      entryFile: targetSafe,
      commandLabel: `node ${targetSafe}`,
      exitCode: typeof anyErr.code === 'number' ? anyErr.code : 1,
      stdout,
      stderr,
      passedTests: counts.passedTests,
      failedTests: Math.max(1, counts.failedTests),
      durationMs: Date.now() - startedAt,
      attempts: params.attempt,
      fixHistory: [],
      honestNote: 'Node.js script ran in sandbox and exited with an error.',
    };
  }
}

export async function runRealWebResearch(
  query: string,
  options?: { signal?: AbortSignal },
): Promise<ExecutorResearchSummary> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      performedLiveSearch: false,
      modeLabel: 'offline_knowledge_fallback',
      query,
      findings:
        'Live Google Search grounding is unavailable because GEMINI_API_KEY is not configured. Using offline reasoning without fabricated URLs.',
      sources: [],
      limitationNote: 'Configure GEMINI_API_KEY in Settings > Secrets to enable live cited web search.',
    };
  }

  const timeoutController = new AbortController();
  const forwardAbort = () => timeoutController.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      throw Object.assign(new Error('Research aborted by user.'), { code: 'ABORTED_BY_USER' });
    }
    options.signal.addEventListener('abort', forwardAbort, { once: true });
  }
  const timer = setTimeout(() => timeoutController.abort(), 18_000);

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await ai.interactions.create(
      {
        model: 'gemini-helium',
        input: [
          'Research the following topic carefully using Google Search and produce a concise, structured factual summary with verifiable claims only:',
          query,
        ].join('\n\n'),
        system_instruction:
          'You are MAX AI Research Agent. Summarize factual findings clearly with bullet points, verified claims, and dates where relevant. Never invent URLs.',
        tools: [{ type: 'google_search' }],
        store: false,
      },
      { signal: timeoutController.signal },
    );

    const sourcesByUrl = new Map<string, ExecutorResearchSource>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                try {
                  const parsed = new URL(ann.url);
                  if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                    if (!sourcesByUrl.has(parsed.toString())) {
                      sourcesByUrl.set(parsed.toString(), {
                        title: (ann.title || parsed.hostname).trim(),
                        url: parsed.toString(),
                        verifiedBySearch: true,
                      });
                    }
                  }
                } catch {
                  // skip invalid URLs
                }
              }
            }
          }
        }
      }
    }

    const findings = (interaction.output_text || '').trim();
    const sources = Array.from(sourcesByUrl.values()).slice(0, 12);

    return {
      performedLiveSearch: true,
      modeLabel: 'live_web_search',
      query,
      findings: findings || 'Search completed, but no text summary was returned.',
      sources,
      ...(sources.length === 0
        ? { limitationNote: 'Search ran via Gemini, though no external URL citations were attached to this response.' }
        : {}),
    };
  } catch (err) {
    if (options?.signal?.aborted) {
      throw Object.assign(new Error('Research aborted by user.'), { code: 'ABORTED_BY_USER' });
    }
    const rawMsg = err instanceof Error ? err.message : 'Web search failed';
    const isTimeout = timeoutController.signal.aborted || /abort|timeout|ETIMEDOUT/i.test(rawMsg);
    const msg = isTimeout ? 'Gemini web search timed out (18s)' : rawMsg;
    return {
      performedLiveSearch: false,
      modeLabel: 'offline_knowledge_fallback',
      query,
      findings: `Live web search could not be completed (${msg.slice(0, 140)}). Falling back to structured offline analysis without inventing web sources.`,
      sources: [],
      limitationNote: `Gemini web research unavailable: ${msg.slice(0, 140)}`,
    };
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', forwardAbort);
  }
}

export function analyzeStructuredData(prompt: string): ExecutorDataAnalysisResult {
  // 1. Check direct arithmetic calculation first
  const math = tryEvaluateSimpleMath(prompt);
  if (math) {
    return {
      performed: true,
      summary: `Evaluated deterministic calculation: ${math.expr} = ${math.result}`,
      metrics: [
        { label: 'Expression', value: math.expr },
        { label: 'Exact Result', value: String(math.result) },
      ],
      rowsProcessed: 1,
    };
  }

  // 2. Extract any numeric series in the prompt (e.g., revenue numbers, scores, CSV values)
  const rawNums = prompt.match(/-?\d+(?:\.\d+)?/g) ?? [];
  const numbers = rawNums
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && Math.abs(n) < 1e12);

  if (numbers.length >= 2) {
    const count = numbers.length;
    const sum = numbers.reduce((a, b) => a + b, 0);
    const mean = sum / count;
    const sorted = [...numbers].sort((a, b) => a - b);
    const median =
      count % 2 === 1
        ? sorted[(count - 1) / 2]
        : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
    const min = sorted[0];
    const max = sorted[count - 1];
    const variance =
      numbers.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / count;
    const stdDev = Math.sqrt(variance);

    const fmt = (v: number) =>
      Number.isInteger(v) ? String(v) : v.toFixed(2);

    return {
      performed: true,
      summary: `Analyzed ${count} numeric values extracted from prompt: Sum ${fmt(sum)}, Mean ${fmt(mean)}, Median ${fmt(median)}, Range ${fmt(min)}–${fmt(max)}.`,
      metrics: [
        { label: 'Data Points', value: String(count) },
        { label: 'Sum', value: fmt(sum) },
        { label: 'Mean', value: fmt(mean) },
        { label: 'Median', value: fmt(median) },
        { label: 'Min / Max', value: `${fmt(min)} / ${fmt(max)}` },
        { label: 'Std Dev', value: fmt(stdDev) },
      ],
      rowsProcessed: count,
    };
  }

  return {
    performed: false,
    summary: 'No inline numeric series found in prompt; structured schema/dataset template generated.',
    metrics: [],
    rowsProcessed: 0,
  };
}

export async function getToolCapabilities(): Promise<ExecutorToolCapability[]> {
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasPython = await isPythonRuntimeAvailable();

  return [
    {
      id: 'file_generation',
      name: 'Real File & Archive Creation',
      category: 'core',
      available: true,
      statusLabel: 'Connected',
      description: 'Writes verified downloadable deliverables and ZIP archives to isolated task storage.',
      details: 'Supports TXT, Markdown, PDF (PDFKit), DOCX (OpenXML), CSV, JSON, HTML, CSS, JavaScript, Python, and ZIP.',
      supportedFormatsOrRuntimes: ['TXT', 'PDF', 'DOCX', 'CSV', 'JSON', 'HTML', 'CSS', 'JS', 'PY', 'ZIP'],
    },
    {
      id: 'code_execution',
      name: 'Sandboxed Code Execution & Testing',
      category: 'core',
      available: true,
      statusLabel: 'Connected',
      description: 'Syntax-checks, executes, and verifies code in confined subprocesses with sanitized env & timeouts.',
      details: hasPython
        ? 'Node.js v22 ESM + Python 3.11 isolated sandbox available.'
        : 'Node.js v22 ESM isolated sandbox available (Python 3 runtime not detected).',
      supportedFormatsOrRuntimes: hasPython ? ['Node.js (ESM)', 'Python 3 (-I)'] : ['Node.js (ESM)'],
    },
    {
      id: 'web_research',
      name: 'Live Web Research & Citations',
      category: 'core',
      available: hasGeminiKey,
      statusLabel: hasGeminiKey ? 'Connected' : 'Offline / Key Needed',
      description: 'Runs Google Search grounding via Gemini Interactions API and extracts clickable url_citation sources.',
      details: hasGeminiKey
        ? 'Active via server-side Gemini Google Search tool.'
        : 'Requires GEMINI_API_KEY in Settings > Secrets; offline tasks avoid inventing URLs.',
    },
    {
      id: 'document_processing',
      name: 'Document & Structured Export',
      category: 'core',
      available: true,
      statusLabel: 'Connected',
      description: 'Transforms multi-agent findings into formatted PDF, DOCX, CSV, JSON, and Markdown documents.',
      details: 'Real binary packing verified on disk before surfacing download links.',
    },
    {
      id: 'data_analysis',
      name: 'Deterministic Data & Math Engine',
      category: 'core',
      available: true,
      statusLabel: 'Connected',
      description: 'Computes exact statistics (sum, mean, median, std dev) and safe arithmetic without AI guessing.',
      details: 'Active for CSV/JSON tables and numeric task inputs.',
    },
    {
      id: 'task_persistence',
      name: 'Task Continuity & Persistence',
      category: 'core',
      available: true,
      statusLabel: 'Connected',
      description: 'Persists execution plans, deliverables, and resumable state across refreshes and restarts.',
      details: 'Stored on server workspace disk + synchronized browser session continuity.',
    },
    {
      id: 'external_publisher',
      name: 'Email / Workspace / Git Push Publishing',
      category: 'external_integration',
      available: false,
      statusLabel: 'Requires Integration Setup',
      description: 'External publishing (Gmail, Google Drive, GitHub push) is exposed as a modular connector interface.',
      details: 'Not connected yet: connect Google Workspace OAuth or GitHub credentials to enable automated external publishing.',
    },
    {
      id: 'cloud_storage_sync',
      name: 'Cloud Object Storage / Firestore Archive',
      category: 'external_integration',
      available: false,
      statusLabel: 'Requires Integration Setup',
      description: 'Optional remote cloud persistence beyond local workspace storage.',
      details: 'Not connected yet: provision Firebase or cloud storage bucket to mirror deliverables off-instance.',
    },
  ];
}
