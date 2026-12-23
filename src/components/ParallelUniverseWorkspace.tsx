import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Bookmark,
  Check,
  Compass,
  Copy,
  Crown,
  GitCompareArrows,
  History,
  Layers,
  Mic,
  MicOff,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LanguageMode, RobotEmotion } from '../types/robot';
import type {
  UniverseAgentId,
  UniverseAgentProfile,
  UniverseAgentRunResult,
  UniverseComparisonReport,
  UniverseHistoryEntry,
  UniversePersistenceState,
  UniverseRunStatus,
  UniverseSavedComparison,
  UniverseSynthesisReport,
  UniverseViewMode,
} from '../types/parallelUniverse';
import {
  CORE_UNIVERSE_AGENTS,
  UNIVERSE_NEON_SWATCHES,
  UNIVERSE_QUICK_MISSIONS,
  buildComparisonShareText,
  createCustomUniverseAgent,
  getCommanderAgent,
  getSpecialistAgents,
  loadUniverseState,
  saveUniverseState,
} from '../services/parallelUniverseData';
import {
  compareUniverseResults,
  runUniverseAgent,
  synthesizeUniverseResults,
} from '../services/parallelUniverseApi';
import { ParallelUniverseSceneController } from '../three/ParallelUniverseScene';

interface ParallelUniverseWorkspaceProps {
  open: boolean;
  onClose: () => void;
  hologramMode: boolean;
  onToggleHologramMode: () => void;
  languageMode: LanguageMode;
  emotion: RobotEmotion;
  speechLevel: number;
  speechRoundness: number;
  isSpeaking: boolean;
  onSpeakText: (text: string) => void;
}

export const ParallelUniverseWorkspace: React.FC<ParallelUniverseWorkspaceProps> = ({
  open,
  onClose,
  hologramMode,
  onToggleHologramMode,
  languageMode,
  emotion,
  speechLevel,
  speechRoundness,
  isSpeaking,
  onSpeakText,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ParallelUniverseSceneController | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [persisted, setPersisted] = useState<UniversePersistenceState>(() => loadUniverseState());
  const [viewMode, setViewMode] = useState<UniverseViewMode>('universe');
  const [selectedAgentId, setSelectedAgentId] = useState<UniverseAgentId>('commander');
  const [runTarget, setRunTarget] = useState<'parallel_4' | UniverseAgentId>('parallel_4');
  const [promptInput, setPromptInput] = useState('');
  const [agentInput, setAgentInput] = useState('');
  const [activePrompt, setActivePrompt] = useState('');
  const [results, setResults] = useState<Record<UniverseAgentId, UniverseAgentRunResult>>({});
  const [statuses, setStatuses] = useState<Record<UniverseAgentId, UniverseRunStatus>>({});
  const [comparison, setComparison] = useState<UniverseComparisonReport | null>(null);
  const [synthesis, setSynthesis] = useState<UniverseSynthesisReport | null>(null);
  const [isComparing, setIsComparing] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [listening, setListening] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [stageCollapsed, setStageCollapsed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create Custom Agent form state
  const [customName, setCustomName] = useState('');
  const [customRole, setCustomRole] = useState('');
  const [customSpecialty, setCustomSpecialty] = useState('');
  const [customPersonality, setCustomPersonality] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [customColor, setCustomColor] = useState(UNIVERSE_NEON_SWATCHES[0].hex);
  const [customError, setCustomError] = useState<string | null>(null);

  const allAgents = useMemo(
    () => [...CORE_UNIVERSE_AGENTS, ...persisted.customAgents],
    [persisted.customAgents],
  );
  const specialistAgents = useMemo(() => getSpecialistAgents(allAgents), [allAgents]);
  const commanderAgent = useMemo(() => getCommanderAgent(allAgents), [allAgents]);
  const selectedAgent = useMemo(
    () => allAgents.find((a) => a.id === selectedAgentId) ?? commanderAgent,
    [allAgents, selectedAgentId, commanderAgent],
  );
  const completedResultsList = useMemo(
    () => Object.values(results).filter((r) => r.status === 'done'),
    [results],
  );
  const anyWorking = useMemo(
    () => Object.values(statuses).some((s) => s === 'working') || isComparing || isSynthesizing,
    [statuses, isComparing, isSynthesizing],
  );
  const activeWorkingLabel = useMemo(() => {
    if (isSynthesizing) return 'MAX Commander synthesizing…';
    if (isComparing) return 'Comparing robot outputs…';
    const working = allAgents.filter((a) => statuses[a.id] === 'working');
    if (working.length > 0) return `Working: ${working.map((a) => a.shortName).join(', ')}`;
    return null;
  }, [allAgents, statuses, isComparing, isSynthesizing]);

  const showToast = useCallback((text: string) => {
    setNotice(text);
    window.setTimeout(() => {
      setNotice((prev) => (prev === text ? null : prev));
    }, 3200);
  }, []);

  const commitPersisted = useCallback(
    (updater: (prev: UniversePersistenceState) => UniversePersistenceState) => {
      setPersisted((prev) => {
        const next = updater(prev);
        saveUniverseState(next);
        return next;
      });
    },
    [],
  );

  const speakIfEnabled = useCallback(
    (text: string) => {
      if (!voiceMuted && text.trim()) {
        onSpeakText(text);
      }
    },
    [onSpeakText, voiceMuted],
  );

  const handleSelectChamber = useCallback((agentId: UniverseAgentId) => {
    setSelectedAgentId(agentId);
    setViewMode('agent');
  }, []);

  // Mount Three.js Galaxy / 5-Chamber Lab
  useEffect(() => {
    if (!open || !mountRef.current || stageCollapsed) return;
    let controller: ParallelUniverseSceneController | null = null;
    try {
      setWebglUnavailable(false);
      controller = new ParallelUniverseSceneController(
        mountRef.current,
        {
          selectedAgentId,
          focusedView: viewMode === 'agent',
          statuses,
          hologramMode,
          isSpeaking,
          speechLevel,
          speechRoundness,
          commanderEmotion: emotion,
        },
        {
          onSelectAgent: handleSelectChamber,
          onContextLost: () => setWebglUnavailable(true),
          onContextRestored: () => setWebglUnavailable(false),
        },
      );
      sceneRef.current = controller;
    } catch {
      setWebglUnavailable(true);
    }

    return () => {
      recognitionRef.current?.stop();
      controller?.dispose();
      sceneRef.current = null;
    };
    // Mount only when open or stageCollapsed changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, stageCollapsed]);

  // Sync live state to 3D scene
  useEffect(() => {
    sceneRef.current?.updateState({
      selectedAgentId,
      focusedView: viewMode === 'agent',
      statuses,
      hologramMode,
      isSpeaking,
      speechLevel,
      speechRoundness,
      commanderEmotion: emotion,
    });
  }, [selectedAgentId, viewMode, statuses, hologramMode, isSpeaking, speechLevel, speechRoundness, emotion]);

  // Escape closes overlay
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const recordHistoryEntry = useCallback(
    (
      promptText: string,
      mode: 'single' | 'parallel',
      agentIds: UniverseAgentId[],
      runResults: Record<UniverseAgentId, UniverseAgentRunResult>,
      cmp?: UniverseComparisonReport | null,
      syn?: UniverseSynthesisReport | null,
    ) => {
      const entry: UniverseHistoryEntry = {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        prompt: promptText,
        mode,
        agentIds,
        results: runResults,
        ...(cmp ? { comparison: cmp } : {}),
        ...(syn ? { synthesis: syn } : {}),
        createdAt: new Date().toISOString(),
      };
      commitPersisted((prev) => ({
        ...prev,
        history: [entry, ...prev.history].slice(0, 25),
      }));
    },
    [commitPersisted],
  );

  // Execute one agent or Parallel Mode (all 4 core specialist robots simultaneously!)
  const executeMission = useCallback(
    async (promptText: string, target: 'parallel_4' | UniverseAgentId, forceRetry = false) => {
      const cleanPrompt = promptText.trim();
      if (!cleanPrompt) return;

      const targets: UniverseAgentProfile[] =
        target === 'parallel_4'
          ? CORE_UNIVERSE_AGENTS.slice(0, 4)
          : [allAgents.find((a) => a.id === target) ?? commanderAgent];

      setActivePrompt(cleanPrompt);
      if (target === 'parallel_4') {
        setViewMode('universe');
        setComparison(null);
        setSynthesis(null);
      }

      setStatuses((prev) => {
        const next = { ...prev };
        for (const t of targets) next[t.id] = 'working';
        return next;
      });

      const localBatchResults: Record<UniverseAgentId, UniverseAgentRunResult> = {};
      await Promise.all(
        targets.map(async (agent) => {
          const out = await runUniverseAgent(agent, cleanPrompt, languageMode, { forceRetry });
          localBatchResults[agent.id] = out;
          setResults((prev) => ({ ...prev, [agent.id]: out }));
          setStatuses((prev) => ({ ...prev, [agent.id]: out.status }));
        }),
      );

      const usedFallbackCount = Object.values(localBatchResults).filter((r) => r.source === 'local').length;
      if (usedFallbackCount > 0) {
        showToast(
          `${usedFallbackCount}/${targets.length} agent${usedFallbackCount > 1 ? 's' : ''} used Local Fallback (Gemini unavailable/quota).`,
        );
      } else {
        showToast(
          target === 'parallel_4'
            ? 'All 4 MAX robots finished via Gemini!'
            : `${targets[0].name} responded via Gemini!`,
        );
      }

      const merged = target === 'parallel_4' ? localBatchResults : { ...results, ...localBatchResults };
      recordHistoryEntry(
        cleanPrompt,
        target === 'parallel_4' ? 'parallel' : 'single',
        targets.map((t) => t.id),
        merged,
      );
    },
    [allAgents, commanderAgent, languageMode, recordHistoryEntry, results, showToast],
  );

  const handleCompareResults = useCallback(async () => {
    if (!activePrompt || completedResultsList.length === 0 || isComparing) return;
    setIsComparing(true);
    setViewMode('compare');
    const report = await compareUniverseResults(activePrompt, completedResultsList, languageMode);
    setComparison(report);
    setIsComparing(false);
    showToast(report.source === 'gemini' ? 'Comparison generated by Gemini.' : 'Comparison generated via Local Fallback.');
  }, [activePrompt, completedResultsList, isComparing, languageMode, showToast]);

  const handleSynthesize = useCallback(async () => {
    if (!activePrompt || completedResultsList.length === 0 || isSynthesizing) return;
    setIsSynthesizing(true);
    setStatuses((prev) => ({ ...prev, [commanderAgent.id]: 'working' }));
    setViewMode('synthesis');
    const report = await synthesizeUniverseResults(
      activePrompt,
      completedResultsList,
      commanderAgent,
      languageMode,
    );
    setSynthesis(report);
    setIsSynthesizing(false);
    setStatuses((prev) => ({ ...prev, [commanderAgent.id]: 'done' }));
    speakIfEnabled(report.finalAnswer.slice(0, 420));
    showToast(
      report.source === 'gemini'
        ? 'Main MAX Commander synthesis ready (Gemini).'
        : 'Synthesis ready (Local Fallback).',
    );
  }, [activePrompt, completedResultsList, isSynthesizing, commanderAgent, languageMode, speakIfEnabled, showToast]);

  const handleSaveComparison = useCallback(() => {
    if (!comparison || !activePrompt) return;
    const saved: UniverseSavedComparison = {
      id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: comparison.headline.slice(0, 72) || activePrompt.slice(0, 72),
      prompt: activePrompt,
      agentNames: completedResultsList.map((r) => r.agentName),
      results: completedResultsList,
      comparison,
      ...(synthesis ? { synthesis } : {}),
      savedAt: new Date().toISOString(),
    };
    commitPersisted((prev) => ({
      ...prev,
      savedComparisons: [saved, ...prev.savedComparisons].slice(0, 20),
    }));
    showToast('Comparison saved locally!');
  }, [comparison, activePrompt, completedResultsList, synthesis, commitPersisted, showToast]);

  const handleCopyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast('Copy not supported in this browser.');
    }
  };

  const handleCreateCustomAgent = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    const created = createCustomUniverseAgent(
      {
        name: customName,
        role: customRole,
        specialty: customSpecialty,
        personality: customPersonality,
        systemPrompt: customPrompt,
        accentHex: customColor,
      },
      persisted.customAgents.length,
    );
    if (created.error || !created.agent) {
      setCustomError(created.error ?? 'Could not create agent.');
      return;
    }
    const newAgent = created.agent;
    commitPersisted((prev) => ({
      ...prev,
      customAgents: [...prev.customAgents, newAgent],
    }));
    setCustomName('');
    setCustomRole('');
    setCustomSpecialty('');
    setCustomPersonality('');
    setCustomPrompt('');
    setSelectedAgentId(newAgent.id);
    setRunTarget(newAgent.id);
    setViewMode('agent');
    showToast(`${newAgent.name} added to your Parallel Universe!`);
  };

  const handleDeleteCustomAgent = (id: UniverseAgentId) => {
    commitPersisted((prev) => ({
      ...prev,
      customAgents: prev.customAgents.filter((a) => a.id !== id),
    }));
    if (selectedAgentId === id) {
      setSelectedAgentId('commander');
      setViewMode('universe');
    }
    if (runTarget === id) setRunTarget('parallel_4');
    showToast('Custom agent removed.');
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => { lang: string; interimResults: boolean; maxAlternatives: number; onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void } }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; interimResults: boolean; maxAlternatives: number; onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void } }).webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Voice input is not supported in this browser.');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = languageMode === 'tamil' ? 'ta-IN' : languageMode === 'tanglish' ? 'en-IN' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          if (viewMode === 'agent') {
            setAgentInput(transcript);
            void executeMission(transcript, selectedAgent.id);
          } else {
            setPromptInput(transcript);
            void executeMission(transcript, runTarget);
          }
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      showToast('Unable to start microphone.');
    }
  };

  const restoreHistory = (entry: UniverseHistoryEntry) => {
    setActivePrompt(entry.prompt);
    setPromptInput(entry.prompt);
    setResults(entry.results);
    setComparison(entry.comparison ?? null);
    setSynthesis(entry.synthesis ?? null);
    const nextStatuses: Record<UniverseAgentId, UniverseRunStatus> = {};
    for (const k of Object.keys(entry.results)) nextStatuses[k] = 'done';
    setStatuses(nextStatuses);
    setViewMode('universe');
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#050816] text-slate-100 overflow-hidden"
      data-testid="parallel-universe-workspace"
    >
      {/* Top Bar */}
      <header className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-[#080C22] border-b border-indigo-400/25">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 via-violet-500 to-cyan-400 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
              MAX PARALLEL UNIVERSE
            </h1>
            <p className="text-[11px] text-slate-300/85 truncate tabular-nums">
              {allAgents.length} Robots · {completedResultsList.length} Ready
              {activeWorkingLabel ? ` · ${activeWorkingLabel}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'agent') {
                setViewMode('universe');
                sceneRef.current?.resetCamera();
              } else {
                setStageCollapsed((c) => !c);
              }
            }}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:border-sky-400/60"
          >
            <Compass className="w-3.5 h-3.5 text-sky-300" />
            <span>{viewMode === 'agent' ? 'Universe View' : stageCollapsed ? 'Show 3D' : 'Expand Panel'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleHologramMode}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
              hologramMode
                ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-violet-400/60'
            }`}
            title="Toggle Hologram Mode"
          >
            <span className="inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{hologramMode ? 'Holo ON' : 'Holo'}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setVoiceMuted((m) => !m)}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
            aria-label={voiceMuted ? 'Unmute voice' : 'Mute voice'}
          >
            {voiceMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid="parallel-universe-close-button"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-rose-400/70"
            aria-label="Close MAX Parallel Universe"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Laboratory Area */}
      <div className="flex-1 overflow-y-auto">
        {/* 3D Galaxy & 5 Holographic Robot Chambers Stage */}
        {!stageCollapsed && (
          <section className="relative h-56 sm:h-72 lg:h-80 w-full border-b border-indigo-400/20 bg-[#050816] overflow-hidden">
            {webglUnavailable ? (
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(88,28,135,0.45),_rgba(5,8,22,1)_70%)] flex flex-col items-center justify-center p-4 text-center">
                <div className="w-24 h-24 rounded-full border-2 border-sky-400/60 shadow-[0_0_40px_rgba(56,189,248,0.35)] flex items-center justify-center mb-3">
                  <Crown className="w-10 h-10 text-violet-300" />
                </div>
                <p className="text-xs sm:text-sm font-medium text-sky-200">
                  Holographic Portal Fallback Active (WebGL unavailable)
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  All 5 MAX AI robots, Parallel Mode, Compare, and Synthesis remain fully functional below.
                </p>
              </div>
            ) : (
              <div ref={mountRef} className="absolute inset-0" />
            )}

            {/* Subtle top-left camera hint (no backdrop-blur over WebGL) */}
            <div className="absolute bottom-2.5 left-3 z-10 px-2.5 py-1 rounded-md bg-[#070B1E]/90 border border-indigo-400/25 text-[10px] text-slate-300">
              Click any holographic chamber · Drag to orbit
            </div>
            {viewMode === 'agent' && (
              <button
                type="button"
                onClick={() => {
                  setViewMode('universe');
                  sceneRef.current?.resetCamera();
                }}
                className="absolute bottom-2.5 right-3 z-10 px-2.5 py-1 rounded-md bg-indigo-600/90 hover:bg-indigo-500 text-[11px] font-medium text-white"
              >
                Reset Universe Camera
              </button>
            )}
          </section>
        )}

        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-3.5 space-y-4">
          {/* Interactive 5-Robot (+ Custom) Chamber Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {CORE_UNIVERSE_AGENTS.map((agent) => {
              const st = statuses[agent.id] ?? 'idle';
              const res = results[agent.id];
              const isSelected = selectedAgentId === agent.id && viewMode === 'agent';
              return (
                <button
                  key={agent.id}
                  type="button"
                  data-testid={`universe-chamber-card-${agent.id}`}
                  onClick={() => handleSelectChamber(agent.id)}
                  className={`text-left rounded-xl p-2.5 border transition ${
                    isSelected
                      ? 'bg-[#12193A] border-white/75'
                      : 'bg-[#0A0F26] border-slate-800 hover:border-indigo-400/60'
                  }`}
                  style={{ borderTopColor: agent.accentHex, borderTopWidth: '3px' }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-white truncate flex items-center gap-1">
                      {agent.isCommander ? (
                        <Crown className="w-3.5 h-3.5 shrink-0" style={{ color: agent.accentHex }} />
                      ) : (
                        <Bot className="w-3.5 h-3.5 shrink-0" style={{ color: agent.accentHex }} />
                      )}
                      <span className="truncate">{agent.shortName}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0 capitalize">
                      {st === 'working'
                        ? 'Working'
                        : res?.source === 'local'
                          ? 'Local'
                          : res?.source === 'gemini'
                            ? 'Gemini'
                            : 'Ready'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 truncate mt-1">{agent.role}</p>
                </button>
              );
            })}
          </section>

          {/* Mission Command Bar */}
          <section className="rounded-2xl bg-[#0A0F26] border border-indigo-400/25 p-3 sm:p-4 space-y-2.5">
            <form
              className="flex flex-col sm:flex-row gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void executeMission(promptInput, runTarget);
              }}
            >
              <select
                value={runTarget}
                onChange={(e) => setRunTarget(e.target.value)}
                aria-label="Choose target robot"
                className="sm:w-48 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
              >
                <option value="parallel_4">All 4 Robots (Parallel)</option>
                {allAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}{a.isCustom ? ' (Custom)' : ''}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Assign a question or mission to MAX Parallel Universe…"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                data-testid="universe-prompt-input"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={`p-2.5 rounded-xl border ${
                    listening
                      ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                      : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-400/60'
                  }`}
                  aria-label={listening ? 'Stop voice input' : 'Voice input'}
                  title={listening ? 'Stop voice input' : 'Speak mission'}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <button
                  type="submit"
                  disabled={!promptInput.trim() || anyWorking}
                  data-testid="universe-run-button"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-violet-600 hover:from-sky-400 hover:to-violet-500 text-white text-xs font-semibold disabled:opacity-45"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{runTarget === 'parallel_4' ? 'Run Parallel' : 'Run Agent'}</span>
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              {UNIVERSE_QUICK_MISSIONS.map((mission) => (
                <button
                  key={mission}
                  type="button"
                  onClick={() => {
                    setPromptInput(mission);
                    void executeMission(mission, 'parallel_4');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300 hover:border-sky-400/50 text-left"
                >
                  {mission}
                </button>
              ))}
            </div>
          </section>

          {/* Notice Banner */}
          {notice && (
            <div className="rounded-xl bg-indigo-950/70 border border-indigo-400/40 px-3.5 py-2 text-xs text-indigo-100 flex items-center justify-between">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Mode Tabs + Coordination Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <nav className="flex items-center gap-1 overflow-x-auto" aria-label="Universe views">
              {(
                [
                  ['universe', 'Parallel Results', Layers],
                  ['agent', 'Agent Chamber', Bot],
                  ['compare', 'Compare', GitCompareArrows],
                  ['synthesis', 'Final Synthesis', Crown],
                  ['history', 'History & Saved', History],
                  ['create_agent', 'Create Agent', Plus],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`universe-tab-${id}`}
                  onClick={() => setViewMode(id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                    viewMode === id
                      ? 'bg-indigo-500/30 border-indigo-400/60 text-white'
                      : 'border-transparent text-slate-300 hover:bg-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleCompareResults()}
                disabled={completedResultsList.length < 1 || isComparing}
                data-testid="universe-compare-button"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-sky-400/45 text-xs text-sky-200 hover:bg-sky-500/20 disabled:opacity-40"
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>{isComparing ? 'Comparing…' : 'Compare'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSynthesize()}
                disabled={completedResultsList.length < 1 || isSynthesizing}
                data-testid="universe-synthesize-button"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white disabled:opacity-40"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>{isSynthesizing ? 'Synthesizing…' : 'Final Synthesis'}</span>
              </button>
            </div>
          </div>

          {/* VIEW 1: PARALLEL RESULTS (Side by Side) */}
          {viewMode === 'universe' && (
            <section className="space-y-3">
              {activePrompt && (
                <div className="text-xs text-slate-300">
                  Active mission: <strong className="text-white">{activePrompt}</strong>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {specialistAgents.map((agent) => {
                  const res = results[agent.id];
                  const st = statuses[agent.id] ?? 'idle';
                  return (
                    <article
                      key={agent.id}
                      className="rounded-2xl bg-[#0A0F26] border border-slate-800 p-3.5 flex flex-col gap-2.5"
                      style={{ borderTopColor: agent.accentHex, borderTopWidth: '3px' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-white truncate">{agent.name}</h3>
                          <p className="text-[11px] text-slate-400 truncate">
                            {agent.role}
                            {agent.isCustom ? ' · Custom' : ''}
                          </p>
                        </div>
                        {res && (
                          <span
                            className={`text-[10px] font-medium shrink-0 ${
                              res.source === 'gemini' ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {res.source === 'gemini' ? 'Gemini' : 'Local Fallback'}
                          </span>
                        )}
                      </div>

                      {st === 'working' && (
                        <div className="text-xs text-sky-300 py-6 text-center">
                          Processing in holographic chamber…
                        </div>
                      )}

                      {st !== 'working' && !res && (
                        <div className="text-xs text-slate-400 py-4 space-y-2">
                          <p>{agent.specialty}.</p>
                          <button
                            type="button"
                            onClick={() => handleSelectChamber(agent.id)}
                            className="text-sky-300 hover:text-sky-200 font-medium"
                          >
                            Open Chamber →
                          </button>
                        </div>
                      )}

                      {st !== 'working' && res && (
                        <>
                          {res.source === 'local' && res.fallbackReason && (
                            <div className="text-[10px] text-amber-200/90 bg-amber-950/40 border border-amber-500/30 rounded-lg px-2 py-1">
                              Offline fallback: {res.fallbackReason}
                            </div>
                          )}
                          <p className="text-xs text-slate-100 font-medium leading-relaxed">{res.summary}</p>
                          <ul className="space-y-1 text-[11px] text-slate-300 list-disc pl-4">
                            {res.keyPoints.slice(0, 4).map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                          <div className="mt-auto pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                            <button
                              type="button"
                              onClick={() => handleSelectChamber(agent.id)}
                              className="text-sky-300 hover:text-sky-200 font-medium"
                            >
                              Full View
                            </button>
                            <div className="flex items-center gap-2">
                              {activePrompt && (
                                <button
                                  type="button"
                                  onClick={() => void executeMission(activePrompt, agent.id, true)}
                                  className="text-slate-400 hover:text-white inline-flex items-center gap-0.5"
                                  title="Retry with Gemini"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => speakIfEnabled(`${agent.name}: ${res.summary}`)}
                                className="text-slate-400 hover:text-sky-300"
                                aria-label={`Speak ${agent.name} result`}
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* VIEW 2: DEDICATED INDIVIDUAL AGENT CHAMBER */}
          {viewMode === 'agent' && (
            <section
              className="rounded-2xl bg-[#0A0F26] border border-slate-800 p-4 space-y-4"
              style={{ borderTopColor: selectedAgent.accentHex, borderTopWidth: '3px' }}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-semibold text-white">{selectedAgent.name}</h2>
                    <span className="text-xs text-slate-400">
                      {selectedAgent.isCustom ? 'Custom Agent' : selectedAgent.isCommander ? 'Coordinator' : 'Specialist'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{selectedAgent.role} · {selectedAgent.specialty}</p>
                  <p className="text-[11px] text-slate-400">Personality: {selectedAgent.personality}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={selectedAgent.id}
                    onChange={(e) => setSelectedAgentId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
                    aria-label="Switch robot chamber"
                  >
                    {allAgents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                  {selectedAgent.isCustom && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomAgent(selectedAgent.id)}
                      className="p-1.5 rounded-lg bg-slate-900 border border-rose-500/40 text-rose-300 hover:bg-rose-950/50"
                      aria-label="Delete custom agent"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <form
                className="flex flex-col sm:flex-row gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void executeMission(agentInput, selectedAgent.id);
                }}
              >
                <input
                  type="text"
                  value={agentInput}
                  onChange={(e) => setAgentInput(e.target.value)}
                  placeholder={`Ask ${selectedAgent.name} directly…`}
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={!agentInput.trim() || statuses[selectedAgent.id] === 'working'}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-45"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{statuses[selectedAgent.id] === 'working' ? 'Thinking…' : 'Send Task'}</span>
                </button>
              </form>

              {selectedAgent.suggestedPrompts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedAgent.suggestedPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setAgentInput(p);
                        void executeMission(p, selectedAgent.id);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300 hover:border-indigo-400/50"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}

              {results[selectedAgent.id] && (
                <div className="rounded-xl bg-slate-950/85 border border-slate-800 p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className={results[selectedAgent.id].source === 'gemini' ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                      Source: {results[selectedAgent.id].source === 'gemini' ? `Gemini (${results[selectedAgent.id].model ?? 'live'})` : 'Local Fallback (offline/quota)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakIfEnabled(results[selectedAgent.id].detailedOutput)}
                      className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Speak</span>
                    </button>
                  </div>
                  <p className="text-sm font-medium text-white">{results[selectedAgent.id].summary}</p>
                  <p className="text-slate-300 leading-relaxed whitespace-pre-line">{results[selectedAgent.id].detailedOutput}</p>
                  <div>
                    <h4 className="text-[11px] uppercase tracking-wider text-slate-400 mb-1">Key Points</h4>
                    <ul className="list-disc pl-4 space-y-1 text-slate-200">
                      {results[selectedAgent.id].keyPoints.map((pt, i) => <li key={i}>{pt}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-[11px] uppercase tracking-wider text-slate-400 mb-1">Recommended Next Steps</h4>
                    <ul className="list-disc pl-4 space-y-1 text-teal-200">
                      {results[selectedAgent.id].nextSteps.map((st, i) => <li key={i}>{st}</li>)}
                    </ul>
                  </div>
                </div>
              )}

              <details className="text-[11px] text-slate-400">
                <summary className="cursor-pointer hover:text-slate-200">View Agent System Prompt</summary>
                <p className="mt-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 leading-relaxed">
                  {selectedAgent.systemPrompt}
                </p>
              </details>
            </section>
          )}

          {/* VIEW 3: COMPARE RESULTS */}
          {viewMode === 'compare' && (
            <section className="rounded-2xl bg-[#0A0F26] border border-sky-400/25 p-4 space-y-4">
              {isComparing && <p className="text-xs text-sky-300">Analyzing agreements, differences, and trade-offs across agents…</p>}
              {!isComparing && !comparison && (
                <div className="text-xs text-slate-400 py-6 text-center space-y-2">
                  <p>Run Parallel Mode (or at least one agent), then press <strong>Compare</strong> to evaluate all responses.</p>
                </div>
              )}
              {comparison && (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-white">{comparison.headline}</h2>
                      <p className="text-[11px] text-slate-400">
                        {comparison.source === 'gemini' ? 'Analyzed by Gemini' : 'Generated by Local Fallback'} · {comparison.confidenceNote}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleSaveComparison}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500/25 border border-sky-400/60 text-xs text-sky-100 hover:bg-sky-500/35"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            buildComparisonShareText({
                              prompt: activePrompt,
                              results: completedResultsList,
                              comparison,
                              synthesis: synthesis ?? undefined,
                            }),
                            'compare',
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                      >
                        {copiedId === 'compare' ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'compare' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5">
                      <h3 className="font-semibold text-emerald-300">Where Agents Agree</h3>
                      <ul className="list-disc pl-4 space-y-1 text-slate-200">
                        {comparison.agreements.map((a, i) => <li key={i}>{a}</li>)}
                      </ul>
                    </div>
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5">
                      <h3 className="font-semibold text-amber-300">Key Differences</h3>
                      <ul className="list-disc pl-4 space-y-1 text-slate-200">
                        {comparison.differences.map((d, i) => <li key={i}>{d}</li>)}
                      </ul>
                    </div>
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5">
                      <h3 className="font-semibold text-sky-300">Strongest Insight per Robot</h3>
                      <ul className="space-y-1.5 text-slate-200">
                        {comparison.strengths.map((s, i) => (
                          <li key={i}><strong className="text-white">{s.agentName}:</strong> {s.strength}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5">
                      <h3 className="font-semibold text-violet-300">Trade-offs & Recommended Path</h3>
                      <ul className="list-disc pl-4 space-y-1 text-slate-300">
                        {comparison.tradeoffs.map((t, i) => <li key={i}>{t}</li>)}
                      </ul>
                      <p className="pt-1.5 text-teal-200 font-medium">{comparison.recommendedApproach}</p>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* VIEW 4: FINAL SYNTHESIS (Main MAX Commander) */}
          {viewMode === 'synthesis' && (
            <section className="rounded-2xl bg-[#0A0F26] border border-violet-400/35 p-4 space-y-4">
              {isSynthesizing && <p className="text-xs text-violet-300">Main MAX Commander is synthesizing every robot’s findings…</p>}
              {!isSynthesizing && !synthesis && (
                <div className="text-xs text-slate-400 py-6 text-center">
                  Run agents and click <strong>Final Synthesis</strong> so Main MAX Commander combines all perspectives.
                </div>
              )}
              {synthesis && (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-white flex items-center gap-2">
                        <Crown className="w-4 h-4 text-violet-300" />
                        <span>Main MAX Commander Verdict</span>
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {synthesis.source === 'gemini' ? 'Synthesized by Gemini' : 'Generated by Local Fallback'} · {synthesis.executiveSummary}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => speakIfEnabled(synthesis.finalAnswer)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-600/35 border border-violet-400/60 text-xs text-violet-100"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Speak Verdict</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            buildComparisonShareText({
                              prompt: activePrompt,
                              results: completedResultsList,
                              comparison: comparison ?? undefined,
                              synthesis,
                            }),
                            'synth',
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                      >
                        {copiedId === 'synth' ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-4 text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">
                    {synthesis.finalAnswer}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5">
                      <h3 className="font-semibold text-teal-300">Unified Action Plan</h3>
                      <ol className="list-decimal pl-4 space-y-1 text-slate-200">
                        {synthesis.actionPlan.map((step, i) => <li key={i}>{step}</li>)}
                      </ol>
                    </div>
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5">
                      <h3 className="font-semibold text-sky-300">Agent Contributions</h3>
                      <ul className="space-y-1.5 text-slate-200">
                        {synthesis.agentContributions.map((c, i) => (
                          <li key={i}><strong className="text-white">{c.agentName}:</strong> {c.contribution}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* VIEW 5: HISTORY & SAVED COMPARISONS */}
          {viewMode === 'history' && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#0A0F26] border border-slate-800 p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-white">Task History ({persisted.history.length})</h3>
                {persisted.history.length === 0 ? (
                  <p className="text-xs text-slate-400">Your executed single & parallel missions will appear here.</p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {persisted.history.map((h) => (
                      <div key={h.id} className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="text-slate-100 font-medium truncate">{h.prompt}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {h.mode === 'parallel' ? 'Parallel Mode' : 'Single Agent'} · {h.agentIds.length} robot{h.agentIds.length === 1 ? '' : 's'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => restoreHistory(h)}
                            className="px-2 py-1 rounded bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40"
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              commitPersisted((prev) => ({
                                ...prev,
                                history: prev.history.filter((x) => x.id !== h.id),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-rose-300"
                            aria-label="Delete history item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#0A0F26] border border-slate-800 p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-white">Saved Comparisons ({persisted.savedComparisons.length})</h3>
                {persisted.savedComparisons.length === 0 ? (
                  <p className="text-xs text-slate-400">Save any Compare Results report to revisit it later.</p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {persisted.savedComparisons.map((c) => (
                      <div key={c.id} className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-white">{c.title}</p>
                          <button
                            type="button"
                            onClick={() =>
                              commitPersisted((prev) => ({
                                ...prev,
                                savedComparisons: prev.savedComparisons.filter((x) => x.id !== c.id),
                              }))
                            }
                            className="text-slate-400 hover:text-rose-300"
                            aria-label="Delete saved comparison"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-300">{c.comparison.recommendedApproach}</p>
                        <p className="text-[10px] text-slate-400">
                          {c.agentNames.join(', ')} · {c.comparison.source === 'gemini' ? 'Gemini' : 'Local Fallback'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* VIEW 6: CREATE YOUR OWN MAX AGENT */}
          {viewMode === 'create_agent' && (
            <section className="rounded-2xl bg-[#0A0F26] border border-indigo-400/25 p-4 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">Create Your Own MAX Agent</h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Customize a new specialist robot saved locally. It can be queried individually and compared with the core MAX team.
                </p>
              </div>
              <form className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs" onSubmit={handleCreateCustomAgent}>
                <label className="space-y-1">
                  <span className="text-slate-300">Robot Name</span>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. MAX Biologist"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Role Title</span>
                  <input
                    type="text"
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    placeholder="e.g. Ecosystem & Health Researcher"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Specialty (optional)</span>
                  <input
                    type="text"
                    value={customSpecialty}
                    onChange={(e) => setCustomSpecialty(e.target.value)}
                    placeholder="e.g. Soil science, nutrition, sustainability"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Personality</span>
                  <input
                    type="text"
                    value={customPersonality}
                    onChange={(e) => setCustomPersonality(e.target.value)}
                    placeholder="e.g. Warm, methodical, evidence-focused"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
                <label className="md:col-span-2 space-y-1">
                  <span className="text-slate-300">System Prompt</span>
                  <textarea
                    rows={3}
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder="Describe how this robot thinks, structures answers, and solves problems…"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">Neon Accent:</span>
                    {UNIVERSE_NEON_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        aria-label={sw.label}
                        onClick={() => setCustomColor(sw.hex)}
                        className={`w-6 h-6 rounded-full border-2 ${customColor === sw.hex ? 'border-white scale-110' : 'border-transparent'}`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomName('');
                        setCustomRole('');
                        setCustomSpecialty('');
                        setCustomPersonality('');
                        setCustomPrompt('');
                        setCustomError(null);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-300"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                    <button
                      type="submit"
                      data-testid="universe-create-agent-submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-600 text-white font-semibold"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Agent</span>
                    </button>
                  </div>
                </div>
                {customError && (
                  <p className="md:col-span-2 text-xs text-rose-300">{customError}</p>
                )}
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
