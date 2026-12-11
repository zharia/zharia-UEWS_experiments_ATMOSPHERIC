/**
 * Slope-pattern Wave Function Collapse terrain synthesis.
 *
 * The WFC vocabulary is extracted from overlapping 3x3 slope patches in a
 * biome-specific geomorphology exemplar atlas. Neighbour compatibility is
 * exact overlap of the quantised slope patterns, not an authored habitat
 * adjacency table. The collapsed slope field is reconstructed as a height
 * field by least-squares Poisson integration.
 *
 * The current atlas is an analytical prototype, not a substitute for a
 * surveyed DEM corpus. Its interface deliberately isolates exemplar
 * extraction so measured elevation tiles can replace these exemplars.
 */

import { TERRAIN_EXEMPLARS, type TerrainExemplarData } from './terrainExemplarAtlas.generated';

export type TerrainWfcBiome = 'alpine' | 'tropical_subtropical';

interface Pattern {
  cells: number[];
  weight: number;
}

interface SourcePatternMap {
  width: number;
  height: number;
  patternIds: Uint32Array;
  heightSize: number;
  heights: Float32Array;
}

interface CollapsedPatternField {
  patternIds: number[];
  sourceHeights?: Float32Array;
  sourceMapIndex?: number;
  sourceCropOrigin?: { x: number; y: number };
}

interface TerrainPatternLibrary {
  patterns: Pattern[];
  sourceMaps: SourcePatternMap[];
}

const PATTERN_SIZE = 3;
const DIRECTION_BINS = 8;
const MAGNITUDES = [0.025, 0.11, 0.28, 0.62] as const;
const FLAT_CODE = DIRECTION_BINS * MAGNITUDES.length;
const SOURCE_SIZE = 7;

function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smooth(t: number): number {
  const v = Math.max(0, Math.min(1, t));
  return v * v * (3 - 2 * v);
}

function exemplarHeight(kind: string, x: number, z: number, variant: number): number {
  const s = 0.88 + variant * 0.12;
  const r2 = x * x + z * z;
  switch (kind) {
    case 'ridge': {
      const axis = z - 0.22 * Math.sin(x * 0.85 + variant * 0.7);
      return 0.88 * Math.exp(-(axis * axis) / (0.22 * s))
        + 0.12 * Math.exp(-((axis - 0.9) ** 2) / 0.8);
    }
    case 'valley': {
      const axis = z - 0.18 * Math.sin(x * 0.7 + variant);
      return -0.72 * Math.exp(-(axis * axis) / (0.24 * s))
        + 0.16 * Math.exp(-((axis - 0.82) ** 2) / 0.42);
    }
    case 'massif':
      return 0.86 * Math.exp(-((x * x) / (1.5 * s) + (z * z) / (0.92 * s)))
        + 0.12 * Math.exp(-((Math.sqrt(r2) - 1.45) ** 2) / 0.18);
    case 'cirque': {
      const radius = Math.sqrt(r2);
      return -0.48 * Math.exp(-r2 / (0.9 * s))
        + 0.38 * Math.exp(-((radius - 1.0 * s) ** 2) / 0.12);
    }
    case 'saddle':
      return 0.42 * Math.exp(-(z * z) / (0.24 * s))
        + 0.42 * Math.exp(-(x * x) / (0.24 * s))
        - 0.20 * Math.exp(-r2 / 0.22);
    case 'plateau': {
      const warped = x + 0.18 * Math.sin(z * 0.75 + variant);
      return 0.58 * Math.tanh(warped * 1.65 / s);
    }
    case 'inselberg':
      return 0.82 * Math.exp(-r2 / (0.72 * s))
        + 0.08 * Math.exp(-((Math.sqrt(r2) - 1.25) ** 2) / 0.22);
    case 'basin':
      return -0.62 * Math.exp(-r2 / (1.25 * s))
        + 0.18 * Math.exp(-((Math.sqrt(r2) - 1.35) ** 2) / 0.18);
    case 'escarpment': {
      const warped = x + 0.25 * Math.sin(z * 0.65 + variant * 0.4);
      return 0.48 * Math.tanh(warped * 1.35 / s);
    }
    case 'dissected': {
      const plateau = 0.48 * Math.tanh((x + 0.15 * Math.sin(z)) * 1.1);
      const valleyA = 0.22 * Math.exp(-((z - 0.3 * Math.sin(x * 0.8)) ** 2) / 0.12);
      const valleyB = 0.12 * Math.exp(-((z + 0.85 - 0.2 * Math.sin(x * 1.1)) ** 2) / 0.09);
      return plateau - valleyA - valleyB;
    }
    default:
      return 0;
  }
}

function rotate(x: number, z: number, turns: number): [number, number] {
  switch (turns & 3) {
    case 1: return [-z, x];
    case 2: return [-x, -z];
    case 3: return [z, -x];
    default: return [x, z];
  }
}

function quantiseSlope(dx: number, dz: number): number {
  const magnitude = Math.hypot(dx, dz);
  if (magnitude < 0.045) return FLAT_CODE;
  const direction = (Math.round((Math.atan2(dz, dx) / (Math.PI * 2)) * DIRECTION_BINS) + DIRECTION_BINS) % DIRECTION_BINS;
  const band = magnitude < 0.16 ? 0 : magnitude < 0.42 ? 1 : magnitude < 0.9 ? 2 : 3;
  return direction * MAGNITUDES.length + band;
}

function createAnalyticPatternLibrary(biome: TerrainWfcBiome): TerrainPatternLibrary {
  const kinds = biome === 'alpine'
    ? ['ridge', 'valley', 'massif', 'cirque', 'saddle']
    : ['plateau', 'inselberg', 'basin', 'escarpment', 'dissected'];
  const counts = new Map<string, Pattern>();
  const step = 4.8 / (SOURCE_SIZE - 1);

  for (const kind of kinds) {
    for (let variant = 0; variant < 2; variant++) {
      for (let turn = 0; turn < 4; turn++) {
        const heights = new Float64Array(SOURCE_SIZE * SOURCE_SIZE);
        for (let y = 0; y < SOURCE_SIZE; y++) {
          for (let x = 0; x < SOURCE_SIZE; x++) {
            const wx = -2.4 + x * step;
            const wz = -2.4 + y * step;
            const [rx, rz] = rotate(wx, wz, turn);
            heights[y * SOURCE_SIZE + x] = exemplarHeight(kind, rx, rz, variant);
          }
        }

        const codes = new Int16Array(SOURCE_SIZE * SOURCE_SIZE);
        for (let y = 0; y < SOURCE_SIZE; y++) {
          for (let x = 0; x < SOURCE_SIZE; x++) {
            const left = Math.max(0, x - 1), right = Math.min(SOURCE_SIZE - 1, x + 1);
            const down = Math.max(0, y - 1), up = Math.min(SOURCE_SIZE - 1, y + 1);
            const dx = (heights[y * SOURCE_SIZE + right] - heights[y * SOURCE_SIZE + left]) /
              ((right - left) * step);
            const dz = (heights[up * SOURCE_SIZE + x] - heights[down * SOURCE_SIZE + x]) /
              ((up - down) * step);
            codes[y * SOURCE_SIZE + x] = quantiseSlope(dx, dz);
          }
        }

        for (let y = 0; y <= SOURCE_SIZE - PATTERN_SIZE; y++) {
          for (let x = 0; x <= SOURCE_SIZE - PATTERN_SIZE; x++) {
            const cells: number[] = [];
            for (let py = 0; py < PATTERN_SIZE; py++) {
              for (let px = 0; px < PATTERN_SIZE; px++) {
                cells.push(codes[(y + py) * SOURCE_SIZE + x + px]);
              }
            }
            const key = cells.join(',');
            const existing = counts.get(key);
            if (existing) existing.weight++;
            else counts.set(key, { cells, weight: 1 });
          }
        }
      }
    }
  }
  return { patterns: [...counts.values()], sourceMaps: [] };
}

function rotateHeightMap(source: Float64Array, size: number, turns: number): Float64Array {
  const output = new Float64Array(source.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sx = x, sy = y;
      if ((turns & 3) === 1) { sx = y; sy = size - 1 - x; }
      else if ((turns & 3) === 2) { sx = size - 1 - x; sy = size - 1 - y; }
      else if ((turns & 3) === 3) { sx = size - 1 - y; sy = x; }
      output[y * size + x] = source[sy * size + sx];
    }
  }
  return output;
}

function addExemplarPatterns(
  exemplar: TerrainExemplarData,
  counts: Map<string, Pattern>,
  sourceMaps: Array<{ width: number; height: number; heightSize: number; heights: Float32Array; keys: string[] }>,
): void {
  const width = exemplar.width, height = exemplar.height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < PATTERN_SIZE ||
      height < PATTERN_SIZE || exemplar.elevations.length !== width * height) {
    throw new RangeError('Terrain exemplar has invalid dimensions or sample count: ' + exemplar.name);
  }
  if (width !== height) throw new RangeError('Terrain exemplar maps must be square: ' + exemplar.name);

  // Reduce each measured tile to a compact, contiguous source lattice. Every
  // 3x3 window is extracted at stride one so WFC neighbours have real overlap;
  // subsampling disjoint windows would create a vocabulary with no adjacency.
  const sourceSize = 29;
  const original = Float64Array.from(exemplar.elevations);
  const source = new Float64Array(sourceSize * sourceSize);
  for (let y = 0; y < sourceSize; y++) {
    const gy = (y / (sourceSize - 1)) * (height - 1);
    const y0 = Math.floor(gy), y1 = Math.min(height - 1, y0 + 1);
    const ty = gy - y0;
    for (let x = 0; x < sourceSize; x++) {
      const gx = (x / (sourceSize - 1)) * (width - 1);
      const x0 = Math.floor(gx), x1 = Math.min(width - 1, x0 + 1);
      const tx = gx - x0;
      const a = original[y0 * width + x0] * (1 - tx) + original[y0 * width + x1] * tx;
      const b = original[y1 * width + x0] * (1 - tx) + original[y1 * width + x1] * tx;
      source[y * sourceSize + x] = a * (1 - ty) + b * ty;
    }
  }

  const longitudeScale = 1 / Math.max(0.01, Math.cos(exemplar.latitude * Math.PI / 180));
  for (let turn = 0; turn < 4; turn++) {
    const heights = rotateHeightMap(source, sourceSize, turn);
    const codes = new Int16Array(sourceSize * sourceSize);
    for (let y = 0; y < sourceSize; y++) {
      for (let x = 0; x < sourceSize; x++) {
        const left = Math.max(0, x - 1), right = Math.min(sourceSize - 1, x + 1);
        const north = Math.max(0, y - 1), south = Math.min(sourceSize - 1, y + 1);
        // Restore useful slope magnitudes after per-tile elevation normalisation.
        const dx = (heights[y * sourceSize + right] - heights[y * sourceSize + left]) /
          Math.max(1, right - left) * 6 * longitudeScale;
        const dz = (heights[south * sourceSize + x] - heights[north * sourceSize + x]) /
          Math.max(1, south - north) * 6;
        codes[y * sourceSize + x] = quantiseSlope(dx, dz);
      }
    }

    const mapWidth = sourceSize - PATTERN_SIZE + 1;
    const keys: string[] = [];
    for (let y = 0; y < mapWidth; y++) {
      for (let x = 0; x < mapWidth; x++) {
        const cells: number[] = [];
        for (let py = 0; py < PATTERN_SIZE; py++) {
          for (let px = 0; px < PATTERN_SIZE; px++) cells.push(codes[(y + py) * sourceSize + x + px]);
        }
        const key = cells.join(',');
        const existing = counts.get(key);
        if (existing) existing.weight++;
        else counts.set(key, { cells, weight: 1 });
        keys.push(key);
      }
    }
    sourceMaps.push({ width: mapWidth, height: mapWidth, heightSize: sourceSize, heights: Float32Array.from(heights), keys });
  }
}

function createDemPatternLibrary(exemplars: readonly TerrainExemplarData[]): TerrainPatternLibrary {
  const counts = new Map<string, Pattern>();
  const sourceMaps: Array<{ width: number; height: number; heightSize: number; heights: Float32Array; keys: string[] }> = [];
  for (const exemplar of exemplars) addExemplarPatterns(exemplar, counts, sourceMaps);
  if (counts.size < 16) throw new Error('Measured terrain exemplar atlas produced too few unique slope patterns');

  const patterns = [...counts.values()];
  const idsByKey = new Map(patterns.map((pattern, index) => [pattern.cells.join(','), index]));
  const indexedMaps = sourceMaps.map((source) => ({
    width: source.width,
    height: source.height,
    heightSize: source.heightSize,
    heights: source.heights,
    patternIds: Uint32Array.from(source.keys, (key) => {
      const id = idsByKey.get(key);
      if (id === undefined) throw new Error('Terrain exemplar pattern index was lost during deduplication');
      return id;
    }),
  }));
  return { patterns, sourceMaps: indexedMaps };
}

function createPatternLibrary(biome: TerrainWfcBiome): TerrainPatternLibrary {
  const measured = TERRAIN_EXEMPLARS.filter((exemplar) => exemplar.biome === biome);
  return measured.length
    ? createDemPatternLibrary(measured)
    : createAnalyticPatternLibrary(biome);
}

const patternLibraryCache = new Map<TerrainWfcBiome, TerrainPatternLibrary>();

function buildPatternLibrary(biome: TerrainWfcBiome): TerrainPatternLibrary {
  const cached = patternLibraryCache.get(biome);
  if (cached) return cached;
  const library = createPatternLibrary(biome);
  patternLibraryCache.set(biome, library);
  return library;
}

function weightedEntropy(domain: number[], patterns: Pattern[]): number {
  let total = 0, weightedLog = 0;
  for (const id of domain) {
    const weight = patterns[id].weight;
    total += weight;
    weightedLog += weight * Math.log(weight);
  }
  return total > 0 ? Math.log(total) - weightedLog / total : 0;
}

function chooseWeighted(domain: number[], patterns: Pattern[], random: () => number): number {
  let total = 0;
  for (const id of domain) total += patterns[id].weight;
  let roll = random() * total;
  for (const id of domain) {
    roll -= patterns[id].weight;
    if (roll <= 0) return id;
  }
  return domain[domain.length - 1];
}

interface EntropyEntry {
  cell: number;
  entropy: number;
  version: number;
  tie: number;
}

class EntropyHeap {
  private values: EntropyEntry[] = [];
  get length(): number { return this.values.length; }

  private before(a: EntropyEntry, b: EntropyEntry): boolean {
    if (Math.abs(a.entropy - b.entropy) > 1e-12) return a.entropy < b.entropy;
    return a.tie === b.tie ? a.cell < b.cell : a.tie < b.tie;
  }

  push(entry: EntropyEntry): void {
    let index = this.values.push(entry) - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.before(entry, this.values[parent])) break;
      this.values[index] = this.values[parent];
      index = parent;
    }
    this.values[index] = entry;
  }

  pop(): EntropyEntry | undefined {
    if (!this.values.length) return undefined;
    const root = this.values[0];
    const tail = this.values.pop()!;
    if (this.values.length) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= this.values.length) break;
        const child = right < this.values.length && this.before(this.values[right], this.values[left])
          ? right : left;
        if (!this.before(this.values[child], tail)) break;
        this.values[index] = this.values[child];
        index = child;
      }
      this.values[index] = tail;
    }
    return root;
  }
}

const compatibilityCache = new WeakMap<Pattern[], { right: Uint8Array; down: Uint8Array }>();

function collapsePatterns(
  seed: number,
  width: number,
  height: number,
  library: TerrainPatternLibrary,
  preferredSourceMapIndex?: number,
  preferredCropOrigin?: { x: number; y: number },
): CollapsedPatternField {
  const count = width * height;
  const patterns = library.patterns;
  const patternCount = patterns.length;
  let compatibility = compatibilityCache.get(patterns);
  if (!compatibility) {
    const right = new Uint8Array(patternCount * patternCount);
    const down = new Uint8Array(patternCount * patternCount);
    const leftGroups = new Map<string, number[]>();
    const topGroups = new Map<string, number[]>();
    const leftKey = (cells: number[]) => [cells[0], cells[1], cells[3], cells[4], cells[6], cells[7]].join(',');
    const topKey = (cells: number[]) => [cells[0], cells[1], cells[2], cells[3], cells[4], cells[5]].join(',');
    const rightKey = (cells: number[]) => [cells[1], cells[2], cells[4], cells[5], cells[7], cells[8]].join(',');
    const bottomKey = (cells: number[]) => [cells[3], cells[4], cells[5], cells[6], cells[7], cells[8]].join(',');
    for (let b = 0; b < patternCount; b++) {
      const left = leftKey(patterns[b].cells);
      const top = topKey(patterns[b].cells);
      const leftList = leftGroups.get(left) ?? [];
      leftList.push(b);
      leftGroups.set(left, leftList);
      const topList = topGroups.get(top) ?? [];
      topList.push(b);
      topGroups.set(top, topList);
    }
    // Exact overlap compatibility is indexed by six-cell edge signatures.
    // This avoids an O(P^2 * pattern-area) pairwise scan for the larger DEM atlas.
    for (let a = 0; a < patternCount; a++) {
      const rightMatches = leftGroups.get(rightKey(patterns[a].cells)) ?? [];
      for (const b of rightMatches) right[a * patternCount + b] = 1;
      const downMatches = topGroups.get(bottomKey(patterns[a].cells)) ?? [];
      for (const b of downMatches) down[a * patternCount + b] = 1;
    }
    compatibility = { right, down };
    compatibilityCache.set(patterns, compatibility);
  }
  const { right, down } = compatibility;
  const usableSourceMaps = library.sourceMaps.filter((source) => source.width >= width && source.height >= height);

  for (let attempt = 0; attempt < 12; attempt++) {
    const random = makeRandom(seed ^ Math.imul(attempt + 1, 0x9e3779b9));
    const versions = new Uint32Array(count);
    const entropyHeap = new EntropyHeap();

    // Start from a contiguous measured exemplar crop. Sparse fixed anchors
    // retain a known-valid solution while the remaining cells collapse freely.
    let preferred: Uint32Array | undefined;
    let selectedSource: SourcePatternMap | undefined;
    let sourceOriginX = 0, sourceOriginY = 0;
    if (usableSourceMaps.length) {
      const preferredMap = preferredSourceMapIndex === undefined
        ? undefined
        : usableSourceMaps[preferredSourceMapIndex % usableSourceMaps.length];
      const mapOrder = preferredMap
        ? [preferredMap, ...usableSourceMaps.filter((source) => source !== preferredMap)]
        : usableSourceMaps;
      let chosenCrop: { source: SourcePatternMap; x: number; y: number; range: number } | undefined;
      let bestCrop: typeof chosenCrop;
      if (preferredMap && preferredCropOrigin &&
          preferredCropOrigin.x >= 0 && preferredCropOrigin.y >= 0 &&
          preferredCropOrigin.x <= preferredMap.width - width &&
          preferredCropOrigin.y <= preferredMap.height - height) {
        chosenCrop = {
          source: preferredMap,
          x: preferredCropOrigin.x,
          y: preferredCropOrigin.y,
          range: 0,
        };
      }
      for (const source of (chosenCrop ? [] : mapOrder)) {
        const candidates: Array<{ source: SourcePatternMap; x: number; y: number; range: number }> = [];
        for (let oy = 0; oy <= source.height - height; oy++) {
          for (let ox = 0; ox <= source.width - width; ox++) {
            const values: number[] = [];
            let landCells = 0;
            const centreX = (width - 1) / 2, centreY = (height - 1) / 2;
            const centralRadius = Math.min(width, height) * 0.35;
            for (let y = 0; y < height; y++) {
              for (let x = 0; x < width; x++) {
                if (Math.hypot(x - centreX, y - centreY) > centralRadius) continue;
                const value = source.heights[(oy + y + 1) * source.heightSize + ox + x + 1];
                values.push(value);
                if (value > 0.05) landCells++;
              }
            }
            values.sort((a, b) => a - b);
            const p05 = values[Math.floor(values.length * 0.05)];
            const p95 = values[Math.floor(values.length * 0.95)];
            const range = p95 - p05;
            const landFraction = landCells / values.length;
            const candidate = { source, x: ox, y: oy, range };
            if (!bestCrop || candidate.range > bestCrop.range) bestCrop = candidate;
            if (range > 0.22 && landFraction > 0.80) candidates.push(candidate);
          }
        }
        if (candidates.length) {
          chosenCrop = candidates[Math.floor(random() * candidates.length)];
          break;
        }
      }
      chosenCrop ??= bestCrop;
      if (!chosenCrop) throw new Error('Measured exemplar atlas has no usable source crop');
      selectedSource = chosenCrop.source;
      sourceOriginX = chosenCrop.x;
      sourceOriginY = chosenCrop.y;
      preferred = new Uint32Array(count);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          preferred[y * width + x] = selectedSource.patternIds[(sourceOriginY + y) * selectedSource.width + sourceOriginX + x];
        }
      }
    }

    // Restrict each cell to patterns compatible with the source patch's
    // immediate neighbours. The exemplar assignment remains in every domain,
    // while impossible local combinations are excluded before propagation.
    const domains = Array.from({ length: count }, (_, cell) => {
      if (!preferred) return Array.from({ length: patternCount }, (__, id) => id);
      const x = cell % width, y = Math.floor(cell / width);
      const candidates: number[] = [];
      for (let candidate = 0; candidate < patternCount; candidate++) {
        let supported = true;
        if (x + 1 < width && !right[candidate * patternCount + preferred[cell + 1]]) supported = false;
        if (supported && x > 0 && !right[preferred[cell - 1] * patternCount + candidate]) supported = false;
        if (supported && y + 1 < height && !down[candidate * patternCount + preferred[cell + width]]) supported = false;
        if (supported && y > 0 && !down[preferred[cell - width] * patternCount + candidate]) supported = false;
        if (supported) candidates.push(candidate);
      }
      if (!candidates.length) throw new Error('Measured exemplar produced an empty local WFC domain');
      return candidates;
    });

    const propagate = (start: number, trackEntropy = true): boolean => {
      const queue = [start];
      const queued = new Uint8Array(count);
      queued[start] = 1;
      while (queue.length) {
        const cell = queue.shift()!;
        queued[cell] = 0;
        const x = cell % width, y = Math.floor(cell / width);
        const neighbours: Array<[number, 0 | 1 | 2 | 3]> = [];
        if (x + 1 < width) neighbours.push([cell + 1, 0]);
        if (x > 0) neighbours.push([cell - 1, 1]);
        if (y + 1 < height) neighbours.push([cell + width, 2]);
        if (y > 0) neighbours.push([cell - width, 3]);

        for (const [next, direction] of neighbours) {
          const source = domains[cell];
          const target = domains[next];
          const matrix = direction === 0 || direction === 1 ? right : down;
          const kept = target.filter((candidate) => {
            for (const support of source) {
              const valid = direction === 0 || direction === 2
                ? matrix[support * patternCount + candidate]
                : matrix[candidate * patternCount + support];
              if (valid) return true;
            }
            return false;
          });
          if (!kept.length) return false;
          if (kept.length !== target.length) {
            domains[next] = kept;
            versions[next]++;
            if (trackEntropy && kept.length > 1) {
              entropyHeap.push({
                cell: next,
                entropy: weightedEntropy(kept, patterns),
                version: versions[next],
                tie: random(),
              });
            }
            if (!queued[next]) { queue.push(next); queued[next] = 1; }
          }
        }
      }
      return true;
    };

    let failed = false;
    if (preferred) {
      const anchorRate = attempt === 11 ? 1 : Math.min(0.88, 0.55 + attempt * 0.03);
      const anchors: number[] = [];
      for (let cell = 0; cell < count; cell++) {
        if (random() < anchorRate) {
          domains[cell] = [preferred[cell]];
          versions[cell]++;
          anchors.push(cell);
        }
      }
      for (const anchor of anchors) {
        if (!propagate(anchor, false)) { failed = true; break; }
      }
    }
    if (failed) continue;

    for (let cell = 0; cell < count; cell++) {
      if (domains[cell].length > 1) {
        entropyHeap.push({
          cell,
          entropy: weightedEntropy(domains[cell], patterns),
          version: versions[cell],
          tie: random(),
        });
      }
    }

    while (true) {
      let cell = -1;
      while (entropyHeap.length) {
        const entry = entropyHeap.pop()!;
        if (entry.version === versions[entry.cell] && domains[entry.cell].length > 1) {
          cell = entry.cell;
          break;
        }
      }
      if (cell < 0) break;
      const preferredId = preferred?.[cell];
      const selected = preferredId !== undefined && domains[cell].includes(preferredId) && random() < 0.85
        ? preferredId
        : chooseWeighted(domains[cell], patterns, random);
      domains[cell] = [selected];
      versions[cell]++;
      if (!propagate(cell)) { failed = true; break; }
    }

    if (!failed && domains.every((domain) => domain.length === 1)) {
      const solution = domains.map((domain) => domain[0]);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const cell = y * width + x;
          if (x + 1 < width && !right[solution[cell] * patternCount + solution[cell + 1]]) {
            throw new Error('Terrain WFC emitted a horizontally incompatible pattern pair');
          }
          if (y + 1 < height && !down[solution[cell] * patternCount + solution[cell + width]]) {
            throw new Error('Terrain WFC emitted a vertically incompatible pattern pair');
          }
        }
      }
      let sourceHeights: Float32Array | undefined;
      if (selectedSource) {
        sourceHeights = new Float32Array(count);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            sourceHeights[y * width + x] = selectedSource.heights[
              (sourceOriginY + y + 1) * selectedSource.heightSize + sourceOriginX + x + 1
            ];
          }
        }
      }
      return {
        patternIds: solution,
        sourceHeights,
        sourceMapIndex: selectedSource ? library.sourceMaps.indexOf(selectedSource) : undefined,
        sourceCropOrigin: selectedSource ? { x: sourceOriginX, y: sourceOriginY } : undefined,
      };
    }
  }
  throw new Error('Slope-pattern terrain WFC could not find a consistent field after 12 deterministic seeded collapses');
}

function decodeSlope(code: number): [number, number] {
  if (code === FLAT_CODE) return [0, 0];
  const direction = Math.floor(code / MAGNITUDES.length);
  const band = code % MAGNITUDES.length;
  const angle = direction * Math.PI * 2 / DIRECTION_BINS;
  const magnitude = MAGNITUDES[band];
  return [Math.cos(angle) * magnitude, Math.sin(angle) * magnitude];
}

function integrateSlopes(codes: Int16Array, size: number, spacing: number): Float32Array {
  const gradients = Array.from(codes, decodeSlope);
  let current = new Float64Array(size * size);
  let next = new Float64Array(size * size);

  // Least-squares integration of the WFC slope field (discrete Poisson solve).
  // This reconciles small non-integrable cycles introduced by slope quantisation.
  for (let iteration = 0; iteration < 360; iteration++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        let sum = 0, terms = 0;
        if (x + 1 < size) { sum += current[i + 1] - gradients[i][0] * spacing; terms++; }
        if (x > 0) { sum += current[i - 1] + gradients[i - 1][0] * spacing; terms++; }
        if (y + 1 < size) { sum += current[i + size] - gradients[i][1] * spacing; terms++; }
        if (y > 0) { sum += current[i - size] + gradients[i - size][1] * spacing; terms++; }
        next[i] = terms ? sum / terms : 0;
      }
    }
    const swap = current; current = next; next = swap;
    let mean = 0;
    for (const value of current) mean += value;
    mean /= current.length;
    for (let i = 0; i < current.length; i++) current[i] -= mean;
  }

  // Keep the integrated field centred but do not min-max stretch it. Its
  // amplitude must remain comparable to the measured source elevations.
  return Float32Array.from(current);
}

function alignIntegratedHeightfield(integrated: Float32Array, source: Float32Array): Float32Array {
  let meanIntegrated = 0, meanSource = 0;
  for (let i = 0; i < integrated.length; i++) {
    meanIntegrated += integrated[i];
    meanSource += source[i];
  }
  meanIntegrated /= integrated.length;
  meanSource /= source.length;

  let variance = 0, covariance = 0;
  for (let i = 0; i < integrated.length; i++) {
    const a = integrated[i] - meanIntegrated;
    const b = source[i] - meanSource;
    variance += a * a;
    covariance += a * b;
  }
  const scale = variance > 1e-9 && covariance > 0 ? covariance / variance : 0;
  const output = new Float32Array(source.length);
  for (let i = 0; i < output.length; i++) {
    const reconstructed = meanSource + (integrated[i] - meanIntegrated) * scale;
    output[i] = Math.max(0.025, Math.min(0.98, source[i] * 0.70 + reconstructed * 0.30));
  }
  return output;
}

/**
 * Resamples and normalises the WFC heightfields without changing their topology.
 */
function resampleHeightfield(source: Float32Array, sourceSize: number, targetSize: number): Float32Array {
  const output = new Float32Array(targetSize * targetSize);
  for (let y = 0; y < targetSize; y++) {
    const gz = (y / (targetSize - 1)) * (sourceSize - 1);
    const y0 = Math.floor(gz), y1 = Math.min(sourceSize - 1, y0 + 1);
    const tz = gz - y0;
    for (let x = 0; x < targetSize; x++) {
      const gx = (x / (targetSize - 1)) * (sourceSize - 1);
      const x0 = Math.floor(gx), x1 = Math.min(sourceSize - 1, x0 + 1);
      const tx = gx - x0;
      const a = source[y0 * sourceSize + x0] * (1 - tx) + source[y0 * sourceSize + x1] * tx;
      const b = source[y1 * sourceSize + x0] * (1 - tx) + source[y1 * sourceSize + x1] * tx;
      output[y * targetSize + x] = a * (1 - tz) + b * tz;
    }
  }
  return output;
}

function normaliseHeightfield(values: Float32Array): Float32Array {
  let minimum = Infinity, maximum = -Infinity;
  for (const value of values) { minimum = Math.min(minimum, value); maximum = Math.max(maximum, value); }
  const range = Math.max(1e-6, maximum - minimum);
  const output = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) {
    output[i] = 0.025 + (values[i] - minimum) / range * 0.954;
  }
  return output;
}

/**
 * Synthesizes a deterministic heightfield using overlapping slope-pattern WFC.
 * Output is normalized to [0.025, 0.98] and is intended for bilinear upsampling.
 */
export function synthesizeTerrainWfc(
  seed: number,
  biome: TerrainWfcBiome,
  size = 17,
): Float32Array {
  if (!Number.isInteger(size) || size < 5 || size > 65) {
    throw new RangeError('Terrain WFC size must be an integer from 5 to 65');
  }
  const library = buildPatternLibrary(biome);
  const patterns = library.patterns;
  const biomeSalt = biome === 'alpine' ? 0x2c1b3c69 : 0x297a2d3f;
  const worldSeed = (seed ^ biomeSalt) >>> 0;
  let sourceMapIndex = library.sourceMaps.length ? worldSeed % library.sourceMaps.length : undefined;
  const solveScale = (
    scaleSeed: number,
    scaleSize: number,
    cropOrigin?: { x: number; y: number },
  ): { heights: Float32Array; cropOrigin?: { x: number; y: number } } => {
    const collapsed = collapsePatterns(scaleSeed, scaleSize, scaleSize, library, sourceMapIndex, cropOrigin);
    if (collapsed.sourceMapIndex !== undefined) sourceMapIndex = collapsed.sourceMapIndex;
    const codes = new Int16Array(scaleSize * scaleSize);
    for (let i = 0; i < collapsed.patternIds.length; i++) {
      codes[i] = patterns[collapsed.patternIds[i]].cells[4];
    }
    const integrated = integrateSlopes(codes, scaleSize, 10.04 / (scaleSize - 1));
    const heights = collapsed.sourceHeights
      ? alignIntegratedHeightfield(integrated, collapsed.sourceHeights)
      : normaliseHeightfield(integrated);
    return { heights, cropOrigin: collapsed.sourceCropOrigin };
  };

  // The exemplar vocabulary is sampled from a contiguous 29x29 source lattice.
  // All scales use nested crops of one measured landform so their structures
  // reinforce one another rather than blending unrelated patches.
  const fineSize = Math.min(size, 25);
  const fineResult = solveScale(worldSeed, fineSize);
  const fine = fineResult.heights;
  if (fineSize <= 9) return fineSize === size ? fine : resampleHeightfield(fine, fineSize, size);

  const coarseSize = 9;
  const middleSize = Math.min(fineSize, 17);
  const origin = fineResult.cropOrigin;
  const middleOrigin = origin
    ? { x: origin.x + Math.floor((fineSize - middleSize) / 2), y: origin.y + Math.floor((fineSize - middleSize) / 2) }
    : undefined;
  const coarseOrigin = origin
    ? { x: origin.x + Math.floor((fineSize - coarseSize) / 2), y: origin.y + Math.floor((fineSize - coarseSize) / 2) }
    : undefined;
  const coarse = resampleHeightfield(
    solveScale(worldSeed ^ 0x6d2b79f5, coarseSize, coarseOrigin).heights, coarseSize, size,
  );
  const middle = resampleHeightfield(
    solveScale(worldSeed ^ 0x51ed270b, middleSize, middleOrigin).heights, middleSize, size,
  );
  const fineResampled = fineSize === size ? fine : resampleHeightfield(fine, fineSize, size);
  const combined = new Float32Array(size * size);
  for (let i = 0; i < combined.length; i++) {
    combined[i] = coarse[i] * 0.40 + middle[i] * 0.35 + fineResampled[i] * 0.25;
  }
  if (library.sourceMaps.length) {
    return Float32Array.from(combined, (value) => Math.max(0.025, Math.min(0.98, value)));
  }
  return normaliseHeightfield(combined);
}
