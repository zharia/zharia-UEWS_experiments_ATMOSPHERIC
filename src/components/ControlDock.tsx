import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Shuffle } from 'lucide-react';
import {
  MORPHOLOGY_PROFILES,
  QUALITY_PROFILES,
  TIME_OF_DAY_PRESETS,
  WEATHER_PRESETS,
} from '../simulation/presets';
import type {
  AtmosphereParams,
  CameraMode,
  CloudMorphology,
  CloudSculptureParams,
  DerivedAtmosphere,
  PerformanceDiagnostics,
  QualityProfile,
  RenderConfigParams,
  SimulationConfig,
  SimulationMode,
  WeatherPresetId,
  WorldFraming,
} from '../types/atmosphere';
import { PrecisionSlider } from './PrecisionSlider';

type DockTab = 'scene' | 'atmosphere' | 'sculpture' | 'rendering';

interface ControlDockProps {
  config: SimulationConfig;
  derived: DerivedAtmosphere;
  diagnostics: PerformanceDiagnostics;
  hudHidden: boolean;
  onSelectWeatherPreset: (id: WeatherPresetId) => void;
  onSelectMorphology: (morph: CloudMorphology) => void;
  onSelectTimePreset: (time: number, azimuth: number) => void;
  onSelectQualityProfile: (profile: QualityProfile) => void;
  onUpdateConfig: (patch: Partial<SimulationConfig>) => void;
  onUpdateAtmosphere: (patch: Partial<AtmosphereParams>) => void;
  onUpdateSculpture: (patch: Partial<CloudSculptureParams>) => void;
  onUpdateRendering: (patch: Partial<RenderConfigParams>) => void;
  onResetCamera: () => void;
}

const CAMERA_MODES: { id: CameraMode; label: string }[] = [
  { id: 'orbit', label: 'Orbit' },
  { id: 'free', label: 'Free Fly' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'diorama', label: 'Diorama' },
  { id: 'follow', label: 'Follow Cell' },
];

const SPEED_OPTIONS = [0.25, 1.0, 3.0, 8.0];

function formatHour(h: number): string {
  const norm = ((h % 24) + 24) % 24;
  const hrs = Math.floor(norm);
  const mins = Math.floor((norm - hrs) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export const ControlDock: React.FC<ControlDockProps> = ({
  config,
  derived,
  diagnostics,
  hudHidden,
  onSelectWeatherPreset,
  onSelectMorphology,
  onSelectTimePreset,
  onSelectQualityProfile,
  onUpdateConfig,
  onUpdateAtmosphere,
  onUpdateSculpture,
  onUpdateRendering,
  onResetCamera,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('scene');
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center px-3 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        hudHidden ? 'translate-y-[120%] opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <div className="pointer-events-auto w-[min(1040px,95vw)] rounded-xl bg-[#090c12]/86 border border-white/12 shadow-2xl overflow-hidden">
        {/* Dock Header: Tabs + Collapse Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
          <div className="flex items-center gap-1" role="tablist" aria-label="Control categories">
            {(
              [
                { id: 'scene', label: 'Scene & Time' },
                { id: 'atmosphere', label: 'Atmosphere' },
                { id: 'sculpture', label: 'Cloud Sculpture' },
                { id: 'rendering', label: 'Rendering' },
              ] as { id: DockTab; label: string }[]
            ).map((tab) => {
              const active = activeTab === tab.id && !collapsed;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (collapsed) setCollapsed(false);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            {config.cameraMode === 'free' && !collapsed && (
              <span className="hidden lg:inline text-[11px] text-slate-400 whitespace-nowrap">
                Drag look · WASD / Arrows move · Q/E altitude · Shift boost
              </span>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/8 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {collapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Expand</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Collapse</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Tab Body */}
        {!collapsed && (
          <div className="atmo-scroll max-h-[38vh] overflow-y-auto px-4 py-3.5">
            {activeTab === 'scene' && (
              <div className="flex flex-col gap-3.5">
                {/* Row 1: Weather Preset, Cloud Morphology, Framing, Simulation Mode */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-medium text-slate-400">
                      Weather Preset
                    </label>
                    <select
                      value={config.weatherPreset}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== 'custom') onSelectWeatherPreset(val as WeatherPresetId);
                      }}
                      className="rounded-md bg-[#111622] border border-white/12 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-400 cursor-pointer"
                    >
                      {Object.values(WEATHER_PRESETS).map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                      {config.weatherPreset === 'custom' && (
                        <option value="custom">Custom Configuration</option>
                      )}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-medium text-slate-400">
                      Cloud Morphology
                    </label>
                    <select
                      value={config.sculpture.morphology}
                      onChange={(e) => onSelectMorphology(e.target.value as CloudMorphology)}
                      className="rounded-md bg-[#111622] border border-white/12 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-400 cursor-pointer"
                    >
                      {Object.values(MORPHOLOGY_PROFILES).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400">
                      World Framing
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-md bg-[#111622] p-0.5 border border-white/10">
                      {(
                        [
                          { id: 'snowglobe', label: 'Snowglobe' },
                          { id: 'open', label: 'Open Sky' },
                        ] as { id: WorldFraming; label: string }[]
                      ).map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => onUpdateConfig({ worldFraming: w.id })}
                          className={`rounded py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            config.worldFraming === w.id
                              ? 'bg-sky-500/25 text-sky-100'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400">
                      Flora Biome & Pigment Study
                    </span>
                    <select
                      value={config.floraPalette}
                      onChange={(e) => onUpdateConfig({ floraPalette: e.target.value as SimulationConfig['floraPalette'] })}
                      className="rounded-md bg-[#111622] border border-white/12 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-400 cursor-pointer"
                      aria-label="Flora pigment study"
                    >
                      <option value="alpine">Alpine baseline</option>
                      <option value="tropical_subtropical">Tropical / subtropical lowlands</option>
                    </select>
                    <span className="text-[10px] leading-relaxed text-slate-500">
                      Switches to Ficus and palm canopy with Monstera, Alocasia, Croton and tropical ferns in the moist understory.
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400">
                      Simulation Constraints
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-md bg-[#111622] p-0.5 border border-white/10">
                      {(
                        [
                          { id: 'meteorological', label: 'Meteorological' },
                          { id: 'artistic', label: 'Artistic' },
                        ] as { id: SimulationMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onUpdateConfig({ simulationMode: m.id })}
                          className={`rounded py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            config.simulationMode === m.id
                              ? 'bg-sky-500/25 text-sky-100'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Row 2: Time-of-Day presets & Camera Mode */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400">
                      Time of Day Presets
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {TIME_OF_DAY_PRESETS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onSelectTimePreset(t.timeOfDay, t.solarAzimuth)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                            Math.abs(config.timeOfDay - t.timeOfDay) < 0.35
                              ? 'bg-amber-400/20 border-amber-300/40 text-amber-100'
                              : 'bg-[#111622] border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-slate-400">Camera Mode</span>
                      <button
                        type="button"
                        onClick={onResetCamera}
                        className="text-[11px] text-sky-300 hover:text-sky-200 cursor-pointer"
                      >
                        Reset View
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {CAMERA_MODES.map((cam) => (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => onUpdateConfig({ cameraMode: cam.id })}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                            config.cameraMode === cam.id
                              ? 'bg-sky-500/25 border-sky-400/40 text-sky-100'
                              : 'bg-[#111622] border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                          }`}
                        >
                          {cam.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Row 3: Solar Sliders & Time Acceleration */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-2.5 pt-1 border-t border-white/8">
                  <PrecisionSlider
                    label="Solar Clock"
                    value={config.timeOfDay}
                    min={0}
                    max={24}
                    step={0.05}
                    formatValue={formatHour}
                    onChange={(v) => onUpdateConfig({ timeOfDay: v })}
                  />
                  <PrecisionSlider
                    label="Solar Azimuth"
                    value={config.solarAzimuth}
                    min={0}
                    max={360}
                    step={1}
                    unit="°"
                    onChange={(v) => onUpdateConfig({ solarAzimuth: v })}
                  />
                  <PrecisionSlider
                    label="Elevation Offset"
                    value={config.solarElevationOffset}
                    min={-25}
                    max={25}
                    step={0.5}
                    unit="°"
                    onChange={(v) => onUpdateConfig({ solarElevationOffset: v })}
                  />
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-medium">Time Speed</span>
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        {config.paused ? 'Paused' : `${config.timeScale.toFixed(2)}x`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {SPEED_OPTIONS.map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => onUpdateConfig({ timeScale: spd, paused: false })}
                          className={`flex-1 rounded py-1 text-[11px] font-mono-tabular border transition-colors cursor-pointer ${
                            !config.paused && Math.abs(config.timeScale - spd) < 0.05
                              ? 'bg-sky-500/25 border-sky-400/40 text-sky-100'
                              : 'bg-[#111622] border-white/10 text-slate-300 hover:text-white'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'atmosphere' && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-3">
                  <PrecisionSlider
                    label="Temperature"
                    value={config.atmosphere.temperature}
                    min={-20}
                    max={42}
                    step={0.5}
                    unit=" °C"
                    onChange={(v) => onUpdateAtmosphere({ temperature: v })}
                  />
                  <PrecisionSlider
                    label="Humidity"
                    value={config.atmosphere.humidity}
                    min={10}
                    max={100}
                    step={1}
                    unit="%"
                    onChange={(v) => onUpdateAtmosphere({ humidity: v })}
                  />
                  <PrecisionSlider
                    label="Pressure"
                    value={config.atmosphere.pressure}
                    min={965}
                    max={1040}
                    step={1}
                    unit=" hPa"
                    onChange={(v) => onUpdateAtmosphere({ pressure: v })}
                  />
                  <PrecisionSlider
                    label="Wind Speed"
                    value={config.atmosphere.windSpeed}
                    min={0}
                    max={45}
                    step={0.5}
                    unit=" m/s"
                    onChange={(v) => onUpdateAtmosphere({ windSpeed: v })}
                  />
                  <PrecisionSlider
                    label="Wind Direction"
                    value={config.atmosphere.windDirection}
                    min={0}
                    max={360}
                    step={1}
                    unit="°"
                    onChange={(v) => onUpdateAtmosphere({ windDirection: v })}
                  />
                  <PrecisionSlider
                    label="Vertical Wind Shear"
                    value={config.atmosphere.windShear}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateAtmosphere({ windShear: v })}
                  />
                  <PrecisionSlider
                    label="Instability (CAPE)"
                    value={config.atmosphere.instability}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateAtmosphere({ instability: v })}
                  />
                  <PrecisionSlider
                    label="Updrafts"
                    value={config.atmosphere.updrafts}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateAtmosphere({ updrafts: v })}
                  />
                  <PrecisionSlider
                    label="Turbulence"
                    value={config.atmosphere.turbulence}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateAtmosphere({ turbulence: v })}
                  />
                  <PrecisionSlider
                    label="Solar Intensity"
                    value={config.atmosphere.solarIntensity}
                    min={0.2}
                    max={2.2}
                    step={0.05}
                    onChange={(v) => onUpdateAtmosphere({ solarIntensity: v })}
                  />
                  <PrecisionSlider
                    label="Precipitation"
                    value={config.atmosphere.precipitation}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateAtmosphere({ precipitation: v })}
                  />
                  <PrecisionSlider
                    label="Mist & Fog"
                    value={config.atmosphere.fogDensity}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateAtmosphere({ fogDensity: v })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-white/8 text-[11px] text-slate-400 font-mono-tabular">
                  <span>LCL Base {derived.lclAltitudeKm.toFixed(2)} km</span>
                  <span>·</span>
                  <span>Active Base {derived.effectiveBaseKm.toFixed(2)} km</span>
                  <span>·</span>
                  <span>Solar Elev {derived.sunElevationDeg.toFixed(1)}°</span>
                  <span>·</span>
                  <span>Virga {(derived.effectiveVirga * 100).toFixed(0)}%</span>
                </div>
              </div>
            )}

            {activeTab === 'sculpture' && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-3">
                  <PrecisionSlider
                    label="Cloud Density"
                    value={config.sculpture.density}
                    min={0.15}
                    max={2.5}
                    step={0.02}
                    onChange={(v) => onUpdateSculpture({ density: v })}
                  />
                  <PrecisionSlider
                    label="Coverage"
                    value={config.sculpture.coverage}
                    min={0.05}
                    max={1.0}
                    step={0.02}
                    onChange={(v) => onUpdateSculpture({ coverage: v })}
                  />
                  <PrecisionSlider
                    label="Cloud Altitude"
                    value={config.sculpture.altitude}
                    min={0.6}
                    max={9.0}
                    step={0.05}
                    unit=" km"
                    onChange={(v) => onUpdateSculpture({ altitude: v })}
                  />
                  <PrecisionSlider
                    label="Layer Thickness"
                    value={config.sculpture.thickness}
                    min={0.4}
                    max={8.0}
                    step={0.05}
                    unit=" km"
                    onChange={(v) => onUpdateSculpture({ thickness: v })}
                  />
                  <PrecisionSlider
                    label="Density Erosion"
                    value={config.sculpture.erosion}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateSculpture({ erosion: v })}
                  />
                  <PrecisionSlider
                    label="Domain Warp"
                    value={config.sculpture.domainWarp}
                    min={0}
                    max={1.5}
                    step={0.02}
                    onChange={(v) => onUpdateSculpture({ domainWarp: v })}
                  />
                  <PrecisionSlider
                    label="Anvil Spread"
                    value={config.sculpture.anvilFactor}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateSculpture({ anvilFactor: v })}
                  />
                  <PrecisionSlider
                    label="Wispy Shear"
                    value={config.sculpture.wispyFactor}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateSculpture({ wispyFactor: v })}
                  />
                  <PrecisionSlider
                    label="Iridescence"
                    value={config.sculpture.iridescence}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => onUpdateSculpture({ iridescence: v })}
                  />

                  {/* Deterministic Seed */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-slate-300">Deterministic Seed</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        value={config.seed}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          if (!Number.isNaN(parsed)) {
                            onUpdateConfig({ seed: Math.max(1, Math.abs(parsed)) });
                          }
                        }}
                        className="w-full rounded-md bg-[#111622] border border-white/12 px-2 py-1 text-xs font-mono-tabular text-slate-100 focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig({ seed: Math.floor(10000 + Math.random() * 89999) })
                        }
                        title="Generate New Seed"
                        className="rounded-md bg-[#111622] border border-white/12 p-1.5 text-slate-300 hover:text-white hover:border-white/25 cursor-pointer"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'rendering' && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {Object.values(QUALITY_PROFILES).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => onSelectQualityProfile(q.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                          config.rendering.qualityProfile === q.id
                            ? 'bg-sky-500/25 border-sky-400/40 text-sky-100'
                            : 'bg-[#111622] border-white/10 text-slate-300 hover:text-white'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>

                  <div className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap">
                    {diagnostics.fps} FPS · {diagnostics.frameTimeMs} ms ·{' '}
                    {diagnostics.renderWidth}×{diagnostics.renderHeight} ({diagnostics.effectiveScale}x)
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-3">
                  <PrecisionSlider
                    label="Ray-March Steps"
                    value={config.rendering.rayMarchSteps}
                    min={24}
                    max={112}
                    step={4}
                    onChange={(v) => onUpdateRendering({ rayMarchSteps: v })}
                  />
                  <PrecisionSlider
                    label="Noise Octaves"
                    value={config.rendering.noiseOctaves}
                    min={2}
                    max={5}
                    step={1}
                    onChange={(v) => onUpdateRendering({ noiseOctaves: v })}
                  />
                  <PrecisionSlider
                    label="Scattering Anisotropy"
                    value={config.rendering.scatteringAnisotropy}
                    min={0.1}
                    max={0.88}
                    step={0.02}
                    onChange={(v) => onUpdateRendering({ scatteringAnisotropy: v })}
                  />
                  <PrecisionSlider
                    label="Resolution Scale"
                    value={config.rendering.resolutionScale}
                    min={0.35}
                    max={1.0}
                    step={0.05}
                    unit="x"
                    onChange={(v) => onUpdateRendering({ resolutionScale: v })}
                  />
                  <PrecisionSlider
                    label="Exposure"
                    value={config.rendering.exposure}
                    min={0.6}
                    max={2.0}
                    step={0.02}
                    onChange={(v) => onUpdateRendering({ exposure: v })}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-3">
                  <PrecisionSlider
                    label="Flora Ink Width"
                    value={config.rendering.floraOutlineWidth ?? 1.8}
                    min={0.75}
                    max={3.5}
                    step={0.05}
                    unit=" px"
                    onChange={(v) => onUpdateRendering({ floraOutlineWidth: v })}
                  />
                  <PrecisionSlider
                    label="Flora Ink Opacity"
                    value={config.rendering.floraOutlineStrength ?? 0.90}
                    min={0.2}
                    max={1.0}
                    step={0.05}
                    onChange={(v) => onUpdateRendering({ floraOutlineStrength: v })}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/8">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {(
                      [
                        { key: 'cloudShadows', label: 'Cloud Shadows' },
                        { key: 'volumetricLighting', label: 'Volumetric God-Rays' },
                        { key: 'temporalAccumulation', label: 'Temporal Accumulation' },
                        { key: 'dynamicResolution', label: 'Dynamic Res' },
                        { key: 'postProcessing', label: 'Post-FX Master' },
                        { key: 'celShading', label: 'Soft Cel Bands' },
                        { key: 'edgeDefinition', label: 'Depth / Normal Edges' },
                        { key: 'floraOutlines', label: 'Dark Flora Ink' },
                        { key: 'ambientOcclusion', label: 'Contact Occlusion' },
                        { key: 'bloom', label: 'Subtle Bloom' },
                      ] as { key: keyof RenderConfigParams; label: string }[]
                    ).map((item) => {
                      const checked = Boolean(config.rendering[item.key]);
                      return (
                        <label
                          key={item.key}
                          className="flex items-center gap-1.5 text-slate-300 hover:text-white cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              onUpdateRendering({ [item.key]: e.target.checked } as Partial<RenderConfigParams>)
                            }
                            className="accent-sky-400 rounded cursor-pointer"
                          />
                          <span>{item.label}</span>
                        </label>
                      );
                    })}
                  </div>

                  <span className="font-mono-tabular text-[11px] text-slate-400">
                    {diagnostics.backendLabel} ·{' '}
                    {diagnostics.webgpuSupported
                      ? `WebGPU Ready (${diagnostics.webgpuAdapterName ?? 'Adapter'})`
                      : 'WebGPU Unavailable'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
