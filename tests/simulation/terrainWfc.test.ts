import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesizeTerrainWfc } from '../../src/engine/worldgen/terrainWfc';

test('slope-pattern WFC produces finite, non-flat alpine and tropical heightfields', () => {
  for (const biome of ['alpine', 'tropical_subtropical'] as const) {
    const heights = synthesizeTerrainWfc(314159, biome, 17);
    assert.equal(heights.length, 17 * 17);
    assert.ok(Array.from(heights).every((value) => Number.isFinite(value) && value >= 0.025 && value <= 0.98));
    const range = Math.max(...heights) - Math.min(...heights);
    assert.ok(range > 0.5, biome + ' WFC terrain must contain substantial relief; got ' + range);
    const slopes: number[] = [];
    for (let y = 1; y < 16; y++) {
      for (let x = 1; x < 16; x++) {
        const i = y * 17 + x;
        const dx = (heights[i + 1] - heights[i - 1]) * 0.5;
        const dz = (heights[i + 17] - heights[i - 17]) * 0.5;
        slopes.push(Math.hypot(dx, dz));
      }
    }
    assert.ok(slopes.some((slope) => slope > 0.025), biome + ' WFC terrain must contain non-flat landforms');
    const minimumSlope = Math.min(...slopes);
    const maximumSlope = Math.max(...slopes);
    assert.ok(minimumSlope < maximumSlope * 0.45, biome + ' WFC terrain must retain lower-gradient landforms relative to its steepest terrain');
  }
});

test('slope-pattern WFC is deterministic for a seed and varies between seeds', () => {
  const a = synthesizeTerrainWfc(90210, 'alpine', 13);
  const b = synthesizeTerrainWfc(90210, 'alpine', 13);
  const c = synthesizeTerrainWfc(90211, 'alpine', 13);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});
