import type {
  RobotBuildingParams,
  SavedSimulationSnapshot,
  ScenarioMetadata,
  SimulationMetric,
  SimulationParamsMap,
  SimulationScenarioId,
  SimulationSeriesPoint,
  SimulationStateSnapshot,
  SmartCityParams,
  SpaceLaunchParams,
  TwinTaskPlan,
  TwinTaskStep,
} from '../types/digitalTwin';

export const TWIN_PLANS_STORAGE_KEY = 'robobuddy_max_twin_plans_v1';
export const TWIN_SNAPSHOTS_STORAGE_KEY = 'robobuddy_max_twin_snapshots_v1';

const MAX_HISTORY_POINTS = 64;
const MAX_STORED_PLANS = 12;
const MAX_STORED_SNAPSHOTS = 10;

export const DEFAULT_SIMULATION_PARAMS: SimulationParamsMap = {
  smart_city: {
    evAdoption: 55,
    renewableGrid: 62,
    trafficLoad: 58,
  },
  robot_building: {
    armSpeed: 72,
    precisionTarget: 97.5,
    parallelUnits: 2,
  },
  space_launch: {
    thrustPercent: 95,
    payloadMassTons: 18,
    launchAngleDeg: 82,
  },
};

export const SCENARIO_CATALOG: Record<SimulationScenarioId, ScenarioMetadata> = {
  smart_city: {
    id: 'smart_city',
    label: 'Smart City Grid',
    shortLabel: 'Smart City',
    description:
      'Simulate electric vehicle adoption, renewable microgrids, and rush-hour traffic flow.',
    durationSec: 45,
    primarySeriesLabel: 'Clean Energy',
    secondarySeriesLabel: 'Congestion',
    primaryUnit: '%',
    secondaryUnit: '%',
    defaultParams: DEFAULT_SIMULATION_PARAMS.smart_city,
    presets: [
      {
        name: 'Current Baseline',
        params: { evAdoption: 32, renewableGrid: 38, trafficLoad: 74 },
      },
      {
        name: 'Green Metropolis',
        params: { evAdoption: 88, renewableGrid: 92, trafficLoad: 44 },
      },
      {
        name: 'Peak Rush Hour',
        params: { evAdoption: 52, renewableGrid: 58, trafficLoad: 96 },
      },
    ],
  },
  robot_building: {
    id: 'robot_building',
    label: 'Robot Assembly Lab',
    shortLabel: 'Robot Building',
    description:
      'Coordinate multi-axis robotic arms across chassis framing, servo wiring, AI core install, and QA.',
    durationSec: 40,
    primarySeriesLabel: 'Build Progress',
    secondarySeriesLabel: 'Yield Accuracy',
    primaryUnit: '%',
    secondaryUnit: '%',
    defaultParams: DEFAULT_SIMULATION_PARAMS.robot_building,
    presets: [
      {
        name: 'Precision Batch',
        params: { armSpeed: 54, precisionTarget: 99.4, parallelUnits: 1 },
      },
      {
        name: 'Balanced Line',
        params: { armSpeed: 72, precisionTarget: 97.5, parallelUnits: 2 },
      },
      {
        name: 'High Throughput',
        params: { armSpeed: 96, precisionTarget: 93.0, parallelUnits: 4 },
      },
    ],
  },
  space_launch: {
    id: 'space_launch',
    label: 'Orbital Space Launch',
    shortLabel: 'Space Launch',
    description:
      'Model rocket thrust, fuel burn, aerodynamic drag, stage separation, and low-Earth orbit insertion.',
    durationSec: 36,
    primarySeriesLabel: 'Altitude',
    secondarySeriesLabel: 'Velocity',
    primaryUnit: 'km',
    secondaryUnit: 'km/s',
    defaultParams: DEFAULT_SIMULATION_PARAMS.space_launch,
    presets: [
      {
        name: 'Light CubeSat',
        params: { thrustPercent: 98, payloadMassTons: 8, launchAngleDeg: 84 },
      },
      {
        name: 'Standard Cargo',
        params: { thrustPercent: 95, payloadMassTons: 18, launchAngleDeg: 82 },
      },
      {
        name: 'Heavy Lift',
        params: { thrustPercent: 115, payloadMassTons: 34, launchAngleDeg: 79 },
      },
    ],
  },
};

export const SCENARIO_LIST: ScenarioMetadata[] = [
  SCENARIO_CATALOG.smart_city,
  SCENARIO_CATALOG.robot_building,
  SCENARIO_CATALOG.space_launch,
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function evaluateSmartCity(
  params: SmartCityParams,
  elapsedSec: number,
): Omit<SimulationStateSnapshot, 'history' | 'status'> {
  const duration = SCENARIO_CATALOG.smart_city.durationSec;
  const t = clamp(elapsedSec, 0, duration);
  const progress = (t / duration) * 100;

  // Deterministic diurnal wave representing morning -> afternoon -> evening demand
  const dayPhase = (t / duration) * Math.PI * 2;
  const trafficWave = 0.8 + 0.25 * Math.sin(dayPhase - 0.6) + 0.12 * Math.sin(dayPhase * 2);
  const solarWave = Math.max(0.28, 0.72 + 0.35 * Math.sin(dayPhase - 0.25));

  const effectiveTraffic = clamp(params.trafficLoad * trafficWave, 12, 100);
  const effectiveRenewable = clamp(params.renewableGrid * solarWave, 10, 100);
  const evDemandMw = (params.evAdoption / 100) * 145 * (0.7 + 0.3 * (effectiveTraffic / 100));
  const totalPowerMw = 260 + evDemandMw + effectiveTraffic * 0.9;
  const cleanPowerRatio = clamp(effectiveRenewable / 100, 0.08, 1);

  // CO2 intensity (kg/hr equivalent) drops sharply as EVs + renewables scale together
  const trafficFuelFactor = 1 - (params.evAdoption / 100) * 0.72;
  const gridCarbonFactor = 1 - cleanPowerRatio * 0.82;
  const co2TonsPerHr = round1(
    42 * (effectiveTraffic / 60) * trafficFuelFactor + 58 * (totalPowerMw / 360) * gridCarbonFactor,
  );

  // Air quality index improves as emissions fall (0-500, lower is cleaner)
  const aqi = Math.round(clamp(18 + co2TonsPerHr * 1.95, 14, 240));

  // Average transit speed (km/h)
  const avgSpeedKmh = round1(clamp(62 - effectiveTraffic * 0.42 + params.evAdoption * 0.08, 14, 68));

  // Grid stability (%) penalizes high EV charging when renewables fluctuate below load
  const balancePenalty = Math.max(0, (evDemandMw - totalPowerMw * cleanPowerRatio) * 0.09);
  const gridStability = round1(clamp(99.2 - balancePenalty - (effectiveTraffic > 85 ? 2.4 : 0), 72, 99.8));

  const stageLabel =
    progress < 33
      ? 'Morning Commute'
      : progress < 68
        ? 'Midday Solar Peak'
        : progress < 100
          ? 'Evening Grid Load'
          : 'Day Cycle Complete';

  const metrics: SimulationMetric[] = [
    {
      key: 'power_demand',
      label: 'Power Demand',
      value: round1(totalPowerMw),
      unit: 'MW',
      displayValue: `${round1(totalPowerMw)} MW`,
      higherIsBetter: false,
      normalized: clamp((totalPowerMw / 520) * 100, 5, 100),
    },
    {
      key: 'co2_rate',
      label: 'CO2 Emissions',
      value: co2TonsPerHr,
      unit: 't/h',
      displayValue: `${co2TonsPerHr} t/h`,
      higherIsBetter: false,
      normalized: clamp((co2TonsPerHr / 120) * 100, 4, 100),
    },
    {
      key: 'transit_speed',
      label: 'Avg Traffic Speed',
      value: avgSpeedKmh,
      unit: 'km/h',
      displayValue: `${avgSpeedKmh} km/h`,
      higherIsBetter: true,
      normalized: clamp((avgSpeedKmh / 68) * 100, 5, 100),
    },
    {
      key: 'grid_stability',
      label: 'Grid Stability',
      value: gridStability,
      unit: '%',
      displayValue: `${gridStability}%`,
      higherIsBetter: true,
      normalized: clamp(gridStability, 5, 100),
    },
    {
      key: 'air_quality',
      label: 'Air Quality Index',
      value: aqi,
      unit: 'AQI',
      displayValue: `${aqi} AQI`,
      higherIsBetter: false,
      normalized: clamp((aqi / 220) * 100, 5, 100),
    },
    {
      key: 'clean_share',
      label: 'Renewable Share',
      value: round1(effectiveRenewable),
      unit: '%',
      displayValue: `${round1(effectiveRenewable)}%`,
      higherIsBetter: true,
      normalized: clamp(effectiveRenewable, 5, 100),
    },
  ];

  return {
    elapsedSec: t,
    progress,
    stageLabel,
    metrics,
    visual: {
      trafficFlowFactor: clamp(avgSpeedKmh / 48, 0.35, 1.8),
      cleanPowerRatio,
      gridStability: gridStability / 100,
    },
  };
}

export function evaluateRobotBuilding(
  params: RobotBuildingParams,
  elapsedSec: number,
): Omit<SimulationStateSnapshot, 'history' | 'status'> {
  const duration = SCENARIO_CATALOG.robot_building.durationSec;
  const t = clamp(elapsedSec, 0, duration);

  // Speed multiplier reflects parallel units and arm velocity; precision adds slight settle time
  const precisionOverhead = Math.max(0, (params.precisionTarget - 92) * 0.032);
  const throughputRate =
    ((params.armSpeed / 70) * (0.65 + params.parallelUnits * 0.28)) / (1 + precisionOverhead);

  const progress = clamp((t / duration) * 100 * (0.85 + 0.15 * Math.min(throughputRate, 1.6)), 0, 100);
  const buildPhase = Math.min(4, Math.floor((progress / 100) * 5));

  const stages = [
    'Chassis Frame Welding',
    'Servo & Actuator Mounting',
    'Sensor & Visor Calibration',
    'AI Core Integration',
    'Final QA Verification',
  ];
  const stageLabel = progress >= 100 ? 'Assembly Complete' : stages[buildPhase];

  // Higher arm speed without matching precision causes mild thermal & defect trade-offs
  const speedStress = Math.max(0, params.armSpeed - 78) * 0.14;
  const defectRate = round2(
    clamp(100 - params.precisionTarget + speedStress * (1.2 - params.precisionTarget / 110), 0.1, 14),
  );
  const yieldAccuracy = round1(clamp(100 - defectRate, 80, 99.9));
  const powerDrawKw = round1(
    params.parallelUnits * (4.2 + (params.armSpeed / 100) * 7.8) + (params.precisionTarget > 98 ? 1.8 : 0),
  );
  const unitsBuilt = Math.floor((progress / 100) * params.parallelUnits * 3);
  const cycleTimeSec = round1(clamp(18.5 / Math.max(throughputRate, 0.4), 5.2, 34));
  const motorTempC = round1(clamp(32 + (params.armSpeed / 100) * 34 + (progress / 100) * 9, 28, 86));

  const metrics: SimulationMetric[] = [
    {
      key: 'build_progress',
      label: 'Assembly Progress',
      value: round1(progress),
      unit: '%',
      displayValue: `${round1(progress)}%`,
      higherIsBetter: true,
      normalized: progress,
    },
    {
      key: 'yield_accuracy',
      label: 'Yield Accuracy',
      value: yieldAccuracy,
      unit: '%',
      displayValue: `${yieldAccuracy}%`,
      higherIsBetter: true,
      normalized: yieldAccuracy,
    },
    {
      key: 'cycle_time',
      label: 'Cycle Time',
      value: cycleTimeSec,
      unit: 's',
      displayValue: `${cycleTimeSec} s/unit`,
      higherIsBetter: false,
      normalized: clamp((cycleTimeSec / 34) * 100, 10, 100),
    },
    {
      key: 'units_built',
      label: 'Units Completed',
      value: unitsBuilt,
      unit: 'units',
      displayValue: `${unitsBuilt}`,
      higherIsBetter: true,
      normalized: clamp((unitsBuilt / 12) * 100, 0, 100),
    },
    {
      key: 'power_draw',
      label: 'Cell Power Draw',
      value: powerDrawKw,
      unit: 'kW',
      displayValue: `${powerDrawKw} kW`,
      higherIsBetter: false,
      normalized: clamp((powerDrawKw / 52) * 100, 8, 100),
    },
    {
      key: 'motor_temp',
      label: 'Actuator Temp',
      value: motorTempC,
      unit: '°C',
      displayValue: `${motorTempC} °C`,
      higherIsBetter: false,
      normalized: clamp((motorTempC / 90) * 100, 15, 100),
    },
  ];

  return {
    elapsedSec: t,
    progress,
    stageLabel,
    metrics,
    visual: {
      buildPhase,
      armCycleSpeed: clamp(params.armSpeed / 65, 0.4, 2.0),
      unitsBuilt,
      activeWeld: progress > 0 && progress < 86,
    },
  };
}

export function evaluateSpaceLaunch(
  params: SpaceLaunchParams,
  elapsedSec: number,
): Omit<SimulationStateSnapshot, 'history' | 'status'> {
  const duration = SCENARIO_CATALOG.space_launch.durationSec;
  const t = clamp(elapsedSec, 0, duration);
  const progress = (t / duration) * 100;

  // Simplified physics-inspired 1D/vertical-profile numerical integration (0.2s step)
  const dryMass = 22; // tons
  const fuelCapacity = 160; // tons
  const maxThrustKn = 4200 * (params.thrustPercent / 100);
  const burnRateTonsPerSec = 3.95 * (params.thrustPercent / 100);
  const g0 = 9.81;

  let fuel = fuelCapacity;
  let altitudeM = 0;
  let velocityMs = 0;
  let peakQ = 0;
  let stageSeparated = false;
  let launched = false;
  let currentAccel = 0;

  const angleRad = (params.launchAngleDeg * Math.PI) / 180;
  const dt = 0.25;
  for (let simT = 0; simT < t; simT += dt) {
    // 2-second ignition hold before liftoff
    if (simT < 2.0) {
      currentAccel = 0;
      continue;
    }
    launched = true;
    const activeFuel = Math.max(0, fuel);
    if (simT >= 18 && !stageSeparated) {
      stageSeparated = true;
    }
    const stageDryMass = stageSeparated ? dryMass * 0.42 : dryMass;
    const totalMassKg = (stageDryMass + params.payloadMassTons + activeFuel) * 1000;

    const burn = activeFuel > 0 ? Math.min(activeFuel, burnRateTonsPerSec * dt) : 0;
    fuel -= burn;
    const thrustN = activeFuel > 0 ? maxThrustKn * 1000 * (stageSeparated ? 0.58 : 1.0) : 0;

    // Exponential atmospheric density decay + dynamic pressure (kPa)
    const airDensity = 1.225 * Math.exp(-altitudeM / 8400);
    const qKpa = (0.5 * airDensity * velocityMs * velocityMs) / 1000;
    if (qKpa > peakQ) peakQ = qKpa;

    const dragN = 0.5 * airDensity * velocityMs * velocityMs * 2.4;
    const gravityN = totalMassKg * (g0 * (6371 / (6371 + altitudeM / 1000)) ** 2);
    const verticalSin = stageSeparated ? Math.max(0.28, Math.sin(angleRad) * 0.72) : Math.sin(angleRad);

    const netVerticalF = thrustN * verticalSin - gravityN - dragN;
    currentAccel = netVerticalF / totalMassKg;
    velocityMs = Math.max(
      0,
      velocityMs + (thrustN / totalMassKg) * dt * 8.6 - (gravityN / totalMassKg) * Math.min(verticalSin, 0.35) * dt,
    );
    const verticalV = Math.max(0, velocityMs * verticalSin + currentAccel * dt * 0.5);
    altitudeM = Math.max(0, altitudeM + verticalV * dt * 2.8); // compressed orbital ascent profile for 36s simulation
  }

  const altitudeKm = round1(clamp(altitudeM / 1000, 0, 520));
  const velocityKms = round2(clamp(velocityMs / 1000, 0, 9.2));
  const fuelPercent = round1(clamp((fuel / fuelCapacity) * 100, 0, 100));
  const gLoad = round1(clamp(Math.abs(currentAccel) / g0 + (launched ? 1 : 0), 1, 6.5));
  const thrustToWeight = round2(
    (maxThrustKn * 1000) / ((dryMass + params.payloadMassTons + fuelCapacity) * 1000 * g0),
  );
  const inOrbit = altitudeKm >= 160 && progress >= 88;

  const stageLabel =
    t === 0
      ? 'Ready on Pad'
      : t < 2.0
        ? 'Engine Ignition'
        : altitudeKm < 14
          ? 'Liftoff & Ascent'
          : !stageSeparated
            ? 'Max-Q Climb'
            : altitudeKm < 160
              ? 'Stage 2 Burn'
              : inOrbit
                ? 'Orbit Achieved'
                : 'Orbital Insertion';

  const metrics: SimulationMetric[] = [
    {
      key: 'altitude',
      label: 'Altitude',
      value: altitudeKm,
      unit: 'km',
      displayValue: `${altitudeKm} km`,
      higherIsBetter: true,
      normalized: clamp((altitudeKm / 400) * 100, 0, 100),
    },
    {
      key: 'velocity',
      label: 'Velocity',
      value: velocityKms,
      unit: 'km/s',
      displayValue: `${velocityKms} km/s`,
      higherIsBetter: true,
      normalized: clamp((velocityKms / 8.2) * 100, 0, 100),
    },
    {
      key: 'fuel',
      label: 'Propellant Left',
      value: fuelPercent,
      unit: '%',
      displayValue: `${fuelPercent}%`,
      higherIsBetter: true,
      normalized: fuelPercent,
    },
    {
      key: 'twr',
      label: 'Thrust-to-Weight',
      value: thrustToWeight,
      unit: 'TWR',
      displayValue: `${thrustToWeight}`,
      higherIsBetter: true,
      normalized: clamp((thrustToWeight / 2.6) * 100, 5, 100),
    },
    {
      key: 'max_q',
      label: 'Peak Dyn. Pressure',
      value: round1(peakQ),
      unit: 'kPa',
      displayValue: `${round1(peakQ)} kPa`,
      higherIsBetter: false,
      normalized: clamp((peakQ / 90) * 100, 0, 100),
    },
    {
      key: 'g_load',
      label: 'G-Load',
      value: gLoad,
      unit: 'g',
      displayValue: `${gLoad} g`,
      higherIsBetter: false,
      normalized: clamp((gLoad / 6.0) * 100, 10, 100),
    },
  ];

  const pitchProgress = clamp((t - 4) / 28, 0, 1);
  const targetPitch = (Math.PI / 2 - angleRad) * (0.4 + 0.6 * pitchProgress);

  return {
    elapsedSec: t,
    progress,
    stageLabel,
    metrics,
    visual: {
      altitudeKm,
      velocityMs,
      fuelPercent,
      stageSeparated,
      launched,
      thrustLevel: t > 0 && fuelPercent > 0 ? params.thrustPercent / 100 : 0,
      pitchRad: launched ? targetPitch : 0,
      inOrbit,
    },
  };
}

export function evaluateScenario<S extends SimulationScenarioId>(
  scenarioId: S,
  params: SimulationParamsMap[S],
  elapsedSec: number,
): Omit<SimulationStateSnapshot, 'history' | 'status'> {
  if (scenarioId === 'smart_city') {
    return evaluateSmartCity(params as SmartCityParams, elapsedSec);
  }
  if (scenarioId === 'robot_building') {
    return evaluateRobotBuilding(params as RobotBuildingParams, elapsedSec);
  }
  return evaluateSpaceLaunch(params as SpaceLaunchParams, elapsedSec);
}

export function sampleSeriesPoint(
  scenarioId: SimulationScenarioId,
  evaluated: Omit<SimulationStateSnapshot, 'history' | 'status'>,
): SimulationSeriesPoint {
  const byKey = new Map(evaluated.metrics.map((m) => [m.key, m.value]));
  if (scenarioId === 'smart_city') {
    return {
      t: round1(evaluated.elapsedSec),
      primary: byKey.get('clean_share') ?? 0,
      secondary: clamp(100 - (byKey.get('transit_speed') ?? 35) * 1.35, 5, 100),
    };
  }
  if (scenarioId === 'robot_building') {
    return {
      t: round1(evaluated.elapsedSec),
      primary: byKey.get('build_progress') ?? 0,
      secondary: byKey.get('yield_accuracy') ?? 95,
    };
  }
  return {
    t: round1(evaluated.elapsedSec),
    primary: byKey.get('altitude') ?? 0,
    secondary: byKey.get('velocity') ?? 0,
  };
}

export function appendSeriesPoint(
  prev: SimulationSeriesPoint[],
  next: SimulationSeriesPoint,
): SimulationSeriesPoint[] {
  if (prev.length > 0 && Math.abs(prev[prev.length - 1].t - next.t) < 0.25) {
    return prev;
  }
  const merged = [...prev, next];
  return merged.length > MAX_HISTORY_POINTS ? merged.slice(merged.length - MAX_HISTORY_POINTS) : merged;
}

export function buildDeterministicSummary(
  scenarioId: SimulationScenarioId,
  metrics: SimulationMetric[],
  stageLabel: string,
): { headline: string; points: string[] } {
  const map = new Map(metrics.map((m) => [m.key, m]));
  if (scenarioId === 'smart_city') {
    const co2 = map.get('co2_rate')?.value ?? 0;
    const grid = map.get('grid_stability')?.value ?? 0;
    const aqi = map.get('air_quality')?.value ?? 0;
    const speed = map.get('transit_speed')?.value ?? 0;
    return {
      headline:
        aqi <= 65 && grid >= 94
          ? 'Balanced low-emission smart city operation.'
          : aqi > 110
            ? 'Elevated emissions detected during current load cycle.'
            : 'Moderate efficiency with room to shift load toward renewables.',
      points: [
        `Stage: ${stageLabel}. Air quality is ${aqi} AQI with ${co2} t/h CO2 output.`,
        grid < 92
          ? `Grid stability dipped to ${grid}% — increasing renewable capacity helps absorb EV charging demand.`
          : `Grid stability holds at ${grid}% across current EV and transit demand.`,
        speed < 34
          ? `Traffic speed slowed to ${speed} km/h — lowering rush-hour traffic load relieves corridor bottlenecks.`
          : `Transit corridors remain fluid at ${speed} km/h average speed.`,
      ],
    };
  }
  if (scenarioId === 'robot_building') {
    const yieldPct = map.get('yield_accuracy')?.value ?? 0;
    const temp = map.get('motor_temp')?.value ?? 0;
    const cycle = map.get('cycle_time')?.value ?? 0;
    return {
      headline:
        yieldPct >= 97 && temp < 68
          ? 'Production cell is running within optimal precision and thermal bounds.'
          : temp >= 70
            ? 'High actuator heat — watch thermal limits at elevated arm speed.'
            : 'Throughput favors speed over yield; check calibration tolerances.',
      points: [
        `Current phase: ${stageLabel} at ${cycle} s/unit cycle time.`,
        `Yield accuracy reads ${yieldPct}% with actuator temperature at ${temp} °C.`,
        yieldPct < 95
          ? 'Reducing arm speed slightly or raising precision target will cut defect rework.'
          : 'Adding parallel units scales unit output without forcing actuators past safe speed.',
      ],
    };
  }
  const twr = map.get('twr')?.value ?? 0;
  const alt = map.get('altitude')?.value ?? 0;
  const vel = map.get('velocity')?.value ?? 0;
  const fuel = map.get('fuel')?.value ?? 0;
  return {
    headline:
      twr < 1.15
        ? 'Thrust-to-weight ratio is marginal for the selected payload mass.'
        : alt >= 160
          ? 'Vehicle cleared upper atmosphere on an orbital insertion profile.'
          : 'Nominal ascent profile with active propellant burn.',
    points: [
      `Flight phase: ${stageLabel} — altitude ${alt} km at ${vel} km/s.`,
      twr < 1.25
        ? `TWR is ${twr}. Raising thrust or reducing payload mass will improve climb margin.`
        : `TWR of ${twr} provides solid liftoff margin with ${fuel}% propellant remaining.`,
      'Use Save Snapshot to compare payload mass and thrust changes side by side.',
    ],
  };
}

export function buildInsightPrompt(
  scenarioId: SimulationScenarioId,
  params: SimulationParamsMap[SimulationScenarioId],
  snapshot: SimulationStateSnapshot,
  compareSnapshot?: SavedSimulationSnapshot | null,
): string {
  const meta = SCENARIO_CATALOG[scenarioId];
  const metricLines = snapshot.metrics.map((m) => `- ${m.label}: ${m.displayValue}`).join('\n');
  let compareBlock = '';
  if (compareSnapshot && compareSnapshot.scenarioId === scenarioId) {
    const compareLines = compareSnapshot.metrics
      .map((m) => `- ${m.label}: ${m.displayValue}`)
      .join('\n');
    compareBlock = `\n\nSaved comparison snapshot ("${compareSnapshot.name}"):\n${compareLines}`;
  }
  return [
    `Analyze this Digital Twin MAX simulation result in a clear, concise, practical way (3 short bullet points + 1 actionable recommendation).`,
    `Simulation: ${meta.label}`,
    `Stage: ${snapshot.stageLabel} (${Math.round(snapshot.progress)}% complete)`,
    `Parameters: ${JSON.stringify(params)}`,
    `Current Metrics:\n${metricLines}${compareBlock}`,
  ].join('\n');
}

export function buildTaskPlanPrompt(goal: string, scenarioId: SimulationScenarioId): string {
  const meta = SCENARIO_CATALOG[scenarioId];
  return [
    `Break the following goal into 4 to 6 concrete, ordered, actionable steps.`,
    `Context lab: ${meta.label}.`,
    `Goal: ${goal.trim()}`,
    `Reply strictly as JSON with NO markdown fences and NO extra commentary using this exact schema:`,
    `{"summary":"one concise sentence","steps":[{"title":"short action title","detail":"one practical sentence","estimate":"e.g. 20 min","priority":"high"}]}`,
    `Allowed priority values: "high", "medium", "low".`,
  ].join('\n');
}

export function parseTaskPlanReply(
  rawText: string,
  goal: string,
  scenarioId: SimulationScenarioId,
  source: 'gemini' | 'backup',
  model?: string,
): TwinTaskPlan {
  const now = Date.now();
  const id = `plan-${now}-${Math.random().toString(36).slice(2, 6)}`;

  // Extract JSON block if wrapped in ```json fences or prose
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : rawText;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');

  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1)) as {
        summary?: string;
        steps?: Array<{
          title?: string;
          detail?: string;
          estimate?: string;
          priority?: string;
        }>;
      };
      if (Array.isArray(parsed.steps) && parsed.steps.length > 0) {
        const steps: TwinTaskStep[] = parsed.steps
          .slice(0, 8)
          .map((s, idx): TwinTaskStep => {
            const priority: TwinTaskStep['priority'] =
              s.priority === 'high' || s.priority === 'low' ? s.priority : 'medium';
            return {
              id: `step-${now}-${idx}`,
              title: String(s.title || `Step ${idx + 1}`).trim().slice(0, 90),
              detail: String(s.detail || '').trim().slice(0, 260),
              estimate: String(s.estimate || '15 min').trim().slice(0, 24),
              priority,
              done: false,
            };
          })
          .filter((s) => s.title.length > 0);
        if (steps.length > 0) {
          return {
            id,
            goal: goal.trim(),
            scenarioId,
            summary: String(parsed.summary || `Action plan for ${goal.trim()}`).trim().slice(0, 220),
            steps,
            source,
            model,
            createdAt: now,
          };
        }
      }
    } catch {
      // Fall through to clean line-based parsing of Gemini's real reply
    }
  }

  // Fallback: extract real bullet/numbered lines directly from Gemini's response
  const lines = rawText
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter((l) => l.length > 6 && !l.startsWith('{') && !l.startsWith('}') && !l.startsWith('```'));

  const steps: TwinTaskStep[] = lines.slice(0, 6).map((line, idx) => {
    const colonIdx = line.indexOf(':');
    const title = colonIdx > 2 && colonIdx < 52 ? line.slice(0, colonIdx).trim() : line.slice(0, 64);
    const detail = colonIdx > 2 && colonIdx < 52 ? line.slice(colonIdx + 1).trim() : line;
    return {
      id: `step-${now}-${idx}`,
      title,
      detail,
      estimate: `${15 + idx * 5} min`,
      priority: idx === 0 ? ('high' as const) : ('medium' as const),
      done: false,
    };
  });

  if (steps.length === 0) {
    steps.push({
      id: `step-${now}-0`,
      title: 'Review AI Plan Output',
      detail: rawText.trim().slice(0, 240),
      estimate: '15 min',
      priority: 'high',
      done: false,
    });
  }

  return {
    id,
    goal: goal.trim(),
    scenarioId,
    summary: `Generated ${steps.length} steps for "${goal.trim()}".`,
    steps,
    source,
    model,
    createdAt: now,
  };
}

export function loadTwinPlans(): TwinTaskPlan[] {
  try {
    const raw = localStorage.getItem(TWIN_PLANS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TwinTaskPlan[];
    return Array.isArray(parsed)
      ? parsed.filter((p) => p && typeof p.id === 'string' && Array.isArray(p.steps)).slice(0, MAX_STORED_PLANS)
      : [];
  } catch {
    return [];
  }
}

export function saveTwinPlans(plans: TwinTaskPlan[]): void {
  try {
    localStorage.setItem(TWIN_PLANS_STORAGE_KEY, JSON.stringify(plans.slice(0, MAX_STORED_PLANS)));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function loadTwinSnapshots(): SavedSimulationSnapshot[] {
  try {
    const raw = localStorage.getItem(TWIN_SNAPSHOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedSimulationSnapshot[];
    return Array.isArray(parsed)
      ? parsed.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.metrics)).slice(0, MAX_STORED_SNAPSHOTS)
      : [];
  } catch {
    return [];
  }
}

export function saveTwinSnapshots(snapshots: SavedSimulationSnapshot[]): void {
  try {
    localStorage.setItem(
      TWIN_SNAPSHOTS_STORAGE_KEY,
      JSON.stringify(snapshots.slice(0, MAX_STORED_SNAPSHOTS)),
    );
  } catch {
    // Ignore storage quota errors safely
  }
}

export function computeMetricDelta(
  current: SimulationMetric,
  baseline: SimulationMetric,
): { diff: number; label: string; improved: boolean | null } {
  const diff = round2(current.value - baseline.value);
  if (Math.abs(diff) < 0.05) {
    return { diff: 0, label: 'No change', improved: null };
  }
  const sign = diff > 0 ? '+' : '';
  const improved = current.higherIsBetter ? diff > 0 : diff < 0;
  return {
    diff,
    label: `${sign}${diff} ${current.unit}`,
    improved,
  };
}
