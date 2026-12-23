import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Atom,
  ChevronDown,
  ChevronUp,
  Compass,
  Gamepad2,
  Hammer,
  MessageCircle,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LanguageMode, PersonalityMode, RobotEmotion } from '../types/robot';
import type {
  AiSimParams,
  MaxWorldLandmarkId,
  MaxWorldObjectType,
  MaxWorldPersistenceState,
  MaxWorldTab,
  PhysicsSimParams,
  RoboticsSimParams,
  ScienceSimMode,
  WorldAiMessage,
  WorldMiniGameMode,
  WorldMiniGameStatus,
} from '../types/maxWorld';
import {
  MAX_PLACED_OBJECTS,
  WORLD_ACCENT_SWATCHES,
  WORLD_BIOMES,
  WORLD_LANDMARKS,
  WORLD_OBJECT_CATALOG,
  WORLD_QUESTS,
  WORLD_TIME_THEMES,
  buildWorldAiContextPrompt,
  computeAiNetworkMetrics,
  computePhysicsTrajectory,
  createDefaultMaxWorldState,
  createPlacedObject,
  generateSignalSequence,
  getExplorerLevel,
  loadMaxWorldState,
  saveMaxWorldState,
  solveTwoLinkArmIk,
  updateQuestMetrics,
} from '../services/maxWorldData';
import { sendChatMessage } from '../services/api';
import {
  MaxWorldSceneController,
  type MaxWorldCameraPreset,
  type OrbRunnerSnapshot,
} from '../three/MaxWorldScene';

interface MaxWorldWorkspaceProps {
  open: boolean;
  onClose: () => void;
  hologramMode: boolean;
  onToggleHologramMode: () => void;
  personalityMode: PersonalityMode;
  languageMode: LanguageMode;
  emotion: RobotEmotion;
  speechLevel: number;
  speechRoundness: number;
  isSpeaking: boolean;
  onSpeakText: (text: string) => void;
}

const SIGNAL_PADS = [
  { id: 0, label: 'Cyan', base: 'bg-sky-500/25 border-sky-400/50 text-sky-200', lit: 'bg-sky-400 border-white text-slate-950' },
  { id: 1, label: 'Violet', base: 'bg-violet-500/25 border-violet-400/50 text-violet-200', lit: 'bg-violet-400 border-white text-slate-950' },
  { id: 2, label: 'Teal', base: 'bg-teal-500/25 border-teal-400/50 text-teal-200', lit: 'bg-teal-300 border-white text-slate-950' },
  { id: 3, label: 'Amber', base: 'bg-amber-500/25 border-amber-400/50 text-amber-200', lit: 'bg-amber-300 border-white text-slate-950' },
];

const QUICK_AI_PROMPTS = [
  'What can I explore here?',
  'Give me a quest tip!',
  'Explain gravity on Mars.',
  'How does the robotic arm work?',
];

export const MaxWorldWorkspace: React.FC<MaxWorldWorkspaceProps> = ({
  open,
  onClose,
  hologramMode,
  onToggleHologramMode,
  personalityMode,
  languageMode,
  emotion,
  speechLevel,
  speechRoundness,
  isSpeaking,
  onSpeakText,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<MaxWorldSceneController | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const signalTimersRef = useRef<number[]>([]);
  const keysRef = useRef<Set<string>>(new Set());
  const touchInputRef = useRef<{ x: number; z: number; jump: boolean; boost: boolean }>({
    x: 0,
    z: 0,
    jump: false,
    boost: false,
  });

  const [worldState, setWorldState] = useState<MaxWorldPersistenceState>(() => loadMaxWorldState());
  const [activeTab, setActiveTab] = useState<MaxWorldTab>('explore');
  const [dockOpen, setDockOpen] = useState(true);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string>('Saved locally');

  // Interactive landmark & dialogue banner
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<MaxWorldLandmarkId>('max_hub');
  const [maxBannerText, setMaxBannerText] = useState<string | null>(
    'Welcome to MAX WORLD! Tap any glowing structure, move me with WASD or the D-pad, or open Science and Game below.',
  );
  const [localEmotion, setLocalEmotion] = useState<RobotEmotion | null>(null);

  // Mini-games state
  const [gameMode, setGameMode] = useState<WorldMiniGameMode>('orb_runner');
  const [orbSnapshot, setOrbSnapshot] = useState<OrbRunnerSnapshot>({
    status: 'idle',
    score: 0,
    combo: 0,
    orbsCollected: 0,
    timeLeft: 45,
    hitsTaken: 0,
  });

  // Signal Match state
  const [sigStatus, setSigStatus] = useState<WorldMiniGameStatus>('idle');
  const [sigSequence, setSigSequence] = useState<number[]>([]);
  const [sigPlayerIndex, setSigPlayerIndex] = useState(0);
  const [sigLitPad, setSigLitPad] = useState<number | null>(null);
  const [sigShowing, setSigShowing] = useState(false);
  const [sigRound, setSigRound] = useState(0);
  const [sigScore, setSigScore] = useState(0);

  // Science Simulator state
  const [scienceMode, setScienceMode] = useState<ScienceSimMode>('physics');
  const [physicsParams, setPhysicsParams] = useState<PhysicsSimParams>({
    gravity: 9.8,
    launchSpeed: 12,
    launchAngleDeg: 52,
  });
  const [roboticsParams, setRoboticsParams] = useState<RoboticsSimParams>({
    targetX: 1.8,
    targetY: 1.4,
    autoSweep: true,
  });
  const [aiParams, setAiParams] = useState<AiSimParams>({
    hiddenNodes: 4,
    learningRate: 0.35,
    signalSpeed: 1.2,
  });
  const testedScienceModesRef = useRef<Set<ScienceSimMode>>(new Set());

  // AI World Interaction state
  const [aiMessages, setAiMessages] = useState<WorldAiMessage[]>([
    {
      id: 'welcome',
      role: 'max',
      text: 'I am connected inside MAX WORLD! Ask me about any landmark, science simulation, or quest—by text or voice.',
      emotion: 'happy',
      source: 'local',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [aiInput, setAiInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const effectiveEmotion = localEmotion ?? emotion;
  const selectedLandmark = useMemo(
    () => WORLD_LANDMARKS.find((l) => l.id === selectedLandmarkId) ?? WORLD_LANDMARKS[0],
    [selectedLandmarkId],
  );
  const explorer = useMemo(() => getExplorerLevel(worldState.xp), [worldState.xp]);
  const completedQuestsCount = useMemo(
    () => WORLD_QUESTS.filter((q) => worldState.quests[q.id]?.completed).length,
    [worldState.quests],
  );
  const physicsMetrics = useMemo(() => computePhysicsTrajectory(physicsParams), [physicsParams]);
  const roboticsIk = useMemo(() => solveTwoLinkArmIk(roboticsParams), [roboticsParams]);
  const aiMetrics = useMemo(() => computeAiNetworkMetrics(aiParams), [aiParams]);

  const speakIfEnabled = useCallback(
    (text: string) => {
      if (!voiceMuted && text.trim()) {
        onSpeakText(text);
      }
    },
    [onSpeakText, voiceMuted],
  );

  const commitWorldState = useCallback(
    (updater: (prev: MaxWorldPersistenceState) => MaxWorldPersistenceState) => {
      setWorldState((prev) => {
        const updated = updateQuestMetrics(updater(prev));
        const res = saveMaxWorldState(updated);
        setSaveNotice(res.ok ? 'Saved locally' : 'Saved in session memory');
        return updated;
      });
    },
    [],
  );

  const handleSelectLandmark = useCallback(
    (id: MaxWorldLandmarkId) => {
      setSelectedLandmarkId(id);
      const info = WORLD_LANDMARKS.find((l) => l.id === id);
      if (info) {
        setMaxBannerText(`${info.name}: ${info.maxGreeting}`);
        setLocalEmotion('excited');
        window.setTimeout(() => setLocalEmotion(null), 2600);
        commitWorldState((prev) => ({
          ...prev,
          visitedLandmarks: prev.visitedLandmarks.includes(id)
            ? prev.visitedLandmarks
            : [...prev.visitedLandmarks, id],
        }));
      }
    },
    [commitWorldState],
  );

  const handleGameSnapshot = useCallback(
    (snap: OrbRunnerSnapshot) => {
      setOrbSnapshot(snap);
      if (snap.status === 'won' || snap.status === 'gameover') {
        setLocalEmotion(snap.status === 'won' ? 'excited' : 'surprised');
        window.setTimeout(() => setLocalEmotion(null), 3000);
        const message =
          snap.status === 'won'
            ? `Time complete! You collected ${snap.orbsCollected} orbs and scored ${snap.score} points.`
            : `Drone hit limit reached! Final score: ${snap.score} points with ${snap.orbsCollected} orbs.`;
        setMaxBannerText(message);
        speakIfEnabled(message);
        commitWorldState((prev) => ({
          ...prev,
          scores: {
            ...prev.scores,
            orbRunnerBest: Math.max(prev.scores.orbRunnerBest, snap.score),
            gamesPlayed: prev.scores.gamesPlayed + 1,
          },
        }));
      }
    },
    [commitWorldState, speakIfEnabled],
  );

  // Clear Signal Match timers on unmount/close
  const clearSignalTimers = useCallback(() => {
    signalTimersRef.current.forEach((id) => window.clearTimeout(id));
    signalTimersRef.current = [];
  }, []);

  // Mount Three.js scene while open
  useEffect(() => {
    if (!open || !mountRef.current) return;
    setContextLost(false);
    const controller = new MaxWorldSceneController(
      mountRef.current,
      {
        settings: worldState.settings,
        emotion: effectiveEmotion,
        isSpeaking,
        speechLevel,
        speechRoundness,
        hologramMode,
        scienceMode,
        physicsParams,
        roboticsParams,
        aiParams,
      },
      {
        onSelectLandmark: handleSelectLandmark,
        onGameSnapshot: handleGameSnapshot,
        onContextLost: () => setContextLost(true),
        onContextRestored: () => setContextLost(false),
      },
    );
    sceneRef.current = controller;

    return () => {
      clearSignalTimers();
      recognitionRef.current?.stop();
      controller.dispose();
      sceneRef.current = null;
    };
    // Intentionally only mount/unmount on `open`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Sync live state to Three.js controller without remounting
  useEffect(() => {
    sceneRef.current?.updateState({
      settings: worldState.settings,
      emotion: effectiveEmotion,
      isSpeaking,
      speechLevel,
      speechRoundness,
      hologramMode,
      scienceMode,
      physicsParams,
      roboticsParams,
      aiParams,
    });
  }, [
    worldState.settings,
    effectiveEmotion,
    isSpeaking,
    speechLevel,
    speechRoundness,
    hologramMode,
    scienceMode,
    physicsParams,
    roboticsParams,
    aiParams,
  ]);

  // Sync camera/input helpers when switching tabs
  useEffect(() => {
    if (!open || !sceneRef.current) return;
    if (activeTab === 'science') {
      sceneRef.current.setCameraPreset('science');
      if (!testedScienceModesRef.current.has(scienceMode)) {
        testedScienceModesRef.current.add(scienceMode);
        commitWorldState((prev) => ({
          ...prev,
          simulationsRun: Math.max(prev.simulationsRun, testedScienceModesRef.current.size),
        }));
      }
    } else if (activeTab === 'builder') {
      sceneRef.current.setCameraPreset('builder');
    } else if (activeTab === 'game' && gameMode === 'orb_runner') {
      sceneRef.current.setCameraPreset('game');
    }
  }, [activeTab, scienceMode, gameMode, open, commitWorldState]);

  // Keyboard navigation & shortcuts
  useEffect(() => {
    if (!open) return;
    const syncMove = () => {
      const k = keysRef.current;
      const t = touchInputRef.current;
      const x = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0) + t.x;
      const z = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) + t.z;
      const jump = k.has('Space') || t.jump;
      const boost = k.has('ShiftLeft') || k.has('ShiftRight') || t.boost;
      sceneRef.current?.setMoveInput({
        x: Math.max(-1, Math.min(1, x)),
        z: Math.max(-1, Math.min(1, z)),
        jump,
        boost,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (isTyping) return;
      if (e.key.toLowerCase() === 'h') {
        setDockOpen((prev) => !prev);
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keysRef.current.add(e.code);
      syncMove();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      syncMove();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      keysRef.current.clear();
    };
  }, [open, onClose]);

  const setTouchVector = useCallback((patch: Partial<{ x: number; z: number; jump: boolean; boost: boolean }>) => {
    touchInputRef.current = { ...touchInputRef.current, ...patch };
    sceneRef.current?.setMoveInput({ ...touchInputRef.current });
  }, []);

  // Signal Match sequence playback
  const playSignalSequence = useCallback(
    (seq: number[]) => {
      clearSignalTimers();
      setSigShowing(true);
      setSigLitPad(null);
      seq.forEach((pad, idx) => {
        const startId = window.setTimeout(() => setSigLitPad(pad), idx * 620 + 240);
        const endId = window.setTimeout(() => setSigLitPad(null), idx * 620 + 540);
        signalTimersRef.current.push(startId, endId);
      });
      const doneId = window.setTimeout(() => setSigShowing(false), seq.length * 620 + 360);
      signalTimersRef.current.push(doneId);
    },
    [clearSignalTimers],
  );

  const startSignalMatch = useCallback(() => {
    const seq = generateSignalSequence(3);
    setSigStatus('playing');
    setSigSequence(seq);
    setSigPlayerIndex(0);
    setSigRound(1);
    setSigScore(0);
    setLocalEmotion('happy');
    playSignalSequence(seq);
  }, [playSignalSequence]);

  const handleSignalPadPress = useCallback(
    (padId: number) => {
      if (sigStatus !== 'playing' || sigShowing) return;
      setSigLitPad(padId);
      const t = window.setTimeout(() => setSigLitPad(null), 180);
      signalTimersRef.current.push(t);

      if (sigSequence[sigPlayerIndex] !== padId) {
        setSigStatus('gameover');
        setLocalEmotion('confused');
        window.setTimeout(() => setLocalEmotion(null), 2000);
        const msg = `Signal mismatch on round ${sigRound}. Score: ${sigScore}.`;
        setMaxBannerText(msg);
        speakIfEnabled(msg);
        commitWorldState((prev) => ({
          ...prev,
          scores: {
            ...prev.scores,
            signalMatchBest: Math.max(prev.scores.signalMatchBest, sigScore),
            gamesPlayed: prev.scores.gamesPlayed + 1,
          },
        }));
        return;
      }

      if (sigPlayerIndex + 1 === sigSequence.length) {
        const roundPoints = 20 + sigRound * 10;
        const nextScore = sigScore + roundPoints;
        setSigScore(nextScore);
        setLocalEmotion('excited');
        sceneRef.current?.triggerWave();
        commitWorldState((prev) => ({
          ...prev,
          scores: {
            ...prev.scores,
            signalMatchBest: Math.max(prev.scores.signalMatchBest, nextScore),
          },
        }));
        if (sigRound >= 5) {
          setSigStatus('won');
          const msg = `Signal Match mastered! You cleared all 5 rounds with ${nextScore} points.`;
          setMaxBannerText(msg);
          speakIfEnabled(msg);
          commitWorldState((prev) => ({
            ...prev,
            scores: { ...prev.scores, gamesPlayed: prev.scores.gamesPlayed + 1 },
          }));
          return;
        }
        const nextSeq = [...sigSequence, Math.floor(Math.random() * 4)];
        setSigSequence(nextSeq);
        setSigRound((r) => r + 1);
        setSigPlayerIndex(0);
        playSignalSequence(nextSeq);
      } else {
        setSigPlayerIndex((i) => i + 1);
      }
    },
    [sigStatus, sigShowing, sigSequence, sigPlayerIndex, sigRound, sigScore, playSignalSequence, commitWorldState, speakIfEnabled],
  );

  // Builder actions
  const handleAddObject = (type: MaxWorldObjectType) => {
    if (worldState.settings.placedObjects.length >= MAX_PLACED_OBJECTS) return;
    commitWorldState((prev) => {
      const nextObj = createPlacedObject(type, prev.settings.accentColor, prev.settings.placedObjects);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          placedObjects: [...prev.settings.placedObjects, nextObj],
        },
      };
    });
    sceneRef.current?.triggerWave();
  };

  const handleRemoveLastObject = () => {
    commitWorldState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        placedObjects: prev.settings.placedObjects.slice(0, -1),
      },
    }));
  };

  const handleClearObjects = () => {
    commitWorldState((prev) => ({
      ...prev,
      settings: { ...prev.settings, placedObjects: [] },
    }));
  };

  const handleResetWorld = () => {
    const fresh = createDefaultMaxWorldState();
    setWorldState((prev) => {
      const next = { ...fresh, xp: prev.xp, scores: prev.scores, quests: prev.quests, visitedLandmarks: prev.visitedLandmarks, simulationsRun: prev.simulationsRun, aiQuestionsAsked: prev.aiQuestionsAsked };
      saveMaxWorldState(next);
      return next;
    });
  };

  // AI World Interaction (real Gemini / existing MAX chat API)
  const handleAskMax = useCallback(
    async (questionOverride?: string) => {
      const text = (questionOverride ?? aiInput).trim();
      if (!text || aiBusy) return;
      setAiInput('');
      setAiError(null);
      setAiBusy(true);
      setLocalEmotion('thinking');
      setAiMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text, timestamp: new Date().toISOString() },
      ]);

      try {
        const prompt = buildWorldAiContextPrompt({
          question: text,
          settings: worldState.settings,
          selectedLandmark,
          completedQuests: completedQuestsCount,
          totalQuests: WORLD_QUESTS.length,
          activeTab,
          xp: worldState.xp,
        });
        const res = await sendChatMessage(prompt, [], languageMode, { personalityMode });
        const reply = res.reply?.trim() || 'I am right here inside MAX WORLD—try tapping a landmark or launching the Science Dome!';
        setAiMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: 'max',
            text: reply,
            emotion: res.emotion,
            source: res.source === 'gemini' ? 'gemini' : 'local',
            timestamp: new Date().toISOString(),
          },
        ]);
        setMaxBannerText(reply);
        setLocalEmotion(res.emotion);
        sceneRef.current?.triggerWave();
        speakIfEnabled(reply);
        commitWorldState((prev) => ({ ...prev, aiQuestionsAsked: prev.aiQuestionsAsked + 1 }));
        window.setTimeout(() => setLocalEmotion(null), 3200);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to reach MAX right now.';
        setAiError(message);
        setLocalEmotion('confused');
        window.setTimeout(() => setLocalEmotion(null), 2000);
      } finally {
        setAiBusy(false);
      }
    },
    [
      aiInput,
      aiBusy,
      worldState.settings,
      worldState.xp,
      selectedLandmark,
      completedQuestsCount,
      activeTab,
      languageMode,
      personalityMode,
      speakIfEnabled,
      commitWorldState,
    ],
  );

  // Voice input inside MAX WORLD using Web Speech API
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
      setAiError('Voice input is not supported in this browser. Type your question below.');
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
          setActiveTab('ai');
          setDockOpen(true);
          void handleAskMax(transcript);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setAiError('Could not start microphone listening.');
    }
  };

  const focusCamera = (preset: MaxWorldCameraPreset, id?: MaxWorldLandmarkId) => {
    sceneRef.current?.setCameraPreset(preset, id);
  };

  if (!open) return null;

  const tabs: Array<{ id: MaxWorldTab; label: string; icon: React.ReactNode }> = [
    { id: 'explore', label: 'Explore', icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'game', label: 'Game', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
    { id: 'quests', label: 'Quests', icon: <Trophy className="w-3.5 h-3.5" /> },
    { id: 'science', label: 'Science', icon: <Atom className="w-3.5 h-3.5" /> },
    { id: 'builder', label: 'Builder', icon: <Hammer className="w-3.5 h-3.5" /> },
    { id: 'ai', label: 'Ask MAX', icon: <MessageCircle className="w-3.5 h-3.5" /> },
  ];

  // SVG Loss Curve points for AI simulator
  const lossPoints = aiMetrics.lossCurve
    .map((val, i) => {
      const x = (i / Math.max(1, aiMetrics.lossCurve.length - 1)) * 220;
      const y = 62 - Math.min(1, val / 1.1) * 54;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div
      className="fixed inset-0 z-40 bg-[#070B1A] text-slate-100 select-none overflow-hidden"
      data-testid="max-world-workspace"
    >
      {/* Dedicated isolated 3D WebGL mount (zero React children) */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Top Navigation Header (solid semi-opaque, no backdrop-blur over WebGL) */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-[#080D21]/92 border-b border-indigo-400/20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 to-violet-600 flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
              MAX WORLD
            </h1>
            <p className="text-[11px] text-slate-300/85 truncate tabular-nums">
              Lv {explorer.level} · {worldState.xp} XP · {completedQuestsCount}/{WORLD_QUESTS.length} Quests
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleHologramMode}
            data-testid="max-world-hologram-toggle"
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              hologramMode
                ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                : 'bg-slate-900/90 border-slate-700 text-slate-300 hover:border-indigo-400/60'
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
            onClick={() => setVoiceMuted((v) => !v)}
            className="p-1.5 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-300 hover:text-white"
            title={voiceMuted ? 'Unmute MAX voice' : 'Mute MAX voice'}
            aria-label={voiceMuted ? 'Unmute MAX voice' : 'Mute MAX voice'}
          >
            {voiceMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid="max-world-close-button"
            className="p-1.5 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 hover:border-rose-400/70 hover:text-rose-200"
            title="Close MAX WORLD (Esc)"
            aria-label="Close MAX WORLD"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Active Orb Runner compact HUD */}
      {orbSnapshot.status === 'playing' && (
        <div className="absolute top-16 left-3 z-20 px-3 py-2 rounded-xl bg-[#0B1026]/92 border border-amber-400/40 text-xs tabular-nums flex items-center gap-3">
          <div>
            <span className="text-slate-400 block text-[10px]">SCORE</span>
            <span className="font-bold text-amber-300 text-sm">{orbSnapshot.score}</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">COMBO</span>
            <span className="font-bold text-sky-300 text-sm">x{Math.max(1, orbSnapshot.combo)}</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">TIME</span>
            <span className="font-bold text-white text-sm">{orbSnapshot.timeLeft}s</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">HITS</span>
            <span className="font-bold text-rose-300 text-sm">{orbSnapshot.hitsTaken}/3</span>
          </div>
        </div>
      )}

      {/* Subtle Floating MAX Dialogue Banner */}
      {maxBannerText && !contextLost && (
        <div className="absolute top-16 right-3 left-auto sm:left-1/2 sm:-translate-x-1/2 sm:right-auto z-20 max-w-[90vw] sm:max-w-lg px-3.5 py-2 rounded-xl bg-[#0B1026]/92 border border-indigo-400/35 flex items-start gap-2.5">
          <p className="text-xs text-slate-200 leading-relaxed flex-1">{maxBannerText}</p>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => speakIfEnabled(maxBannerText)}
              className="p-1 rounded-md text-sky-300 hover:bg-sky-500/20"
              title="Speak"
              aria-label="Speak message"
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMaxBannerText(null)}
              className="p-1 rounded-md text-slate-400 hover:text-white"
              aria-label="Dismiss message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* WebGL context-lost fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#070B1A]/95 p-6">
          <div className="max-w-sm w-full rounded-2xl border border-rose-400/40 bg-[#0F1633] p-5 text-center space-y-3">
            <h2 className="text-base font-semibold text-white">3D Display Paused</h2>
            <p className="text-xs text-slate-300">
              Your device temporarily paused WebGL graphics. Close and reopen MAX WORLD to restore the 3D scene.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold"
            >
              Return to MAX
            </button>
          </div>
        </div>
      )}

      {/* Touch controls during Orb Runner (or when dock is hidden) */}
      {(orbSnapshot.status === 'playing' || !dockOpen) && (
        <>
          <div className="fixed left-3 bottom-20 sm:bottom-24 z-20 grid grid-cols-3 gap-1 w-28">
            <div />
            <button
              type="button"
              aria-label="Move forward"
              onPointerDown={() => setTouchVector({ z: -1 })}
              onPointerUp={() => setTouchVector({ z: 0 })}
              onPointerLeave={() => setTouchVector({ z: 0 })}
              onPointerCancel={() => setTouchVector({ z: 0 })}
              className="h-9 rounded-lg bg-[#0B1026]/88 border border-indigo-400/35 text-xs font-bold text-slate-100 active:bg-sky-500/40"
            >
              ▲
            </button>
            <div />
            <button
              type="button"
              aria-label="Move left"
              onPointerDown={() => setTouchVector({ x: -1 })}
              onPointerUp={() => setTouchVector({ x: 0 })}
              onPointerLeave={() => setTouchVector({ x: 0 })}
              onPointerCancel={() => setTouchVector({ x: 0 })}
              className="h-9 rounded-lg bg-[#0B1026]/88 border border-indigo-400/35 text-xs font-bold text-slate-100 active:bg-sky-500/40"
            >
              ◀
            </button>
            <button
              type="button"
              aria-label="Move back"
              onPointerDown={() => setTouchVector({ z: 1 })}
              onPointerUp={() => setTouchVector({ z: 0 })}
              onPointerLeave={() => setTouchVector({ z: 0 })}
              onPointerCancel={() => setTouchVector({ z: 0 })}
              className="h-9 rounded-lg bg-[#0B1026]/88 border border-indigo-400/35 text-xs font-bold text-slate-100 active:bg-sky-500/40"
            >
              ▼
            </button>
            <button
              type="button"
              aria-label="Move right"
              onPointerDown={() => setTouchVector({ x: 1 })}
              onPointerUp={() => setTouchVector({ x: 0 })}
              onPointerLeave={() => setTouchVector({ x: 0 })}
              onPointerCancel={() => setTouchVector({ x: 0 })}
              className="h-9 rounded-lg bg-[#0B1026]/88 border border-indigo-400/35 text-xs font-bold text-slate-100 active:bg-sky-500/40"
            >
              ▶
            </button>
          </div>
          <div className="fixed right-3 bottom-20 sm:bottom-24 z-20 flex flex-col gap-1.5">
            <button
              type="button"
              onPointerDown={() => setTouchVector({ jump: true })}
              onPointerUp={() => setTouchVector({ jump: false })}
              onPointerLeave={() => setTouchVector({ jump: false })}
              onPointerCancel={() => setTouchVector({ jump: false })}
              className="px-3.5 py-2.5 rounded-lg bg-sky-500/28 border border-sky-400/60 text-xs font-semibold text-sky-100 active:bg-sky-400 active:text-slate-950"
            >
              Jump
            </button>
            <button
              type="button"
              onPointerDown={() => setTouchVector({ boost: true })}
              onPointerUp={() => setTouchVector({ boost: false })}
              onPointerLeave={() => setTouchVector({ boost: false })}
              onPointerCancel={() => setTouchVector({ boost: false })}
              className="px-3.5 py-2 rounded-lg bg-violet-500/28 border border-violet-400/60 text-xs font-semibold text-violet-100 active:bg-violet-400 active:text-slate-950"
            >
              Boost
            </button>
          </div>
        </>
      )}

      {/* Single Collapsible Bottom Control Dock (no backdrop-blur over WebGL) */}
      <div className="fixed bottom-0 inset-x-0 z-20 flex flex-col items-center pointer-events-none">
        <div className="w-full max-w-4xl pointer-events-auto bg-[#0B1026]/95 border-t sm:border-x border-indigo-400/25 sm:rounded-t-2xl overflow-hidden">
          {/* Tab strip + Collapse button */}
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-slate-800">
            <nav className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1" aria-label="MAX WORLD modes">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`max-world-tab-${tab.id}`}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setDockOpen(true);
                    }}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                      active
                        ? 'bg-indigo-500/30 text-white border border-indigo-400/60'
                        : 'text-slate-300 hover:bg-slate-800/80 border border-transparent'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={() => setDockOpen((d) => !d)}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-slate-300 hover:bg-slate-800"
              title="Toggle Controls (H)"
            >
              {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{dockOpen ? 'Hide' : 'Controls'}</span>
            </button>
          </div>

          {dockOpen && (
            <div className="p-3 sm:p-4 max-h-[38vh] sm:max-h-[34vh] overflow-y-auto">
              {/* 1. EXPLORE */}
              {activeTab === 'explore' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] uppercase tracking-wider text-slate-400 mr-1">Landmarks</span>
                      {WORLD_LANDMARKS.map((lm) => (
                        <button
                          key={lm.id}
                          type="button"
                          onClick={() => {
                            handleSelectLandmark(lm.id);
                            focusCamera('landmark', lm.id);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs border transition ${
                            selectedLandmarkId === lm.id
                              ? 'bg-sky-500/25 border-sky-400 text-white'
                              : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-indigo-400/50'
                          }`}
                        >
                          {lm.shortName}
                        </button>
                      ))}
                    </div>
                    <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-white">{selectedLandmark.name}</h3>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('ai');
                            void handleAskMax(`Tell me something cool about the ${selectedLandmark.name}.`);
                          }}
                          className="text-[11px] font-medium text-sky-300 hover:text-sky-200"
                        >
                          Ask MAX
                        </button>
                      </div>
                      <p className="text-xs text-slate-300">{selectedLandmark.description}</p>
                      <p className="text-[11px] text-indigo-300/90">Fact: {selectedLandmark.funFact}</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Camera Views</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => focusCamera('overview')}
                        className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:border-indigo-400/60"
                      >
                        Overview
                      </button>
                      <button
                        type="button"
                        onClick={() => focusCamera('max_close')}
                        className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:border-indigo-400/60"
                      >
                        Meet MAX
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('science');
                          focusCamera('science');
                        }}
                        className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:border-indigo-400/60"
                      >
                        Science Rig
                      </button>
                      <button
                        type="button"
                        onClick={() => sceneRef.current?.triggerWave()}
                        className="px-2.5 py-2 rounded-lg bg-indigo-500/25 border border-indigo-400/50 text-xs text-indigo-100 hover:bg-indigo-500/35"
                      >
                        Wave Hi
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Drag to orbit · Scroll to zoom · WASD/Arrows move · Space jumps.
                    </p>
                  </div>
                </div>
              )}

              {/* 2. GAME */}
              {activeTab === 'game' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setGameMode('orb_runner')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                          gameMode === 'orb_runner'
                            ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        Energy Orb Runner
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sceneRef.current?.stopOrbRunner();
                          setGameMode('signal_match');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                          gameMode === 'signal_match'
                            ? 'bg-violet-500/25 border-violet-400 text-violet-100'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        Signal Match
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-300 tabular-nums">
                      Orb Best {worldState.scores.orbRunnerBest} · Signal Best {worldState.scores.signalMatchBest}
                    </div>
                  </div>

                  {gameMode === 'orb_runner' ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-900/90 border border-slate-800 p-3">
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-white">
                          {orbSnapshot.status === 'won'
                            ? 'Round Complete!'
                            : orbSnapshot.status === 'gameover'
                              ? 'Shields Depleted'
                              : orbSnapshot.status === 'playing'
                                ? 'Collect glowing orbs and jump over drones!'
                                : '3D Energy Orb Runner'}
                        </h3>
                        <p className="text-xs text-slate-300 tabular-nums">
                          {orbSnapshot.status === 'idle'
                            ? '45-second sprint across the plaza. Chain pickups for combos up to x5.'
                            : `Score ${orbSnapshot.score} · Orbs ${orbSnapshot.orbsCollected} · Time ${orbSnapshot.timeLeft}s · Hits ${orbSnapshot.hitsTaken}/3`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            sceneRef.current?.startOrbRunner();
                            setDockOpen(false);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>{orbSnapshot.status === 'idle' ? 'Play 3D Run' : 'Restart'}</span>
                        </button>
                        {orbSnapshot.status === 'playing' && (
                          <button
                            type="button"
                            onClick={() => sceneRef.current?.stopOrbRunner()}
                            className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200"
                          >
                            Stop
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-slate-200">
                          {sigStatus === 'idle'
                            ? 'Watch the color sequence and repeat it back to win 5 rounds.'
                            : sigShowing
                              ? `Round ${sigRound}: Watch closely…`
                              : sigStatus === 'playing'
                                ? `Round ${sigRound}: Tap ${sigSequence.length - sigPlayerIndex} more`
                                : sigStatus === 'won'
                                  ? `Victory! Final score ${sigScore}`
                                  : `Game Over · Score ${sigScore}`}
                        </p>
                        <button
                          type="button"
                          onClick={startSignalMatch}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-white text-xs font-semibold"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{sigStatus === 'idle' ? 'Start' : 'Restart'}</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        {SIGNAL_PADS.map((pad) => (
                          <button
                            key={pad.id}
                            type="button"
                            disabled={sigStatus !== 'playing' || sigShowing}
                            onClick={() => handleSignalPadPress(pad.id)}
                            className={`h-12 rounded-xl border text-xs font-semibold transition ${
                              sigLitPad === pad.id ? pad.lit : pad.base
                            } disabled:opacity-65`}
                          >
                            {pad.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3. QUESTS */}
              {activeTab === 'quests' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">
                      Explorer Level <strong className="text-white">{explorer.level}</strong>
                    </span>
                    <span className="text-sky-300 tabular-nums">
                      {explorer.currentXp}/{explorer.nextLevelXp} XP to next level
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-sky-400 to-violet-400 transition-all"
                      style={{ width: `${(explorer.currentXp / explorer.nextLevelXp) * 100}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {WORLD_QUESTS.map((q) => {
                      const prog = worldState.quests[q.id];
                      const current = prog?.current ?? 0;
                      const done = Boolean(prog?.completed);
                      const pct = Math.min(100, (current / q.targetCount) * 100);
                      return (
                        <div
                          key={q.id}
                          className={`rounded-xl border p-2.5 space-y-1.5 ${
                            done
                              ? 'bg-emerald-950/35 border-emerald-400/45'
                              : 'bg-slate-900/90 border-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-xs font-semibold text-white">{q.title}</h4>
                            <span className={`text-[10px] font-medium shrink-0 ${done ? 'text-emerald-300' : 'text-amber-300'}`}>
                              {done ? 'Done' : `+${q.rewardXp} XP`}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 leading-snug">{q.description}</p>
                          <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full transition-all ${done ? 'bg-emerald-400' : 'bg-sky-400'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                            <span>
                              {current}/{q.targetCount}
                            </span>
                            <span>Badge: {q.rewardBadge}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. SCIENCE */}
              {activeTab === 'science' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['physics', 'robotics', 'ai'] as ScienceSimMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setScienceMode(mode)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium border capitalize ${
                          scienceMode === mode
                            ? 'bg-teal-500/25 border-teal-400 text-teal-100'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {mode === 'ai' ? 'AI Neural Net' : mode}
                      </button>
                    ))}
                  </div>

                  {scienceMode === 'physics' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl bg-slate-900/90 border border-slate-800 p-3 text-xs">
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-300">Gravity</span>
                          <span className="text-teal-300 tabular-nums">{physicsParams.gravity.toFixed(1)} m/s²</span>
                        </div>
                        <input
                          type="range"
                          min={1.6}
                          max={24.8}
                          step={0.1}
                          value={physicsParams.gravity}
                          onChange={(e) => setPhysicsParams((p) => ({ ...p, gravity: Number(e.target.value) }))}
                          className="w-full accent-teal-400"
                        />
                        <div className="flex gap-1 pt-0.5">
                          {[
                            ['Moon', 1.6],
                            ['Mars', 3.7],
                            ['Earth', 9.8],
                            ['Jupiter', 24.8],
                          ].map(([lbl, g]) => (
                            <button
                              key={lbl as string}
                              type="button"
                              onClick={() => setPhysicsParams((p) => ({ ...p, gravity: g as number }))}
                              className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200 hover:bg-slate-700"
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </label>
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-300">Launch Speed</span>
                          <span className="text-teal-300 tabular-nums">{physicsParams.launchSpeed} m/s</span>
                        </div>
                        <input
                          type="range"
                          min={4}
                          max={24}
                          step={1}
                          value={physicsParams.launchSpeed}
                          onChange={(e) => setPhysicsParams((p) => ({ ...p, launchSpeed: Number(e.target.value) }))}
                          className="w-full accent-teal-400"
                        />
                        <div className="flex justify-between pt-1">
                          <span className="text-slate-300">Angle</span>
                          <span className="text-teal-300 tabular-nums">{physicsParams.launchAngleDeg}°</span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={80}
                          step={1}
                          value={physicsParams.launchAngleDeg}
                          onChange={(e) => setPhysicsParams((p) => ({ ...p, launchAngleDeg: Number(e.target.value) }))}
                          className="w-full accent-teal-400"
                        />
                      </label>
                      <div className="flex flex-col justify-center gap-1 text-slate-200 tabular-nums">
                        <div>Max Height: <strong className="text-teal-300">{physicsMetrics.maxHeight.toFixed(2)} m</strong></div>
                        <div>Range: <strong className="text-sky-300">{physicsMetrics.range.toFixed(2)} m</strong></div>
                        <div>Flight Time: <strong className="text-violet-300">{physicsMetrics.flightTime.toFixed(2)} s</strong></div>
                      </div>
                    </div>
                  )}

                  {scienceMode === 'robotics' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl bg-slate-900/90 border border-slate-800 p-3 text-xs">
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-300">Target X</span>
                          <span className="text-violet-300 tabular-nums">{roboticsParams.targetX.toFixed(2)} m</span>
                        </div>
                        <input
                          type="range"
                          min={-2.2}
                          max={2.6}
                          step={0.05}
                          value={roboticsParams.targetX}
                          onChange={(e) =>
                            setRoboticsParams((p) => ({ ...p, autoSweep: false, targetX: Number(e.target.value) }))
                          }
                          className="w-full accent-violet-400"
                        />
                      </label>
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-300">Target Y</span>
                          <span className="text-violet-300 tabular-nums">{roboticsParams.targetY.toFixed(2)} m</span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={2.6}
                          step={0.05}
                          value={roboticsParams.targetY}
                          onChange={(e) =>
                            setRoboticsParams((p) => ({ ...p, autoSweep: false, targetY: Number(e.target.value) }))
                          }
                          className="w-full accent-violet-400"
                        />
                      </label>
                      <div className="space-y-1.5 tabular-nums">
                        <div>Shoulder: <strong className="text-sky-300">{roboticsIk.shoulderDeg.toFixed(1)}°</strong> · Elbow: <strong className="text-violet-300">{roboticsIk.elbowDeg.toFixed(1)}°</strong></div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={roboticsIk.reachable ? 'text-teal-300' : 'text-rose-300'}>
                            {roboticsIk.reachable ? 'Reachable target' : 'Clamped to reach'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setRoboticsParams((p) => ({ ...p, autoSweep: !p.autoSweep }))}
                            className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-[11px]"
                          >
                            {roboticsParams.autoSweep ? 'Manual' : 'Auto Sweep'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {scienceMode === 'ai' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl bg-slate-900/90 border border-slate-800 p-3 text-xs items-center">
                      <div className="space-y-2">
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-300">Hidden Neurons</span>
                            <span className="text-violet-300 tabular-nums">{aiParams.hiddenNodes}</span>
                          </div>
                          <input
                            type="range"
                            min={2}
                            max={6}
                            step={1}
                            value={aiParams.hiddenNodes}
                            onChange={(e) => setAiParams((p) => ({ ...p, hiddenNodes: Number(e.target.value) }))}
                            className="w-full accent-violet-400"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-300">Learning Rate</span>
                            <span className="text-sky-300 tabular-nums">{aiParams.learningRate.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={1.0}
                            step={0.05}
                            value={aiParams.learningRate}
                            onChange={(e) => setAiParams((p) => ({ ...p, learningRate: Number(e.target.value) }))}
                            className="w-full accent-sky-400"
                          />
                        </label>
                      </div>
                      <div className="space-y-1 tabular-nums">
                        <div>Est. Accuracy: <strong className="text-teal-300">{aiMetrics.estimatedAccuracyPct}%</strong></div>
                        <div>Convergence: <strong className="text-sky-300">{aiMetrics.convergenceSteps} steps</strong></div>
                        <label className="block pt-1">
                          <span className="text-slate-400 text-[11px]">Pulse Speed ({aiParams.signalSpeed.toFixed(1)}x)</span>
                          <input
                            type="range"
                            min={0.4}
                            max={2.4}
                            step={0.1}
                            value={aiParams.signalSpeed}
                            onChange={(e) => setAiParams((p) => ({ ...p, signalSpeed: Number(e.target.value) }))}
                            className="w-full accent-teal-400"
                          />
                        </label>
                      </div>
                      <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                        <span className="text-[10px] text-slate-400 block mb-1">Training Loss Curve</span>
                        <svg viewBox="0 0 220 68" className="w-full h-14 overflow-visible" aria-label="Training loss curve">
                          <polyline
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth="2.4"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            points={lossPoints}
                          />
                        </svg>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 5. BUILDER */}
              {activeTab === 'builder' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Biome</span>
                      <div className="grid grid-cols-2 gap-1">
                        {WORLD_BIOMES.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() =>
                              commitWorldState((prev) => ({
                                ...prev,
                                settings: { ...prev.settings, biome: b.id },
                              }))
                            }
                            className={`px-2 py-1.5 rounded-lg border text-[11px] truncate ${
                              worldState.settings.biome === b.id
                                ? 'bg-indigo-500/30 border-indigo-400 text-white'
                                : 'bg-slate-900 border-slate-700 text-slate-300'
                            }`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Sky Lighting</span>
                      <div className="grid grid-cols-2 gap-1">
                        {WORLD_TIME_THEMES.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() =>
                              commitWorldState((prev) => ({
                                ...prev,
                                settings: { ...prev.settings, timeTheme: t.id },
                              }))
                            }
                            className={`px-2 py-1.5 rounded-lg border text-[11px] ${
                              worldState.settings.timeTheme === t.id
                                ? 'bg-sky-500/30 border-sky-400 text-white'
                                : 'bg-slate-900 border-slate-700 text-slate-300'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Accent & Atmosphere</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {WORLD_ACCENT_SWATCHES.map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            aria-label={`Accent ${sw.label}`}
                            onClick={() =>
                              commitWorldState((prev) => ({
                                ...prev,
                                settings: { ...prev.settings, accentColor: sw.hex },
                              }))
                            }
                            className={`w-6 h-6 rounded-full border-2 ${
                              worldState.settings.accentColor === sw.hex ? 'border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: sw.hex }}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1 pt-0.5">
                        {(['low', 'medium', 'high'] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() =>
                              commitWorldState((prev) => ({
                                ...prev,
                                settings: { ...prev.settings, particleDensity: lvl },
                              }))
                            }
                            className={`px-2 py-0.5 rounded capitalize text-[11px] border ${
                              worldState.settings.particleDensity === lvl
                                ? 'bg-slate-700 border-slate-500 text-white'
                                : 'bg-slate-900 border-slate-800 text-slate-400'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">
                        Add ({worldState.settings.placedObjects.length}/{MAX_PLACED_OBJECTS}):
                      </span>
                      {WORLD_OBJECT_CATALOG.map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          onClick={() => handleAddObject(item.type)}
                          disabled={worldState.settings.placedObjects.length >= MAX_PLACED_OBJECTS}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400/70 disabled:opacity-45"
                        >
                          + {item.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleRemoveLastObject}
                        disabled={worldState.settings.placedObjects.length === 0}
                        className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 disabled:opacity-40"
                      >
                        Undo
                      </button>
                      <button
                        type="button"
                        onClick={handleClearObjects}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-rose-300 hover:border-rose-400/60"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleResetWorld}
                        className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
                      >
                        Reset
                      </button>
                      <span className="text-[10px] text-emerald-300 ml-1">{saveNotice}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* 6. ASK MAX */}
              {activeTab === 'ai' && (
                <div className="space-y-2.5">
                  <div className="max-h-28 overflow-y-auto space-y-1.5 pr-1">
                    {aiMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`text-xs rounded-xl px-3 py-2 ${
                          msg.role === 'user'
                            ? 'bg-indigo-500/25 border border-indigo-400/35 text-white ml-8'
                            : 'bg-slate-900 border border-slate-800 text-slate-200 mr-8'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="leading-relaxed">{msg.text}</span>
                          {msg.role === 'max' && (
                            <button
                              type="button"
                              onClick={() => speakIfEnabled(msg.text)}
                              className="p-0.5 text-sky-300 hover:text-sky-200 shrink-0"
                              aria-label="Speak response"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {aiBusy && (
                      <div className="text-xs text-sky-300 px-2">MAX is thinking…</div>
                    )}
                    {aiError && (
                      <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-2.5 py-1.5">
                        {aiError}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_AI_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void handleAskMax(q)}
                        className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 hover:border-sky-400/60"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                  <form
                    className="flex items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAskMax();
                    }}
                  >
                    <input
                      type="text"
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      placeholder="Ask MAX about this world, landmarks, or science…"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={toggleVoiceInput}
                      className={`p-2 rounded-xl border ${
                        listening
                          ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                      title={listening ? 'Stop voice input' : 'Speak to MAX'}
                      aria-label={listening ? 'Stop voice input' : 'Speak to MAX'}
                    >
                      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                    <button
                      type="submit"
                      disabled={aiBusy || !aiInput.trim()}
                      className="p-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-40"
                      aria-label="Send message to MAX"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
