import type { AtmosphereParams } from '../types/atmosphere';

/**
 * Scene-space wind conversion contract.
 *
 * windSpeed is supplied in metres per second, but the renderer is not a
 * world-scale meteorological coordinate system. The factor below is an
 * authored conversion into scene-coordinate units per simulation second.
 * The cloud shader applies an additional framing multiplier (8 for
 * Snowglobe, 28 for Open Sky) when evaluating displacement.
 */
export const WIND_SPEED_TO_SCENE_UNITS_PER_SIM_SECOND = 0.0022;

/** Unitless updraft control -> scene-coordinate units per simulation second. */
export const UPDRAFT_TO_SCENE_UNITS_PER_SIM_SECOND = 0.012;

/** Unitless shear control -> pre-profile scene-space shear magnitude. */
export const WIND_SHEAR_SCENE_SCALE = 0.65;

/** Artistic angular offset separating the shear vector from the mean wind. */
export const WIND_SHEAR_DIRECTION_OFFSET_RAD = 0.45;

export const CLOUD_ADVECTION_FRAMING_SCALE = {
  snowglobe: 8.0,
  open: 28.0,
} as const;

export interface WindField {
  /** Scene-coordinate displacement rate before the framing multiplier. */
  windVector: [number, number, number];
  /** Scene-space shear vector before height-profile and framing multipliers. */
  shearVector: [number, number];
}

/**
 * Derive the compact analytic wind field used by cloud and flora rendering.
 *
 * Direction convention follows scene travel direction: 0° points along -Z,
 * 90° along +X, and 180° along +Z. This is not a meteorological "wind from"
 * bearing. The horizontal vector is a visual conversion of m/s, not a
 * physically scaled world velocity. Updrafts and shear remain normalized
 * artistic controls.
 */
export function deriveWindField(atmosphere: AtmosphereParams): WindField {
  const directionRad = (atmosphere.windDirection * Math.PI) / 180;
  const horizontalScale =
    atmosphere.windSpeed * WIND_SPEED_TO_SCENE_UNITS_PER_SIM_SECOND;

  return {
    windVector: [
      Math.sin(directionRad) * horizontalScale,
      atmosphere.updrafts * UPDRAFT_TO_SCENE_UNITS_PER_SIM_SECOND,
      -Math.cos(directionRad) * horizontalScale,
    ],
    shearVector: [
      Math.sin(directionRad + WIND_SHEAR_DIRECTION_OFFSET_RAD) *
        atmosphere.windShear *
        WIND_SHEAR_SCENE_SCALE,
      -Math.cos(directionRad + WIND_SHEAR_DIRECTION_OFFSET_RAD) *
        atmosphere.windShear *
        WIND_SHEAR_SCENE_SCALE,
    ],
  };
}
