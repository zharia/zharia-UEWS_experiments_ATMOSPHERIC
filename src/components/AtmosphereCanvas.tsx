import React, { useEffect, useRef, useState } from 'react';
import { CloudRenderer } from '../engine/CloudRenderer';
import type {
  DerivedAtmosphere,
  PerformanceDiagnostics,
  SimulationConfig,
} from '../types/atmosphere';

interface AtmosphereCanvasProps {
  config: SimulationConfig;
  rendererRef: React.MutableRefObject<CloudRenderer | null>;
  onDiagnostics: (
    diag: PerformanceDiagnostics,
    derived: DerivedAtmosphere,
    simTime: number
  ) => void;
}

export const AtmosphereCanvas: React.FC<AtmosphereCanvasProps> = ({
  config,
  rendererRef,
  onDiagnostics,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onDiagnosticsRef = useRef(onDiagnostics);
  onDiagnosticsRef.current = onDiagnostics;

  const initialConfigRef = useRef(config);
  const [contextLost, setContextLost] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let instance: CloudRenderer | null = null;
    try {
      instance = new CloudRenderer(el, initialConfigRef.current, {
        onDiagnostics: (diag, derived, simTime) => {
          onDiagnosticsRef.current(diag, derived, simTime);
        },
        onContextLost: () => setContextLost(true),
        onContextRestored: () => setContextLost(false),
      });
      rendererRef.current = instance;
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'WebGL 2 volumetric initialization failed.'
      );
    }

    return () => {
      if (instance) {
        instance.dispose();
      }
      rendererRef.current = null;
    };
  }, [rendererRef]);

  useEffect(() => {
    rendererRef.current?.updateConfig(config);
  }, [config, rendererRef]);

  return (
    <div className="fixed inset-0 w-full h-full bg-[#06080d]">
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D volumetric cloud and sky viewport"
      />

      {(contextLost || webglError) && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080d]/90 p-6">
          <div className="max-w-md rounded-xl border border-white/15 bg-[#0d121d] p-6 text-center">
            <h2 className="font-display text-base font-semibold text-white mb-2">
              {webglError ? 'WebGL 2 Required' : 'Graphics Context Interrupted'}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {webglError ??
                'The browser suspended the WebGL 2 context. Waiting for GPU resources to restore.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
