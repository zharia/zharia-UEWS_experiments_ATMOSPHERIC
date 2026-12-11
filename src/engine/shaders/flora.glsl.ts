import { COMMON_ATMOS_GLSL3 } from './common.glsl';

export const FLORA_VERTEX_GLSL3 = /* glsl */ `
precision highp float;

in float aWindWeight;
in float aMatKind;
in vec4 aInstanceParam;

uniform float uTime;
uniform vec3 uWindVector;
uniform float uTurbulence;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vVertColor;
out float vMatKind;
out float vWindWeight;
out vec4 vInstParam;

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
  vVertColor = color * instanceColor;
  vMatKind = aMatKind;
  vWindWeight = aWindWeight;
  vInstParam = aInstanceParam;

  gl_Position = projectionMatrix * viewMatrix * localWorld;
}
`;

export const FLORA_FRAGMENT_GLSL3 = /* glsl */ `
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec3 vVertColor;
in float vMatKind;
in float vWindWeight;
in vec4 vInstParam;

out vec4 fragColor;

uniform sampler2D uWeatherMap;

uniform vec3 uCameraPos;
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

void main() {
  // Stable visible botanical baseline: preserve per-species vertex and
  // instance colours, with restrained hemisphere/sun shaping. The previous
  // physically elaborate shader could drive the low-albedo geometry into
  // near-black under the snowglobe's interior lighting configuration.
  vec3 albedo = max(vVertColor, vec3(0.0));
  vec3 n = normalize(vWorldNormal);
  vec3 keyDir = normalize(vec3(-0.35, 0.82, 0.44));
  float key = 0.35 + 0.65 * max(dot(n, keyDir), 0.0);
  float hemi = 0.78 + 0.22 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = albedo * key * hemi * 1.35;

  // Retain a restrained cold-weather frosting response without making
  // visibility depend on cloud, sun or lightning uniforms.
  float coldFactor = 1.0 - smoothstep(-2.5, 3.5, uTemperature);
  float frost = coldFactor
    * smoothstep(0.38, 0.86, vWorldPos.y)
    * smoothstep(0.28, 0.82, n.y)
    * (vMatKind > 0.5 ? 0.42 : 0.16);
  col = mix(col, vec3(0.82, 0.88, 0.94), clamp(frost, 0.0, 0.58));

  // Gentle lightning response; base vegetation remains visible at zero light.
  if (uLightningIntensity > 0.01) {
    vec3 toL = uLightningPos - vWorldPos;
    float attenuation = 1.0 / (1.0 + dot(toL, toL) * 0.32);
    col += albedo * uLightningColor * uLightningIntensity * attenuation * 0.55;
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
