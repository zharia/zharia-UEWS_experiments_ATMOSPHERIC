import React, { useState } from 'react';
import { Check, Copy, Download, Upload, X } from 'lucide-react';
import type { SerializedScene } from '../types/atmosphere';
import { validateSerializedScene } from '../simulation/sceneValidation';

interface SceneStorageModalProps {
  isOpen: boolean;
  mode: 'scene' | 'help';
  sceneSnapshot: SerializedScene | null;
  onClose: () => void;
  onLoadScene: (scene: SerializedScene) => void;
}

export const SceneStorageModal: React.FC<SceneStorageModalProps> = ({
  isOpen,
  mode,
  sceneSnapshot,
  onClose,
  onLoadScene,
}) => {
  const [importText, setImportText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const serializedJson = sceneSnapshot ? JSON.stringify(sceneSnapshot, null, 2) : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(serializedJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Clipboard access denied by browser.');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([serializedJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atmospheric-seed-${sceneSnapshot?.config.seed ?? 'scene'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = () => {
    try {
      const parsed: unknown = JSON.parse(importText);
      const validation = validateSerializedScene(parsed);
      if (!validation.ok) {
        setErrorMsg(validation.error);
        return;
      }
      setErrorMsg(null);
      onLoadScene(validation.scene);
      onClose();
    } catch {
      setErrorMsg('Could not parse JSON. Paste a valid exported ATMOSPHERIC scene.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl bg-[#0b0f17] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <h2 className="font-display text-sm font-semibold tracking-wide text-white">
            {mode === 'scene'
              ? 'Scene Configuration Snapshot'
              : 'Controls, Architecture & Limitations'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'scene' ? (
          <div className="flex flex-col gap-4 p-5">
            <p className="text-xs text-slate-300 leading-relaxed">
              Export or restore a scene configuration (seed, simulation clock, camera framing, atmospheric controls,
              and render settings). This is a reproducible scene setup, not a complete runtime checkpoint; transient events are not serialized, and camera controller state is reconstructed from the saved pose.
            </p>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">Current Scene JSON</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex items-center gap-1 rounded-md bg-white/8 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/15 cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="flex items-center gap-1 rounded-md bg-white/8 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/15 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
              <textarea
                readOnly
                value={serializedJson}
                rows={7}
                className="w-full rounded-lg bg-[#06080d] border border-white/10 p-3 font-mono-tabular text-[11px] text-slate-300 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">Load Scene JSON</span>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste previously exported ATMOSPHERIC JSON here..."
                rows={4}
                className="w-full rounded-lg bg-[#06080d] border border-white/10 p-3 font-mono-tabular text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-sky-400"
              />
              {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleImport}
                  className="flex items-center gap-1.5 rounded-md bg-sky-500/25 border border-sky-400/40 px-3.5 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/35 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Restore Scene</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="atmo-scroll max-h-[70vh] overflow-y-auto p-5 flex flex-col gap-4 text-xs text-slate-300 leading-relaxed">
            <div>
              <h3 className="font-display text-xs font-semibold text-white mb-1.5">
                Keyboard & Mouse Navigation
              </h3>
              <ul className="space-y-1 text-slate-300">
                <li>
                  <span className="font-mono-tabular text-sky-300">Left Drag</span> — Orbit around cloud deck (Orbit mode) or look around (Free Fly mode)
                </li>
                <li>
                  <span className="font-mono-tabular text-sky-300">Scroll Wheel</span> — Zoom distance or dolly forward/back
                </li>
                <li>
                  <span className="font-mono-tabular text-sky-300">W A S D / Arrows / Q E</span> — Fly directly through clouds in Free Fly mode (hold Shift to accelerate)
                </li>
                <li>
                  <span className="font-mono-tabular text-sky-300">Space</span> — Pause / Resume ·{' '}
                  <span className="font-mono-tabular text-sky-300">L</span> — Trigger Lightning ·{' '}
                  <span className="font-mono-tabular text-sky-300">H</span> — Cinema HUD Toggle ·{' '}
                  <span className="font-mono-tabular text-sky-300">F</span> — Fullscreen
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-display text-xs font-semibold text-white mb-1.5">
                Volumetric Pipeline Architecture
              </h3>
              <p>
                Clouds are ray-marched on the GPU in WebGL 2 across a curved planetary atmospheric
                slab using tileable 3D Perlin-Worley base textures, 3D Worley erosion noise,
                procedural domain warping, dual-lobe Henyey-Greenstein scattering, Beer-Powder
                multi-scattering, density-gradient shading, blue-noise temporal jittering, and
                3×3 neighborhood-clamped temporal reprojection.
              </p>
            </div>

            <div>
              <h3 className="font-display text-xs font-semibold text-white mb-1.5">
                Scope & Initial Implementation Notes
              </h3>
              <ul className="list-disc pl-4 space-y-1 text-slate-400">
                <li>
                  Models a coherent single-layer spherical cloud deck at a time (morphology profiles
                  transform its vertical profile, anvil shear, and cellular scale) rather than
                  multiple independent simultaneous altitude decks.
                </li>
                <li>
                  Atmospheric coupling prioritizes real-time visual coherence (a humidity-based cloud-base heuristic,
                  convective controls, shear, virga appearance, and deterministic lightning) rather
                  than thermodynamic parcel modelling or numerical weather prediction.
                </li>
                <li>
                  WebGL 2 is the active baseline pipeline for broad compatibility; WebGPU hardware
                  adapter readiness is probed and reported in the Rendering diagnostics tab.
                </li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
