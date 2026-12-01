import React from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  FileJson,
  HelpCircle,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Zap,
} from 'lucide-react';
import { MORPHOLOGY_PROFILES } from '../simulation/presets';
import type {
  DerivedAtmosphere,
  PerformanceDiagnostics,
  SimulationConfig,
} from '../types/atmosphere';

interface TopHudBarProps {
  config: SimulationConfig;
  derived: DerivedAtmosphere;
  diagnostics: PerformanceDiagnostics;
  hudHidden: boolean;
  isFullscreen: boolean;
  onTogglePause: () => void;
  onTriggerLightning: () => void;
  onCaptureScreenshot: () => void;
  onOpenSceneModal: () => void;
  onOpenHelpModal: () => void;
  onToggleFullscreen: () => void;
  onToggleHudHidden: () => void;
}

function formatClockTime(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.floor((norm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const TopHudBar: React.FC<TopHudBarProps> = ({
  config,
  derived,
  diagnostics,
  hudHidden,
  isFullscreen,
  onTogglePause,
  onTriggerLightning,
  onCaptureScreenshot,
  onOpenSceneModal,
  onOpenHelpModal,
  onToggleFullscreen,
  onToggleHudHidden,
}) => {
  const morphLabel = MORPHOLOGY_PROFILES[config.sculpture.morphology].label;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-6 px-5 py-4">
      {/* Left: Brand wordmark + clean unboxed condition readout */}
      <div
        className={`pointer-events-auto flex flex-col gap-0.5 transition-opacity duration-200 ${
          hudHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-base font-semibold tracking-[0.14em] text-white whitespace-nowrap shrink-0">
            ATMOSPHERIC
          </h1>
          <span className="hidden sm:inline font-mono-tabular text-xs text-slate-300/85 whitespace-nowrap">
            {morphLabel}
            <span className="mx-1.5 text-slate-500">·</span>
            {derived.lifecyclePhase}
            <span className="mx-1.5 text-slate-500">·</span>
            {formatClockTime(config.timeOfDay)}
            <span className="mx-1.5 text-slate-500">·</span>
            {Math.round(config.atmosphere.temperature)}°C
            <span className="mx-1.5 text-slate-500">·</span>
            {diagnostics.fps} FPS
          </span>
        </div>
      </div>

      {/* Right: Functional Viewport Actions */}
      <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg bg-[#090c12]/80 border border-white/10 p-1">
        {!hudHidden && (
          <>
            <button
              type="button"
              onClick={onTogglePause}
              title={config.paused ? 'Resume Simulation (Space)' : 'Pause Simulation (Space)'}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {config.paused ? <Play className="h-3.5 w-3.5 text-sky-400" /> : <Pause className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">{config.paused ? 'Resume' : 'Pause'}</span>
            </button>

            <button
              type="button"
              onClick={onTriggerLightning}
              title="Trigger Lightning Discharge (L)"
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5 text-sky-300" />
              <span className="hidden lg:inline">Lightning</span>
            </button>

            <button
              type="button"
              onClick={onCaptureScreenshot}
              title="Save PNG Frame"
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onOpenSceneModal}
              title="Deterministic Scene Save & Seed"
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileJson className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={onOpenHelpModal}
              title="Controls, Architecture & Limitations"
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>

            <div className="mx-0.5 h-4 w-px bg-white/10" aria-hidden="true" />
          </>
        )}

        <button
          type="button"
          onClick={onToggleHudHidden}
          title={hudHidden ? 'Show Interface (H)' : 'Cinema Mode — Hide Interface (H)'}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {hudHidden ? <Eye className="h-3.5 w-3.5 text-sky-400" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span>{hudHidden ? 'Show HUD' : 'Cinema'}</span>
        </button>
      </div>
    </header>
  );
};
