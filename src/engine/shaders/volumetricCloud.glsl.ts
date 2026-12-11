import { COMMON_ATMOS_GLSL3, FULLSCREEN_VERTEX_GLSL3 } from './common.glsl';
import { CLOUD_ADVECTION_FRAMING_SCALE } from '../../simulation/windField';

export const VOLUMETRIC_CLOUD_VERTEX = /* glsl */ `
precision highp float;
${FULLSCREEN_VERTEX_GLSL3}
`;

export const VOLUMETRIC_CLOUD_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler3D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler3D uShapeNoise;
uniform sampler3D uDetailNoise;
uniform sampler2D uBlueNoise;
uniform sampler2D uWeatherMap;
uniform sampler2D uFloraDepthTex;

uniform mat4 uInvProjection;
uniform mat4 uInvView;
uniform vec3 uCameraPos;
uniform vec3 uCameraForward;
uniform float uCameraNear;
uniform float uCameraFar;
uniform vec2 uResolution;
uniform float uTime;
uniform int uFrameIndex;
uniform int uWorldFraming; // 0: snowglobe, 1: open

// Sun & Sky
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyZenithTint;
uniform vec3 uSkyHorizonTint;
uniform float uSolarIntensity;
uniform float uHumidity;

// Cloud Morphology & Sculpture
uniform int uMorphology; // 0:cumulus, 1:cumulonimbus, 2:cirrus, 3:altocumulus, 4:stratus, 5:stratocumulus
uniform float uCellularScale;
uniform float uCloudBaseKm;
uniform float uCloudThicknessKm;
uniform float uDensity;
uniform float uCoverage;
uniform float uErosion;
uniform float uDomainWarp;
uniform float uAnvilFactor;
uniform float uWispyFactor;
uniform float uIridescence;

// Atmospheric Dynamics & Phenomena
uniform vec3 uWindVector;
uniform vec2 uShearVector;
uniform float uTurbulence;
uniform float uRainIntensity;
uniform float uSleetIntensity;
uniform float uSnowIntensity;
uniform float uVirgaIntensity;
uniform float uFogDensity;

// Lightning 3D point light inside cloud volume
uniform float uLightningIntensity;
uniform vec3 uLightningPos;
uniform vec3 uLightningColor;

// Rendering Quality Controls
uniform int uRaySteps;
uniform int uNoiseOctaves;
uniform float uAnisotropy;
uniform float uCloudShadows; // 0.0 or 1.0

${COMMON_ATMOS_GLSL3}

float remap(float val, float oldMin, float oldMax, float newMin, float newMax) {
  return clamp(newMin + ((val - oldMin) / max(0.0001, oldMax - oldMin)) * (newMax - newMin), min(newMin, newMax), max(newMin, newMax));
}

void getActiveCloudBounds(out float baseY, out float thickY) {
  if (uWorldFraming == 0) {
    // Keep cloud decks visibly aloft within the Snowglobe dome. The previous
    // lower bound placed ordinary cumulus almost on the terrain horizon.
    // Preserve the altitude response while lifting the whole layer by 0.55 units.
    baseY = 1.27 + clamp((uCloudBaseKm - 0.6) / 8.5, 0.0, 1.0) * 3.1;
    thickY = clamp(uCloudThicknessKm * 0.56, 0.55, 3.25);
  } else {
    baseY = uCloudBaseKm;
    thickY = uCloudThicknessKm;
  }
}

float getHeightFraction(vec3 p, float baseY, float thickY) {
  if (uWorldFraming == 0) {
    return clamp((p.y - baseY) / max(0.15, thickY), 0.0, 1.0);
  }
  float h = length(p - vec3(0.0, -EARTH_RADIUS, 0.0)) - EARTH_RADIUS;
  return clamp((h - baseY) / max(0.15, thickY), 0.0, 1.0);
}

float getHeightProfile(float hFrac) {
  if (uMorphology == 0) {
    return smoothstep(0.0, 0.14, hFrac) * smoothstep(1.0, 0.58, hFrac);
  } else if (uMorphology == 1) {
    float trunk = smoothstep(0.0, 0.09, hFrac) * smoothstep(0.95, 0.68, hFrac);
    float anvil = smoothstep(0.66, 0.85, hFrac) * smoothstep(1.0, 0.88, hFrac) * uAnvilFactor;
    return max(trunk, anvil * 1.15);
  } else if (uMorphology == 2) {
    // High, thin ice-cloud veil: a soft underside and a long, tapered upper edge.
    return smoothstep(0.0, 0.22, hFrac) * smoothstep(1.0, 0.38, hFrac);
  } else if (uMorphology == 3) {
    // Shallow mid-level cloudlets, concentrated into a distinct cellular band.
    return smoothstep(0.0, 0.16, hFrac) * smoothstep(1.0, 0.76, hFrac);
  } else if (uMorphology == 4) {
    // Broad, shallow stratus sheet with softened upper and lower boundaries.
    return smoothstep(0.0, 0.08, hFrac) * smoothstep(1.0, 0.84, hFrac);
  } else {
    // Stratocumulus has more vertical body than stratus, but remains low and broad.
    return smoothstep(0.0, 0.12, hFrac) * smoothstep(1.0, 0.64, hFrac);
  }
}

vec3 sampleWeather(vec3 p) {
  float scale = (uWorldFraming == 0) ? 0.135 : 0.022;
  vec2 adv = uWindVector.xz * uTime * ((uWorldFraming == 0) ? ${CLOUD_ADVECTION_FRAMING_SCALE.snowglobe.toFixed(1)} : ${CLOUD_ADVECTION_FRAMING_SCALE.open.toFixed(1)});
  vec2 uv = (p.xz - adv) * scale;
  return texture(uWeatherMap, uv).rgb;
}

// Two overlapping, deterministic convective cells. Their centres drift and
// meander independently, while their activity waxes and wanes on slower cycles.
// Coordinates are in the wind-advected Snowglobe frame so cloud growth and showers
// share a coherent weather system without introducing simulation state.
float evolvingWeatherCells(vec2 position) {
  vec2 windAxis = normalize(uWindVector.xz + vec2(0.0001, 0.0001));
  vec2 crossAxis = vec2(-windAxis.y, windAxis.x);

  // Keep the cell trajectories spatially coherent. Per-sample weather noise
  // belongs in cloud texture detail, not in the phase of a world-scale cell.
  float windPhase = dot(uWindVector.xz, vec2(31.7, 17.3)) * 120.0;
  float phaseA = uTime * 0.052 + 0.73 + windPhase;
  float phaseB = uTime * 0.037 + 2.1 - windPhase * 0.63;
  vec2 centreA = windAxis * (sin(phaseA) * 1.55)
    + crossAxis * (cos(phaseA * 0.73) * 1.05);
  vec2 centreB = -windAxis * (sin(phaseB) * 1.75)
    + crossAxis * (sin(phaseB * 0.81) * 1.20);

  float activityA = 0.32 + 0.68 * (0.5 + 0.5 * sin(uTime * 0.091 + 1.3 + windPhase * 0.4));
  float activityB = 0.28 + 0.72 * (0.5 + 0.5 * sin(uTime * 0.067 + 2.8 - windPhase * 0.3));
  vec2 deltaA = position - centreA;
  vec2 deltaB = position - centreB;
  float cellA = exp(-dot(deltaA, deltaA) * 1.35) * activityA;
  float cellB = exp(-dot(deltaB, deltaB) * 1.05) * activityB;
  return clamp(max(cellA, cellB), 0.0, 1.0);
}

float sampleCloudDensity(vec3 p, float baseY, float thickY, float hFrac, bool sampleDetail) {
  float heightProfile = getHeightProfile(hFrac);
  if (heightProfile <= 0.001) return 0.0;

  // Spherical dome falloff inside Snowglobe so clouds stay neatly encapsulated
  float globeMask = 1.0;
  if (uWorldFraming == 0) {
    float dCenter = length(p - GLOBE_CENTER);
    if (dCenter >= GLOBE_RADIUS - 0.16 || p.y < 0.15) return 0.0;
    globeMask = smoothstep(GLOBE_RADIUS - 0.16, GLOBE_RADIUS - 0.95, dCenter);
  }

  vec3 shearedPos = p;
  shearedPos.xz -= uShearVector * (hFrac * hFrac) * ((uWorldFraming == 0) ? 0.85 : 2.4);

  float anvilSpread = (uMorphology == 1) ? smoothstep(0.66, 0.92, hFrac) * uAnvilFactor : 0.0;
  vec3 advect = uWindVector * uTime * ((uWorldFraming == 0) ? ${CLOUD_ADVECTION_FRAMING_SCALE.snowglobe.toFixed(1)} : ${CLOUD_ADVECTION_FRAMING_SCALE.open.toFixed(1)});
  vec3 wp = shearedPos - advect;

  float weatherScale = (uWorldFraming == 0) ? 0.135 : 0.022;
  vec2 wUv = wp.xz * weatherScale;
  if (uMorphology == 3) wUv *= 1.45;
  if (uMorphology == 4) wUv *= 0.65;
  vec3 weather = texture(uWeatherMap, wUv).rgb;

  float freqMult = (uWorldFraming == 0) ? 2.4 : 1.0;
  float waveMod = 1.0;
  if (uMorphology == 3) {
    // Interlocking wave scales keep altocumulus from reading as one repeated stripe.
    float phase = wp.x * 0.85 * freqMult + wp.z * 0.45 * freqMult + weather.b * 3.0;
    float wave = 0.5 + 0.25 * sin(phase) + 0.25 * sin(phase * 1.73 + weather.g * 2.4);
    waveMod = mix(0.32, 1.28, wave);
  } else if (uMorphology == 5) {
    // Long cloud streets with slower cross-street variation.
    float phase = wp.x * 0.42 * freqMult - wp.z * 0.25 * freqMult + weather.g * 2.4;
    float street = 0.5 + 0.5 * sin(phase);
    float crossVariation = 0.5 + 0.5 * sin(phase * 0.31 + weather.b * 2.0);
    waveMod = mix(0.34, 1.22, street * mix(0.78, 1.0, crossVariation));
  } else if (uMorphology == 4) {
    // Subtle stacked lamination in a broad, otherwise-uniform deck.
    float layerPhase = hFrac * 18.0 + weather.b * 2.2 + wp.x * 0.035;
    float layers = 0.5 + 0.5 * sin(layerPhase);
    waveMod = mix(0.91, 1.07, layers);
  } else if (uMorphology == 2) {
    // Stretch the noise along the prevailing shear direction, not a fixed world axis.
    vec2 shearAxis = normalize(uShearVector + vec2(0.0001, 0.0));
    vec2 shearNormal = vec2(-shearAxis.y, shearAxis.x);
    vec2 horizontal = wp.xz;
    wp.xz = shearAxis * dot(horizontal, shearAxis) * 0.34
      + shearNormal * dot(horizontal, shearNormal) * 1.72;
  } else if (uMorphology == 0) {
    // Gentle crown fullness gives individual cumulus cells a more buoyant silhouette.
    float crown = smoothstep(0.08, 0.42, hFrac) * (1.0 - smoothstep(0.58, 0.96, hFrac));
    waveMod = mix(0.94, 1.10, crown);
  }

  float noiseScale = ((uWorldFraming == 0) ? 0.21 : 0.056) * uCellularScale;
  // A cumulonimbus anvil spreads laterally as the tower approaches its upper
  // levels. Apply the same deformation to shape and detail so the overhang
  // remains coherent instead of stretching only the coarse silhouette.
  float anvilExpansion = (uMorphology == 1)
    ? smoothstep(0.58, 0.92, hFrac) * uAnvilFactor
    : 0.0;
  vec3 morphologyPos = wp;
  morphologyPos.xz *= 1.0 - anvilExpansion * 0.32;

  // Kelvin–Helmholtz billows: a cheap, shear-aligned cloud-top wave train.
  // It is dormant at low shear and confined to the upper cloud boundary, so
  // ordinary cloud scenes pay only a few scalar operations and no extra samples.
  float shearMagnitude = length(uShearVector);
  float khStrength = smoothstep(0.14, 0.48, shearMagnitude)
    * mix(0.62, 1.0, clamp(uTurbulence, 0.0, 1.0));
  float khLayer = smoothstep(0.62, 0.80, hFrac)
    * (1.0 - smoothstep(0.94, 1.0, hFrac));
  if (khStrength > 0.001 && khLayer > 0.001) {
    vec2 khAxis = normalize(uShearVector + vec2(0.0001, 0.0));
    vec2 khNormal = vec2(-khAxis.y, khAxis.x);
    float alongFlow = dot(wp.xz, khAxis);
    float acrossFlow = dot(wp.xz, khNormal);
    float khPhase = acrossFlow * 3.1 + alongFlow * 0.12
      + uTime * 0.16 + weather.b * 2.4;
    float billow = 0.5 + 0.5 * sin(khPhase + 0.24 * sin(khPhase * 0.52));
    morphologyPos.xz += khNormal * (billow - 0.5)
      * (0.10 * khStrength * khLayer);
    waveMod *= mix(1.0, 0.72 + 0.56 * billow, khStrength * khLayer);
  }

  vec3 shapeCoord = morphologyPos * noiseScale;
  if (uDomainWarp > 0.01) {
    // RGB stores three scalar Worley fields, repurposed as bounded decorrelated
    // offsets. This is domain warping, not a vector curl or divergence-free flow.
    vec4 detailWarpSample = texture(uDetailNoise, shapeCoord * 1.4 + vec3(0.0, uTime * 0.015, 0.0));
    vec3 warpVec = (detailWarpSample.rgb - 0.5) * 2.0;
    shapeCoord += warpVec * (0.085 * uDomainWarp * (0.5 + 0.5 * uTurbulence));
  }

  vec4 lowFreq = texture(uShapeNoise, shapeCoord);
  float worleyFbm = lowFreq.g * 0.625 + lowFreq.b * 0.25 + lowFreq.a * 0.125;
  if (uNoiseOctaves <= 2) {
    worleyFbm = lowFreq.g;
  } else if (uNoiseOctaves == 3) {
    worleyFbm = lowFreq.g * 0.7 + lowFreq.b * 0.3;
  }

  // Sculpt discrete cloud domes with crisp clear-sky breaks governed by coverage.
  // Convective cells influence the coverage field itself, so towers can build
  // out of clear gaps instead of merely thickening cloud that already exists.
  float convectiveCellField = 0.0;
  if (uWorldFraming == 0 && (uMorphology == 0 || uMorphology == 1)) {
    convectiveCellField = evolvingWeatherCells(wp.xz);
  }
  float baseShape = remap(lowFreq.r, (1.0 - worleyFbm) * 0.20, 1.0, 0.0, 1.0);
  float covSignal = clamp(
    mix(0.48, weather.r, 0.72) * waveMod + convectiveCellField * 0.16,
    0.0, 1.0
  );
  float cellCoverageBoost = convectiveCellField * uCoverage
    * (uMorphology == 1 ? 0.42 : 0.28);
  float covAmount = clamp(
    uCoverage * (0.48 + 0.62 * covSignal) + cellCoverageBoost + anvilSpread * 0.28,
    0.05, 0.96
  );
  float covThreshold = mix(0.68, 0.12, covAmount);
  float shaped = remap(baseShape, covThreshold, 1.0, 0.0, 1.0) * heightProfile;

  if (shaped <= 0.002) return 0.0;

  if (sampleDetail && uNoiseOctaves >= 3) {
    vec3 detailCoord = morphologyPos * (noiseScale * 3.4) + vec3(0.0, -uTime * 0.012, 0.0);
    if (uWispyFactor > 0.2) {
      detailCoord.xz += uShearVector * hFrac * 1.4;
    }
    vec4 highFreq = texture(uDetailNoise, detailCoord);
    float highWorley = highFreq.r * 0.625 + highFreq.g * 0.25 + highFreq.b * 0.125;
    if (uNoiseOctaves >= 5) {
      vec3 micro = texture(uDetailNoise, detailCoord * 2.1).rgb;
      highWorley = mix(highWorley, micro.r * 0.5 + micro.b * 0.5, 0.28);
    }

    float detailModifier = mix(highWorley, 1.0 - highWorley, clamp(hFrac * (0.6 + 0.6 * uWispyFactor), 0.0, 1.0));
    float erosionStrength = uErosion * 0.36 * (1.0 - anvilSpread * 0.25);
    shaped = remap(shaped, erosionStrength * detailModifier * 0.65, 1.0, 0.0, 1.0);
  }

  // Convective towers breathe independently through the lower/middle body.
  float cellHeight = smoothstep(0.10, 0.30, hFrac)
    * (1.0 - smoothstep(0.70, 0.92, hFrac));
  float cellGrowth = (uMorphology == 1 ? 0.34 : 0.20) * cellHeight;
  shaped *= 1.0 + convectiveCellField * cellGrowth;

  // Snowglobe orographic response: broad analytic mountain lobes approximate
  // the island's two dominant peaks. The directional gradient creates a moist
  // windward build-up and a restrained lee-side rain-shadow effect. This is
  // intentionally cheaper than sampling the full FBM terrain function here.
  float orographicFactor = 1.0;
  if (uWorldFraming == 0 && uMorphology != 2 && uMorphology != 3) {
    vec2 massifOffset = wp.xz - vec2(-0.55, -0.35);
    vec2 secondaryOffset = wp.xz - vec2(1.65, 0.85);
    float massif = exp(-dot(massifOffset, massifOffset) * 0.24);
    float secondary = exp(-dot(secondaryOffset, secondaryOffset) * 0.42);
    float broadTerrain = massif * 1.15 + secondary * 0.82;
    vec2 terrainGradient = massifOffset * (-0.48 * 1.15 * massif)
      + secondaryOffset * (-0.84 * 0.82 * secondary);
    vec2 travelDirection = normalize(uWindVector.xz + vec2(0.0001, 0.0001));
    float upslopeFlow = dot(terrainGradient, travelDirection);
    float aboveTerrain = max(0.0, p.y - broadTerrain);
    float terrainProximity = 1.0 - smoothstep(0.42, 2.25, aboveTerrain);
    float moistAir = smoothstep(38.0, 78.0, uHumidity);
    float lowCloudLayer = (1.0 - smoothstep(0.56, 0.88, hFrac))
      * smoothstep(0.04, 0.28, hFrac);
    float windwardLift = smoothstep(-0.035, 0.22, upslopeFlow);
    float leeDrying = 1.0 - smoothstep(-0.20, 0.035, upslopeFlow);
    float terrainWeatherMask = terrainProximity * moistAir * lowCloudLayer;
    orographicFactor = 1.0 + terrainWeatherMask
      * (0.48 * windwardLift - 0.30 * leeDrying);
  }

  return shaped * uDensity * globeMask * orographicFactor;
}

float lightMarch(vec3 p, vec3 lightDir, float baseY, float thickY) {
  if (uCloudShadows < 0.5) return 0.28;
  float stepLen = thickY * 0.14;
  float totalDensity = 0.0;

  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float dist = stepLen * (0.28 + fi * fi * 0.22);
    vec3 sp = p + lightDir * dist;
    float hf = getHeightFraction(sp, baseY, thickY);
    if (hf >= 1.0 || hf <= 0.0) break;
    totalDensity += sampleCloudDensity(sp, baseY, thickY, hf, i < 2) * (stepLen * 0.34);
    if (totalDensity > 3.2) break;
  }
  return totalDensity;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 viewPos = uInvProjection * vec4(ndc, -1.0, 1.0);
  viewPos /= viewPos.w;
  vec3 rd = normalize((uInvView * vec4(viewPos.xyz, 0.0)).xyz);
  vec3 ro = uCameraPos;

  vec2 blueUv = gl_FragCoord.xy / 64.0;
  float blue = texture(uBlueNoise, blueUv).r;
  float temporalJitter = fract(blue + float(uFrameIndex & 31) * 0.61803398875);

  float baseY, thickY;
  getActiveCloudBounds(baseY, thickY);
  float topY = baseY + thickY;

  float tStart = 0.0;
  float tEnd = 0.0;
  float maxTerrainT = 120.0;

  if (uWorldFraming == 0) {
    // Snowglobe bounding sphere intersection
    vec2 gHit = raySphere(ro, rd, GLOBE_CENTER, GLOBE_RADIUS - 0.14);
    if (gHit.y <= 0.0) {
      fragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    tStart = max(0.0, gHit.x);
    tEnd = gHit.y;

    bool hitSea = false;
    float tTerr = intersectGlobeTerrain(ro, rd, tStart, tEnd, hitSea);
    if (tTerr > 0.0) {
      maxTerrainT = tTerr;
      tEnd = min(tEnd, tTerr);
    }

    float floraDepthSample = texture(uFloraDepthTex, vUv).r;
    if (floraDepthSample < 0.9999) {
      float zNdc = floraDepthSample * 2.0 - 1.0;
      float viewZ = (2.0 * uCameraNear * uCameraFar) /
        max(0.0001, uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear));
      float tFlora = viewZ / max(0.05, dot(rd, uCameraForward));
      if (tFlora > 0.0 && tFlora < maxTerrainT) {
        maxTerrainT = tFlora;
        tEnd = min(tEnd, tFlora);
      }
    }

    // Intersect ray with vertical cloud slab [max(0.15, baseY - 0.1), topY]
    if (abs(rd.y) > 0.001) {
      float tPlaneTop = (topY - ro.y) / rd.y;
      float tPlaneBot = (max(0.15, baseY - 0.1) - ro.y) / rd.y;
      float tSlabMin = min(tPlaneTop, tPlaneBot);
      float tSlabMax = max(tPlaneTop, tPlaneBot);
      tStart = max(tStart, tSlabMin);
      tEnd = min(tEnd, tSlabMax);
    } else if (ro.y < max(0.15, baseY - 0.1) || ro.y > topY) {
      tEnd = tStart;
    }
  } else {
    vec2 groundHit = rayEarthLayer(ro, rd, 0.0);
    bool hitsGround = (groundHit.x > 0.0) && (ro.y > 0.0);
    maxTerrainT = hitsGround ? groundHit.x : 110.0;

    vec2 innerHit = rayEarthLayer(ro, rd, baseY);
    vec2 outerHit = rayEarthLayer(ro, rd, topY);
    float camAlt = length(ro - vec3(0.0, -EARTH_RADIUS, 0.0)) - EARTH_RADIUS;

    if (camAlt < baseY) {
      tStart = max(0.0, innerHit.y);
      tEnd = max(0.0, outerHit.y);
    } else if (camAlt <= topY) {
      tStart = 0.0;
      tEnd = (innerHit.x > 0.0 && rd.y < 0.0) ? innerHit.x : outerHit.y;
    } else {
      tStart = max(0.0, outerHit.x);
      tEnd = (innerHit.x > 0.0) ? innerHit.x : outerHit.y;
    }
    tEnd = min(tEnd, maxTerrainT);
  }

  float marchDist = max(0.0, tEnd - tStart);
  vec3 totalLight = vec3(0.0);
  float transmittance = 1.0;

  float sunEl = uSunDir.y;
  float nightBlend = 1.0 - smoothstep(-0.08, 0.04, sunEl);
  vec3 lightDir = normalize(mix(
    uSunDir,
    normalize(vec3(-uSunDir.x * 0.6, max(0.24, -uSunDir.y + 0.35), -uSunDir.z * 0.6)),
    nightBlend
  ));

  float cosTheta = dot(rd, lightDir);
  float phase = dualHgPhase(cosTheta, uAnisotropy);

  if (marchDist > 0.02) {
    int steps = max(20, uRaySteps);
    float maxChord = (uWorldFraming == 0) ? 11.0 : 52.0;
    float baseStep = min(marchDist, maxChord) / float(steps);
    float t = tStart + baseStep * temporalJitter;

    int zeroCount = 0;
    float coarseMult = 2.0;
    float sigmaScale = (uWorldFraming == 0) ? 1.85 : 1.05;

    for (int i = 0; i < 128; i++) {
      if (i >= steps || t >= tEnd || transmittance < 0.015) break;

      vec3 p = ro + rd * t;
      float hFrac = getHeightFraction(p, baseY, thickY);

      float stepMult = (zeroCount > 3) ? coarseMult : 1.0;
      float dt = baseStep * stepMult;

      float density = sampleCloudDensity(p, baseY, thickY, hFrac, zeroCount <= 3);

      if (density > 0.002 && stepMult > 1.1) {
        t -= baseStep * 0.75;
        p = ro + rd * t;
        hFrac = getHeightFraction(p, baseY, thickY);
        density = sampleCloudDensity(p, baseY, thickY, hFrac, true);
        dt = baseStep;
        zeroCount = 0;
      }

      if (density > 0.001) {
        zeroCount = 0;

        float eps = (uWorldFraming == 0) ? 0.08 : 0.14;
        float dLight = sampleCloudDensity(
          p + lightDir * eps,
          baseY,
          thickY,
          getHeightFraction(p + lightDir * eps, baseY, thickY),
          false
        );
        float gradShade = clamp(0.6 + (density - dLight) * 1.4, 0.32, 1.32);

        float shadowOD = lightMarch(p, lightDir, baseY, thickY);
        float beers = exp(-shadowOD * 1.35);
        float powder = 1.0 - exp(-density * 2.5 * dt * sigmaScale);
        float multiScatter = max(beers, exp(-shadowOD * 0.38) * 0.42) * mix(0.62, 1.18, powder);

        vec3 ambientTop = mix(uSkyZenithTint, vec3(0.32, 0.48, 0.74), 0.35) * (0.45 + 0.55 * hFrac);
        vec3 ambientBottom = mix(uSkyHorizonTint, vec3(0.14, 0.18, 0.24), 0.55) * (1.0 - hFrac * 0.55);
        vec3 ambientLight = (ambientTop * 0.72 + ambientBottom * 0.28) * (0.28 + 0.72 * smoothstep(-0.15, 0.25, sunEl) + nightBlend * 0.14);

        vec3 directLight = uSunColor * (multiScatter * phase * 1.75 * gradShade);

        if (uIridescence > 0.01) {
          float thinRim = exp(-density * 1.8) * (0.4 + 0.6 * max(0.0, cosTheta));
          vec3 iri = 0.5 + 0.5 * cos(6.28318 * (hFrac * 1.6 + density * 2.5 + vec3(0.0, 0.33, 0.67)));
          directLight = mix(directLight, directLight * (0.55 + 1.35 * iri), uIridescence * thinRim * 0.85);
        }

        vec3 lightningLight = vec3(0.0);
        if (uLightningIntensity > 0.01) {
          vec3 toBolt = uLightningPos - p;
          float dBolt = length(toBolt);
          float atten = 1.0 / (1.0 + dBolt * dBolt * ((uWorldFraming == 0) ? 0.35 : 0.09));
          float lPhase = dualHgPhase(dot(rd, normalize(toBolt)), 0.45);
          lightningLight = uLightningColor * (uLightningIntensity * atten * (0.45 + 1.5 * lPhase) * 2.2);
        }

        float rainDark = 1.0 - uRainIntensity * (1.0 - smoothstep(0.0, 0.38, hFrac)) * 0.52;
        vec3 sampleScattering = (directLight + ambientLight + lightningLight) * rainDark;

        float sigmaT = density * sigmaScale;
        float stepTrans = exp(-sigmaT * dt);
        vec3 integScatt = sampleScattering * (1.0 - stepTrans);

        if (uWorldFraming == 1) {
          float distFade = exp(-t * (0.005 + uFogDensity * 0.014));
          vec3 hazeColor = mix(uSkyHorizonTint, uSunColor * 0.25, clamp(cosTheta * 0.5 + 0.5, 0.0, 1.0) * 0.3);
          integScatt = mix(hazeColor * (1.0 - stepTrans), integScatt, distFade);
        }

        totalLight += transmittance * integScatt;
        transmittance *= stepTrans;
      } else {
        zeroCount++;
      }

      t += dt;
    }
  }

  // Sub-cloud Volumetric Rain Shafts & Virga curtains
  if (uRainIntensity > 0.02 || uSleetIntensity > 0.02 || uSnowIntensity > 0.02 || uVirgaIntensity > 0.02) {
    vec2 gShaftHit = raySphere(ro, rd, GLOBE_CENTER, GLOBE_RADIUS - 0.16);
    float shaftStart = (uWorldFraming == 0) ? max(0.0, gShaftHit.x) : 0.5;
    float shaftEnd = (uWorldFraming == 0) ? min(maxTerrainT, gShaftHit.y) : min(maxTerrainT, 32.0);
    if (shaftEnd > shaftStart + 0.1) {
      float shaftAccum = 0.0;
      vec2 rainWindDrift = uWindVector.xz * uTime *
        ((uWorldFraming == 0) ? ${CLOUD_ADVECTION_FRAMING_SCALE.snowglobe.toFixed(1)} : ${CLOUD_ADVECTION_FRAMING_SCALE.open.toFixed(1)});
      vec3 shaftCol = mix(uSkyHorizonTint * 0.62, uSunColor * 0.34, max(0.0, cosTheta) * 0.35);
      for (int s = 0; s < 12; s++) {
        float st = mix(shaftStart, shaftEnd, (float(s) + temporalJitter) / 12.0);
        vec3 sp = ro + rd * st;
        if (sp.y < 0.02 || sp.y > baseY + thickY * 0.35) continue;
        if (uWorldFraming == 0 && length(sp - GLOBE_CENTER) > GLOBE_RADIUS - 0.22) continue;
        vec3 w = sampleWeather(sp);
        float rainPocket = smoothstep(0.28, 0.74, w.g * 0.55 + w.r * 0.55);
        if (uWorldFraming == 0) {
          float movingCells = evolvingWeatherCells(sp.xz - rainWindDrift);
          rainPocket = max(rainPocket * 0.52, movingCells * 0.92);
        }
        float hfRain = clamp(sp.y / max(0.25, baseY + 0.2), 0.0, 1.0);
        float virgaMask = smoothstep(0.18, 0.82, hfRain) * uVirgaIntensity;
        float rainPrecip = max(uRainIntensity, virgaMask) * rainPocket;
        float sleetPrecip = uSleetIntensity * rainPocket;
        float snowPrecip = uSnowIntensity * rainPocket;
        float streak = valueNoise2D((sp.xz - rainWindDrift) * ((uWorldFraming == 0) ? 7.2 : 2.8) + vec2(sp.y * 0.5, uTime * 2.4));
        float rainShaft = rainPrecip * (0.38 + 0.62 * streak);
        float sleetShaft = sleetPrecip * (0.30 + 0.70 * streak);
        // Snow is rendered as slower, broken flurries rather than continuous rain curtains.
        vec2 flakeUv = (sp.xz - rainWindDrift * 0.32) * ((uWorldFraming == 0) ? 10.5 : 4.2)
                     + vec2(sp.y * 0.22, uTime * 0.42);
        float flakeField = valueNoise2D(flakeUv);
        float flake = smoothstep(0.76, 0.91, flakeField);
        float snowFlurry = snowPrecip * flake * (0.55 + 0.45 * streak);
        shaftAccum += (rainShaft + sleetShaft * 0.82 + snowFlurry * 0.9)
                    * ((uWorldFraming == 0) ? 0.19 : 0.065);
      }
      if (shaftAccum > 0.001) {
        float shaftTrans = exp(-shaftAccum);
        totalLight += transmittance * shaftCol * (1.0 - shaftTrans) * 0.9;
        transmittance *= mix(1.0, shaftTrans, 0.78);
      }
    }
  }

  // Valley mist / atmospheric fog near sea/valley floor
  if (uFogDensity > 0.01 && uWorldFraming == 0) {
    vec2 gHitFog = raySphere(ro, rd, GLOBE_CENTER, GLOBE_RADIUS - 0.16);
    if (gHitFog.y > 0.0) {
      float fStart = max(0.0, gHitFog.x);
      float fEnd = min(maxTerrainT, gHitFog.y);
      if (fEnd > fStart + 0.05) {
        float mistIntegral = 0.0;
        float segLen = (fEnd - fStart) / 5.0;
        for (int m = 0; m < 5; m++) {
          float mt = mix(fStart, fEnd, (float(m) + temporalJitter) / 5.0);
          vec3 mp = ro + rd * mt;
          float lowBand = exp(-max(0.0, mp.y - 0.05) * 1.55) * step(-0.15, mp.y);
          float windModulation = 0.65 + 0.55 * valueNoise2D(mp.xz * 0.7 - uWindVector.xz * uTime * 4.0);
          mistIntegral += lowBand * windModulation * segLen;
        }
        float mistAmount = 1.0 - exp(-mistIntegral * 0.36 * uFogDensity);
        vec3 mistCol = mix(uSkyHorizonTint * 0.78, uSunColor * 0.42, pow(max(0.0, cosTheta), 3.0) * 0.38);
        totalLight += transmittance * mistCol * mistAmount * 0.85;
        transmittance *= (1.0 - clamp(mistAmount * 0.72, 0.0, 0.82));
      }
    }
  } else if (uFogDensity > 0.01 && uWorldFraming == 1) {
    float fogRayLen = min(maxTerrainT, 38.0);
    float heightFactor = exp(-max(0.0, ro.y) * 1.15) * exp(-max(0.0, rd.y) * 9.0);
    float fogAmount = (1.0 - exp(-fogRayLen * 0.04 * uFogDensity)) * clamp(heightFactor * 1.4, 0.0, 0.88);
    vec3 mistColor = mix(uSkyHorizonTint * 0.78, uSunColor * 0.3, pow(max(0.0, cosTheta), 4.0) * 0.4);
    totalLight = mix(totalLight, mistColor * (1.0 - transmittance * 0.2), fogAmount * 0.7);
    transmittance *= (1.0 - fogAmount * 0.6);
  }

  fragColor = vec4(max(totalLight, vec3(0.0)), clamp(transmittance, 0.0, 1.0));
}
`;
