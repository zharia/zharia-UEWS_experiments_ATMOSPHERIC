import * as THREE from 'three';
import type { WorldBiome } from './proceduralWorld';
import { synthesizeTerrainWfc } from './terrainWfc';

export interface GeneratedTerrainField {
  readonly seed: number;
  readonly biome: WorldBiome;
  readonly resolution: number;
  readonly extent: number;
  /** World-space height samples, row-major from -extent to +extent. */
  readonly heights: Float32Array;
  readonly texture: THREE.DataTexture;
  sampleHeight(x: number, z: number): number;
  dispose(): void;
}

const TERRAIN_BASE = -0.32;
const TERRAIN_RELIEF: Record<WorldBiome, number> = {
  alpine: 2.1,
  tropical_subtropical: 2.9,
};

/** Converts world-space terrain height back to the WFC field's unit elevation. */
export function normalisedTerrainElevation(worldHeight: number, biome: WorldBiome): number {
  return THREE.MathUtils.clamp((worldHeight - TERRAIN_BASE) / TERRAIN_RELIEF[biome], 0.025, 0.98);
}

/**
 * Materialises the seeded hierarchical geomorphology into one finite-resolution field.
 * The same bilinear sampler is intended for CPU placement and GPU texture
 * sampling; no second procedural height equation is introduced.
 */
export function createGeneratedTerrainField(
  seed: number,
  biome: WorldBiome,
  resolution = 257,
  extent = 5.02,
): GeneratedTerrainField {
  if (!Number.isInteger(resolution) || resolution < 3 || resolution > 1025 ||
      !(extent > 0) || !Number.isFinite(extent)) {
    throw new RangeError('Generated terrain requires resolution 3..1025 and a positive finite extent');
  }

  // Solve terrain at a coarser geomorphological scale, then resample this
  // authoritative WFC field for the renderer's higher-resolution texture.
  const macroResolution = 25;
  const terrainRelief = TERRAIN_RELIEF[biome];
  const macroHeights = synthesizeTerrainWfc(seed, biome, macroResolution);
  const sampleMacro = (u: number, v: number): number => {
    const gx = THREE.MathUtils.clamp(u, 0, 1) * (macroResolution - 1);
    const gz = THREE.MathUtils.clamp(v, 0, 1) * (macroResolution - 1);
    const x0 = Math.floor(gx), z0 = Math.floor(gz);
    const x1 = Math.min(macroResolution - 1, x0 + 1);
    const z1 = Math.min(macroResolution - 1, z0 + 1);
    const tx = gx - x0, tz = gz - z0;
    const a = THREE.MathUtils.lerp(macroHeights[z0 * macroResolution + x0], macroHeights[z0 * macroResolution + x1], tx);
    const b = THREE.MathUtils.lerp(macroHeights[z1 * macroResolution + x0], macroHeights[z1 * macroResolution + x1], tx);
    return THREE.MathUtils.lerp(a, b, tz);
  };

  const heights = new Float32Array(resolution * resolution);
  const step = (extent * 2) / (resolution - 1);
  for (let z = 0; z < resolution; z++) {
    const wz = -extent + z * step;
    for (let x = 0; x < resolution; x++) {
      const wx = -extent + x * step;
      const elevation = TERRAIN_BASE + sampleMacro(x / (resolution - 1), z / (resolution - 1)) * terrainRelief;
      // Retain the circular snowglobe's shallow coastal shelf.
      const radial = Math.hypot(wx, wz);
      const edge = THREE.MathUtils.smoothstep(radial, extent * 0.72, extent);
      heights[z * resolution + x] = THREE.MathUtils.lerp(elevation, -0.32, edge);
    }
  }

  const texture = new THREE.DataTexture(
    heights, resolution, resolution, THREE.RedFormat, THREE.FloatType,
  );
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;

  const sampleHeight = (x: number, z: number): number => {
    const u = THREE.MathUtils.clamp((x + extent) / (2 * extent), 0, 1) * (resolution - 1);
    const v = THREE.MathUtils.clamp((z + extent) / (2 * extent), 0, 1) * (resolution - 1);
    const x0 = Math.floor(u), z0 = Math.floor(v);
    const x1 = Math.min(resolution - 1, x0 + 1), z1 = Math.min(resolution - 1, z0 + 1);
    const tx = u - x0, tz = v - z0;
    const a = THREE.MathUtils.lerp(heights[z0 * resolution + x0], heights[z0 * resolution + x1], tx);
    const b = THREE.MathUtils.lerp(heights[z1 * resolution + x0], heights[z1 * resolution + x1], tx);
    return THREE.MathUtils.lerp(a, b, tz);
  };

  return {
    seed, biome, resolution, extent, heights, texture, sampleHeight,
    dispose: () => texture.dispose(),
  };
}
