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
  // Keep all flora strictly inside the Snowglobe glass shell
  if (length(vWorldPos - GLOBE_CENTER) >= GLOBE_RADIUS - 0.15) {
    discard;
  }

  // Exact per-fragment terrain occlusion. The former low-resolution depth
  // proxy interpolated across broad triangles and could bury complete trees
  // where its surface sat above the analytic terrain heightfield.
  float groundHeight = globeTerrainHeight(vWorldPos.xz);
  if (vWorldPos.y < groundHeight + 0.002) {
    discard;
  }

  vec3 n = normalize(vWorldNormal);
  vec3 viewDir = normalize(uCameraPos - vWorldPos);

  float sunEl = uSunDir.y;
  float nightBlend = 1.0 - smoothstep(-0.08, 0.04, sunEl);
  vec3 lDir = normalize(mix(
    uSunDir,
    normalize(vec3(-uSunDir.x * 0.6, max(0.24, -uSunDir.y + 0.35), -uSunDir.z * 0.6)),
    nightBlend
  ));

  vec3 albedo = vVertColor;

  // Climate response: lush hydration boost + alpine snow dusting when cold
  float lush = clamp((uHumidity - 35.0) / 55.0, 0.0, 1.0);
  if (vMatKind > 0.5) {
    albedo *= mix(vec3(1.04, 0.96, 0.88), vec3(0.92, 1.08, 0.94), lush);
  }

  // Snow accumulation on upward-facing foliage & branches when temperature drops
  float coldFactor = smoothstep(3.5, -2.5, uTemperature);
  float altFrost = smoothstep(0.32, 0.82, vWorldPos.y + 0.25 * coldFactor);
  float snowMask = coldFactor * altFrost * smoothstep(0.22, 0.78, n.y) * (vMatKind > 0.5 ? 1.0 : 0.45);
  albedo = mix(albedo, vec3(0.84, 0.89, 0.95), clamp(snowMask * 0.88, 0.0, 0.88));

  float shadow = sampleFloraCloudShadow(vWorldPos);
  float ndotl = max(0.0, dot(n, lDir));
  float wrapDiffuse = max(0.0, (dot(n, lDir) + 0.35) / 1.35);

  // Subsurface foliage translucency when backlit by the sun
  float backLight = pow(max(0.0, dot(-viewDir, lDir)), 3.0);
  float sssWeight = (vMatKind == 1.0 || vMatKind == 3.0 || vMatKind == 4.0) ? 0.55 : (vMatKind == 2.0 ? 0.25 : 0.0);
  vec3 sss = uSunColor * albedo * backLight * sssWeight * shadow * (0.45 + 0.55 * vWindWeight);

  // Hemisphere sky ambient + interior canopy AO
  float canopyAo = mix(0.45, 1.0, clamp(0.35 + vWindWeight * 0.65, 0.0, 1.0));
  vec3 hemi = mix(uSkyHorizonTint * 0.55, uSkyZenithTint, 0.4 + 0.45 * clamp(n.y, 0.0, 1.0));
  vec3 ambient = hemi * (0.28 + 0.24 * max(0.0, n.y)) * canopyAo;

  vec3 direct = uSunColor * mix(ndotl, wrapDiffuse, vMatKind > 0.5 ? 0.55 : 0.15) * shadow * 1.18;

  // Wet foliage rain sheen
  vec3 rainSpec = vec3(0.0);
  if (uRainIntensity > 0.05) {
    vec3 halfV = normalize(lDir + viewDir);
    float spec = pow(max(0.0, dot(n, halfV)), 28.0);
    rainSpec = uSunColor * spec * uRainIntensity * 0.38 * shadow;
  }

  vec3 col = albedo * (direct + ambient) + sss + rainSpec;

  // Volumetric lightning illumination across the forest
  if (uLightningIntensity > 0.01) {
    vec3 toL = uLightningPos - vWorldPos;
    float dL = length(toL);
    float lAtten = 1.0 / (1.0 + dL * dL * 0.32);
    float lWrap = max(0.15, (dot(n, normalize(toL)) + 0.4) / 1.4);
    col += albedo * uLightningColor * uLightningIntensity * lWrap * lAtten * 1.5;
  }

  // Subtle rim haze blending with globe horizon
  float rimHaze = smoothstep(3.5, 4.95, length(vWorldPos.xz));
  vec3 mistTint = mix(uSkyHorizonTint * 0.78, uSunColor * 0.4, 0.2);
  float lowMist = exp(-max(0.0, vWorldPos.y) * 1.65) * clamp(uFogDensity, 0.0, 1.0) * 0.42;
  col = mix(col, mistTint, clamp(rimHaze * 0.32 + lowMist, 0.0, 0.72));

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;
