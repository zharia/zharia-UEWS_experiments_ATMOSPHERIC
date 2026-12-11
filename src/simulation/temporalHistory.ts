export const TEMPORAL_HISTORY_CLAMP_ERROR_LOW = 0.08;
export const TEMPORAL_HISTORY_CLAMP_ERROR_HIGH = 0.42;

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Estimate history confidence from how far the sampled history had to be
 * clamped into the current 3x3 neighbourhood. This is a colour-space heuristic,
 * not a depth- or motion-vector-based disocclusion test.
 */
export function temporalHistoryConfidence(
  clampError: number,
  neighborhoodRange: number
): number {
  if (!Number.isFinite(clampError) || !Number.isFinite(neighborhoodRange)) return 0;
  const normalizedError = Math.max(0, clampError) / Math.max(0.05, Math.max(0, neighborhoodRange));
  return 1 - smoothstep(
    TEMPORAL_HISTORY_CLAMP_ERROR_LOW,
    TEMPORAL_HISTORY_CLAMP_ERROR_HIGH,
    normalizedError
  );
}
