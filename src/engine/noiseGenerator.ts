import * as THREE from 'three';
import { mulberry32 } from '../simulation/prng';

export interface ProceduralTextureSet {
  shapeNoise: THREE.Data3DTexture;
  detailNoise: THREE.Data3DTexture;
  blueNoise: THREE.DataTexture;
  weatherMap: THREE.DataTexture;
  seed: number;
  dispose: () => void;
}

function buildPermTable(rng: () => number): Uint8Array {
  const p = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  return p;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function grad3(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

function periodicPerlin3D(
  x: number,
  y: number,
  z: number,
  period: number,
  perm: Uint8Array
): number {
  const px = x * period;
  const py = y * period;
  const pz = z * period;

  const xi0 = Math.floor(px);
  const yi0 = Math.floor(py);
  const zi0 = Math.floor(pz);

  const xf = px - xi0;
  const yf = py - yi0;
  const zf = pz - zi0;

  const u = fade(xf);
  const v = fade(yf);
  const w = fade(zf);

  const x0 = ((xi0 % period) + period) % period;
  const y0 = ((yi0 % period) + period) % period;
  const z0 = ((zi0 % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const z1 = (z0 + 1) % period;

  const X0 = x0 & 255;
  const X1 = x1 & 255;
  const Y0 = y0 & 255;
  const Y1 = y1 & 255;
  const Z0 = z0 & 255;
  const Z1 = z1 & 255;

  const A = perm[X0] + Y0;
  const AA = perm[A & 255] + Z0;
  const AB = perm[A & 255] + Z1;
  const B = perm[X1] + Y0;
  const BA = perm[B & 255] + Z0;
  const BB = perm[B & 255] + Z1;
  const C = perm[X0] + Y1;
  const CA = perm[C & 255] + Z0;
  const CB = perm[C & 255] + Z1;
  const D = perm[X1] + Y1;
  const DA = perm[D & 255] + Z0;
  const DB = perm[D & 255] + Z1;

  const g000 = grad3(perm[AA & 255], xf, yf, zf);
  const g100 = grad3(perm[BA & 255], xf - 1, yf, zf);
  const g010 = grad3(perm[CA & 255], xf, yf - 1, zf);
  const g110 = grad3(perm[DA & 255], xf - 1, yf - 1, zf);
  const g001 = grad3(perm[AB & 255], xf, yf, zf - 1);
  const g101 = grad3(perm[BB & 255], xf - 1, yf, zf - 1);
  const g011 = grad3(perm[CB & 255], xf, yf - 1, zf - 1);
  const g111 = grad3(perm[DB & 255], xf - 1, yf - 1, zf - 1);

  const nx00 = g000 + u * (g100 - g000);
  const nx10 = g010 + u * (g110 - g010);
  const nx01 = g001 + u * (g101 - g001);
  const nx11 = g011 + u * (g111 - g011);

  const nxy0 = nx00 + v * (nx10 - nx00);
  const nxy1 = nx01 + v * (nx11 - nx01);

  return 0.5 + 0.5 * (nxy0 + w * (nxy1 - nxy0));
}

class WorleyGrid3D {
  public readonly period: number;
  private readonly pts: Float32Array;

  constructor(period: number, rng: () => number) {
    this.period = period;
    const count = period * period * period;
    this.pts = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) {
      this.pts[i] = rng();
    }
  }

  public sample(u: number, v: number, w: number): number {
    const p = this.period;
    const fx = u * p;
    const fy = v * p;
    const fz = w * p;

    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);

    const lx = fx - ix;
    const ly = fy - iy;
    const lz = fz - iz;

    let minDistSq = 4.0;
    const pts = this.pts;

    for (let dz = -1; dz <= 1; dz++) {
      const cz = (iz + dz + p) % p;
      const zOff = cz * p * p;
      for (let dy = -1; dy <= 1; dy++) {
        const cy = (iy + dy + p) % p;
        const yOff = zOff + cy * p;
        for (let dx = -1; dx <= 1; dx++) {
          const cx = (ix + dx + p) % p;
          const idx = (yOff + cx) * 3;
          const px = dx + pts[idx] - lx;
          const py = dy + pts[idx + 1] - ly;
          const pz = dz + pts[idx + 2] - lz;
          const dSq = px * px + py * py + pz * pz;
          if (dSq < minDistSq) minDistSq = dSq;
        }
      }
    }

    const d = Math.sqrt(minDistSq);
    return Math.max(0, Math.min(1, 1.0 - d));
  }
}

function remap(v: number, oldMin: number, oldMax: number, newMin: number, newMax: number): number {
  return newMin + ((v - oldMin) / (oldMax - oldMin)) * (newMax - newMin);
}

function generateShapeNoise3D(seed: number): THREE.Data3DTexture {
  const size = 64;
  const data = new Uint8Array(size * size * size * 4);
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const perm = buildPermTable(rng);

  const w4 = new WorleyGrid3D(4, rng);
  const w8 = new WorleyGrid3D(8, rng);
  const w12 = new WorleyGrid3D(12, rng);
  const w16 = new WorleyGrid3D(16, rng);

  const inv = 1 / size;
  let ptr = 0;

  for (let z = 0; z < size; z++) {
    const wz = (z + 0.5) * inv;
    for (let y = 0; y < size; y++) {
      const wy = (y + 0.5) * inv;
      for (let x = 0; x < size; x++) {
        const wx = (x + 0.5) * inv;

        // Perlin FBM (3 octaves, periodic)
        const p0 = periodicPerlin3D(wx, wy, wz, 4, perm);
        const p1 = periodicPerlin3D(wx, wy, wz, 8, perm);
        const p2 = periodicPerlin3D(wx, wy, wz, 16, perm);
        const perlinFbm = p0 * 0.625 + p1 * 0.25 + p2 * 0.125;

        const g4 = w4.sample(wx, wy, wz);
        const g8 = w8.sample(wx, wy, wz);
        const g12 = w12.sample(wx, wy, wz);
        const g16 = w16.sample(wx, wy, wz);

        const worleyBase = g4 * 0.625 + g8 * 0.25 + g12 * 0.125;
        const perlinExpanded = Math.max(0, Math.min(1, (perlinFbm - 0.28) / 0.44));
        const perlinWorley = Math.max(
          0,
          Math.min(1, perlinExpanded * 0.58 + worleyBase * 0.56 - 0.08)
        );

        data[ptr++] = (perlinWorley * 255) | 0;
        data[ptr++] = (g8 * 255) | 0;
        data[ptr++] = (g12 * 255) | 0;
        data[ptr++] = (g16 * 255) | 0;
      }
    }
  }

  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

function generateDetailNoise3D(seed: number): THREE.Data3DTexture {
  const size = 32;
  const data = new Uint8Array(size * size * size * 4);
  const rng = mulberry32(seed ^ 0x517cc1b7);
  const perm = buildPermTable(rng);

  const w6 = new WorleyGrid3D(6, rng);
  const w10 = new WorleyGrid3D(10, rng);
  const w14 = new WorleyGrid3D(14, rng);

  const inv = 1 / size;
  let ptr = 0;

  for (let z = 0; z < size; z++) {
    const wz = (z + 0.5) * inv;
    for (let y = 0; y < size; y++) {
      const wy = (y + 0.5) * inv;
      for (let x = 0; x < size; x++) {
        const wx = (x + 0.5) * inv;

        const r = w6.sample(wx, wy, wz);
        const g = w10.sample(wx, wy, wz);
        const b = w14.sample(wx, wy, wz);
        const perlinWarpScalar = periodicPerlin3D(wx, wy, wz, 6, perm);

        data[ptr++] = (r * 255) | 0;
        data[ptr++] = (g * 255) | 0;
        data[ptr++] = (b * 255) | 0;
        data[ptr++] = (perlinWarpScalar * 255) | 0;
      }
    }
  }

  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a tileable 64x64 Blue-Noise-like spatial dither texture using
 * periodic high-pass spectral relaxation (4 passes of Gaussian subtraction + rank equalization).
 */
function generateBlueNoise2D(seed: number): THREE.DataTexture {
  const size = 64;
  const count = size * size;
  const rng = mulberry32(seed ^ 0x27d4eb2f);
  const field = new Float32Array(count);
  const blurred = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    field[i] = rng();
  }

  // Iterative high-pass filtering to push energy into high frequencies (blue spectrum)
  for (let iter = 0; iter < 5; iter++) {
    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) & 63;
      const yp = (y + 1) & 63;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) & 63;
        const xp = (x + 1) & 63;
        const avg =
          (field[ym * size + xm] +
            field[ym * size + x] * 2 +
            field[ym * size + xp] +
            field[y * size + xm] * 2 +
            field[y * size + x] * 4 +
            field[y * size + xp] * 2 +
            field[yp * size + xm] +
            field[yp * size + x] * 2 +
            field[yp * size + xp]) /
          16.0;
        blurred[y * size + x] = field[y * size + x] - avg * 0.72;
      }
    }
    for (let i = 0; i < count; i++) field[i] = blurred[i];
  }

  // Rank-order equalization to uniform [0, 1] histogram
  const indices = new Uint16Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  indices.sort((a, b) => field[a] - field[b]);

  const data = new Uint8Array(count * 4);
  for (let rank = 0; rank < count; rank++) {
    const idx = indices[rank];
    const val = Math.floor((rank / (count - 1)) * 255);
    const val2 = Math.floor((((rank * 1619) % count) / (count - 1)) * 255);
    const p = idx * 4;
    data[p] = val;
    data[p + 1] = val2;
    data[p + 2] = (val + 128) & 255;
    data[p + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function generateWeatherMap2D(seed: number): THREE.DataTexture {
  const size = 256;
  const rng = mulberry32(seed ^ 0x85ebca6b);
  const perm = buildPermTable(rng);
  const data = new Uint8Array(size * size * 4);
  const inv = 1 / size;

  let ptr = 0;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * inv;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * inv;

      // Macro cloud coverage (smooth multi-scale FBM)
      const c1 = periodicPerlin3D(u, v, 0.13, 3, perm);
      const c2 = periodicPerlin3D(u, v, 0.37, 6, perm);
      const c3 = periodicPerlin3D(u, v, 0.71, 12, perm);
      const coverage = c1 * 0.6 + c2 * 0.28 + c3 * 0.12;

      // Moisture / storm pocket
      const m1 = periodicPerlin3D(u, v, 0.55, 2, perm);
      const m2 = periodicPerlin3D(u, v, 0.89, 5, perm);
      const moisture = m1 * 0.65 + m2 * 0.35;

      // Cloud type / height modulation
      const t1 = periodicPerlin3D(u, v, 0.24, 4, perm);
      const t2 = periodicPerlin3D(u, v, 0.62, 9, perm);
      const heightVar = t1 * 0.68 + t2 * 0.32;

      // Scalar flow-noise signal; this channel is not a vector field.
      const flowSignal = periodicPerlin3D(u, v, 0.44, 5, perm);

      data[ptr++] = Math.floor(Math.max(0, Math.min(1, coverage)) * 255);
      data[ptr++] = Math.floor(Math.max(0, Math.min(1, moisture)) * 255);
      data[ptr++] = Math.floor(Math.max(0, Math.min(1, heightVar)) * 255);
      data[ptr++] = Math.floor(Math.max(0, Math.min(1, flowSignal)) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureSet(seed: number): ProceduralTextureSet {
  const shapeNoise = generateShapeNoise3D(seed);
  const detailNoise = generateDetailNoise3D(seed);
  const blueNoise = generateBlueNoise2D(seed);
  const weatherMap = generateWeatherMap2D(seed);

  return {
    shapeNoise,
    detailNoise,
    blueNoise,
    weatherMap,
    seed,
    dispose: () => {
      shapeNoise.dispose();
      detailNoise.dispose();
      blueNoise.dispose();
      weatherMap.dispose();
    },
  };
}
