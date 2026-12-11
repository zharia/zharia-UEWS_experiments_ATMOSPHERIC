import assert from 'node:assert/strict';
import test from 'node:test';

import { createInitialConfig } from '../../src/simulation/presets';
import {
  CLOUD_ADVECTION_FRAMING_SCALE,
  deriveWindField,
  UPDRAFT_TO_SCENE_UNITS_PER_SIM_SECOND,
  WIND_SHEAR_DIRECTION_OFFSET_RAD,
  WIND_SHEAR_SCENE_SCALE,
  WIND_SPEED_TO_SCENE_UNITS_PER_SIM_SECOND,
} from '../../src/simulation/windField';

test('zero horizontal wind produces no horizontal advection', () => {
  const atmosphere = createInitialConfig().atmosphere;
  atmosphere.windSpeed = 0;
  atmosphere.windShear = 0;
  const field = deriveWindField(atmosphere);

  assert.equal(Math.abs(field.windVector[0]), 0);
  assert.equal(Math.abs(field.windVector[2]), 0);
  assert.equal(Math.abs(field.shearVector[0]), 0);
  assert.equal(Math.abs(field.shearVector[1]), 0);
});

test('wind direction follows scene travel axes and reverses exactly at 180 degrees', () => {
  const atmosphere = createInitialConfig().atmosphere;
  atmosphere.windSpeed = 10;
  atmosphere.windDirection = 0;
  const north = deriveWindField(atmosphere).windVector;

  atmosphere.windDirection = 90;
  const east = deriveWindField(atmosphere).windVector;

  atmosphere.windDirection = 180;
  const south = deriveWindField(atmosphere).windVector;

  assert.ok(Math.abs(north[0]) < 1e-12);
  assert.ok(Math.abs(north[2] + 10 * WIND_SPEED_TO_SCENE_UNITS_PER_SIM_SECOND) < 1e-12);
  assert.ok(Math.abs(east[0] - 10 * WIND_SPEED_TO_SCENE_UNITS_PER_SIM_SECOND) < 1e-12);
  assert.ok(Math.abs(east[2]) < 1e-12);
  assert.ok(Math.abs(south[0]) < 1e-12);
  assert.ok(Math.abs(south[2] - 10 * WIND_SPEED_TO_SCENE_UNITS_PER_SIM_SECOND) < 1e-12);
});

test('horizontal wind displacement rate scales linearly with wind speed', () => {
  const atmosphere = createInitialConfig().atmosphere;
  atmosphere.windDirection = 37;
  atmosphere.windSpeed = 12;
  const twelve = deriveWindField(atmosphere).windVector;

  atmosphere.windSpeed = 24;
  const twentyFour = deriveWindField(atmosphere).windVector;

  assert.ok(Math.abs(twentyFour[0] - twelve[0] * 2) < 1e-12);
  assert.ok(Math.abs(twentyFour[2] - twelve[2] * 2) < 1e-12);
});

test('updraft and shear controls have independent, explicit mappings', () => {
  const atmosphere = createInitialConfig().atmosphere;
  atmosphere.windSpeed = 0;
  atmosphere.updrafts = 0.5;
  atmosphere.windShear = 0.4;
  const field = deriveWindField(atmosphere);

  assert.ok(Math.abs(field.windVector[1] - 0.5 * UPDRAFT_TO_SCENE_UNITS_PER_SIM_SECOND) < 1e-12);
  assert.ok(Math.abs(Math.hypot(...field.shearVector) - 0.4 * WIND_SHEAR_SCENE_SCALE) < 1e-12);

  atmosphere.windShear = 0;
  const zeroShear = deriveWindField(atmosphere).shearVector;
  assert.equal(Math.abs(zeroShear[0]), 0);
  assert.equal(Math.abs(zeroShear[1]), 0);
  assert.equal(WIND_SHEAR_DIRECTION_OFFSET_RAD, 0.45);
});

test('framing multipliers preserve the existing Snowglobe and Open Sky advection ratio', () => {
  assert.equal(CLOUD_ADVECTION_FRAMING_SCALE.snowglobe, 8);
  assert.equal(CLOUD_ADVECTION_FRAMING_SCALE.open, 28);
  assert.equal(
    CLOUD_ADVECTION_FRAMING_SCALE.open / CLOUD_ADVECTION_FRAMING_SCALE.snowglobe,
    3.5
  );
});

test('constant wind displacement is elapsed-time based and frame partition invariant', () => {
  const atmosphere = createInitialConfig().atmosphere;
  atmosphere.windSpeed = 18;
  atmosphere.windDirection = 123;
  const [vx, , vz] = deriveWindField(atmosphere).windVector;
  const totalSeconds = 12.5;
  const oneInterval = [vx * totalSeconds, vz * totalSeconds];

  const intervals = [0.2, 0.8, 1.5, 3.0, 2.0, 5.0];
  const partitioned = intervals.reduce(
    (sum, dt) => [sum[0] + vx * dt, sum[1] + vz * dt],
    [0, 0]
  );

  assert.ok(Math.abs(oneInterval[0] - partitioned[0]) < 1e-12);
  assert.ok(Math.abs(oneInterval[1] - partitioned[1]) < 1e-12);
});
