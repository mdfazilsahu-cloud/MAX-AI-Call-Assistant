import type {
  AppValidationResult,
  GeneratedAppFiles,
  SavedGeneratedApp,
} from '../types/appCreator';

export const APP_CREATOR_STORAGE_KEY = 'max_app_creator_library_v1';

export const APP_CREATOR_EXAMPLES: Array<{ label: string; prompt: string }> = [
  {
    label: 'Calculator',
    prompt:
      'Build a sleek dark-themed scientific & basic calculator app with keyboard support, calculation history, clear/backspace buttons, and responsive mobile buttons.',
  },
  {
    label: 'To-Do App',
    prompt:
      'Create a modern To-Do list app with priority tags (High/Medium/Low), filters (All/Active/Completed), completion progress bar, localStorage saving, and delete buttons.',
  },
  {
    label: 'Notes App',
    prompt:
      'Create a quick Notes app with search, pin to top, note color accent selector, instant editing, character count, and localStorage persistence.',
  },
  {
    label: 'Quiz App',
    prompt:
      'Build an interactive 6-question general tech quiz app with instant right/wrong feedback, score counter, progress bar, explanations, and a restart button.',
  },
  {
    label: 'Expense Tracker',
    prompt:
      'Build a personal Expense Tracker with income and expense entries, category filter, balance summary cards, delete option, simple bar chart using CSS/SVG, and localStorage saving.',
  },
  {
    label: 'Portfolio',
    prompt:
      'Create a futuristic developer portfolio landing page with hero section, skills grid, 3 project cards with filter tabs, and a working contact form preview.',
  },
  {
    label: 'Weather UI',
    prompt:
      'Create a clean Weather Dashboard UI with city search, current conditions card, 5-day forecast strip, and unit toggle (°C/°F) using clearly labeled demo sample data.',
  },
];

export const APP_CREATOR_EDIT_EXAMPLES: string[] = [
  'Change the theme to dark purple and neon blue',
  'Make it more mobile responsive with bigger buttons',
  'Add a score or progress counter at the top',
  'Add a reset/clear all button with confirmation',
  'Add a demo login screen before showing the main app',
];

function stripHtmlDocumentWrappers(rawHtml: string): string {
  const trimmed = rawHtml.trim();
  const bodyMatch = trimmed.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    return bodyMatch[1].trim();
  }
  return trimmed
    .replace(/<!doctype[^>]*>/gi, '')
    .replace(/<\/?(html|head|body)[^>]*>/gi, '')
    .replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta[^>]*>/gi, '')
    .trim();
}

function checkJsBalance(js: string): string | null {
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < js.length; i += 1) {
    const ch = js[i];
    const next = js[i + 1];
    const prev = js[i - 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '`' && prev !== '\\') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }

    if (ch === '{') brace += 1;
    else if (ch === '}') brace -= 1;
    else if (ch === '(') paren += 1;
    else if (ch === ')') paren -= 1;
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket -= 1;

    if (brace < 0) return 'Unexpected closing curly brace "}" in JavaScript.';
    if (paren < 0) return 'Unexpected closing parenthesis ")" in JavaScript.';
    if (bracket < 0) return 'Unexpected closing square bracket "]" in JavaScript.';
  }

  if (brace !== 0) return `Unclosed curly brace "{" (${brace} missing "}") in JavaScript.`;
  if (paren !== 0) return `Unclosed parenthesis "(" (${paren} missing ")") in JavaScript.`;
  if (bracket !== 0) return `Unclosed square bracket "[" (${bracket} missing "]") in JavaScript.`;
  return null;
}

export function validateGeneratedAppFiles(files: GeneratedAppFiles): AppValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const backendNotes: string[] = [];

  const html = (files.html || '').trim();
  const css = (files.css || '').trim();
  const js = (files.js || '').trim();

  if (!html) {
    errors.push('Generated HTML markup is empty.');
  } else if (!/<[a-z][\s\S]*>/i.test(html)) {
    errors.push('Generated HTML does not contain valid HTML elements.');
  }

  if (html.length > 150_000 || css.length > 100_000 || js.length > 150_000) {
    errors.push('Generated source code exceeds maximum safe preview size.');
  }

  // Block accidental secret exposure or Node server references
  const combined = `${html}\n${css}\n${js}`;
  if (/AIza[0-9A-Za-z_-]{20,}|GEMINI_API_KEY|process\.env/i.test(combined)) {
    errors.push('Generated code referenced an API key or server environment variable and was blocked.');
  }
  if (/\brequire\s*\(\s*['"](fs|child_process|net|http|https|os|path)['"]\s*\)/.test(js)) {
    errors.push('Generated code referenced server-only Node.js modules and was blocked.');
  }

  if (js) {
    const balanceIssue = checkJsBalance(js);
    if (balanceIssue) {
      errors.push(balanceIssue);
    }
    if (/eval\s*\(|new\s+Function\s*\(/i.test(js)) {
      warnings.push('Uses dynamic code evaluation (eval/Function). Review carefully before exporting.');
    }
  }

  if (/<\s*script\b/i.test(html) && !/<\s*\/\s*script\s*>/i.test(html)) {
    errors.push('Unclosed <script> tag detected in HTML.');
  }

  // Honest detection for features needing a backend/external API
  if (/\bfetch\s*\(\s*['"`]https?:\/\//i.test(js) || /new\s+WebSocket\s*\(/i.test(js)) {
    backendNotes.push(
      'External network requests (fetch/WebSocket) may be blocked by CORS or require a backend API key.',
    );
  }
  if (/password|login|sign\s*in|authentication/i.test(`${html} ${js}`) && !/localStorage/i.test(js)) {
    backendNotes.push(
      'Login/authentication screens in standalone HTML are client-side demo UIs only — real auth requires a secure backend.',
    );
  }
  if (/navigator\.geolocation/i.test(js)) {
    backendNotes.push(
      'Geolocation requires user permission and HTTPS when opened outside the preview.',
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    requiresBackend: backendNotes.length > 0,
    backendNotes,
  };
}

export function extractJsonObjectFromText(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try extracting the outermost JSON object
  }

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

const STORAGE_ERROR_PATTERN =
  /localStorage|sessionStorage|SecurityError|QuotaExceededError|allow-same-origin|storage is (?:disabled|unavailable|not available)|access is denied for this document/i;

export function classifyPreviewRuntimeError(message: string): 'storage' | 'runtime' {
  return STORAGE_ERROR_PATTERN.test(message || '') ? 'storage' : 'runtime';
}

export function buildSafeStorageShimScript(options?: { reportNotice?: boolean }): string {
  const reportNotice = options?.reportNotice !== false;
  return `(function(){
  var fallbackNames = [];
  var blockedKeys = { '__proto__': 1, 'constructor': 1, 'prototype': 1 };

  function createMemoryStorage() {
    var data = new Map();

    function getKeys() {
      return Array.from(data.keys());
    }

    var api = {
      getItem: function(key) {
        var k = String(key);
        return data.has(k) ? data.get(k) : null;
      },
      setItem: function(key, value) {
        data.set(String(key), String(value));
      },
      removeItem: function(key) {
        data.delete(String(key));
      },
      clear: function() {
        data.clear();
      },
      key: function(index) {
        var keys = getKeys();
        var i = Number(index);
        return (i >= 0 && i < keys.length) ? keys[i] : null;
      },
      get length() {
        return data.size;
      }
    };

    if (typeof Proxy === 'function') {
      return new Proxy(api, {
        get: function(target, prop) {
          if (typeof prop === 'symbol') return undefined;
          if (prop === 'length') return data.size;
          if (Object.prototype.hasOwnProperty.call(target, prop)) {
            var val = target[prop];
            return typeof val === 'function' ? val.bind(target) : val;
          }
          if (blockedKeys[prop]) return undefined;
          return data.has(prop) ? data.get(prop) : undefined;
        },
        set: function(target, prop, value) {
          if (typeof prop === 'symbol' || blockedKeys[prop]) return true;
          if (prop === 'length' || Object.prototype.hasOwnProperty.call(target, prop)) return false;
          data.set(String(prop), String(value));
          return true;
        },
        deleteProperty: function(target, prop) {
          if (typeof prop === 'symbol' || blockedKeys[prop]) return true;
          if (Object.prototype.hasOwnProperty.call(target, prop)) return false;
          data.delete(String(prop));
          return true;
        },
        has: function(target, prop) {
          if (typeof prop === 'symbol') return false;
          return Object.prototype.hasOwnProperty.call(target, prop) || data.has(prop);
        },
        ownKeys: function() {
          return getKeys();
        },
        getOwnPropertyDescriptor: function(target, prop) {
          if (typeof prop === 'string' && data.has(prop)) {
            return { enumerable: true, configurable: true, writable: true, value: data.get(prop) };
          }
          return Object.getOwnPropertyDescriptor(target, prop);
        }
      });
    }
    return api;
  }

  function isStorageUsable(name) {
    try {
      var s = window[name];
      if (!s || typeof s.getItem !== 'function' || typeof s.setItem !== 'function') {
        return false;
      }
      var probeKey = '__max_sb_probe__';
      s.setItem(probeKey, '1');
      var ok = s.getItem(probeKey) === '1';
      s.removeItem(probeKey);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function installFallback(name) {
    if (isStorageUsable(name)) return false;
    var memoryStore = createMemoryStorage();
    var descriptor = {
      configurable: true,
      enumerable: true,
      get: function() { return memoryStore; }
    };
    try {
      Object.defineProperty(window, name, descriptor);
      return true;
    } catch (winErr) {
      try {
        if (typeof Window !== 'undefined' && Window.prototype) {
          Object.defineProperty(Window.prototype, name, descriptor);
          return true;
        }
      } catch (protoErr) {}
    }
    return false;
  }

  var state = {};
  ['localStorage', 'sessionStorage'].forEach(function(name) {
    var replaced = installFallback(name);
    state[name] = replaced;
    if (replaced) fallbackNames.push(name);
  });

  try {
    Object.defineProperty(window, '__MAX_STORAGE_FALLBACK__', {
      configurable: true,
      enumerable: false,
      value: state
    });
  } catch (e) {}

  ${
    reportNotice
      ? `if (fallbackNames.length > 0 && window.parent && window.parent !== window) {
    try {
      window.parent.postMessage({ __maxAppCreatorStorageNotice: true, storages: fallbackNames }, '*');
    } catch (e) {}
  }`
      : ''
  }
})();`;
}

export function buildSandboxedSrcDoc(files: GeneratedAppFiles, options?: { enableErrorBridge?: boolean }): string {
  const bodyHtml = stripHtmlDocumentWrappers(files.html || '');
  const safeCss = (files.css || '').replace(/<\/style>/gi, '<\\/style>');
  const safeJs = (files.js || '').replace(/<\/script>/gi, '<\\/script>');
  const bridgeEnabled = options?.enableErrorBridge !== false;
  const storageShimScript = `<script>${buildSafeStorageShimScript({ reportNotice: bridgeEnabled })}</script>`;

  const errorBridgeScript = bridgeEnabled
    ? `<script>
(function(){
  var storageRe = /localStorage|sessionStorage|SecurityError|QuotaExceededError|allow-same-origin|storage is (?:disabled|unavailable|not available)|access is denied for this document/i;
  var report = function(level, args) {
    try {
      var msg = args.map(function(a) {
        if (a && a.message) return a.message;
        if (typeof a === 'object') {
          try { return JSON.stringify(a); } catch (e) { return String(a); }
        }
        return String(a);
      }).join(' ');
      var category = storageRe.test(msg) ? 'storage' : 'runtime';
      window.parent.postMessage({ __maxAppCreatorError: true, level: level, category: category, message: msg }, '*');
    } catch (e) {}
  };
  var origErr = console.error;
  console.error = function() {
    report('error', Array.prototype.slice.call(arguments));
    if (origErr) origErr.apply(console, arguments);
  };
  window.addEventListener('error', function(e) {
    report('error', [e.message || 'Runtime script error']);
  });
  window.addEventListener('unhandledrejection', function(e) {
    report('error', [e.reason && e.reason.message ? e.reason.message : String(e.reason || 'Unhandled promise rejection')]);
  });
})();
</script>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MAX App Preview</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
    ${safeCss}
  </style>
  ${storageShimScript}
  ${errorBridgeScript}
</head>
<body>
  ${bodyHtml}
  <script>
    try {
      ${safeJs}
    } catch (err) {
      console.error(err && err.message ? err.message : String(err));
    }
  </script>
</body>
</html>`;
}

export function buildStaticThumbnailSrcDoc(files: GeneratedAppFiles): string {
  const bodyHtml = stripHtmlDocumentWrappers(files.html || '');
  const safeCss = (files.css || '').replace(/<\/style>/gi, '<\\/style>');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; overflow: hidden; font-family: system-ui, sans-serif; }
    ${safeCss}
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export function buildStandaloneExportHtml(app: {
  name: string;
  description: string;
  files: GeneratedAppFiles;
  backendNotes?: string[];
}): string {
  const safeTitle = app.name.replace(/[<>&"]/g, '');
  const bodyHtml = stripHtmlDocumentWrappers(app.files.html || '');
  const safeCss = (app.files.css || '').replace(/<\/style>/gi, '<\\/style>');
  const safeJs = (app.files.js || '').replace(/<\/script>/gi, '<\\/script>');
  const noteComment =
    app.backendNotes && app.backendNotes.length > 0
      ? `\n  <!-- Note: ${app.backendNotes.join(' | ').replace(/--/g, '-')} -->`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="description" content="${app.description.replace(/["<>]/g, '')}" />
  <title>${safeTitle || 'MAX Created App'}</title>${noteComment}
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    ${safeCss}
  </style>
</head>
<body>
${bodyHtml}
<script>
${safeJs}
</script>
</body>
</html>
`;
}

export function loadSavedAppsFromStorage(): SavedGeneratedApp[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(APP_CREATOR_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedGeneratedApp =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && item.files),
    );
  } catch {
    return [];
  }
}

export function saveAppsToStorage(apps: SavedGeneratedApp[]): { ok: boolean; error?: string } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: false, error: 'Browser local storage is unavailable.' };
  }
  try {
    window.localStorage.setItem(APP_CREATOR_STORAGE_KEY, JSON.stringify(apps));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Could not save to browser storage (storage quota may be full). Try deleting older apps.',
    };
  }
}

export function upsertSavedApp(
  apps: SavedGeneratedApp[],
  nextApp: SavedGeneratedApp,
): SavedGeneratedApp[] {
  const existingIdx = apps.findIndex((a) => a.id === nextApp.id);
  if (existingIdx === -1) {
    return [nextApp, ...apps];
  }
  const copy = [...apps];
  copy[existingIdx] = nextApp;
  return copy;
}

export function slugifyAppName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'max-app';
}
