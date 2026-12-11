import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesizeTerrainWfc } from '../../src/engine/worldgen/terrainWfc';
import { TERRAIN_EXEMPLARS } from '../../src/engine/worldgen/terrainExemplarAtlas.generated';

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


test('coarse-to-fine WFC preserves regional structure above local detail', () => {
  const size = 17;
  const heights = synthesizeTerrainWfc(20261212, 'alpine', size);
  const regionalMeans: number[] = [];
  const residuals: number[] = [];
  const block = 2;
  for (let by = 0; by < 8; by++) {
    for (let bx = 0; bx < 8; bx++) {
      let sum = 0;
      for (let y = 0; y < block; y++) {
        for (let x = 0; x < block; x++) sum += heights[(by * block + y) * size + bx * block + x];
      }
      regionalMeans.push(sum / (block * block));
    }
  }
  for (let by = 0; by < 8; by++) {
    for (let bx = 0; bx < 8; bx++) {
      const mean = regionalMeans[by * 8 + bx];
      for (let y = 0; y < block; y++) {
        for (let x = 0; x < block; x++) {
          const delta = heights[(by * block + y) * size + bx * block + x] - mean;
          residuals.push(delta * delta);
        }
      }
    }
  }
  const regionalMean = regionalMeans.reduce((sum, value) => sum + value, 0) / regionalMeans.length;
  const regionalVariance = regionalMeans.reduce((sum, value) => sum + (value - regionalMean) ** 2, 0) / regionalMeans.length;
  const localVariance = residuals.reduce((sum, value) => sum + value, 0) / residuals.length;
  assert.ok(regionalVariance > localVariance * 1.5,
    'regional relief must dominate subordinate local detail; regional=' + regionalVariance + ', local=' + localVariance);
});


test('measured SRTM atlas contains valid exemplars for both terrain biomes', () => {
  assert.equal(TERRAIN_EXEMPLARS.length, 6);
  for (const biome of ['alpine', 'tropical_subtropical'] as const) {
    const group = TERRAIN_EXEMPLARS.filter((exemplar) => exemplar.biome === biome);
    assert.ok(group.length >= 2);
    assert.equal(new Set(group.map((exemplar) => exemplar.normalisationLowMeters)).size, 1);
    assert.equal(new Set(group.map((exemplar) => exemplar.normalisationHighMeters)).size, 1);
  }
  assert.ok(TERRAIN_EXEMPLARS.find((exemplar) => exemplar.name === 'Tropical Andes')?.source.includes('S13W072'));
  for (const exemplar of TERRAIN_EXEMPLARS) {
    assert.equal(exemplar.width, 65);
    assert.equal(exemplar.height, 65);
    assert.ok(Number.isFinite(exemplar.latitude));
    assert.ok(exemplar.normalisationLowMeters >= 0);
    assert.ok(exemplar.normalisationHighMeters > exemplar.normalisationLowMeters);
    assert.equal(exemplar.elevations.length, exemplar.width * exemplar.height);
    assert.ok(exemplar.elevations.every((value) => Number.isFinite(value) && value >= 0 && value <= 1));
    assert.ok(exemplar.source.includes('SRTM 1 arc-second HGT'));
  }
});

test('alpine and tropical terrain use distinct measured exemplar vocabularies', () => {
  const alpine = synthesizeTerrainWfc(314159, 'alpine', 13);
  const tropical = synthesizeTerrainWfc(314159, 'tropical_subtropical', 13);
  let difference = 0;
  for (let i = 0; i < alpine.length; i++) difference += Math.abs(alpine[i] - tropical[i]);
  const meanDifference = difference / alpine.length;
  assert.ok(meanDifference > 0.04, 'biome-specific terrain fields should differ materially; mean absolute difference=' + meanDifference);
});
