import * as THREE from 'three';
import { mulberry32 } from '../../simulation/prng';

export type FloraSpeciesId =
  | 'birch'
  | 'oak'
  | 'spruce'
  | 'pine'
  | 'krummholz'
  | 'fern'
  | 'shrub'
  | 'reed'
  | 'grass'
  | 'moss'
  | 'lichen'
  | 'alpine_rosette'
  | 'ficus'
  | 'monstera'
  | 'alocasia'
  | 'croton'
  | 'palm'
  | 'tropical_fern'
  | 'banana'
  | 'bird_of_paradise'
  | 'tree_fern'
  | 'dwarf_willow'
  | 'bilberry';

export interface FloraMeshBuilder {
  positions: number[];
  normals: number[];
  colors: number[];
  uvs: number[];
  windWeights: number[];
  matKinds: number[];
  indices: number[];
}

function createBuilder(): FloraMeshBuilder {
  return {
    positions: [],
    normals: [],
    colors: [],
    uvs: [],
    windWeights: [],
    matKinds: [],
    indices: [],
  };
}

function finalizeBuilder(b: FloraMeshBuilder): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b.colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geo.setAttribute('aWindWeight', new THREE.Float32BufferAttribute(b.windWeights, 1));
  geo.setAttribute('aMatKind', new THREE.Float32BufferAttribute(b.matKinds, 1));
  geo.setIndex(b.indices);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

function pushVertex(
  b: FloraMeshBuilder,
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  r: number,
  g: number,
  bl: number,
  u: number,
  v: number,
  wind: number,
  matKind: number
): number {
  const idx = b.positions.length / 3;
  b.positions.push(px, py, pz);
  const len = Math.hypot(nx, ny, nz) || 1;
  b.normals.push(nx / len, ny / len, nz / len);
  b.colors.push(r, g, bl);
  b.uvs.push(u, v);
  b.windWeights.push(wind);
  b.matKinds.push(matKind);
  return idx;
}

/**
 * Adds a smooth tapered branch segment with perpendicular transport frame
 */
function addTaperedTubeSegment(
  b: FloraMeshBuilder,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  r0: number,
  r1: number,
  sides: number,
  barkCol0: [number, number, number],
  barkCol1: [number, number, number],
  w0: number,
  w1: number,
  matKind = 0
): void {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  if (len < 1e-5) return;
  dir.divideScalar(len);

  const ref = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const uAxis = new THREE.Vector3().crossVectors(ref, dir).normalize();
  const vAxis = new THREE.Vector3().crossVectors(dir, uAxis).normalize();

  const ring0: number[] = [];
  const ring1: number[] = [];

  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const nx = uAxis.x * ca + vAxis.x * sa;
    const ny = uAxis.y * ca + vAxis.y * sa;
    const nz = uAxis.z * ca + vAxis.z * sa;

    ring0.push(
      pushVertex(
        b,
        p0.x + nx * r0,
        p0.y + ny * r0,
        p0.z + nz * r0,
        nx,
        ny,
        nz,
        barkCol0[0],
        barkCol0[1],
        barkCol0[2],
        i / sides,
        0,
        w0,
        matKind
      )
    );
    ring1.push(
      pushVertex(
        b,
        p1.x + nx * r1,
        p1.y + ny * r1,
        p1.z + nz * r1,
        nx,
        ny,
        nz,
        barkCol1[0],
        barkCol1[1],
        barkCol1[2],
        i / sides,
        1,
        w1,
        matKind
      )
    );
  }

  for (let i = 0; i < sides; i++) {
    const a = ring0[i];
    const c = ring0[i + 1];
    const d = ring1[i];
    const e = ring1[i + 1];
    // Match triangle winding to the outward radial normals. With FrontSide
    // material culling, the old winding removed the trunk and branch tubes.
    b.indices.push(a, e, d, a, c, e);
  }
}

/**
 * Builds botanical surfel splats: thin, curved, leaf-shaped laminae with
 * explicit silhouettes and organ-local UVs. These retain a real surface
 * normal and wind response, unlike camera-facing billboards or volumetric
 * Gaussian blobs. Broadleaf rosettes use individual ovate leaves; conifers
 * use bundles of narrow, tapered needle splats.
 */
function addFoliageRosette(
  b: FloraMeshBuilder,
  center: THREE.Vector3,
  radius: number,
  planes: number,
  colBase: [number, number, number],
  colTip: [number, number, number],
  wind: number,
  matKind: number,
  rng: () => number,
  droop = 0.08
): void {
  const isNeedle = matKind > 1.5 && matKind < 2.5;
  const stations = [0, 0.25, 0.75, 1];
  const across = [-1, 0, 1];
  const splatsPerPlane = isNeedle ? 2 : 1;

  for (let p = 0; p < planes; p++) {
    for (let s = 0; s < splatsPerPlane; s++) {
      const yaw = p * Math.PI * (3 - Math.sqrt(5))
        + (isNeedle ? (s / splatsPerPlane) * Math.PI * 2 : 0)
        + (rng() - 0.5) * (isNeedle ? 0.72 : 0.42);
      const tilt = isNeedle ? 0.18 + rng() * 0.62 : 0.24 + rng() * 0.62;
      const scale = radius * (isNeedle ? 0.48 + rng() * 0.44 : 0.86 + rng() * 0.28);
      const length = scale * (isNeedle ? 1.72 : 1.82);
      const halfWidth = scale * (isNeedle ? 0.052 : 0.235);

      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const forward = new THREE.Vector3(-sy * ct, st, -cy * ct).normalize();
      const right = new THREE.Vector3(cy, 0, -sy).normalize();
      const normal = new THREE.Vector3().crossVectors(right, forward).normalize();
      const azimuth = rng() * Math.PI * 2;
      const radial = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
      const base = center.clone()
        .addScaledVector(radial, isNeedle ? radius * (0.12 + s * 0.035) : radius * 0.10)
        .addScaledVector(forward, -length * (isNeedle ? 0.10 : 0.16));
      const first = b.positions.length / 3;

      for (let i = 0; i < stations.length; i++) {
        const t = stations[i];
        const taper = Math.pow(Math.max(0, Math.sin(Math.PI * t)), isNeedle ? 0.72 : 0.78);
        const localHalfWidth = halfWidth * (isNeedle
          ? 0.015 + taper * 0.985
          : 0.008 + taper * 0.992);
        const centreline = base.clone()
          .addScaledVector(forward, length * t)
          .addScaledVector(normal, Math.sin(Math.PI * t) * scale * (isNeedle ? 0.025 : 0.105))
          .add(new THREE.Vector3(0, -droop * scale * t * t, 0));

        for (let j = 0; j < across.length; j++) {
          const side = across[j];
          const camber = (1 - side * side) * scale * (isNeedle ? 0.008 : 0.045);
          const point = centreline.clone()
            .addScaledVector(right, side * localHalfWidth)
            .addScaledVector(normal, camber);
          const tipMix = Math.pow(t, isNeedle ? 0.82 : 0.72);
          const colour = [
            colBase[0] * (1 - tipMix) + colTip[0] * tipMix,
            colBase[1] * (1 - tipMix) + colTip[1] * tipMix,
            colBase[2] * (1 - tipMix) + colTip[2] * tipMix,
          ];
          pushVertex(
            b, point.x, point.y, point.z,
            normal.x, normal.y, normal.z,
            colour[0], colour[1], colour[2],
            (side + 1) * 0.5, t,
            Math.min(1, wind * (0.78 + t * 0.42)),
            matKind
          );
        }
      }

      for (let i = 0; i < stations.length - 1; i++) {
        const row0 = first + i * across.length;
        const row1 = row0 + across.length;
        for (let j = 0; j < across.length - 1; j++) {
          const a = row0 + j;
          const c = row0 + j + 1;
          const d = row1 + j;
          const e = row1 + j + 1;
          // Winding follows the outward botanical lamina normal.
          b.indices.push(a, c, d, c, e, d);
        }
      }
    }
  }
}

/**
 * ALGORITHM 1: Space Colonization Algorithm (Runions et al., 2007)
 * + Murray's Pipe Model Law (r_p^2.2 = sum r_c^2.2)
 * Generates organic branching Birch & Montane Oak trees.
 */
interface ScNode {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  parent: number;
  children: number[];
  radius: number;
  depth: number;
}

export function generateSpaceColonizationTree(
  variant: 'birch' | 'oak',
  seed: number
): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();

  const isBirch = variant === 'birch';
  const trunkHeight = isBirch ? 0.34 : 0.24;
  const crownCenterY = isBirch ? 0.56 : 0.46;
  const crownRx = isBirch ? 0.21 : 0.29;
  const crownRy = isBirch ? 0.26 : 0.21;
  const attractorCount = isBirch ? 130 : 155;
  const stepLen = 0.048;
  const influenceDist = 0.26;
  const killDist = 0.065;

  // 1. Scatter 3D biological crown attractors inside sculpted ellipsoid
  const attractors: THREE.Vector3[] = [];
  for (let i = 0; i < attractorCount; i++) {
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const rad = Math.cbrt(rng());
    const x = Math.sin(phi) * Math.cos(theta) * rad * crownRx;
    const y = crownCenterY + Math.cos(phi) * rad * crownRy;
    const z = Math.sin(phi) * Math.sin(theta) * rad * crownRx;
    attractors.push(new THREE.Vector3(x, y, z));
  }

  // 2. Grow trunk from grounded root flare (-0.025) up to crown base
  const nodes: ScNode[] = [];
  const rootPos = new THREE.Vector3(0, -0.025, 0);
  nodes.push({
    pos: rootPos,
    dir: new THREE.Vector3(0, 1, 0),
    parent: -1,
    children: [],
    radius: 0.01,
    depth: 0,
  });

  let currIdx = 0;
  const trunkSteps = Math.max(4, Math.round(trunkHeight / stepLen));
  for (let s = 1; s <= trunkSteps; s++) {
    const prev = nodes[currIdx];
    const leanX = (rng() - 0.5) * (isBirch ? 0.14 : 0.22);
    const leanZ = (rng() - 0.5) * (isBirch ? 0.14 : 0.22);
    const nextDir = new THREE.Vector3(prev.dir.x + leanX, 1.0, prev.dir.z + leanZ).normalize();
    const nextPos = prev.pos.clone().addScaledVector(nextDir, stepLen);
    const nextIdx = nodes.length;
    nodes.push({
      pos: nextPos,
      dir: nextDir,
      parent: currIdx,
      children: [],
      radius: 0.01,
      depth: prev.depth + 1,
    });
    prev.children.push(nextIdx);
    currIdx = nextIdx;
  }

  // Optional secondary low fork for oaks
  if (!isBirch) {
    const forkBase = Math.max(2, Math.floor(trunkSteps * 0.65));
    for (let f = 0; f < 2; f++) {
      const ang = f * Math.PI + rng() * 1.1;
      const bDir = new THREE.Vector3(Math.cos(ang) * 0.72, 0.68, Math.sin(ang) * 0.72).normalize();
      const bPos = nodes[forkBase].pos.clone().addScaledVector(bDir, stepLen * 1.2);
      const bIdx = nodes.length;
      nodes.push({
        pos: bPos,
        dir: bDir,
        parent: forkBase,
        children: [],
        radius: 0.008,
        depth: nodes[forkBase].depth + 1,
      });
      nodes[forkBase].children.push(bIdx);
    }
  }

  // 3. Iterative Space Colonization attraction + tropism growth
  const activeAttractors = attractors.slice();
  for (let iter = 0; iter < 24 && activeAttractors.length > 0 && nodes.length < 240; iter++) {
    const accumDirs = new Map<number, THREE.Vector3>();
    const counts = new Map<number, number>();

    for (let a = activeAttractors.length - 1; a >= 0; a--) {
      const att = activeAttractors[a];
      let bestNode = -1;
      let bestDist = influenceDist;

      for (let n = 0; n < nodes.length; n++) {
        const d = nodes[n].pos.distanceTo(att);
        if (d < killDist) {
          bestNode = -2; // kill
          break;
        }
        if (d < bestDist) {
          bestDist = d;
          bestNode = n;
        }
      }

      if (bestNode === -2) {
        activeAttractors.splice(a, 1);
      } else if (bestNode >= 0) {
        const dirToAtt = new THREE.Vector3().subVectors(att, nodes[bestNode].pos).normalize();
        const prevAcc = accumDirs.get(bestNode);
        if (prevAcc) {
          prevAcc.add(dirToAtt);
        } else {
          accumDirs.set(bestNode, dirToAtt);
        }
        counts.set(bestNode, (counts.get(bestNode) ?? 0) + 1);
      }
    }

    if (accumDirs.size === 0) break;

    for (const [nIdx, sumDir] of accumDirs.entries()) {
      const parent = nodes[nIdx];
      // Blend attraction vector with upward phototropism + slight organic jitter
      const avgDir = sumDir
        .divideScalar(counts.get(nIdx) || 1)
        .add(new THREE.Vector3((rng() - 0.5) * 0.2, 0.22, (rng() - 0.5) * 0.2))
        .normalize();
      const childPos = parent.pos.clone().addScaledVector(avgDir, stepLen);
      const childIdx = nodes.length;
      nodes.push({
        pos: childPos,
        dir: avgDir,
        parent: nIdx,
        children: [],
        radius: 0.005,
        depth: parent.depth + 1,
      });
      parent.children.push(childIdx);
    }
  }

  // 4. Bottom-up Murray's Pipe Model radius accumulation (r_p^2.2 = sum r_c^2.2)
  const leafRadius = isBirch ? 0.0042 : 0.0055;
  const pipeExp = 2.2;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    if (node.children.length === 0) {
      node.radius = leafRadius;
    } else {
      let sumPow = 0;
      for (const cIdx of node.children) {
        sumPow += Math.pow(nodes[cIdx].radius, pipeExp);
      }
      node.radius = Math.pow(sumPow, 1 / pipeExp);
    }
  }
  // Root flare widening
  nodes[0].radius *= 1.42;

  const barkBase: [number, number, number] = isBirch ? [0.79, 0.76, 0.68] : [0.25, 0.19, 0.14];
  const barkTip: [number, number, number] = isBirch ? [0.55, 0.51, 0.44] : [0.34, 0.27, 0.20];
  const leafBase: [number, number, number] = isBirch ? [0.23, 0.36, 0.16] : [0.13, 0.27, 0.12];
  const leafTip: [number, number, number] = isBirch ? [0.43, 0.53, 0.25] : [0.30, 0.44, 0.19];

  // 5. Sweep branches & attach Fibonacci leaf rosettes on terminal twigs
  const maxHeight = Math.max(0.5, crownCenterY + crownRy);
  for (let i = 1; i < nodes.length; i++) {
    const node = nodes[i];
    const parent = nodes[node.parent];
    const w0 = Math.max(0, Math.min(1, parent.pos.y / maxHeight)) * 0.45;
    const w1 = Math.max(0, Math.min(1, node.pos.y / maxHeight)) * 0.55;
    const sides = node.radius > 0.015 ? 6 : 4;
    addTaperedTubeSegment(
      b,
      parent.pos,
      node.pos,
      parent.radius,
      node.radius,
      sides,
      barkBase,
      barkTip,
      w0,
      w1
    );

    if (node.children.length === 0 || (node.depth >= 6 && node.children.length === 1 && rng() > 0.45)) {
      const clusterR = (isBirch ? 0.088 : 0.105) * (0.85 + rng() * 0.35);
      addFoliageRosette(
        b,
        node.pos,
        clusterR,
        4,
        leafBase,
        leafTip,
        Math.min(1, 0.45 + (node.pos.y / maxHeight) * 0.55),
        1,
        rng,
        isBirch ? 0.14 : 0.06
      );
    }
  }

  return finalizeBuilder(b);
}

/**
 * ALGORITHM 2: Stochastic Parametric L-System + Whorled Phyllotaxis
 * Generates Subalpine Norway Spruce, Scots Alpine Pine, and Timberline Krummholz.
 */
export function generateLSystemConifer(
  variant: 'spruce' | 'pine' | 'krummholz',
  seed: number
): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();

  const isSpruce = variant === 'spruce';
  const isKrummholz = variant === 'krummholz';

  const tiers = isSpruce ? 9 : isKrummholz ? 5 : 6;
  const height = isSpruce ? 0.88 : isKrummholz ? 0.32 : 0.72;
  const baseRadius = isSpruce ? 0.032 : isKrummholz ? 0.022 : 0.030;

  const barkCol: [number, number, number] = isSpruce
    ? [0.27, 0.21, 0.16]
    : [0.43, 0.29, 0.19]; // Scots pine russet upper bark
  const needleBase: [number, number, number] = isSpruce
    ? [0.10, 0.22, 0.13]
    : isKrummholz
      ? [0.14, 0.25, 0.15]
      : [0.13, 0.27, 0.15];
  const needleTip: [number, number, number] = isSpruce
    ? [0.23, 0.37, 0.20]
    : [0.27, 0.40, 0.22];

  // Build stochastic curved main trunk from root flare (-0.025)
  const trunkPts: THREE.Vector3[] = [new THREE.Vector3(0, -0.025, 0)];
  let cx = 0;
  let cz = 0;
  const windLeanX = isKrummholz ? 0.12 : isSpruce ? 0.015 : 0.05;
  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers;
    cx += (rng() - 0.45) * (isKrummholz ? 0.045 : 0.022) + windLeanX * (t * 0.25);
    cz += (rng() - 0.5) * (isKrummholz ? 0.035 : 0.018);
    trunkPts.push(new THREE.Vector3(cx, t * height, cz));
  }

  for (let i = 0; i < trunkPts.length - 1; i++) {
    const t0 = i / tiers;
    const t1 = (i + 1) / tiers;
    const r0 = baseRadius * (i === 0 ? 1.35 : 1.0 - t0 * 0.86);
    const r1 = baseRadius * Math.max(0.08, 1.0 - t1 * 0.88);
    addTaperedTubeSegment(b, trunkPts[i], trunkPts[i + 1], r0, r1, 6, barkCol, barkCol, t0 * 0.3, t1 * 0.35);
  }

  // L-system lateral whorl branches + recursive secondary shoots
  const startTier = isSpruce ? 2 : isKrummholz ? 1 : 3;
  const goldenWhorl = Math.PI * (3 - Math.sqrt(5));
  let whorlPhase = rng() * Math.PI * 2;

  for (let tier = startTier; tier <= tiers; tier++) {
    const tNorm = tier / tiers;
    const origin = trunkPts[tier];
    const branchesInWhorl = isSpruce ? Math.round(5 - tNorm * 1.5) : isKrummholz ? 4 : 4;
    const maxLen = isSpruce
      ? 0.27 * (1.08 - tNorm * 0.86)
      : isKrummholz
        ? 0.22 * (1.0 - tNorm * 0.45)
        : 0.24 * (0.65 + 0.55 * Math.sin(tNorm * Math.PI));

    for (let k = 0; k < branchesInWhorl; k++) {
      whorlPhase += goldenWhorl + (rng() - 0.5) * 0.35;
      const bLen = maxLen * (0.78 + rng() * 0.42);
      const droop = isSpruce ? -0.18 + tNorm * 0.34 : isKrummholz ? 0.08 : 0.26;
      const dir = new THREE.Vector3(
        Math.cos(whorlPhase) + (isKrummholz ? 0.45 : 0),
        droop + (rng() - 0.5) * 0.14,
        Math.sin(whorlPhase)
      ).normalize();

      const mid = origin.clone().addScaledVector(dir, bLen * 0.55);
      // Upward tip phototropism
      const tipDir = dir.clone().add(new THREE.Vector3(0, isSpruce ? 0.28 : 0.35, 0)).normalize();
      const tip = mid.clone().addScaledVector(tipDir, bLen * 0.5);

      const br0 = baseRadius * (1 - tNorm * 0.7) * 0.38;
      addTaperedTubeSegment(b, origin, mid, br0, br0 * 0.55, 4, barkCol, barkCol, tNorm * 0.35, tNorm * 0.55);
      addTaperedTubeSegment(b, mid, tip, br0 * 0.55, br0 * 0.2, 3, barkCol, barkCol, tNorm * 0.55, tNorm * 0.78);

      // L-system secondary twigs along the lateral bough
      const subCount = isSpruce ? 2 : 2;
      for (let s = 0; s < subCount; s++) {
        const sideSign = s % 2 === 0 ? 1 : -1;
        const subOrigin = origin.clone().lerp(mid, 0.65 + s * 0.25);
        const sideAng = whorlPhase + sideSign * (0.65 + rng() * 0.25);
        const subTip = subOrigin
          .clone()
          .add(new THREE.Vector3(Math.cos(sideAng) * bLen * 0.42, 0.025, Math.sin(sideAng) * bLen * 0.42));
        addTaperedTubeSegment(b, subOrigin, subTip, br0 * 0.4, br0 * 0.15, 3, barkCol, barkCol, tNorm * 0.55, tNorm * 0.85);
        addFoliageRosette(
          b,
          subTip,
          isSpruce ? 0.072 : 0.082,
          3,
          needleBase,
          needleTip,
          0.45 + tNorm * 0.45,
          2,
          rng,
          0.12
        );
      }

      addFoliageRosette(
        b,
        tip,
        isSpruce ? 0.082 : 0.095,
        3,
        needleBase,
        needleTip,
        0.55 + tNorm * 0.45,
        2,
        rng,
        0.08
      );
    }
  }

  // Apical leader crown
  addFoliageRosette(
    b,
    trunkPts[trunkPts.length - 1],
    isSpruce ? 0.068 : 0.085,
    3,
    needleBase,
    needleTip,
    0.95,
    2,
    rng,
    0.04
  );

  return finalizeBuilder(b);
}

/**
 * ALGORITHM 3: Golden-Angle Spiral Phyllotaxis (137.508 deg) + Logistic Frond Rachis
 * Generates Giant Alpine Ferns with curving pinnate leaflets.
 */
export function generatePhyllotaxisFern(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();

  const frondCount = 9;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const segs = 6;
  const baseCol: [number, number, number] = [0.15, 0.29, 0.14];
  const tipCol: [number, number, number] = [0.34, 0.48, 0.23];

  for (let f = 0; f < frondCount; f++) {
    const phi = f * goldenAngle + rng() * 0.15;
    const fNorm = f / (frondCount - 1);
    const frondLen = 0.18 + (1.0 - fNorm * 0.35) * 0.12;
    const elevation = 0.45 + fNorm * 0.55; // inner fronds stand steeper

    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    const rightX = -sinP;
    const rightZ = cosP;

    let prevLeft = -1;
    let prevMid = -1;
    let prevRight = -1;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      // Logistic arching spine
      const reach = frondLen * t;
      const archY = Math.sin(t * Math.PI * 0.68) * frondLen * (0.48 + elevation * 0.42) - t * t * frondLen * 0.22;
      const px = cosP * reach;
      const py = Math.max(0.005, archY);
      const pz = sinP * reach;

      // Pinnate bell-curve leaflet envelope along frond
      const widthEnv = Math.sin(Math.pow(t, 0.72) * Math.PI) * (0.048 + (1 - fNorm) * 0.015);
      const cR = baseCol[0] + (tipCol[0] - baseCol[0]) * t;
      const cG = baseCol[1] + (tipCol[1] - baseCol[1]) * t;
      const cB = baseCol[2] + (tipCol[2] - baseCol[2]) * t;

      const nx = -cosP * 0.18;
      const ny = 0.96;
      const nz = -sinP * 0.18;
      const w = t * 0.95;

      const vMid = pushVertex(b, px, py + 0.006, pz, nx, ny, nz, cR * 0.85, cG * 0.85, cB * 0.85, 0.5, t, w, 1);
      const vLeft = pushVertex(
        b,
        px - rightX * widthEnv,
        py - widthEnv * 0.18,
        pz - rightZ * widthEnv,
        nx - rightX * 0.25,
        ny,
        nz - rightZ * 0.25,
        cR,
        cG,
        cB,
        0.0,
        t,
        w,
        1
      );
      const vRight = pushVertex(
        b,
        px + rightX * widthEnv,
        py - widthEnv * 0.18,
        pz + rightZ * widthEnv,
        nx + rightX * 0.25,
        ny,
        nz + rightZ * 0.25,
        cR,
        cG,
        cB,
        1.0,
        t,
        w,
        1
      );

      if (s > 0) {
        b.indices.push(prevLeft, prevMid, vMid, prevLeft, vMid, vLeft);
        b.indices.push(prevMid, prevRight, vRight, prevMid, vRight, vMid);
        // Back faces
        b.indices.push(prevLeft, vMid, prevMid, prevLeft, vLeft, vMid);
        b.indices.push(prevMid, vRight, prevRight, prevMid, vMid, vRight);
      }
      prevLeft = vLeft;
      prevMid = vMid;
      prevRight = vRight;
    }
  }

  return finalizeBuilder(b);
}

/**
 * ALGORITHM 4: Forked Woody L-System Shrub + 3D Star-Petalled Alpine Blossoms
 */
export function generateFloweringShrub(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();

  const stemCol: [number, number, number] = [0.34, 0.25, 0.17];
  const leafBase: [number, number, number] = [0.16, 0.30, 0.15];
  const leafTip: [number, number, number] = [0.32, 0.47, 0.23];

  // Pick floral hue (alpine heather violet-rose or golden buttercup)
  const petalCol: [number, number, number] =
    seed % 2 === 0 ? [0.76, 0.34, 0.68] : [0.92, 0.72, 0.22];
  const petalCore: [number, number, number] = [0.96, 0.90, 0.55];

  const stems = 6;
  for (let i = 0; i < stems; i++) {
    const yaw = (i / stems) * Math.PI * 2 + rng() * 0.45;
    const tilt = 0.38 + rng() * 0.45;
    const len = 0.14 + rng() * 0.08;
    const p0 = new THREE.Vector3(0, -0.02, 0);
    const dir = new THREE.Vector3(Math.cos(yaw) * Math.sin(tilt), Math.cos(tilt), Math.sin(yaw) * Math.sin(tilt)).normalize();
    const p1 = p0.clone().addScaledVector(dir, len);

    addTaperedTubeSegment(b, p0, p1, 0.009, 0.004, 4, stemCol, stemCol, 0.05, 0.45);
    addFoliageRosette(b, p1, 0.068, 3, leafBase, leafTip, 0.55, 1, rng, 0.08);

    // 3D 4-petal alpine flower blossom above terminal foliage
    const flowerCenter = p1.clone().add(new THREE.Vector3(0, 0.028, 0));
    addFoliageRosette(b, flowerCenter, 0.036, 3, petalCore, petalCol, 0.75, 3, rng, 0.02);
  }

  return finalizeBuilder(b);
}

/**
 * ALGORITHM 5A: Curved, individually varied alpine grass tussock.
 * Each blade is a tapered, double-sided ribbon sampled along a quadratic
 * Bezier arc. A golden-angle phyllotactic distribution avoids spoke-like
 * radial repetition while keeping the crown densely rooted.
 */
export function generateMeadowTuft(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const blades = 13 + Math.floor(rng() * 6);
  const rootPalette: [number, number, number][] = [
    [0.16, 0.24, 0.105], [0.20, 0.29, 0.13], [0.23, 0.31, 0.15],
  ];
  const tipPalette: [number, number, number][] = [
    [0.38, 0.48, 0.23], [0.45, 0.53, 0.28], [0.50, 0.52, 0.30],
  ];
  const stations = [0, 0.22, 0.48, 0.74, 1];

  for (let i = 0; i < blades; i++) {
    const yaw = i * 2.399963229728653 + (rng() - 0.5) * 0.34;
    const radial = Math.sqrt(rng()) * 0.043;
    const ox = Math.cos(yaw) * radial;
    const oz = Math.sin(yaw) * radial;
    const h = 0.075 + rng() * 0.125;
    const bend = 0.025 + rng() * 0.085;
    const width = 0.0038 + rng() * 0.0048;
    const leanYaw = yaw + (rng() - 0.5) * 0.65;
    const dx = Math.cos(leanYaw);
    const dz = Math.sin(leanYaw);
    const rightX = -Math.sin(yaw);
    const rightZ = Math.cos(yaw);
    const p0 = new THREE.Vector3(ox, -0.009, oz);
    const p1 = new THREE.Vector3(ox + dx * bend * 0.42, h * 0.54, oz + dz * bend * 0.42);
    const p2 = new THREE.Vector3(ox + dx * bend, h, oz + dz * bend);
    const root = rootPalette[Math.floor(rng() * rootPalette.length)];
    const tip = tipPalette[Math.floor(rng() * tipPalette.length)];
    const first = b.positions.length / 3;

    for (let j = 0; j < stations.length; j++) {
      const t = stations[j];
      const inv = 1 - t;
      const point = p0.clone().multiplyScalar(inv * inv)
        .addScaledVector(p1, 2 * inv * t)
        .addScaledVector(p2, t * t);
      const taper = Math.pow(1 - t, 0.72);
      const halfWidth = width * (0.10 + taper * 0.90);
      const normal = new THREE.Vector3(dx * 0.22, 0.94, dz * 0.22).normalize();
      const colourMix = Math.pow(t, 0.82);
      const r = root[0] * (1 - colourMix) + tip[0] * colourMix;
      const g = root[1] * (1 - colourMix) + tip[1] * colourMix;
      const bl = root[2] * (1 - colourMix) + tip[2] * colourMix;
      const camber = Math.sin(Math.PI * t) * width * 0.22;
      for (const side of [-1, 0, 1]) {
        const px = point.x + rightX * halfWidth * side;
        const pz = point.z + rightZ * halfWidth * side;
        const py = point.y + camber * (1 - side * side);
        const shade = side === 0 ? 1.035 : 0.97;
        pushVertex(b, px, py, pz, normal.x, normal.y, normal.z,
          r * shade, g * shade, bl * shade,
          (side + 1) * 0.5, t, Math.pow(t, 1.4), 4);
      }
    }

    for (let j = 0; j < stations.length - 1; j++) {
      const a = first + j * 3;
      const d = a + 3;
      for (let k = 0; k < 2; k++) {
        const left = a + k;
        const right = left + 1;
        const nextLeft = d + k;
        const nextRight = nextLeft + 1;
        b.indices.push(left, right, nextRight, left, nextRight, nextLeft);
        b.indices.push(left, nextRight, right, left, nextLeft, nextRight);
      }
    }
  }
  return finalizeBuilder(b);
}

/**
 * Low, irregular moss cushion: a dense carpet of miniature upright
 * sporophyte-like shoots and overlapping leafy stems. Geometry stays close
 * to the ground and uses a separate material family from vascular foliage.
 */
export function generateMossCushion(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const shoots = 34;
  const palette: [number, number, number][] = [
    [0.17, 0.27, 0.12], [0.22, 0.34, 0.16],
    [0.29, 0.39, 0.20], [0.38, 0.43, 0.25],
  ];

  for (let i = 0; i < shoots; i++) {
    const yaw = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 0.082;
    const ox = Math.cos(yaw) * r;
    const oz = Math.sin(yaw) * r;
    const h = 0.006 + rng() * 0.018;
    const spread = 0.004 + rng() * 0.006;
    const col = palette[Math.floor(rng() * palette.length)];
    const sideX = -Math.sin(yaw);
    const sideZ = Math.cos(yaw);
    const lean = 0.35 + rng() * 0.5;
    const base = new THREE.Vector3(ox, -0.006, oz);
    const tip = new THREE.Vector3(
      ox + Math.cos(yaw) * spread * lean,
      h,
      oz + Math.sin(yaw) * spread * lean
    );
    const mid = base.clone().lerp(tip, 0.58);
    const width = spread * (0.34 + rng() * 0.28);
    const n = new THREE.Vector3(Math.cos(yaw) * 0.2, 0.96, Math.sin(yaw) * 0.2);
    const a = pushVertex(b, base.x - sideX * width, base.y, base.z - sideZ * width, n.x, n.y, n.z, col[0] * 0.72, col[1] * 0.72, col[2] * 0.72, 0, 0, 0, 5);
    const c = pushVertex(b, base.x + sideX * width, base.y, base.z + sideZ * width, n.x, n.y, n.z, col[0] * 0.78, col[1] * 0.78, col[2] * 0.78, 1, 0, 0, 5);
    const d = pushVertex(b, mid.x - sideX * width * 0.62, mid.y, mid.z - sideZ * width * 0.62, n.x, n.y, n.z, col[0], col[1], col[2], 0, 0.58, 0.08, 5);
    const e = pushVertex(b, mid.x + sideX * width * 0.62, mid.y, mid.z + sideZ * width * 0.62, n.x, n.y, n.z, col[0], col[1], col[2], 1, 0.58, 0.08, 5);
    const f = pushVertex(b, tip.x, tip.y, tip.z, n.x, n.y, n.z, Math.min(0.48, col[0] * 1.12), Math.min(0.52, col[1] * 1.12), col[2] * 0.9, 0.5, 1, 0.12, 5);
    b.indices.push(a, c, e, a, e, d, d, e, f, a, e, c, a, d, e, d, f, e);
  }

  // A few tiny capsules add the characteristic sporophyte texture without
  // turning the cushion into a field of oversized seed heads.
  const capsuleCol: [number, number, number] = [0.42, 0.31, 0.13];
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 0.055;
    const p0 = new THREE.Vector3(Math.cos(a) * r, 0.004, Math.sin(a) * r);
    const p1 = p0.clone().add(new THREE.Vector3(Math.cos(a) * 0.004, 0.018 + rng() * 0.008, Math.sin(a) * 0.004));
    addTaperedTubeSegment(b, p0, p1, 0.0018, 0.0012, 4, capsuleCol, capsuleCol, 0.0, 0.0);
  }
  return finalizeBuilder(b);
}

/**
 * Crustose lichen patch: an irregular, low relief thallus with lobed margins
 * and mottled mineral/photobiont colour. It hugs the substrate rather than
 * pretending to be a miniature leafy shrub.
 */
export function generateLichenPatch(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const sectors = 18;
  const rings = 3;
  const palette: [number, number, number][] = [
    [0.48, 0.49, 0.38], [0.59, 0.56, 0.43],
    [0.40, 0.46, 0.38], [0.68, 0.63, 0.49],
  ];
  const phase = rng() * Math.PI * 2;
  const col = palette[Math.floor(rng() * palette.length)];
  const center = pushVertex(b, 0, 0.004, 0, 0, 1, 0, col[0] * 0.82, col[1] * 0.82, col[2] * 0.82, 0.5, 0.5, 0, 6);

  for (let ring = 1; ring <= rings; ring++) {
    const rr = ring / rings;
    for (let s = 0; s < sectors; s++) {
      const a = (s / sectors) * Math.PI * 2;
      const lobe = 1 + 0.13 * Math.sin(a * 5 + phase) + 0.075 * Math.sin(a * 9 - phase * 0.7);
      const radius = 0.075 * rr * lobe * (0.94 + rng() * 0.12);
      const y = 0.003 + (1 - rr) * 0.004 + Math.max(0, Math.sin(a * 4 + phase)) * 0.0015;
      const variation = 0.86 + rng() * 0.28;
      pushVertex(
        b, Math.cos(a) * radius, y, Math.sin(a) * radius,
        0, 1, 0,
        Math.min(0.9, col[0] * variation),
        Math.min(0.9, col[1] * variation),
        Math.min(0.9, col[2] * variation),
        0.5 + Math.cos(a) * rr * 0.5,
        0.5 + Math.sin(a) * rr * 0.5,
        0, 6
      );
    }
  }

  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    b.indices.push(center, 1 + s, 1 + next);
  }
  for (let ring = 1; ring < rings; ring++) {
    const inner = 1 + (ring - 1) * sectors;
    const outer = inner + sectors;
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      b.indices.push(inner + s, outer + s, inner + next, inner + next, outer + s, outer + next);
    }
  }
  return finalizeBuilder(b);
}


/**
 * Tropical lamina primitive. The surface is built as a curved, UV-mapped
 * botanical organ with species-specific width envelopes. Monstera fenestration
 * is represented by deliberate mesh openings rather than painted dark spots.
 */
function addTropicalLamina(
  b: FloraMeshBuilder,
  origin: THREE.Vector3,
  yaw: number,
  length: number,
  width: number,
  kind: 'ficus' | 'monstera' | 'alocasia' | 'croton' | 'palm' | 'banana' | 'bird_of_paradise',
  base: [number, number, number],
  tip: [number, number, number],
  rng: () => number,
  wind = 0.65
): void {
  const forward = new THREE.Vector3(Math.cos(yaw) * 0.22, 1, Math.sin(yaw) * 0.22).normalize();
  const right = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw)).normalize();
  const normal = new THREE.Vector3().crossVectors(right, forward).normalize();
  const stations = 12;
  const across = 8;
  const first = b.positions.length / 3;
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const envelope = Math.pow(Math.max(0, Math.sin(Math.PI * t)), kind === 'croton' ? 0.9 : 0.68);
    for (let j = 0; j <= across; j++) {
      const u = j / across;
      const lateral = u * 2 - 1;
      let shape = 1;
      if (kind === 'alocasia') shape = 0.78 + 0.22 * Math.sin(Math.PI * t);
      if (kind === 'bird_of_paradise') shape = 0.86 + 0.14 * Math.sin(Math.PI * t * 0.72);
      if (kind === 'banana') shape *= 0.94 + 0.06 * Math.sin(t * 31 + lateral * 2.4);
      // Fenestrations are cut from the mesh below; keep the lamina envelope smooth.
      if (kind === 'croton') shape *= 0.72 + 0.28 * Math.sin(t * Math.PI * 3);
      const half = width * envelope * shape;
      const camber = (1 - lateral * lateral) * width * 0.11;
      const p = origin.clone()
        .addScaledVector(forward, length * t)
        .addScaledVector(right, lateral * half)
        .addScaledVector(normal, camber + Math.sin(Math.PI * t) * length * 0.025);
      const vein = Math.exp(-Math.abs(lateral) * 13);
      let colour = [
        base[0] * (1 - t) + tip[0] * t,
        base[1] * (1 - t) + tip[1] * t,
        base[2] * (1 - t) + tip[2] * t,
      ];
      const mottling = 0.92 + rng() * 0.16;
      if (kind === 'croton') {
        const band = 0.5 + 0.5 * Math.sin(t * 17 + Math.sin(lateral * 7) * 2.2);
        colour = [
          colour[0] * (0.72 + band * 0.55),
          colour[1] * (0.70 + (1 - band) * 0.45),
          colour[2] * (0.78 + band * 0.28),
        ];
      }
      pushVertex(
        b, p.x, p.y, p.z,
        normal.x, normal.y, normal.z,
        colour[0] * mottling + vein * 0.025,
        colour[1] * mottling + vein * 0.025,
        colour[2] * mottling + vein * 0.018,
        u, t, wind * (0.45 + t * 0.55), 1
      );
    }
  }
  const row = across + 1;
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < across; j++) {
      const t = (i + 0.5) / stations;
      const u = (j + 0.5) / across;
      // Monstera fenestrations: omit small interior cells, leaving clean,
      // actual apertures in the lamina mesh. Openings vary by specimen seed.
      const holeA = kind === 'monstera' && t > 0.38 && t < 0.88
        && (Math.abs(u - 0.28) < 0.075 || Math.abs(u - 0.72) < 0.075)
        && Math.sin((t * 19 + yaw) * 2.1) > 0.15;
      const holeB = kind === 'monstera' && t > 0.54 && t < 0.82
        && Math.abs(u - 0.5) < 0.055 && Math.sin(yaw * 8 + t * 31) > 0.45;
      if (holeA || holeB) continue;
      const a = first + i * row + j;
      const c = a + 1;
      const d = a + row;
      const e = d + 1;
      b.indices.push(a, c, d, c, e, d, a, d, c, c, d, e);
    }
  }
}

export function generateFicusTree(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const trunkTop = new THREE.Vector3((rng() - 0.5) * 0.05, 0.53, (rng() - 0.5) * 0.05);
  addTaperedTubeSegment(b, new THREE.Vector3(0, -0.025, 0), trunkTop, 0.028, 0.010, 7,
    [0.25, 0.18, 0.12], [0.36, 0.25, 0.16], 0, 0.8);
  const branches = 11;
  for (let i = 0; i < branches; i++) {
    const yaw = i * 2.399963229728653 + rng() * 0.35;
    const start = trunkTop.clone().multiplyScalar(0.56 + rng() * 0.36);
    const end = start.clone().add(new THREE.Vector3(Math.cos(yaw) * (0.20 + rng() * 0.09), 0.12 + rng() * 0.10, Math.sin(yaw) * (0.20 + rng() * 0.09)));
    addTaperedTubeSegment(b, start, end, 0.009, 0.003, 5, [0.30, 0.21, 0.14], [0.34, 0.24, 0.15], 0.2, 0.8);
    for (let leaf = 0; leaf < 8; leaf++) {
      const t = 0.18 + leaf * 0.092;
      const p = start.clone().lerp(end, t);
      addTropicalLamina(b, p, yaw + (rng() - 0.5) * 1.1, 0.17 + rng() * 0.055, 0.052 + rng() * 0.018,
        'ficus', [0.12, 0.42, 0.15], [0.22, 0.58, 0.20], rng, 0.45);
    }
  }
  return finalizeBuilder(b);
}

export function generateMonstera(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const leaves = 6 + Math.floor(rng() * 3);
  for (let i = 0; i < leaves; i++) {
    const yaw = i * 2.399963229728653 + rng() * 0.25;
    const origin = new THREE.Vector3(Math.cos(yaw) * 0.035, 0.035, Math.sin(yaw) * 0.035);
    addTaperedTubeSegment(b, new THREE.Vector3(0, -0.015, 0), origin, 0.004, 0.002, 4,
      [0.12, 0.24, 0.10], [0.16, 0.30, 0.12], 0.1, 0.9);
    addTropicalLamina(b, origin, yaw, 0.34 + rng() * 0.12, 0.105 + rng() * 0.025,
      'monstera', [0.10, 0.38, 0.14], [0.22, 0.56, 0.22], rng, 0.95);
  }
  return finalizeBuilder(b);
}

export function generateAlocasia(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const leaves = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < leaves; i++) {
    const yaw = i * 2.399963229728653 + rng() * 0.3;
    const origin = new THREE.Vector3(Math.cos(yaw) * 0.025, 0.025, Math.sin(yaw) * 0.025);
    const length = 0.30 + rng() * 0.12;
    addTaperedTubeSegment(b, new THREE.Vector3(0, -0.02, 0), origin, 0.0045, 0.002, 4,
      [0.18, 0.23, 0.12], [0.27, 0.31, 0.17], 0.05, 0.9);
    addTropicalLamina(b, origin, yaw, length, 0.105 + rng() * 0.025, 'alocasia',
      [0.09, 0.33, 0.14], [0.18, 0.50, 0.20], rng, 0.72);
  }
  return finalizeBuilder(b);
}

export function generateCroton(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const leaves = 18 + Math.floor(rng() * 8);
  for (let i = 0; i < leaves; i++) {
    const yaw = i * 2.399963229728653 + rng() * 0.4;
    const height = 0.07 + (i / leaves) * 0.25;
    const origin = new THREE.Vector3(Math.cos(yaw) * 0.035, height, Math.sin(yaw) * 0.035);
    addTropicalLamina(b, origin, yaw, 0.13 + rng() * 0.08, 0.025 + rng() * 0.012,
      'croton', [0.18, 0.42, 0.10], [0.78, 0.46, 0.09], rng, 0.62);
  }
  return finalizeBuilder(b);
}

export function generatePalm(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const height = 0.70 + rng() * 0.12;
  const trunkTop = new THREE.Vector3((rng() - 0.5) * 0.035, height, (rng() - 0.5) * 0.035);
  addTaperedTubeSegment(b, new THREE.Vector3(0, -0.025, 0), trunkTop, 0.024, 0.012, 7,
    [0.38, 0.27, 0.17], [0.50, 0.36, 0.22], 0, 0.2);
  const fronds = 9;
  for (let f = 0; f < fronds; f++) {
    const yaw = f * (Math.PI * 2 / fronds) + rng() * 0.16;
    const length = 0.40 + rng() * 0.12;
    const tip = trunkTop.clone().add(new THREE.Vector3(Math.cos(yaw) * length * 0.42, -length * 0.58, Math.sin(yaw) * length * 0.42));
    addTaperedTubeSegment(b, trunkTop, tip, 0.0045, 0.0018, 4, [0.11, 0.32, 0.12], [0.22, 0.48, 0.16], 0.55, 0.9, 1);
    const leaflets = 11;
    for (let n = 1; n < leaflets; n++) {
      const t = n / leaflets;
      const rachis = trunkTop.clone().lerp(tip, t);
      const side = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
      for (const sign of [-1, 1]) {
        const leafletTip = rachis.clone()
          .addScaledVector(side, sign * Math.sin(Math.PI * t) * 0.095)
          .add(new THREE.Vector3(0, -0.035 - 0.018 * Math.sin(Math.PI * t), 0));
        addTaperedTubeSegment(b, rachis, leafletTip, 0.0035, 0.0005, 3,
          [0.10, 0.30, 0.11], [0.25, 0.50, 0.18], 0.75, 0.9, 1);
      }
    }
  }
  return finalizeBuilder(b);
}

export function generateTropicalFern(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const fronds = 11;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let f = 0; f < fronds; f++) {
    const yaw = f * goldenAngle + rng() * 0.12;
    const length = 0.28 + rng() * 0.12;
    const forward = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const right = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
    const base = new THREE.Vector3(0, 0.018, 0);
    const tip = base.clone().addScaledVector(forward, length).add(new THREE.Vector3(0, 0.16 + rng() * 0.08, 0));
    addTaperedTubeSegment(b, base, tip, 0.0035, 0.001, 4, [0.10, 0.30, 0.11], [0.25, 0.50, 0.18], 0.35, 1, 1);
    for (let n = 1; n < 10; n++) {
      const t = n / 10;
      const p = base.clone().lerp(tip, t);
      const envelope = Math.sin(Math.PI * t) * 0.065;
      for (const sign of [-1, 1]) {
        const leaflet = p.clone().addScaledVector(right, sign * envelope).add(new THREE.Vector3(0, -0.025, 0));
        addTaperedTubeSegment(b, p, leaflet, 0.0026, 0.0004, 3,
          [0.10, 0.32, 0.12], [0.26, 0.52, 0.20], 0.7, 1, 1);
      }
    }
  }
  return finalizeBuilder(b);
}


/** Broad, wind-torn Musa-like pseudostem clump with large paddle leaves. */
export function generateBananaClump(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const stems = 2 + Math.floor(rng() * 2);
  for (let s = 0; s < stems; s++) {
    const yaw = s * 2.399963229728653 + rng() * 0.3;
    const root = new THREE.Vector3(Math.cos(yaw) * 0.055, -0.025, Math.sin(yaw) * 0.055);
    const top = root.clone().add(new THREE.Vector3(Math.cos(yaw) * 0.025, 0.43 + rng() * 0.12, Math.sin(yaw) * 0.025));
    addTaperedTubeSegment(b, root, top, 0.036, 0.020, 7, [0.30, 0.37, 0.20], [0.43, 0.48, 0.27], 0, 0.35);
    for (let leaf = 0; leaf < 5; leaf++) {
      const a = yaw + (leaf - 2) * 0.48 + rng() * 0.16;
      const origin = top.clone().add(new THREE.Vector3(0, -leaf * 0.025, 0));
      const length = 0.36 + rng() * 0.22;
      addTaperedTubeSegment(b, origin, origin.clone().add(new THREE.Vector3(Math.cos(a) * length * 0.34, 0.035, Math.sin(a) * length * 0.34)),
        0.004, 0.0012, 4, [0.12, 0.30, 0.12], [0.18, 0.40, 0.16], 0.4, 0.9, 1);
      addTropicalLamina(b, origin, a, length, 0.115 + rng() * 0.035, 'banana',
        [0.10, 0.34, 0.12], [0.20, 0.49, 0.17], rng, 0.9);
    }
  }
  return finalizeBuilder(b);
}

/** Upright paddle foliage: a distinct vertical, architectural leaf habit. */
export function generateBirdOfParadise(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const leaves = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < leaves; i++) {
    const yaw = i * 2.399963229728653 + rng() * 0.22;
    const origin = new THREE.Vector3(Math.cos(yaw) * 0.035, 0.02, Math.sin(yaw) * 0.035);
    const length = 0.38 + rng() * 0.18;
    const lean = 0.08 + rng() * 0.10;
    const tip = origin.clone().add(new THREE.Vector3(Math.cos(yaw) * lean, length * 0.72, Math.sin(yaw) * lean));
    addTaperedTubeSegment(b, new THREE.Vector3(0, -0.02, 0), tip, 0.0045, 0.0015, 4,
      [0.14, 0.29, 0.12], [0.21, 0.42, 0.17], 0.05, 0.95, 1);
    addTropicalLamina(b, tip, yaw, length, 0.085 + rng() * 0.025, 'bird_of_paradise',
      [0.10, 0.35, 0.13], [0.25, 0.52, 0.20], rng, 0.82);
  }
  return finalizeBuilder(b);
}

/** Tree fern with a visible caudex and radial pinnate crown. */
export function generateTreeFern(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const height = 0.30 + rng() * 0.12;
  const crown = new THREE.Vector3((rng() - 0.5) * 0.025, height, (rng() - 0.5) * 0.025);
  addTaperedTubeSegment(b, new THREE.Vector3(0, -0.025, 0), crown, 0.032, 0.025, 7,
    [0.24, 0.19, 0.13], [0.38, 0.29, 0.18], 0, 0.25);
  const count = 9;
  for (let f = 0; f < count; f++) {
    const yaw = f * 2.399963229728653 + rng() * 0.12;
    const forward = new THREE.Vector3(Math.cos(yaw), 0.42 + rng() * 0.12, Math.sin(yaw)).normalize();
    const tip = crown.clone().addScaledVector(forward, 0.38 + rng() * 0.10);
    addTaperedTubeSegment(b, crown, tip, 0.0045, 0.001, 4,
      [0.12, 0.31, 0.13], [0.22, 0.48, 0.18], 0.45, 1, 1);
    const right = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
    for (let n = 1; n < 11; n++) {
      const t = n / 11;
      const p = crown.clone().lerp(tip, t);
      const spread = Math.sin(Math.PI * t) * 0.075;
      for (const side of [-1, 1]) {
        const leaflet = p.clone().addScaledVector(right, side * spread).add(new THREE.Vector3(0, -0.035, 0));
        addTaperedTubeSegment(b, p, leaflet, 0.0028, 0.00035, 3,
          [0.12, 0.34, 0.14], [0.29, 0.54, 0.22], 0.7, 1, 1);
      }
    }
  }
  return finalizeBuilder(b);
}

/** Creeping dwarf willow: low, spreading woody axes and small oval leaves. */
export function generateDwarfWillow(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const stems = 7;
  for (let s = 0; s < stems; s++) {
    const yaw = s * 2.399963229728653 + rng() * 0.35;
    const len = 0.12 + rng() * 0.12;
    const end = new THREE.Vector3(Math.cos(yaw) * len, 0.045 + rng() * 0.045, Math.sin(yaw) * len);
    addTaperedTubeSegment(b, new THREE.Vector3(0, -0.012, 0), end, 0.0045, 0.0018, 4,
      [0.27, 0.20, 0.13], [0.39, 0.29, 0.18], 0.05, 0.25);
    for (let leaf = 0; leaf < 5; leaf++) {
      const t = 0.18 + leaf * 0.16;
      const p = end.clone().multiplyScalar(t);
      const a = yaw + (leaf % 2 ? 1 : -1) * (0.6 + rng() * 0.3);
      addFoliageRosette(b, p, 0.026 + rng() * 0.012, 2,
        [0.22, 0.36, 0.18], [0.48, 0.58, 0.34], 0.28, 1, rng, 0.12);
      p.add(new THREE.Vector3(Math.cos(a) * 0.012, 0.004, Math.sin(a) * 0.012));
    }
  }
  return finalizeBuilder(b);
}

/** Bilberry-like low shrub with fine branching, small leaves and dark berries. */
export function generateBilberry(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const stems = 9;
  for (let s = 0; s < stems; s++) {
    const yaw = s * 2.399963229728653 + rng() * 0.3;
    const len = 0.12 + rng() * 0.09;
    const tip = new THREE.Vector3(Math.cos(yaw) * len, 0.10 + rng() * 0.08, Math.sin(yaw) * len);
    addTaperedTubeSegment(b, new THREE.Vector3(0, -0.012, 0), tip, 0.004, 0.0012, 4,
      [0.26, 0.20, 0.14], [0.34, 0.25, 0.17], 0.05, 0.4);
    for (let j = 1; j <= 4; j++) {
      const t = j / 5;
      const p = tip.clone().multiplyScalar(t);
      addFoliageRosette(b, p, 0.022 + rng() * 0.012, 2,
        [0.16, 0.31, 0.14], [0.31, 0.48, 0.22], 0.25, 1, rng, 0.06);
      if (j === 2 || j === 4) {
        const berry = p.clone().add(new THREE.Vector3(0, 0.012, 0));
        const r = 0.008 + rng() * 0.003;
        const top = berry.clone().add(new THREE.Vector3(0, r * 1.7, 0));
        addTaperedTubeSegment(b, berry, top, r, r * 0.78, 6,
          [0.12, 0.10, 0.30], [0.19, 0.16, 0.42], 0.0, 0.0, 3);
      }
    }
  }
  return finalizeBuilder(b);
}

/**
 * Alpine rosette: compact, ground-hugging whorl of fleshy, tapered leaves.
 * It is deliberately distinct from the taller flowering-shrub architecture.
 */
export function generateAlpineRosette(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();
  const leafCount = 7 + Math.floor(rng() * 3);
  const base: [number, number, number] = [0.20, 0.34, 0.18];
  const tip: [number, number, number] = [0.48, 0.56, 0.32];
  addFoliageRosette(b, new THREE.Vector3(0, 0.002, 0), 0.045, leafCount, base, tip, 0.16, 7, rng, 0.12);
  return finalizeBuilder(b);
}

/**
 * ALGORITHM 5B: Coastal Fjord Reeds & Cattail Spikes
 */
export function generateFjordReed(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const b = createBuilder();

  const stalks = 5;
  const stemCol0: [number, number, number] = [0.14, 0.28, 0.11];
  const stemCol1: [number, number, number] = [0.30, 0.44, 0.16];
  const spikeCol: [number, number, number] = [0.28, 0.15, 0.08];

  for (let i = 0; i < stalks; i++) {
    const yaw = (i / stalks) * Math.PI * 2 + rng() * 0.5;
    const ox = Math.cos(yaw) * (0.012 + rng() * 0.025);
    const oz = Math.sin(yaw) * (0.012 + rng() * 0.025);
    const h = 0.22 + rng() * 0.14;
    const lean = 0.025 + rng() * 0.03;

    const p0 = new THREE.Vector3(ox, -0.03, oz);
    const p1 = new THREE.Vector3(ox + Math.cos(yaw) * lean * 0.5, h * 0.55, oz + Math.sin(yaw) * lean * 0.5);
    const p2 = new THREE.Vector3(ox + Math.cos(yaw) * lean, h, oz + Math.sin(yaw) * lean);

    addTaperedTubeSegment(b, p0, p1, 0.006, 0.0045, 4, stemCol0, stemCol1, 0.0, 0.45);
    addTaperedTubeSegment(b, p1, p2, 0.0045, 0.003, 4, stemCol1, stemCol1, 0.45, 0.95);

    // Velvet cattail seed head on tallest stalks
    if (i < 3) {
      const s0 = p1.clone().lerp(p2, 0.62);
      const s1 = p1.clone().lerp(p2, 0.90);
      addTaperedTubeSegment(b, s0, s1, 0.011, 0.010, 5, spikeCol, spikeCol, 0.72, 0.92);
    }
  }

  return finalizeBuilder(b);
}
