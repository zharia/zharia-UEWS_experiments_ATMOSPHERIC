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
  flowAccumulation: number;
  river: boolean;
}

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
 * Coherent geomorphology assembled from continental structure, uplift belts,
 * plateau margins, erosional valleys and nested surface relief. The fields are
 * seed-derived and domain-warped; no fixed landmark coordinates are authored.
 */
function landformElevation(x: number, z: number, seed: number, biome: WorldBiome): number {
  const tropical = biome === 'tropical_subtropical';
  const [wx, wz] = warpedCoordinates(x, z, seed, tropical ? 2.15 : 1.75);
  const continental = fractalNoise2D(wx * 0.062, wz * 0.062, seed ^ 0x2c1b3c6d, 4);
  const regional = fractalNoise2D(wx * 0.145, wz * 0.145, seed ^ 0x297a2d39, 5);
  const detail = fractalNoise2D(wx * 0.62, wz * 0.62, seed ^ 0x1b56c4e9, 5);
  const micro = fractalNoise2D(wx * 1.75, wz * 1.75, seed ^ 0x4cf5ad43, 3);
  const rangeSpines = ridgedFractal2D(wx * 0.105, wz * 0.105, seed ^ 0x5bd1e995, 5);
  const secondaryRidges = ridgedFractal2D(wx * 0.29, wz * 0.29, seed ^ 0x6a09e667, 4);
  const basinField = fractalNoise2D(wx * 0.09 + 31, wz * 0.09 - 17, seed ^ 0x3c6ef372, 4);
  const valleyField = fractalNoise2D(wx * 0.19 - 13, wz * 0.19 + 23, seed ^ 0xbb67ae85, 4);
  const uplift = smoothstep(-0.18, 0.34, continental);
  const basin = Math.max(0, -basinField - 0.015);
  const valley = Math.max(0, -valleyField - 0.035);

  if (tropical) {
    // Tropical/subtropical geography: broad lowlands, raised plateaux with
    // dissected escarpments, isolated uplands and deeply weathered basins.
    const plateau = smoothstep(-0.08, 0.30, regional + continental * 0.48);
    const escarpment = plateau * (1 - plateau) * 4;
    const upland = uplift * (0.075 + rangeSpines * 0.16);
    const dissected = secondaryRidges * (0.025 + plateau * 0.055);
    return clamp(
      0.39 + continental * 0.16 + plateau * 0.15 + upland + dissected
      + escarpment * 0.035 + detail * 0.075 + micro * 0.018
      - basin * 0.13 - valley * (0.035 + uplift * 0.045),
      0.025, 0.98,
    );
  }

  // Alpine geography: linked mountain belts, high massifs, broad glacial
  // troughs, cirque-like local depressions and lower intermontane basins.
  const massif = uplift * (0.13 + rangeSpines * 0.34);
  const crest = secondaryRidges * (0.035 + uplift * 0.095);
  const glacialValleys = valley * (0.055 + uplift * 0.12);
  const intermontaneBasin = basin * (0.075 + (1 - uplift) * 0.055);
  return clamp(
    0.43 + continental * 0.19 + regional * 0.075 + massif + crest
    + detail * 0.065 + micro * 0.018 - glacialValleys - intermontaneBasin,
    0.025, 0.98,
  );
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
  const elevation = landformElevation(x, z, seed, biome);
  const e = 0.035;
  const hL = landformElevation(x - e, z, seed, biome);
  const hR = landformElevation(x + e, z, seed, biome);
  const hD = landformElevation(x, z - e, seed, biome);
  const hU = landformElevation(x, z + e, seed, biome);
  const slope = clamp(Math.hypot((hR - hL) / (2 * e), (hU - hD) / (2 * e)) / 1.35, 0, 1);

  // Low-gradient convergent terrain accumulates moisture; exposed uplands
  // cool with elevation and lose soil on steep slopes.
  const convergence = 1 - smoothstep(0.035, 0.30, elevation);
  const rainfall = fractalNoise2D(x * 0.19 + 8, z * 0.19 - 11, seed ^ 0x3c6ef372, 4) * 0.5 + 0.5;
  const orographic = smoothstep(0.42, 0.82, elevation) * (tropical ? 0.06 : 0.14);
  const moisture = clamp((tropical ? 0.66 : 0.40) + rainfall * 0.22 + convergence * 0.18 - slope * 0.30 - orographic, 0, 1);
  const drainage = clamp(0.14 + slope * 0.68 + (1 - moisture) * 0.18, 0, 1);
  const temperature = clamp((tropical ? 0.82 : 0.54) - elevation * (tropical ? 0.28 : 0.70) + rainfall * 0.025, 0, 1);

  const substrate = elevation < 0.15 && slope < 0.18
    ? 'sediment'
    : slope > 0.58 || (elevation > 0.78 && !tropical)
      ? 'exposed_rock'
      : slope > 0.34
        ? 'shallow_soil'
        : 'loam';

  return { elevation, slope, moisture, drainage, temperature, substrate };
}


const TILE_WEIGHTS: Record<HabitatTile, number> = {
  water: 0.6, wetland: 0.8, riparian: 1.0, forest: 1.8, woodland: 1.2, grassland: 1.0, rock: 0.7,
};

function candidates(sample: TerrainSample, biome: WorldBiome, flowAccumulation: number, river: boolean, riverThreshold: number): HabitatTile[] {
  const out: HabitatTile[] = [];
  const channelMargin = flowAccumulation >= riverThreshold * 0.48;
  if (river) out.push('water', 'riparian');
  if ((channelMargin || sample.moisture > 0.57) && sample.slope < 0.34) out.push('wetland', 'riparian');
  if (sample.moisture > 0.34 && sample.slope < 0.58) out.push('forest');
  if (sample.moisture > 0.22 && sample.slope < 0.72) out.push('woodland');
  if (sample.slope < 0.62) out.push('grassland');
  if (sample.slope > 0.48 || sample.substrate === 'exposed_rock') out.push('rock');
  if (biome === 'tropical_subtropical' && sample.temperature > 0.48 && sample.moisture > 0.48 && sample.slope < 0.48) out.push('forest');
  return [...new Set<HabitatTile>(out.length ? out : ['grassland'])];
}

function compatible(a: HabitatTile, b: HabitatTile): boolean {
  // Symmetric ecological transitions. Exposed rock may border every
  // neighbouring habitat; river channels may also cut through rocky terrain.
  // Suitability remains enforced by candidates(), not by adjacency relaxation.
  const rules: Record<HabitatTile, HabitatTile[]> = {
    water: ['water', 'wetland', 'riparian', 'rock'],
    wetland: ['water', 'wetland', 'riparian', 'grassland', 'forest', 'rock'],
    riparian: ['water', 'wetland', 'riparian', 'forest', 'woodland', 'grassland', 'rock'],
    forest: ['wetland', 'riparian', 'forest', 'woodland', 'grassland', 'rock'],
    woodland: ['riparian', 'forest', 'woodland', 'grassland', 'rock'],
    grassland: ['wetland', 'riparian', 'forest', 'woodland', 'grassland', 'rock'],
    rock: ['water', 'wetland', 'riparian', 'forest', 'woodland', 'grassland', 'rock'],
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
  terrainSampler?: (x: number, z: number) => TerrainSample,
): HabitatCell[] {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 3 || height < 3 || width * height > 4096 || !(cellSize > 0) || !Number.isFinite(cellSize)) {
    throw new RangeError('WFC patch dimensions must be at least 3x3 and at most 4096 cells, with a positive finite cell size');
  }
  const samples = Array.from({ length: width * height }, (_, i) => {
    const x = (i % width - (width - 1) / 2) * cellSize;
    const z = (Math.floor(i / width) - (height - 1) / 2) * cellSize;
    const env = terrainSampler ? terrainSampler(x, z) : sampleProceduralTerrain(x, z, seed, biome);
    return { x, z, ...env };
  });
  const riverThreshold = Math.max(6, width * height * 0.012);
  const hydrology = deriveHydrology(
    Float32Array.from(samples, (sample) => sample.elevation),
    width, height, cellSize, riverThreshold,
  );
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
    const domains = samples.map((sample, i) => candidates(
      sample, biome, hydrology.flowAccumulation[i], hydrology.river[i] === 1, riverThreshold,
    ));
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
    if (!failed) return samples.map((sample, i) => ({
      ...sample, tile: domains[i][0],
      flowAccumulation: hydrology.flowAccumulation[i],
      river: hydrology.river[i] === 1,
    }));
  }
  throw new Error('WFC failed to find a consistent habitat assignment after 24 deterministic restarts');
}


/**
 * Nearest-cell habitat lookup for world-space flora and ecology queries.
 * The WFC grid is centred at the origin; coordinates outside its covered
 * footprint return null rather than extending edge habitats indefinitely.
 */
export function sampleHabitatAt(
  cells: readonly HabitatCell[],
  width: number,
  height: number,
  cellSize: number,
  x: number,
  z: number,
): HabitatCell | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || cells.length !== width * height ||
      !(cellSize > 0) || !Number.isFinite(cellSize) ||
      !Number.isFinite(x) || !Number.isFinite(z)) {
    throw new RangeError('Habitat lookup requires a valid rectangular grid and finite world coordinates');
  }
  const gx = Math.round(x / cellSize + (width - 1) / 2);
  const gz = Math.round(z / cellSize + (height - 1) / 2);
  if (gx < 0 || gx >= width || gz < 0 || gz >= height) return null;
  return cells[gz * width + gx] ?? null;
}


export interface HydrologyGrid {
  width: number;
  height: number;
  cellSize: number;
  /** Depression-filled elevations in the same units as the input terrain. */
  filledElevation: Float32Array;
  /** Downstream cell index, or -1 for an open boundary outlet. */
  downstream: Int32Array;
  /** Upslope contributing area, measured in cells. */
  flowAccumulation: Float32Array;
  /** True where accumulated flow exceeds the supplied channel threshold. */
  river: Uint8Array;
}

/** Small binary min-heap used by priority-flood depression filling. */
class MinHeap {
  private values: Array<{ index: number; elevation: number }> = [];
  get length(): number { return this.values.length; }
  push(value: { index: number; elevation: number }): void {
    let i = this.values.push(value) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.values[p].elevation <= value.elevation) break;
      this.values[i] = this.values[p];
      i = p;
    }
    this.values[i] = value;
  }
  pop(): { index: number; elevation: number } | undefined {
    if (!this.values.length) return undefined;
    const root = this.values[0];
    const tail = this.values.pop()!;
    if (this.values.length) {
      let i = 0;
      while (true) {
        const left = i * 2 + 1, right = left + 1;
        if (left >= this.values.length) break;
        const child = right < this.values.length && this.values[right].elevation < this.values[left].elevation ? right : left;
        if (this.values[child].elevation >= tail.elevation) break;
        this.values[i] = this.values[child];
        i = child;
      }
      this.values[i] = tail;
    }
    return root;
  }
}

/**
 * Priority-Flood depression filling followed by deterministic D8 routing and
 * contributing-area accumulation. Boundary cells are open outlets. The flood
 * parent forms an acyclic drainage tree, including across filled flats.
 */
export function deriveHydrology(
  elevations: ArrayLike<number>,
  width: number,
  height: number,
  cellSize = 1,
  riverThreshold = 18,
): HydrologyGrid {
  const count = width * height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 3 || height < 3 ||
      count > 262144 || elevations.length !== count || !(cellSize > 0) || !(riverThreshold > 0)) {
    throw new RangeError('Hydrology requires a 3x3+ grid, matching elevations, positive cell size and threshold, and at most 262144 cells');
  }
  for (let i = 0; i < count; i++) {
    if (!Number.isFinite(elevations[i])) throw new RangeError('Hydrology elevations must all be finite');
  }

  const filledElevation = new Float32Array(count);
  const downstream = new Int32Array(count).fill(-1);
  const visited = new Uint8Array(count);
  const order: number[] = [];
  const heap = new MinHeap();
  const pushBoundary = (i: number) => {
    if (visited[i]) return;
    visited[i] = 1;
    filledElevation[i] = elevations[i];
    heap.push({ index: i, elevation: elevations[i] });
  };
  for (let x = 0; x < width; x++) {
    pushBoundary(x);
    pushBoundary((height - 1) * width + x);
  }
  for (let z = 1; z < height - 1; z++) {
    pushBoundary(z * width);
    pushBoundary(z * width + width - 1);
  }

  const offsets = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1];
  while (heap.length) {
    const current = heap.pop()!;
    order.push(current.index);
    const x = current.index % width, z = Math.floor(current.index / width);
    for (const offset of offsets) {
      const next = current.index + offset;
      const nx = next % width, nz = Math.floor(next / width);
      if (nx < 0 || nx >= width || nz < 0 || nz >= height ||
          Math.abs(nx - x) > 1 || Math.abs(nz - z) > 1 || visited[next]) continue;
      visited[next] = 1;
      downstream[next] = current.index;
      const filled = Math.max(elevations[next], current.elevation);
      filledElevation[next] = filled;
      heap.push({ index: next, elevation: filled });
    }
  }

  const flowAccumulation = new Float32Array(count);
  flowAccumulation.fill(1);
  for (let i = order.length - 1; i >= 0; i--) {
    const cell = order[i];
    const receiver = downstream[cell];
    if (receiver >= 0) flowAccumulation[receiver] += flowAccumulation[cell];
  }
  const river = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (flowAccumulation[i] >= riverThreshold && downstream[i] >= 0) river[i] = 1;
  }
  return { width, height, cellSize, filledElevation, downstream, flowAccumulation, river };
}
