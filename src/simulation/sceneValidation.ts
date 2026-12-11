import type { SerializedScene, SimulationConfig } from '../types/atmosphere';

type ValidationResult =
  | { ok: true; scene: SerializedScene }
  | { ok: false; error: string };

const enumValues = {
  worldFraming: ['snowglobe', 'open'],
  simulationMode: ['meteorological', 'artistic'],
  weatherPreset: ['fair_cumulus', 'golden_horizon', 'supercell_anvil', 'coastal_stratus', 'high_cirrus', 'mackerel_twilight', 'midnight_tempest', 'iridescent_art', 'custom'],
  cameraMode: ['orbit', 'free', 'cinematic', 'diorama', 'follow'],
  morphology: ['cumulus', 'cumulonimbus', 'cirrus', 'altocumulus', 'stratus', 'stratocumulus'],
  qualityProfile: ['auto', 'ultra', 'high', 'balanced', 'low'],
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isOneOf<T extends readonly string[]>(value: unknown, values: T): value is T[number] {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

function validateConfig(value: unknown): value is SimulationConfig {
  if (!isRecord(value)) return false;
  if (!Number.isSafeInteger(value.seed) || !finiteIn(value.seed, 0, 2147483647)) return false;
  if (!isOneOf(value.worldFraming, enumValues.worldFraming)) return false;
  if (!isOneOf(value.simulationMode, enumValues.simulationMode)) return false;
  if (!isOneOf(value.weatherPreset, enumValues.weatherPreset)) return false;
  if (!isOneOf(value.cameraMode, enumValues.cameraMode)) return false;
  if (!finiteIn(value.timeOfDay, 0, 24) || !finiteIn(value.solarAzimuth, 0, 360)) return false;
  if (!finiteIn(value.solarElevationOffset, -30, 30) || !finiteIn(value.timeScale, 0, 10)) return false;
  if (typeof value.paused !== 'boolean') return false;

  const a = value.atmosphere;
  if (!isRecord(a)) return false;
  const atmosphereRanges: Record<string, [number, number]> = {
    temperature: [-20, 42], humidity: [10, 100], pressure: [965, 1040],
    windSpeed: [0, 45], windDirection: [0, 360], windShear: [0, 1],
    instability: [0, 1], updrafts: [0, 1], turbulence: [0, 1],
    solarIntensity: [0.2, 2.2], precipitation: [0, 1], fogDensity: [0, 1],
  };
  for (const [key, [min, max]] of Object.entries(atmosphereRanges)) {
    if (!finiteIn(a[key], min, max)) return false;
  }

  const s = value.sculpture;
  if (!isRecord(s) || !isOneOf(s.morphology, enumValues.morphology)) return false;
  const sculptureRanges: Record<string, [number, number]> = {
    density: [0.1, 2.5], coverage: [0.05, 1], altitude: [0.6, 9.5],
    thickness: [0.3, 8], erosion: [0, 1], domainWarp: [0, 1.5],
    anvilFactor: [0, 1], wispyFactor: [0, 1], iridescence: [0, 1],
  };
  for (const [key, [min, max]] of Object.entries(sculptureRanges)) {
    if (!finiteIn(s[key], min, max)) return false;
  }

  const r = value.rendering;
  if (!isRecord(r) || !isOneOf(r.qualityProfile, enumValues.qualityProfile)) return false;
  if (!Number.isInteger(r.rayMarchSteps) || !finiteIn(r.rayMarchSteps, 24, 112)) return false;
  if (!Number.isInteger(r.noiseOctaves) || !finiteIn(r.noiseOctaves, 2, 5)) return false;
  if (!finiteIn(r.scatteringAnisotropy, 0.1, 0.88)) return false;
  if (!finiteIn(r.resolutionScale, 0.35, 1)) return false;
  if (!finiteIn(r.exposure, 0.6, 2)) return false;
  return ['cloudShadows', 'volumetricLighting', 'dynamicResolution', 'temporalAccumulation', 'postProcessing']
    .every((key) => typeof r[key] === 'boolean');
}

function validateVector(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 && value.every((v) => finiteIn(v, -100000, 100000));
}

/** Validate a complete scene before any application or renderer state is mutated. */
export function validateSerializedScene(value: unknown): ValidationResult {
  if (!isRecord(value) || value.version !== 1) {
    return { ok: false, error: 'Unsupported or invalid scene version.' };
  }
  if (typeof value.timestamp !== 'string' || !Number.isFinite(Date.parse(value.timestamp))) {
    return { ok: false, error: 'Scene timestamp is missing or invalid.' };
  }
  if (!finiteIn(value.simTime, 0, Number.MAX_SAFE_INTEGER)) {
    return { ok: false, error: 'Simulation time must be a finite, non-negative number.' };
  }
  if (!isRecord(value.camera)) return { ok: false, error: 'Camera settings are missing.' };
  if (!validateVector(value.camera.position) || !validateVector(value.camera.target) ||
      !finiteIn(value.camera.fov, 10, 120)) {
    return { ok: false, error: 'Camera position, target or field of view is invalid.' };
  }
  if (!validateConfig(value.config)) {
    return { ok: false, error: 'Configuration contains missing, invalid or out-of-range values.' };
  }

  // Construct a fresh object so callers receive only the validated snapshot structure.
  return {
    ok: true,
    scene: {
      version: 1,
      timestamp: value.timestamp,
      simTime: value.simTime,
      camera: {
        position: [...value.camera.position] as [number, number, number],
        target: [...value.camera.target] as [number, number, number],
        fov: value.camera.fov,
      },
      config: {
        ...value.config,
        atmosphere: { ...value.config.atmosphere },
        sculpture: { ...value.config.sculpture },
        rendering: { ...value.config.rendering },
      },
    },
  };
}
