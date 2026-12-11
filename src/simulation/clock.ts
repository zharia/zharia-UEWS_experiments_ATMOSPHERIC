/** Advance simulation time independently of wall-clock/render-loop time. */
export function advanceSimulationClock(
  simTime: number,
  deltaSeconds: number,
  timeScale: number,
  paused: boolean
): number {
  if (paused || timeScale === 0) return simTime;
  return simTime + deltaSeconds * timeScale;
}
