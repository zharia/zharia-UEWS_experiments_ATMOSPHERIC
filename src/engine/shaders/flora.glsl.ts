import { COMMON_ATMOS_GLSL3 } from './common.glsl';

export const FLORA_VERTEX_GLSL3 = /* glsl */ `
precision highp float;

in float aWindWeight;
in float aMatKind;
in vec4 aInstanceParam;
in float aLightExposure;

uniform float uTime;
uniform vec3 uWindVector;
uniform float uTurbulence;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vViewNormal;
out vec3 vVertColor;
out vec2 vUv;
out float vMatKind;
out float vWindWeight;
out vec4 vInstParam;
out float vLightExposure;

void main() {
  // Base world position of this instance root
  vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 localWorld = instanceMatrix * vec4(position, 1.0);

  // Hierarchical wind sway: steady lean along wind + multi-harmonic gust flutter
  vec2 windXZ = uWindVector.xz * 18.0;
  float windMag = clamp(length(windXZ), 0.08, 1.65);
  vec2 windDir = windMag > 0.001 ? windXZ / windMag : vec2(1.0, 0.0);

  float phase = aInstanceParam.x + dot(instOrigin.xz, vec2(1.7, 2.3));
  float gust = 0.55 + 0.45 * sin(uTime * (1.2 + windMag * 0.9) + phase);
  float flutter = sin(uTime * (3.6 + windMag * 1.8) + phase * 2.7 + position.y * 8.0);

  float flex = aWindWeight * aWindWeight * aInstanceParam.w * (0.014 + windMag * 0.024);
  float swayX = windDir.x * flex * (0.55 + 0.65 * gust) + flutter * flex * 0.24 * (0.4 + uTurbulence);
  float swayZ = windDir.y * flex * (0.55 + 0.65 * gust) + cos(uTime * 3.1 + phase * 1.9) * flex * 0.20 * (0.4 + uTurbulence);

  localWorld.x += swayX;
  localWorld.z += swayZ;
  localWorld.y -= (swayX * swayX + swayZ * swayZ) * 0.45;

  // Transform normal accurately with instance matrix
  mat3 instMat3 = mat3(instanceMatrix);
  vec3 worldN = normalize(instMat3 * normal);

  vWorldPos = localWorld.xyz;
  vWorldNormal = worldN;
  vViewNormal = normalize(mat3(viewMatrix) * worldN);
  vVertColor = color * instanceColor;
  vUv = uv;
  vMatKind = aMatKind;
  vWindWeight = aWindWeight;
  vInstParam = aInstanceParam;
  vLightExposure = aLightExposure;

  gl_Position = projectionMatrix * viewMatrix * localWorld;
}
`;

export const FLORA_FRAGMENT_GLSL3 = /* glsl */ `
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec3 vViewNormal;
in vec3 vVertColor;
in vec2 vUv;
in float vMatKind;
in float vWindWeight;
in vec4 vInstParam;
in float vLightExposure;

layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 materialData;
layout(location = 2) out vec4 normalData;

uniform sampler2D uWeatherMap;

uniform vec3 uCameraPos;
uniform float uFloraPalette; // 0 alpine ecosystem, 1 tropical/subtropical ecosystem
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyZenithTint;
uniform vec3 uSkyHorizonTint;
uniform float uHumidity;
uniform float uTemperature;
uniform float uFogDensity;
uniform float uRainIntensity;
uniform vec3 uWindVector;

uniform float uCloudBaseKm;
uniform float uCloudDensity;
uniform float uCloudCoverage;
uniform float uCloudShadows;

uniform float uLightningIntensity;
uniform vec3 uLightningPos;
uniform vec3 uLightningColor;

${COMMON_ATMOS_GLSL3}

float sampleFloraCloudShadow(vec3 gp) {
  if (uCloudShadows < 0.5) return 1.0;
  vec3 lDir = uSunDir.y > 0.02 ? uSunDir : normalize(vec3(uSunDir.x, 0.25, uSunDir.z));
  float baseH = 0.72 + clamp((uCloudBaseKm - 0.6) / 8.5, 0.0, 1.0) * 3.1;
  float tToBase = max(0.0, baseH - gp.y) / max(0.14, lDir.y);
  vec3 cloudHit = gp + lDir * min(tToBase, 7.5);
  vec2 adv = uWindVector.xz * uTime * 8.0;
  vec2 wUv = (cloudHit.xz - adv) * 0.135;
  float cov = texture(uWeatherMap, wUv).r;
  float thresh = 1.0 - clamp(uCloudCoverage * 0.88, 0.05, 0.92);
  float shadowMask = smoothstep(thresh * 0.78, thresh + 0.34, cov);
  return 1.0 - shadowMask * clamp(uCloudDensity * 0.5, 0.18, 0.74);
}

float floraHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float floraNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = floraHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = floraHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = floraHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = floraHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = floraHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = floraHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = floraHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = floraHash31(i + vec3(1.0, 1.0, 1.0));
  float x00 = mix(n000, n100, f.x);
  float x10 = mix(n010, n110, f.x);
  float x01 = mix(n001, n101, f.x);
  float x11 = mix(n011, n111, f.x);
  return mix(mix(x00, x10, f.y), mix(x01, x11, f.y), f.z);
}

// Fade detail as its projected footprint approaches a pixel. This avoids
// turning high-frequency pigment into shimmer or speckle at normal distance.
float floraFilteredNoise3(vec3 p) {
  float footprint = max(max(fwidth(p.x), fwidth(p.y)), fwidth(p.z));
  float detailWeight = 1.0 - smoothstep(0.32, 0.88, footprint);
  return mix(0.5, floraNoise3(p), detailWeight);
}

// Procedural bump mapping: estimate the height-field gradient in world space
// and perturb the shading normal. Geometry and silhouettes remain unchanged.
vec3 floraBumpNormal(vec3 p, vec3 geometricNormal, float matKind) {
  vec3 n = normalize(geometricNormal);
  vec3 dpdx = dFdx(p);
  vec3 dpdy = dFdy(p);
  // The generated trees are deliberately small in world units. These
  // amplitudes are calibrated to that scale so bark relief and leaf/needle
  // cuticle structure survive at the normal snowglobe viewing distance.
  float heightScale = matKind < 0.5 ? 0.095
    : matKind < 1.5 ? 0.032
    : matKind < 2.5 ? 0.046
    : matKind < 4.5 ? 0.020
    : matKind < 5.5 ? 0.008
    : matKind < 6.5 ? 0.005 : 0.014;

  float h;
  if (matKind < 0.5) {
    // Bark: elongated ridges aligned to the trunk/branch axis.
    float ridge = floraFilteredNoise3(vec3(p.x * 62.0, p.y * 8.0, p.z * 62.0));
    float fissure = floraFilteredNoise3(vec3(p.x * 19.0, p.y * 3.5, p.z * 19.0));
    h = ridge * 0.68 + fissure * 0.32;
  } else if (matKind < 1.5) {
    // Deciduous foliage: soft, rounded venation and lobed surface relief.
    float broad = floraFilteredNoise3(p * 17.0);
    float veins = floraFilteredNoise3(vec3(p.x * 39.0, p.y * 22.0, p.z * 39.0));
    h = broad * 0.72 + veins * 0.28;
  } else if (matKind < 2.5) {
    // Conifer foliage: finer, directional needle-scale ridges.
    float clusters = floraFilteredNoise3(p * 31.0);
    float needles = floraFilteredNoise3(vec3(p.x * 74.0, p.y * 34.0, p.z * 74.0));
    h = clusters * 0.58 + needles * 0.42;
  } else {
    h = floraFilteredNoise3(p * 24.0);
  }

  float hx = dFdx(h);
  float hy = dFdy(h);
  vec3 r1 = cross(dpdy, n);
  vec3 r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  if (abs(det) < 1e-7) return n;

  // Cotangent-frame bump perturbation. Divide by the signed determinant:
  // the previous scaled-gradient form attenuated the normal perturbation by
  // the projected triangle area, making relief disappear at ordinary scale.
  vec3 surfaceGradient = (hx * r1 + hy * r2) / det;
  return normalize(n - heightScale * surfaceGradient);
}

// Chromatographic pigment fields are evaluated in each botanical organ's
// UV domain, not painted across the globe in world coordinates. UV.y follows
// leaf base-to-tip or bark segment length; UV.x follows the lamina/circumference.
// A small world-space organ phase prevents every leaf on a specimen repeating
// the same chromatogram while preserving continuity within each organ.
vec3 floraChromatography(vec2 uv, vec3 worldPos, float seed, float matKind, float lightExposure) {
  float organPhase = floraNoise3(worldPos * 3.7 + vec3(seed * 0.37));
  vec2 warp = vec2(
    floraNoise3(vec3(uv * vec2(3.1, 5.4), seed + organPhase * 7.0)),
    floraNoise3(vec3(uv * vec2(4.7, 2.8), seed * 1.7 + organPhase * 11.0))
  ) - 0.5;
  vec2 q = uv + warp * 0.16;

  // Broad chromatographic fronts and narrower pigment pools overlap rather
  // than forming a single binary mask. The fields are stable per specimen.
  float fieldA = floraNoise3(vec3(q * vec2(4.2, 6.8), seed + organPhase * 13.0));
  float fieldB = floraNoise3(vec3(q * vec2(7.5, 3.6) + 4.1, seed * 1.31 + 2.7));
  float fieldC = floraNoise3(vec3(q * vec2(11.0, 8.5) - 2.3, seed * 0.73 + 8.4));
  float veins = 1.0 - smoothstep(0.035, 0.12, abs(q.x - 0.5) * (0.65 + q.y * 0.9));
  float tipAccumulation = smoothstep(0.42, 0.98, q.y);
  float edgeAccumulation = smoothstep(0.18, 0.48, abs(q.x - 0.5));

  if (matKind < 0.5) {
    // Bark: longitudinal tannin/resin streaks, pale lichen-like patches and
    // darker fissure pools aligned with the tube's length axis.
    float streak = floraNoise3(vec3(q.x * 18.0, q.y * 3.2, seed + organPhase * 5.0));
    float lichen = smoothstep(0.60, 0.79, fieldB) * (1.0 - smoothstep(0.84, 1.0, fieldC));
    float tannin = smoothstep(0.52, 0.78, streak);
    return vec3(0.94 + lichen * 0.10 - tannin * 0.16,
                0.94 + lichen * 0.09 - tannin * 0.14,
                0.91 + lichen * 0.08 - tannin * 0.11);
  }

  if (matKind < 1.5) {
    // Deciduous lamina: chlorophyll pools, carotenoid migration to tips/edges,
    // and anthocyanin accumulation in stressed or senescent patches.
    float sunAcclimation = smoothstep(0.25, 0.82, lightExposure);
    float shadeAcclimation = 1.0 - sunAcclimation;
    float chlorophyll = smoothstep(0.30, 0.72, fieldA)
      * (0.78 + veins * 0.22 + shadeAcclimation * 0.14);
    float carotenoid = smoothstep(0.39, 0.73, fieldB)
      * (0.55 + tipAccumulation * 0.45 + sunAcclimation * 0.18);
    float anthocyanin = smoothstep(0.57, 0.82, fieldC)
      * (0.38 + edgeAccumulation * 0.62);
    return vec3(0.91 + chlorophyll * 0.10 + carotenoid * 0.10 + anthocyanin * 0.09,
                0.94 + chlorophyll * 0.09 + carotenoid * 0.06 - anthocyanin * 0.035,
                0.87 + chlorophyll * 0.045 - carotenoid * 0.025 + anthocyanin * 0.10);
  }

  if (matKind < 2.5) {
    // Conifer scales/needles: concentrated chlorophyll bands with amber
    // resinous tips and cool blue-green wax bloom.
    float chlorophyll = smoothstep(0.28, 0.70, fieldA);
    float resin = smoothstep(0.60, 0.84, fieldC) * (0.45 + tipAccumulation * 0.55);
    float wax = smoothstep(0.35, 0.68, fieldB);
    return vec3(0.91 + chlorophyll * 0.07 + resin * 0.10 + wax * 0.015,
                0.94 + chlorophyll * 0.08 + resin * 0.045 + wax * 0.04,
                0.93 + chlorophyll * 0.07 - resin * 0.025 + wax * 0.055);
  }

  if (matKind < 5.5) {
    // Bryophyte cushions: chlorophyll-rich shoots with darker basal zones
    // and occasional warm sporophyte pigmentation.
    float chlorophyll = smoothstep(0.25, 0.72, fieldA);
    float sporophyte = smoothstep(0.68, 0.88, fieldC) * tipAccumulation;
    return vec3(0.91 + chlorophyll * 0.07 + sporophyte * 0.08,
                0.93 + chlorophyll * 0.08 + sporophyte * 0.035,
                0.86 + chlorophyll * 0.05 - sporophyte * 0.025);
  }
  if (matKind < 6.5) {
    // Lichen thalli: muted mineral greens, ochres and cool grey-green pools.
    float mineral = smoothstep(0.34, 0.76, fieldB);
    float photobiont = smoothstep(0.38, 0.74, fieldA);
    return vec3(0.94 + mineral * 0.07 - photobiont * 0.035,
                0.93 + mineral * 0.055 + photobiont * 0.025,
                0.88 + mineral * 0.04 + photobiont * 0.05);
  }
  if (matKind < 7.5) {
    // Alpine rosette leaves: waxy, chlorophyll-rich lamina with pale tips.
    float wax = smoothstep(0.35, 0.70, fieldB);
    float chlorophyll = smoothstep(0.28, 0.72, fieldA);
    return vec3(0.92 + chlorophyll * 0.07 + wax * 0.025,
                0.94 + chlorophyll * 0.07 + wax * 0.035,
                0.88 + chlorophyll * 0.05 + wax * 0.04);
  }

  // Flowers and understory: anthocyanin-rich pools with carotenoid centres.
  float anthocyanin = smoothstep(0.30, 0.72, fieldA);
  float carotenoid = smoothstep(0.54, 0.82, fieldB);
  float chlorophyll = smoothstep(0.46, 0.75, fieldC);
  return vec3(0.94 + anthocyanin * 0.08 + carotenoid * 0.07,
              0.91 + anthocyanin * 0.025 + carotenoid * 0.065 + chlorophyll * 0.035,
              0.94 + anthocyanin * 0.09 - carotenoid * 0.025);
}

void main() {
  // Stable visible botanical baseline: preserve per-species vertex and
  // instance colours, with restrained hemisphere/sun shaping. The previous
  // physically elaborate shader could drive the low-albedo geometry into
  // near-black under the snowglobe's interior lighting configuration.
  vec3 albedo = max(vVertColor, vec3(0.0));

  // Organ-local surfel detail: a raised midrib and fine lateral venation on
  // broad leaves; a narrow waxy ridge on each needle. The splat UVs are
  // reset per organ, so the pattern follows the leaf rather than world axes.
  if (vMatKind > 0.5 && vMatKind < 1.5) {
    float acrossLeaf = abs(vUv.x - 0.5) * 2.0;
    float midrib = exp(-abs(vUv.x - 0.5) * 92.0);
    float veinPhase = vUv.y * 42.0 + acrossLeaf * 15.0;
    float lateralVeins = pow(max(0.0, sin(veinPhase)), 18.0)
      * smoothstep(0.08, 0.34, acrossLeaf)
      * (1.0 - smoothstep(0.66, 0.96, acrossLeaf));
    float edgePigment = smoothstep(0.70, 1.0, acrossLeaf);
    albedo *= vec3(
      0.94 + midrib * 0.12 + lateralVeins * 0.035 - edgePigment * 0.07,
      0.97 + midrib * 0.13 + lateralVeins * 0.055 - edgePigment * 0.045,
      0.92 + midrib * 0.08 + lateralVeins * 0.025 + edgePigment * 0.025
    );
  } else if (vMatKind > 1.5 && vMatKind < 2.5) {
    float needleRidge = exp(-abs(vUv.x - 0.5) * 76.0);
    float needleTip = smoothstep(0.76, 1.0, vUv.y);
    albedo *= vec3(
      0.91 + needleRidge * 0.12 + needleTip * 0.035,
      0.96 + needleRidge * 0.15 + needleTip * 0.045,
      0.94 + needleRidge * 0.19 + needleTip * 0.065
    );
  } else if (vMatKind > 4.5 && vMatKind < 5.5) {
    float shootTip = smoothstep(0.45, 1.0, vUv.y);
    float shootRidge = exp(-abs(vUv.x - 0.5) * 18.0);
    albedo *= vec3(0.92 + shootRidge * 0.08, 0.95 + shootTip * 0.06, 0.90 + shootRidge * 0.05);
  } else if (vMatKind > 5.5 && vMatKind < 6.5) {
    float thallusGrain = floraFilteredNoise3(vWorldPos * 148.0);
    float lobeEdge = smoothstep(0.66, 0.96, abs(vUv.x - 0.5) * 2.0);
    albedo *= vec3(0.82 + thallusGrain * 0.34, 0.84 + thallusGrain * 0.30, 0.78 + lobeEdge * 0.18);
  } else if (vMatKind > 6.5 && vMatKind < 7.5) {
    float leafRidge = exp(-abs(vUv.x - 0.5) * 82.0);
    albedo *= vec3(0.92 + leafRidge * 0.12, 0.96 + leafRidge * 0.13, 0.90 + leafRidge * 0.08);
  }
  vec3 geometricNormal = normalize(vWorldNormal);
  vec3 n = floraBumpNormal(vWorldPos, geometricNormal, vMatKind);

  // Planetary climate field: the basin's north/south axis supplies a
  // continuous latitudinal gradient, while local elevation and moisture
  // modulate it. Broad low-frequency variation prevents hard biome bands.
  float latitude = clamp(abs(vWorldPos.z) / 4.45, 0.0, 1.0);
  float latitudeCold = smoothstep(0.10, 0.96, latitude);
  float elevationCold = smoothstep(0.24, 0.94, clamp(vInstParam.z, 0.0, 1.1));
  float regionalDrift = floraFilteredNoise3(vec3(
    vWorldPos.x * 0.72 + 13.7,
    vInstParam.z * 1.15,
    vWorldPos.z * 0.72 - 8.2
  ));
  float coldness = clamp(
    latitudeCold * 0.48 + elevationCold * 0.38
    + (regionalDrift - 0.5) * 0.28,
    0.0, 1.0
  );

  // Each plant carries a stable phase seed. It shifts its own pigment
  // structures and palette response, so neighbouring specimens do not share
  // a repeated world-space colour stamp.
  float plantSeed = vInstParam.x;
  float plantVariation = sin(plantSeed * 1.731 + 0.7);
  float plantBrightness = 0.96 + 0.07 * (plantVariation * 0.5 + 0.5);
  vec3 plantChroma = vec3(
    0.985 + 0.025 * sin(plantSeed + 0.4),
    0.985 + 0.025 * sin(plantSeed * 1.37 + 2.1),
    0.980 + 0.030 * sin(plantSeed * 1.91 + 4.2)
  );

  // Restrained, material-specific palette adaptation. Climate changes hue
  // subtly; it must not replace the underlying species pigment.
  vec3 barkWarm = vec3(1.04, 0.99, 0.91);
  vec3 barkCold = vec3(0.98, 1.00, 1.02);
  vec3 leafTemperate = vec3(0.96, 1.035, 0.91);
  vec3 leafCold = vec3(0.96, 1.00, 1.015);
  vec3 needleTemperate = vec3(0.93, 1.015, 0.96);
  vec3 needleCold = vec3(0.91, 0.98, 1.035);
  vec3 flowerChroma = vec3(1.025, 0.99, 1.025);
  vec3 mossChroma = mix(vec3(0.96, 1.025, 0.91), vec3(0.94, 0.99, 0.98), coldness * 0.72);
  vec3 lichenChroma = mix(vec3(1.025, 1.01, 0.94), vec3(0.97, 0.99, 1.02), coldness * 0.78);
  vec3 rosetteChroma = mix(vec3(0.96, 1.025, 0.93), vec3(1.01, 1.00, 0.96), coldness * 0.66);
  vec3 materialChroma = vMatKind < 0.5
    ? mix(barkWarm, barkCold, coldness * 0.72)
    : vMatKind < 1.5
      ? mix(leafTemperate, leafCold, coldness * 0.82)
      : vMatKind < 2.5
        ? mix(needleTemperate, needleCold, coldness * 0.88)
        : vMatKind < 4.5 ? flowerChroma
        : vMatKind < 5.5 ? mossChroma
        : vMatKind < 6.5 ? lichenChroma : rosetteChroma;

  // Multi-scale, phase-shifted pigment: large mottled patches, mid-scale
  // species texture, then fine cuticular grain. Bark retains longitudinal
  // grain; foliage gets clustered pigment rather than uniform green noise.
  vec3 phaseOffset = vec3(plantSeed * 2.17, plantSeed * 0.73, -plantSeed * 1.61);
  float broadPigment = floraFilteredNoise3(vWorldPos * 3.8 + phaseOffset);
  float finePigment = floraFilteredNoise3(vWorldPos * 18.0 + phaseOffset * 1.9);
  float microPigment = floraFilteredNoise3(vWorldPos * 96.0 + phaseOffset * 3.1);
  float ultraMicro = floraFilteredNoise3(vWorldPos * 168.0 + phaseOffset * 4.7);
  float clusterPigment = floraFilteredNoise3(vWorldPos * 2.25 + phaseOffset * 0.6);
  float pigment = (broadPigment - 0.5) * 0.38
    + (finePigment - 0.5) * 0.20
    + (microPigment - 0.5) * 0.105
    + (ultraMicro - 0.5) * 0.055
    + (clusterPigment - 0.5) * (vMatKind > 0.5 && vMatKind < 2.5 ? 0.22 : 0.11);

  // High-frequency organ-local pigment is deliberately stronger than the
  // previous barely perceptible colour wash. Derivative filtering fades it
  // before it aliases, while the UV domain keeps veins aligned to each leaf.
  float uvFootprint = max(fwidth(vUv.x), fwidth(vUv.y));
  float uvDetailWeight = 1.0 - smoothstep(0.018, 0.075, uvFootprint);
  float organGrain = floraNoise3(vec3(vUv * vec2(190.0, 270.0), plantSeed * 0.37));
  float organMottle = floraNoise3(vec3(vUv * vec2(74.0, 112.0), plantSeed * 0.61 + 3.7));
  float veinFiligree = 1.0 - smoothstep(0.012, 0.055,
    abs(fract(vUv.y * 17.0 + (vUv.x - 0.5) * 8.0) - 0.5));
  float organContrast = (organGrain - 0.5) * 0.22
    + (organMottle - 0.5) * 0.18;
  if (vMatKind > 0.5 && vMatKind < 1.5) {
    organContrast += (veinFiligree - 0.5) * 0.16;
  } else if (vMatKind > 1.5 && vMatKind < 2.5) {
    organContrast += (exp(-abs(fract(vUv.x * 9.0) - 0.5) * 12.0) - 0.25) * 0.18;
  }
  pigment += organContrast * uvDetailWeight;

  float barkGrain = floraFilteredNoise3(vec3(
    vWorldPos.x * 48.0 + plantSeed,
    vWorldPos.y * 7.0,
    vWorldPos.z * 48.0 - plantSeed
  ));
  float materialGrain = vMatKind < 0.5
    ? (barkGrain - 0.5) * 0.22
    : pigment * (vMatKind > 2.5 ? 0.62 : 1.0);
  vec3 chromatogram = floraChromatography(vUv, vWorldPos, plantSeed, vMatKind, vLightExposure);

  // Tropical/subtropical pigment study. Pigment and surface response only:
  // geometry and placement are supplied by the selected biome profile.
  if (uFloraPalette > 0.5 && vMatKind > 0.5 && vMatKind < 1.5) {
    float juvenileSignal = floraNoise3(vec3(plantSeed * 0.73, plantSeed * 1.91, 4.7));
    float juvenile = smoothstep(0.34, 0.78, juvenileSignal);
    float tipFlush = smoothstep(0.18, 0.92, vUv.y);
    float marginFlush = smoothstep(0.52, 0.96, abs(vUv.x - 0.5) * 2.0);
    float anthocyaninField = clamp(juvenile * (0.46 + tipFlush * 0.34 + marginFlush * 0.20), 0.0, 1.0);
    float pigmentMottle = floraNoise3(vec3(vUv * vec2(8.0, 13.0), plantSeed * 0.41));
    anthocyaninField *= 0.78 + pigmentMottle * 0.22;

    // Mature chlorophyll greens transition through carotenoid amber into
    // anthocyanin-rich copper/crimson on expanding leaves.
    float sunAcclimation = smoothstep(0.25, 0.82, vLightExposure);
    // Saturated field-botany palette: deep chlorophyll, oxblood juvenile
    // flush and burnt-orange carotenoids. Avoid chalky pastel greens.
    vec3 shadeChlorophyll = vec3(0.105, 0.285, 0.075);
    vec3 sunChlorophyll = vec3(0.205, 0.435, 0.095);
    vec3 matureChlorophyll = mix(shadeChlorophyll, sunChlorophyll, sunAcclimation);
    vec3 juvenileAnthocyanin = vec3(0.40, 0.028, 0.018);
    vec3 carotenoidTransition = mix(vec3(0.62, 0.205, 0.025), vec3(0.82, 0.34, 0.035), sunAcclimation);
    vec3 tropicalLeaf = mix(matureChlorophyll, juvenileAnthocyanin, anthocyaninField);
    float transitionBand = smoothstep(0.20, 0.58, anthocyaninField)
      * (1.0 - smoothstep(0.62, 0.92, anthocyaninField));
    tropicalLeaf = mix(tropicalLeaf, carotenoidTransition, transitionBand * 0.42);

    // Irregular pale chlorophyll islands provide restrained variegation.
    float variegation = smoothstep(0.70, 0.84,
      floraNoise3(vec3(vUv * vec2(5.5, 7.0), plantSeed + 19.0)));
    tropicalLeaf = mix(tropicalLeaf, vec3(0.56, 0.62, 0.25), variegation * 0.13);
    chromatogram = mix(chromatogram, tropicalLeaf, 0.82);
    // Blend the physiological pigment profile into species-specific vertex colour
    // rather than using it only as a multiplier; this keeps broad leaves legible
    // at the normal snowglobe viewing distance.
    albedo = mix(albedo, tropicalLeaf, 0.92);
  }
  // Blend pigment separation into the generated species colours; this is
  // organ-local diffusion, while the earlier climate tint remains regional.
  float chromatogramStrength = vMatKind < 0.5 ? 0.42 : 0.52;
  albedo *= mix(vec3(1.0), chromatogram, chromatogramStrength);

  // Moisture is spatially varying per plant and affects both pigment and
  // reflectance; wet plants darken and gain a restrained waxy sheen.
  float humidity01 = clamp(uHumidity * 0.01, 0.0, 1.0);
  float wetness = clamp(vInstParam.y, 0.0, 1.0);
  float moistureDarkening = 1.0 - wetness
    * (clamp(uRainIntensity, 0.0, 1.0) * 0.16 + humidity01 * 0.055);
  // Botanical pigments must remain chromatic after atmospheric lighting.
  // Apply this to foliage, flowering organs and rosette leaves, while leaving
  // bark, moss and lichen in their naturally restrained mineral/structural range.
  bool chromaticOrgan = (vMatKind > 0.5 && vMatKind < 2.5)
    || (vMatKind > 2.5 && vMatKind < 5.5)
    || (vMatKind > 6.5 && vMatKind < 7.5);
  if (chromaticOrgan) {
    float organLuma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
    float saturation = (vMatKind > 2.5 && vMatKind < 5.5) ? 1.72 : 1.82;
    albedo = mix(vec3(organLuma), albedo, saturation);
    albedo = max((albedo - vec3(0.012)) * 0.91, vec3(0.0));
  }
  albedo *= materialChroma * plantChroma
    * plantBrightness * (1.0 + materialGrain) * moistureDarkening;
  // Subtle directional sheen: stronger on waxy needles and wet leaves,
  // restrained on rough bark.
  vec3 keyDir = normalize(vec3(-0.35, 0.82, 0.44));
  float key = 0.32 + 0.68 * max(dot(n, keyDir), 0.0);
  float hemi = 0.76 + 0.24 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  float tropicalLeafSheen = uFloraPalette > 0.5 && vMatKind > 0.5 && vMatKind < 1.5
    ? mix(0.09, 0.22, smoothstep(0.25, 0.82, vLightExposure)) : 0.0;
  float sheen = pow(max(dot(reflect(-keyDir, n), normalize(uCameraPos - vWorldPos)), 0.0), 18.0)
    * (vMatKind > 0.5 ? 0.10 + uRainIntensity * 0.10 + tropicalLeafSheen : 0.025);
  vec3 col = albedo * key * hemi * 1.14 + sheen * vec3(0.42, 0.48, 0.34);

  // Cold-weather frosting follows exposed upper surfaces and material type.
  float coldFactor = 1.0 - smoothstep(-2.5, 3.5, uTemperature);
  float frostNoise = floraNoise3(vWorldPos * 26.0 + vec3(2.7, 0.0, 4.1));
  float frost = coldFactor
    * smoothstep(0.38, 0.86, vWorldPos.y)
    * smoothstep(0.28, 0.82, n.y)
    * (0.72 + frostNoise * 0.28)
    * (vMatKind > 1.5 ? 0.34 : vMatKind > 0.5 ? 0.22 : 0.08);
  col = mix(col, vec3(0.82, 0.88, 0.94), clamp(frost, 0.0, 0.48));

  // Gentle lightning response; base vegetation remains visible at zero light.
  if (uLightningIntensity > 0.01) {
    vec3 toL = uLightningPos - vWorldPos;
    float attenuation = 1.0 / (1.0 + dot(toL, toL) * 0.32);
    col += albedo * uLightningColor * uLightningIntensity * attenuation * 0.55;
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  // Discrete semantic ID in a separate MRT attachment. Zero is reserved for
  // non-flora geometry (terrain) and cleared background; valid flora IDs are 1..8.
  float materialId = floor(vMatKind + 0.5) + 1.0;
  materialData = vec4(materialId / 255.0, 0.0, 0.0, 1.0);
  vec3 outputNormal = normalize(vViewNormal);
  if (!gl_FrontFacing) outputNormal = -outputNormal;
  normalData = vec4(outputNormal * 0.5 + 0.5, 1.0);
}
`;
