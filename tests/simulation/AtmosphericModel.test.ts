import assert from 'node:assert/strict';
import test from 'node:test';

import { AtmosphericModel } from '../../src/simulation/AtmosphericModel';
import { createInitialConfig } from '../../src/simulation/presets';

test('evaluation is deterministic for an unchanged configuration and simulation time', () => {
  const config = createInitialConfig();
  const first = new AtmosphericModel().evaluate(config, 42.5);
  const second = new AtmosphericModel().evaluate(config, 42.5);

  assert.deepEqual(second, first);
});

test('sun direction is a finite unit vector across representative times of day', () => {
  const config = createInitialConfig();

  for (const timeOfDay of [0, 5.5, 6.25, 12, 18.5, 23.9]) {
    config.timeOfDay = timeOfDay;
    const result = new AtmosphericModel().evaluate(config, 0);
    const [x, y, z] = result.sunDirection;

    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-10);
    assert.ok(result.sunElevationDeg >= -32 && result.sunElevationDeg <= 85);
  }
});

test('wind direction follows the documented scene-axis convention', () => {
  const config = createInitialConfig();
  config.atmosphere.windSpeed = 10;
  config.atmosphere.updrafts = 0.5;

  config.atmosphere.windDirection = 0;
  const north = new AtmosphericModel().evaluate(config, 0).windVector;
  assert.ok(Math.abs(north[0]) < 1e-12);
  assert.ok(Math.abs(north[2] + 0.022) < 1e-12);

  config.atmosphere.windDirection = 90;
  const east = new AtmosphericModel().evaluate(config, 0).windVector;
  assert.ok(Math.abs(east[0] - 0.022) < 1e-12);
  assert.ok(Math.abs(east[2]) < 1e-12);

  assert.ok(Math.abs(north[1] - 0.006) < 1e-12);
});

test('meteorological outputs remain finite and within their declared visual bounds', () => {
  const config = createInitialConfig();
  const result = new AtmosphericModel().evaluate(config, 123.456);

  for (const value of [
    result.effectiveBaseKm,
    result.effectiveThicknessKm,
    result.effectiveDensity,
    result.effectiveCoverage,
    result.effectiveErosion,
    result.effectiveWarp,
    result.effectiveAnvil,
    result.effectiveWispy,
    result.effectiveRain,
    result.effectiveVirga,
    result.effectiveFog,
    result.lclAltitudeKm,
    result.lifecycleFactor,
    ...result.windVector,
    ...result.shearVector,
    ...result.primaryCellPosition,
    ...result.sunColor,
    ...result.skyZenithTint,
    ...result.skyHorizonTint,
  ]) {
    assert.ok(Number.isFinite(value), `expected finite value, received ${value}`);
  }

  assert.ok(result.effectiveBaseKm >= 0.55 && result.effectiveBaseKm <= 9.0);
  assert.ok(result.effectiveThicknessKm >= 0.35 && result.effectiveThicknessKm <= 8.2);
  assert.ok(result.effectiveDensity >= 0.2 && result.effectiveDensity <= 2.5);
  assert.ok(result.effectiveCoverage >= 0.08 && result.effectiveCoverage <= 0.95);
  assert.ok(result.effectiveRain >= 0 && result.effectiveRain <= 1);
  assert.ok(result.effectiveVirga >= 0 && result.effectiveVirga <= 1);
  assert.ok(result.effectiveFog >= 0 && result.effectiveFog <= 1);
});
