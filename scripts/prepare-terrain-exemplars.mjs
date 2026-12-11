import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';

const OUTPUT = 'src/engine/worldgen/terrainExemplarAtlas.generated.ts';
const SIZE = 65;
const TILE_SOURCES = [
  { tile: 'N45E006', biome: 'alpine', name: 'French-Italian Alps' },
  { tile: 'N46E007', biome: 'alpine', name: 'Western Alps' },
  { tile: 'S29E029', biome: 'tropical_subtropical', name: 'Maloti-Drakensberg' },
  { tile: 'S23E030', biome: 'tropical_subtropical', name: 'Southern African plateau' },
  { tile: 'N00E023', biome: 'tropical_subtropical', name: 'Congo Basin' },
  { tile: 'S13W078', biome: 'tropical_subtropical', name: 'Tropical Andes' },
];

function tileUrl(tile) {
  const prefix = tile.slice(0, 3);
  return `https://elevation-tiles-prod.s3.amazonaws.com/skadi/${prefix}/${tile}.hgt.gz`;
}

async function downloadTile(tile) {
  const url = tileUrl(tile);
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`SRTM tile ${tile} download failed: HTTP ${response.status}`);
  const compressed = Buffer.from(await response.arrayBuffer());
  const raw = gunzipSync(compressed);
  const sampleCount = raw.byteLength / 2;
  const side = Math.round(Math.sqrt(sampleCount));
  if (!Number.isInteger(side) || side * side !== sampleCount || (side !== 3601 && side !== 1201)) {
    throw new Error(`SRTM tile ${tile} has unsupported HGT dimensions: ${raw.byteLength} bytes`);
  }
  return { raw, side, url };
}

function readSample(raw, side, row, column) {
  const r = Math.max(0, Math.min(side - 1, row));
  const c = Math.max(0, Math.min(side - 1, column));
  const value = raw.readInt16BE((r * side + c) * 2);
  return value === -32768 ? null : value;
}

function sampleBilinear(raw, side, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(side - 1, x0 + 1), y1 = Math.min(side - 1, y0 + 1);
  const tx = x - x0, ty = y - y0;
  const corners = [
    [readSample(raw, side, y0, x0), (1 - tx) * (1 - ty)],
    [readSample(raw, side, y0, x1), tx * (1 - ty)],
    [readSample(raw, side, y1, x0), (1 - tx) * ty],
    [readSample(raw, side, y1, x1), tx * ty],
  ];
  let weighted = 0, weight = 0;
  for (const [value, w] of corners) {
    if (value !== null && w > 0) { weighted += value * w; weight += w; }
  }
  if (weight > 0) return weighted / weight;

  // Void fallback: search a bounded neighbourhood for the nearest valid post.
  for (let radius = 1; radius <= 8; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const value = readSample(raw, side, Math.round(y) + dy, Math.round(x) + dx);
        if (value !== null) return value;
      }
    }
  }
  throw new Error('SRTM void has no valid neighbour within eight source posts');
}

function percentile(sorted, fraction) {
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))];
}

function sampleTile(definition, tile) {
  const values = new Float64Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const sourceY = (y / (SIZE - 1)) * (tile.side - 1);
    for (let x = 0; x < SIZE; x++) {
      const sourceX = (x / (SIZE - 1)) * (tile.side - 1);
      values[y * SIZE + x] = Math.max(0, sampleBilinear(tile.raw, tile.side, sourceX, sourceY));
    }
  }
  const latitude = (definition.tile[0] === 'S' ? -1 : 1) * (Number(definition.tile.slice(1, 3)) + 0.5);
  return { definition, url: tile.url, latitude, values };
}

function buildExemplar(sampled, range) {
  const { definition, url, latitude, values } = sampled;
  const [low, high] = range;
  if (!(high > low)) throw new Error(`Biome ${definition.biome} has insufficient shared SRTM relief`);
  const elevations = Array.from(values, (value) =>
    Number(Math.max(0, Math.min(1, (value - low) / (high - low))).toFixed(5))
  );
  return {
    name: definition.name,
    biome: definition.biome,
    latitude,
    width: SIZE,
    height: SIZE,
    normalisationLowMeters: Number(low.toFixed(2)),
    normalisationHighMeters: Number(high.toFixed(2)),
    elevations,
    source: `${url} (SRTM 1 arc-second HGT; EGM96; shared per-biome p02-p98 normalisation)`,
  };
}

const sampledTiles = [];
for (const definition of TILE_SOURCES) {
  process.stdout.write(`Downloading and sampling ${definition.tile} ... `);
  const tile = await downloadTile(definition.tile);
  sampledTiles.push(sampleTile(definition, tile));
  process.stdout.write(`ok (${tile.side}x${tile.side} -> ${SIZE}x${SIZE})\\n`);
}

const biomeRanges = new Map();
for (const biome of ['alpine', 'tropical_subtropical']) {
  const values = sampledTiles
    .filter((tile) => tile.definition.biome === biome)
    .flatMap((tile) => Array.from(tile.values));
  values.sort((a, b) => a - b);
  biomeRanges.set(biome, [percentile(values, 0.02), percentile(values, 0.98)]);
}
const exemplars = sampledTiles.map((tile) => buildExemplar(tile, biomeRanges.get(tile.definition.biome)));

const source = `/**
 * Generated from public SRTM 1 arc-second HGT tiles by
 * scripts/prepare-terrain-exemplars.mjs. Do not edit by hand.
 * Source posts are north-to-south; each biome shares one p02-p98 elevation range.
 */
export type TerrainExemplarBiome = 'alpine' | 'tropical_subtropical';

export interface TerrainExemplarData {
  readonly name: string;
  readonly biome: TerrainExemplarBiome;
  readonly latitude: number;
  readonly normalisationLowMeters: number;
  readonly normalisationHighMeters: number;
  readonly width: number;
  readonly height: number;
  /** Row-major, north-to-south, normalised elevation samples in [0, 1]. */
  readonly elevations: readonly number[];
  readonly source: string;
}

export const TERRAIN_EXEMPLARS: readonly TerrainExemplarData[] = ${JSON.stringify(exemplars)} as const;
`;

await mkdir(dirname(OUTPUT), { recursive: true });
await writeFile(OUTPUT, source, 'utf8');
process.stdout.write(`Wrote ${exemplars.length} measured terrain exemplars to ${OUTPUT}\n`);
