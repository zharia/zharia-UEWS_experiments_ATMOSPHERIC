export type Vec3Tuple = [number, number, number];

export interface OrbitControllerState {
  center: Vec3Tuple;
  radius: number;
  yaw: number;
  pitch: number;
}

export interface FreeControllerState {
  yaw: number;
  pitch: number;
}

export function deriveOrbitControllerState(
  position: Vec3Tuple,
  target: Vec3Tuple
): OrbitControllerState {
  const dx = position[0] - target[0];
  const dy = position[1] - target[1];
  const dz = position[2] - target[2];
  const radius = Math.max(0.001, Math.hypot(dx, dy, dz));
  return {
    center: [...target],
    radius,
    yaw: Math.atan2(dx, dz),
    pitch: Math.asin(Math.max(-1, Math.min(1, -dy / radius))),
  };
}

export function deriveFreeControllerState(
  position: Vec3Tuple,
  target: Vec3Tuple,
  currentYaw = 0
): FreeControllerState | null {
  const dx = target[0] - position[0];
  const dy = target[1] - position[1];
  const dz = target[2] - position[2];
  const horizontalLength = Math.hypot(dx, dz);
  if (Math.hypot(dx, dy, dz) <= 1e-6) return null;
  if (horizontalLength <= 1e-6) {
    return { yaw: currentYaw, pitch: Math.sign(dy) * Math.PI / 2 };
  }
  return {
    yaw: Math.atan2(dx, -dz),
    pitch: Math.atan2(dy, horizontalLength),
  };
}
