/**
 * Physical-unit contract for ATMOSPHERIC.
 * Canonical internal units: metres, seconds, kelvin, pascals, m/s,
 * precipitation depth/time, relative-humidity fraction and radians.
 * Extract primitive numbers only at rendering, UI and serialisation edges.
 */
import {
  Acceleration, Length, Mass, Pressure, Temperature, Time, Velocity,
  defineComplexDimension, defineDimension, defineEquivalence,
} from '@eng-tools/ts-units';

export { Acceleration, Length, Mass, Pressure, Temperature, Time, Velocity };

export const TemperatureDifference = defineDimension({
  name: 'TemperatureDifference',
  baseUnitSymbol: 'deltaK',
  units: { deltaK: { factor: 1 }, deltaDegC: { factor: 1 }, deltaDegF: { factor: 5 / 9 } },
} as const);

export const RelativeHumidity = defineDimension({
  name: 'RelativeHumidity',
  baseUnitSymbol: 'fractionRH',
  units: { fractionRH: { factor: 1 }, percentRH: { factor: 0.01 } },
} as const);

export const PlaneAngle = defineDimension({
  name: 'PlaneAngle',
  baseUnitSymbol: 'rad',
  units: { rad: { factor: 1 }, deg: { factor: Math.PI / 180 } },
} as const);

export const PrecipitationRate = defineDimension({
  name: 'PrecipitationRate',
  baseUnitSymbol: 'm/s_precip',
  units: { 'm/s_precip': { factor: 1 }, 'mm_per_h': { factor: 1 / 3_600_000 } },
} as const);
defineEquivalence('PrecipitationRate', () => 'Length / Time');

export const AtmosphericPressure = defineDimension({
  name: 'AtmosphericPressure',
  baseUnitSymbol: 'Pa_atm',
  units: { Pa_atm: { factor: 1 }, hPa_atm: { factor: 100 }, kPa_atm: { factor: 1000 } },
} as const);
defineEquivalence('AtmosphericPressure', () => 'Force / Area');

export const Density = defineComplexDimension('Density', () => 'Mass / Length ^ 3');
export const SpecificEnergy = defineComplexDimension('SpecificEnergy', () => 'Length ^ 2 / Time ^ 2');
export const LclHeightPerTemperatureDifference = defineComplexDimension(
  'LclHeightPerTemperatureDifference',
  () => 'Length / TemperatureDifference',
);

export const metres = Length.factory('m');
export const kilometres = Length.factory('km');
export const seconds = Time.factory('s');
export const kelvin = Temperature.factory('K');
export const degreesCelsius = Temperature.factory('degC');
export const metresPerSecond = Velocity.factory('m/s');
export const metresPerKelvinDifference = LclHeightPerTemperatureDifference.factory('m/deltaK');
export const pascals = AtmosphericPressure.factory('Pa_atm');
export const relativeHumidityFraction = RelativeHumidity.factory('fractionRH');
export const relativeHumidityPercent = RelativeHumidity.factory('percentRH');
export const millimetresPerHour = PrecipitationRate.factory('mm_per_h');
export const radians = PlaneAngle.factory('rad');
export const degrees = PlaneAngle.factory('deg');

export function humidityFractionFromPercent(percent: number): number {
  return relativeHumidityPercent(percent).convertTo('fractionRH').value;
}
export function humidityPercentFromFraction(fraction: number): number {
  return relativeHumidityFraction(fraction).convertTo('percentRH').value;
}
