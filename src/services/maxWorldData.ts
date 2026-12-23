import type {
  AiSimMetrics,
  AiSimParams,
  MaxWorldBiome,
  MaxWorldLandmarkId,
  MaxWorldObjectType,
  MaxWorldPersistenceState,
  MaxWorldSettings,
  MaxWorldTimeTheme,
  PhysicsSimMetrics,
  PhysicsSimParams,
  PlacedWorldObject,
  RoboticsIkSolution,
  RoboticsSimParams,
  WorldBiomePreset,
  WorldLandmarkInfo,
  WorldQuest,
  WorldTimeThemePreset,
} from '../types/maxWorld';

export const MAX_WORLD_STORAGE_KEY = 'max_world_state_v1';
export const MAX_WORLD_ARENA_RADIUS = 18;
export const MAX_PLACED_OBJECTS = 28;

export const WORLD_BIOMES: WorldBiomePreset[] = [
  {
    id: 'orbital_citadel',
    label: 'Orbital Citadel',
    description: 'Deep cobalt plateau with luminous titanium walkways and distant spire ridges.',
    terrainTopHex: '#182447',
    terrainLowHex: '#0c132b',
    plazaHex: '#121b38',
    rockHex: '#253159',
    accentHex: '#38bdf8',
    fogHex: '#0b1026',
    fogDensity: 0.017,
  },
  {
    id: 'crystal_valley',
    label: 'Crystal Valley',
    description: 'Iridescent violet valley surrounded by quartz ridges and drifting starlight spores.',
    terrainTopHex: '#261a4a',
    terrainLowHex: '#120d29',
    plazaHex: '#1b143b',
    rockHex: '#3a2a6b',
    accentHex: '#a855f7',
    fogHex: '#140c2d',
    fogDensity: 0.018,
  },
  {
    id: 'solar_mesa',
    label: 'Solar Mesa',
    description: 'Terracotta exo-desert lit by golden atmospheric dust and clean solar relays.',
    terrainTopHex: '#4f3327',
    terrainLowHex: '#261614',
    plazaHex: '#332424',
    rockHex: '#6b4534',
    accentHex: '#f59e0b',
    fogHex: '#291716',
    fogDensity: 0.016,
  },
  {
    id: 'aurora_fjord',
    label: 'Aurora Fjord',
    description: 'Glacial emerald highlands beneath calm cyan aurora light curtains.',
    terrainTopHex: '#16353d',
    terrainLowHex: '#0a1c24',
    plazaHex: '#102933',
    rockHex: '#234a54',
    accentHex: '#2dd4bf',
    fogHex: '#091a22',
    fogDensity: 0.017,
  },
];

export const WORLD_TIME_THEMES: WorldTimeThemePreset[] = [
  {
    id: 'twilight',
    label: 'Twilight',
    skyTopHex: '#070b1a',
    skyMidHex: '#171a42',
    skyBottomHex: '#31235c',
    keyLightHex: '#ffe9d6',
    keyIntensity: 2.15,
    hemiSkyHex: '#93c5fd',
    hemiGroundHex: '#1e1b4b',
    hemiIntensity: 0.78,
    fogHex: '#101430',
  },
  {
    id: 'dawn',
    label: 'Dawn',
    skyTopHex: '#1b2852',
    skyMidHex: '#4b3f72',
    skyBottomHex: '#b86f5b',
    keyLightHex: '#ffd7ad',
    keyIntensity: 2.35,
    hemiSkyHex: '#fde68a',
    hemiGroundHex: '#312e81',
    hemiIntensity: 0.9,
    fogHex: '#332a47',
  },
  {
    id: 'midnight',
    label: 'Midnight',
    skyTopHex: '#02040d',
    skyMidHex: '#090e26',
    skyBottomHex: '#171a3a',
    keyLightHex: '#cbd5e1',
    keyIntensity: 1.5,
    hemiSkyHex: '#818cf8',
    hemiGroundHex: '#0f172a',
    hemiIntensity: 0.56,
    fogHex: '#070a1c',
  },
  {
    id: 'solar',
    label: 'Solar Day',
    skyTopHex: '#1d4e89',
    skyMidHex: '#3b82b6',
    skyBottomHex: '#8ecae6',
    keyLightHex: '#fff5e4',
    keyIntensity: 2.6,
    hemiSkyHex: '#e0f2fe',
    hemiGroundHex: '#334155',
    hemiIntensity: 1.05,
    fogHex: '#2e5984',
  },
];

export const WORLD_OBJECT_CATALOG: Array<{
  type: MaxWorldObjectType;
  label: string;
  description: string;
}> = [
  { type: 'energy_spire', label: 'Energy Spire', description: 'Tall harmonic relay tower with floating rings.' },
  { type: 'holo_tree', label: 'Crystal Tree', description: 'Branching metallic trunk topped with glowing foliage.' },
  { type: 'solar_arch', label: 'Solar Arch', description: 'Sculpted gateway arch with radiant crest.' },
  { type: 'hover_beacon', label: 'Hover Beacon', description: 'Floating navigation pylon with stabilizer fins.' },
  { type: 'crystal_cluster', label: 'Crystal Cluster', description: 'Multi-shard glowing mineral formation.' },
];

export const WORLD_ACCENT_SWATCHES = [
  { label: 'Cyan', hex: '#38bdf8' },
  { label: 'Violet', hex: '#a855f7' },
  { label: 'Teal', hex: '#2dd4bf' },
  { label: 'Amber', hex: '#f59e0b' },
  { label: 'Rose', hex: '#fb7185' },
  { label: 'Lime', hex: '#a3e635' },
];

export const WORLD_LANDMARKS: WorldLandmarkInfo[] = [
  {
    id: 'max_hub',
    name: 'MAX Central Hub',
    shortName: 'Central Hub',
    x: 0,
    z: 0,
    color: '#38bdf8',
    description: 'The heart of MAX World where MAX greets explorers and coordinates quests.',
    funFact: 'Its concentric rings align directly with the cardinal navigation beacons.',
    relatedTab: 'ai',
    maxGreeting: 'Welcome to the Central Hub! Tap any structure around the plaza or ask me anything about our world.',
  },
  {
    id: 'science_dome',
    name: 'Science Simulator Dome',
    shortName: 'Science Dome',
    x: -9.5,
    z: -4.5,
    color: '#2dd4bf',
    description: 'Interactive lab running live 3D physics, inverse-kinematics robotics, and neural network flow.',
    funFact: 'Every slider change updates the live 3D simulation rig right outside this dome.',
    relatedTab: 'science',
    maxGreeting: 'Ready to experiment? Open Science to adjust gravity, guide the robotic arm, or tune the neural network.',
  },
  {
    id: 'game_gate',
    name: 'Game Arena Gate',
    shortName: 'Game Gate',
    x: 9.5,
    z: -4.5,
    color: '#f59e0b',
    description: 'Launch point for Energy Orb Runner and Signal Match challenges.',
    funFact: 'Collecting orbs back-to-back builds a speed combo multiplier.',
    relatedTab: 'game',
    maxGreeting: 'Game Gate energized! Steer me to collect glowing orbs and dodge drones—or test your memory on Signal Match.',
  },
  {
    id: 'crystal_relay',
    name: 'Crystal Relay Spire',
    shortName: 'Crystal Relay',
    x: -7.5,
    z: 7.5,
    color: '#a855f7',
    description: 'Tall photonic relay storing quest telemetry and atmospheric color harmonies.',
    funFact: 'Its orbiting rings pulse in sync with the world accent color you choose.',
    relatedTab: 'quests',
    maxGreeting: 'This relay tracks our Quest milestones. Check the Quests tab to see your next reward!',
  },
  {
    id: 'solar_observatory',
    name: 'Solar Observatory',
    shortName: 'Observatory',
    x: 8.5,
    z: 7.0,
    color: '#fb7185',
    description: 'Stepped astronomical tower monitoring sky gradients, starfields, and time-of-day lighting.',
    funFact: 'Switch between Dawn, Solar Day, Twilight, and Midnight to see dynamic atmospheric light.',
    relatedTab: 'explore',
    maxGreeting: 'From the Observatory you can admire the horizon fog and switch the sky mood anytime.',
  },
  {
    id: 'builder_pad',
    name: 'World Builder Pad',
    shortName: 'Builder Pad',
    x: 0,
    z: -10.5,
    color: '#a3e635',
    description: 'Terraform terrace where you design, place, and save custom structures across the landscape.',
    funFact: 'You can place up to 28 custom structures and save your layout automatically.',
    relatedTab: 'builder',
    maxGreeting: 'Welcome to the Builder Pad! Choose a biome, accent color, and place your own futuristic landmarks.',
  },
];

export const WORLD_QUESTS: WorldQuest[] = [
  {
    id: 'quest_explore_landmarks',
    title: 'Horizon Scout',
    description: 'Tap and inspect 3 different landmarks around MAX World.',
    objectiveLabel: 'Landmarks inspected',
    targetCount: 3,
    rewardXp: 120,
    rewardBadge: 'Scout Crest',
    category: 'explore',
  },
  {
    id: 'quest_orb_collector',
    title: 'Energy Harvester',
    description: 'Score at least 50 points in a single Energy Orb Runner or Signal Match run.',
    objectiveLabel: 'Best score target',
    targetCount: 50,
    rewardXp: 150,
    rewardBadge: 'Pulse Pilot',
    category: 'game',
  },
  {
    id: 'quest_science_lab',
    title: 'Lab Pioneer',
    description: 'Switch or run 2 interactive science simulations (Physics, Robotics, or AI).',
    objectiveLabel: 'Simulations tested',
    targetCount: 2,
    rewardXp: 130,
    rewardBadge: 'Lab Spark',
    category: 'science',
  },
  {
    id: 'quest_world_architect',
    title: 'World Architect',
    description: 'Place 2 custom structures in the landscape using World Builder.',
    objectiveLabel: 'Structures placed',
    targetCount: 2,
    rewardXp: 140,
    rewardBadge: 'Architect Key',
    category: 'builder',
  },
  {
    id: 'quest_ai_guide',
    title: 'Curious Explorer',
    description: 'Ask MAX a question about the world using text or voice.',
    objectiveLabel: 'Questions asked',
    targetCount: 1,
    rewardXp: 100,
    rewardBadge: 'Comms Link',
    category: 'ai',
  },
];

export const DEFAULT_WORLD_SETTINGS: MaxWorldSettings = {
  biome: 'orbital_citadel',
  timeTheme: 'twilight',
  accentColor: '#38bdf8',
  particleDensity: 'medium',
  placedObjects: [
    { id: 'starter-1', type: 'crystal_cluster', x: -4.8, z: 3.4, color: '#a855f7', scale: 1.0, rotationY: 0.4 },
    { id: 'starter-2', type: 'holo_tree', x: 5.2, z: 2.8, color: '#2dd4bf', scale: 1.05, rotationY: 1.2 },
    { id: 'starter-3', type: 'hover_beacon', x: -3.2, z: -6.2, color: '#38bdf8', scale: 0.95, rotationY: 0.0 },
  ],
};

export function createInitialQuestProgress(): Record<string, { questId: string; current: number; completed: boolean; completedAt?: string }> {
  const out: Record<string, { questId: string; current: number; completed: boolean; completedAt?: string }> = {};
  for (const q of WORLD_QUESTS) {
    out[q.id] = { questId: q.id, current: 0, completed: false };
  }
  return out;
}

export function createDefaultMaxWorldState(): MaxWorldPersistenceState {
  return {
    version: 1,
    xp: 0,
    visitedLandmarks: [],
    simulationsRun: 0,
    aiQuestionsAsked: 0,
    quests: createInitialQuestProgress(),
    scores: {
      orbRunnerBest: 0,
      signalMatchBest: 0,
      gamesPlayed: 0,
    },
    settings: {
      ...DEFAULT_WORLD_SETTINGS,
      placedObjects: DEFAULT_WORLD_SETTINGS.placedObjects.map((o) => ({ ...o })),
    },
  };
}

export function getBiomePreset(id: MaxWorldBiome): WorldBiomePreset {
  return WORLD_BIOMES.find((b) => b.id === id) ?? WORLD_BIOMES[0];
}

export function getTimeThemePreset(id: MaxWorldTimeTheme): WorldTimeThemePreset {
  return WORLD_TIME_THEMES.find((t) => t.id === id) ?? WORLD_TIME_THEMES[0];
}

/**
 * Deterministic ground elevation function shared between terrain mesh generation,
 * landmark placement, placed World Builder props, and MAX avatar grounding.
 * Keeps the central plaza (r <= 11.5) flat so props and characters sit flush with zero floating.
 */
export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  if (dist <= 11.5) return 0;
  const blend = Math.min(1, (dist - 11.5) / 14);
  const smooth = blend * blend * (3 - 2 * blend);
  const ridge =
    Math.sin(x * 0.14) * Math.cos(z * 0.13) * 1.45 +
    Math.sin((x + z) * 0.08) * 1.15 +
    Math.max(0, (dist - 22) * 0.24);
  return Math.max(0, ridge * smooth);
}

/**
 * Advances quest progress safely, awarding XP once upon completion.
 */
export function updateQuestMetrics(
  state: MaxWorldPersistenceState,
  overrides?: { bestScore?: number },
): MaxWorldPersistenceState {
  const nextQuests = { ...state.quests };
  let addedXp = 0;

  const progressMap: Record<string, number> = {
    quest_explore_landmarks: state.visitedLandmarks.length,
    quest_orb_collector: Math.max(
      state.scores.orbRunnerBest,
      state.scores.signalMatchBest,
      overrides?.bestScore ?? 0,
    ),
    quest_science_lab: state.simulationsRun,
    quest_world_architect: Math.max(0, state.settings.placedObjects.length - DEFAULT_WORLD_SETTINGS.placedObjects.length),
    quest_ai_guide: state.aiQuestionsAsked,
  };

  for (const quest of WORLD_QUESTS) {
    const prev = nextQuests[quest.id] ?? { questId: quest.id, current: 0, completed: false };
    const value = Math.min(quest.targetCount, Math.max(prev.current, progressMap[quest.id] ?? 0));
    const newlyCompleted = !prev.completed && value >= quest.targetCount;
    nextQuests[quest.id] = {
      questId: quest.id,
      current: value,
      completed: prev.completed || newlyCompleted,
      completedAt: newlyCompleted ? new Date().toISOString() : prev.completedAt,
    };
    if (newlyCompleted) {
      addedXp += quest.rewardXp;
    }
  }

  return {
    ...state,
    xp: state.xp + addedXp,
    quests: nextQuests,
  };
}

export function getExplorerLevel(xp: number): { level: number; currentXp: number; nextLevelXp: number } {
  const safeXp = Math.max(0, Math.floor(xp));
  const perLevel = 200;
  const level = Math.floor(safeXp / perLevel) + 1;
  return {
    level,
    currentXp: safeXp % perLevel,
    nextLevelXp: perLevel,
  };
}

export function computePhysicsTrajectory(params: PhysicsSimParams): PhysicsSimMetrics {
  const g = Math.max(0.5, Math.min(30, params.gravity));
  const v = Math.max(2, Math.min(30, params.launchSpeed));
  const rad = (Math.max(10, Math.min(82, params.launchAngleDeg)) * Math.PI) / 180;
  const vx = v * Math.cos(rad);
  const vy = v * Math.sin(rad);
  const flightTime = (2 * vy) / g;
  const maxHeight = (vy * vy) / (2 * g);
  const range = vx * flightTime;

  const steps = 28;
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * flightTime;
    const x = vx * t;
    const y = Math.max(0, vy * t - 0.5 * g * t * t);
    points.push({ x, y });
  }

  return { maxHeight, range, flightTime, points };
}

export function solveTwoLinkArmIk(
  params: RoboticsSimParams,
  l1 = 1.65,
  l2 = 1.35,
): RoboticsIkSolution {
  const rawDist = Math.hypot(params.targetX, params.targetY);
  const maxReach = l1 + l2 - 0.04;
  const minReach = Math.abs(l1 - l2) + 0.06;
  const reachable = rawDist >= minReach && rawDist <= maxReach;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist || minReach));

  const scale = rawDist > 0.0001 ? dist / rawDist : 1;
  const tx = rawDist > 0.0001 ? params.targetX * scale : minReach;
  const ty = rawDist > 0.0001 ? params.targetY * scale : 0;

  const cosElbow = Math.max(-1, Math.min(1, (dist * dist - l1 * l1 - l2 * l2) / (2 * l1 * l2)));
  const elbowAngle = Math.acos(cosElbow); // elbow-up bend
  const baseAngle = Math.atan2(ty, tx);
  const shoulderOffset = Math.atan2(l2 * Math.sin(elbowAngle), l1 + l2 * Math.cos(elbowAngle));
  const shoulderAngle = baseAngle - shoulderOffset;

  const elbowX = l1 * Math.cos(shoulderAngle);
  const elbowY = l1 * Math.sin(shoulderAngle);
  const endX = elbowX + l2 * Math.cos(shoulderAngle + elbowAngle);
  const endY = elbowY + l2 * Math.sin(shoulderAngle + elbowAngle);

  return {
    shoulderDeg: (shoulderAngle * 180) / Math.PI,
    elbowDeg: (elbowAngle * 180) / Math.PI,
    elbowX,
    elbowY,
    endX,
    endY,
    reachable,
  };
}

export function computeAiNetworkMetrics(params: AiSimParams): AiSimMetrics {
  const hidden = Math.max(2, Math.min(6, Math.round(params.hiddenNodes)));
  const lr = Math.max(0.05, Math.min(1.0, params.learningRate));
  const capacityFactor = 0.72 + (hidden / 6) * 0.25;
  const lrPenalty = lr > 0.75 ? (lr - 0.75) * 0.28 : 0;
  const lrEfficiency = Math.min(1, 0.35 + lr * 0.9);
  const estimatedAccuracyPct = Math.round(
    Math.max(52, Math.min(98, (capacityFactor - lrPenalty) * 100 * (0.86 + 0.14 * lrEfficiency))),
  );
  const convergenceSteps = Math.max(12, Math.round(90 / (0.35 + lr * 1.4)));

  const lossCurve: number[] = [];
  for (let i = 0; i < 12; i++) {
    const progress = i / 11;
    const osc = lr > 0.7 ? Math.sin(i * 2.1) * (lr - 0.65) * 0.18 : 0;
    const baseLoss = Math.exp(-progress * (1.8 + lr * 2.6)) * (1.05 - hidden * 0.03);
    lossCurve.push(Number(Math.max(0.04, Math.min(1.1, baseLoss + osc)).toFixed(3)));
  }

  return {
    estimatedAccuracyPct,
    convergenceSteps,
    lossCurve,
  };
}

export function createPlacedObject(
  type: MaxWorldObjectType,
  color: string,
  existing: PlacedWorldObject[],
): PlacedWorldObject {
  // Spiral outward cleanly around the plaza so placed objects never collide with the hub
  const idx = existing.length;
  const angle = idx * 1.38 + 0.65;
  const radius = 5.4 + ((idx * 1.75) % 8.4);
  const x = Number((Math.cos(angle) * radius).toFixed(2));
  const z = Number((Math.sin(angle) * radius).toFixed(2));
  return {
    id: `obj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    x,
    z,
    color,
    scale: Number((0.9 + ((idx * 17) % 25) / 100).toFixed(2)),
    rotationY: Number(((idx * 0.85) % (Math.PI * 2)).toFixed(2)),
  };
}

export function generateSignalSequence(length: number, seed?: number): number[] {
  const safeLen = Math.max(2, Math.min(10, Math.round(length)));
  const out: number[] = [];
  let s = seed ?? Date.now();
  for (let i = 0; i < safeLen; i++) {
    if (seed !== undefined) {
      s = (s * 1664525 + 1013904223) >>> 0;
      out.push(s % 4);
    } else {
      out.push(Math.floor(Math.random() * 4));
    }
  }
  return out;
}

export function buildWorldAiContextPrompt(params: {
  question: string;
  settings: MaxWorldSettings;
  selectedLandmark: WorldLandmarkInfo | null;
  completedQuests: number;
  totalQuests: number;
  activeTab: string;
  xp: number;
}): string {
  const biome = getBiomePreset(params.settings.biome);
  const timeTheme = getTimeThemePreset(params.settings.timeTheme);
  return [
    'You are MAX, the friendly futuristic 3D robot guide living inside MAX WORLD.',
    'Keep your reply concise (2-4 short sentences), encouraging, and directly connected to what the user sees inside the 3D world.',
    `Current World Context: Biome=${biome.label}; Sky=${timeTheme.label}; Placed custom objects=${params.settings.placedObjects.length}; Active tab=${params.activeTab}; XP=${params.xp}; Quests completed=${params.completedQuests}/${params.totalQuests}.`,
    params.selectedLandmark
      ? `Nearby/Selected Landmark: ${params.selectedLandmark.name} — ${params.selectedLandmark.description}`
      : 'Selected Landmark: MAX Central Hub.',
    `User asks from inside MAX WORLD: ${params.question}`,
  ].join('\n');
}

// Safe client persistence with in-memory fallback (works even in strict privacy or sandbox modes)
const worldMemoryFallback = new Map<string, string>();

function safeGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory map
  }
  return worldMemoryFallback.get(key) ?? null;
}

function safeSet(key: string, value: string): boolean {
  worldMemoryFallback.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return true;
    }
  } catch {
    // Kept safely in memory
  }
  return false;
}

export function normalizeLoadedWorldState(raw: unknown): MaxWorldPersistenceState {
  const fallback = createDefaultMaxWorldState();
  if (!raw || typeof raw !== 'object') return fallback;
  const data = raw as Partial<MaxWorldPersistenceState>;

  const biomeValid = WORLD_BIOMES.some((b) => b.id === data.settings?.biome);
  const timeValid = WORLD_TIME_THEMES.some((t) => t.id === data.settings?.timeTheme);
  const validObjectTypes = new Set<MaxWorldObjectType>(WORLD_OBJECT_CATALOG.map((o) => o.type));
  const validLandmarks = new Set<MaxWorldLandmarkId>(WORLD_LANDMARKS.map((l) => l.id));

  const placedObjects: PlacedWorldObject[] = Array.isArray(data.settings?.placedObjects)
    ? data.settings!.placedObjects
        .filter(
          (o): o is PlacedWorldObject =>
            Boolean(
              o &&
                typeof o.id === 'string' &&
                validObjectTypes.has(o.type) &&
                Number.isFinite(o.x) &&
                Number.isFinite(o.z) &&
                typeof o.color === 'string',
            ),
        )
        .slice(0, MAX_PLACED_OBJECTS)
    : fallback.settings.placedObjects;

  const visitedLandmarks: MaxWorldLandmarkId[] = Array.isArray(data.visitedLandmarks)
    ? Array.from(new Set(data.visitedLandmarks.filter((id): id is MaxWorldLandmarkId => validLandmarks.has(id))))
    : [];

  const mergedQuests = createInitialQuestProgress();
  if (data.quests && typeof data.quests === 'object') {
    for (const q of WORLD_QUESTS) {
      const savedQ = data.quests[q.id];
      if (savedQ && typeof savedQ === 'object') {
        mergedQuests[q.id] = {
          questId: q.id,
          current: Math.max(0, Math.min(q.targetCount, Number(savedQ.current) || 0)),
          completed: Boolean(savedQ.completed),
          completedAt: typeof savedQ.completedAt === 'string' ? savedQ.completedAt : undefined,
        };
      }
    }
  }

  return {
    version: 1,
    xp: Math.max(0, Math.floor(Number(data.xp) || 0)),
    visitedLandmarks,
    simulationsRun: Math.max(0, Math.floor(Number(data.simulationsRun) || 0)),
    aiQuestionsAsked: Math.max(0, Math.floor(Number(data.aiQuestionsAsked) || 0)),
    quests: mergedQuests,
    scores: {
      orbRunnerBest: Math.max(0, Math.floor(Number(data.scores?.orbRunnerBest) || 0)),
      signalMatchBest: Math.max(0, Math.floor(Number(data.scores?.signalMatchBest) || 0)),
      gamesPlayed: Math.max(0, Math.floor(Number(data.scores?.gamesPlayed) || 0)),
    },
    settings: {
      biome: biomeValid ? data.settings!.biome : fallback.settings.biome,
      timeTheme: timeValid ? data.settings!.timeTheme : fallback.settings.timeTheme,
      accentColor:
        typeof data.settings?.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(data.settings.accentColor)
          ? data.settings.accentColor
          : fallback.settings.accentColor,
      particleDensity:
        data.settings?.particleDensity === 'low' ||
        data.settings?.particleDensity === 'medium' ||
        data.settings?.particleDensity === 'high'
          ? data.settings.particleDensity
          : 'medium',
      placedObjects,
    },
  };
}

export function loadMaxWorldState(): MaxWorldPersistenceState {
  const raw = safeGet(MAX_WORLD_STORAGE_KEY);
  if (!raw) return createDefaultMaxWorldState();
  try {
    return normalizeLoadedWorldState(JSON.parse(raw));
  } catch {
    return createDefaultMaxWorldState();
  }
}

export function saveMaxWorldState(state: MaxWorldPersistenceState): { ok: boolean } {
  try {
    const ok = safeSet(MAX_WORLD_STORAGE_KEY, JSON.stringify(state));
    return { ok };
  } catch {
    return { ok: false };
  }
}
