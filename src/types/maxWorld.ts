import type { RobotEmotion } from './robot';

export type MaxWorldBiome =
  | 'orbital_citadel'
  | 'crystal_valley'
  | 'solar_mesa'
  | 'aurora_fjord';

export type MaxWorldTimeTheme = 'twilight' | 'dawn' | 'midnight' | 'solar';

export type MaxWorldObjectType =
  | 'energy_spire'
  | 'holo_tree'
  | 'solar_arch'
  | 'hover_beacon'
  | 'crystal_cluster';

export type MaxWorldLandmarkId =
  | 'max_hub'
  | 'science_dome'
  | 'game_gate'
  | 'crystal_relay'
  | 'solar_observatory'
  | 'builder_pad';

export type MaxWorldTab = 'explore' | 'game' | 'quests' | 'science' | 'builder' | 'ai';

export type ScienceSimMode = 'physics' | 'robotics' | 'ai';

export type WorldMiniGameMode = 'orb_runner' | 'signal_match';

export type WorldMiniGameStatus = 'idle' | 'playing' | 'won' | 'gameover';

export interface PlacedWorldObject {
  id: string;
  type: MaxWorldObjectType;
  x: number;
  z: number;
  color: string;
  scale: number;
  rotationY: number;
}

export interface MaxWorldSettings {
  biome: MaxWorldBiome;
  timeTheme: MaxWorldTimeTheme;
  accentColor: string;
  particleDensity: 'low' | 'medium' | 'high';
  placedObjects: PlacedWorldObject[];
}

export interface WorldBiomePreset {
  id: MaxWorldBiome;
  label: string;
  description: string;
  terrainTopHex: string;
  terrainLowHex: string;
  plazaHex: string;
  rockHex: string;
  accentHex: string;
  fogHex: string;
  fogDensity: number;
}

export interface WorldTimeThemePreset {
  id: MaxWorldTimeTheme;
  label: string;
  skyTopHex: string;
  skyMidHex: string;
  skyBottomHex: string;
  keyLightHex: string;
  keyIntensity: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  hemiIntensity: number;
  fogHex: string;
}

export interface WorldLandmarkInfo {
  id: MaxWorldLandmarkId;
  name: string;
  shortName: string;
  x: number;
  z: number;
  color: string;
  description: string;
  funFact: string;
  relatedTab: MaxWorldTab;
  maxGreeting: string;
}

export interface WorldQuest {
  id: string;
  title: string;
  description: string;
  objectiveLabel: string;
  targetCount: number;
  rewardXp: number;
  rewardBadge: string;
  category: 'explore' | 'game' | 'science' | 'builder' | 'ai';
}

export interface WorldQuestProgress {
  questId: string;
  current: number;
  completed: boolean;
  completedAt?: string;
}

export interface PhysicsSimParams {
  gravity: number; // m/s^2 (1.6 Moon .. 24.8 Jupiter)
  launchSpeed: number; // m/s
  launchAngleDeg: number; // degrees
}

export interface PhysicsSimMetrics {
  maxHeight: number;
  range: number;
  flightTime: number;
  points: Array<{ x: number; y: number }>;
}

export interface RoboticsSimParams {
  targetX: number; // meters
  targetY: number; // meters
  autoSweep: boolean;
}

export interface RoboticsIkSolution {
  shoulderDeg: number;
  elbowDeg: number;
  elbowX: number;
  elbowY: number;
  endX: number;
  endY: number;
  reachable: boolean;
}

export interface AiSimParams {
  hiddenNodes: number; // 2..6
  learningRate: number; // 0.05..1.0
  signalSpeed: number; // 0.4..2.5
}

export interface AiSimMetrics {
  estimatedAccuracyPct: number;
  convergenceSteps: number;
  lossCurve: number[];
}

export interface WorldGameHighScores {
  orbRunnerBest: number;
  signalMatchBest: number;
  gamesPlayed: number;
}

export interface WorldAiMessage {
  id: string;
  role: 'user' | 'max';
  text: string;
  emotion?: RobotEmotion;
  source?: 'gemini' | 'local' | 'error';
  timestamp: string;
}

export interface MaxWorldPersistenceState {
  version: 1;
  xp: number;
  visitedLandmarks: MaxWorldLandmarkId[];
  simulationsRun: number;
  aiQuestionsAsked: number;
  quests: Record<string, WorldQuestProgress>;
  scores: WorldGameHighScores;
  settings: MaxWorldSettings;
}

export interface WorldMoveInput {
  x: number; // -1..1
  z: number; // -1..1
  jump: boolean;
  boost: boolean;
}
