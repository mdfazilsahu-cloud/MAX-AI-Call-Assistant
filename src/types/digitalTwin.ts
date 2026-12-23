export type SimulationScenarioId = 'smart_city' | 'robot_building' | 'space_launch';

export type SimulationStatus = 'ready' | 'running' | 'paused' | 'completed';

export interface SmartCityParams {
  evAdoption: number; // 0-100 (%)
  renewableGrid: number; // 0-100 (%)
  trafficLoad: number; // 20-100 (%)
}

export interface RobotBuildingParams {
  armSpeed: number; // 30-100 (%)
  precisionTarget: number; // 70-99.9 (%)
  parallelUnits: number; // 1-4
}

export interface SpaceLaunchParams {
  thrustPercent: number; // 65-120 (%)
  payloadMassTons: number; // 5-40 (t)
  launchAngleDeg: number; // 65-89 (°)
}

export interface SimulationParamsMap {
  smart_city: SmartCityParams;
  robot_building: RobotBuildingParams;
  space_launch: SpaceLaunchParams;
}

export interface SimulationMetric {
  key: string;
  label: string;
  value: number;
  unit: string;
  displayValue: string;
  /** Higher values are better when true; lower values are better when false (e.g. emissions, time) */
  higherIsBetter: boolean;
  /** Normalized 0-100 fill for progress / comparison bars */
  normalized: number;
}

export interface SimulationSeriesPoint {
  t: number;
  primary: number;
  secondary: number;
}

export interface SimulationStateSnapshot {
  elapsedSec: number;
  progress: number; // 0-100
  stageLabel: string;
  status: SimulationStatus;
  metrics: SimulationMetric[];
  history: SimulationSeriesPoint[];
  /** Scenario-specific normalized visuals consumed by the 3D scene */
  visual: {
    // Smart City
    trafficFlowFactor?: number;
    cleanPowerRatio?: number;
    gridStability?: number;
    // Robot Building
    buildPhase?: number; // 0..4
    armCycleSpeed?: number;
    unitsBuilt?: number;
    activeWeld?: boolean;
    // Space Launch
    altitudeKm?: number;
    velocityMs?: number;
    fuelPercent?: number;
    stageSeparated?: boolean;
    launched?: boolean;
    thrustLevel?: number;
    pitchRad?: number;
    inOrbit?: boolean;
  };
}

export interface SavedSimulationSnapshot<S extends SimulationScenarioId = SimulationScenarioId> {
  id: string;
  name: string;
  scenarioId: S;
  params: SimulationParamsMap[S];
  metrics: SimulationMetric[];
  stageLabel: string;
  elapsedSec: number;
  progress: number;
  savedAt: number;
}

export interface TwinTaskStep {
  id: string;
  title: string;
  detail: string;
  estimate: string;
  priority: 'high' | 'medium' | 'low';
  done: boolean;
}

export interface TwinTaskPlan {
  id: string;
  goal: string;
  scenarioId: SimulationScenarioId;
  summary: string;
  steps: TwinTaskStep[];
  source: 'gemini' | 'backup' | 'user';
  model?: string;
  createdAt: number;
}

export interface TwinInsightRecord {
  scenarioId: SimulationScenarioId;
  text: string;
  speechText: string;
  source: 'gemini' | 'backup';
  model?: string;
  generatedAt: number;
}

export interface ScenarioMetadata {
  id: SimulationScenarioId;
  label: string;
  shortLabel: string;
  description: string;
  durationSec: number;
  primarySeriesLabel: string;
  secondarySeriesLabel: string;
  primaryUnit: string;
  secondaryUnit: string;
  defaultParams: SimulationParamsMap[SimulationScenarioId];
  presets: Array<{
    name: string;
    params: SimulationParamsMap[SimulationScenarioId];
  }>;
}
