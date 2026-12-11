import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGeneratedTerrainField } from '../../src/engine/worldgen/generatedTerrainField';
import { buildTerrainDepthProxyGeometry, generatedTerrainNormal } from '../../src/engine/flora/terrainHeight';

test('CPU terrain normals and depth proxy consume the generated heightfield', () => {
  const field = createGeneratedTerrainField(7319, 'alpine', 33, 5.02);
  try {
    const sample = field.sampleHeight(0, 0);
    assert.ok(Number.isFinite(sample));
    const normal = generatedTerrainNormal(field, 0.73, -1.12);
    assert.equal(normal.length, 3);
    assert.ok(normal.every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-6);
    const geometry = buildTerrainDepthProxyGeometry(8, 16, 4.92, field);
    try {
      const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
      assert.equal(positions.getY(0), Math.max(0, sample));
      assert.ok(positions.array.every(Number.isFinite));
    } finally { geometry.dispose(); }
  } finally { field.dispose(); }
});

test('generated terrain remains deterministic across renderer consumers', () => {
  const a = createGeneratedTerrainField(991, 'tropical_subtropical', 17, 5.02);
  const b = createGeneratedTerrainField(991, 'tropical_subtropical', 17, 5.02);
  try {
    assert.deepEqual(a.heights, b.heights);
    for (const [x, z] of [[0, 0], [1.25, -2.5], [-4.1, 0.8]] as const) {
      assert.equal(a.sampleHeight(x, z), b.sampleHeight(x, z));
    }
  } finally { a.dispose(); b.dispose(); }
});
