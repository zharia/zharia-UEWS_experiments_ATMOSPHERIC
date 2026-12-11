import type { SimulationConfig } from '../types/atmosphere';

export const WEATHER_PRESET_TRANSITION_SECONDS = 0.9;

function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

function lerpWrapped(
  from: number,
  to: number,
  progress: number,
  period: number
): number {
  const halfPeriod = period * 0.5;
  const delta = ((to - from + halfPeriod) % period + period) % period - halfPeriod;
  return ((from + delta * progress) % period + period) % period;
}

function interpolateNumericProperties<T extends object>(from: T, to: T, progress: number): T {
  const result = { ...to } as Record<keyof T, unknown>;
  for (const key of Object.keys(to) as Array<keyof T>) {
    const fromValue = from[key];
    const toValue = to[key];
    if (typeof fromValue === 'number' && typeof toValue === 'number') {
      result[key] = lerp(fromValue, toValue, progress);
    }
  }
  return result as T;
}

/**
 * Blend continuous weather controls while taking discrete preset choices from
 * the target. Callers own the transition clock and easing curve.
 */
export function interpolateWeatherConfig(
  from: SimulationConfig,
  to: SimulationConfig,
  progress: number
): SimulationConfig {
  const t = Math.min(1, Math.max(0, progress));
  const atmosphere = interpolateNumericProperties(from.atmosphere, to.atmosphere, t);
  atmosphere.windDirection = lerpWrapped(
    from.atmosphere.windDirection,
    to.atmosphere.windDirection,
    t,
    360
  );

  return {
    ...to,
    timeOfDay: lerpWrapped(from.timeOfDay, to.timeOfDay, t, 24),
    solarAzimuth: lerpWrapped(from.solarAzimuth, to.solarAzimuth, t, 360),
    solarElevationOffset: lerp(from.solarElevationOffset, to.solarElevationOffset, t),
    atmosphere,
    sculpture: interpolateNumericProperties(from.sculpture, to.sculpture, t),
  };
}
