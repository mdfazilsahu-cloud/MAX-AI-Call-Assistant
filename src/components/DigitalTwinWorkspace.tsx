import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  BarChart3,
  Bot,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  GitCompareArrows,
  Lightbulb,
  ListChecks,
  Loader2,
  MessageSquarePlus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  ApiError,
  isQuotaError,
  sendChatMessage,
} from '../services/api';
import {
  appendSeriesPoint,
  buildDeterministicSummary,
  buildInsightPrompt,
  buildTaskPlanPrompt,
  computeMetricDelta,
  DEFAULT_SIMULATION_PARAMS,
  evaluateScenario,
  loadTwinPlans,
  loadTwinSnapshots,
  parseTaskPlanReply,
  sampleSeriesPoint,
  saveTwinPlans,
  saveTwinSnapshots,
  SCENARIO_CATALOG,
  SCENARIO_LIST,
} from '../services/digitalTwinEngine';
import { retrieveRelevantMemories } from '../services/memoryBrain';
import { retrieveRelevantLearningRules } from '../services/selfImproving';
import { DigitalTwinSceneController } from '../three/DigitalTwinScene';
import type {
  SavedSimulationSnapshot,
  SimulationParamsMap,
  SimulationScenarioId,
  SimulationSeriesPoint,
  SimulationStateSnapshot,
  SimulationStatus,
  TwinInsightRecord,
  TwinTaskPlan,
  TwinTaskStep,
} from '../types/digitalTwin';
import type {
  DualBrainStatus,
  LanguageMode,
  LearningRule,
  MemoryItem,
  PersonalityMode,
  RobotEmotion,
} from '../types/robot';
import { FormattedMessage } from './FormattedMessage';

type TwinTabId = 'metrics' | 'planner' | 'insights' | 'compare';

interface DigitalTwinWorkspaceProps {
  open: boolean;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  memories: MemoryItem[];
  memoryEnabled: boolean;
  learningRules: LearningRule[];
  learningEnabled: boolean;
  onClose: () => void;
  onApplyRobotEmotion: (emotion: RobotEmotion) => void;
  onSpeakText: (text: string, lang: Exclude<LanguageMode, 'auto'>) => void;
  onSaveToChat: (userPrompt: string, maxReply: string, emotion: RobotEmotion, lang: Exclude<LanguageMode, 'auto'>, meta?: { source?: 'gemini' | 'backup'; model?: string }) => void;
  onGeminiError?: (err: unknown) => void;
  onGeminiRestored?: () => void;
  onDualBrainStatusChange?: (status: DualBrainStatus) => void;
}

const SPEED_OPTIONS = [0.5, 1, 2] as const;

const TASK_STARTERS: Record<SimulationScenarioId, string> = {
  smart_city: 'Reduce city peak emissions by 30% using EVs and solar microgrids',
  robot_building: 'Plan a 4-stage precision assembly workflow for a helper robot',
  space_launch: 'Prepare a launch checklist for a 15-ton low-Earth orbit satellite',
};

function ScenarioIcon({ id, className = 'w-4 h-4' }: { id: SimulationScenarioId; className?: string }) {
  if (id === 'smart_city') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
        <path d="M3 21h18M5 21V9l4-2v14M9 21V5l6-2v18M15 21v-9l4 2v7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (id === 'robot_building') {
    return <Bot className={className} aria-hidden="true" />;
  }
  return <Rocket className={className} aria-hidden="true" />;
}

/** Lightweight inline SVG real-time dual-line telemetry chart (zero extra dependencies) */
function LiveTelemetryChart({
  data,
  primaryLabel,
  secondaryLabel,
  primaryUnit,
  secondaryUnit,
}: {
  data: SimulationSeriesPoint[];
  primaryLabel: string;
  secondaryLabel: string;
  primaryUnit: string;
  secondaryUnit: string;
}) {
  const width = 340;
  const height = 108;
  const padX = 8;
  const padY = 10;

  if (data.length < 2) {
    return (
      <div className="h-[118px] rounded-xl border border-violet-400/15 bg-[#080d22] flex items-center justify-center text-xs text-slate-400">
        Press Start to stream live simulation curves
      </div>
    );
  }

  const maxPrimary = Math.max(10, ...data.map((d) => d.primary));
  const maxSecondary = Math.max(10, ...data.map((d) => d.secondary));

  const toPoints = (getter: (d: SimulationSeriesPoint) => number, maxVal: number) =>
    data
      .map((d, i) => {
        const x = padX + (i / Math.max(1, data.length - 1)) * (width - padX * 2);
        const y = height - padY - (Math.max(0, getter(d)) / maxVal) * (height - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const pLine = toPoints((d) => d.primary, maxPrimary);
  const sLine = toPoints((d) => d.secondary, maxSecondary);
  const latest = data[data.length - 1];
  const areaPoints = `${padX},${height - padY} ${pLine} ${width - padX},${height - padY}`;

  return (
    <div className="rounded-xl border border-violet-400/15 bg-[#080d22] p-3">
      <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-sky-300 font-medium truncate">
            {primaryLabel}: <span className="tabular-nums text-white">{latest.primary.toFixed(1)}{primaryUnit}</span>
          </span>
          <span className="text-violet-300 font-medium truncate">
            {secondaryLabel}: <span className="tabular-nums text-white">{latest.secondary.toFixed(1)}{secondaryUnit}</span>
          </span>
        </div>
        <span className="text-slate-400 tabular-nums shrink-0">{latest.t.toFixed(1)}s</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[96px]" role="img" aria-label={`${primaryLabel} and ${secondaryLabel} live chart`}>
        <defs>
          <linearGradient id="twinPrimaryFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1={padX}
            x2={width - padX}
            y1={padY + f * (height - padY * 2)}
            y2={padY + f * (height - padY * 2)}
            stroke="rgba(148,163,184,0.12)"
            strokeWidth="1"
          />
        ))}
        <polygon points={areaPoints} fill="url(#twinPrimaryFill)" />
        <polyline fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={pLine} />
        <polyline fill="none" stroke="#a78bfa" strokeWidth="1.9" strokeDasharray="4 3" strokeLinecap="round" strokeLinejoin="round" points={sLine} />
      </svg>
    </div>
  );
}

export function DigitalTwinWorkspace({
  open,
  languageMode,
  personalityMode,
  memories,
  memoryEnabled,
  learningRules,
  learningEnabled,
  onClose,
  onApplyRobotEmotion,
  onSpeakText,
  onSaveToChat,
  onGeminiError,
  onGeminiRestored,
  onDualBrainStatusChange,
}: DigitalTwinWorkspaceProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DigitalTwinSceneController | null>(null);

  const [contextLost, setContextLost] = useState(false);
  const [scenarioId, setScenarioId] = useState<SimulationScenarioId>('smart_city');
  const [paramsMap, setParamsMap] = useState<SimulationParamsMap>(DEFAULT_SIMULATION_PARAMS);
  const [status, setStatus] = useState<SimulationStatus>('ready');
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [activeTab, setActiveTab] = useState<TwinTabId>('metrics');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [expandLabMobile, setExpandLabMobile] = useState(false);

  // Live simulation state
  const elapsedRef = useRef(0);
  const [simSnapshot, setSimSnapshot] = useState<SimulationStateSnapshot>(() => {
    const initial = evaluateScenario('smart_city', DEFAULT_SIMULATION_PARAMS.smart_city, 0);
    return {
      ...initial,
      status: 'ready',
      history: [sampleSeriesPoint('smart_city', initial)],
    };
  });

  // Snapshots for side-by-side comparison
  const [snapshots, setSnapshots] = useState<SavedSimulationSnapshot[]>(() => loadTwinSnapshots());
  const [selectedCompareId, setSelectedCompareId] = useState<string>('');
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);

  // Task Planner state (persisted locally)
  const [plans, setPlans] = useState<TwinTaskPlan[]>(() => loadTwinPlans());
  const [taskGoal, setTaskGoal] = useState('');
  const [customStepText, setCustomStepText] = useState('');
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<{ message: string; isQuota?: boolean } | null>(null);

  // AI Insights state (manual trigger to avoid unnecessary API calls)
  const [insightsMap, setInsightsMap] = useState<Partial<Record<SimulationScenarioId, TwinInsightRecord>>>({});
  const [isGeneratingInsight, setIsGeneratingInsight] = useState(false);
  const [insightError, setInsightError] = useState<{ message: string; isQuota?: boolean } | null>(null);

  // Refs synced for the animation timer
  const statusRef = useRef(status);
  const speedRef = useRef(speed);
  const scenarioRef = useRef(scenarioId);
  const paramsRef = useRef(paramsMap);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);
  useEffect(() => {
    scenarioRef.current = scenarioId;
  }, [scenarioId]);
  useEffect(() => {
    paramsRef.current = paramsMap;
  }, [paramsMap]);

  // Persist plans & snapshots safely
  useEffect(() => {
    saveTwinPlans(plans);
  }, [plans]);
  useEffect(() => {
    saveTwinSnapshots(snapshots);
  }, [snapshots]);

  // Mount Three.js scene only while modal is open so WebGL resources are freed when closed
  useEffect(() => {
    if (!open) return;
    const container = canvasMountRef.current;
    if (!container) return;

    let ctrl: DigitalTwinSceneController | null = null;
    try {
      ctrl = new DigitalTwinSceneController(container, {
        onContextLost: () => setContextLost(true),
        onContextRestored: () => setContextLost(false),
      });
      sceneRef.current = ctrl;
      ctrl.setState({
        scenarioId: scenarioRef.current,
        status: statusRef.current,
        visual: simSnapshot.visual,
        progress: simSnapshot.progress,
      });
    } catch {
      setContextLost(true);
    }

    return () => {
      ctrl?.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Push latest visual state to Three.js controller whenever it changes
  useEffect(() => {
    sceneRef.current?.setState({
      scenarioId,
      status,
      visual: simSnapshot.visual,
      progress: simSnapshot.progress,
    });
  }, [scenarioId, status, simSnapshot.visual, simSnapshot.progress]);

  // Real-time deterministic simulation tick (runs smoothly at ~10 Hz React updates while 3D runs at 60 fps)
  useEffect(() => {
    if (!open || status !== 'running') return;

    let lastTime = performance.now();
    const interval = window.setInterval(() => {
      if (statusRef.current !== 'running') return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.25) * speedRef.current;
      lastTime = now;

      const curId = scenarioRef.current;
      const meta = SCENARIO_CATALOG[curId];
      const nextElapsed = Math.min(meta.durationSec, elapsedRef.current + dt);
      elapsedRef.current = nextElapsed;

      const nextEval = evaluateScenario(curId, paramsRef.current[curId], nextElapsed);
      const reachedEnd = nextElapsed >= meta.durationSec || nextEval.progress >= 100;
      const nextStatus: SimulationStatus = reachedEnd ? 'completed' : 'running';

      setSimSnapshot((prev) => ({
        ...nextEval,
        status: nextStatus,
        history: appendSeriesPoint(prev.history, sampleSeriesPoint(curId, nextEval)),
      }));

      if (reachedEnd) {
        statusRef.current = 'completed';
        setStatus('completed');
        onApplyRobotEmotion('excited');
      }
    }, 110);

    return () => window.clearInterval(interval);
  }, [open, status, onApplyRobotEmotion]);

  // Re-evaluate metrics immediately whenever user adjusts sliders while ready/paused/completed
  const updateParam = useCallback(
    <S extends SimulationScenarioId, K extends keyof SimulationParamsMap[S]>(
      sId: S,
      key: K,
      value: SimulationParamsMap[S][K],
    ) => {
      setParamsMap((prev) => {
        const updated = {
          ...prev,
          [sId]: { ...prev[sId], [key]: value },
        };
        if (sId === scenarioRef.current) {
          const evalRes = evaluateScenario(sId, updated[sId], elapsedRef.current);
          setSimSnapshot((cur) => ({
            ...evalRes,
            status: statusRef.current,
            history:
              elapsedRef.current === 0
                ? [sampleSeriesPoint(sId, evalRes)]
                : cur.history,
          }));
        }
        return updated;
      });
    },
    [],
  );

  const handleSelectScenario = useCallback((nextId: SimulationScenarioId) => {
    setScenarioId(nextId);
    scenarioRef.current = nextId;
    elapsedRef.current = 0;
    statusRef.current = 'ready';
    setStatus('ready');
    setInsightError(null);
    const evalRes = evaluateScenario(nextId, paramsRef.current[nextId], 0);
    setSimSnapshot({
      ...evalRes,
      status: 'ready',
      history: [sampleSeriesPoint(nextId, evalRes)],
    });
  }, []);

  const handleApplyPreset = useCallback(
    (presetParams: SimulationParamsMap[SimulationScenarioId]) => {
      const curId = scenarioRef.current;
      setParamsMap((prev) => ({
        ...prev,
        [curId]: presetParams,
      }));
      elapsedRef.current = 0;
      const evalRes = evaluateScenario(curId, presetParams, 0);
      setSimSnapshot({
        ...evalRes,
        status: 'ready',
        history: [sampleSeriesPoint(curId, evalRes)],
      });
      statusRef.current = 'ready';
      setStatus('ready');
    },
    [],
  );

  const handleStart = useCallback(() => {
    if (statusRef.current === 'completed') {
      elapsedRef.current = 0;
      const evalRes = evaluateScenario(scenarioRef.current, paramsRef.current[scenarioRef.current], 0);
      setSimSnapshot({
        ...evalRes,
        status: 'running',
        history: [sampleSeriesPoint(scenarioRef.current, evalRes)],
      });
    }
    statusRef.current = 'running';
    setStatus('running');
    onApplyRobotEmotion('happy');
  }, [onApplyRobotEmotion]);

  const handlePause = useCallback(() => {
    statusRef.current = 'paused';
    setStatus('paused');
  }, []);

  const handleReset = useCallback(() => {
    elapsedRef.current = 0;
    statusRef.current = 'ready';
    setStatus('ready');
    const curId = scenarioRef.current;
    const evalRes = evaluateScenario(curId, paramsRef.current[curId], 0);
    setSimSnapshot({
      ...evalRes,
      status: 'ready',
      history: [sampleSeriesPoint(curId, evalRes)],
    });
  }, []);

  const handleSaveSnapshot = useCallback(() => {
    const curId = scenarioRef.current;
    const meta = SCENARIO_CATALOG[curId];
    const existingForScenario = snapshots.filter((s) => s.scenarioId === curId).length;
    const newSnap: SavedSimulationSnapshot = {
      id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${meta.shortLabel} Run #${existingForScenario + 1}`,
      scenarioId: curId,
      params: paramsRef.current[curId],
      metrics: simSnapshot.metrics,
      stageLabel: simSnapshot.stageLabel,
      elapsedSec: simSnapshot.elapsedSec,
      progress: simSnapshot.progress,
      savedAt: Date.now(),
    };
    setSnapshots((prev) => [newSnap, ...prev].slice(0, 10));
    setSelectedCompareId(newSnap.id);
    setSnapshotNotice(`Saved "${newSnap.name}"`);
    window.setTimeout(() => setSnapshotNotice(null), 2200);
  }, [simSnapshot, snapshots]);

  const scenarioSnapshots = useMemo(
    () => snapshots.filter((s) => s.scenarioId === scenarioId),
    [snapshots, scenarioId],
  );

  const activeCompareSnapshot = useMemo(() => {
    const direct = scenarioSnapshots.find((s) => s.id === selectedCompareId);
    return direct || scenarioSnapshots[0] || null;
  }, [scenarioSnapshots, selectedCompareId]);

  const deterministicSummary = useMemo(
    () => buildDeterministicSummary(scenarioId, simSnapshot.metrics, simSnapshot.stageLabel),
    [scenarioId, simSnapshot.metrics, simSnapshot.stageLabel],
  );

  const handleGenerateInsight = useCallback(async () => {
    if (isGeneratingInsight) return;
    setIsGeneratingInsight(true);
    setInsightError(null);
    try {
      const prompt = buildInsightPrompt(
        scenarioId,
        paramsMap[scenarioId],
        simSnapshot,
        activeCompareSnapshot,
      );
      const relevantMems = memoryEnabled
        ? retrieveRelevantMemories(prompt, memories, { limit: 3 }).relevantMemories
        : [];
      const relevantRules = learningEnabled
        ? retrieveRelevantLearningRules(prompt, learningRules, { limit: 3 })
        : [];
      const res = await sendChatMessage(prompt, [], languageMode, {
        personalityMode,
        memories: relevantMems.map((m) => ({ id: m.id, category: m.category, content: m.content })),
        learningRules: relevantRules.map((r) => ({ id: r.id, category: r.category, rule: r.rule })),
      });
      if (res.dualBrain) onDualBrainStatusChange?.(res.dualBrain);
      onGeminiRestored?.();
      setInsightsMap((prev) => ({
        ...prev,
        [scenarioId]: {
          scenarioId,
          text: res.reply,
          speechText: res.speechText || res.reply,
          source: res.source === 'backup' ? 'backup' : 'gemini',
          model: res.model,
          generatedAt: Date.now(),
        },
      }));
      onApplyRobotEmotion(res.emotion || 'happy');
    } catch (err) {
      onGeminiError?.(err);
      const message =
        err instanceof Error ? err.message : 'Unable to reach Gemini AI right now.';
      setInsightError({
        message,
        isQuota: isQuotaError(err) || (err instanceof ApiError && err.status === 429),
      });
    } finally {
      setIsGeneratingInsight(false);
    }
  }, [
    isGeneratingInsight,
    scenarioId,
    paramsMap,
    simSnapshot,
    activeCompareSnapshot,
    memoryEnabled,
    memories,
    learningEnabled,
    learningRules,
    languageMode,
    personalityMode,
    onDualBrainStatusChange,
    onGeminiRestored,
    onApplyRobotEmotion,
    onGeminiError,
  ]);

  const handleGeneratePlan = useCallback(
    async (e?: FormEvent) => {
      e?.preventDefault();
      const trimmed = taskGoal.trim();
      if (!trimmed || isPlanning) return;
      setIsPlanning(true);
      setPlanError(null);
      try {
        const prompt = buildTaskPlanPrompt(trimmed, scenarioId);
        const res = await sendChatMessage(prompt, [], languageMode, {
          personalityMode,
        });
        if (res.dualBrain) onDualBrainStatusChange?.(res.dualBrain);
        onGeminiRestored?.();
        const plan = parseTaskPlanReply(
          res.reply,
          trimmed,
          scenarioId,
          res.source === 'backup' ? 'backup' : 'gemini',
          res.model,
        );
        setPlans((prev) => [plan, ...prev].slice(0, 12));
        setTaskGoal('');
        onApplyRobotEmotion('happy');
      } catch (err) {
        onGeminiError?.(err);
        const message =
          err instanceof Error ? err.message : 'Could not generate task plan.';
        setPlanError({
          message,
          isQuota: isQuotaError(err) || (err instanceof ApiError && err.status === 429),
        });
      } finally {
        setIsPlanning(false);
      }
    },
    [
      taskGoal,
      isPlanning,
      scenarioId,
      languageMode,
      personalityMode,
      onDualBrainStatusChange,
      onGeminiRestored,
      onApplyRobotEmotion,
      onGeminiError,
    ],
  );

  const activePlan = useMemo(
    () => plans.find((p) => p.scenarioId === scenarioId) || plans[0] || null,
    [plans, scenarioId],
  );

  const toggleStepDone = useCallback((planId: string, stepId: string) => {
    setPlans((prev) =>
      prev.map((p) =>
        p.id === planId
          ? {
              ...p,
              steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)),
            }
          : p,
      ),
    );
  }, []);

  const addCustomStep = useCallback(
    (planId: string) => {
      const title = customStepText.trim();
      if (!title) return;
      const newStep: TwinTaskStep = {
        id: `step-user-${Date.now()}`,
        title: title.slice(0, 90),
        detail: 'Added manually in Digital Twin Task Planner.',
        estimate: '15 min',
        priority: 'medium',
        done: false,
      };
      setPlans((prev) =>
        prev.map((p) => (p.id === planId ? { ...p, steps: [...p.steps, newStep] } : p)),
      );
      setCustomStepText('');
    },
    [customStepText],
  );

  const removePlan = useCallback((planId: string) => {
    setPlans((prev) => prev.filter((p) => p.id !== planId));
  }, []);

  // Keyboard shortcuts: Esc closes modal, H toggles dock
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (e.key === 'Escape') onClose();
      if (!inInput && (e.key === 'h' || e.key === 'H')) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const meta = SCENARIO_CATALOG[scenarioId];
  const currentInsight = insightsMap[scenarioId] || null;
  const resolvedLang: Exclude<LanguageMode, 'auto'> =
    languageMode === 'auto' ? 'english' : languageMode;

  const statusLabel =
    status === 'running'
      ? 'Running'
      : status === 'paused'
        ? 'Paused'
        : status === 'completed'
          ? 'Completed'
          : 'Ready';

  const statusColor =
    status === 'running'
      ? 'text-emerald-300'
      : status === 'paused'
        ? 'text-amber-300'
        : status === 'completed'
          ? 'text-sky-300'
          : 'text-violet-200';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#060A1C] text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="Digital Twin MAX Virtual Lab"
    >
      {/* Compact single-row header */}
      <header className="shrink-0 flex items-center justify-between gap-4 px-3 sm:px-5 py-2.5 border-b border-violet-400/20 bg-[#070B1E]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Digital Twin MAX
          </span>
          <span className="hidden sm:inline text-xs text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className={`hidden sm:inline text-xs font-medium whitespace-nowrap shrink-0 ${statusColor}`}>
            {statusLabel}
          </span>
          <span className="hidden md:inline text-xs text-slate-400 truncate">
            {meta.label} — {simSnapshot.stageLabel}
          </span>
        </div>

        {/* Scenario switcher on wide desktop */}
        <nav className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-[#0D1330] border border-violet-400/15">
          {SCENARIO_LIST.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => handleSelectScenario(sc.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                scenarioId === sc.id
                  ? 'bg-violet-600/35 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <ScenarioIcon id={sc.id} className="w-3.5 h-3.5" />
              <span>{sc.shortLabel}</span>
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpandLabMobile((v) => !v)}
            className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-violet-400/25 bg-[#12193A] text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
          >
            {expandLabMobile ? 'Show Panel' : 'Full 3D'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-violet-400/25 bg-[#12193A] hover:bg-[#1B2452] text-slate-200 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            aria-label="Close Digital Twin MAX"
            title="Close Digital Twin MAX"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main split: 3D Virtual Lab + Inspector Panel */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* 3D Virtual Lab Viewport */}
        <section
          className={`relative shrink-0 lg:shrink lg:flex-1 min-w-0 overflow-hidden bg-[#060A1C] ${
            expandLabMobile ? 'h-[calc(100dvh-57px)]' : 'h-[40dvh] min-h-[250px] lg:h-full'
          }`}
          aria-label="Interactive 3D Virtual Lab"
        >
          {/* Isolated WebGL mount container */}
          <div ref={canvasMountRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />

          {contextLost && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#080C22] p-6 text-center">
              <p className="font-display text-lg font-semibold text-white">3D Lab Paused</p>
              <p className="text-xs text-slate-400 mt-1">WebGL context is recovering…</p>
            </div>
          )}

          {/* Subtle top-left readout (no blur over WebGL, no pills) */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-col gap-0.5 bg-[#070B1E]/85 border border-violet-400/20 rounded-xl px-3 py-2 max-w-[78vw]">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-white">{meta.shortLabel}</span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-sky-300 tabular-nums">{Math.round(simSnapshot.progress)}%</span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-slate-300 truncate">{simSnapshot.stageLabel}</span>
            </div>
            <span className="text-[11px] text-slate-400">
              Drag to orbit · Scroll to zoom · {simSnapshot.elapsedSec.toFixed(1)}s / {meta.durationSec}s
            </span>
          </div>

          {/* Mobile scenario pills inside top-right corner */}
          <div className="lg:hidden absolute top-3 right-3 z-10 flex items-center gap-1 p-1 rounded-xl bg-[#070B1E]/90 border border-violet-400/20">
            {SCENARIO_LIST.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => handleSelectScenario(sc.id)}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors ${
                  scenarioId === sc.id
                    ? 'bg-violet-600/50 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
                aria-label={sc.label}
                title={sc.label}
              >
                <ScenarioIcon id={sc.id} className="w-4 h-4" />
              </button>
            ))}
          </div>

          {/* Unified collapsible bottom control dock (zero viewport occlusion!) */}
          <div className="pointer-events-none absolute bottom-3 left-0 right-0 z-10 flex flex-col items-center px-3">
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="pointer-events-auto mb-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-t-lg bg-[#0B1026]/92 border border-b-0 border-violet-400/25 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
              aria-label={dockCollapsed ? 'Show Controls' : 'Hide Controls'}
            >
              {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{dockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
            </button>

            {!dockCollapsed && (
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-2.5 py-2 rounded-2xl bg-[#0A0F26]/95 border border-violet-400/25 shadow-2xl max-w-[min(780px,96%)]">
                {status !== 'running' ? (
                  <button
                    type="button"
                    onClick={handleStart}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-[#061126] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{status === 'paused' ? 'Resume' : 'Start'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePause}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-amber-500/90 hover:bg-amber-400 text-[#111322] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                  >
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-[#151D44] hover:bg-[#1E295E] border border-violet-400/20 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleSaveSnapshot();
                    setActiveTab('compare');
                    setExpandLabMobile(false);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-[#151D44] hover:bg-[#1E295E] border border-violet-400/20 text-xs font-medium text-violet-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <GitCompareArrows className="w-3.5 h-3.5 text-violet-300" />
                  <span>Compare</span>
                </button>

                <div className="hidden sm:flex items-center gap-1 pl-1 border-l border-violet-400/20">
                  {SPEED_OPTIONS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                        speed === sp
                          ? 'bg-violet-600/45 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => sceneRef.current?.resetCamera()}
                  className="inline-flex items-center justify-center min-h-[38px] px-2.5 rounded-xl bg-[#151D44] hover:bg-[#1E295E] border border-violet-400/20 text-slate-300 hover:text-white transition-colors shrink-0"
                  title="Reset 3D Camera"
                  aria-label="Reset 3D Camera"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Right / Bottom Structured Inspector Panel */}
        <aside
          className={`${
            expandLabMobile ? 'hidden lg:flex' : 'flex'
          } flex-1 min-h-0 lg:flex-none lg:w-[400px] xl:w-[430px] flex-col border-t lg:border-t-0 lg:border-l border-violet-400/20 bg-[#0A0F24]`}
          aria-label="Simulation Controls, Task Planner, Insights, and Comparison"
        >
          {/* Inspector Tabs */}
          <div className="shrink-0 grid grid-cols-4 border-b border-violet-400/15 bg-[#080C1E] p-1 gap-1">
            {(
              [
                { id: 'metrics', label: 'Lab', icon: BarChart3 },
                { id: 'planner', label: 'Planner', icon: ListChecks },
                { id: 'insights', label: 'Insights', icon: Lightbulb },
                { id: 'compare', label: 'Compare', icon: GitCompareArrows },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    active
                      ? 'bg-violet-600/35 text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Tab Body */}
          <div className="flex-1 min-h-0 overflow-y-auto chat-scroll p-4 space-y-5">
            {snapshotNotice && (
              <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200">
                {snapshotNotice}
              </div>
            )}

            {/* LAB / METRICS TAB */}
            {activeTab === 'metrics' && (
              <>
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">{meta.label}</h2>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{meta.description}</p>
                </div>

                {/* Quick Presets */}
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-slate-400">Scenario presets</div>
                  <div className="flex flex-wrap gap-1.5">
                    {meta.presets.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => handleApplyPreset(preset.params)}
                        className="px-2.5 py-1.5 rounded-lg border border-violet-400/20 bg-[#12193A] hover:bg-[#1C2656] text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap"
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Scenario-specific Interactive Controls */}
                <div className="space-y-3 rounded-xl border border-violet-400/15 bg-[#0D1330] p-3.5">
                  {scenarioId === 'smart_city' && (
                    <>
                      <SliderField
                        label="EV Adoption"
                        value={paramsMap.smart_city.evAdoption}
                        min={0}
                        max={100}
                        step={1}
                        suffix="%"
                        onChange={(v) => updateParam('smart_city', 'evAdoption', v)}
                      />
                      <SliderField
                        label="Renewable Grid"
                        value={paramsMap.smart_city.renewableGrid}
                        min={10}
                        max={100}
                        step={1}
                        suffix="%"
                        onChange={(v) => updateParam('smart_city', 'renewableGrid', v)}
                      />
                      <SliderField
                        label="Traffic Load"
                        value={paramsMap.smart_city.trafficLoad}
                        min={20}
                        max={100}
                        step={1}
                        suffix="%"
                        onChange={(v) => updateParam('smart_city', 'trafficLoad', v)}
                      />
                    </>
                  )}
                  {scenarioId === 'robot_building' && (
                    <>
                      <SliderField
                        label="Arm Speed"
                        value={paramsMap.robot_building.armSpeed}
                        min={30}
                        max={100}
                        step={1}
                        suffix="%"
                        onChange={(v) => updateParam('robot_building', 'armSpeed', v)}
                      />
                      <SliderField
                        label="Precision Target"
                        value={paramsMap.robot_building.precisionTarget}
                        min={85}
                        max={99.9}
                        step={0.1}
                        suffix="%"
                        onChange={(v) => updateParam('robot_building', 'precisionTarget', v)}
                      />
                      <SliderField
                        label="Parallel Units"
                        value={paramsMap.robot_building.parallelUnits}
                        min={1}
                        max={4}
                        step={1}
                        suffix=" units"
                        onChange={(v) => updateParam('robot_building', 'parallelUnits', v)}
                      />
                    </>
                  )}
                  {scenarioId === 'space_launch' && (
                    <>
                      <SliderField
                        label="Engine Thrust"
                        value={paramsMap.space_launch.thrustPercent}
                        min={70}
                        max={120}
                        step={1}
                        suffix="%"
                        onChange={(v) => updateParam('space_launch', 'thrustPercent', v)}
                      />
                      <SliderField
                        label="Payload Mass"
                        value={paramsMap.space_launch.payloadMassTons}
                        min={5}
                        max={40}
                        step={1}
                        suffix=" t"
                        onChange={(v) => updateParam('space_launch', 'payloadMassTons', v)}
                      />
                      <SliderField
                        label="Launch Angle"
                        value={paramsMap.space_launch.launchAngleDeg}
                        min={65}
                        max={89}
                        step={1}
                        suffix="°"
                        onChange={(v) => updateParam('space_launch', 'launchAngleDeg', v)}
                      />
                    </>
                  )}
                </div>

                {/* Real-time inline chart */}
                <LiveTelemetryChart
                  data={simSnapshot.history}
                  primaryLabel={meta.primarySeriesLabel}
                  secondaryLabel={meta.secondarySeriesLabel}
                  primaryUnit={meta.primaryUnit}
                  secondaryUnit={meta.secondaryUnit}
                />

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-2 gap-2.5">
                  {simSnapshot.metrics.map((m) => (
                    <div
                      key={m.key}
                      className="rounded-xl border border-violet-400/15 bg-[#0D1330] p-3"
                    >
                      <div className="text-[11px] text-slate-400 truncate">{m.label}</div>
                      <div className="font-display text-base font-semibold text-white tabular-nums mt-0.5">
                        {m.displayValue}
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden mt-2">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400 transition-transform duration-150 origin-left"
                          style={{ width: `${Math.max(4, Math.min(100, m.normalized))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleSaveSnapshot}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[40px] rounded-xl border border-violet-400/25 bg-[#12193A] hover:bg-[#1C2656] text-xs font-medium text-violet-100 transition-colors"
                >
                  <Save className="w-3.5 h-3.5 text-sky-300" />
                  <span>Save Snapshot for Comparison</span>
                </button>
              </>
            )}

            {/* TASK PLANNER TAB */}
            {activeTab === 'planner' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">Task Planner</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    MAX breaks your goal into ordered, trackable steps using Gemini AI.
                  </p>
                </div>

                <form onSubmit={(e) => void handleGeneratePlan(e)} className="space-y-2.5">
                  <textarea
                    value={taskGoal}
                    onChange={(e) => setTaskGoal(e.target.value)}
                    rows={3}
                    placeholder={TASK_STARTERS[scenarioId]}
                    className="w-full rounded-xl border border-violet-400/25 bg-[#0D1330] px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400 resize-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isPlanning || !taskGoal.trim()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-[#061126] text-xs font-semibold transition-colors"
                    >
                      {isPlanning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ListChecks className="w-3.5 h-3.5" />
                      )}
                      <span>{isPlanning ? 'Planning…' : 'Generate Plan'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskGoal(TASK_STARTERS[scenarioId])}
                      className="min-h-[40px] px-3 rounded-xl border border-violet-400/25 bg-[#12193A] hover:bg-[#1C2656] text-xs text-slate-200 whitespace-nowrap"
                    >
                      Example
                    </button>
                  </div>
                </form>

                {planError && (
                  <div className="rounded-xl border border-rose-400/35 bg-rose-950/50 p-3 text-xs text-rose-100 space-y-2">
                    <p>{planError.message}</p>
                    <button
                      type="button"
                      onClick={() => void handleGeneratePlan()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-white"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Gemini</span>
                    </button>
                  </div>
                )}

                {activePlan ? (
                  <div className="space-y-3 rounded-xl border border-violet-400/20 bg-[#0D1330] p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-xs font-semibold text-white leading-snug">
                          {activePlan.goal}
                        </h3>
                        <p className="text-[11px] text-slate-400 mt-1">{activePlan.summary}</p>
                        <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                          {activePlan.steps.filter((s) => s.done).length} of {activePlan.steps.length} complete
                          {activePlan.model ? ` · ${activePlan.model}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onSpeakText(
                              `${activePlan.goal}. ${activePlan.steps.map((s, i) => `Step ${i + 1}: ${s.title}.`).join(' ')}`,
                              resolvedLang,
                            )
                          }
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-violet-400/20 bg-[#151D44] hover:bg-[#1E295E] text-sky-300"
                          title="Speak plan"
                          aria-label="Speak plan"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePlan(activePlan.id)}
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-violet-400/20 bg-[#151D44] hover:bg-rose-950/60 text-slate-300 hover:text-rose-200"
                          title="Delete plan"
                          aria-label="Delete plan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <ol className="space-y-2">
                      {activePlan.steps.map((step, idx) => (
                        <li
                          key={step.id}
                          className="flex items-start gap-2.5 rounded-lg border border-violet-400/12 bg-[#090E24] p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => toggleStepDone(activePlan.id, step.id)}
                            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              step.done
                                ? 'bg-emerald-500 border-emerald-400 text-[#051510]'
                                : 'border-slate-500 hover:border-sky-400'
                            }`}
                            aria-label={step.done ? `Mark step ${idx + 1} incomplete` : `Mark step ${idx + 1} complete`}
                          >
                            {step.done && <Check className="w-3.5 h-3.5" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span
                                className={`text-xs font-medium ${
                                  step.done ? 'line-through text-slate-500' : 'text-slate-100'
                                }`}
                              >
                                {idx + 1}. {step.title}
                              </span>
                              <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                {step.estimate}
                              </span>
                            </div>
                            {step.detail && (
                              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                                {step.detail}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>

                    {/* Add custom step inline */}
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={customStepText}
                        onChange={(e) => setCustomStepText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomStep(activePlan.id);
                          }
                        }}
                        placeholder="Add a custom step…"
                        className="flex-1 min-h-[36px] rounded-lg border border-violet-400/20 bg-[#090E24] px-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                      />
                      <button
                        type="button"
                        onClick={() => addCustomStep(activePlan.id)}
                        disabled={!customStepText.trim()}
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#151D44] hover:bg-[#1E295E] disabled:opacity-40 border border-violet-400/20 text-xs text-white inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-violet-400/20 p-4 text-center text-xs text-slate-400">
                    Enter a goal above and click Generate Plan so MAX can break it down into steps.
                  </div>
                )}

                {plans.length > 1 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-400">Saved plans</div>
                    {plans.slice(0, 5).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectScenario(p.scenarioId)}
                        className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-violet-400/12 bg-[#0D1330] hover:bg-[#151D44] text-xs"
                      >
                        <span className="truncate text-slate-200">{p.goal}</span>
                        <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                          {p.steps.filter((s) => s.done).length}/{p.steps.length}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* AI INSIGHTS TAB */}
            {activeTab === 'insights' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">AI Insights</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Instant local metric readout plus on-demand Gemini AI analysis.
                  </p>
                </div>

                {/* Zero-cost deterministic instant analysis */}
                <div className="rounded-xl border border-violet-400/20 bg-[#0D1330] p-3.5 space-y-2">
                  <div className="text-[11px] font-medium text-sky-300">Live summary</div>
                  <p className="text-xs font-semibold text-white">{deterministicSummary.headline}</p>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    {deterministicSummary.points.map((pt, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-violet-400 mt-0.5">·</span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGenerateInsight()}
                  disabled={isGeneratingInsight}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-55 text-white text-xs font-semibold transition-colors"
                >
                  {isGeneratingInsight ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Lightbulb className="w-4 h-4" />
                  )}
                  <span>
                    {isGeneratingInsight ? 'Analyzing with Gemini…' : 'Ask MAX for AI Insight'}
                  </span>
                </button>

                {insightError && (
                  <div className="rounded-xl border border-rose-400/35 bg-rose-950/50 p-3 text-xs text-rose-100 space-y-2">
                    <p>{insightError.message}</p>
                    <button
                      type="button"
                      onClick={() => void handleGenerateInsight()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-white"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Gemini</span>
                    </button>
                  </div>
                )}

                {currentInsight && (
                  <div className="rounded-xl border border-sky-400/25 bg-[#090F27] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>Gemini insight{currentInsight.model ? ` · ${currentInsight.model}` : ''}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSpeakText(currentInsight.speechText, resolvedLang)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#151D44] hover:bg-[#1E295E] text-sky-300"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Speak</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveToChat(
                              `[Digital Twin · ${meta.shortLabel}] Explain the current simulation result.`,
                              currentInsight.text,
                              'happy',
                              resolvedLang,
                              { source: currentInsight.source, model: currentInsight.model },
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#151D44] hover:bg-[#1E295E] text-violet-200"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                    <div className="text-xs text-slate-100 leading-relaxed">
                      <FormattedMessage text={currentInsight.text} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* COMPARE SIMULATION TAB */}
            {activeTab === 'compare' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-white">Compare Simulation</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Compare current live metrics against any saved {meta.shortLabel} snapshot.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveSnapshot}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#061126] text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Run</span>
                  </button>
                </div>

                {scenarioSnapshots.length > 0 ? (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="twin-compare-select" className="text-[11px] font-medium text-slate-400">
                        Baseline snapshot
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          id="twin-compare-select"
                          value={activeCompareSnapshot?.id || ''}
                          onChange={(e) => setSelectedCompareId(e.target.value)}
                          className="flex-1 min-h-[38px] rounded-xl border border-violet-400/25 bg-[#0D1330] px-3 text-xs text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
                        >
                          {scenarioSnapshots.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({Math.round(s.progress)}%)
                            </option>
                          ))}
                        </select>
                        {activeCompareSnapshot && (
                          <button
                            type="button"
                            onClick={() =>
                              setSnapshots((prev) => prev.filter((s) => s.id !== activeCompareSnapshot.id))
                            }
                            className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-violet-400/20 bg-[#12193A] hover:bg-rose-950/60 text-slate-300 hover:text-rose-200 shrink-0"
                            aria-label="Delete snapshot"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {activeCompareSnapshot && (
                      <div className="space-y-2.5">
                        {simSnapshot.metrics.map((cur) => {
                          const base = activeCompareSnapshot.metrics.find((m) => m.key === cur.key);
                          if (!base) return null;
                          const delta = computeMetricDelta(cur, base);
                          return (
                            <div
                              key={cur.key}
                              className="rounded-xl border border-violet-400/15 bg-[#0D1330] p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-slate-200">{cur.label}</span>
                                <span
                                  className={`text-[11px] font-semibold tabular-nums ${
                                    delta.improved === true
                                      ? 'text-emerald-300'
                                      : delta.improved === false
                                        ? 'text-amber-300'
                                        : 'text-slate-400'
                                  }`}
                                >
                                  {delta.label}
                                  {delta.improved === true
                                    ? ' (better)'
                                    : delta.improved === false
                                      ? ' (worse)'
                                      : ''}
                                </span>
                              </div>
                              <div className="space-y-1.5 text-[11px] tabular-nums">
                                <div className="flex items-center gap-2">
                                  <span className="w-16 text-sky-300 shrink-0">Current</span>
                                  <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-sky-400"
                                      style={{ width: `${Math.max(4, cur.normalized)}%` }}
                                    />
                                  </div>
                                  <span className="w-16 text-right text-white shrink-0">
                                    {cur.displayValue}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="w-16 text-violet-300 shrink-0">Baseline</span>
                                  <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-violet-500/80"
                                      style={{ width: `${Math.max(4, base.normalized)}%` }}
                                    />
                                  </div>
                                  <span className="w-16 text-right text-slate-300 shrink-0">
                                    {base.displayValue}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed border-violet-400/20 p-5 text-center space-y-2">
                    <p className="text-xs text-slate-300 font-medium">No snapshots saved for {meta.shortLabel} yet</p>
                    <p className="text-[11px] text-slate-400">
                      Click Save Run above, adjust a slider or pick another preset, and compare the real differences side by side.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (next: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="text-sky-300 font-medium tabular-nums">
          {step < 1 ? value.toFixed(1) : Math.round(value)}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-800 accent-sky-400"
      />
    </label>
  );
}
