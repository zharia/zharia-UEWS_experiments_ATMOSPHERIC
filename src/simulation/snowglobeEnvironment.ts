export const SNOWGLOBE_ENVIRONMENT_PROFILES = [
  'alpine-escarpment',
  'fjord-reach',
  'highveld-mesa',
  'basalt-spires',
] as const;

export const SNOWGLOBE_ENVIRONMENT_DWELL_SECONDS = 240;
export const SNOWGLOBE_ENVIRONMENT_TRANSITION_SECONDS = 36;

export interface SnowglobeEnvironmentState {
  from: number;
  to: number;
  blend: number;
  cycleIndex: number;
}

function positiveModulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function smoothstep01(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

/**
 * Derives the exterior environment entirely from simulation time and scene
 * seed. No wall-clock state is retained, so pause/resume and scene snapshots
 * reproduce the same profile and transition phase exactly.
 */
export function getSnowglobeEnvironmentState(
  simTime: number,
  seed: number
): SnowglobeEnvironmentState {
  const time = Number.isFinite(simTime) ? simTime : 0;
  const safeSeed = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  const cycleIndex = Math.floor(time / SNOWGLOBE_ENVIRONMENT_DWELL_SECONDS);
  const cycleTime = positiveModulo(time, SNOWGLOBE_ENVIRONMENT_DWELL_SECONDS);
  const seedOffset = positiveModulo(safeSeed, SNOWGLOBE_ENVIRONMENT_PROFILES.length);
  const from = positiveModulo(cycleIndex + seedOffset, SNOWGLOBE_ENVIRONMENT_PROFILES.length);
  const to = (from + 1) % SNOWGLOBE_ENVIRONMENT_PROFILES.length;
  const transitionStart =
    SNOWGLOBE_ENVIRONMENT_DWELL_SECONDS - SNOWGLOBE_ENVIRONMENT_TRANSITION_SECONDS;
  const blend = smoothstep01(
    (cycleTime - transitionStart) / SNOWGLOBE_ENVIRONMENT_TRANSITION_SECONDS
  );

  return { from, to, blend, cycleIndex };
}
