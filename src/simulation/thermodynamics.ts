/**
 * Low-cost thermodynamic helpers for the visual atmosphere.
 *
 * Dewpoint uses the Magnus approximation over liquid water:
 *   gamma = ln(RH) + a*T/(b+T)
 *   Td = b*gamma/(a-gamma)
 *
 * Cloud-base height uses the common near-surface LCL rule of thumb:
 *   z_LCL ~= 125 m * (T - Td)
 *
 * The returned cloud-base value includes the project's 0.45 km visual datum.
 * This is an LCL-inspired estimate, not a parcel ascent calculation: pressure,
 * virtual-temperature variation and an environmental lapse-rate profile are
 * intentionally omitted. Inputs are Celsius and percent; output is km.
 */

const MAGNUS_A = 17.625;
const MAGNUS_B_C = 243.04;
const CLOUD_BASE_DATUM_KM = 0.45;
const METRES_PER_CELSIUS_DEWPOINT_SPREAD = 125;

export interface CloudBaseEstimate {
  dewpointC: number;
  dewpointDepressionC: number;
  lclAltitudeKm: number;
}

/**
 * Estimate dewpoint and an LCL-inspired cloud-base altitude.
 *
 * Valid domain: air temperature -20..42 °C and relative humidity 10..100%.
 * Values outside the domain are clamped to the supported input range so the
 * helper remains finite at UI/configuration boundaries.
 */
export function estimateCloudBase(
  temperatureC: number,
  relativeHumidityPercent: number
): CloudBaseEstimate {
  const temperature = Number.isFinite(temperatureC)
    ? Math.min(42, Math.max(-20, temperatureC))
    : 15;
  const relativeHumidity = Number.isFinite(relativeHumidityPercent)
    ? Math.min(100, Math.max(10, relativeHumidityPercent))
    : 50;

  const humidityFraction = relativeHumidity / 100;
  const gamma =
    Math.log(humidityFraction) +
    (MAGNUS_A * temperature) / (MAGNUS_B_C + temperature);
  const dewpointC = (MAGNUS_B_C * gamma) / (MAGNUS_A - gamma);
  const dewpointDepressionC = Math.max(0, temperature - dewpointC);
  const lclAltitudeKm =
    CLOUD_BASE_DATUM_KM +
    (METRES_PER_CELSIUS_DEWPOINT_SPREAD * dewpointDepressionC) / 1000;

  return {
    dewpointC,
    dewpointDepressionC,
    lclAltitudeKm: Math.min(4.8, Math.max(CLOUD_BASE_DATUM_KM, lclAltitudeKm)),
  };
}
