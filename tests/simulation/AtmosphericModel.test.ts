import assert from 'node:assert/strict';
import test from 'node:test';

import { AtmosphericModel } from '../../src/simulation/AtmosphericModel';
import { estimateWetBulbTemperature, partitionPrecipitation } from '../../src/simulation/precipitationPhase';
import { createInitialConfig, MORPHOLOGY_PROFILES, WEATHER_PRESETS } from '../../src/simulation/presets';
import { validateSerializedScene } from '../../src/simulation/sceneValidation';
import { advanceSimulationClock } from '../../src/simulation/clock';
import { interpolateWeatherConfig } from '../../src/simulation/weatherTransition';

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


function makeScene() {
  return {
    version: 1,
    timestamp: '2026-12-11T12:00:00.000Z',
    simTime: 125.5,
    camera: {
      position: [0, 1.15, 5.2],
      target: [0, 2.2, -5],
      fov: 54,
    },
    config: createInitialConfig(),
  };
}

test('valid scene snapshots pass validation and are returned as a fresh camera structure', () => {
  const source = makeScene();
  const result = validateSerializedScene(source);

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.scene.config, source.config);
  assert.deepEqual(result.scene.camera.position, source.camera.position);
  assert.notEqual(result.scene.camera.position, source.camera.position);
});

test('scene validation rejects malformed config without accepting partial state', () => {
  const invalidCases: Array<(scene: ReturnType<typeof makeScene>) => void> = [
    (scene) => { scene.config.atmosphere.humidity = Number.NaN; },
    (scene) => { scene.config.atmosphere.windSpeed = 900; },
    (scene) => { scene.config.sculpture.morphology = 'towering' as unknown as typeof scene.config.sculpture.morphology; },
    (scene) => { scene.config.rendering.noiseOctaves = 1; },
    (scene) => { scene.config.paused = 'false' as unknown as boolean; },
  ];

  for (const mutate of invalidCases) {
    const scene = makeScene();
    mutate(scene);
    const result = validateSerializedScene(scene);
    assert.equal(result.ok, false);
  }
});

test('scene validation rejects invalid time, camera vectors, FOV and timestamps', () => {
  const invalidCases: Array<(scene: ReturnType<typeof makeScene>) => void> = [
    (scene) => { scene.simTime = Number.POSITIVE_INFINITY; },
    (scene) => { scene.simTime = -1; },
    (scene) => { scene.camera.position = [0, Number.NaN, 1]; },
    (scene) => { scene.camera.target = [0, 1] as unknown as [number, number, number]; },
    (scene) => { scene.camera.fov = 180; },
    (scene) => { scene.timestamp = 'not-a-date'; },
  ];

  for (const mutate of invalidCases) {
    const scene = makeScene();
    mutate(scene);
    assert.equal(validateSerializedScene(scene).ok, false);
  }
});


test('simulation clock remains frozen while paused and resumes without wall-time catch-up', () => {
  const pausedTime = advanceSimulationClock(12.5, 0.08, 1, true);
  assert.equal(pausedTime, 12.5);

  const resumedTime = advanceSimulationClock(pausedTime, 0.016, 2, false);
  assert.ok(Math.abs(resumedTime - 12.532) < 1e-12);

  assert.equal(advanceSimulationClock(resumedTime, 0.08, 0, false), resumedTime);
});

test('simulation clock scales elapsed time rather than frame count', () => {
  const oneStep = advanceSimulationClock(0, 0.1, 1.5, false);
  const twoSteps = advanceSimulationClock(
    advanceSimulationClock(0, 0.04, 1.5, false),
    0.06,
    1.5,
    false
  );
  assert.ok(Math.abs(oneStep - twoSteps) < 1e-12);
});


test('every shipped weather preset satisfies the scene snapshot schema', () => {
  for (const preset of Object.values(WEATHER_PRESETS)) {
    const config = createInitialConfig();
    config.weatherPreset = preset.id;
    config.simulationMode = preset.simulationMode;
    config.timeOfDay = preset.timeOfDay;
    config.solarAzimuth = preset.solarAzimuth;
    config.solarElevationOffset = preset.solarElevationOffset;
    config.atmosphere = { ...preset.atmosphere };
    config.sculpture = { ...preset.sculpture };

    const scene = makeScene();
    scene.config = config;
    const result = validateSerializedScene(scene);
    assert.equal(result.ok, true, `preset ${preset.id} should be importable`);
  }
});

test('validated snapshot configuration is detached from the untrusted input object', () => {
  const source = makeScene();
  const result = validateSerializedScene(source);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.notEqual(result.scene.config, source.config);
  assert.notEqual(result.scene.config.atmosphere, source.config.atmosphere);
  assert.notEqual(result.scene.config.sculpture, source.config.sculpture);
  assert.notEqual(result.scene.config.rendering, source.config.rendering);

  result.scene.config.atmosphere.humidity = 20;
  assert.notEqual(source.config.atmosphere.humidity, 20);
});


test('meteorological cloud mass and erosion respond coherently to the shared lifecycle signal', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  const model = new AtmosphericModel();
  const samples = Array.from({ length: 120 }, (_, index) =>
    model.evaluate(config, index * 3.7)
  );

  const densityPerLifecycle = samples.map(
    (sample) => sample.effectiveDensity / sample.lifecycleFactor
  );
  const waveFromLifecycle = samples.map(
    (sample) => (sample.lifecycleFactor - 0.86) / 0.28
  );
  const erosionPerLifecycle = samples.map((sample, index) =>
    sample.effectiveErosion / (1.08 - 0.16 * waveFromLifecycle[index])
  );

  assert.ok(Math.max(...densityPerLifecycle) - Math.min(...densityPerLifecycle) < 1e-10);
  assert.ok(Math.max(...erosionPerLifecycle) - Math.min(...erosionPerLifecycle) < 1e-10);

  const minPhase = samples.reduce((a, b) => a.lifecycleFactor < b.lifecycleFactor ? a : b);
  const maxPhase = samples.reduce((a, b) => a.lifecycleFactor > b.lifecycleFactor ? a : b);
  assert.ok(maxPhase.effectiveDensity > minPhase.effectiveDensity);
  assert.ok(maxPhase.effectiveErosion < minPhase.effectiveErosion);
  assert.ok(maxPhase.effectiveThicknessKm > minPhase.effectiveThicknessKm);
  assert.ok(maxPhase.effectiveCoverage > minPhase.effectiveCoverage);
});


test('precipitation and fog evolve smoothly over simulation time without becoming random', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.atmosphere.precipitation = 0.82;
  config.atmosphere.humidity = 92;
  config.atmosphere.fogDensity = 0.7;
  config.sculpture.morphology = 'cumulonimbus';
  const model = new AtmosphericModel();
  const samples = Array.from({ length: 240 }, (_, index) =>
    model.evaluate(config, index * 2.5)
  );
  const repeated = model.evaluate(config, 137.5);
  const repeatedAgain = model.evaluate(config, 137.5);

  assert.deepEqual(repeatedAgain, repeated);
  assert.ok(Math.max(...samples.map((sample) => sample.effectiveRain))
    - Math.min(...samples.map((sample) => sample.effectiveRain)) > 0.18);
  assert.ok(Math.max(...samples.map((sample) => sample.effectiveFog))
    - Math.min(...samples.map((sample) => sample.effectiveFog)) > 0.12);
  assert.ok(samples.every((sample) =>
    sample.effectiveRain >= 0 && sample.effectiveRain <= 1 &&
    sample.effectiveVirga >= 0 && sample.effectiveVirga <= 1 &&
    sample.effectiveFog >= 0 && sample.effectiveFog <= 1
  ));
});

test('primary Snowglobe storm cell travels with the prevailing wind and rises through growth', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.atmosphere.windSpeed = 20;
  config.atmosphere.windDirection = 90;
  const model = new AtmosphericModel();
  const samples = Array.from({ length: 80 }, (_, index) =>
    model.evaluate(config, index * 2)
  );
  const xRange = Math.max(...samples.map((sample) => sample.primaryCellPosition[0]))
    - Math.min(...samples.map((sample) => sample.primaryCellPosition[0]));
  const yRange = Math.max(...samples.map((sample) => sample.primaryCellPosition[1]))
    - Math.min(...samples.map((sample) => sample.primaryCellPosition[1]));

  assert.ok(xRange > 0.8);
  assert.ok(yRange > 0.2);
});

test('all six cloud morphologies provide bounded and distinct cellular scales', () => {
  const profiles = Object.values(MORPHOLOGY_PROFILES);
  const scales = profiles.map((profile) => profile.cellularScale);

  assert.equal(profiles.length, 6);
  assert.ok(scales.every((scale) => Number.isFinite(scale) && scale >= 0.5 && scale <= 2.5));
  assert.equal(new Set(scales).size, profiles.length);
  assert.ok(MORPHOLOGY_PROFILES.altocumulus.cellularScale > MORPHOLOGY_PROFILES.stratus.cellularScale);
  assert.ok(MORPHOLOGY_PROFILES.cirrus.cellularScale > MORPHOLOGY_PROFILES.cumulus.cellularScale);
});


test('virga remains zero when precipitation is absent, including cumulonimbus', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.sculpture.morphology = 'cumulonimbus';
  config.atmosphere.precipitation = 0;

  const result = new AtmosphericModel().evaluate(config, 42);
  assert.equal(result.effectiveRain, 0);
  assert.equal(result.effectiveVirga, 0);
});

test('fog response increases with humidity while remaining bounded', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.atmosphere.fogDensity = 0.7;
  config.atmosphere.windSpeed = 0;

  config.atmosphere.humidity = 25;
  const dry = new AtmosphericModel().evaluate(config, 42);

  config.atmosphere.humidity = 95;
  const humid = new AtmosphericModel().evaluate(config, 42);

  assert.ok(humid.effectiveFog > dry.effectiveFog);
  assert.ok(dry.effectiveFog >= 0 && dry.effectiveFog <= 1);
  assert.ok(humid.effectiveFog >= 0 && humid.effectiveFog <= 1);
});

test('calm wind strengthens humidity-coupled fog relative to strong wind', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.atmosphere.fogDensity = 0.7;
  config.atmosphere.humidity = 95;

  config.atmosphere.windSpeed = 0;
  const calm = new AtmosphericModel().evaluate(config, 42);

  config.atmosphere.windSpeed = 35;
  const windy = new AtmosphericModel().evaluate(config, 42);

  assert.ok(calm.effectiveFog > windy.effectiveFog);
  assert.ok(windy.effectiveFog >= 0 && windy.effectiveFog <= 1);
  assert.ok(calm.effectiveFog >= 0 && calm.effectiveFog <= 1);
});

test('zero configured fog remains zero in meteorological mode', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.atmosphere.fogDensity = 0;
  config.atmosphere.humidity = 100;
  config.atmosphere.windSpeed = 0;

  assert.equal(new AtmosphericModel().evaluate(config, 42).effectiveFog, 0);
});


test('dry sub-cloud air favours virga while humid air permits more surface rain', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.sculpture.morphology = 'cumulus';
  config.atmosphere.precipitation = 0.8;
  config.atmosphere.temperature = 28;
  config.atmosphere.humidity = 20;
  const dry = new AtmosphericModel().evaluate(config, 42);

  config.atmosphere.humidity = 90;
  const humid = new AtmosphericModel().evaluate(config, 42);

  assert.ok(dry.effectiveVirga > humid.effectiveVirga);
  assert.ok(dry.effectiveRain < humid.effectiveRain);
  assert.ok(dry.effectiveVirga >= 0 && dry.effectiveVirga <= 1);
  assert.ok(humid.effectiveVirga >= 0 && humid.effectiveVirga <= 1);
});


test('preset weather interpolation blends continuous controls but adopts target discrete choices', () => {
  const from = createInitialConfig();
  const to = createInitialConfig();
  from.atmosphere.humidity = 20;
  to.atmosphere.humidity = 80;
  from.sculpture.density = 0.5;
  to.sculpture.density = 1.5;
  from.sculpture.morphology = 'stratus';
  to.sculpture.morphology = 'cumulonimbus';
  from.simulationMode = 'artistic';
  to.simulationMode = 'meteorological';

  const middle = interpolateWeatherConfig(from, to, 0.5);
  assert.equal(middle.atmosphere.humidity, 50);
  assert.equal(middle.sculpture.density, 1);
  assert.equal(middle.sculpture.morphology, 'cumulonimbus');
  assert.equal(middle.simulationMode, 'meteorological');
});

test('preset weather interpolation follows the short path across cyclic angles and time', () => {
  const from = createInitialConfig();
  const to = createInitialConfig();
  from.timeOfDay = 23;
  to.timeOfDay = 1;
  from.solarAzimuth = 350;
  to.solarAzimuth = 10;
  from.atmosphere.windDirection = 350;
  to.atmosphere.windDirection = 10;

  const middle = interpolateWeatherConfig(from, to, 0.5);
  assert.ok(Math.min(middle.timeOfDay, 24 - middle.timeOfDay) < 1e-10);
  assert.ok(Math.min(middle.solarAzimuth, 360 - middle.solarAzimuth) < 1e-10);
  assert.ok(Math.min(middle.atmosphere.windDirection, 360 - middle.atmosphere.windDirection) < 1e-10);
});

test('preset weather interpolation clamps progress and does not mutate either endpoint', () => {
  const from = createInitialConfig();
  const to = createInitialConfig();
  from.atmosphere.temperature = -5;
  to.atmosphere.temperature = 35;
  const fromBefore = structuredClone(from);
  const toBefore = structuredClone(to);

  assert.equal(interpolateWeatherConfig(from, to, -1).atmosphere.temperature, -5);
  assert.equal(interpolateWeatherConfig(from, to, 2).atmosphere.temperature, 35);
  assert.deepEqual(from, fromBefore);
  assert.deepEqual(to, toBefore);
});


test('lightning event timing follows the selected preset during a visual transition', () => {
  const target = createInitialConfig();
  target.sculpture.morphology = 'cumulonimbus';
  target.atmosphere.instability = 1;
  target.atmosphere.precipitation = 1;

  const visualFrom = createInitialConfig();
  visualFrom.sculpture.morphology = 'stratus';
  visualFrom.atmosphere.instability = 0;
  visualFrom.atmosphere.precipitation = 0;
  const visualBlend = interpolateWeatherConfig(visualFrom, target, 0.5);

  let flashTime = -1;
  let targetFlash = new AtmosphericModel().evaluate(target, 0).lightning;
  for (let time = 0; time < 30; time += 0.01) {
    const candidate = new AtmosphericModel().evaluate(target, time).lightning;
    if (candidate.active) {
      flashTime = time;
      targetFlash = candidate;
      break;
    }
  }

  assert.ok(flashTime >= 0, 'expected deterministic storm preset to produce a flash');
  const blendedResult = new AtmosphericModel().evaluate(visualBlend, flashTime, target);
  assert.equal(blendedResult.lightning.active, true);
  assert.equal(blendedResult.lightning.boltSeed, targetFlash.boltSeed);
  assert.equal(blendedResult.lightning.intensity, targetFlash.intensity);
  assert.equal(blendedResult.lightning.age, targetFlash.age);
});

test('wet-bulb precipitation partition shifts continuously from snow through sleet to rain', () => {
  const cold = partitionPrecipitation(0.8, -8, 90);
  const nearFreezing = partitionPrecipitation(0.8, 1, 90);
  const warm = partitionPrecipitation(0.8, 18, 60);

  assert.ok(cold.snow > cold.sleet && cold.snow > cold.rain);
  assert.ok(nearFreezing.sleet > 0);
  assert.ok(warm.rain > warm.snow && warm.rain > warm.sleet);
  for (const phase of [cold, nearFreezing, warm]) {
    assert.ok(Math.abs(phase.rain + phase.sleet + phase.snow - 0.8) < 1e-10);
    assert.ok([phase.rain, phase.sleet, phase.snow].every(v => v >= 0 && v <= 0.8));
  }
});

test('wet-bulb estimate and precipitation phases remain finite at input boundaries', () => {
  for (const temperature of [-100, -20, 0, 42, 100, Number.NaN]) {
    for (const humidity of [-10, 5, 50, 99, 120, Number.NaN]) {
      assert.ok(Number.isFinite(estimateWetBulbTemperature(temperature, humidity)));
      const phase = partitionPrecipitation(0.7, temperature, humidity);
      assert.ok(Number.isFinite(phase.rain + phase.sleet + phase.snow));
    }
  }
  const dry = partitionPrecipitation(0, -10, 90);
  assert.deepEqual([dry.rain, dry.sleet, dry.snow], [0, 0, 0]);
});

test('meteorological model exposes distinct snow and mixed precipitation channels', () => {
  const config = createInitialConfig();
  config.simulationMode = 'meteorological';
  config.atmosphere.precipitation = 0.9;
  config.atmosphere.humidity = 95;
  config.atmosphere.temperature = -8;
  const cold = new AtmosphericModel().evaluate(config, 42);
  assert.ok(cold.effectiveSnow > cold.effectiveRain);
  assert.ok(cold.effectiveSleet < 1e-6, 'trace mixed-phase residue should be visually negligible in deep cold');

  config.atmosphere.temperature = 1;
  const mixed = new AtmosphericModel().evaluate(config, 42);
  assert.ok(mixed.effectiveSleet > 0);
});
