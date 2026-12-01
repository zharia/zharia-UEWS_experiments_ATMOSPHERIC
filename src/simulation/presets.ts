import type {
  AtmosphereParams,
  CloudMorphology,
  CloudSculptureParams,
  QualityProfile,
  RenderConfigParams,
  SimulationConfig,
  TimeOfDayPreset,
  WeatherPresetId,
} from '../types/atmosphere';

export interface MorphologyProfile {
  id: CloudMorphology;
  label: string;
  description: string;
  defaultAltitude: number;
  defaultThickness: number;
  defaultCoverage: number;
  defaultDensity: number;
  defaultErosion: number;
  defaultWarp: number;
  anvilFactor: number;
  wispyFactor: number;
  cellularScale: number;
}

export const MORPHOLOGY_PROFILES: Record<CloudMorphology, MorphologyProfile> = {
  cumulus: {
    id: 'cumulus',
    label: 'Cumulus',
    description: 'Buoyant convective domes with flat condensation bases and crisp sunlit crowns.',
    defaultAltitude: 1.5,
    defaultThickness: 2.6,
    defaultCoverage: 0.48,
    defaultDensity: 1.15,
    defaultErosion: 0.58,
    defaultWarp: 0.35,
    anvilFactor: 0.0,
    wispyFactor: 0.08,
    cellularScale: 1.0,
  },
  cumulonimbus: {
    id: 'cumulonimbus',
    label: 'Cumulonimbus',
    description: 'Towering storm supercells reaching the tropopause with spreading anvil tops.',
    defaultAltitude: 1.1,
    defaultThickness: 6.4,
    defaultCoverage: 0.56,
    defaultDensity: 1.65,
    defaultErosion: 0.52,
    defaultWarp: 0.62,
    anvilFactor: 0.88,
    wispyFactor: 0.22,
    cellularScale: 0.85,
  },
  cirrus: {
    id: 'cirrus',
    label: 'Cirrus',
    description: 'High-altitude ice-crystal filaments drawn across the stratosphere by wind shear.',
    defaultAltitude: 7.4,
    defaultThickness: 1.1,
    defaultCoverage: 0.44,
    defaultDensity: 0.42,
    defaultErosion: 0.72,
    defaultWarp: 1.05,
    anvilFactor: 0.0,
    wispyFactor: 0.94,
    cellularScale: 1.45,
  },
  altocumulus: {
    id: 'altocumulus',
    label: 'Altocumulus',
    description: 'Mid-level dappled cellular waves and gravity-wave cloudlets.',
    defaultAltitude: 4.2,
    defaultThickness: 1.2,
    defaultCoverage: 0.54,
    defaultDensity: 0.85,
    defaultErosion: 0.64,
    defaultWarp: 0.3,
    anvilFactor: 0.0,
    wispyFactor: 0.28,
    cellularScale: 2.1,
  },
  stratus: {
    id: 'stratus',
    label: 'Stratus',
    description: 'Low, uniform layered cloud deck diffusing light into soft atmospheric mist.',
    defaultAltitude: 0.85,
    defaultThickness: 1.15,
    defaultCoverage: 0.78,
    defaultDensity: 0.76,
    defaultErosion: 0.34,
    defaultWarp: 0.22,
    anvilFactor: 0.0,
    wispyFactor: 0.15,
    cellularScale: 0.65,
  },
  stratocumulus: {
    id: 'stratocumulus',
    label: 'Stratocumulus',
    description: 'Rolling low-to-mid convective cloud streets with dramatic sunlit breaks.',
    defaultAltitude: 1.25,
    defaultThickness: 1.75,
    defaultCoverage: 0.66,
    defaultDensity: 1.02,
    defaultErosion: 0.5,
    defaultWarp: 0.38,
    anvilFactor: 0.06,
    wispyFactor: 0.12,
    cellularScale: 1.35,
  },
};

export interface TimePresetInfo {
  id: TimeOfDayPreset;
  label: string;
  timeOfDay: number;
  solarAzimuth: number;
}

export const TIME_OF_DAY_PRESETS: TimePresetInfo[] = [
  { id: 'sunrise', label: 'Sunrise', timeOfDay: 6.25, solarAzimuth: 98 },
  { id: 'golden_hour', label: 'Golden Hour', timeOfDay: 17.55, solarAzimuth: 244 },
  { id: 'midday', label: 'Midday', timeOfDay: 12.6, solarAzimuth: 185 },
  { id: 'sunset', label: 'Sunset', timeOfDay: 18.45, solarAzimuth: 264 },
  { id: 'blue_hour', label: 'Blue Hour', timeOfDay: 19.25, solarAzimuth: 274 },
  { id: 'night', label: 'Night', timeOfDay: 22.8, solarAzimuth: 215 },
];

export interface WeatherPreset {
  id: WeatherPresetId;
  label: string;
  subtitle: string;
  simulationMode: 'meteorological' | 'artistic';
  timeOfDay: number;
  solarAzimuth: number;
  solarElevationOffset: number;
  atmosphere: AtmosphereParams;
  sculpture: CloudSculptureParams;
}

export const WEATHER_PRESETS: Record<WeatherPresetId, WeatherPreset> = {
  golden_horizon: {
    id: 'golden_horizon',
    label: 'Golden Horizon',
    subtitle: 'Sculpted cumulus ridges catching low amber light and silver linings',
    simulationMode: 'meteorological',
    timeOfDay: 17.42,
    solarAzimuth: 240,
    solarElevationOffset: 0,
    atmosphere: {
      temperature: 21,
      humidity: 64,
      pressure: 1016,
      windSpeed: 12,
      windDirection: 235,
      windShear: 0.28,
      instability: 0.56,
      updrafts: 0.58,
      turbulence: 0.42,
      solarIntensity: 1.28,
      precipitation: 0.14,
      fogDensity: 0.38,
    },
    sculpture: {
      morphology: 'cumulus',
      density: 1.38,
      coverage: 0.58,
      altitude: 1.45,
      thickness: 2.9,
      erosion: 0.56,
      domainWarp: 0.38,
      anvilFactor: 0.04,
      wispyFactor: 0.1,
      iridescence: 0.0,
    },
  },
  fair_cumulus: {
    id: 'fair_cumulus',
    label: 'Trade-Wind Cumulus',
    subtitle: 'Crisp midday convective towers over sunlit oceanic horizon',
    simulationMode: 'meteorological',
    timeOfDay: 14.3,
    solarAzimuth: 205,
    solarElevationOffset: 0,
    atmosphere: {
      temperature: 25,
      humidity: 58,
      pressure: 1021,
      windSpeed: 10,
      windDirection: 115,
      windShear: 0.18,
      instability: 0.48,
      updrafts: 0.52,
      turbulence: 0.34,
      solarIntensity: 1.15,
      precipitation: 0.0,
      fogDensity: 0.14,
    },
    sculpture: {
      morphology: 'cumulus',
      density: 1.18,
      coverage: 0.46,
      altitude: 1.55,
      thickness: 2.65,
      erosion: 0.62,
      domainWarp: 0.32,
      anvilFactor: 0.0,
      wispyFactor: 0.06,
      iridescence: 0.0,
    },
  },
  supercell_anvil: {
    id: 'supercell_anvil',
    label: 'Supercell Anvil',
    subtitle: 'Towering cumulonimbus with internal lightning, virga, and heavy rain',
    simulationMode: 'meteorological',
    timeOfDay: 16.6,
    solarAzimuth: 232,
    solarElevationOffset: -2,
    atmosphere: {
      temperature: 29,
      humidity: 88,
      pressure: 984,
      windSpeed: 28,
      windDirection: 260,
      windShear: 0.72,
      instability: 0.92,
      updrafts: 0.9,
      turbulence: 0.78,
      solarIntensity: 1.05,
      precipitation: 0.82,
      fogDensity: 0.38,
    },
    sculpture: {
      morphology: 'cumulonimbus',
      density: 1.72,
      coverage: 0.62,
      altitude: 1.05,
      thickness: 6.6,
      erosion: 0.54,
      domainWarp: 0.65,
      anvilFactor: 0.9,
      wispyFactor: 0.2,
      iridescence: 0.0,
    },
  },
  coastal_stratus: {
    id: 'coastal_stratus',
    label: 'Coastal Stratus & Mist',
    subtitle: 'Layered marine cloud deck with soft valley mist and silver breakouts',
    simulationMode: 'meteorological',
    timeOfDay: 7.4,
    solarAzimuth: 108,
    solarElevationOffset: 0,
    atmosphere: {
      temperature: 12,
      humidity: 91,
      pressure: 1009,
      windSpeed: 8,
      windDirection: 285,
      windShear: 0.14,
      instability: 0.16,
      updrafts: 0.18,
      turbulence: 0.24,
      solarIntensity: 0.95,
      precipitation: 0.18,
      fogDensity: 0.72,
    },
    sculpture: {
      morphology: 'stratus',
      density: 0.82,
      coverage: 0.76,
      altitude: 0.82,
      thickness: 1.2,
      erosion: 0.36,
      domainWarp: 0.24,
      anvilFactor: 0.0,
      wispyFactor: 0.15,
      iridescence: 0.0,
    },
  },
  high_cirrus: {
    id: 'high_cirrus',
    label: 'Stratospheric Cirrus',
    subtitle: 'Shear-swept ice-crystal ribbons floating high in azure air',
    simulationMode: 'meteorological',
    timeOfDay: 16.9,
    solarAzimuth: 245,
    solarElevationOffset: 0,
    atmosphere: {
      temperature: 14,
      humidity: 36,
      pressure: 1024,
      windSpeed: 32,
      windDirection: 270,
      windShear: 0.86,
      instability: 0.2,
      updrafts: 0.22,
      turbulence: 0.45,
      solarIntensity: 1.18,
      precipitation: 0.0,
      fogDensity: 0.12,
    },
    sculpture: {
      morphology: 'cirrus',
      density: 0.48,
      coverage: 0.48,
      altitude: 7.2,
      thickness: 1.25,
      erosion: 0.74,
      domainWarp: 1.1,
      anvilFactor: 0.0,
      wispyFactor: 0.94,
      iridescence: 0.08,
    },
  },
  mackerel_twilight: {
    id: 'mackerel_twilight',
    label: 'Mackerel Twilight',
    subtitle: 'Altocumulus wave ripples ignited by sunset crimson and violet haze',
    simulationMode: 'meteorological',
    timeOfDay: 18.42,
    solarAzimuth: 266,
    solarElevationOffset: 0,
    atmosphere: {
      temperature: 16,
      humidity: 54,
      pressure: 1014,
      windSpeed: 18,
      windDirection: 245,
      windShear: 0.48,
      instability: 0.34,
      updrafts: 0.3,
      turbulence: 0.36,
      solarIntensity: 1.35,
      precipitation: 0.0,
      fogDensity: 0.22,
    },
    sculpture: {
      morphology: 'altocumulus',
      density: 0.92,
      coverage: 0.58,
      altitude: 4.1,
      thickness: 1.25,
      erosion: 0.66,
      domainWarp: 0.34,
      anvilFactor: 0.0,
      wispyFactor: 0.32,
      iridescence: 0.0,
    },
  },
  midnight_tempest: {
    id: 'midnight_tempest',
    label: 'Midnight Tempest',
    subtitle: 'Moonlit thunderheads illuminated from within by frequent lightning',
    simulationMode: 'meteorological',
    timeOfDay: 23.1,
    solarAzimuth: 200,
    solarElevationOffset: 0,
    atmosphere: {
      temperature: 19,
      humidity: 93,
      pressure: 978,
      windSpeed: 34,
      windDirection: 215,
      windShear: 0.76,
      instability: 0.95,
      updrafts: 0.88,
      turbulence: 0.84,
      solarIntensity: 1.0,
      precipitation: 0.9,
      fogDensity: 0.45,
    },
    sculpture: {
      morphology: 'cumulonimbus',
      density: 1.58,
      coverage: 0.64,
      altitude: 1.15,
      thickness: 6.2,
      erosion: 0.56,
      domainWarp: 0.68,
      anvilFactor: 0.84,
      wispyFactor: 0.22,
      iridescence: 0.0,
    },
  },
  iridescent_art: {
    id: 'iridescent_art',
    label: 'Iridescent Generative',
    subtitle: 'Experimental atmospheric sculpture with chromatic Mie scattering and curl warp',
    simulationMode: 'artistic',
    timeOfDay: 18.12,
    solarAzimuth: 254,
    solarElevationOffset: 2,
    atmosphere: {
      temperature: 18,
      humidity: 66,
      pressure: 1004,
      windSpeed: 16,
      windDirection: 225,
      windShear: 0.62,
      instability: 0.78,
      updrafts: 0.72,
      turbulence: 0.88,
      solarIntensity: 1.45,
      precipitation: 0.12,
      fogDensity: 0.28,
    },
    sculpture: {
      morphology: 'stratocumulus',
      density: 1.38,
      coverage: 0.56,
      altitude: 2.1,
      thickness: 3.8,
      erosion: 0.68,
      domainWarp: 1.18,
      anvilFactor: 0.32,
      wispyFactor: 0.45,
      iridescence: 0.85,
    },
  },
};

export interface QualityPresetSpec {
  id: QualityProfile;
  label: string;
  rayMarchSteps: number;
  noiseOctaves: number;
  resolutionScale: number;
  dynamicResolution: boolean;
  temporalAccumulation: boolean;
  cloudShadows: boolean;
  volumetricLighting: boolean;
  postProcessing: boolean;
}

export const QUALITY_PROFILES: Record<QualityProfile, QualityPresetSpec> = {
  auto: {
    id: 'auto',
    label: 'Auto (60 FPS Target)',
    rayMarchSteps: 64,
    noiseOctaves: 4,
    resolutionScale: 0.55,
    dynamicResolution: true,
    temporalAccumulation: true,
    cloudShadows: true,
    volumetricLighting: true,
    postProcessing: true,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    rayMarchSteps: 96,
    noiseOctaves: 5,
    resolutionScale: 0.85,
    dynamicResolution: false,
    temporalAccumulation: true,
    cloudShadows: true,
    volumetricLighting: true,
    postProcessing: true,
  },
  high: {
    id: 'high',
    label: 'High',
    rayMarchSteps: 72,
    noiseOctaves: 4,
    resolutionScale: 0.65,
    dynamicResolution: false,
    temporalAccumulation: true,
    cloudShadows: true,
    volumetricLighting: true,
    postProcessing: true,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    rayMarchSteps: 48,
    noiseOctaves: 3,
    resolutionScale: 0.5,
    dynamicResolution: true,
    temporalAccumulation: true,
    cloudShadows: true,
    volumetricLighting: true,
    postProcessing: true,
  },
  low: {
    id: 'low',
    label: 'Low Power',
    rayMarchSteps: 32,
    noiseOctaves: 2,
    resolutionScale: 0.38,
    dynamicResolution: false,
    temporalAccumulation: true,
    cloudShadows: false,
    volumetricLighting: false,
    postProcessing: false,
  },
};

export function createInitialConfig(): SimulationConfig {
  const base = WEATHER_PRESETS.golden_horizon;
  const q = QUALITY_PROFILES.auto;
  const rendering: RenderConfigParams = {
    qualityProfile: q.id,
    rayMarchSteps: q.rayMarchSteps,
    noiseOctaves: q.noiseOctaves,
    scatteringAnisotropy: 0.68,
    cloudShadows: q.cloudShadows,
    volumetricLighting: q.volumetricLighting,
    resolutionScale: q.resolutionScale,
    dynamicResolution: q.dynamicResolution,
    temporalAccumulation: q.temporalAccumulation,
    postProcessing: q.postProcessing,
    exposure: 1.0,
  };

  return {
    seed: 42819,
    worldFraming: 'snowglobe',
    simulationMode: base.simulationMode,
    weatherPreset: base.id,
    timeOfDay: base.timeOfDay,
    solarAzimuth: base.solarAzimuth,
    solarElevationOffset: base.solarElevationOffset,
    timeScale: 1.0,
    paused: false,
    cameraMode: 'orbit',
    atmosphere: { ...base.atmosphere },
    sculpture: { ...base.sculpture },
    rendering,
  };
}
