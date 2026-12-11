/**
 * Generated terrain exemplar data.
 *
 * Rebuild with scripts/prepare-terrain-exemplars.mjs. The empty default keeps
 * the analytical fallback available until the measured SRTM atlas is imported.
 */
export type TerrainExemplarBiome = 'alpine' | 'tropical_subtropical';

export interface TerrainExemplarData {
  readonly name: string;
  readonly biome: TerrainExemplarBiome;
  readonly width: number;
  readonly height: number;
  /** Row-major, north-to-south, normalised elevation samples in [0, 1]. */
  readonly elevations: readonly number[];
  readonly source: string;
}

export const TERRAIN_EXEMPLARS: readonly TerrainExemplarData[] = [];
