import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collapseHabitatPatch,
  fractalNoise2D,
  ridgedFractal2D,
  sampleProceduralTerrain,
} from '../../src/engine/worldgen/proceduralWorld';

test('fractal fields are deterministic, bounded and seed-sensitive', () => {
  const a = fractalNoise2D(2.31, -4.8, 1234);
  assert.equal(a, fractalNoise2D(2.31, -4.8, 1234));
  assert.notEqual(a, fractalNoise2D(2.31, -4.8, 1235));
  const ridge = ridgedFractal2D(1.2, 3.4, 99);
  assert.ok(ridge >= 0 && ridge <= 1);
});

test('terrain fields are finite, bounded and biome-distinct', () => {
  for (const biome of ['alpine', 'tropical_subtropical'] as const) {
    for (let z = -5; z <= 5; z += 0.5) {
      for (let x = -5; x <= 5; x += 0.5) {
        const s = sampleProceduralTerrain(x, z, 2026, biome);
        for (const v of [s.elevation, s.slope, s.moisture, s.drainage, s.temperature]) {
          assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
        }
      }
    }
  }
  const alpine = sampleProceduralTerrain(1.1, 2.2, 2026, 'alpine');
  const tropical = sampleProceduralTerrain(1.1, 2.2, 2026, 'tropical_subtropical');
  assert.notEqual(alpine.elevation, tropical.elevation);
});

test('WFC habitat collapse is deterministic and yields a complete assignment', () => {
  const a = collapseHabitatPatch(414, 18, 14, 'tropical_subtropical');
  const b = collapseHabitatPatch(414, 18, 14, 'tropical_subtropical');
  assert.deepEqual(a, b);
  assert.equal(a.length, 252);
  assert.ok(a.every((cell) => ['water', 'wetland', 'riparian', 'forest', 'woodland', 'grassland', 'rock'].includes(cell.tile)));
});

test('WFC assignments obey adjacency compatibility', () => {
  const cells = collapseHabitatPatch(77, 12, 10, 'alpine');
  const allowed: Record<string, string[]> = {
    water: ['water', 'wetland', 'riparian'],
    wetland: ['water', 'wetland', 'riparian', 'grassland'],
    riparian: ['water', 'wetland', 'riparian', 'forest', 'woodland', 'grassland'],
    forest: ['riparian', 'forest', 'woodland', 'grassland'],
    woodland: ['riparian', 'forest', 'woodland', 'grassland', 'rock'],
    grassland: ['wetland', 'riparian', 'forest', 'woodland', 'grassland', 'rock'],
    rock: ['woodland', 'grassland', 'rock'],
  };
  for (let z = 0; z < 10; z++) {
    for (let x = 0; x < 12; x++) {
      const here = cells[z * 12 + x].tile;
      for (const n of [x + 1 < 12 ? cells[z * 12 + x + 1] : null, z + 1 < 10 ? cells[(z + 1) * 12 + x] : null]) {
        if (n) assert.ok(allowed[here].includes(n.tile), `${here} cannot neighbour ${n.tile}`);
      }
    }
  }
});
