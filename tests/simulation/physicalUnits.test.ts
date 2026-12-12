import assert from 'node:assert/strict';
import test from 'node:test';
import {
  degrees, degreesCelsius, humidityFractionFromPercent,
  humidityPercentFromFraction, kelvin, metres, metresPerKelvinDifference,
  millimetresPerHour, pascals, relativeHumidityPercent, seconds,
  TemperatureDifference,
} from '../../src/units/physical';

test('canonical length, time, pressure and angle conversions are explicit', () => {
  assert.equal(metres(1).convertTo('km').value, 0.001);
  assert.equal(seconds(60).convertTo('min').value, 1);
  assert.equal(pascals(101325).convertTo('Pa_atm').value, 101325);
  assert.ok(Math.abs(degrees(180).convertTo('rad').value - Math.PI) < 1e-12);
});

test('absolute temperature conversion uses affine offsets', () => {
  assert.ok(Math.abs(degreesCelsius(0).convertTo('K').value - 273.15) < 1e-10);
  assert.ok(Math.abs(kelvin(273.15).convertTo('degC').value) < 1e-10);
});

test('temperature differences do not use absolute-temperature offsets', () => {
  assert.equal(TemperatureDifference.quantity(10, 'deltaDegC').convertTo('deltaK').value, 10);
  assert.ok(Math.abs(TemperatureDifference.quantity(18, 'deltaDegF').convertTo('deltaK').value - 10) < 1e-10);
  const rise = metresPerKelvinDifference(125)
    .multiply(TemperatureDifference.quantity(2, 'deltaDegC'))
    .convertTo('m');
  assert.equal(rise.value, 250);
});

test('relative humidity percent and fraction remain distinct representations', () => {
  assert.equal(humidityFractionFromPercent(65), 0.65);
  assert.equal(humidityPercentFromFraction(0.65), 65);
  assert.equal(relativeHumidityPercent(100).convertTo('fractionRH').value, 1);
});

test('precipitation depth rate has a distinct named dimension', () => {
  assert.ok(Math.abs(millimetresPerHour(1).convertTo('m/s_precip').value - 1 / 3_600_000) < 1e-15);
});
