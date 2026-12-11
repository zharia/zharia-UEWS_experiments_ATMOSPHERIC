import assert from 'node:assert/strict';
import test from 'node:test';

import { AtmosphericModel } from '../../src/simulation/AtmosphericModel';
import { createInitialConfig, WEATHER_PRESETS } from '../../src/simulation/presets';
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


test('all shipped weather presets produce stable cloud-base estimates', () => {
  const expectedLclKm: Record<string, number> = {
    golden_horizon: 1.334,
    fair_cumulus: 1.555,
    supercell_anvil: 0.724,
    coastal_stratus: 0.628,
    high_cirrus: 2.306,
    mackerel_twilight: 1.613,
    midnight_tempest: 0.595,
    iridescent_art: 1.256,
  };

  for (const preset of Object.values(WEATHER_PRESETS)) {
    const config = {
      ...createInitialConfig(),
      simulationMode: preset.simulationMode,
      weatherPreset: preset.id,
      timeOfDay: preset.timeOfDay,
      solarAzimuth: preset.solarAzimuth,
      solarElevationOffset: preset.solarElevationOffset,
      atmosphere: { ...preset.atmosphere },
      sculpture: { ...preset.sculpture },
    };
    const derived = new AtmosphericModel().evaluate(config, 0);

    assert.ok(
      Math.abs(derived.lclAltitudeKm - expectedLclKm[preset.id]) < 0.006,
      `${preset.id}: unexpected LCL-inspired cloud-base estimate ${derived.lclAltitudeKm}`
    );
    assert.ok(Number.isFinite(derived.effectiveBaseKm));
    assert.ok(derived.effectiveBaseKm >= 0.55 && derived.effectiveBaseKm <= 9);
  }
});

test('cirrus preset retains its high-altitude morphology rather than following low-level LCL', () => {
  const preset = WEATHER_PRESETS.high_cirrus;
  const config = {
    ...createInitialConfig(),
    simulationMode: preset.simulationMode,
    weatherPreset: preset.id,
    atmosphere: { ...preset.atmosphere },
    sculpture: { ...preset.sculpture },
  };

  const derived = new AtmosphericModel().evaluate(config, 0);

  assert.ok(derived.lclAltitudeKm < 3);
  assert.equal(derived.effectiveBaseKm, 7.2);
});
