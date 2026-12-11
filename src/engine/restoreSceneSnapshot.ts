import type { SerializedScene, SimulationConfig } from '../types/atmosphere';

export interface SceneSnapshotRenderer {
  updateConfig(config: SimulationConfig): void;
  setSimTime(time: number): void;
  applyCameraSnapshot(
    position: [number, number, number],
    target: [number, number, number],
    fov: number,
    cameraMode: SimulationConfig['cameraMode']
  ): void;
}

/**
 * Applies a validated scene snapshot in an order that prevents the next
 * renderer tick from observing stale configuration or camera-controller state.
 */
export function restoreSceneSnapshot(
  scene: SerializedScene,
  renderer: SceneSnapshotRenderer | null,
  setConfig: (config: SimulationConfig) => void
): void {
  renderer?.updateConfig(scene.config);
  setConfig(scene.config);
  renderer?.setSimTime(scene.simTime);
  renderer?.applyCameraSnapshot(
    scene.camera.position,
    scene.camera.target,
    scene.camera.fov,
    scene.config.cameraMode
  );
}
