import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

import {
  generateAlocasia,
  generateCroton,
  generateFicusTree,
  generateMonstera,
  generatePalm,
  generateTropicalFern,
  generateBananaClump,
  generateBirdOfParadise,
  generateTreeFern,
  generateDwarfWillow,
  generateBilberry,
} from '../../src/engine/flora/floraGenerator';
import { buildSnowglobeFloraSystem } from '../../src/engine/flora/ecosystemDistribution';
import { createGeneratedTerrainField } from '../../src/engine/worldgen/generatedTerrainField';

const tropicalGenerators = [
  ['Ficus', generateFicusTree],
  ['Monstera', generateMonstera],
  ['Alocasia', generateAlocasia],
  ['Croton', generateCroton],
  ['Palm', generatePalm],
  ['tropical fern', generateTropicalFern],
  ['banana clump', generateBananaClump],
  ['bird of paradise', generateBirdOfParadise],
  ['tree fern', generateTreeFern],
  ['dwarf willow', generateDwarfWillow],
  ['bilberry', generateBilberry],
] as const;

test('tropical flora generators produce bounded indexed meshes with botanical attributes', () => {
  for (const [name, generate] of tropicalGenerators) {
    const geometry = generate(417);
    const position = geometry.getAttribute('position');
    const materialKind = geometry.getAttribute('aMatKind');
    assert.ok(position && position.count > 0, `${name} has vertices`);
    assert.ok(geometry.index && geometry.index.count > 0, `${name} has indexed surfaces`);
    assert.ok(materialKind && materialKind.count === position.count, `${name} exports semantic material IDs`);
    assert.ok(geometry.boundingSphere && Number.isFinite(geometry.boundingSphere.radius));
    geometry.dispose();
  }
});

test('tropical leaf surfaces are classified as deciduous foliage, not bark', () => {
  for (const generate of [generateMonstera, generateAlocasia, generateCroton, generatePalm, generateTropicalFern]) {
    const geometry = generate(991);
    const kinds = geometry.getAttribute('aMatKind').array as Float32Array;
    assert.ok(Array.from(kinds).some((kind) => kind === 1), 'leaf/frond surfaces use foliage material ID 1');
    geometry.dispose();
  }
});

test('Ficus geometry separates woody scaffold from broadleaf laminae', () => {
  const geometry = generateFicusTree(2026);
  const kinds = geometry.getAttribute('aMatKind').array as Float32Array;
  assert.ok(Array.from(kinds).some((kind) => kind === 0), 'trunk and branches use bark material ID 0');
  assert.ok(Array.from(kinds).some((kind) => kind === 1), 'leaves use deciduous foliage material ID 1');
  geometry.dispose();
});

test('biome selection builds mutually exclusive alpine and tropical flora batches', () => {
  const material = new THREE.ShaderMaterial();
  const alpineTerrain = createGeneratedTerrainField(73, 'alpine', 65);
  const tropicalTerrain = createGeneratedTerrainField(73, 'tropical_subtropical', 65);
  const alpine = buildSnowglobeFloraSystem(73, material, 'alpine', alpineTerrain);
  const tropical = buildSnowglobeFloraSystem(73, material, 'tropical_subtropical', tropicalTerrain);

  const alpineSpecies = new Set(alpine.batches.map((batch) => batch.species));
  const tropicalSpecies = new Set(tropical.batches.map((batch) => batch.species));
  const tropicalSet = new Set(['ficus', 'monstera', 'alocasia', 'croton', 'palm', 'tropical_fern', 'banana', 'bird_of_paradise', 'tree_fern']);
  const alpineSet = new Set(['birch', 'oak', 'spruce', 'pine', 'krummholz', 'fern', 'shrub', 'reed', 'grass', 'moss', 'lichen', 'alpine_rosette', 'dwarf_willow', 'bilberry']);

  assert.ok(alpine.totalInstances > 0);
  assert.ok(tropical.totalInstances > 0);
  assert.ok([...alpineSpecies].every((species) => alpineSet.has(species)));
  assert.ok([...tropicalSpecies].every((species) => tropicalSet.has(species)));
  assert.ok([...tropicalSpecies].some((species) => species === 'ficus' || species === 'palm'));
  assert.ok([...tropicalSpecies].some((species) => species === 'monstera' || species === 'alocasia' || species === 'croton' || species === 'tropical_fern'));
  assert.ok([...alpineSpecies].some((species) => species === 'dwarf_willow' || species === 'bilberry'));

  alpine.dispose();
  tropical.dispose();
  alpineTerrain.dispose();
  tropicalTerrain.dispose();
  material.dispose();
});
