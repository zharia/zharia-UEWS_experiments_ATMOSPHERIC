import React from 'react';
import { createRoot } from 'react-dom/client';
import { SceneStorageModal } from '../../src/components/SceneStorageModal';
import { restoreSceneSnapshot } from '../../src/engine/restoreSceneSnapshot';
import { createInitialConfig } from '../../src/simulation/presets';
import type { SerializedScene, SimulationConfig } from '../../src/types/atmosphere';

declare global {
  interface Window {
    __restoreCalls: Array<{ method: string; args: unknown[] }>;
    __restoredConfig: SimulationConfig | null;
  }
}

const scene: SerializedScene = {
  version: 1,
  timestamp: '2026-12-11T12:00:00.000Z',
  simTime: 987.625,
  camera: {
    position: [3.25, 2.5, 7.75],
    target: [-1.5, 1.25, -4.0],
    fov: 47,
  },
  config: {
    ...createInitialConfig(),
    seed: 73129,
    cameraMode: 'orbit',
    paused: true,
  },
};

window.__restoreCalls = [];
window.__restoredConfig = null;

const renderer = {
  updateConfig(config: SimulationConfig) {
    window.__restoreCalls.push({ method: 'updateConfig', args: [config] });
  },
  setSimTime(time: number) {
    window.__restoreCalls.push({ method: 'setSimTime', args: [time] });
  },
  applyCameraSnapshot(
    position: [number, number, number],
    target: [number, number, number],
    fov: number,
    cameraMode: SimulationConfig['cameraMode']
  ) {
    window.__restoreCalls.push({
      method: 'applyCameraSnapshot',
      args: [position, target, fov, cameraMode],
    });
  },
};

function Harness() {
  const [isOpen, setIsOpen] = React.useState(true);
  const [snapshot] = React.useState(scene);

  return (
    <SceneStorageModal
      isOpen={isOpen}
      mode="scene"
      sceneSnapshot={snapshot}
      onClose={() => setIsOpen(false)}
      onLoadScene={(restored) => {
        restoreSceneSnapshot(restored, renderer, (config) => {
          window.__restoredConfig = config;
          window.__restoreCalls.push({ method: 'setConfig', args: [config] });
        });
      }}
    />
  );
}

createRoot(document.getElementById('root')!).render(<Harness />);
