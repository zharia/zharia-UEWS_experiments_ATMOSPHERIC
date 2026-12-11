export type CloudMorphology =
  | 'cumulus'
  | 'cumulonimbus'
  | 'cirrus'
  | 'altocumulus'
  | 'stratus'
  | 'stratocumulus';

export type CameraMode =
  | 'orbit'
  | 'free'
  | 'cinematic'
  | 'diorama'
  | 'follow';

export type TimeOfDayPreset =
  | 'sunrise'
  | 'golden_hour'
  | 'midday'
  | 'sunset'
  | 'blue_hour'
  | 'night';

export type QualityProfile = 'auto' | 'ultra' | 'high' | 'balanced' | 'low';

export type SimulationMode = 'meteorological' | 'artistic';

export type WorldFraming = 'snowglobe' | 'open';

/** Pigment study selector; tropical mode changes optical/pigment response, not alpine species geometry. */
export type FloraPalette = 'alpine' | 'tropical_subtropical';

export type WeatherPresetId =
  | 'fair_cumulus'
  | 'golden_horizon'
  | 'supercell_anvil'
  | 'coastal_stratus'
  | 'high_cirrus'
  | 'mackerel_twilight'
  | 'midnight_tempest'
  | 'iridescent_art';

export interface AtmosphereParams {
  temperature: number; // °C (-20 to 42)
  humidity: number; // % (10 to 100)
  pressure: number; // hPa (965 to 1040)
  windSpeed: number; // m/s (0 to 45)
  windDirection: number; // degrees (0 to 360)
  windShear: number; // 0 to 1
  instability: number; // 0 to 1 (CAPE-like convective energy)
  updrafts: number; // 0 to 1
  turbulence: number; // 0 to 1
  solarIntensity: number; // 0.2 to 2.2
  precipitation: number; // 0 to 1
  fogDensity: number; // 0 to 1
}

export interface CloudSculptureParams {
  morphology: CloudMorphology;
  density: number; // 0.1 to 2.5
  coverage: number; // 0.05 to 1.0
  altitude: number; // km (0.6 to 9.5)
  thickness: number; // km (0.3 to 8.0)
  erosion: number; // 0 to 1
  domainWarp: number; // 0 to 1.5
  anvilFactor: number; // 0 to 1
  wispyFactor: number; // 0 to 1
  iridescence: number; // 0 to 1 (artistic scattering shift)
}

export interface RenderConfigParams {
  qualityProfile: QualityProfile;
  rayMarchSteps: number; // 24 to 112
  noiseOctaves: number; // 2 to 5
  scatteringAnisotropy: number; // 0.1 to 0.88
  cloudShadows: boolean;
  volumetricLighting: boolean; // God-rays / crepuscular scattering
  resolutionScale: number; // 0.35 to 1.0
  dynamicResolution: boolean;
  temporalAccumulation: boolean;
  postProcessing: boolean;
  celShading?: boolean;
  edgeDefinition?: boolean;
  floraOutlines?: boolean;
  floraOutlineStrength?: number;
  floraOutlineWidth?: number;
  ambientOcclusion?: boolean;
  bloom?: boolean;
  exposure: number; // 0.6 to 2.0
}

export interface SimulationConfig {
  seed: number;
  worldFraming: WorldFraming;
  floraPalette: FloraPalette;
  simulationMode: SimulationMode;
  weatherPreset: WeatherPresetId | 'custom';
  timeOfDay: number; // 0 to 24 hours
  solarAzimuth: number; // 0 to 360 degrees
  solarElevationOffset: number; // -30 to +30 degrees artistic offset
  timeScale: number; // 0 to 10
  paused: boolean;
  cameraMode: CameraMode;
  atmosphere: AtmosphereParams;
  sculpture: CloudSculptureParams;
  rendering: RenderConfigParams;
}

export interface LightningState {
  active: boolean;
  intensity: number;
  position: [number, number, number];
  color: [number, number, number];
  boltSeed: number;
  age: number;
}

export interface DerivedAtmosphere {
  sunDirection: [number, number, number];
  sunColor: [number, number, number];
  sunElevationDeg: number;
  skyZenithTint: [number, number, number];
  skyHorizonTint: [number, number, number];
  effectiveBaseKm: number;
  effectiveThicknessKm: number;
  effectiveDensity: number;
  effectiveCoverage: number;
  effectiveErosion: number;
  effectiveWarp: number;
  effectiveAnvil: number;
  effectiveWispy: number;
  effectiveRain: number;
  effectiveSleet: number;
  effectiveSnow: number;
  effectiveVirga: number;
  effectiveFog: number;
  lclAltitudeKm: number;
  lifecyclePhase: string;
  lifecycleFactor: number;
  windVector: [number, number, number];
  shearVector: [number, number];
  primaryCellPosition: [number, number, number];
  lightning: LightningState;
}

export interface PerformanceDiagnostics {
  fps: number;
  frameTimeMs: number;
  renderWidth: number;
  renderHeight: number;
  effectiveScale: number;
  backendLabel: string;
  webgpuSupported: boolean;
  webgpuAdapterName: string | null;
  isSoftwareGl: boolean;
}

export interface SerializedScene {
  version: 1;
  timestamp: string;
  simTime: number;
  camera: {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
  };
  config: SimulationConfig;
}
