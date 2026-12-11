import * as THREE from 'three';
import type { GeneratedTerrainField } from '../worldgen/generatedTerrainField';

function fract(x: number): number {
  return x - Math.floor(x);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Exact deterministic match of Dave Hoskins' hash12 in common.glsl.ts
 */
function hash12(px: number, py: number): number {
  let p3x = fract(px * 0.1031);
  let p3y = fract(py * 0.1031);
  let p3z = fract(px * 0.1031);
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  p3x += d;
  p3y += d;
  p3z += d;
  return fract((p3x + p3y) * p3z);
}

export function valueNoise2D(px: number, py: number): number {
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash12(ix, iy);
  const b = hash12(ix + 1, iy);
  const c = hash12(ix, iy + 1);
  const d = hash12(ix + 1, iy + 1);

  return mix(mix(a, b, ux), mix(c, d, ux), uy);
}

export function fbm2D(px: number, py: number): number {
  let v = 0;
  let a = 0.5;
  let x = px;
  let y = py;
  for (let i = 0; i < 4; i++) {
    v += a * valueNoise2D(x, y);
    // GLSL mat2(0.8, 0.6, -0.6, 0.8) is column-major:
    // x' = 0.8*x - 0.6*y; y' = 0.6*x + 0.8*y.
    // Keep this CPU mirror bit-for-bit aligned with COMMON_ATMOS_GLSL3.
    const nx = 0.8 * x - 0.6 * y;
    const ny = 0.6 * x + 0.8 * y;
    x = nx * 2.03 + 17.1;
    y = ny * 2.03 + 31.7;
    a *= 0.5;
  }
  return v;
}

/**
 * Exact CPU mirror of GLSL globeTerrainHeight(vec2 xz) inside the Snowglobe.
 */
export function globeTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const radialMask = smoothstep(4.88, 2.2, r);
  if (radialMask <= 0.001) return -0.35;

  const ridgeBase = fbm2D(x * 0.42 + 2.7, z * 0.42 + 1.9);
  const sharpPeaks = 1.0 - Math.abs(fbm2D(x * 0.78 - 4.2, z * 0.78 - 3.1) * 2.0 - 1.0);
  const dx1 = x + 0.55;
  const dz1 = z + 0.35;
  const centralMassif = Math.exp(-(dx1 * dx1 + dz1 * dz1) * 0.24) * 1.15;

  const dx2 = x - 1.65;
  const dz2 = z - 0.85;
  const secondaryPeak = Math.exp(-(dx2 * dx2 + dz2 * dz2) * 0.42) * 0.82;

  const fjordAxis = x * 0.55 - z * 0.8 + 0.3;
  const fjordCut = Math.exp(-(fjordAxis * fjordAxis) * 1.8) * 0.48;

  const h =
    ridgeBase * 0.75 +
    sharpPeaks * sharpPeaks * 0.85 +
    centralMassif +
    secondaryPeak -
    fjordCut -
    0.34;
  return mix(-0.32, h, radialMask);
}

export function generatedTerrainNormal(field: GeneratedTerrainField, x: number, z: number): [number, number, number] {
  const e = 0.035;
  const hL = field.sampleHeight(x - e, z);
  const hR = field.sampleHeight(x + e, z);
  const hD = field.sampleHeight(x, z - e);
  const hU = field.sampleHeight(x, z + e);
  const nx = hL - hR;
  const ny = 2.0 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/**
 * Builds a circular terrain + fjord sea depth-proxy BufferGeometry so
 * hardware Z-buffering occludes 3D flora behind mountain ridges cleanly.
 */
export function buildTerrainDepthProxyGeometry(rings = 56, sectors = 72, maxRadius = 5.02, field?: GeneratedTerrainField): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  // Center vertex
  const heightAt = (x: number, z: number) => field ? field.sampleHeight(x, z) : globeTerrainHeight(x, z);
  positions.push(0, Math.max(0.0, heightAt(0, 0)), 0);

  for (let rIdx = 1; rIdx <= rings; rIdx++) {
    const r = (rIdx / rings) * maxRadius;
    for (let sIdx = 0; sIdx < sectors; sIdx++) {
      const theta = (sIdx / sectors) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = Math.max(0.0, heightAt(x, z));
      positions.push(x, y, z);
    }
  }

  // Inner fan
  for (let sIdx = 0; sIdx < sectors; sIdx++) {
    const next = (sIdx + 1) % sectors;
    indices.push(0, 1 + next, 1 + sIdx);
  }

  // Outer rings
  for (let rIdx = 1; rIdx < rings; rIdx++) {
    const rowStart = 1 + (rIdx - 1) * sectors;
    const nextRowStart = 1 + rIdx * sectors;
    for (let sIdx = 0; sIdx < sectors; sIdx++) {
      const next = (sIdx + 1) % sectors;
      const a = rowStart + sIdx;
      const b = rowStart + next;
      const c = nextRowStart + sIdx;
      const d = nextRowStart + next;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}
