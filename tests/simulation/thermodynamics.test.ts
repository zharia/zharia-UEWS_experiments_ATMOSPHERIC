import assert from 'node:assert/strict';
import test from 'node:test';

import { AtmosphericModel } from '../../src/simulation/AtmosphericModel';
import { createInitialConfig } from '../../src/simulation/presets';
import { estimateCloudBase } from '../../src/simulation/thermodynamics';

test('Magnus dewpoint estimate matches a representative reference condition', () => {
  const result = estimateCloudBase(20, 50);

  assert.ok(Math.abs(result.dewpointC - 9.26) < 0.15);
  assert.ok(Math.abs(result.dewpointDepressionC - 10.74) < 0.15);
  assert.ok(Math.abs(result.lclAltitudeKm - 1.7925) < 0.02);
});

test('saturation places dewpoint at air temperature and cloud base at its visual datum', () => {
  const result = estimateCloudBase(18, 100);

  assert.ok(Math.abs(result.dewpointC - 18) < 1e-10);
  assert.ok(result.dewpointDepressionC < 1e-10);
  assert.equal(result.lclAltitudeKm, 0.45);
});

test('higher relative humidity lowers or preserves the estimated cloud base', () => {
  const dry = estimateCloudBase(22, 35);
  const moist = estimateCloudBase(22, 75);
  const saturated = estimateCloudBase(22, 100);

  assert.ok(dry.lclAltitudeKm > moist.lclAltitudeKm);
  assert.ok(moist.lclAltitudeKm > saturated.lclAltitudeKm);
});

test('dewpoint depression and cloud base respond to air temperature', () => {
  const cool = estimateCloudBase(5, 50);
  const warm = estimateCloudBase(30, 50);

  assert.notEqual(cool.dewpointC, warm.dewpointC);
  assert.notEqual(cool.lclAltitudeKm, warm.lclAltitudeKm);
});

test('input boundaries and non-finite values produce finite bounded estimates', () => {
  for (const [temperature, humidity] of [
    [-20, 10],
    [42, 100],
    [-100, -1],
    [100, 200],
    [Number.NaN, Number.NaN],
    [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
  ]) {
    const result = estimateCloudBase(temperature, humidity);
    assert.ok(Number.isFinite(result.dewpointC));
    assert.ok(Number.isFinite(result.dewpointDepressionC));
    assert.ok(Number.isFinite(result.lclAltitudeKm));
    assert.ok(result.lclAltitudeKm >= 0.45 && result.lclAltitudeKm <= 4.8);
    assert.ok(result.dewpointDepressionC >= 0);
  }
});

test('meteorological model cloud base now depends on both temperature and humidity', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.atmosphere.temperature = 8;
  config.atmosphere.humidity = 55;
  const cool = new AtmosphericModel().evaluate(config, 0).lclAltitudeKm;

  config.atmosphere.temperature = 32;
  const warm = new AtmosphericModel().evaluate(config, 0).lclAltitudeKm;

  assert.notEqual(cool, warm);
});
