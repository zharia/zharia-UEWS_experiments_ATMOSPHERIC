import assert from 'node:assert/strict';
import test from 'node:test';
import { createGeneratedTerrainField } from '../../src/engine/worldgen/generatedTerrainField';

test('generated terrain field is deterministic and samples its exact lattice values', () => {
  const a = createGeneratedTerrainField(9127, 'alpine', 33, 4);
  const b = createGeneratedTerrainField(9127, 'alpine', 33, 4);
  assert.deepEqual(a.heights, b.heights);
  assert.equal(a.sampleHeight(-4, -4), a.heights[0]);
  assert.equal(a.sampleHeight(4, 4), a.heights[a.heights.length - 1]);
  assert.ok(Array.from(a.heights).every(Number.isFinite));
  a.dispose();
  b.dispose();
});

test('generated terrain separates biome and seed domains and validates dimensions', () => {
  const alpine = createGeneratedTerrainField(77, 'alpine', 17, 3);
  const tropical = createGeneratedTerrainField(77, 'tropical_subtropical', 17, 3);
  assert.notDeepEqual(alpine.heights, tropical.heights);
  assert.throws(() => createGeneratedTerrainField(1, 'alpine', 2));
  assert.throws(() => createGeneratedTerrainField(1, 'alpine', 17, 0));
  alpine.dispose();
  tropical.dispose();
});
