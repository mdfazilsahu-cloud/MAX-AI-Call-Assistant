import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileJson,
  FolderOpen,
  Info,
  LayoutGrid,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import {
  APP_CREATOR_EDIT_EXAMPLES,
  APP_CREATOR_EXAMPLES,
  buildSandboxedSrcDoc,
  buildStandaloneExportHtml,
  buildStaticThumbnailSrcDoc,
  classifyPreviewRuntimeError,
  loadSavedAppsFromStorage,
  saveAppsToStorage,
  slugifyAppName,
  upsertSavedApp,
  validateGeneratedAppFiles,
} from '../services/appCreatorUtils';
import { editAppWithGemini, generateAppWithGemini } from '../services/appCreatorApi';
import type { GeneratedAppFiles, SavedGeneratedApp } from '../types/appCreator';
import { MaxProductivitySuite } from './suite/MaxProductivitySuite';

interface MaxAppCreatorProps {
  open: boolean;
  onClose: () => void;
  onSpeakText?: (text: string) => void;
}

type StudioTab = 'studio' | 'suite' | 'library';
type MobilePane = 'prompt' | 'preview' | 'code';
type CodeLang = 'html' | 'css' | 'js';
type PromptMode = 'generate' | 'edit';

const EMPTY_FILES: GeneratedAppFiles = { html: '', css: '', js: '' };

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatDateLabel(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function MaxAppCreator({ open, onClose, onSpeakText }: MaxAppCreatorProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('studio');
  const [mobilePane, setMobilePane] = useState<MobilePane>('prompt');
  const [promptMode, setPromptMode] = useState<PromptMode>('generate');
  const [promptText, setPromptText] = useState('');

  const [currentAppId, setCurrentAppId] = useState<string | null>(null);
  const [appName, setAppName] = useState('');
  const [appDescription, setAppDescription] = useState('');
  const [files, setFiles] = useState<GeneratedAppFiles>(EMPTY_FILES);
  const [snapshotFiles, setSnapshotFiles] = useState<GeneratedAppFiles>(EMPTY_FILES);
  const [lastModel, setLastModel] = useState<string | null>(null);
  const [changeSummary, setChangeSummary] = useState<string | null>(null);
  const [backendNotes, setBackendNotes] = useState<string[]>([]);
  const [requiresBackend, setRequiresBackend] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [apiError, setApiError] = useState<{
    message: string;
    code?: string;
    status?: number;
    retryAfterSeconds?: number;
    lastAction?: PromptMode;
    lastInput?: string;
  } | null>(null);

  const [codeTab, setCodeTab] = useState<CodeLang>('html');
  const [copiedLang, setCopiedLang] = useState<CodeLang | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [runtimeErrors, setRuntimeErrors] = useState<
    Array<{ message: string; category: 'storage' | 'runtime' }>
  >([]);
  const [storageFallbackActive, setStorageFallbackActive] = useState<string[]>([]);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null,
  );
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [savedApps, setSavedApps] = useState<SavedGeneratedApp[]>(() => loadSavedAppsFromStorage());

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const hasApp = useMemo(
    () => Boolean(files.html.trim() || files.css.trim() || files.js.trim()),
    [files],
  );

  const liveValidation = useMemo(() => {
    if (!hasApp) {
      return {
        valid: true,
        errors: [] as string[],
        warnings: [] as string[],
        requiresBackend: false,
        backendNotes: [] as string[],
      };
    }
    return validateGeneratedAppFiles(files);
  }, [files, hasApp]);

  const combinedBackendNotes = useMemo(
    () => Array.from(new Set([...backendNotes, ...liveValidation.backendNotes])),
    [backendNotes, liveValidation.backendNotes],
  );
  const effectiveRequiresBackend = requiresBackend || combinedBackendNotes.length > 0;

  const previewSrcDoc = useMemo(() => {
    if (!hasApp || !liveValidation.valid) return '';
    return buildSandboxedSrcDoc(files, { enableErrorBridge: true });
  }, [files, hasApp, liveValidation.valid]);

  const isDirtySinceSnapshot = useMemo(
    () =>
      files.html !== snapshotFiles.html ||
      files.css !== snapshotFiles.css ||
      files.js !== snapshotFiles.js,
    [files, snapshotFiles],
  );

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  // Listen strictly to messages emitted by our own sandboxed iframe
  useEffect(() => {
    if (!open) return;
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const payload = event.data as {
        __maxAppCreatorError?: boolean;
        __maxAppCreatorStorageNotice?: boolean;
        category?: unknown;
        message?: unknown;
        storages?: unknown;
      } | null;
      if (!payload) return;

      if (payload.__maxAppCreatorStorageNotice && Array.isArray(payload.storages)) {
        const names = payload.storages.filter(
          (item): item is string => item === 'localStorage' || item === 'sessionStorage',
        );
        setStorageFallbackActive(names);
        return;
      }

      if (payload.__maxAppCreatorError && typeof payload.message === 'string') {
        const cleanMsg = payload.message.trim().slice(0, 260);
        if (!cleanMsg) return;
        const category: 'storage' | 'runtime' =
          payload.category === 'storage' || classifyPreviewRuntimeError(cleanMsg) === 'storage'
            ? 'storage'
            : 'runtime';
        setRuntimeErrors((prev) =>
          prev.some((e) => e.message === cleanMsg)
            ? prev
            : [...prev.slice(-4), { message: cleanMsg, category }],
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [open]);

  const flashSaveFeedback = useCallback((type: 'ok' | 'error', text: string) => {
    setSaveFeedback({ type, text });
    window.setTimeout(() => {
      setSaveFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const persistAppRecord = useCallback(
    (record: SavedGeneratedApp) => {
      const next = upsertSavedApp(savedApps, record);
      const res = saveAppsToStorage(next);
      if (!res.ok) {
        flashSaveFeedback('error', res.error || 'Could not save app.');
        return false;
      }
      setSavedApps(next);
      setCurrentAppId(record.id);
      return true;
    },
    [savedApps, flashSaveFeedback],
  );

  const handleSaveCurrent = () => {
    if (!hasApp) {
      flashSaveFeedback('error', 'Generate an app before saving it to your library.');
      return;
    }
    const now = Date.now();
    const existing = currentAppId ? savedApps.find((a) => a.id === currentAppId) : undefined;
    const record: SavedGeneratedApp = {
      id: existing?.id || `app_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: appName.trim() || 'Untitled MAX App',
      description: appDescription.trim(),
      files: { ...files },
      lastPrompt: promptText.trim() || existing?.lastPrompt || '',
      requiresBackend: effectiveRequiresBackend,
      backendNotes: combinedBackendNotes,
      model: lastModel || existing?.model,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    if (persistAppRecord(record)) {
      flashSaveFeedback('ok', `Saved "${record.name}" to Library.`);
    }
  };

  const handleRunAiPrompt = async (overrideMode?: PromptMode, overrideInput?: string, forceRetry = false) => {
    const modeToUse: PromptMode = overrideMode || (promptMode === 'edit' && hasApp ? 'edit' : 'generate');
    const text = (overrideInput !== undefined ? overrideInput : promptText).trim();
    if (text.length < 3) {
      setApiError({
        message:
          modeToUse === 'edit'
            ? 'Describe what you want to change (at least 3 characters).'
            : 'Describe the app you want to create (at least 3 characters).',
        lastAction: modeToUse,
        lastInput: text,
      });
      return;
    }

    setIsGenerating(true);
    setApiError(null);
    setRuntimeErrors([]);
    setStorageFallbackActive([]);
    setSaveFeedback(null);

    try {
      const result =
        modeToUse === 'edit' && hasApp
          ? await editAppWithGemini(
              text,
              {
                name: appName.trim() || 'Custom MAX App',
                description: appDescription.trim(),
                files,
              },
              { forceRetry },
            )
          : await generateAppWithGemini(text, { forceRetry });

      setAppName(result.name);
      setAppDescription(result.description);
      setFiles(result.files);
      setSnapshotFiles(result.files);
      setLastModel(result.model);
      setChangeSummary(result.changeSummary);
      setRequiresBackend(Boolean(result.requiresBackend));
      setBackendNotes(result.backendNotes || []);
      setPromptMode('edit');
      setPromptText('');
      setPreviewKey((k) => k + 1);
      setMobilePane('preview');

      // Auto-save cleanly on successful generation/edit so work isn't lost on refresh
      const now = Date.now();
      const targetId =
        modeToUse === 'edit' && currentAppId
          ? currentAppId
          : `app_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const existing = modeToUse === 'edit' ? savedApps.find((a) => a.id === targetId) : undefined;
      const savedRecord: SavedGeneratedApp = {
        id: targetId,
        name: result.name,
        description: result.description,
        files: result.files,
        lastPrompt: text,
        requiresBackend: Boolean(result.requiresBackend),
        backendNotes: result.backendNotes || [],
        model: result.model,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      const savedOk = persistAppRecord(savedRecord);
      if (savedOk) {
        flashSaveFeedback('ok', modeToUse === 'edit' ? 'Updated & saved.' : 'Generated & saved.');
      }
    } catch (err) {
      const apiErr = err as {
        message?: string;
        code?: string;
        status?: number;
        retryAfterSeconds?: number;
      };
      setApiError({
        message: apiErr?.message || 'Failed to generate app with Gemini. Please try again.',
        code: apiErr?.code,
        status: apiErr?.status,
        retryAfterSeconds: apiErr?.retryAfterSeconds,
        lastAction: modeToUse,
        lastInput: text,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRunManualPreview = () => {
    setRuntimeErrors([]);
    setStorageFallbackActive([]);
    if (!liveValidation.valid) return;
    setPreviewKey((k) => k + 1);
    setMobilePane('preview');
  };

  const handleResetToSnapshot = () => {
    setFiles({ ...snapshotFiles });
    setRuntimeErrors([]);
    setStorageFallbackActive([]);
    setPreviewKey((k) => k + 1);
  };

  const handleCopyCode = async (lang: CodeLang) => {
    const content = files[lang];
    try {
      await navigator.clipboard.writeText(content);
      setCopiedLang(lang);
      window.setTimeout(() => setCopiedLang((prev) => (prev === lang ? null : prev)), 1800);
    } catch {
      flashSaveFeedback('error', 'Clipboard copy was blocked by the browser.');
    }
  };

  const handleDownloadSingleFile = (lang: CodeLang) => {
    const ext = lang === 'js' ? 'js' : lang;
    const mime =
      lang === 'html'
        ? 'text/html;charset=utf-8'
        : lang === 'css'
          ? 'text/css;charset=utf-8'
          : 'text/javascript;charset=utf-8';
    triggerDownload(`${slugifyAppName(appName || 'max-app')}.${ext}`, files[lang], mime);
  };

  const handleExportHtml = (target?: {
    name: string;
    description: string;
    files: GeneratedAppFiles;
    backendNotes?: string[];
  }) => {
    const src = target || {
      name: appName || 'MAX Created App',
      description: appDescription,
      files,
      backendNotes: combinedBackendNotes,
    };
    const html = buildStandaloneExportHtml(src);
    triggerDownload(`${slugifyAppName(src.name)}.html`, html, 'text/html;charset=utf-8');
  };

  const handleExportJson = (target?: SavedGeneratedApp) => {
    const data = target || {
      id: currentAppId || `export_${Date.now()}`,
      name: appName || 'MAX Created App',
      description: appDescription,
      files,
      lastPrompt: promptText,
      requiresBackend: effectiveRequiresBackend,
      backendNotes: combinedBackendNotes,
      model: lastModel || undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    triggerDownload(
      `${slugifyAppName(data.name)}.max-app.json`,
      JSON.stringify(data, null, 2),
      'application/json;charset=utf-8',
    );
  };

  const handleOpenSavedApp = (app: SavedGeneratedApp) => {
    setCurrentAppId(app.id);
    setAppName(app.name);
    setAppDescription(app.description);
    setFiles({ ...app.files });
    setSnapshotFiles({ ...app.files });
    setLastModel(app.model || null);
    setRequiresBackend(Boolean(app.requiresBackend));
    setBackendNotes(app.backendNotes || []);
    setChangeSummary(`Loaded "${app.name}" from your App Library.`);
    setPromptMode('edit');
    setPromptText('');
    setApiError(null);
    setRuntimeErrors([]);
    setStorageFallbackActive([]);
    setPreviewKey((k) => k + 1);
    setActiveTab('studio');
    setMobilePane('preview');
  };

  const handleDeleteSavedApp = (id: string) => {
    const next = savedApps.filter((a) => a.id !== id);
    const res = saveAppsToStorage(next);
    if (!res.ok) {
      flashSaveFeedback('error', res.error || 'Failed to delete app from storage.');
      return;
    }
    setSavedApps(next);
    setDeleteConfirmId(null);
    if (currentAppId === id) {
      setCurrentAppId(null);
    }
    flashSaveFeedback('ok', 'App removed from Library.');
  };

  const handleStartBlankNew = () => {
    setCurrentAppId(null);
    setAppName('');
    setAppDescription('');
    setFiles(EMPTY_FILES);
    setSnapshotFiles(EMPTY_FILES);
    setLastModel(null);
    setChangeSummary(null);
    setRequiresBackend(false);
    setBackendNotes([]);
    setPromptMode('generate');
    setPromptText('');
    setApiError(null);
    setRuntimeErrors([]);
    setStorageFallbackActive([]);
    setMobilePane('prompt');
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#070B1A] text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="MAX App Creator"
      data-testid="max-app-creator-overlay"
    >
      {/* Top Bar */}
      <header className="shrink-0 h-14 px-3 sm:px-5 border-b border-cyan-500/20 bg-[#0A0F24]/95 backdrop-blur flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500/30 to-violet-600/40 border border-cyan-400/40 flex items-center justify-center shrink-0">
            <Wand2 className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
              MAX App Creator
            </h1>
            <p className="hidden sm:block text-[11px] text-slate-400 truncate">
              AI Web App Builder · Sandboxed Live Preview · HTML/CSS/JS Studio
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-700/80 bg-[#0D1330] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`px-2 sm:px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                activeTab === 'studio'
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
              data-testid="app-creator-tab-studio"
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('suite')}
              className={`inline-flex items-center gap-1 px-2 sm:px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                activeTab === 'suite'
                  ? 'bg-gradient-to-r from-cyan-500/25 to-violet-500/30 text-white border border-cyan-400/40'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
              data-testid="app-creator-tab-suite"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-cyan-300" />
              <span className="hidden sm:inline">Suite</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`inline-flex items-center gap-1 px-2 sm:px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                activeTab === 'library'
                  ? 'bg-violet-500/25 text-violet-200 border border-violet-400/40'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
              data-testid="app-creator-tab-library"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Library</span>
              <span className="text-[10px] opacity-80">({savedApps.length})</span>
            </button>
          </div>

          {onSpeakText && (
            <button
              type="button"
              onClick={() =>
                onSpeakText(
                  'Welcome to MAX App Creator! Describe any web app like a calculator, to-do list, quiz, or portfolio, and I will generate real HTML, CSS, and JavaScript inside a safe live preview.',
                )
              }
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-violet-400/30 bg-[#141A3B] hover:bg-[#1E2654] text-xs font-medium text-violet-200 transition-colors"
              title="Hear MAX explain App Creator"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Ask MAX</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-700 bg-[#141A3B] hover:bg-slate-800 text-slate-200 transition-colors"
            aria-label="Close MAX App Creator"
            data-testid="app-creator-close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Transient Feedback Bar */}
      {saveFeedback && (
        <div
          className={`shrink-0 px-4 py-1.5 text-xs flex items-center justify-between border-b ${
            saveFeedback.type === 'ok'
              ? 'bg-emerald-950/70 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-950/80 border-rose-500/30 text-rose-200'
          }`}
          role="status"
        >
          <span>{saveFeedback.text}</span>
          <button
            type="button"
            onClick={() => setSaveFeedback(null)}
            className="text-current opacity-70 hover:opacity-100"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      {activeTab === 'studio' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Mobile Pane Switcher */}
          <div className="lg:hidden shrink-0 px-3 py-2 border-b border-slate-800 bg-[#0A0F24] flex items-center gap-1.5">
            {([
              { id: 'prompt', label: 'Prompt', icon: Sparkles },
              { id: 'preview', label: 'Preview', icon: Eye },
              { id: 'code', label: 'Code', icon: Code2 },
            ] as const).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMobilePane(id)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  mobilePane === id
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-[#101733] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* LEFT COLUMN: Prompt + AI Editing + Code Editor */}
            <section
              className={`lg:col-span-5 min-h-0 flex flex-col border-r border-slate-800/90 bg-[#090E23] overflow-hidden ${
                mobilePane === 'preview' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              {/* Prompt & AI Edit Section */}
              <div
                className={`shrink-0 p-3 sm:p-4 border-b border-slate-800/90 overflow-y-auto max-h-[52vh] lg:max-h-[48%] ${
                  mobilePane === 'code' ? 'hidden lg:block' : 'block'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="inline-flex rounded-lg border border-slate-700/80 bg-[#0D1330] p-0.5">
                    <button
                      type="button"
                      onClick={() => setPromptMode('generate')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        promptMode === 'generate'
                          ? 'bg-cyan-500/25 text-cyan-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      New App
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromptMode('edit')}
                      disabled={!hasApp}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        promptMode === 'edit' && hasApp
                          ? 'bg-violet-500/30 text-violet-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Edit Current
                    </button>
                  </div>

                  {hasApp && (
                    <button
                      type="button"
                      onClick={handleStartBlankNew}
                      className="text-[11px] text-slate-400 hover:text-cyan-300 transition-colors"
                    >
                      + Start Fresh
                    </button>
                  )}
                </div>

                {hasApp && (
                  <div className="mb-2.5 flex items-center gap-2">
                    <input
                      type="text"
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      placeholder="App name"
                      aria-label="App name"
                      className="flex-1 min-w-0 rounded-lg border border-slate-700/80 bg-[#0E1534] px-2.5 py-1.5 text-xs font-semibold text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                    {lastModel && (
                      <span className="shrink-0 text-[10px] font-mono text-cyan-300/80 bg-cyan-950/50 border border-cyan-500/25 rounded px-1.5 py-1">
                        {lastModel}
                      </span>
                    )}
                  </div>
                )}

                <textarea
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isGenerating) {
                      e.preventDefault();
                      void handleRunAiPrompt();
                    }
                  }}
                  rows={3}
                  disabled={isGenerating}
                  placeholder={
                    promptMode === 'edit' && hasApp
                      ? 'Tell MAX what to update (e.g. "Change theme to dark purple and add a score counter")…'
                      : 'Describe the web app you want MAX to build (e.g. "Build a dark-themed calculator with history")…'
                  }
                  className="w-full resize-none rounded-xl border border-slate-700/90 bg-[#0E1534] p-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/40 disabled:opacity-60"
                  data-testid="app-creator-prompt-input"
                />

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    Ctrl/⌘ + Enter · Powered by server-side Gemini AI
                  </span>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void handleRunAiPrompt()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 disabled:opacity-60 text-xs font-bold text-white shadow-lg shadow-cyan-900/30 transition-all"
                    data-testid="app-creator-submit-button"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{promptMode === 'edit' && hasApp ? 'Updating…' : 'Generating…'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{promptMode === 'edit' && hasApp ? 'Apply AI Edit' : 'Generate App'}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Quick Example Chips */}
                <div className="mt-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">
                    {promptMode === 'edit' && hasApp ? 'Quick Edit Ideas' : 'Try an Example'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {promptMode === 'edit' && hasApp
                      ? APP_CREATOR_EDIT_EXAMPLES.map((idea) => (
                          <button
                            key={idea}
                            type="button"
                            disabled={isGenerating}
                            onClick={() => setPromptText(idea)}
                            className="text-[11px] px-2 py-1 rounded-md border border-violet-500/25 bg-[#12193B] hover:border-violet-400/60 text-violet-200 transition-colors"
                          >
                            {idea}
                          </button>
                        ))
                      : APP_CREATOR_EXAMPLES.map((ex) => (
                          <button
                            key={ex.label}
                            type="button"
                            disabled={isGenerating}
                            onClick={() => {
                              setPromptMode('generate');
                              setPromptText(ex.prompt);
                            }}
                            className="text-[11px] px-2 py-1 rounded-md border border-cyan-500/25 bg-[#12193B] hover:border-cyan-400/60 text-cyan-200 transition-colors"
                          >
                            {ex.label}
                          </button>
                        ))}
                  </div>
                </div>

                {/* Real Error Banner */}
                {apiError && (
                  <div
                    className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-100"
                    role="alert"
                    data-testid="app-creator-error-banner"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-rose-200">
                          {apiError.status === 429 || apiError.code === 'QUOTA_EXCEEDED'
                            ? 'Gemini Quota Limit Reached'
                            : apiError.code === 'INVALID_GENERATED_CODE'
                              ? 'Generated Code Validation Failed'
                              : 'Gemini Request Failed'}
                        </div>
                        <p className="mt-0.5 text-rose-100/90 leading-relaxed break-words">
                          {apiError.message}
                        </p>
                        {apiError.retryAfterSeconds ? (
                          <p className="mt-1 text-[11px] text-rose-300/90">
                            Suggested retry wait: {apiError.retryAfterSeconds}s.
                          </p>
                        ) : null}
                        <div className="mt-2 flex items-center gap-2">
                          {apiError.lastInput && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleRunAiPrompt(apiError.lastAction, apiError.lastInput, true)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-400/40 bg-rose-900/50 hover:bg-rose-800/60 text-[11px] font-semibold text-white"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setApiError(null)}
                            className="text-[11px] text-rose-300 hover:text-white"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Change Summary */}
                {changeSummary && !apiError && (
                  <div className="mt-3 rounded-lg border border-emerald-500/25 bg-emerald-950/35 px-3 py-2 text-[11px] text-emerald-200 flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{changeSummary}</span>
                  </div>
                )}

                {/* Honest Backend/API Notice */}
                {effectiveRequiresBackend && (
                  <div className="mt-2.5 rounded-lg border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-100">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-300 mb-1">
                      <Info className="w-3.5 h-3.5 shrink-0" />
                      <span>Backend / External API Notice</span>
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-amber-100/90">
                      {combinedBackendNotes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Code Editor Section */}
              <div
                className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
                  mobilePane === 'prompt' ? 'hidden lg:flex' : 'flex'
                }`}
              >
                <div className="shrink-0 px-3 py-2 border-b border-slate-800/90 bg-[#0B112B] flex items-center justify-between gap-2 flex-wrap">
                  <div className="inline-flex rounded-lg border border-slate-700/80 bg-[#070B1A] p-0.5">
                    {([
                      { id: 'html', label: 'HTML' },
                      { id: 'css', label: 'CSS' },
                      { id: 'js', label: 'JavaScript' },
                    ] as const).map(({ id, label }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setCodeTab(id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                          codeTab === id
                            ? 'bg-slate-700/80 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                        data-testid={`app-creator-code-tab-${id}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!hasApp}
                      onClick={() => void handleCopyCode(codeTab)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 bg-[#12193B] hover:bg-slate-800 disabled:opacity-40 text-[11px] text-slate-200"
                      title="Copy active code tab"
                    >
                      {copiedLang === codeTab ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={!hasApp}
                      onClick={() => handleDownloadSingleFile(codeTab)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 bg-[#12193B] hover:bg-slate-800 disabled:opacity-40 text-[11px] text-slate-200"
                      title={`Download ${codeTab.toUpperCase()} file`}
                    >
                      <Download className="w-3 h-3" />
                      <span className="uppercase">.{codeTab}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!hasApp || !liveValidation.valid}
                      onClick={handleRunManualPreview}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-500/40 bg-cyan-500/20 hover:bg-cyan-500/30 disabled:opacity-40 text-[11px] font-semibold text-cyan-200"
                      title="Run edited code in preview"
                    >
                      <Play className="w-3 h-3" />
                      <span>Run</span>
                    </button>
                  </div>
                </div>

                {/* Live Validation Issues */}
                {(liveValidation.errors.length > 0 || liveValidation.warnings.length > 0) && (
                  <div className="shrink-0 px-3 py-2 border-b border-slate-800 bg-rose-950/40 text-[11px] space-y-1">
                    {liveValidation.errors.map((err) => (
                      <div key={err} className="text-rose-300 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{err}</span>
                      </div>
                    ))}
                    {liveValidation.warnings.map((warn) => (
                      <div key={warn} className="text-amber-300 flex items-start gap-1.5">
                        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{warn}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex-1 min-h-0 relative bg-[#060916]">
                  <textarea
                    value={files[codeTab]}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFiles((prev) => ({ ...prev, [codeTab]: val }));
                    }}
                    spellCheck={false}
                    aria-label={`${codeTab.toUpperCase()} code editor`}
                    placeholder={`Generated ${codeTab.toUpperCase()} will appear here… You can also paste or edit code directly.`}
                    className="w-full h-full resize-none bg-transparent p-3 font-mono text-xs leading-relaxed text-slate-200 placeholder-slate-600 focus:outline-none"
                    data-testid={`app-creator-editor-${codeTab}`}
                  />
                </div>
              </div>
            </section>

            {/* RIGHT COLUMN: Live Sandboxed Preview */}
            <section
              className={`lg:col-span-7 min-h-0 flex flex-col bg-[#060A18] overflow-hidden ${
                mobilePane !== 'preview' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              {/* Preview Toolbar */}
              <div className="shrink-0 px-3 py-2 border-b border-slate-800/90 bg-[#0B112B] flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-200 mr-1">
                    <Eye className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Sandboxed Preview</span>
                  </span>
                  <button
                    type="button"
                    disabled={!hasApp || !liveValidation.valid}
                    onClick={handleRunManualPreview}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 text-[11px] font-semibold text-emerald-200"
                    title="Run code in sandbox"
                  >
                    <Play className="w-3 h-3" />
                    <span>Run</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasApp || !liveValidation.valid}
                    onClick={() => {
                      setRuntimeErrors([]);
                      setStorageFallbackActive([]);
                      setPreviewKey((k) => k + 1);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 bg-[#12193B] hover:bg-slate-800 disabled:opacity-40 text-[11px] text-slate-200"
                    title="Refresh preview"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isDirtySinceSnapshot}
                    onClick={handleResetToSnapshot}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 bg-[#12193B] hover:bg-slate-800 disabled:opacity-40 text-[11px] text-slate-200"
                    title="Reset manual edits back to last generated version"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span className="hidden sm:inline">Reset</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="hidden sm:inline-flex rounded-md border border-slate-700/80 bg-[#070B1A] p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('desktop')}
                      className={`p-1 rounded ${
                        previewViewport === 'desktop'
                          ? 'bg-cyan-500/25 text-cyan-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                      aria-label="Desktop preview width"
                      title="Desktop width"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('mobile')}
                      className={`p-1 rounded ${
                        previewViewport === 'mobile'
                          ? 'bg-cyan-500/25 text-cyan-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                      aria-label="Mobile preview width"
                      title="Mobile width (390px)"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!hasApp}
                    onClick={handleSaveCurrent}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-violet-400/40 bg-violet-500/20 hover:bg-violet-500/30 disabled:opacity-40 text-[11px] font-semibold text-violet-100"
                    data-testid="app-creator-save-button"
                  >
                    <Save className="w-3 h-3" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasApp || !liveValidation.valid}
                    onClick={() => handleExportHtml()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-cyan-400/40 bg-cyan-500/20 hover:bg-cyan-500/30 disabled:opacity-40 text-[11px] font-semibold text-cyan-100"
                    title="Download standalone HTML file"
                    data-testid="app-creator-export-html"
                  >
                    <Download className="w-3 h-3" />
                    <span className="hidden sm:inline">HTML</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasApp}
                    onClick={() => handleExportJson()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 bg-[#12193B] hover:bg-slate-800 disabled:opacity-40 text-[11px] text-slate-200"
                    title="Export project JSON"
                  >
                    <FileJson className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Safe In-Memory Storage Sandbox Notice */}
              {hasApp && liveValidation.valid && storageFallbackActive.length > 0 && runtimeErrors.length === 0 && (
                <div
                  className="shrink-0 px-3 py-1.5 border-b border-cyan-500/20 bg-cyan-950/35 text-[11px] text-cyan-200/90 flex items-center gap-1.5"
                  role="status"
                  data-testid="app-creator-storage-fallback-notice"
                >
                  <Info className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span className="truncate">
                    Sandboxed preview: <code className="text-cyan-100">{storageFallbackActive.join(' & ')}</code> runs safely in memory here (exported HTML uses browser storage).
                  </span>
                </div>
              )}

              {/* Runtime Error Banner */}
              {runtimeErrors.length > 0 && (
                <div
                  className={`shrink-0 px-3 py-2 border-b text-xs flex items-start justify-between gap-2 ${
                    runtimeErrors.some((e) => e.category === 'storage')
                      ? 'border-amber-500/35 bg-amber-950/55 text-amber-100'
                      : 'border-rose-500/30 bg-rose-950/60 text-rose-100'
                  }`}
                  role="alert"
                  data-testid="app-creator-runtime-error-banner"
                >
                  <div className="min-w-0">
                    <div
                      className={`font-semibold flex items-center gap-1.5 ${
                        runtimeErrors.some((e) => e.category === 'storage')
                          ? 'text-amber-300'
                          : 'text-rose-300'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>
                        {runtimeErrors.some((e) => e.category === 'storage')
                          ? 'Preview Storage Access Error'
                          : 'Preview Runtime Error'}
                      </span>
                    </div>
                    <ul className="mt-0.5 font-mono text-[11px] opacity-90 space-y-0.5 break-all">
                      {runtimeErrors.map((errItem) => (
                        <li key={errItem.message}>
                          {errItem.category === 'storage' ? '[Storage] ' : ''}
                          {errItem.message}
                        </li>
                      ))}
                    </ul>
                    {runtimeErrors.some((e) => e.category === 'storage') && (
                      <p className="mt-1 text-[11px] text-amber-200/90">
                        Browser storage is restricted inside the isolated sandbox. Download the standalone HTML file for native browser persistence.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRuntimeErrors([])}
                    className="opacity-80 hover:opacity-100 shrink-0"
                    aria-label="Dismiss runtime errors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Sandboxed Preview Stage */}
              <div className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4 bg-[radial-gradient(circle_at_top,_rgba(34,211,238,0.08),_transparent_55%),_#050814]">
                {isGenerating ? (
                  <div className="flex flex-col items-center gap-3 text-center px-6">
                    <div className="w-12 h-12 rounded-2xl border border-cyan-400/40 bg-cyan-500/15 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 text-cyan-300 animate-spin" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {promptMode === 'edit' && hasApp
                          ? 'Updating your app with Gemini…'
                          : 'Building your app with Gemini…'}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Generating responsive HTML, CSS, and interactive JavaScript safely.
                      </p>
                    </div>
                  </div>
                ) : !hasApp ? (
                  <div className="max-w-md text-center px-6">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-600/25 border border-cyan-400/30 flex items-center justify-center mb-4">
                      <Wand2 className="w-7 h-7 text-cyan-300" />
                    </div>
                    <h2 className="text-base font-bold text-white">
                      Your Live App Preview Appears Here
                    </h2>
                    <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                      Pick an example or describe any mini web app on the left. Generated apps run
                      inside an isolated sandbox (<code className="text-cyan-300">allow-scripts</code> only) so MAX stays completely
                      safe.
                    </p>
                  </div>
                ) : !liveValidation.valid ? (
                  <div className="max-w-md rounded-xl border border-rose-500/40 bg-rose-950/40 p-5 text-center">
                    <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto mb-2" />
                    <h2 className="text-sm font-bold text-rose-200">Preview Paused: Code Error</h2>
                    <p className="mt-1 text-xs text-rose-100/80">
                      Fix the validation issues shown in the Code Editor, then press Run.
                    </p>
                    <ul className="mt-3 text-left text-[11px] font-mono text-rose-200 space-y-1">
                      {liveValidation.errors.map((e) => (
                        <li key={e}>• {e}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div
                    className={`h-full rounded-xl border border-slate-700/80 bg-white overflow-hidden shadow-2xl shadow-cyan-950/40 transition-all duration-200 ${
                      previewViewport === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
                    }`}
                  >
                    <iframe
                      key={previewKey}
                      ref={iframeRef}
                      title="MAX App Live Preview"
                      sandbox="allow-scripts"
                      srcDoc={previewSrcDoc}
                      className="w-full h-full border-0 bg-white"
                      data-testid="app-creator-sandbox-iframe"
                    />
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      ) : activeTab === 'suite' ? (
        <MaxProductivitySuite
          onSaveSnapshotToLibrary={(summary) => {
            const now = Date.now();
            const snapshotRecord: SavedGeneratedApp = {
              id: 'suite_dashboard_snapshot',
              name: summary.name,
              description: summary.description,
              files: {
                html: `<main style="padding:2rem;font-family:system-ui,sans-serif;background:#070B1A;color:#e2e8f0;min-height:100vh;"><h1>MAX Smart Productivity Suite</h1><p>${summary.description}</p><ul><li>Study Topics: ${summary.studyTopics}</li><li>Transactions: ${summary.transactions}</li><li>Custom Quizzes: ${summary.quizzes}</li><li>Smart Notes: ${summary.notes}</li><li>AI Chatbots: ${summary.bots}</li></ul><p style="color:#94a3b8;font-size:0.875rem;">Open the Suite tab inside MAX App Creator to use all 5 interactive apps.</p></main>`,
                css: 'body{margin:0;background:#070B1A;color:#fff;}',
                js: '',
              },
              lastPrompt: 'MAX Smart Productivity Suite snapshot',
              requiresBackend: true,
              backendNotes: [
                'Custom AI Chatbot Builder uses the secure server-side Gemini endpoint inside the Suite tab.',
                'Study reminder push notifications require browser Notification permission.',
              ],
              createdAt: now,
              updatedAt: now,
            };
            if (persistAppRecord(snapshotRecord)) {
              flashSaveFeedback('ok', 'Suite summary saved to App Library.');
            }
          }}
        />
      ) : (
        /* LIBRARY VIEW */
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-[#070B1A]">
          <div className="max-w-6xl mx-auto">
            <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
              <div>
                <h2 className="text-lg font-bold text-white">Your Saved Apps</h2>
                <p className="text-xs text-slate-400">
                  Stored locally in your browser. Reopen any app to preview, edit with AI, or export
                  as standalone HTML.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleStartBlankNew();
                  setActiveTab('studio');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-xs font-bold text-white"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Create New App</span>
              </button>
            </div>

            {savedApps.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-700 bg-[#0B112B]/60 p-10 text-center">
                <FolderOpen className="w-10 h-10 text-slate-500 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-200">No saved apps yet</p>
                <p className="text-xs text-slate-400 mt-1">
                  Generate an app in Studio and it will automatically appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {savedApps.map((app) => (
                  <article
                    key={app.id}
                    className="flex flex-col rounded-2xl border border-slate-800 bg-[#0C122B] overflow-hidden hover:border-cyan-400/40 transition-colors"
                  >
                    {/* Non-script miniature preview thumbnail */}
                    <div className="relative h-36 bg-white border-b border-slate-800 overflow-hidden pointer-events-none">
                      <iframe
                        title={`${app.name} preview thumbnail`}
                        sandbox=""
                        srcDoc={buildStaticThumbnailSrcDoc(app.files)}
                        className="w-[200%] h-[200%] origin-top-left scale-50 border-0 bg-white"
                        tabIndex={-1}
                      />
                      <span
                        className={`absolute top-2 right-2 text-[10px] font-semibold px-2 py-0.5 rounded-full backdrop-blur border ${
                          app.requiresBackend
                            ? 'bg-amber-950/85 border-amber-400/50 text-amber-200'
                            : 'bg-emerald-950/85 border-emerald-400/50 text-emerald-200'
                        }`}
                      >
                        {app.requiresBackend ? 'Backend/API note' : 'Standalone'}
                      </span>
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col">
                      <h3 className="text-sm font-bold text-white truncate">{app.name}</h3>
                      {app.description && (
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                          {app.description}
                        </p>
                      )}
                      <p className="text-[10px] text-slate-500 mt-2">
                        Updated {formatDateLabel(app.updatedAt)}
                      </p>

                      <div className="mt-3 pt-3 border-t border-slate-800/90 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenSavedApp(app)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-xs font-semibold text-cyan-200"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open & Edit</span>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleExportHtml(app)}
                            className="p-1.5 rounded-lg border border-slate-700 bg-[#12193B] hover:bg-slate-800 text-slate-200"
                            title="Download standalone HTML"
                            aria-label={`Download ${app.name} HTML`}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportJson(app)}
                            className="p-1.5 rounded-lg border border-slate-700 bg-[#12193B] hover:bg-slate-800 text-slate-200"
                            title="Export project JSON"
                            aria-label={`Export ${app.name} JSON`}
                          >
                            <FileJson className="w-3.5 h-3.5" />
                          </button>

                          {deleteConfirmId === app.id ? (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteSavedApp(app.id)}
                                className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-[10px] font-bold text-white"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(null)}
                                className="px-1.5 py-1 rounded-md bg-slate-800 text-[10px] text-slate-300"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(app.id)}
                              className="p-1.5 rounded-lg border border-slate-700 bg-[#12193B] hover:border-rose-500/50 hover:text-rose-300 text-slate-300"
                              title="Delete app"
                              aria-label={`Delete ${app.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
