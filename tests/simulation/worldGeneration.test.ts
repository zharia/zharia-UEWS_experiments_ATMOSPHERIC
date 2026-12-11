import assert from 'node:assert/strict';
import test from 'node:test';
import { collapseHabitatPatch, deriveHydrology, sampleHabitatAt } from '../../src/engine/worldgen/proceduralWorld';

test('priority flood fills a closed depression and routes it to an outlet', () => {
  const width = 7, height = 7;
  const elevations = new Float32Array(width * height).fill(10);
  for (let z = 1; z < height - 1; z++) for (let x = 1; x < width - 1; x++) elevations[z * width + x] = 2;
  elevations[3 * width + 3] = -4;
  const result = deriveHydrology(elevations, width, height, 1, 4);
  assert.equal(result.filledElevation[3 * width + 3], 10);
  assert.ok(result.downstream[3 * width + 3] >= 0);
  assert.ok(result.flowAccumulation.some((v) => v >= 4));
  assert.ok(result.river.some((v) => v === 1));
});

test('hydrology is deterministic, conserves contributing area and rejects invalid grids', () => {
  const width = 12, height = 9;
  const elevations = Float32Array.from({ length: width * height }, (_, i) => Math.sin(i * 0.17) * 3 + Math.cos(i * 0.071));
  const a = deriveHydrology(elevations, width, height, 0.5, 12);
  const b = deriveHydrology(elevations, width, height, 0.5, 12);
  assert.deepEqual(a.downstream, b.downstream);
  assert.deepEqual(a.filledElevation, b.filledElevation);
  assert.deepEqual(a.flowAccumulation, b.flowAccumulation);
  const outlets = Array.from(a.downstream).filter((v) => v < 0).length;
  const outletAccumulation = Array.from(a.downstream).reduce((sum, v, i) => sum + (v < 0 ? a.flowAccumulation[i] : 0), 0);
  assert.equal(outletAccumulation, width * height);
  assert.ok(outlets > 0);
  assert.throws(() => deriveHydrology(new Float32Array(4), 2, 2));
});


test('habitat collapse consumes the hydrology field and is deterministic', () => {
  const a = collapseHabitatPatch(481516, 9, 9, 'alpine', 0.55);
  const b = collapseHabitatPatch(481516, 9, 9, 'alpine', 0.55);
  assert.deepEqual(a, b);
  assert.equal(a.length, 81);
  assert.ok(a.every((cell) => Number.isFinite(cell.flowAccumulation) && cell.flowAccumulation >= 1));
  assert.ok(a.every((cell) => typeof cell.river === 'boolean'));
  assert.ok(a.some((cell) => cell.river));
});

test('habitat collapse rejects grids too small for boundary-outlet hydrology', () => {
  assert.throws(() => collapseHabitatPatch(1, 2, 8, 'alpine'));
  assert.throws(() => collapseHabitatPatch(1, 8, 8, 'alpine', 0));
});


test('world-space habitat sampling is stable, centred and bounded', () => {
  const width = 19;
  const cellSize = 0.55;
  const cells = collapseHabitatPatch(90210, width, width, 'alpine', cellSize);
  const centre = sampleHabitatAt(cells, width, width, cellSize, 0, 0);
  assert.ok(centre);
  assert.equal(centre, cells[9 * width + 9]);
  assert.equal(sampleHabitatAt(cells, width, width, cellSize, 4.95, 0), cells[9 * width + 18]);
  assert.equal(sampleHabitatAt(cells, width, width, cellSize, 5.01, 0), null);
  assert.equal(sampleHabitatAt(cells, width, width, cellSize, 0, -5.01), null);
  assert.throws(() => sampleHabitatAt(cells, width, width, 0, 0, 0, 0));
});

test('renderer-scale WFC patches collapse deterministically for both biomes', () => {
  for (const biome of ['alpine', 'tropical_subtropical'] as const) {
    const a = collapseHabitatPatch(173205, 19, 19, biome, 0.55);
    const b = collapseHabitatPatch(173205, 19, 19, biome, 0.55);
    assert.deepEqual(a.map((cell) => cell.tile), b.map((cell) => cell.tile));
    assert.equal(a.length, 361);
    assert.ok(a.every((cell) => ['water', 'wetland', 'riparian', 'forest', 'woodland', 'grassland', 'rock'].includes(cell.tile)));
  }
});
