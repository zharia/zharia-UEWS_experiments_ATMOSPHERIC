import { useCallback, useEffect, useRef, useState } from 'react';
import { AtmosphereCanvas } from './components/AtmosphereCanvas';
import { ControlDock } from './components/ControlDock';
import { SceneStorageModal } from './components/SceneStorageModal';
import { TopHudBar } from './components/TopHudBar';
import { CloudRenderer } from './engine/CloudRenderer';
import { AtmosphericModel } from './simulation/AtmosphericModel';
import {
  createInitialConfig,
  MORPHOLOGY_PROFILES,
  QUALITY_PROFILES,
  WEATHER_PRESETS,
} from './simulation/presets';
import type {
  AtmosphereParams,
  CloudMorphology,
  CloudSculptureParams,
  DerivedAtmosphere,
  PerformanceDiagnostics,
  QualityProfile,
  RenderConfigParams,
  SerializedScene,
  SimulationConfig,
  WeatherPresetId,
} from './types/atmosphere';

const initialConfig = createInitialConfig();
const fallbackModel = new AtmosphericModel();
const initialDerived = fallbackModel.evaluate(initialConfig, 0);

const initialDiagnostics: PerformanceDiagnostics = {
  fps: 60,
  frameTimeMs: 16.6,
  renderWidth: 640,
  renderHeight: 360,
  effectiveScale: initialConfig.rendering.resolutionScale,
  backendLabel: 'WebGL 2',
  webgpuSupported: false,
  webgpuAdapterName: null,
  isSoftwareGl: false,
};

export default function App() {
  const [config, setConfig] = useState<SimulationConfig>(initialConfig);
  const [derived, setDerived] = useState<DerivedAtmosphere>(initialDerived);
  const [diagnostics, setDiagnostics] = useState<PerformanceDiagnostics>(initialDiagnostics);
  const [hudHidden, setHudHidden] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [modalMode, setModalMode] = useState<'scene' | 'help' | null>(null);
  const [sceneSnapshot, setSceneSnapshot] = useState<SerializedScene | null>(null);

  const rendererRef = useRef<CloudRenderer | null>(null);

  const handleDiagnostics = useCallback(
    (diag: PerformanceDiagnostics, nextDerived: DerivedAtmosphere) => {
      setDiagnostics(diag);
      setDerived(nextDerived);
    },
    []
  );

  const handleUpdateConfig = useCallback((patch: Partial<SimulationConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateAtmosphere = useCallback((patch: Partial<AtmosphereParams>) => {
    setConfig((prev) => ({
      ...prev,
      weatherPreset: 'custom',
      atmosphere: { ...prev.atmosphere, ...patch },
    }));
  }, []);

  const handleUpdateSculpture = useCallback((patch: Partial<CloudSculptureParams>) => {
    setConfig((prev) => ({
      ...prev,
      weatherPreset: 'custom',
      sculpture: { ...prev.sculpture, ...patch },
    }));
  }, []);

  const handleUpdateRendering = useCallback((patch: Partial<RenderConfigParams>) => {
    setConfig((prev) => ({
      ...prev,
      rendering: { ...prev.rendering, ...patch },
    }));
  }, []);

  const handleSelectWeatherPreset = useCallback((id: WeatherPresetId) => {
    const preset = WEATHER_PRESETS[id];
    setConfig((prev) => ({
      ...prev,
      weatherPreset: id,
      simulationMode: preset.simulationMode,
      timeOfDay: preset.timeOfDay,
      solarAzimuth: preset.solarAzimuth,
      solarElevationOffset: preset.solarElevationOffset,
      atmosphere: { ...preset.atmosphere },
      sculpture: { ...preset.sculpture },
    }));
  }, []);

  const handleSelectMorphology = useCallback((morph: CloudMorphology) => {
    const profile = MORPHOLOGY_PROFILES[morph];
    setConfig((prev) => ({
      ...prev,
      weatherPreset: 'custom',
      sculpture: {
        ...prev.sculpture,
        morphology: morph,
        altitude: profile.defaultAltitude,
        thickness: profile.defaultThickness,
        coverage: profile.defaultCoverage,
        density: profile.defaultDensity,
        erosion: profile.defaultErosion,
        domainWarp: profile.defaultWarp,
        anvilFactor: profile.anvilFactor,
        wispyFactor: profile.wispyFactor,
      },
    }));
  }, []);

  const handleSelectTimePreset = useCallback((timeOfDay: number, solarAzimuth: number) => {
    setConfig((prev) => ({
      ...prev,
      timeOfDay,
      solarAzimuth,
      solarElevationOffset: 0,
    }));
  }, []);

  const handleSelectQualityProfile = useCallback((profileId: QualityProfile) => {
    const q = QUALITY_PROFILES[profileId];
    setConfig((prev) => ({
      ...prev,
      rendering: {
        ...prev.rendering,
        qualityProfile: profileId,
        rayMarchSteps: q.rayMarchSteps,
        noiseOctaves: q.noiseOctaves,
        resolutionScale: q.resolutionScale,
        dynamicResolution: q.dynamicResolution,
        temporalAccumulation: q.temporalAccumulation,
        cloudShadows: q.cloudShadows,
        volumetricLighting: q.volumetricLighting,
        postProcessing: q.postProcessing,
      },
    }));
  }, []);

  const handleTogglePause = useCallback(() => {
    setConfig((prev) => ({ ...prev, paused: !prev.paused }));
  }, []);

  const handleTriggerLightning = useCallback(() => {
    rendererRef.current?.triggerLightning();
  }, []);

  const handleCaptureScreenshot = useCallback(() => {
    const dataUrl = rendererRef.current?.captureScreenshot();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `atmospheric-${config.sculpture.morphology}-${config.seed}.png`;
    link.click();
  }, [config.sculpture.morphology, config.seed]);

  const handleOpenSceneModal = useCallback(() => {
    const cam = rendererRef.current?.getCameraSnapshot() ?? {
      position: [0, 1.15, 5.2],
      target: [0, 2.2, -5.0],
      fov: 54,
    };
    const simTime = rendererRef.current?.getSimTime() ?? 0;
    setSceneSnapshot({
      version: 1,
      timestamp: new Date().toISOString(),
      simTime,
      camera: cam,
      config,
    });
    setModalMode('scene');
  }, [config]);

  const handleLoadScene = useCallback((scene: SerializedScene) => {
    // Synchronize renderer configuration before restoring controller state;
    // React's config effect runs after this callback returns.
    rendererRef.current?.updateConfig(scene.config);
    setConfig(scene.config);
    rendererRef.current?.setSimTime(scene.simTime);
    rendererRef.current?.applyCameraSnapshot(
      scene.camera.position,
      scene.camera.target,
      scene.camera.fov,
      scene.config.cameraMode
    );
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial inside restricted iframes
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === ' ') {
        e.preventDefault();
        handleTogglePause();
      } else if (key === 'h') {
        setHudHidden((h) => !h);
      } else if (key === 'l') {
        handleTriggerLightning();
      } else if (key === 'f') {
        handleToggleFullscreen();
      } else if (key === 'escape' && modalMode) {
        setModalMode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleFullscreen, handleTogglePause, handleTriggerLightning, modalMode]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#06080d]">
      <AtmosphereCanvas
        config={config}
        rendererRef={rendererRef}
        onDiagnostics={handleDiagnostics}
      />

      <TopHudBar
        config={config}
        derived={derived}
        diagnostics={diagnostics}
        hudHidden={hudHidden}
        isFullscreen={isFullscreen}
        onTogglePause={handleTogglePause}
        onTriggerLightning={handleTriggerLightning}
        onCaptureScreenshot={handleCaptureScreenshot}
        onOpenSceneModal={handleOpenSceneModal}
        onOpenHelpModal={() => setModalMode('help')}
        onToggleFullscreen={handleToggleFullscreen}
        onToggleHudHidden={() => setHudHidden((h) => !h)}
      />

      <ControlDock
        config={config}
        derived={derived}
        diagnostics={diagnostics}
        hudHidden={hudHidden}
        onSelectWeatherPreset={handleSelectWeatherPreset}
        onSelectMorphology={handleSelectMorphology}
        onSelectTimePreset={handleSelectTimePreset}
        onSelectQualityProfile={handleSelectQualityProfile}
        onUpdateConfig={handleUpdateConfig}
        onUpdateAtmosphere={handleUpdateAtmosphere}
        onUpdateSculpture={handleUpdateSculpture}
        onUpdateRendering={handleUpdateRendering}
        onResetCamera={() => rendererRef.current?.resetCamera(config.cameraMode)}
      />

      <SceneStorageModal
        isOpen={modalMode !== null}
        mode={modalMode ?? 'help'}
        sceneSnapshot={sceneSnapshot}
        onClose={() => setModalMode(null)}
        onLoadScene={handleLoadScene}
      />
    </main>
  );
}
