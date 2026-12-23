import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Bot,
  Briefcase,
  Check,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FileCode2,
  FileImage,
  FileText,
  Film,
  Gamepad2,
  Globe,
  History,
  ImagePlus,
  Info,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  Palette,
  Play,
  Presentation,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  buildSandboxedSrcDoc,
  buildStandaloneExportHtml,
  classifyPreviewRuntimeError,
} from '../services/appCreatorUtils';
import { processImageFileForRealityLens } from '../services/realityLensUtils';
import {
  autoFixCreationErrors,
  buildCreationProject,
  planCreationProject,
} from '../services/thoughtsToCreationApi';
import {
  CREATION_AGENT_BY_ID,
  CREATION_AGENTS_META,
  CREATION_TYPE_BY_ID,
  CREATION_TYPES_META,
  buildCreationDownloadName,
  buildDocumentPreviewHtml,
  buildPptxArchiveBlob,
  buildSlidesMarkdown,
  buildSlidesPreviewHtml,
  buildStoryboardMarkdown,
  buildStoryboardPreviewHtml,
  deleteCreationProject,
  loadCreationProjects,
  runCreationSelfTests,
  upsertCreationProject,
  usesCodeFilesForType,
} from '../services/thoughtsToCreationUtils';
import type {
  CreationAgentId,
  CreationFiles,
  CreationInputSource,
  CreationPlan,
  CreationTestCheck,
  CreationType,
  CreationVersion,
  SavedCreationProject,
} from '../types/thoughtsToCreation';

interface ThoughtsToCreationWorkspaceProps {
  open: boolean;
  onClose: () => void;
  onSpeakText?: (text: string) => void;
}

type MainTab = 'create' | 'workspace' | 'projects';
type WorkspaceSubTab = 'preview' | 'editor' | 'agents' | 'tests' | 'versions';

const TEXT_DOC_EXT_REGEX = /\.(txt|md|markdown|csv|json|html?|css|js|mjs|ts|tsx|jsx|py|xml|yaml|yml)$/i;
const MAX_DOC_FILE_BYTES = 500_000;

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function CreationTypeIcon({ type, className = 'w-4 h-4' }: { type: CreationType; className?: string }) {
  switch (type) {
    case 'website':
      return <Globe className={className} />;
    case 'mobile_app':
      return <Smartphone className={className} />;
    case 'game':
      return <Gamepad2 className={className} />;
    case 'poster':
      return <Palette className={className} />;
    case 'presentation':
      return <Presentation className={className} />;
    case 'storyboard':
      return <Film className={className} />;
    case 'story':
      return <BookOpen className={className} />;
    case 'business_plan':
      return <Briefcase className={className} />;
    case 'software':
      return <FileCode2 className={className} />;
  }
}

function AgentIcon({ id, className = 'w-3.5 h-3.5' }: { id: CreationAgentId; className?: string }) {
  switch (id) {
    case 'research':
      return <Search className={className} />;
    case 'designer':
      return <Palette className={className} />;
    case 'writer':
      return <FileText className={className} />;
    case 'presentation':
      return <Presentation className={className} />;
    case 'developer':
      return <Code2 className={className} />;
    case 'qa':
      return <ShieldCheck className={className} />;
  }
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function ThoughtsToCreationWorkspace({
  open,
  onClose,
  onSpeakText,
}: ThoughtsToCreationWorkspaceProps) {
  const [mainTab, setMainTab] = useState<MainTab>('create');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceSubTab>('preview');
  const [savedProjects, setSavedProjects] = useState<SavedCreationProject[]>(() =>
    loadCreationProjects(),
  );

  // Input / Idea Engine state
  const [ideaText, setIdeaText] = useState('');
  const [typeHint, setTypeHint] = useState<CreationType | 'auto'>('auto');
  const [inputSource, setInputSource] = useState<CreationInputSource>('text');
  const [attachedImage, setAttachedImage] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
  } | null>(null);
  const [attachedDoc, setAttachedDoc] = useState<{
    name: string;
    sizeBytes: number;
    textContent: string;
  } | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  // Voice-to-Creation state
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceAutoPlan, setVoiceAutoPlan] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestIdeaRef = useRef('');

  // Planner / Approval state
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [pendingPlan, setPendingPlan] = useState<CreationPlan | null>(null);
  const [planModel, setPlanModel] = useState<string>('');
  const [answersToQuestions, setAnswersToQuestions] = useState<Record<string, string>>({});
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskAgent, setNewTaskAgent] = useState<CreationAgentId>('developer');

  // Building / Active project state
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildPhaseIndex, setBuildPhaseIndex] = useState(0);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<SavedCreationProject | null>(null);
  const [refinementText, setRefinementText] = useState('');
  const [isAutoFixing, setIsAutoFixing] = useState(false);

  // Preview / Editor state
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewReloadKey, setPreviewReloadKey] = useState(0);
  const [runtimeErrors, setRuntimeErrors] = useState<Array<{ kind: 'storage' | 'runtime'; message: string }>>([]);
  const [editorFileTab, setEditorFileTab] = useState<'html' | 'css' | 'js'>('html');
  const [draftCode, setDraftCode] = useState<CreationFiles>({ html: '', css: '', js: '' });
  const [draftMarkdown, setDraftMarkdown] = useState('');
  const [draftJson, setDraftJson] = useState('');
  const [editorDirty, setEditorDirty] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [projectsSearch, setProjectsSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    latestIdeaRef.current = ideaText;
  }, [ideaText]);

  const activeVersion: CreationVersion | null = useMemo(() => {
    if (!activeProject) return null;
    return (
      activeProject.versions.find((v) => v.id === activeProject.activeVersionId) ??
      activeProject.versions[activeProject.versions.length - 1] ??
      null
    );
  }, [activeProject]);

  // Sync draft editors whenever active version switches
  useEffect(() => {
    if (!activeVersion || !activeProject) return;
    if (usesCodeFilesForType(activeProject.plan.creationType)) {
      setDraftCode(activeVersion.files ?? { html: '', css: '', js: '' });
    } else if (activeProject.plan.creationType === 'presentation') {
      setDraftJson(JSON.stringify(activeVersion.slides ?? [], null, 2));
    } else if (activeProject.plan.creationType === 'storyboard') {
      setDraftJson(JSON.stringify(activeVersion.storyboardScenes ?? [], null, 2));
    } else {
      setDraftMarkdown(activeVersion.documentMarkdown ?? '');
    }
    setEditorDirty(false);
    setRuntimeErrors([]);
  }, [activeProject?.id, activeVersion?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close with Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        recognitionRef.current?.stop();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Listen to sandboxed preview error bridge
  useEffect(() => {
    if (!open) return;
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || typeof data !== 'object') return;
      if (data.source !== 'max-app-creator-preview') return;
      if (data.type === 'runtime-error' && typeof data.message === 'string') {
        const msg = data.message.trim();
        if (!msg) return;
        const kind = data.category === 'storage' ? 'storage' : classifyPreviewRuntimeError(msg);
        setRuntimeErrors((prev) =>
          prev.some((e) => e.message === msg) ? prev : [...prev.slice(-7), { kind, message: msg }],
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [open]);

  // Animated 6-agent collaboration ticker while building
  useEffect(() => {
    if (!isBuilding) {
      setBuildPhaseIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setBuildPhaseIndex((prev) => (prev + 1) % CREATION_AGENTS_META.length);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isBuilding]);

  const stopVoice = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop error when already stopped
    }
    setIsListening(false);
  }, []);

  const persistProject = useCallback((project: SavedCreationProject) => {
    setActiveProject(project);
    setSavedProjects((prev) => upsertCreationProject(prev, project));
  }, []);

  const handleGeneratePlan = useCallback(
    async (opts?: { overrideText?: string; source?: CreationInputSource; forceRetry?: boolean }) => {
      const text = (opts?.overrideText ?? ideaText).trim();
      if (!text && !attachedImage && !attachedDoc) {
        setPlanError('Enter an idea, speak it with voice, or attach an image/document first.');
        return;
      }

      setPlanError(null);
      setIsPlanning(true);
      try {
        const effectiveSource: CreationInputSource =
          attachedImage || attachedDoc ? 'multimodal' : (opts?.source ?? inputSource);
        const resp = await planCreationProject({
          ideaText: text,
          creationTypeHint: typeHint,
          inputSource: effectiveSource,
          imageAttachment: attachedImage
            ? { mimeType: attachedImage.mimeType, data: attachedImage.base64, name: attachedImage.name }
            : undefined,
          documentText: attachedDoc?.textContent,
          documentName: attachedDoc?.name,
          answersToQuestions,
          forceRetry: Boolean(opts?.forceRetry),
        });
        setPendingPlan(resp.plan);
        setPlanModel(resp.model);
        setAnswersToQuestions({});
        if (resp.plan.clarifyingQuestions.length > 0 && onSpeakText) {
          onSpeakText(
            `I created a project plan for ${resp.plan.title}. Review the roadmap and answer any optional questions, then press Approve and Build.`,
          );
        } else if (onSpeakText) {
          onSpeakText(`Project plan ready for ${resp.plan.title}. Review it and tap Approve and Build whenever you're ready.`);
        }
      } catch (err) {
        setPlanError(err instanceof Error ? err.message : 'Failed to create project plan.');
      } finally {
        setIsPlanning(false);
      }
    },
    [attachedDoc, attachedImage, answersToQuestions, ideaText, inputSource, onSpeakText, typeHint],
  );

  const handleStartVoice = useCallback(() => {
    setVoiceError(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Voice recognition is not supported in this browser. Try Chrome, Edge, or Safari, or type your idea.');
      return;
    }

    if (isListening) {
      stopVoice();
      if (voiceAutoPlan && latestIdeaRef.current.trim()) {
        void handleGeneratePlan({ overrideText: latestIdeaRef.current, source: 'voice' });
      }
      return;
    }

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      const baseText = ideaText.trim();
      let finalTranscript = '';

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalTranscript += `${chunk} `;
          } else {
            interim += chunk;
          }
        }
        const combined = [baseText, finalTranscript.trim(), interim.trim()].filter(Boolean).join(' ');
        setIdeaText(combined);
        setInputSource('voice');
      };

      rec.onerror = (event) => {
        const code = event?.error || 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError('Microphone access was denied. Enable microphone permission in your browser settings.');
        } else if (code !== 'aborted') {
          setVoiceError(`Voice input stopped (${code}). You can type or try again.`);
        }
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
        if (voiceAutoPlan && latestIdeaRef.current.trim()) {
          void handleGeneratePlan({ overrideText: latestIdeaRef.current, source: 'voice' });
        }
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setVoiceError('Could not start microphone recognition. Please check device permissions.');
      setIsListening(false);
    }
  }, [handleGeneratePlan, ideaText, isListening, stopVoice, voiceAutoPlan]);

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadNotice(null);
    try {
      const processed = await processImageFileForRealityLens(file);
      setAttachedImage({
        name: file.name,
        mimeType: processed.mimeType,
        base64: processed.base64,
        previewUrl: processed.fullDataUrl,
      });
      setInputSource('multimodal');
    } catch (err) {
      setUploadNotice(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadNotice(null);

    if (!TEXT_DOC_EXT_REGEX.test(file.name)) {
      setUploadNotice(
        'Supported document formats: .txt, .md, .csv, .json, .html, .css, .js, .ts, .py, .xml, .yml. Binary .pdf/.docx files cannot be read directly in the browser — paste the text into the idea box instead.',
      );
      return;
    }
    if (file.size > MAX_DOC_FILE_BYTES) {
      setUploadNotice('Document is larger than 500 KB. Please upload a smaller text file or paste the key excerpt.');
      return;
    }

    try {
      const text = await file.text();
      setAttachedDoc({
        name: file.name,
        sizeBytes: file.size,
        textContent: text.slice(0, 20_000),
      });
      setInputSource('multimodal');
    } catch {
      setUploadNotice('Failed to read the selected document file.');
    }
  };

  const handleApproveAndBuild = useCallback(
    async (opts?: { forceRetry?: boolean }) => {
      if (!pendingPlan) return;
      setBuildError(null);
      setIsBuilding(true);
      try {
        const resp = await buildCreationProject({
          plan: pendingPlan,
          ideaText,
          imageAttachment: attachedImage
            ? { mimeType: attachedImage.mimeType, data: attachedImage.base64, name: attachedImage.name }
            : undefined,
          documentText: attachedDoc?.textContent,
          answersToQuestions,
          forceRetry: Boolean(opts?.forceRetry),
        });

        const now = new Date().toISOString();
        const attachmentsSummary = [
          attachedImage ? `Image: ${attachedImage.name}` : '',
          attachedDoc ? `Doc: ${attachedDoc.name}` : '',
        ].filter(Boolean);

        const donePlan: CreationPlan = {
          ...pendingPlan,
          tasks: pendingPlan.tasks.map((t) => ({ ...t, status: 'done' as const })),
        };

        const project: SavedCreationProject = {
          id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: now,
          updatedAt: now,
          rawIdea: ideaText.trim() || pendingPlan.summary,
          inputSource:
            attachedImage || attachedDoc ? 'multimodal' : inputSource,
          attachmentsSummary,
          plan: donePlan,
          versions: [resp.version],
          activeVersionId: resp.version.id,
          model: resp.model,
        };

        persistProject(project);
        setPendingPlan(null);
        setMainTab('workspace');
        setWorkspaceTab('preview');
        setExportStatus(null);
        if (onSpeakText) {
          onSpeakText(`${project.plan.title} is built and ready in your live workspace.`);
        }
      } catch (err) {
        setBuildError(err instanceof Error ? err.message : 'Project build failed.');
      } finally {
        setIsBuilding(false);
      }
    },
    [answersToQuestions, attachedDoc, attachedImage, ideaText, inputSource, onSpeakText, pendingPlan, persistProject],
  );

  const handleRefineBuild = async () => {
    if (!activeProject || !activeVersion || !refinementText.trim()) return;
    setBuildError(null);
    setIsBuilding(true);
    try {
      const resp = await buildCreationProject({
        plan: activeProject.plan,
        ideaText: activeProject.rawIdea,
        refinementInstruction: refinementText.trim(),
        currentVersion: {
          files: activeVersion.files,
          slides: activeVersion.slides,
          storyboardScenes: activeVersion.storyboardScenes,
          documentMarkdown: activeVersion.documentMarkdown,
        },
      });
      const nextVersionNum = activeProject.versions.length + 1;
      const versionWithLabel: CreationVersion = {
        ...resp.version,
        label: `v${nextVersionNum}.0 · ${refinementText.trim().slice(0, 26)}`,
      };
      const updatedProject: SavedCreationProject = {
        ...activeProject,
        updatedAt: new Date().toISOString(),
        versions: [...activeProject.versions, versionWithLabel],
        activeVersionId: versionWithLabel.id,
        model: resp.model,
      };
      persistProject(updatedProject);
      setRefinementText('');
      setWorkspaceTab('preview');
      setPreviewReloadKey((k) => k + 1);
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : 'Could not apply refinement.');
    } finally {
      setIsBuilding(false);
    }
  };

  const handleApplyEditorChanges = () => {
    if (!activeProject || !activeVersion) return;
    try {
      let updatedPartial: Partial<CreationVersion> = {};
      if (usesCodeFilesForType(activeProject.plan.creationType)) {
        updatedPartial = { files: { ...draftCode } };
      } else if (activeProject.plan.creationType === 'presentation') {
        const parsed = JSON.parse(draftJson);
        if (!Array.isArray(parsed)) throw new Error('Slides JSON must be an array.');
        updatedPartial = { slides: parsed };
      } else if (activeProject.plan.creationType === 'storyboard') {
        const parsed = JSON.parse(draftJson);
        if (!Array.isArray(parsed)) throw new Error('Storyboard scenes JSON must be an array.');
        updatedPartial = { storyboardScenes: parsed };
      } else {
        updatedPartial = { documentMarkdown: draftMarkdown };
      }

      const merged: CreationVersion = {
        ...activeVersion,
        ...updatedPartial,
      };
      merged.testReport = runCreationSelfTests(merged, activeProject.plan.creationType);

      const updatedProject: SavedCreationProject = {
        ...activeProject,
        updatedAt: new Date().toISOString(),
        versions: activeProject.versions.map((v) => (v.id === activeVersion.id ? merged : v)),
      };
      persistProject(updatedProject);
      setEditorDirty(false);
      setPreviewReloadKey((k) => k + 1);
      setExportStatus('Saved manual edits & refreshed live self-tests.');
    } catch (err) {
      setExportStatus(err instanceof Error ? `Invalid edit: ${err.message}` : 'Could not apply edits.');
    }
  };

  const handleRunSelfTests = () => {
    if (!activeProject || !activeVersion) return;
    const report = runCreationSelfTests(activeVersion, activeProject.plan.creationType);
    const updatedVersion: CreationVersion = { ...activeVersion, testReport: report };
    const updatedProject: SavedCreationProject = {
      ...activeProject,
      updatedAt: new Date().toISOString(),
      versions: activeProject.versions.map((v) => (v.id === activeVersion.id ? updatedVersion : v)),
    };
    persistProject(updatedProject);
    setWorkspaceTab('tests');
  };

  const handleAutoFix = async () => {
    if (!activeProject || !activeVersion?.files) return;
    setBuildError(null);
    setIsAutoFixing(true);
    try {
      const resp = await autoFixCreationErrors({
        plan: activeProject.plan,
        files: activeVersion.files,
        testReport: activeVersion.testReport,
      });
      const newVersion: CreationVersion = {
        id: `v-${Date.now()}-fix`,
        label: `v${activeProject.versions.length + 1}.0 · Auto-Fix`,
        createdAt: new Date().toISOString(),
        summary: resp.summary,
        files: resp.files,
        agents: activeVersion.agents,
        testReport: resp.testReport,
      };
      const updatedProject: SavedCreationProject = {
        ...activeProject,
        updatedAt: new Date().toISOString(),
        versions: [...activeProject.versions, newVersion],
        activeVersionId: newVersion.id,
        model: resp.model,
      };
      persistProject(updatedProject);
      setPreviewReloadKey((k) => k + 1);
      setExportStatus(resp.summary);
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : 'Auto-fix failed.');
    } finally {
      setIsAutoFixing(false);
    }
  };

  const handleExport = async (format: 'html' | 'pptx' | 'md' | 'json') => {
    if (!activeProject || !activeVersion) return;
    setExportStatus(null);
    const title = activeProject.plan.title;
    try {
      if (format === 'pptx' && activeVersion.slides) {
        const blob = await buildPptxArchiveBlob(title, activeVersion.slides);
        triggerFileDownload(blob, buildCreationDownloadName(title, 'pptx'));
        setExportStatus('Downloaded real PowerPoint (.pptx) presentation.');
      } else if (format === 'html') {
        let html = '';
        if (usesCodeFilesForType(activeProject.plan.creationType) && activeVersion.files) {
          html = buildStandaloneExportHtml({
            name: title,
            description: activeProject.plan.summary,
            files: activeVersion.files,
          });
        } else if (activeProject.plan.creationType === 'presentation') {
          html = buildSlidesPreviewHtml(title, activeVersion.slides ?? []);
        } else if (activeProject.plan.creationType === 'storyboard') {
          html = buildStoryboardPreviewHtml(title, activeVersion.storyboardScenes ?? []);
        } else {
          html = buildDocumentPreviewHtml(title, activeVersion.documentMarkdown ?? '');
        }
        triggerFileDownload(
          new Blob([html], { type: 'text/html;charset=utf-8' }),
          buildCreationDownloadName(title, 'html'),
        );
        setExportStatus('Downloaded standalone interactive HTML file.');
      } else if (format === 'md') {
        let md = '';
        if (activeProject.plan.creationType === 'presentation') {
          md = buildSlidesMarkdown(title, activeVersion.slides ?? []);
        } else if (activeProject.plan.creationType === 'storyboard') {
          md = buildStoryboardMarkdown(title, activeVersion.storyboardScenes ?? []);
        } else {
          md = activeVersion.documentMarkdown ?? '';
        }
        triggerFileDownload(
          new Blob([md], { type: 'text/markdown;charset=utf-8' }),
          buildCreationDownloadName(title, 'md'),
        );
        setExportStatus('Downloaded Markdown document.');
      } else {
        triggerFileDownload(
          new Blob([JSON.stringify(activeProject, null, 2)], { type: 'application/json;charset=utf-8' }),
          buildCreationDownloadName(title, 'json'),
        );
        setExportStatus('Downloaded full project JSON bundle.');
      }
    } catch (err) {
      setExportStatus(err instanceof Error ? `Export failed: ${err.message}` : 'Export failed.');
    }
  };

  const previewSrcDoc = useMemo(() => {
    if (!activeProject || !activeVersion) return '';
    const t = activeProject.plan.creationType;
    if (usesCodeFilesForType(t)) {
      return buildSandboxedSrcDoc(activeVersion.files ?? { html: '', css: '', js: '' }, {
        enableErrorBridge: true,
      });
    }
    if (t === 'presentation') {
      return buildSlidesPreviewHtml(activeProject.plan.title, activeVersion.slides ?? []);
    }
    if (t === 'storyboard') {
      return buildStoryboardPreviewHtml(activeProject.plan.title, activeVersion.storyboardScenes ?? []);
    }
    return buildDocumentPreviewHtml(activeProject.plan.title, activeVersion.documentMarkdown ?? '');
  }, [activeProject, activeVersion]);

  const testCounts = useMemo(() => {
    const report: CreationTestCheck[] = activeVersion?.testReport ?? [];
    return {
      total: report.length,
      passed: report.filter((c) => c.passed).length,
      errors: report.filter((c) => !c.passed && c.severity === 'error').length,
      warnings: report.filter((c) => !c.passed && c.severity === 'warning').length,
    };
  }, [activeVersion]);

  const filteredProjects = useMemo(() => {
    const q = projectsSearch.trim().toLowerCase();
    if (!q) return savedProjects;
    return savedProjects.filter(
      (p) =>
        p.plan.title.toLowerCase().includes(q) ||
        p.rawIdea.toLowerCase().includes(q) ||
        CREATION_TYPE_BY_ID[p.plan.creationType].label.toLowerCase().includes(q),
    );
  }, [projectsSearch, savedProjects]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#070B1A] text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="MAX AI Thoughts to Creation Studio"
      data-testid="thoughts-to-creation-overlay"
    >
      {/* Top Studio Header */}
      <header className="shrink-0 h-[56px] px-3 sm:px-5 border-b border-violet-500/25 bg-[#0A0F24] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500/30 to-cyan-500/30 border border-violet-400/40 flex items-center justify-center shrink-0">
            <Lightbulb className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
              THOUGHTS TO CREATION
            </h1>
            <p className="hidden sm:block text-[11px] text-slate-400 truncate">
              MAX AI Multi-Agent Idea-to-Product Studio
            </p>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 bg-[#111834] p-1 rounded-xl border border-violet-400/20">
          <button
            type="button"
            onClick={() => setMainTab('create')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              mainTab === 'create'
                ? 'bg-gradient-to-r from-violet-600/80 to-cyan-600/80 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setMainTab('workspace')}
            disabled={!activeProject}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
              mainTab === 'workspace'
                ? 'bg-gradient-to-r from-violet-600/80 to-cyan-600/80 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Workspace
          </button>
          <button
            type="button"
            onClick={() => setMainTab('projects')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              mainTab === 'projects'
                ? 'bg-gradient-to-r from-violet-600/80 to-cyan-600/80 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Projects ({savedProjects.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            stopVoice();
            onClose();
          }}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-violet-400/25 bg-[#141A3B] hover:bg-[#1E2654] text-slate-200 shrink-0"
          aria-label="Close Thoughts to Creation"
          data-testid="close-thoughts-to-creation"
        >
          <X className="w-4 h-4" />
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        {/* ================= CREATE / PLANNER VIEW ================= */}
        {mainTab === 'create' && (
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-6">
            {/* Multi-Agent Building Banner */}
            {isBuilding && pendingPlan && (
              <section className="rounded-2xl border border-cyan-400/40 bg-gradient-to-br from-[#0F1A3A] to-[#1A1238] p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 text-cyan-300 animate-spin shrink-0" />
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Building “{pendingPlan.title}” with 6 Collaborating Agents…
                    </h2>
                    <p className="text-xs text-slate-300">
                      Live workflow: Research → Design → Write → Structure → Build → Self-Test
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {CREATION_AGENTS_META.map((agent, idx) => {
                    const isActive = idx === buildPhaseIndex;
                    const isDone = idx < buildPhaseIndex;
                    return (
                      <div
                        key={agent.id}
                        className={`rounded-xl border p-2.5 text-left transition-all ${
                          isActive
                            ? 'border-cyan-300 bg-cyan-500/20 scale-[1.02]'
                            : isDone
                              ? 'border-emerald-400/40 bg-emerald-500/10'
                              : 'border-white/10 bg-white/5 opacity-70'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <AgentIcon id={agent.id} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{agent.name.replace(' Agent', '')}</span>
                        </div>
                        <div className="text-[10px] text-slate-300 mt-1">
                          {isActive ? 'Working…' : isDone ? 'Synced' : 'Queued'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Step 2: Project Plan Approval Screen */}
            {pendingPlan && !isBuilding && (
              <section
                className="rounded-2xl border border-violet-400/35 bg-[#0C122B] p-4 sm:p-6 space-y-5"
                data-testid="creation-plan-card"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="space-y-1 flex-1 min-w-[220px]">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                      <Sparkles className="w-3.5 h-3.5" />
                      AI Project Planner · Ready for Approval
                      {planModel && <span className="text-slate-400 normal-case">({planModel})</span>}
                    </div>
                    <input
                      type="text"
                      value={pendingPlan.title}
                      onChange={(e) => setPendingPlan({ ...pendingPlan, title: e.target.value })}
                      className="w-full bg-transparent border-b border-transparent focus:border-cyan-400 text-lg sm:text-xl font-bold text-white focus:outline-none py-0.5"
                      aria-label="Project title"
                    />
                    <p className="text-xs sm:text-sm text-slate-300">{pendingPlan.summary}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={pendingPlan.creationType}
                      onChange={(e) =>
                        setPendingPlan({ ...pendingPlan, creationType: e.target.value as CreationType })
                      }
                      className="rounded-lg bg-[#141C3C] border border-violet-400/30 text-xs text-slate-100 px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                      aria-label="Creation type"
                    >
                      {CREATION_TYPES_META.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setPendingPlan(null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-2 text-xs text-slate-200"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Edit Idea
                    </button>
                  </div>
                </div>

                {CREATION_TYPE_BY_ID[pendingPlan.creationType].honestNote && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100">
                    <Info className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <span>{CREATION_TYPE_BY_ID[pendingPlan.creationType].honestNote}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="rounded-xl border border-white/10 bg-[#101735] p-3.5 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300">Goal & Audience</h3>
                    <p className="text-xs text-slate-200">{pendingPlan.goal}</p>
                    <p className="text-[11px] text-slate-400">
                      <strong className="text-slate-200">Audience:</strong> {pendingPlan.targetAudience}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      <strong className="text-slate-200">Complexity:</strong> {pendingPlan.estimatedComplexity}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#101735] p-3.5 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">Technologies</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {pendingPlan.technologies.map((tech, idx) => (
                        <span
                          key={`${tech}-${idx}`}
                          className="rounded-md bg-cyan-500/15 border border-cyan-400/25 px-2 py-0.5 text-[11px] text-cyan-200"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300 pt-2">Key Features</h3>
                    <ul className="space-y-1 text-xs text-slate-300">
                      {pendingPlan.keyFeatures.slice(0, 6).map((f, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#101735] p-3.5 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">Roadmap</h3>
                    <ol className="space-y-1.5 text-xs text-slate-300">
                      {pendingPlan.roadmapSteps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                {/* Agent-Assigned Task Breakdown */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Multi-Agent Task Breakdown ({pendingPlan.tasks.length} tasks)
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pendingPlan.tasks.map((task) => {
                      const meta = CREATION_AGENT_BY_ID[task.agent];
                      return (
                        <div
                          key={task.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#111938] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold mb-1 ${meta.accentClass}`}
                            >
                              <AgentIcon id={task.agent} className="w-3 h-3" />
                              {meta.name}
                            </span>
                            <p className="text-xs text-slate-200">{task.title}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingPlan({
                                ...pendingPlan,
                                tasks: pendingPlan.tasks.filter((t) => t.id !== task.id),
                              })
                            }
                            className="p-1 text-slate-500 hover:text-rose-300 shrink-0"
                            aria-label={`Remove task ${task.title}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick Add Task */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={newTaskText}
                      onChange={(e) => setNewTaskText(e.target.value)}
                      placeholder="Add a custom requirement or task…"
                      className="flex-1 rounded-lg bg-[#0A1026] border border-white/15 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    />
                    <select
                      value={newTaskAgent}
                      onChange={(e) => setNewTaskAgent(e.target.value as CreationAgentId)}
                      className="rounded-lg bg-[#0A1026] border border-white/15 px-2.5 py-2 text-xs text-slate-200"
                    >
                      {CREATION_AGENTS_META.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newTaskText.trim()) return;
                        setPendingPlan({
                          ...pendingPlan,
                          tasks: [
                            ...pendingPlan.tasks,
                            {
                              id: `task-${Date.now()}`,
                              title: newTaskText.trim(),
                              agent: newTaskAgent,
                              status: 'pending',
                            },
                          ],
                        });
                        setNewTaskText('');
                      }}
                      className="rounded-lg border border-violet-400/40 bg-violet-600/25 hover:bg-violet-600/40 px-3 py-2 text-xs font-semibold text-white"
                    >
                      Add Task
                    </button>
                  </div>
                </div>

                {/* Optional Clarifying Questions */}
                {pendingPlan.clarifyingQuestions.length > 0 && (
                  <div className="rounded-xl border border-amber-400/25 bg-amber-500/5 p-3.5 space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Quick Clarifying Questions (Optional)
                    </h3>
                    {pendingPlan.clarifyingQuestions.map((q, idx) => (
                      <div key={idx} className="space-y-1">
                        <label className="text-xs text-slate-200 block">{q}</label>
                        <input
                          type="text"
                          value={answersToQuestions[q] ?? ''}
                          onChange={(e) =>
                            setAnswersToQuestions((prev) => ({ ...prev, [q]: e.target.value }))
                          }
                          placeholder="Your preference (optional)…"
                          className="w-full rounded-lg bg-[#0A1026] border border-white/15 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {buildError && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                    <span>{buildError}</span>
                    <button
                      type="button"
                      onClick={() => void handleApproveAndBuild({ forceRetry: true })}
                      className="rounded-lg bg-rose-500/30 hover:bg-rose-500/40 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Retry Build
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => void handleGeneratePlan({ forceRetry: true })}
                    disabled={isPlanning}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-slate-200 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isPlanning ? 'animate-spin' : ''}`} />
                    Re-plan with Answers
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApproveAndBuild()}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-900/30"
                    data-testid="approve-and-build-button"
                  >
                    <Wand2 className="w-4 h-4" />
                    Approve & Build Project
                  </button>
                </div>
              </section>
            )}

            {/* Step 1: Smart Idea Input */}
            {!pendingPlan && !isBuilding && (
              <>
                <section className="rounded-2xl border border-violet-500/25 bg-gradient-to-br from-[#0D142E] to-[#110F2E] p-4 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-white">
                        Turn any thought into a finished creation
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-300 mt-1">
                        Speak, type, upload a sketch/photo, or attach a document — MAX plans with you first, then 6 specialized AI agents build and self-test it.
                      </p>
                    </div>
                  </div>

                  <div className="relative">
                    <textarea
                      value={ideaText}
                      onChange={(e) => {
                        setIdeaText(e.target.value);
                        if (!attachedImage && !attachedDoc) setInputSource('text');
                      }}
                      rows={4}
                      placeholder="Describe what you want to create… (e.g., “Build a pitch deck for my solar backpack startup” or “Create a retro space shooter game playable on phone”)"
                      className="w-full rounded-xl bg-[#070B1A] border border-violet-400/30 focus:border-cyan-400 px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 resize-y"
                      data-testid="creation-idea-input"
                    />
                  </div>

                  {/* Multimodal Input Controls: Voice + Image + Document */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleStartVoice}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        isListening
                          ? 'border-rose-400 bg-rose-500/25 text-rose-100 animate-pulse'
                          : 'border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200'
                      }`}
                      data-testid="voice-to-creation-button"
                    >
                      {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      {isListening ? 'Stop Listening' : 'Voice-to-Creation'}
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none px-1">
                      <input
                        type="checkbox"
                        checked={voiceAutoPlan}
                        onChange={(e) => setVoiceAutoPlan(e.target.checked)}
                        className="rounded border-white/25 bg-[#070B1A] text-cyan-400"
                      />
                      Auto-plan when voice stops
                    </label>

                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/10 hover:bg-violet-500/20 px-3 py-2 text-xs font-semibold text-violet-200"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      Upload Image
                    </button>

                    <input
                      ref={docInputRef}
                      type="file"
                      accept=".txt,.md,.markdown,.csv,.json,.html,.css,.js,.ts,.py,.xml,.yml"
                      onChange={handleDocUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => docInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/10 hover:bg-violet-500/20 px-3 py-2 text-xs font-semibold text-violet-200"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Document
                    </button>

                    <div className="flex-1" />

                    <button
                      type="button"
                      onClick={() => void handleGeneratePlan()}
                      disabled={isPlanning}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-900/30 disabled:opacity-60"
                      data-testid="generate-plan-button"
                    >
                      {isPlanning ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      {isPlanning ? 'Analyzing Idea…' : 'Generate Project Plan'}
                    </button>
                  </div>

                  {/* Attachments Preview */}
                  {(attachedImage || attachedDoc) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {attachedImage && (
                        <div className="flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-[#0A1026] p-1.5 pr-2.5">
                          <img
                            src={attachedImage.previewUrl}
                            alt={attachedImage.name}
                            className="w-9 h-9 rounded-lg object-cover"
                          />
                          <div className="text-[11px]">
                            <div className="text-white font-semibold max-w-[160px] truncate">{attachedImage.name}</div>
                            <div className="text-cyan-300">Image attached</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAttachedImage(null)}
                            className="text-slate-400 hover:text-rose-300"
                            aria-label="Remove attached image"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      {attachedDoc && (
                        <div className="flex items-center gap-2 rounded-xl border border-violet-400/30 bg-[#0A1026] px-2.5 py-2">
                          <FileText className="w-4 h-4 text-violet-300 shrink-0" />
                          <div className="text-[11px]">
                            <div className="text-white font-semibold max-w-[160px] truncate">{attachedDoc.name}</div>
                            <div className="text-violet-300">{(attachedDoc.sizeBytes / 1024).toFixed(1)} KB text loaded</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAttachedDoc(null)}
                            className="text-slate-400 hover:text-rose-300"
                            aria-label="Remove attached document"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {voiceError && (
                    <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2">
                      {voiceError}
                    </p>
                  )}
                  {uploadNotice && (
                    <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2">
                      {uploadNotice}
                    </p>
                  )}
                  {planError && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200 bg-rose-500/10 border border-rose-400/35 rounded-xl px-3 py-2">
                      <span>{planError}</span>
                      <button
                        type="button"
                        onClick={() => void handleGeneratePlan({ forceRetry: true })}
                        className="rounded-lg bg-rose-500/30 hover:bg-rose-500/40 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </section>

                {/* 9 Creation Types Grid */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">Choose Creation Type (9 Engines)</h3>
                    <button
                      type="button"
                      onClick={() => setTypeHint('auto')}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        typeHint === 'auto'
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
                      }`}
                    >
                      Auto-Detect
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {CREATION_TYPES_META.map((item) => {
                      const selected = typeHint === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setTypeHint(item.id);
                            if (!ideaText.trim()) setIdeaText(item.exampleIdea);
                          }}
                          className={`group rounded-xl border p-3.5 text-left transition-all ${
                            selected
                              ? 'border-cyan-400 bg-cyan-500/15'
                              : 'border-white/10 bg-[#0C122B] hover:border-violet-400/50 hover:bg-[#12193A]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                              <CreationTypeIcon type={item.id} className="w-4 h-4 text-cyan-300" />
                              {item.label}
                            </span>
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/10 text-violet-200 shrink-0">
                              {item.outputBadge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">{item.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 6 Specialized Agents Showcase */}
                <section className="rounded-2xl border border-white/10 bg-[#0A1024] p-4 sm:p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
                    <Bot className="w-4 h-4" />
                    6 Collaborating AI Agents on Every Project
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {CREATION_AGENTS_META.map((agent) => (
                      <div key={agent.id} className={`rounded-xl border p-2.5 ${agent.accentClass}`}>
                        <div className="flex items-center gap-1.5 text-xs font-bold">
                          <AgentIcon id={agent.id} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{agent.name.replace(' Agent', '')}</span>
                        </div>
                        <p className="text-[10px] opacity-85 mt-1 leading-snug">{agent.role}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {/* ================= LIVE CREATION WORKSPACE ================= */}
        {mainTab === 'workspace' && activeProject && activeVersion && (
          <div className="flex flex-col h-full min-h-0">
            {/* Workspace Sub-header */}
            <div className="shrink-0 px-3 sm:px-5 py-2.5 border-b border-white/10 bg-[#0B122A] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <CreationTypeIcon type={activeProject.plan.creationType} className="w-4 h-4 text-cyan-300 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-white truncate">{activeProject.plan.title}</h2>
                  <p className="text-[11px] text-slate-400 truncate">
                    {activeVersion.label} · {CREATION_TYPE_BY_ID[activeProject.plan.creationType].label} · {activeProject.model}
                  </p>
                </div>
              </div>

              {/* Sub-Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                {(
                  [
                    { id: 'preview', label: 'Preview', icon: Eye },
                    { id: 'editor', label: 'Editor', icon: Code2 },
                    { id: 'agents', label: 'Agents (6)', icon: Bot },
                    {
                      id: 'tests',
                      label: `Tests (${testCounts.passed}/${testCounts.total})`,
                      icon: ShieldCheck,
                    },
                    {
                      id: 'versions',
                      label: `Versions (${activeProject.versions.length})`,
                      icon: History,
                    },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setWorkspaceTab(id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      workspaceTab === id
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-white'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {/* Export Actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                {activeProject.plan.creationType === 'presentation' && (
                  <button
                    type="button"
                    onClick={() => void handleExport('pptx')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600/80 hover:bg-violet-500 px-2.5 py-1.5 text-xs font-semibold text-white"
                    data-testid="export-pptx-button"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .PPTX
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleExport('html')}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-2.5 py-1.5 text-xs font-semibold text-cyan-100"
                >
                  <Download className="w-3.5 h-3.5" />
                  .HTML
                </button>
                {!usesCodeFilesForType(activeProject.plan.creationType) && (
                  <button
                    type="button"
                    onClick={() => void handleExport('md')}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-slate-100"
                  >
                    .MD
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleExport('json')}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2 py-1.5 text-xs text-slate-200"
                  title="Export full project JSON bundle"
                >
                  JSON
                </button>
                {onSpeakText && (
                  <button
                    type="button"
                    onClick={() => onSpeakText(`${activeProject.plan.title}. ${activeVersion.summary}`)}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-violet-300"
                    aria-label="Read project summary aloud"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {exportStatus && (
              <div className="shrink-0 px-4 py-1.5 bg-emerald-500/10 border-b border-emerald-400/25 text-[11px] text-emerald-200 flex items-center justify-between">
                <span>{exportStatus}</span>
                <button type="button" onClick={() => setExportStatus(null)} className="text-emerald-300">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {buildError && (
              <div className="shrink-0 px-4 py-2 bg-rose-500/15 border-b border-rose-400/30 text-xs text-rose-200 flex items-center justify-between gap-2">
                <span>{buildError}</span>
                <button type="button" onClick={() => setBuildError(null)} className="text-rose-200">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Workspace Body */}
            <div className="flex-1 min-h-0 overflow-y-auto bg-[#060916]">
              {/* PREVIEW */}
              {workspaceTab === 'preview' && (
                <div className="flex flex-col h-full min-h-[420px]">
                  <div className="shrink-0 px-3 py-2 border-b border-white/10 bg-[#0A1026] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('desktop')}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs ${
                          previewViewport === 'desktop'
                            ? 'bg-violet-500/30 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('mobile')}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs ${
                          previewViewport === 'mobile'
                            ? 'bg-violet-500/30 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        Phone
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRuntimeErrors([]);
                          setPreviewReloadKey((k) => k + 1);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2 py-1 text-xs text-slate-200"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Refresh
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      Isolated sandbox (allow-scripts only)
                    </div>
                  </div>

                  {runtimeErrors.length > 0 && (
                    <div className="shrink-0 px-3 py-2 bg-amber-500/10 border-b border-amber-400/25 space-y-1">
                      {runtimeErrors.map((err, i) => (
                        <div key={i} className="text-[11px] text-amber-200 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            <strong>[{err.kind}]</strong> {err.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex-1 flex justify-center p-2 sm:p-4 min-h-[380px]">
                    <iframe
                      key={`${activeVersion.id}-${previewReloadKey}`}
                      title={`Preview: ${activeProject.plan.title}`}
                      srcDoc={previewSrcDoc}
                      sandbox="allow-scripts"
                      className={`h-full min-h-[420px] rounded-xl border border-violet-400/25 bg-white transition-all ${
                        previewViewport === 'mobile' ? 'w-full max-w-[390px]' : 'w-full'
                      }`}
                    />
                  </div>
                </div>
              )}

              {/* EDITOR */}
              {workspaceTab === 'editor' && (
                <div className="max-w-5xl mx-auto p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {usesCodeFilesForType(activeProject.plan.creationType) ? (
                        (['html', 'css', 'js'] as const).map((tab) => (
                          <button
                            key={tab}
                            type="button"
                            onClick={() => setEditorFileTab(tab)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-bold uppercase ${
                              editorFileTab === tab
                                ? 'border-cyan-400 bg-cyan-500/20 text-white'
                                : 'border-white/15 bg-white/5 text-slate-300'
                            }`}
                          >
                            {tab}
                          </button>
                        ))
                      ) : (
                        <span className="text-xs font-semibold text-violet-300">
                          {activeProject.plan.creationType === 'presentation'
                            ? 'Slides Deck JSON Editor'
                            : activeProject.plan.creationType === 'storyboard'
                              ? 'Storyboard Scenes JSON Editor'
                              : 'Markdown Document Editor'}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyEditorChanges}
                      disabled={!editorDirty}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Save & Re-Test
                    </button>
                  </div>

                  {usesCodeFilesForType(activeProject.plan.creationType) ? (
                    <textarea
                      value={draftCode[editorFileTab]}
                      onChange={(e) => {
                        setDraftCode((prev) => ({ ...prev, [editorFileTab]: e.target.value }));
                        setEditorDirty(true);
                      }}
                      spellCheck={false}
                      className="w-full h-[460px] rounded-xl bg-[#0B1024] border border-violet-400/25 p-4 font-mono text-xs text-cyan-100 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
                    />
                  ) : activeProject.plan.creationType === 'presentation' ||
                    activeProject.plan.creationType === 'storyboard' ? (
                    <textarea
                      value={draftJson}
                      onChange={(e) => {
                        setDraftJson(e.target.value);
                        setEditorDirty(true);
                      }}
                      spellCheck={false}
                      className="w-full h-[460px] rounded-xl bg-[#0B1024] border border-violet-400/25 p-4 font-mono text-xs text-violet-100 focus:outline-none focus:ring-2 focus:ring-violet-400/50"
                    />
                  ) : (
                    <textarea
                      value={draftMarkdown}
                      onChange={(e) => {
                        setDraftMarkdown(e.target.value);
                        setEditorDirty(true);
                      }}
                      className="w-full h-[460px] rounded-xl bg-[#0B1024] border border-violet-400/25 p-4 text-sm text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
                    />
                  )}
                </div>
              )}

              {/* AGENTS */}
              {workspaceTab === 'agents' && (
                <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-white">6-Agent Collaboration Log</h3>
                    <p className="text-xs text-slate-400">
                      Every specialized agent contributed to {activeVersion.label}.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activeVersion.agents.map((contrib) => {
                      const meta = CREATION_AGENT_BY_ID[contrib.agent];
                      return (
                        <div
                          key={contrib.agent}
                          className="rounded-xl border border-white/10 bg-[#0D142E] p-4 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-bold ${meta.accentClass}`}>
                              <AgentIcon id={contrib.agent} className="w-3.5 h-3.5" />
                              {contrib.name}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                contrib.status === 'done'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {contrib.status === 'done' ? 'Completed' : 'Needs Review'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed">{contrib.summary}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {contrib.deliverables.map((d, idx) => (
                              <span
                                key={idx}
                                className="rounded bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] text-slate-300"
                              >
                                {d}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SELF-TESTS */}
              {workspaceTab === 'tests' && (
                <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0D142E] p-4">
                    <div>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <ShieldCheck className="w-5 h-5 text-emerald-400" />
                        Self-Testing & Verification Report
                      </h3>
                      <p className="text-xs text-slate-300 mt-1">
                        {testCounts.passed} of {testCounts.total} checks passed · {testCounts.errors} error(s) · {testCounts.warnings} warning(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRunSelfTests}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-semibold text-white"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Run Tests
                      </button>
                      {usesCodeFilesForType(activeProject.plan.creationType) &&
                        (testCounts.errors > 0 || testCounts.warnings > 0) && (
                          <button
                            type="button"
                            onClick={() => void handleAutoFix()}
                            disabled={isAutoFixing}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-60"
                          >
                            {isAutoFixing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Wrench className="w-3.5 h-3.5" />
                            )}
                            Auto-Fix with AI
                          </button>
                        )}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {activeVersion.testReport.map((check) => (
                      <div
                        key={check.id}
                        className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                          check.passed
                            ? 'border-emerald-400/25 bg-emerald-500/5'
                            : check.severity === 'error'
                              ? 'border-rose-400/40 bg-rose-500/10'
                              : 'border-amber-400/35 bg-amber-500/10'
                        }`}
                      >
                        {check.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : check.severity === 'error' ? (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-bold text-white">{check.name}</div>
                          <p className="text-xs text-slate-300">{check.message}</p>
                          {!check.passed && check.suggestion && (
                            <p className="text-[11px] text-cyan-200">
                              <strong>Suggested fix:</strong> {check.suggestion}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* VERSION HISTORY */}
              {workspaceTab === 'versions' && (
                <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-3">
                  <h3 className="text-base font-bold text-white">Version History</h3>
                  <div className="space-y-2">
                    {[...activeProject.versions].reverse().map((ver) => {
                      const isCurrent = ver.id === activeVersion.id;
                      return (
                        <div
                          key={ver.id}
                          className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                            isCurrent
                              ? 'border-cyan-400/50 bg-cyan-500/10'
                              : 'border-white/10 bg-[#0D142E]'
                          }`}
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-white">{ver.label}</span>
                              {isCurrent && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/25 text-cyan-200">
                                  Active
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-300">{ver.summary}</p>
                            <p className="text-[10px] text-slate-500">
                              {new Date(ver.createdAt).toLocaleString()}
                            </p>
                          </div>
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={() => {
                                persistProject({
                                  ...activeProject,
                                  activeVersionId: ver.id,
                                  updatedAt: new Date().toISOString(),
                                });
                                setWorkspaceTab('preview');
                              }}
                              className="rounded-lg border border-violet-400/35 bg-violet-600/25 hover:bg-violet-600/40 px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              Restore Version
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Edit & Regenerate Prompt Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleRefineBuild();
              }}
              className="shrink-0 p-2.5 sm:px-5 border-t border-violet-500/25 bg-[#0A0F24] flex items-center gap-2"
            >
              <input
                type="text"
                value={refinementText}
                onChange={(e) => setRefinementText(e.target.value)}
                placeholder="Ask MAX to refine or regenerate (e.g., “Add dark/light toggle”, “Expand slide 4 with pricing”, “Make it more playful”)…"
                className="flex-1 rounded-xl bg-[#070B1A] border border-violet-400/30 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
              />
              <button
                type="submit"
                disabled={isBuilding || !refinementText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 disabled:opacity-50 px-4 py-2.5 text-xs font-bold text-white shrink-0"
              >
                {isBuilding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Regenerate</span>
              </button>
            </form>
          </div>
        )}

        {/* ================= PROJECTS LIBRARY ================= */}
        {mainTab === 'projects' && (
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-white">Saved Creations ({savedProjects.length})</h2>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={projectsSearch}
                    onChange={(e) => setProjectsSearch(e.target.value)}
                    placeholder="Search projects…"
                    className="rounded-xl bg-[#0D142E] border border-white/15 pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setMainTab('create')}
                  className="rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-3.5 py-2 text-xs font-bold text-white"
                >
                  + New Creation
                </button>
              </div>
            </div>

            {filteredProjects.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0C122B] p-10 text-center space-y-3">
                <FileImage className="w-8 h-8 text-violet-400 mx-auto" />
                <p className="text-sm font-semibold text-white">No saved projects yet</p>
                <p className="text-xs text-slate-400">
                  Start from any idea in the Create tab — every approved project and its versions are saved automatically here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredProjects.map((proj) => {
                  const meta = CREATION_TYPE_BY_ID[proj.plan.creationType];
                  return (
                    <div
                      key={proj.id}
                      className="rounded-2xl border border-white/10 bg-[#0D142E] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
                            <CreationTypeIcon type={proj.plan.creationType} className="w-3.5 h-3.5" />
                            {meta.shortLabel}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {proj.versions.length} ver.
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-white line-clamp-1">{proj.plan.title}</h3>
                        <p className="text-xs text-slate-400 line-clamp-2">{proj.plan.summary}</p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProject(proj);
                            setMainTab('workspace');
                            setWorkspaceTab('preview');
                          }}
                          className="rounded-lg bg-violet-600/30 hover:bg-violet-600/50 border border-violet-400/35 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Open Workspace
                        </button>
                        {confirmDeleteId === proj.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const updated = deleteCreationProject(savedProjects, proj.id);
                                setSavedProjects(updated);
                                if (activeProject?.id === proj.id) setActiveProject(null);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-rose-600/80 px-2 py-1 text-[11px] font-bold text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-[11px] text-slate-400 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(proj.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10"
                            aria-label={`Delete project ${proj.plan.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
