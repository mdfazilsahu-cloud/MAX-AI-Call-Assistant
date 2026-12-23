import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { AgentId } from '../src/types/robot.ts';
import type {
  NexusFileCategory,
  NexusProjectFile,
  NexusTestRun,
} from '../src/types/nexus.ts';

const execFileAsync = promisify(execFile);

const MAX_FILE_BYTES = 256 * 1024;
const MAX_FILES_PER_PROJECT = 60;
const SYNTAX_TIMEOUT_MS = 6_000;
const TEST_TIMEOUT_MS = 12_000;

export function getNexusWorkspaceRoot(): string {
  const configured = (process.env.NEXUS_WORKSPACE_DIR || '').trim();
  const base = configured
    ? path.resolve(configured)
    : path.join(os.tmpdir(), 'max-ai-nexus-workspaces');
  fs.mkdirSync(base, { recursive: true });
  return fs.realpathSync(base);
}

export function isValidProjectId(projectId: unknown): projectId is string {
  return (
    typeof projectId === 'string' &&
    /^[a-zA-Z0-9_-]{4,64}$/.test(projectId)
  );
}

export function getProjectWorkspaceDir(projectId: string): string {
  if (!isValidProjectId(projectId)) {
    throw Object.assign(new Error('Invalid NEXUS project ID.'), {
      status: 400,
      code: 'INVALID_PROJECT_ID',
    });
  }
  const root = getNexusWorkspaceRoot();
  const dir = path.resolve(root, projectId);
  if (!dir.startsWith(root + path.sep)) {
    throw Object.assign(new Error('Project workspace path outside root.'), {
      status: 400,
      code: 'INVALID_WORKSPACE_PATH',
    });
  }
  fs.mkdirSync(dir, { recursive: true });
  return fs.realpathSync(dir);
}

export function normalizeRelativePath(rawPath: string): string {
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
    throw Object.assign(
      new Error('Path traversal segments are not allowed in workspace file paths.'),
      {
        status: 400,
        code: 'PATH_TRAVERSAL_BLOCKED',
      },
    );
  }
  const normalized = segments.join('/');
  if (!/^[a-zA-Z0-9._/-]+$/.test(normalized)) {
    throw Object.assign(
      new Error('File path contains unsupported characters.'),
      {
        status: 400,
        code: 'INVALID_FILE_PATH',
      },
    );
  }
  return normalized;
}

export function resolveConfinedWorkspacePath(
  projectDir: string,
  relativePath: string,
): { safeRelative: string; resolvedPath: string } {
  const safeRelative = normalizeRelativePath(relativePath);
  const baseDir = fs.realpathSync(path.resolve(projectDir));
  const resolvedPath = path.resolve(baseDir, safeRelative);
  if (!resolvedPath.startsWith(baseDir + path.sep)) {
    throw Object.assign(new Error('Resolved path escapes project workspace.'), {
      status: 400,
      code: 'PATH_TRAVERSAL_BLOCKED',
    });
  }
  return { safeRelative, resolvedPath };
}

export function inferFileCategory(filePath: string): NexusFileCategory {
  const lower = filePath.toLowerCase();
  if (lower.startsWith('frontend/') || lower.endsWith('.html') || lower.endsWith('.css')) {
    return 'frontend';
  }
  if (lower.startsWith('database/') || lower.endsWith('.sql')) {
    return 'database';
  }
  if (lower.includes('routes') || lower.includes('api/')) {
    return 'api';
  }
  if (lower.startsWith('backend/') || lower.includes('server')) {
    return 'backend';
  }
  if (lower.startsWith('tests/') || lower.includes('.test.')) {
    return 'test';
  }
  if (lower.endsWith('.md')) {
    return 'docs';
  }
  return 'config';
}

export function inferFileLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.ts':
    case '.tsx':
      return 'typescript';
    case '.js':
    case '.mjs':
    case '.cjs':
      return 'javascript';
    case '.html':
      return 'html';
    case '.css':
      return 'css';
    case '.sql':
      return 'sql';
    case '.json':
      return 'json';
    case '.md':
      return 'markdown';
    default:
      return 'text';
  }
}

export function containsHardcodedSecrets(content: string): boolean {
  return (
    /\bAIza[0-9A-Za-z_-]{20,}\b/.test(content) ||
    /\bsk-(?:proj-|ant-)?[0-9A-Za-z_-]{20,}\b/.test(content) ||
    /\bghp_[0-9A-Za-z]{20,}\b/.test(content)
  );
}

export function writeWorkspaceFile(
  projectId: string,
  relativePath: string,
  content: string,
  generatedBy: AgentId | 'user' = 'coder',
): NexusProjectFile {
  if (typeof content !== 'string') {
    throw Object.assign(new Error('File content must be a string.'), { status: 400 });
  }
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > MAX_FILE_BYTES) {
    throw Object.assign(
      new Error(`File exceeds maximum size of ${MAX_FILE_BYTES} bytes.`),
      { status: 400 },
    );
  }
  if (containsHardcodedSecrets(content)) {
    throw Object.assign(
      new Error('Refused to write file containing potential hardcoded API credentials.'),
      { status: 400, code: 'SECRET_DETECTED' },
    );
  }

  const projectDir = getProjectWorkspaceDir(projectId);
  const existing = listWorkspaceFiles(projectId);
  const { safeRelative, resolvedPath } = resolveConfinedWorkspacePath(
    projectDir,
    relativePath,
  );
  if (
    existing.length >= MAX_FILES_PER_PROJECT &&
    !existing.some((f) => f.path === safeRelative)
  ) {
    throw Object.assign(
      new Error(`Workspace file limit (${MAX_FILES_PER_PROJECT}) reached.`),
      { status: 400 },
    );
  }

  const parentDir = path.dirname(resolvedPath);
  fs.mkdirSync(parentDir, { recursive: true });
  if (fs.existsSync(resolvedPath) && fs.lstatSync(resolvedPath).isSymbolicLink()) {
    throw Object.assign(new Error('Refused to write through a symlink.'), {
      status: 400,
      code: 'SYMLINK_BLOCKED',
    });
  }
  fs.writeFileSync(resolvedPath, content, 'utf8');

  return {
    path: safeRelative,
    category: inferFileCategory(safeRelative),
    language: inferFileLanguage(safeRelative),
    content,
    size: bytes,
    updatedAt: Date.now(),
    generatedBy,
  };
}

export function deleteWorkspaceFile(projectId: string, relativePath: string): boolean {
  const projectDir = getProjectWorkspaceDir(projectId);
  const { resolvedPath } = resolveConfinedWorkspacePath(projectDir, relativePath);
  if (!fs.existsSync(resolvedPath)) {
    return false;
  }
  const stat = fs.lstatSync(resolvedPath);
  if (stat.isSymbolicLink() || stat.isDirectory()) {
    throw Object.assign(new Error('Cannot delete directories or symlinks.'), {
      status: 400,
    });
  }
  fs.unlinkSync(resolvedPath);
  return true;
}

export function listWorkspaceFiles(
  projectId: string,
  metaMap?: Map<string, { generatedBy: AgentId | 'user'; updatedAt: number }>,
): NexusProjectFile[] {
  const projectDir = getProjectWorkspaceDir(projectId);
  const results: NexusProjectFile[] = [];

  function walk(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(projectDir, full).replace(/\\/g, '/');
        const content = fs.readFileSync(full, 'utf8');
        const stat = fs.statSync(full);
        const meta = metaMap?.get(rel);
        results.push({
          path: rel,
          category: inferFileCategory(rel),
          language: inferFileLanguage(rel),
          content,
          size: Buffer.byteLength(content, 'utf8'),
          updatedAt: meta?.updatedAt ?? stat.mtimeMs,
          generatedBy: meta?.generatedBy ?? 'coder',
        });
      }
    }
  }

  walk(projectDir);
  results.sort((a, b) => a.path.localeCompare(b.path));
  return results;
}

export function removeProjectWorkspace(projectId: string): void {
  if (!isValidProjectId(projectId)) return;
  const root = getNexusWorkspaceRoot();
  const dir = path.resolve(root, projectId);
  if (!dir.startsWith(root + path.sep)) return;
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function buildSanitizedChildEnv(): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    NODE_ENV: 'test',
    HOME: os.tmpdir(),
    TMPDIR: os.tmpdir(),
  };
}

function parseTestOutputCounts(stdout: string, stderr: string, exitCode: number | null): {
  passedCount: number;
  failedCount: number;
} {
  const combined = `${stdout}\n${stderr}`;
  // Match explicit summary like "Passed: 4, Failed: 0" or "NEXUS_TEST_SUMMARY: passed=4 failed=0"
  const summaryMatch = combined.match(/NEXUS_TEST_SUMMARY:\s*passed=(\d+)\s+failed=(\d+)/i);
  if (summaryMatch) {
    return {
      passedCount: Number(summaryMatch[1]),
      failedCount: Number(summaryMatch[2]),
    };
  }
  const passMatches = combined.match(/^(?:\s*PASS\b|\s*ok\b|\s*✔)/gm);
  const failMatches = combined.match(/^(?:\s*FAIL\b|\s*not ok\b|\s*✖)/gm);
  const passedCount = passMatches ? passMatches.length : exitCode === 0 ? 1 : 0;
  const failedCount = failMatches ? failMatches.length : exitCode === 0 ? 0 : 1;
  return { passedCount, failedCount };
}

export async function verifyAndTestWorkspace(
  projectId: string,
  attempt: number,
  signal?: AbortSignal,
): Promise<{
  testRun: NexusTestRun;
  integrationIssues: string[];
}> {
  const startedAt = Date.now();
  const projectDir = getProjectWorkspaceDir(projectId);
  const files = listWorkspaceFiles(projectId);
  const syntaxErrors: string[] = [];
  const integrationIssues: string[] = [];
  const childEnv = buildSanitizedChildEnv();

  // 1. Validate integration completeness across frontend, backend, database, tests, docs
  const hasFrontend = files.some((f) => f.category === 'frontend');
  const hasBackend = files.some((f) => f.category === 'backend' || f.category === 'api');
  const hasDatabase = files.some((f) => f.category === 'database');
  const testFiles = files.filter(
    (f) =>
      f.category === 'test' &&
      (f.path.endsWith('.mjs') || f.path.endsWith('.js')),
  );
  const pkgFile = files.find((f) => f.path === 'package.json');

  if (!hasFrontend) integrationIssues.push('Missing frontend module files (frontend/*).');
  if (!hasBackend) integrationIssues.push('Missing backend API server files (backend/*).');
  if (!hasDatabase) integrationIssues.push('Missing database schema/store files (database/*).');
  if (testFiles.length === 0) integrationIssues.push('Missing runnable test file (tests/*.mjs).');

  if (!pkgFile) {
    integrationIssues.push('Missing package.json manifest.');
  } else {
    try {
      JSON.parse(pkgFile.content);
    } catch (err) {
      syntaxErrors.push(
        `package.json: Invalid JSON (${err instanceof Error ? err.message : 'parse error'})`,
      );
    }
  }

  // 2. Run real `node --check` on every generated JS/MJS file
  const jsFiles = files.filter(
    (f) => f.path.endsWith('.js') || f.path.endsWith('.mjs') || f.path.endsWith('.cjs'),
  );
  for (const file of jsFiles) {
    if (signal?.aborted) {
      throw Object.assign(new Error('Verification aborted by user.'), {
        code: 'ABORTED_BY_USER',
      });
    }
    const { resolvedPath } = resolveConfinedWorkspacePath(projectDir, file.path);
    try {
      await execFileAsync(process.execPath, ['--check', resolvedPath], {
        cwd: projectDir,
        env: childEnv,
        timeout: SYNTAX_TIMEOUT_MS,
        maxBuffer: 128 * 1024,
        signal,
      });
    } catch (err) {
      const anyErr = err as { stderr?: string; stdout?: string; message?: string };
      const detail = (anyErr.stderr || anyErr.stdout || anyErr.message || 'Syntax error').trim();
      syntaxErrors.push(`${file.path}: ${detail.slice(0, 400)}`);
    }
  }

  // 3. Run real test suite if syntax checks & test entry exist
  const primaryTestFile =
    testFiles.find((f) => f.path === 'tests/project.test.mjs') || testFiles[0];

  if (!primaryTestFile || syntaxErrors.length > 0) {
    const durationMs = Date.now() - startedAt;
    return {
      integrationIssues,
      testRun: {
        id: `test-${attempt}-${Date.now()}`,
        attempt,
        command: primaryTestFile ? `node ${primaryTestFile.path}` : 'node tests/project.test.mjs',
        exitCode: syntaxErrors.length > 0 ? 1 : null,
        passedCount: 0,
        failedCount: Math.max(1, syntaxErrors.length + integrationIssues.length),
        syntaxErrors,
        stdout: '',
        stderr:
          syntaxErrors.length > 0
            ? syntaxErrors.join('\n')
            : integrationIssues.join('\n'),
        passed: false,
        durationMs,
        timestamp: Date.now(),
      },
    };
  }

  const { resolvedPath: resolvedTestPath } = resolveConfinedWorkspacePath(
    projectDir,
    primaryTestFile.path,
  );
  const commandLabel = `node ${primaryTestFile.path}`;

  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [resolvedTestPath],
      {
        cwd: projectDir,
        env: childEnv,
        timeout: TEST_TIMEOUT_MS,
        maxBuffer: 256 * 1024,
        signal,
      },
    );
    const counts = parseTestOutputCounts(stdout, stderr, 0);
    const passed =
      counts.failedCount === 0 &&
      counts.passedCount > 0 &&
      syntaxErrors.length === 0 &&
      integrationIssues.length === 0;
    return {
      integrationIssues,
      testRun: {
        id: `test-${attempt}-${Date.now()}`,
        attempt,
        command: commandLabel,
        exitCode: 0,
        passedCount: counts.passedCount,
        failedCount: counts.failedCount,
        syntaxErrors,
        stdout: stdout.trim().slice(0, 4000),
        stderr: stderr.trim().slice(0, 2000),
        passed,
        durationMs: Date.now() - startedAt,
        timestamp: Date.now(),
      },
    };
  } catch (err) {
    const anyErr = err as {
      code?: number | string;
      stdout?: string;
      stderr?: string;
      message?: string;
      name?: string;
    };
    if (signal?.aborted || anyErr.name === 'AbortError') {
      throw Object.assign(new Error('Test execution aborted by user.'), {
        code: 'ABORTED_BY_USER',
      });
    }
    const stdout = (anyErr.stdout || '').trim().slice(0, 4000);
    const stderr = (anyErr.stderr || anyErr.message || 'Test process failed').trim().slice(0, 3000);
    const exitCode = typeof anyErr.code === 'number' ? anyErr.code : 1;
    const counts = parseTestOutputCounts(stdout, stderr, exitCode);
    return {
      integrationIssues,
      testRun: {
        id: `test-${attempt}-${Date.now()}`,
        attempt,
        command: commandLabel,
        exitCode,
        passedCount: counts.passedCount,
        failedCount: Math.max(1, counts.failedCount),
        syntaxErrors,
        stdout,
        stderr,
        passed: false,
        durationMs: Date.now() - startedAt,
        timestamp: Date.now(),
      },
    };
  }
}
