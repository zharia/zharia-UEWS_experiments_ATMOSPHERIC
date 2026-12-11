export const FULLSCREEN_VERTEX_GLSL3 = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const COMMON_ATMOS_GLSL3 = /* glsl */ `
const float PI = 3.14159265359;
const float EARTH_RADIUS = 6371.0; // km

// Snowglobe Diorama Constants
const vec3 GLOBE_CENTER = vec3(0.0, 1.4, 0.0);
const float GLOBE_RADIUS = 5.2;
const float GLOBE_SEA_Y = 0.0;
uniform sampler2D uTerrainHeightMap;
uniform vec2 uTerrainHeightTexel;

// Analytical cancellation ray-sphere intersection for Earth shell
vec2 rayEarthLayer(vec3 ro, vec3 rd, float h) {
  float b = dot(ro, rd) + EARTH_RADIUS * rd.y;
  float c = dot(ro, ro) + 2.0 * EARTH_RADIUS * ro.y - 2.0 * EARTH_RADIUS * h - h * h;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(-1.0);
  float s = sqrt(disc);
  return vec2(-b - s, -b + s);
}

// Standard ray-sphere intersection centered at c with radius r
vec2 raySphere(vec3 ro, vec3 rd, vec3 center, float r) {
  vec3 oc = ro - center;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - r * r;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(-1.0);
  float s = sqrt(disc);
  return vec2(-b - s, -b + s);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2D(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * valueNoise2D(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float valueNoise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);

  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);

  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
}

float ridgedRockFbm3D(vec3 p) {
  float sum = 0.0;
  float amp = 0.52;
  float freq = 1.0;
  float prev = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(valueNoise3D(p * freq) * 2.0 - 1.0);
    n = n * n;
    sum += n * amp * prev;
    prev = clamp(n * 1.4, 0.2, 1.0);
    freq *= 2.17;
    amp *= 0.5;
  }
  return sum;
}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  float denom = max(0.0001, 1.0 + g2 - 2.0 * g * cosTheta);
  return (1.0 - g2) / (4.0 * PI * pow(denom, 1.5));
}

float dualHgPhase(float cosTheta, float gForward) {
  float f = hgPhase(cosTheta, gForward);
  float b = hgPhase(cosTheta, -0.25);
  return min(mix(b, f, 0.72), 2.4);
}

// Authoritative seeded terrain heightfield shared with CPU flora and depth geometry.
float globeTerrainHeight(vec2 xz) {
  if (any(greaterThan(abs(xz), vec2(5.02)))) return -0.32;
  vec2 uv = clamp(xz / 10.04 + 0.5, 0.0, 1.0);
  ivec2 size = textureSize(uTerrainHeightMap, 0);
  vec2 grid = uv * vec2(size - ivec2(1));
  ivec2 p0 = ivec2(floor(grid));
  ivec2 p1 = min(p0 + ivec2(1), size - ivec2(1));
  vec2 f = fract(grid);
  float h00 = texelFetch(uTerrainHeightMap, ivec2(p0.x, p0.y), 0).r;
  float h10 = texelFetch(uTerrainHeightMap, ivec2(p1.x, p0.y), 0).r;
  float h01 = texelFetch(uTerrainHeightMap, ivec2(p0.x, p1.y), 0).r;
  float h11 = texelFetch(uTerrainHeightMap, ivec2(p1.x, p1.y), 0).r;
  return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
}

vec3 globeTerrainNormal(vec2 xz) {
  float e = 0.035;
  float hL = globeTerrainHeight(xz - vec2(e, 0.0));
  float hR = globeTerrainHeight(xz + vec2(e, 0.0));
  float hD = globeTerrainHeight(xz - vec2(0.0, e));
  float hU = globeTerrainHeight(xz + vec2(0.0, e));
  return normalize(vec3(hL - hR, 2.0 * e, hD - hU));
}

// Returns t hit with terrain or sea plane inside the snowglobe, or -1 if missed
float intersectGlobeTerrain(vec3 ro, vec3 rd, float tMin, float tMax, out bool hitSea) {
  hitSea = false;
  float tSea = -1.0;
  if (abs(rd.y) > 0.0001) {
    float ts = (GLOBE_SEA_Y - ro.y) / rd.y;
    if (ts >= tMin && ts <= tMax) {
      vec3 sp = ro + rd * ts;
      if (length(sp.xz) <= 5.02) {
        tSea = ts;
      }
    }
  }

  float tEnd = (tSea > 0.0) ? min(tMax, tSea + 0.6) : tMax;
  float t = max(tMin, 0.01);
  float dt = (tEnd - t) / 28.0;
  if (dt <= 0.001) {
    if (tSea > 0.0) { hitSea = true; return tSea; }
    return -1.0;
  }

  float prevT = t;
  float prevDiff = (ro.y + rd.y * t) - globeTerrainHeight((ro + rd * t).xz);

  for (int i = 1; i <= 28; i++) {
    t = tMin + float(i) * dt;
    vec3 p = ro + rd * t;
    float h = globeTerrainHeight(p.xz);
    float diff = p.y - h;
    if (diff <= 0.0 && prevDiff > 0.0) {
      // Binary refine
      float a = prevT;
      float b = t;
      for (int j = 0; j < 4; j++) {
        float m = 0.5 * (a + b);
        vec3 mp = ro + rd * m;
        if (mp.y - globeTerrainHeight(mp.xz) > 0.0) a = m; else b = m;
      }
      float tHit = 0.5 * (a + b);
      if (tSea > 0.0 && tSea < tHit) {
        hitSea = true;
        return tSea;
      }
      return tHit;
    }
    prevT = t;
    prevDiff = diff;
  }

  if (tSea > 0.0) {
    hitSea = true;
    return tSea;
  }
  return -1.0;
}

// Calibrated Rayleigh + Mie + Ozone atmospheric sky scattering
vec3 computeSkyRadiance(
  vec3 rd,
  vec3 sunDir,
  vec3 sunColor,
  float solarIntensity,
  float humidity,
  float fogDensity,
  float iridescence,
  out vec3 outSunDisk
) {
  float mu = dot(rd, sunDir);
  float y = max(0.0, rd.y);
  float sunEl = sunDir.y;

  float zenithCos = max(0.02, y + 0.03 * exp(-10.0 * y));
  float viewAirMass = clamp(1.0 / zenithCos, 1.0, 18.0);
  float sunAirMass = clamp(1.0 / max(0.03, sunEl + 0.07), 1.0, 18.0);

  vec3 betaR = vec3(0.0058, 0.0135, 0.0331) * 1.4;
  float turbidity = 1.0 + humidity * 0.008 + fogDensity * 1.1;
  float betaM = 0.0028 * turbidity;
  vec3 betaO = vec3(0.00065, 0.00188, 0.00008) * 1.5;

  vec3 tauSun = exp(-(betaR * 6.5 + vec3(betaM * 1.1) + betaO * 5.0) * sunAirMass);
  vec3 tauView = exp(-(betaR * 4.8 + vec3(betaM * 0.9)) * min(viewAirMass, 11.0));

  float phaseR = (3.0 / (16.0 * PI)) * (1.0 + mu * mu);
  float phaseM = min(hgPhase(mu, 0.76), 1.6);

  float dayMask = smoothstep(-0.18, 0.14, sunEl);
  float twilightMask = smoothstep(-0.26, -0.02, sunEl) * (1.0 - smoothstep(0.02, 0.22, sunEl));

  // Properly weighted Rayleigh & Mie scattering (never blows out to white)
  vec3 inScatterR = (1.0 - tauView) * phaseR * vec3(0.45, 0.72, 1.28);
  float inScatterM = (1.0 - exp(-betaM * 4.0 * viewAirMass)) * phaseM * 0.16;

  vec3 sunIrrad = tauSun * (2.6 * solarIntensity * dayMask);
  vec3 sky = (inScatterR * 1.75 + vec3(inScatterM)) * sunIrrad;

  // Horizon atmospheric glow & ozone twilight band
  float horizonBand = pow(1.0 - y, 4.2);
  vec3 zenithBase = mix(vec3(0.05, 0.14, 0.36), vec3(0.09, 0.24, 0.56), smoothstep(0.05, 0.55, sunEl));
  sky += zenithBase * dayMask * (0.45 + 0.55 * (1.0 - horizonBand * 0.4));

  vec3 twilightColor = mix(vec3(0.08, 0.14, 0.34), vec3(0.84, 0.34, 0.24), pow(max(0.0, mu * 0.5 + 0.5), 2.2));
  sky += twilightColor * twilightMask * (0.35 + 0.65 * horizonBand) * solarIntensity;

  // Night airglow & moonlight
  float nightMask = 1.0 - smoothstep(-0.14, 0.06, sunEl);
  vec3 nightSky = mix(vec3(0.010, 0.018, 0.042), vec3(0.026, 0.044, 0.086), horizonBand);
  vec3 moonDir = normalize(vec3(-sunDir.x * 0.6, max(0.22, -sunDir.y + 0.35), -sunDir.z * 0.6));
  float moonMu = max(0.0, dot(rd, moonDir));
  nightSky += vec3(0.12, 0.18, 0.30) * min(hgPhase(moonMu, 0.7), 1.4) * nightMask * 0.35;
  sky += nightSky * nightMask;

  if (iridescence > 0.01) {
    vec3 prism = 0.5 + 0.5 * cos(6.28318 * (mu * 1.4 + y * 0.6 + vec3(0.0, 0.33, 0.67)));
    sky = mix(sky, sky * (0.72 + 0.78 * prism), iridescence * 0.42);
  }

  // Crisp solar disk + corona
  float sunAngular = acos(clamp(mu, -1.0, 1.0));
  float sunDisc = smoothstep(0.018, 0.011, sunAngular);
  float corona = exp(-sunAngular * 24.0) * 0.28 + exp(-sunAngular * 7.0) * 0.05;
  float horizonFade = smoothstep(-0.04, 0.03, rd.y);
  outSunDisk = (sunDisc * 6.5 + corona * 1.1) * tauSun * sunColor * dayMask * horizonFade;

  if (nightMask > 0.01 && rd.y > 0.0) {
    float moonAng = acos(clamp(dot(rd, moonDir), -1.0, 1.0));
    float moonDisc = smoothstep(0.020, 0.014, moonAng);
    outSunDisk += vec3(0.85, 0.92, 1.0) * moonDisc * 2.2 * nightMask * horizonFade;

    vec3 starCell = floor(rd * 340.0);
    float sHash = hash13(starCell);
    if (sHash > 0.996) {
      vec3 cellCenter = normalize(starCell + 0.5);
      float dStar = length(rd - cellCenter) * 340.0;
      float starBright = smoothstep(0.35, 0.02, dStar) * ((sHash - 0.996) / 0.004);
      sky += vec3(0.85, 0.90, 1.0) * starBright * 1.2 * nightMask * smoothstep(0.02, 0.22, rd.y);
    }
  }

  // Preserve a blue zenith where it contributes to depth, but prevent the
  // low-angle Rayleigh scattering from forming a conspicuous blue horizon
  // inside the globe. Desaturate only the atmospheric limb, with a restrained
  // warm-neutral bias that follows the existing day/twilight/night balance.
  float neutralHorizon = pow(1.0 - y, 3.0);
  float skyLuminance = dot(sky, vec3(0.299, 0.587, 0.114));
  vec3 horizonNeutral = mix(vec3(1.035, 1.010, 0.965),
                            vec3(1.020, 0.995, 0.955), nightMask);
  sky = mix(sky, vec3(skyLuminance) * horizonNeutral,
            neutralHorizon * 0.88);

  return max(sky, vec3(0.0));
}
`;
