import * as THREE from 'three';
import { mulberry32 } from '../../simulation/prng';
import {
  FloraSpeciesId,
  generateFjordReed,
  generateFloweringShrub,
  generateLSystemConifer,
  generateMeadowTuft,
  generateMossCushion,
  generateLichenPatch,
  generateAlpineRosette,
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
  generatePhyllotaxisFern,
  generateSpaceColonizationTree,
} from './floraGenerator';
import { fbm2D, generatedTerrainNormal } from './terrainHeight';
import { normalisedTerrainElevation, type GeneratedTerrainField } from '../worldgen/generatedTerrainField';
import { collapseHabitatPatch, sampleHabitatAt, sampleProceduralTerrain, type HabitatTile } from '../worldgen/proceduralWorld';
import type { FloraPalette } from '../../types/atmosphere';

export interface FloraBatch {
  species: FloraSpeciesId;
  mesh: THREE.InstancedMesh;
}

export interface FloraSystem {
  batches: FloraBatch[];
  totalInstances: number;
  dispose: () => void;
}

interface CandidatePoint {
  x: number;
  z: number;
  y: number;
  slope: number;
  moisture: number;
  lightExposure?: number;
}

/**
 * Bridson's O(N) Fast Poisson-Disc Sampling inside a circular snowglobe basin.
 */
function samplePoissonDisc(
  radiusLimit: number,
  minDist: number,
  rng: () => number,
  kAttempts = 22
): { x: number; z: number }[] {
  const cellSize = minDist / Math.SQRT2;
  const gridDim = Math.ceil((radiusLimit * 2) / cellSize);
  const grid = new Int32Array(gridDim * gridDim).fill(-1);
  const points: { x: number; z: number }[] = [];
  const active: number[] = [];

  const toCell = (v: number) => Math.floor((v + radiusLimit) / cellSize);

  const tryInsert = (x: number, z: number): boolean => {
    if (x * x + z * z > radiusLimit * radiusLimit) return false;
    const gx = toCell(x);
    const gz = toCell(z);
    if (gx < 0 || gz < 0 || gx >= gridDim || gz >= gridDim) return false;

    const minSq = minDist * minDist;
    for (let dz = -2; dz <= 2; dz++) {
      const nz = gz + dz;
      if (nz < 0 || nz >= gridDim) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const nx = gx + dx;
        if (nx < 0 || nx >= gridDim) continue;
        const pIdx = grid[nz * gridDim + nx];
        if (pIdx >= 0) {
          const px = points[pIdx].x - x;
          const pz = points[pIdx].z - z;
          if (px * px + pz * pz < minSq) return false;
        }
      }
    }

    const idx = points.length;
    points.push({ x, z });
    active.push(idx);
    grid[gz * gridDim + gx] = idx;
    return true;
  };

  tryInsert((rng() - 0.5) * 1.4, (rng() - 0.5) * 1.4);

  while (active.length > 0) {
    const randActive = Math.floor(rng() * active.length);
    const pt = points[active[randActive]];
    let found = false;

    for (let k = 0; k < kAttempts; k++) {
      const ang = rng() * Math.PI * 2;
      const dist = minDist * (1.0 + rng());
      const cx = pt.x + Math.cos(ang) * dist;
      const cz = pt.z + Math.sin(ang) * dist;
      if (tryInsert(cx, cz)) {
        found = true;
        break;
      }
    }

    if (!found) {
      active.splice(randActive, 1);
    }
  }

  return points;
}

function evaluateCandidate(field: GeneratedTerrainField, x: number, z: number): CandidatePoint | null {
  const r = Math.hypot(x, z);
  if (r > 4.45) return null;
  const y = field.sampleHeight(x, z);
  if (y < 0.004) return null;
  const [, ny] = generatedTerrainNormal(field, x, z);
  const moisture = fbm2D(x * 0.55 + 9.4, z * 0.55 - 3.7);
  return { x, z, y, slope: ny, moisture };
}

interface PlacementSpec {
  species: FloraSpeciesId;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  tint: [number, number, number];
  phase: number;
  moisture: number;
  lightExposure?: number;
}

/**
 * Generates an ecologically zoned, multi-strata botanical ecosystem
 * inside the Snowglobe using Bridson's Poisson-Disc Sampling.
 */
export function buildSnowglobeFloraSystem(
  seed: number,
  material: THREE.ShaderMaterial,
  palette: FloraPalette = 'alpine',
  terrainField?: GeneratedTerrainField
): FloraSystem {
  if (!terrainField) throw new Error('Flora placement requires the authoritative generated terrain field');
  const worldBiome = palette === 'alpine' ? 'alpine' : 'tropical_subtropical';
  // 19x19 at 0.55 units spans +/-4.95, enclosing every flora candidate
  // while keeping the WFC resolution coarse enough for coherent habitat patches.
  const habitatWidth = 19;
  const habitatCellSize = 0.55;
  const habitats = collapseHabitatPatch(
    seed, habitatWidth, habitatWidth, worldBiome, habitatCellSize,
    (x, z) => {
      const climate = sampleProceduralTerrain(x, z, seed, worldBiome);
      const elevation = normalisedTerrainElevation(terrainField.sampleHeight(x, z), worldBiome);
      const [nx, ny, nz] = generatedTerrainNormal(terrainField, x, z);
      const gradient = Math.hypot(nx, nz) / Math.max(ny, 1e-6);
      const slope = Math.max(0, Math.min(1, gradient / 1.35));
      const substrate = elevation < 0.15 && slope < 0.18
        ? 'sediment'
        : slope > 0.58 || (elevation > 0.78 && worldBiome === 'alpine')
          ? 'exposed_rock'
          : slope > 0.34
            ? 'shallow_soil'
            : 'loam';
      return { ...climate, elevation, slope, substrate };
    },
  );
  const habitatAt = (x: number, z: number): HabitatTile | null =>
    sampleHabitatAt(habitats, habitatWidth, habitatWidth, habitatCellSize, x, z)?.tile ?? null;
  const rng = mulberry32(seed ^ 0x6c8e9cf5);

  const placements: Record<FloraSpeciesId, PlacementSpec[]> = {
    birch: [],
    oak: [],
    spruce: [],
    pine: [],
    krummholz: [],
    fern: [],
    shrub: [],
    reed: [],
    grass: [],
    moss: [],
    lichen: [],
    alpine_rosette: [],
    ficus: [],
    monstera: [],
    alocasia: [],
    croton: [],
    palm: [],
    tropical_fern: [],
    banana: [],
    bird_of_paradise: [],
    tree_fern: [],
    dwarf_willow: [],
    bilberry: [],
  };


  if (palette === 'alpine') {
    // Stratum 1: Primary Canopy Trees (Birch, Oak, Spruce, Scots Pine)
    const canopySamples = samplePoissonDisc(4.35, 0.72, rng);
    for (const pt of canopySamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c || c.slope < 0.48 || c.y < 0.04 || c.y > 0.92 || rng() > 0.38) continue;
  
      let species: FloraSpeciesId;
      let tint: [number, number, number];
      let scale = 0.66 + rng() * 0.24;
  
      if (c.y < 0.36) {
        // Lower fjord valleys: deciduous oaks & birches + occasional riverside spruce
        const roll = rng();
        if (roll < 0.44) {
          species = 'birch';
          tint = [0.92 + rng() * 0.16, 0.95 + rng() * 0.12, 0.85 + rng() * 0.14];
        } else if (roll < 0.80) {
          species = 'oak';
          tint = [0.88 + rng() * 0.18, 0.92 + rng() * 0.14, 0.84 + rng() * 0.12];
          scale *= 1.05;
        } else {
          species = 'spruce';
          tint = [0.88 + rng() * 0.14, 0.94 + rng() * 0.12, 0.90 + rng() * 0.12];
        }
      } else if (c.y < 0.68) {
        // Mid-montane transition belt: spruce, Scots pine, and hardy birch
        const roll = rng();
        if (roll < 0.52) {
          species = 'spruce';
          tint = [0.86 + rng() * 0.16, 0.92 + rng() * 0.14, 0.88 + rng() * 0.14];
        } else if (roll < 0.84) {
          species = 'pine';
          tint = [0.90 + rng() * 0.16, 0.94 + rng() * 0.12, 0.86 + rng() * 0.12];
        } else {
          species = 'birch';
          tint = [0.98 + rng() * 0.12, 0.92 + rng() * 0.12, 0.78 + rng() * 0.12];
          scale *= 0.82;
        }
      } else {
        // Upper subalpine forest: resilient spruce & pine
        species = rng() < 0.62 ? 'spruce' : 'pine';
        tint = [0.84 + rng() * 0.14, 0.90 + rng() * 0.14, 0.90 + rng() * 0.14];
        scale *= 0.92;
      }
  
      placements[species].push({
        species,
        x: c.x,
        y: c.y,
        z: c.z,
        scale,
        rotY: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.08,
        tiltZ: (rng() - 0.5) * 0.08,
        tint,
        phase: rng() * Math.PI * 2,
        moisture: c.moisture,
      });
    }
  
  
    // Guaranteed primary forest belt. This uses the same deterministic spatial
    // pattern as the previously validated visible canopy, but instantiates the
    // actual botanical species geometries above each sampled terrain point.
    // The Poisson-disc pass remains the ecological enrichment layer.
    for (let gx = -3.55; gx <= 3.55; gx += 0.68) {
      for (let gz = -3.55; gz <= 3.55; gz += 0.68) {
        const x = gx + Math.sin(gx * 13.7 + gz * 4.1) * 0.10;
        const z = gz + Math.cos(gz * 11.3 - gx * 3.7) * 0.10;
        if (Math.hypot(x, z) > 3.82) continue;
  
        const c = evaluateCandidate(terrainField, x, z);
        if (!c || c.y < 0.055 || c.y > 0.88) continue;
        const selector = Math.abs(Math.sin(x * 7.1 + z * 9.7));
        if (selector < 0.12) continue;
  
        let species: FloraSpeciesId;
        let tint: [number, number, number];
        let scale = 0.66 + rng() * 0.24;
  
        if (c.y < 0.36) {
          if (selector < 0.55) {
            species = 'birch';
            tint = [0.92 + rng() * 0.16, 0.95 + rng() * 0.12, 0.85 + rng() * 0.14];
          } else {
            species = 'oak';
            tint = [0.88 + rng() * 0.18, 0.92 + rng() * 0.14, 0.84 + rng() * 0.12];
            scale *= 1.05;
          }
        } else if (c.y < 0.68) {
          if (selector < 0.55) {
            species = 'spruce';
            tint = [0.86 + rng() * 0.16, 0.92 + rng() * 0.14, 0.88 + rng() * 0.14];
          } else {
            species = 'pine';
            tint = [0.90 + rng() * 0.16, 0.94 + rng() * 0.12, 0.86 + rng() * 0.12];
          }
        } else {
          species = selector < 0.55 ? 'spruce' : 'pine';
          tint = [0.84 + rng() * 0.14, 0.90 + rng() * 0.14, 0.90 + rng() * 0.12];
          scale *= 0.92;
        }
  
        placements[species].push({
          species,
          x: c.x,
          y: c.y,
          z: c.z,
          scale,
          rotY: rng() * Math.PI * 2,
          tiltX: (rng() - 0.5) * 0.08,
          tiltZ: (rng() - 0.5) * 0.08,
          tint,
          phase: rng() * Math.PI * 2,
          moisture: c.moisture,
        });
      }
    }
  
    // Stratum 2: High Timberline Krummholz & Alpine Flowering Shrubs
    const shrubSamples = samplePoissonDisc(4.4, 0.34, rng);
    for (const pt of shrubSamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c || c.slope < 0.54 || c.y < 0.05 || c.y > 1.06) continue;
  
      if (c.y >= 0.72) {
        // Exposed timberline: wind-sculpted Krummholz dwarf pines
        if (rng() > 0.65) continue;
        placements.krummholz.push({
          species: 'krummholz',
          x: c.x,
          y: c.y,
          z: c.z,
          scale: 0.75 + rng() * 0.45,
          rotY: rng() * Math.PI * 2,
          tiltX: (rng() - 0.5) * 0.15,
          tiltZ: (rng() - 0.5) * 0.15,
          tint: [0.86 + rng() * 0.16, 0.94 + rng() * 0.12, 0.90 + rng() * 0.14],
          phase: rng() * Math.PI * 2,
          moisture: c.moisture,
        });
      } else if (c.y >= 0.08 && c.y < 0.70) {
        if (rng() > 0.58) continue;
        placements.shrub.push({
          species: 'shrub',
          x: c.x,
          y: c.y,
          z: c.z,
          scale: 0.85 + rng() * 0.48,
          rotY: rng() * Math.PI * 2,
          tiltX: (rng() - 0.5) * 0.12,
          tiltZ: (rng() - 0.5) * 0.12,
          tint: [0.92 + rng() * 0.16, 0.90 + rng() * 0.16, 0.92 + rng() * 0.16],
          phase: rng() * Math.PI * 2,
          moisture: c.moisture,
        });
      }
    }
  
    // Stratum 3: Spiral-Phyllotaxis Alpine Ferns & Fjord Shoreline Reeds
    const understorySamples = samplePoissonDisc(4.45, 0.25, rng);
    for (const pt of understorySamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c || c.slope < 0.56) continue;
  
      if (c.y >= 0.005 && c.y <= 0.115 && c.slope > 0.68) {
        // Coastal fjord reed beds along waterline
        placements.reed.push({
          species: 'reed',
          x: c.x,
          y: c.y,
          z: c.z,
          scale: 0.82 + rng() * 0.52,
          rotY: rng() * Math.PI * 2,
          tiltX: (rng() - 0.5) * 0.1,
          tiltZ: (rng() - 0.5) * 0.1,
          tint: [0.90 + rng() * 0.16, 0.94 + rng() * 0.12, 0.84 + rng() * 0.14],
          phase: rng() * Math.PI * 2,
          moisture: c.moisture,
        });
      } else if (c.y > 0.05 && c.y <= 0.48 && (c.moisture > 0.36 || rng() < 0.55)) {
        // Lush valley & forest-floor giant ferns
        placements.fern.push({
          species: 'fern',
          x: c.x,
          y: c.y,
          z: c.z,
          scale: 0.80 + rng() * 0.55,
          rotY: rng() * Math.PI * 2,
          tiltX: (rng() - 0.5) * 0.14,
          tiltZ: (rng() - 0.5) * 0.14,
          tint: [0.88 + rng() * 0.18, 0.94 + rng() * 0.14, 0.82 + rng() * 0.14],
          phase: rng() * Math.PI * 2,
          moisture: c.moisture,
        });
      }
    }
  
    // Stratum 4: Wind-swept Bezier Meadow Grass & Alpine Tussocks
    const grassSamples = samplePoissonDisc(4.45, 0.18, rng);
    for (const pt of grassSamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c || c.slope < 0.60 || c.y < 0.015 || c.y > 0.72) continue;
      if (rng() > 0.78) continue;
      placements.grass.push({
        species: 'grass',
        x: c.x,
        y: c.y,
        z: c.z,
        scale: 0.85 + rng() * 0.65,
        rotY: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.18,
        tiltZ: (rng() - 0.5) * 0.18,
        tint: [0.88 + rng() * 0.2, 0.92 + rng() * 0.16, 0.80 + rng() * 0.16],
        phase: rng() * Math.PI * 2,
        moisture: c.moisture,
      });
    }
  
    // Stratum 5: substrate-bound bryophytes and cryptogamic micro-flora.
    // Dense moss favours humid lower slopes and shaded forest-floor elevations.
    const mossSamples = samplePoissonDisc(4.45, 0.125, rng);
    for (const pt of mossSamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c || c.y < 0.012 || c.y > 0.88 || c.slope < 0.43 || c.moisture < 0.34) continue;
      if (rng() > 0.66) continue;
      const normal = generatedTerrainNormal(terrainField, c.x, c.z);
      placements.moss.push({
        species: 'moss', x: c.x, y: c.y, z: c.z,
        scale: 0.72 + rng() * 0.72,
        rotY: rng() * Math.PI * 2,
        tiltX: Math.atan2(normal[2], normal[1]),
        tiltZ: Math.atan2(-normal[0], normal[1]),
        tint: [0.86 + rng() * 0.22, 0.91 + rng() * 0.18, 0.72 + rng() * 0.20],
        phase: rng() * Math.PI * 2, moisture: c.moisture,
      });
    }
  
    // Crustose lichens occupy more exposed, rocky ground, including colder
    // upper slopes where vascular plants thin out.
    const lichenSamples = samplePoissonDisc(4.45, 0.205, rng);
    for (const pt of lichenSamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c || c.y < 0.10 || c.y > 1.12 || c.slope < 0.50) continue;
      if (rng() > (c.moisture < 0.55 ? 0.62 : 0.24)) continue;
      const normal = generatedTerrainNormal(terrainField, c.x, c.z);
      placements.lichen.push({
        species: 'lichen', x: c.x, y: c.y, z: c.z,
        scale: 0.62 + rng() * 0.82,
        rotY: rng() * Math.PI * 2,
        tiltX: Math.atan2(normal[2], normal[1]),
        tiltZ: Math.atan2(-normal[0], normal[1]),
        tint: [0.90 + rng() * 0.22, 0.88 + rng() * 0.20, 0.76 + rng() * 0.22],
        phase: rng() * Math.PI * 2, moisture: c.moisture,
      });
    }
  
    // Tiny alpine rosettes are sparse, sunlit micro-vascular plants rather
    // than miniature copies of the tall flowering shrubs.
    const rosetteSamples = samplePoissonDisc(4.35, 0.29, rng);
    for (const pt of rosetteSamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c || c.y < 0.34 || c.y > 1.02 || c.slope < 0.56 || c.slope > 0.94) continue;
      if (rng() > 0.22) continue;
      const normal = generatedTerrainNormal(terrainField, c.x, c.z);
      placements.alpine_rosette.push({
        species: 'alpine_rosette', x: c.x, y: c.y, z: c.z,
        scale: 0.72 + rng() * 0.55,
        rotY: rng() * Math.PI * 2,
        tiltX: Math.atan2(normal[2], normal[1]),
        tiltZ: Math.atan2(-normal[0], normal[1]),
        tint: [0.90 + rng() * 0.18, 0.94 + rng() * 0.16, 0.82 + rng() * 0.18],
        phase: rng() * Math.PI * 2, moisture: c.moisture,
      });
    }
  

    // Additional subalpine shrub layer: prostrate Salix and Vaccinium forms
    // occupy open woodland edges and acidic, moderately moist ground.
    const dwarfSamples = samplePoissonDisc(4.35, 0.30, rng);
    for (const pt of dwarfSamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c || c.y < 0.10 || c.y > 0.82 || c.slope < 0.48) continue;
      const species: FloraSpeciesId = c.moisture > 0.48 && rng() < 0.52 ? 'dwarf_willow' : 'bilberry';
      if (rng() > 0.42) continue;
      placements[species].push({
        species, x: c.x, y: c.y, z: c.z,
        scale: 0.72 + rng() * 0.62, rotY: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.10, tiltZ: (rng() - 0.5) * 0.10,
        tint: [0.96 + rng() * 0.08, 0.96 + rng() * 0.08, 0.94 + rng() * 0.10],
        phase: rng() * Math.PI * 2, moisture: c.moisture,
      });
    }

  } else {
    // Tropical/subtropical structure: emergent evergreen canopy, palm crowns,
    // broad-leaved climbers and shade-stratum understory. Moisture and slope
    // gate establishment; species are not scattered uniformly.
    const canopySamples = samplePoissonDisc(4.25, 0.92, rng);
    for (const pt of canopySamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c) continue;
      const elevation = normalisedTerrainElevation(c.y, worldBiome);
      if (c.slope < 0.38 || elevation < 0.08 || elevation > 0.94 || c.moisture < 0.38) continue;
      const roll = rng();
      const species: FloraSpeciesId = roll < 0.42 ? 'ficus' : roll < 0.68 ? 'palm' : roll < 0.84 ? 'tree_fern' : 'bird_of_paradise';
      placements[species].push({
        species, x: c.x, y: c.y, z: c.z,
        scale: species === 'ficus' ? 0.92 + rng() * 0.20 : 0.82 + rng() * 0.18,
        rotY: rng() * Math.PI * 2, tiltX: 0, tiltZ: 0,
        tint: [0.97 + rng() * 0.06, 0.97 + rng() * 0.06, 0.96 + rng() * 0.07],
        phase: rng() * Math.PI * 2, moisture: c.moisture,
        lightExposure: species === 'ficus' ? 0.78 : 0.92,
      });
    }

    const understorySamples = samplePoissonDisc(4.35, 0.245, rng);
    for (const pt of understorySamples) {
      const c = evaluateCandidate(terrainField, pt.x, pt.z);
      if (!c) continue;
      const elevation = normalisedTerrainElevation(c.y, worldBiome);
      if (c.slope < 0.34 || elevation < 0.06 || elevation > 0.86 || c.moisture < 0.40) continue;
      const roll = rng();
      let species: FloraSpeciesId;
      if (roll < 0.18) species = 'monstera';
      else if (roll < 0.34) species = 'alocasia';
      else if (roll < 0.54) species = 'croton';
      else if (roll < 0.72) species = 'tropical_fern';
      else species = 'banana';
      const probability = species === 'monstera' ? 0.30
        : species === 'alocasia' ? 0.28
        : species === 'croton' ? 0.32
        : species === 'banana' ? 0.18 : 0.34;
      if (rng() > probability) continue;
      const normal = generatedTerrainNormal(terrainField, c.x, c.z);
      placements[species].push({
        species, x: c.x, y: c.y, z: c.z,
        scale: species === 'tropical_fern' ? 0.78 + rng() * 0.28 : 0.84 + rng() * 0.28,
        rotY: rng() * Math.PI * 2,
        tiltX: Math.atan2(normal[2], normal[1]),
        tiltZ: Math.atan2(-normal[0], normal[1]),
        tint: [0.96 + rng() * 0.08, 0.96 + rng() * 0.08, 0.95 + rng() * 0.08],
        phase: rng() * Math.PI * 2, moisture: c.moisture,
        lightExposure: species === 'monstera' ? 0.34
          : species === 'alocasia' ? 0.38
          : species === 'croton' ? 0.82 : 0.26,
      });
    }
  }

    // WFC is the ecological constraint layer, not merely a visual biome label.
  // Apply it after candidate generation so every stratum—including the
  // deterministic canopy belt—obeys the same habitat assignment.
  const habitatSuitability: Record<FloraSpeciesId, HabitatTile[]> = {
    birch: ['forest', 'woodland'],
    oak: ['forest', 'woodland', 'riparian'],
    spruce: ['forest', 'woodland', 'riparian'],
    pine: ['forest', 'woodland', 'rock'],
    krummholz: ['woodland', 'rock', 'grassland'],
    fern: ['forest', 'woodland', 'riparian', 'wetland'],
    shrub: ['woodland', 'grassland', 'forest'],
    reed: ['wetland', 'riparian'],
    grass: ['grassland', 'woodland', 'wetland', 'riparian'],
    moss: ['forest', 'woodland', 'riparian', 'wetland'],
    lichen: ['rock', 'woodland', 'grassland'],
    alpine_rosette: ['grassland', 'rock', 'woodland'],
    ficus: ['forest', 'woodland', 'riparian'],
    monstera: ['forest', 'riparian', 'wetland'],
    alocasia: ['forest', 'riparian', 'wetland'],
    croton: ['woodland', 'forest', 'grassland'],
    palm: ['forest', 'woodland', 'grassland'],
    tropical_fern: ['forest', 'woodland', 'riparian', 'wetland'],
    banana: ['riparian', 'wetland', 'forest'],
    bird_of_paradise: ['forest', 'woodland', 'grassland'],
    tree_fern: ['forest', 'riparian', 'wetland'],
    dwarf_willow: ['woodland', 'grassland', 'riparian', 'wetland'],
    bilberry: ['woodland', 'grassland', 'forest'],
  };
  for (const species of Object.keys(placements) as FloraSpeciesId[]) {
    const allowed = habitatSuitability[species];
    placements[species] = placements[species].filter((plant) => {
      const tile = habitatAt(plant.x, plant.z);
      return tile !== null && allowed.includes(tile);
    });
  }

  // Several independently seeded procedural exemplars per species prevent
  // the forest from reading as hundreds of rotated copies of one model.
  const prototypeGeos: Record<FloraSpeciesId, THREE.BufferGeometry[]> = {
    birch: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateSpaceColonizationTree('birch', seed + 11 + i * 7919)) : [],
    oak: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateSpaceColonizationTree('oak', seed + 29 + i * 7919)) : [],
    spruce: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateLSystemConifer('spruce', seed + 47 + i * 7919)) : [],
    pine: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateLSystemConifer('pine', seed + 71 + i * 7919)) : [],
    krummholz: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateLSystemConifer('krummholz', seed + 97 + i * 7919)) : [],
    fern: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generatePhyllotaxisFern(seed + 131 + i * 7919)) : [],
    shrub: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateFloweringShrub(seed + 163 + i * 7919)) : [],
    reed: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateFjordReed(seed + 197 + i * 7919)) : [],
    grass: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateMeadowTuft(seed + 229 + i * 7919)) : [],
    moss: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateMossCushion(seed + 263 + i * 7919)) : [],
    lichen: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateLichenPatch(seed + 281 + i * 7919)) : [],
    alpine_rosette: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateAlpineRosette(seed + 307 + i * 7919)) : [],
    ficus: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generateFicusTree(seed + 331 + i * 7919)) : [],
    monstera: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generateMonstera(seed + 353 + i * 7919)) : [],
    alocasia: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generateAlocasia(seed + 379 + i * 7919)) : [],
    croton: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generateCroton(seed + 401 + i * 7919)) : [],
    palm: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generatePalm(seed + 431 + i * 7919)) : [],
    tropical_fern: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generateTropicalFern(seed + 457 + i * 7919)) : [],
    banana: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generateBananaClump(seed + 479 + i * 7919)) : [],
    bird_of_paradise: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generateBirdOfParadise(seed + 503 + i * 7919)) : [],
    tree_fern: palette === 'tropical_subtropical' ? [0, 1, 2, 3].map((i) => generateTreeFern(seed + 523 + i * 7919)) : [],
    dwarf_willow: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateDwarfWillow(seed + 541 + i * 7919)) : [],
    bilberry: palette === 'alpine' ? [0, 1, 2, 3].map((i) => generateBilberry(seed + 557 + i * 7919)) : [],
  };

  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();
  const batches: FloraBatch[] = [];
  let totalInstances = 0;

  (Object.keys(placements) as FloraSpeciesId[]).forEach((species) => {
    const list = placements[species];
    const prototypes = prototypeGeos[species];

    for (let variant = 0; variant < prototypes.length; variant++) {
      const geo = prototypes[variant];
      const variantPlacements = list.filter((_, index) => index % prototypes.length === variant);
      if (variantPlacements.length === 0) {
        geo.dispose();
        continue;
      }

      const count = variantPlacements.length;
      totalInstances += count;
      const instParams = new Float32Array(count * 4);
      const lightExposure = new Float32Array(count);
      const mesh = new THREE.InstancedMesh(geo, material, count);
      mesh.frustumCulled = false;

      for (let i = 0; i < count; i++) {
        const p = variantPlacements[i];
        dummy.position.set(p.x, p.y, p.z);
        if (species === 'moss' || species === 'lichen' || species === 'alpine_rosette' || species === 'monstera' || species === 'alocasia' || species === 'tropical_fern' || species === 'banana' || species === 'bird_of_paradise' || species === 'tree_fern') {
          const surface = generatedTerrainNormal(terrainField, p.x, p.z);
          dummy.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(surface[0], surface[1], surface[2])
          );
          dummy.rotateY(p.rotY);
        } else {
          dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ);
        }
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        // Instance variation is a subtle specimen-level adjustment, not a
        // second independent species palette. Keep it close to neutral so
        // the generator's botanical pigments remain legible.
        colorObj.setRGB(
          THREE.MathUtils.clamp(p.tint[0], 0.94, 1.06),
          THREE.MathUtils.clamp(p.tint[1], 0.94, 1.06),
          THREE.MathUtils.clamp(p.tint[2], 0.94, 1.06)
        );
        mesh.setColorAt(i, colorObj);

        instParams[i * 4 + 0] = p.phase;
        instParams[i * 4 + 1] = p.moisture;
        instParams[i * 4 + 2] = p.y;
        instParams[i * 4 + 3] = species === 'grass' || species === 'reed' ? 1.25 : 0.65;
        lightExposure[i] = p.lightExposure ?? 0.65;
      }

      geo.setAttribute('aInstanceParam', new THREE.InstancedBufferAttribute(instParams, 4));
      geo.setAttribute('aLightExposure', new THREE.InstancedBufferAttribute(lightExposure, 1));
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      batches.push({ species, mesh });
    }
  });

  return {
    batches,
    totalInstances,
    dispose: () => {
      for (const batch of batches) {
        batch.mesh.geometry.dispose();
        batch.mesh.dispose();
      }
    },
  };
}
