import { clamp, hash3, smoothstep } from '../../simulation/prng';

export type WorldBiome = 'alpine' | 'tropical_subtropical';
export type HabitatTile = 'water' | 'wetland' | 'riparian' | 'forest' | 'woodland' | 'grassland' | 'rock';

export interface TerrainSample {
  elevation: number;
  slope: number;
  moisture: number;
  drainage: number;
  temperature: number;
  substrate: 'sediment' | 'loam' | 'shallow_soil' | 'exposed_rock';
}

export interface HabitatCell extends TerrainSample {
  x: number;
  z: number;
  tile: HabitatTile;
}

const TAU = Math.PI * 2;
const fract = (v: number) => v - Math.floor(v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fade = (t: number) => t * t * (3 - 2 * t);

function lattice(x: number, z: number, seed: number): number {
  return hash3(Math.floor(x), 0, Math.floor(z), seed);
}

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = fade(fract(x)), fz = fade(fract(z));
  return lerp(
    lerp(lattice(ix, iz, seed), lattice(ix + 1, iz, seed), fx),
    lerp(lattice(ix, iz + 1, seed), lattice(ix + 1, iz + 1, seed), fx),
    fz,
  ) * 2 - 1;
}

/** Normalised multi-octave fractal Brownian motion with a stable seed. */
export function fractalNoise2D(x: number, z: number, seed: number, octaves = 6, lacunarity = 2.03, persistence = 0.5): number {
  let frequency = 1, amplitude = 1, total = 0, weight = 0;
  for (let octave = 0; octave < octaves; octave++) {
    total += valueNoise(x * frequency, z * frequency, (seed + octave * 1013) | 0) * amplitude;
    weight += amplitude;
    frequency *= lacunarity;
    amplitude *= persistence;
  }
  return weight > 0 ? total / weight : 0;
}

/** Ridged multifractal signal; useful for discontinuous mountain crests. */
export function ridgedFractal2D(x: number, z: number, seed: number, octaves = 5): number {
  let frequency = 1, amplitude = 0.58, sum = 0, weight = 0, ridgeWeight = 1;
  for (let octave = 0; octave < octaves; octave++) {
    const n = 1 - Math.abs(valueNoise(x * frequency, z * frequency, (seed + octave * 7919) | 0));
    const ridge = n * n * ridgeWeight;
    sum += ridge * amplitude;
    weight += amplitude;
    ridgeWeight = clamp(ridge * 1.8, 0.18, 1);
    frequency *= 2.11;
    amplitude *= 0.49;
  }
  return weight > 0 ? sum / weight : 0;
}

function warpedCoordinates(x: number, z: number, seed: number, amount: number): [number, number] {
  const wx = fractalNoise2D(x * 0.42 + 13.1, z * 0.42 - 7.7, seed ^ 0x51ed270b, 3);
  const wz = fractalNoise2D(x * 0.42 - 19.3, z * 0.42 + 5.2, seed ^ 0x68bc21eb, 3);
  return [x + wx * amount, z + wz * amount];
}

/**
 * Continuous terrain field. Coordinates are world-space; no hand-authored peak,
 * ridge or fjord coordinates are embedded in the generator.
 */
export function sampleProceduralTerrain(
  x: number,
  z: number,
  seed: number,
  biome: WorldBiome,
): TerrainSample {
  const tropical = biome === 'tropical_subtropical';
  const warp = tropical ? 1.25 : 0.92;
  const [wx, wz] = warpedCoordinates(x, z, seed, warp);
  const broad = fractalNoise2D(wx * (tropical ? 0.105 : 0.14), wz * (tropical ? 0.105 : 0.14), seed ^ 0x2c1b3c6d, 6);
  const medium = fractalNoise2D(wx * 0.34, wz * 0.34, seed ^ 0x297a2d39, 5);
  const fine = fractalNoise2D(wx * 1.15, wz * 1.15, seed ^ 0x1b56c4e9, 4);
  const ridges = ridgedFractal2D(wx * 0.22, wz * 0.22, seed ^ 0x5bd1e995, 5);
  const basin = fractalNoise2D(wx * 0.075 + 31, wz * 0.075 - 17, seed ^ 0x6a09e667, 3);

  // Tropical lowlands have subdued relief and broad alluvial basins;
  // alpine terrain has stronger ridge uplift and sharper relief.
  const relief = tropical
    ? 0.34 + broad * 0.10 + medium * 0.075 + fine * 0.018 + ridges * 0.035 - Math.max(0, -basin) * 0.035
    : 0.52 + broad * 0.19 + medium * 0.13 + fine * 0.035 + ridges * 0.17;
  const elevation = clamp(relief, 0.025, 0.98);

  const e = 0.035;
  const hL = sampleHeightOnly(x - e, z, seed, biome);
  const hR = sampleHeightOnly(x + e, z, seed, biome);
  const hD = sampleHeightOnly(x, z - e, seed, biome);
  const hU = sampleHeightOnly(x, z + e, seed, biome);
  const slope = clamp(Math.hypot((hR - hL) / (2 * e), (hU - hD) / (2 * e)) / 1.8, 0, 1);

  // A cheap deterministic convergence proxy: low terrain and convergent
  // broad-scale potential favour wetter, depositional sites.
  const convergence = 1 - smoothstep(0.025, 0.24, elevation);
  const rainfall = fractalNoise2D(x * 0.19 + 8, z * 0.19 - 11, seed ^ 0x3c6ef372, 4) * 0.5 + 0.5;
  const moisture = clamp((tropical ? 0.68 : 0.42) + rainfall * 0.24 + convergence * 0.22 - slope * 0.28, 0, 1);
  const drainage = clamp(0.18 + slope * 0.64 + (1 - moisture) * 0.18, 0, 1);
  const temperature = clamp((tropical ? 0.78 : 0.48) - elevation * (tropical ? 0.22 : 0.62) + rainfall * 0.035, 0, 1);

  const substrate = elevation < 0.12 && slope < 0.16
    ? 'sediment'
    : slope > 0.66 || (elevation > 0.82 && !tropical)
      ? 'exposed_rock'
      : slope > 0.42
        ? 'shallow_soil'
        : 'loam';

  return { elevation, slope, moisture, drainage, temperature, substrate };
}

function sampleHeightOnly(x: number, z: number, seed: number, biome: WorldBiome): number {
  const tropical = biome === 'tropical_subtropical';
  const [wx, wz] = warpedCoordinates(x, z, seed, tropical ? 1.25 : 0.92);
  const broad = fractalNoise2D(wx * (tropical ? 0.105 : 0.14), wz * (tropical ? 0.105 : 0.14), seed ^ 0x2c1b3c6d, 6);
  const medium = fractalNoise2D(wx * 0.34, wz * 0.34, seed ^ 0x297a2d39, 5);
  const fine = fractalNoise2D(wx * 1.15, wz * 1.15, seed ^ 0x1b56c4e9, 4);
  const ridges = ridgedFractal2D(wx * 0.22, wz * 0.22, seed ^ 0x5bd1e995, 5);
  const basin = fractalNoise2D(wx * 0.075 + 31, wz * 0.075 - 17, seed ^ 0x6a09e667, 3);
  return clamp(tropical
    ? 0.34 + broad * 0.10 + medium * 0.075 + fine * 0.018 + ridges * 0.035 - Math.max(0, -basin) * 0.035
    : 0.52 + broad * 0.19 + medium * 0.13 + fine * 0.035 + ridges * 0.17, 0.025, 0.98);
}

const TILE_WEIGHTS: Record<HabitatTile, number> = {
  water: 0.6, wetland: 0.8, riparian: 1.0, forest: 1.8, woodland: 1.2, grassland: 1.0, rock: 0.7,
};

function candidates(sample: TerrainSample, biome: WorldBiome): HabitatTile[] {
  const out: HabitatTile[] = [];
  if (sample.elevation < 0.095) out.push('water', 'wetland');
  if (sample.moisture > 0.57 && sample.slope < 0.34) out.push('wetland', 'riparian');
  if (sample.moisture > 0.34 && sample.slope < 0.58) out.push('forest');
  if (sample.moisture > 0.22 && sample.slope < 0.72) out.push('woodland');
  if (sample.slope < 0.62) out.push('grassland');
  if (sample.slope > 0.48 || sample.substrate === 'exposed_rock') out.push('rock');
  if (biome === 'tropical_subtropical' && sample.temperature > 0.48 && sample.moisture > 0.48 && sample.slope < 0.48) out.push('forest');
  return [...new Set(out.length ? out : ['grassland'])];
}

function compatible(a: HabitatTile, b: HabitatTile): boolean {
  const rules: Record<HabitatTile, HabitatTile[]> = {
    water: ['water', 'wetland', 'riparian'],
    wetland: ['water', 'wetland', 'riparian', 'grassland'],
    riparian: ['water', 'wetland', 'riparian', 'forest', 'woodland', 'grassland'],
    forest: ['riparian', 'forest', 'woodland', 'grassland'],
    woodland: ['riparian', 'forest', 'woodland', 'grassland', 'rock'],
    grassland: ['wetland', 'riparian', 'forest', 'woodland', 'grassland', 'rock'],
    rock: ['woodland', 'grassland', 'rock'],
  };
  return rules[a].includes(b);
}

function entropy(domain: HabitatTile[]): number {
  let total = 0, weightedLog = 0;
  for (const tile of domain) {
    const w = TILE_WEIGHTS[tile];
    total += w;
    weightedLog += w * Math.log(w);
  }
  return Math.log(total) - weightedLog / total;
}

/** Weighted, constraint-propagating WFC over environmentally admissible habitat states. */
export function collapseHabitatPatch(
  seed: number,
  width: number,
  height: number,
  biome: WorldBiome,
  cellSize = 0.55,
): HabitatCell[] {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 4096) {
    throw new RangeError('WFC patch dimensions must be positive integers with at most 4096 cells');
  }
  const samples = Array.from({ length: width * height }, (_, i) => {
    const x = (i % width - (width - 1) / 2) * cellSize;
    const z = (Math.floor(i / width) - (height - 1) / 2) * cellSize;
    const env = sampleProceduralTerrain(x, z, seed, biome);
    return { x, z, ...env };
  });
  const neighbours = (i: number) => {
    const x = i % width, z = Math.floor(i / width), out: number[] = [];
    if (x > 0) out.push(i - 1);
    if (x + 1 < width) out.push(i + 1);
    if (z > 0) out.push(i - width);
    if (z + 1 < height) out.push(i + width);
    return out;
  };

  for (let attempt = 0; attempt < 24; attempt++) {
    const rng = (() => {
      let state = (seed ^ Math.imul(attempt + 1, 0x9e3779b9)) >>> 0;
      return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    })();
    const domains = samples.map((s) => candidates(s, biome));
    const propagate = (start: number): boolean => {
      const queue = [start];
      while (queue.length) {
        const i = queue.shift()!;
        for (const n of neighbours(i)) {
          const before = domains[n];
          const after = before.filter((b) => domains[i].some((a) => compatible(a, b)));
          if (!after.length) return false;
          if (after.length !== before.length) {
            domains[n] = after;
            queue.push(n);
          }
        }
      }
      return true;
    };

    let failed = false;
    while (domains.some((d) => d.length > 1)) {
      const unresolved = domains.map((d, i) => ({ d, i })).filter((v) => v.d.length > 1);
      unresolved.sort((a, b) => entropy(a.d) - entropy(b.d) || a.i - b.i);
      const minEntropy = entropy(unresolved[0].d);
      const tied = unresolved.filter((v) => entropy(v.d) <= minEntropy + 1e-9);
      const chosen = tied[Math.floor(rng() * tied.length)];
      const weighted = chosen.d.reduce((s, tile) => s + TILE_WEIGHTS[tile], 0);
      let roll = rng() * weighted;
      let state = chosen.d[0];
      for (const tile of chosen.d) {
        roll -= TILE_WEIGHTS[tile];
        if (roll <= 0) { state = tile; break; }
      }
      domains[chosen.i] = [state];
      if (!propagate(chosen.i)) { failed = true; break; }
    }
    if (!failed) return samples.map((s, i) => ({ ...s, tile: domains[i][0] }));
  }
  throw new Error('WFC failed to find a consistent habitat assignment after 24 deterministic restarts');
}
