/**
 * Wet-bulb temperature and precipitation phase partitioning.
 *
 * Stull (2011) approximation, intended for ordinary near-surface conditions.
 * Inputs are clamped to its practical domain; output is a visual phase cue,
 * not a vertical melting-layer or hydrometeor microphysics model.
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function estimateWetBulbTemperature(temperatureC: number, relativeHumidityPercent: number): number {
  const t = Number.isFinite(temperatureC) ? clamp(temperatureC, -20, 50) : 15;
  const rh = Number.isFinite(relativeHumidityPercent)
    ? clamp(relativeHumidityPercent, 5, 99)
    : 50;
  const root = Math.sqrt(rh);
  return (
    t * Math.atan(0.151977 * root + 8.313659) +
    Math.atan(t + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) -
    4.686035
  );
}

export interface PrecipitationPhase {
  rain: number;
  sleet: number;
  snow: number;
  wetBulbC: number;
}

export function partitionPrecipitation(
  precipitation: number,
  temperatureC: number,
  relativeHumidityPercent: number
): PrecipitationPhase {
  const amount = Number.isFinite(precipitation) ? clamp(precipitation, 0, 1) : 0;
  const wetBulbC = estimateWetBulbTemperature(temperatureC, relativeHumidityPercent);
  const rainWeight = smoothstep(-1, 2, wetBulbC);
  const snowWeight = 1 - rainWeight;
  const mixedWeight = 0.32 * Math.exp(-Math.pow((wetBulbC - 0.5) / 1.25, 2));
  const totalWeight = rainWeight + snowWeight + mixedWeight;
  return {
    rain: amount * rainWeight / totalWeight,
    sleet: amount * mixedWeight / totalWeight,
    snow: amount * snowWeight / totalWeight,
    wetBulbC,
  };
}
