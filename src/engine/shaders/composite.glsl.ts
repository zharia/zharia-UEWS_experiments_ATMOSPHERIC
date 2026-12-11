import { COMMON_ATMOS_GLSL3, FULLSCREEN_VERTEX_GLSL3 } from './common.glsl';

export const COMPOSITE_VERTEX = /* glsl */ `
precision highp float;
${FULLSCREEN_VERTEX_GLSL3}
`;

export const COMPOSITE_FRAGMENT = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uCloudTex;
uniform sampler2D uWeatherMap;
uniform sampler2D uBlueNoise;
uniform sampler2D uFloraTex;
uniform sampler2D uFloraDepthTex;
uniform int uFloraDebug; // 0=normal, 1=flora colour, 2=flora depth, 3=coverage

uniform mat4 uInvProjection;
uniform mat4 uInvView;
uniform mat4 uViewProj;
uniform vec3 uCameraPos;
uniform vec3 uCameraForward;
uniform float uCameraNear;
uniform float uCameraFar;
uniform vec2 uResolution;
uniform float uTime;
uniform int uWorldFraming; // 0: snowglobe, 1: open
uniform int uEnvironmentFrom;
uniform int uEnvironmentTo;
uniform float uEnvironmentBlend;
uniform float uEnvironmentSeed;

// Atmosphere & Sun
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyZenithTint;
uniform vec3 uSkyHorizonTint;
uniform float uSolarIntensity;
uniform float uHumidity;
uniform float uTemperature;
uniform float uFogDensity;
uniform float uIridescence;

// Cloud shadow & rain & lightning
uniform vec3 uWindVector;
uniform float uCloudBaseKm;
uniform float uCloudDensity;
uniform float uCloudCoverage;
uniform float uCloudShadows;
uniform float uVolumetricLighting;
uniform float uRainIntensity;
uniform float uPostProcessing;
uniform float uExposure;

uniform float uLightningIntensity;
uniform vec3 uLightningPos;
uniform vec3 uLightningColor;
uniform float uLightningBoltSeed;

${COMMON_ATMOS_GLSL3}

vec3 acesFilm(vec3 x) {
  float a = 2.51;
  float b = 0.03;
  float c = 2.43;
  float d = 0.59;
  float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float sampleGroundCloudShadow(vec3 gp) {
  if (uCloudShadows < 0.5) return 1.0;
  vec3 lDir = uSunDir.y > 0.02 ? uSunDir : normalize(vec3(uSunDir.x, 0.25, uSunDir.z));
  float baseH = (uWorldFraming == 0) ? (0.72 + clamp((uCloudBaseKm - 0.6) / 8.5, 0.0, 1.0) * 3.1) : uCloudBaseKm;
  float tToBase = max(0.0, baseH - gp.y) / max(0.14, lDir.y);
  vec3 cloudHit = gp + lDir * min(tToBase, (uWorldFraming == 0) ? 7.5 : 24.0);
  float scale = (uWorldFraming == 0) ? 0.135 : 0.022;
  vec2 adv = uWindVector.xz * uTime * ((uWorldFraming == 0) ? 8.0 : 28.0);
  vec2 wUv = (cloudHit.xz - adv) * scale;
  float cov = texture(uWeatherMap, wUv).r;
  float thresh = 1.0 - clamp(uCloudCoverage * 0.88, 0.05, 0.92);
  float shadowMask = smoothstep(thresh * 0.78, thresh + 0.34, cov);
  return 1.0 - shadowMask * clamp(uCloudDensity * 0.5, 0.18, 0.74);
}

// Art-directed Snowglobe surroundings.
//
// The backdrop is treated as a composed miniature painting: deliberate
// silhouettes, broad colour fields, atmospheric veils and a restrained
// luminous focal direction. Geometry is evaluated on a circular azimuth
// domain, so the panorama closes without a cubemap seam.
float environmentRingNoise(float azimuth, float frequency, float phase) {
  // A compact harmonic field is cheaper than invoking multi-octave fbm for
  // every silhouette layer, while retaining a hand-shaped irregular contour.
  float a = sin(azimuth * frequency + phase);
  float b = sin(azimuth * frequency * 2.37 - phase * 1.31);
  float c = sin(azimuth * frequency * 4.11 + phase * 0.73);
  return 0.5 + 0.25 * a + 0.15 * b + 0.10 * c;
}

float environmentPeak(float azimuth, float centre, float width) {
  float d = atan(sin(azimuth - centre), cos(azimuth - centre));
  return exp(-pow(d / width, 2.0));
}

float environmentWindow(float azimuth, float centre, float halfWidth, float feather) {
  float d = atan(sin(azimuth - centre), cos(azimuth - centre));
  return smoothstep(-halfWidth - feather, -halfWidth + feather, d)
       * (1.0 - smoothstep(halfWidth - feather, halfWidth + feather, d));
}

float environmentAsymmetricPeak(float azimuth, float centre, float leftWidth,
                                float rightWidth) {
  float d = atan(sin(azimuth - centre), cos(azimuth - centre));
  float width = d < 0.0 ? leftWidth : rightWidth;
  return exp(-pow(d / max(width, 0.001), 2.0));
}

float environmentRidge(float azimuth, int profile, float layer, float seedPhase) {
  float broad = environmentRingNoise(azimuth, 2.0, seedPhase + 1.0);
  float broken = environmentRingNoise(azimuth, 5.0, seedPhase + 8.0);
  float detail = environmentRingNoise(azimuth, 11.0, seedPhase + 19.0);
  float height = 0.0;

  if (profile == 0) {
    // Alpine: a dominant broken massif, a secondary horn and a low saddle.
    float crown = environmentAsymmetricPeak(azimuth, -1.12 + seedPhase * 0.018, 0.19, 0.31) * 0.158;
    crown += environmentAsymmetricPeak(azimuth, 0.18 + seedPhase * 0.012, 0.13, 0.22) * 0.112;
    crown += environmentAsymmetricPeak(azimuth, 1.72, 0.28, 0.19) * 0.126;
    float shoulders = (1.0 - abs(broken * 2.0 - 1.0)) * 0.031
                    + (detail - 0.5) * 0.012;
    height = 0.021 + crown + shoulders + (broad - 0.5) * 0.018;
  } else if (profile == 1) {
    // Fjord: broad, sheer headlands separated by unmistakable open-water gaps.
    float headlandA = environmentWindow(azimuth, -1.42, 0.48, 0.10);
    float headlandB = environmentWindow(azimuth, 0.72, 0.39, 0.085);
    float headlandC = environmentWindow(azimuth, 2.48, 0.27, 0.075);
    float cliffFace = max(headlandA * 0.118, max(headlandB * 0.145, headlandC * 0.092));
    float cliffTop = environmentAsymmetricPeak(azimuth, -1.63, 0.16, 0.34) * 0.018
                   + environmentAsymmetricPeak(azimuth, 0.54, 0.12, 0.27) * 0.024;
    height = 0.014 + cliffFace + cliffTop + (broad - 0.5) * 0.010;
  } else if (profile == 2) {
    // Highveld: broad tablelands with nearly level crowns and eroded, stepped rims.
    float mesaA = environmentWindow(azimuth, -1.12, 0.76, 0.16);
    float mesaB = environmentWindow(azimuth, 1.12, 0.61, 0.13);
    float mesaC = environmentWindow(azimuth, 2.62, 0.34, 0.10);
    float rimBreak = smoothstep(0.34, 0.58, broken) * 0.014
                   + smoothstep(0.46, 0.66, detail) * 0.008;
    height = 0.022 + mesaA * 0.104 + mesaB * 0.086 + mesaC * 0.061 + rimBreak;
    height += (broad - 0.5) * 0.008;
  } else {
    // Basalt: isolated needles with visible shoulders and long dark intervals.
    float spires = environmentPeak(azimuth, -2.08, 0.052) * 0.205;
    spires += environmentPeak(azimuth, -0.48, 0.038) * 0.238;
    spires += environmentPeak(azimuth, 0.92, 0.061) * 0.181;
    spires += environmentPeak(azimuth, 2.34, 0.043) * 0.216;
    float buttresses = environmentPeak(azimuth, -2.08, 0.13) * 0.035
                     + environmentPeak(azimuth, -0.48, 0.105) * 0.042
                     + environmentPeak(azimuth, 0.92, 0.15) * 0.030
                     + environmentPeak(azimuth, 2.34, 0.12) * 0.038;
    height = 0.012 + spires + buttresses + (broad - 0.5) * 0.006;
  }

  // The skyline must never read as a continuous, level cut-out. Break its
  // lower contour with broad landform undulation and finer erosion, while
  // retaining the authored peaks, headlands, mesas and spires above it.
  float horizonUndulation = (broad - 0.5) * 0.040
                          + (broken - 0.5) * 0.026
                          + (detail - 0.5) * 0.012;
  height += horizonUndulation;

  // Parallax-like silhouette separation: each band has its own contour.
  return max(0.006, height * layer);
}

void environmentPalette(int profile, out vec3 zenith, out vec3 horizon,
                        out vec3 farColor, out vec3 midColor, out vec3 nearColor,
                        out vec3 glowColor) {
  if (profile == 0) {
    // Blue-ice dusk, with a faint rose-gold afterglow.
    zenith = vec3(0.012, 0.022, 0.046);
    horizon = vec3(0.068, 0.086, 0.125);
    farColor = vec3(0.060, 0.082, 0.125);
    midColor = vec3(0.034, 0.052, 0.088);
    nearColor = vec3(0.018, 0.030, 0.056);
    glowColor = vec3(0.30, 0.19, 0.19);
  } else if (profile == 1) {
    // Deep teal water and slate cliffs under pearl-grey air.
    zenith = vec3(0.010, 0.026, 0.040);
    horizon = vec3(0.060, 0.095, 0.105);
    farColor = vec3(0.048, 0.082, 0.092);
    midColor = vec3(0.026, 0.052, 0.062);
    nearColor = vec3(0.014, 0.030, 0.042);
    glowColor = vec3(0.19, 0.29, 0.29);
  } else if (profile == 2) {
    // Muted ochre, dusty mauve and long late-afternoon light.
    zenith = vec3(0.026, 0.024, 0.036);
    horizon = vec3(0.105, 0.078, 0.064);
    farColor = vec3(0.082, 0.066, 0.058);
    midColor = vec3(0.052, 0.045, 0.042);
    nearColor = vec3(0.030, 0.030, 0.032);
    glowColor = vec3(0.36, 0.20, 0.11);
  } else {
    // Volcanic plum, charcoal and a subtle mineral-violet atmosphere.
    zenith = vec3(0.014, 0.015, 0.034);
    horizon = vec3(0.070, 0.065, 0.095);
    farColor = vec3(0.052, 0.048, 0.078);
    midColor = vec3(0.032, 0.030, 0.056);
    nearColor = vec3(0.018, 0.020, 0.040);
    glowColor = vec3(0.22, 0.15, 0.31);
  }
}

// Broad, painterly sky formations. These are angular cloud banks rather than
// volumetric weather: low-frequency bands give the sky a sense of scale while
// leaving the globe's own cloud simulation entirely independent.
float environmentSkyCloud(float azimuth, float elevation, int profile,
                          float seedPhase, float drift) {
  float bandCentre = 0.30;
  float bandWidth = 0.105;
  float coverage = 0.48;
  float stretch = 1.0;
  if (profile == 0) {
    // Alpine: long, high cirrus sweeping above the distant crowns.
    bandCentre = 0.39;
    bandWidth = 0.075;
    coverage = 0.58;
    stretch = 0.62;
  } else if (profile == 1) {
    // Fjord: low, broken maritime cloud banks, with open lanes of sky.
    bandCentre = 0.205;
    bandWidth = 0.095;
    coverage = 0.53;
    stretch = 1.25;
  } else if (profile == 2) {
    // Highveld: scattered high cloud shelves in the late light.
    bandCentre = 0.285;
    bandWidth = 0.085;
    coverage = 0.46;
    stretch = 0.82;
  } else {
    // Basalt: sparse, elevated wisps; the dark sky remains dominant.
    bandCentre = 0.345;
    bandWidth = 0.065;
    coverage = 0.35;
    stretch = 0.72;
  }

  float a = azimuth * stretch + drift;
  float broad = environmentRingNoise(a, 2.1, seedPhase + 111.0);
  float broken = environmentRingNoise(a * 0.73 + elevation * 1.8, 4.4, seedPhase + 127.0);
  float wisps = 0.68 * broad + 0.32 * broken;
  float cloudShape = smoothstep(coverage, coverage + 0.19, wisps);
  float vertical = exp(-pow((elevation - bandCentre) / bandWidth, 2.0));
  float secondary = exp(-pow((elevation - bandCentre - 0.105) / (bandWidth * 0.72), 2.0));
  return clamp((cloudShape * vertical + cloudShape * secondary * 0.22), 0.0, 1.0);
}

vec3 environmentBackdropForProfile(vec3 rd, int profile, float seedPhase) {
  float azimuth = atan(rd.x, -rd.z);
  float elevation = rd.y;
  vec3 zenith, horizon, farColor, midColor, nearColor, glowColor;
  environmentPalette(profile, zenith, horizon, farColor, midColor, nearColor, glowColor);

  // The exterior world shares the globe's solar direction, but responds with
  // a restrained authored day/twilight/night palette rather than storm state.
  float solarElevation = clamp(uSunDir.y, -0.25, 0.85);
  float daylight = smoothstep(-0.10, 0.32, solarElevation);
  float twilight = exp(-pow((solarElevation - 0.015) / 0.14, 2.0));
  float solarLift = daylight * clamp(uSolarIntensity, 0.0, 2.0) * 0.045;
  float ambientScale = mix(0.52, 0.78, daylight) + solarLift;
  zenith *= ambientScale;
  horizon *= ambientScale;
  farColor *= ambientScale * 0.98;
  midColor *= ambientScale * 0.96;
  nearColor *= ambientScale * 0.94;

  float farRidge = environmentRidge(azimuth + 0.23, profile, 0.68, seedPhase + 1.7);
  float midRidge = environmentRidge(azimuth, profile, 1.0, seedPhase);
  float nearRidge = environmentRidge(azimuth - 0.18, profile, 1.17, seedPhase + 3.1);

  vec3 sky = mix(horizon, zenith, smoothstep(-0.10, 0.78, elevation));

  // Give each sky its own broad cloud language. The formations are deliberately
  // translucent and slow: they add scale and visual interest without becoming
  // a second weather spectacle or bleaching the underlying sky colour.
  // A few degrees of angular travel over a full environment dwell keeps the
  // cloud banks perceptibly alive without turning the backdrop into a weather show.
  float skyDrift = uTime * 0.00024;
  float skyCloud = environmentSkyCloud(azimuth, elevation, profile, seedPhase, skyDrift);
  float cloudLight = 0.42 + 0.58 * smoothstep(-0.04, 0.28, uSunDir.y);
  vec3 cloudTint = mix(horizon, vec3(0.19, 0.22, 0.29), 0.42);
  if (profile == 1) cloudTint = mix(horizon, vec3(0.16, 0.22, 0.25), 0.38);
  if (profile == 2) cloudTint = mix(horizon, glowColor, 0.20);
  if (profile == 3) cloudTint = mix(horizon, vec3(0.13, 0.12, 0.21), 0.46);
  sky = mix(sky, cloudTint * (0.72 + cloudLight * 0.28), skyCloud * 0.17);

  float sunAzimuth = atan(uSunDir.x, -uSunDir.z);
  float sunArc = exp(-pow(atan(sin(azimuth - sunAzimuth), cos(azimuth - sunAzimuth)) / 0.92, 2.0));
  float horizonGlow = exp(-pow((elevation - 0.105) * 5.2, 2.0));
  float aureoleStrength = 0.085 * (0.12 + twilight * 0.88 + daylight * 0.16);
  sky += glowColor * sunArc * horizonGlow * aureoleStrength;

  // Landforms retain crisp, readable contours; depth comes from colour and overlap.
  float farMask = 1.0 - smoothstep(farRidge - 0.010, farRidge + 0.008, elevation);
  float midMask = 1.0 - smoothstep(midRidge - 0.006, midRidge + 0.005, elevation);
  float nearMask = 1.0 - smoothstep(nearRidge - 0.004, nearRidge + 0.003, elevation);
  vec3 color = mix(sky, farColor, farMask * 0.82);
  color = mix(color, midColor, midMask * 0.91);
  color = mix(color, nearColor, nearMask * 0.96);

  // Peripheral foreground shoulders create a composed window around the
  // central globe. They rise only toward the panorama's outer quarters, so
  // the centre retains open negative space and the distant vista stays visible.
  float frameAzimuth = abs(atan(sin(azimuth), cos(azimuth)));
  float frameGate = smoothstep(0.62, 1.18, frameAzimuth);
  float frameShape = environmentRingNoise(azimuth * 0.91, 1.45, seedPhase + 91.0);
  float frameRidge = 0.072 + frameGate * (0.030 + frameShape * 0.043);
  float frameMask = 1.0 - smoothstep(frameRidge - 0.005, frameRidge + 0.006, elevation);
  vec3 frameColor = mix(nearColor * 0.76, nearColor * 0.94, frameShape);
  color = mix(color, frameColor, frameMask * frameGate * 0.88);

  // A little reflected light catches selected skyline faces. These broad,
  // low-energy washes sit just above the silhouettes; they are not neon rims.
  float farRim = exp(-pow((elevation - farRidge - 0.010) / 0.018, 2.0));
  float midRim = exp(-pow((elevation - midRidge - 0.008) / 0.014, 2.0));
  float nearRim = exp(-pow((elevation - nearRidge - 0.006) / 0.011, 2.0));
  float grazingLight = (0.22 + 0.78 * sunArc) * (0.28 + twilight * 0.72 + daylight * 0.18);
  vec3 distantLight = mix(horizon, glowColor, 0.34);
  vec3 nearerLight = mix(glowColor, horizon, 0.48);
  color += distantLight * farRim * grazingLight * 0.042;
  color += nearerLight * midRim * grazingLight * 0.026;
  color += glowColor * nearRim * grazingLight * 0.012;

  // The foreground frame receives only a soft, directional shoulder of light.
  // This gives the panorama a sense of enclosure without turning every edge
  // into a bright contour or competing with the globe.
  float frameRim = exp(-pow((elevation - frameRidge - 0.007) / 0.016, 2.0));
  float frameLight = (0.18 + 0.82 * sunArc) * (0.22 + twilight * 0.58 + daylight * 0.12);
  color += mix(glowColor, horizon, 0.62) * frameRim * frameGate * frameLight * 0.018;

  // A quiet atmospheric pocket separates the distant and middle bands.
  // Its broken edge follows the panorama's low-frequency form, leaving the
  // actual ridge contours legible instead of burying them in a fog layer.
  float valleyShape = environmentRingNoise(azimuth * 0.82, 1.55, seedPhase + 47.0);
  float valleyHeight = 0.155 + (valleyShape - 0.5) * 0.065;
  float valleyMist = exp(-pow((elevation - valleyHeight) / 0.052, 2.0));
  float mistVariation = 0.35 + 0.65 * environmentRingNoise(azimuth + 0.4, 2.4, seedPhase + 53.0);
  vec3 mistTint = mix(horizon, zenith, 0.34);
  color = mix(color, mistTint, valleyMist * mistVariation * 0.009);

  // Low, broken veils interrupt the skyline in places: distant ridges recede
  // into air rather than terminating against a single emphatic horizon.
  float horizonCloud = environmentRingNoise(azimuth * 0.86, 1.9, seedPhase + 67.0);
  float horizonBreak = smoothstep(0.48, 0.76, horizonCloud);
  float horizonBand = exp(-pow((elevation - (0.028 + (horizonCloud - 0.5) * 0.055)) / 0.034, 2.0));
  float horizonVeil = horizonBand * horizonBreak * (0.045 + 0.055 * mistVariation);
  color = mix(color, mix(horizon, zenith, 0.52), horizonVeil);

  float drift = uTime * 0.00045;
  float vapour = environmentRingNoise(azimuth + drift, 3.1, seedPhase + 23.0);
  float vapourBand = smoothstep(0.57, 0.78, vapour)
                   * exp(-pow((elevation - 0.205 - (vapour - 0.5) * 0.055) * 17.0, 2.0));
  float highVeil = smoothstep(0.70, 0.88,
    environmentRingNoise(azimuth - drift * 0.7, 2.0, seedPhase + 37.0))
    * exp(-pow((elevation - 0.43) * 13.0, 2.0));
  color = mix(color, mix(horizon, zenith, 0.46), vapourBand * 0.010 + highVeil * 0.004);

  float edgeVignette = smoothstep(0.20, 0.98, abs(rd.x) * 0.72 + abs(rd.y) * 0.34);
  return color * (1.0 - edgeVignette * 0.07);
}

vec3 snowglobeEnvironmentalBackdrop(vec3 rd) {
  float seedPhase = uEnvironmentSeed * 0.017;
  float azimuth = atan(rd.x, -rd.z);
  float elevation = rd.y;
  float blend = clamp(uEnvironmentBlend, 0.0, 1.0);

  // A moving atmospheric reveal replaces the mechanical interpolation of
  // one continuous ridge into another. Different parts of the panorama emerge
  // at different moments, as though a veil of mist is passing across a vista.
  float revealField = environmentRingNoise(azimuth + elevation * 1.8, 1.35, seedPhase + 61.0);
  revealField = 0.72 * revealField
              + 0.28 * environmentRingNoise(azimuth * 0.73 - elevation * 2.4, 2.1, seedPhase + 79.0);
  float reveal = smoothstep(revealField - 0.115, revealField + 0.115, blend);

  vec3 outgoing = environmentBackdropForProfile(rd, uEnvironmentFrom, seedPhase);
  vec3 incoming = environmentBackdropForProfile(rd, uEnvironmentTo, seedPhase);
  vec3 color = mix(outgoing, incoming, reveal);

  // A restrained luminous veil lives only at the moving boundary. It softens
  // the handover without obscuring either environment once it is revealed.
  float transitionVeil = exp(-pow((revealField - blend) * 13.0, 2.0));
  vec3 veilColor = mix(vec3(0.30, 0.34, 0.40), vec3(0.72, 0.66, 0.57),
                       0.5 + 0.5 * sin(azimuth * 0.7 + seedPhase));
  color = mix(color, veilColor, transitionVeil * 0.012);
  return color;
}

// Intersect ray with vertical cylinder (axis along Y at origin)
vec2 rayCylinder(vec3 ro, vec3 rd, float radius, float yMin, float yMax, out vec3 outNormal) {
  outNormal = vec3(0.0, 1.0, 0.0);
  float a = rd.x * rd.x + rd.z * rd.z;
  float b = ro.x * rd.x + ro.z * rd.z;
  float c = ro.x * ro.x + ro.z * ro.z - radius * radius;
  float tBest = 1e9;
  bool hit = false;

  if (a > 1e-6) {
    float disc = b * b - a * c;
    if (disc >= 0.0) {
      float s = sqrt(disc);
      float tSide = (-b - s) / a;
      if (tSide > 0.001) {
        float yHit = ro.y + rd.y * tSide;
        if (yHit >= yMin && yHit <= yMax && tSide < tBest) {
          tBest = tSide;
          vec3 p = ro + rd * tSide;
          outNormal = normalize(vec3(p.x, 0.0, p.z));
          hit = true;
        }
      }
    }
  }

  if (abs(rd.y) > 1e-5) {
    float tTop = (yMax - ro.y) / rd.y;
    if (tTop > 0.001 && tTop < tBest) {
      vec3 p = ro + rd * tTop;
      if (dot(p.xz, p.xz) <= radius * radius) {
        tBest = tTop;
        outNormal = vec3(0.0, 1.0, 0.0);
        hit = true;
      }
    }
    float tBot = (yMin - ro.y) / rd.y;
    if (tBot > 0.001 && tBot < tBest) {
      vec3 p = ro + rd * tBot;
      if (dot(p.xz, p.xz) <= radius * radius) {
        tBest = tBot;
        outNormal = vec3(0.0, -1.0, 0.0);
        hit = true;
      }
    }
  }

  return hit ? vec2(tBest, 1.0) : vec2(-1.0, 0.0);
}

// Render sculpted alpine peaks & fjord sea inside the snowglobe
vec3 shadeGlobeTerrain(vec3 ro, vec3 rd, float tHit, bool isSea, vec3 skyHorizon) {
  vec3 gp = ro + rd * tHit;
  float shadow = sampleGroundCloudShadow(gp);

  float sunEl = uSunDir.y;
  float nightBlend = 1.0 - smoothstep(-0.08, 0.04, sunEl);
  vec3 lDir = normalize(mix(
    uSunDir,
    normalize(vec3(-uSunDir.x * 0.6, max(0.24, -uSunDir.y + 0.35), -uSunDir.z * 0.6)),
    nightBlend
  ));

  if (isSea) {
    vec2 waveUv = gp.xz * 4.5 + uWindVector.xz * uTime * 3.0;
    float w1 = valueNoise2D(waveUv * 2.2);
    float w2 = valueNoise2D(waveUv * 4.7 - vec2(uTime * 0.4, uTime * 0.25));
    vec3 n = normalize(vec3((w1 - 0.5) * 0.14, 1.0, (w2 - 0.5) * 0.14));
    vec3 viewDir = -rd;
    float fresnel = pow(1.0 - max(0.0, dot(viewDir, n)), 4.0);

    vec3 deepWater = mix(vec3(0.015, 0.045, 0.082), vec3(0.032, 0.088, 0.135), shadow);
    vec3 skyRefl = mix(uSkyZenithTint, uSkyHorizonTint, 0.68) * (0.45 + 0.55 * shadow);
    vec3 water = mix(deepWater, skyRefl, clamp(0.18 + fresnel * 0.78, 0.0, 0.94));

    vec3 halfV = normalize(lDir + viewDir);
    float spec = pow(max(0.0, dot(n, halfV)), 110.0);
    water += uSunColor * spec * shadow * (0.85 - nightBlend * 0.6);

    if (uLightningIntensity > 0.01) {
      vec3 toL = normalize(uLightningPos - gp);
      float lSpec = pow(max(0.0, dot(n, normalize(toL + viewDir))), 32.0);
      water += uLightningColor * uLightningIntensity * (0.04 + lSpec * 0.45);
    }
    return water;
  }

  vec3 macroN = globeTerrainNormal(gp.xz);
  float slope = clamp(macroN.y, 0.0, 1.0);
  float snowLine = clamp(0.55 + (uTemperature - 8.0) * 0.025, 0.12, 1.15);

  // Macro & micro geological fields for triplanar mountain bump-mapping
  float rockWarp = valueNoise3D(gp * 2.4);
  float ridgeCrag = ridgedRockFbm3D(gp * 3.6 + vec3(rockWarp * 0.55));
  float strataWave = sin(gp.y * 26.0 + gp.x * 3.8 - gp.z * 2.4 + rockWarp * 7.2);
  float strataStep = strataWave * 0.5 + 0.5;

  // Persistent high-alpine snow is joined by fresh low-elevation cover during
  // cold precipitation. Wind scours exposed faces and deposits snow in lee
  // pockets; this is a deterministic visual response, not a snow-state grid.
  float snowBumpOffset = (ridgeCrag - 0.45) * 0.14;
  float permanentSnow = smoothstep(snowLine, snowLine + 0.18, gp.y + snowBumpOffset) *
                        smoothstep(0.42, 0.70, slope + (strataStep - 0.5) * 0.08);
  vec2 windDir = length(uWindVector.xz) > 0.0001
    ? normalize(uWindVector.xz) : vec2(0.0, 0.0);
  float windExposure = dot(normalize(macroN.xz + vec2(0.0001)), windDir);
  float leeDeposition = mix(0.78, 1.22, 1.0 - smoothstep(-0.45, 0.35, windExposure));
  float coldAvailability = 1.0 - smoothstep(-1.0, 4.0, uTemperature);
  float freshSnow = coldAvailability * clamp(uRainIntensity, 0.0, 1.0)
                  * smoothstep(0.34, 0.76, rockWarp) * leeDeposition
                  * (1.0 - smoothstep(0.72, 0.96, slope)) * 0.62;
  float snowMask = clamp(max(permanentSnow, freshSnow), 0.0, 1.0);

  // 3D surface-gradient bump mapping (zero UV stretching on steep cliffs)
  float eps = 0.014;
  float c0 = ridgedRockFbm3D(gp * 3.6) * 0.68 + valueNoise3D(gp * 16.0) * 0.22 + sin(gp.y * 28.0 + rockWarp * 6.5) * 0.10;
  float cx = ridgedRockFbm3D((gp + vec3(eps, 0.0, 0.0)) * 3.6) * 0.68 + valueNoise3D((gp + vec3(eps, 0.0, 0.0)) * 16.0) * 0.22 + sin(gp.y * 28.0 + rockWarp * 6.5) * 0.10;
  float cy = ridgedRockFbm3D((gp + vec3(0.0, eps, 0.0)) * 3.6) * 0.68 + valueNoise3D((gp + vec3(0.0, eps, 0.0)) * 16.0) * 0.22 + sin((gp.y + eps) * 28.0 + rockWarp * 6.5) * 0.10;
  float cz = ridgedRockFbm3D((gp + vec3(0.0, 0.0, eps)) * 3.6) * 0.68 + valueNoise3D((gp + vec3(0.0, 0.0, eps)) * 16.0) * 0.22 + sin(gp.y * 28.0 + rockWarp * 6.5) * 0.10;
  vec3 rockGrad = vec3(cx - c0, cy - c0, cz - c0) / eps;

  // Wind-carved snow sastrugi ripples for snowpack
  float s0 = valueNoise2D(gp.xz * vec2(7.5, 16.5) + vec2(rockWarp * 1.6));
  float sx = valueNoise2D((gp.xz + vec2(eps, 0.0)) * vec2(7.5, 16.5) + vec2(rockWarp * 1.6));
  float sz = valueNoise2D((gp.xz + vec2(0.0, eps)) * vec2(7.5, 16.5) + vec2(rockWarp * 1.6));
  vec3 snowGrad = vec3((sx - s0) / eps, 0.0, (sz - s0) / eps);

  float rockWeight = 1.0 - snowMask * 0.85;
  float bumpStrength = mix(0.28, 0.085, snowMask) * mix(1.25, 0.65, slope);
  vec3 combinedGrad = mix(snowGrad * 0.65, rockGrad, rockWeight);
  vec3 surfGrad = combinedGrad - macroN * dot(macroN, combinedGrad);
  vec3 n = normalize(macroN - surfGrad * bumpStrength);

  // Crevice cavity occlusion & mineral strata color variation
  float cavityAO = mix(0.58, 1.08, clamp(c0 * 1.15, 0.0, 1.0));
  vec3 slateCol = vec3(0.10, 0.115, 0.135);
  vec3 graniteCol = vec3(0.20, 0.185, 0.175);
  vec3 rockCol = mix(slateCol, graniteCol, clamp(strataStep * 0.7 + ridgeCrag * 0.35, 0.0, 1.0)) * cavityAO;
  vec3 meadowCol = mix(vec3(0.055, 0.105, 0.065), vec3(0.11, 0.17, 0.095), rockWarp) * mix(0.82, 1.05, cavityAO);
  vec3 snowCol = mix(vec3(0.78, 0.84, 0.92), vec3(0.92, 0.95, 0.99), clamp(s0 * 0.8 + 0.25, 0.0, 1.0));

  float grassZone = smoothstep(0.60, 0.86, slope) * (1.0 - smoothstep(0.55, 0.92, gp.y));
  vec3 albedo = mix(rockCol, meadowCol, grassZone);
  albedo = mix(albedo, snowCol, snowMask);

  // Wet shoreline & rain-darkened rock sheen
  float wetShore = (1.0 - smoothstep(0.0, 0.075, gp.y)) * (1.0 - snowMask);
  float wetness = clamp(max(wetShore * 0.85, uRainIntensity * 0.72 * (1.0 - snowMask)), 0.0, 1.0);
  albedo *= mix(1.0, 0.58, wetness);

  vec3 viewDir = -rd;
  vec3 halfV = normalize(lDir + viewDir);
  float ndotl = max(0.0, dot(n, lDir));
  vec3 direct = uSunColor * ndotl * shadow * 1.24;
  vec3 ambient = mix(uSkyHorizonTint, uSkyZenithTint, 0.55) * (0.22 + 0.26 * max(0.0, n.y)) * mix(0.75, 1.0, cavityAO);

  // Micro-specular highlights on wet rock faces & crystalline snow glint
  float specPow = mix(24.0, 72.0, wetness);
  float specAmt = mix(0.04, 0.38, wetness) + snowMask * 0.12;
  float spec = pow(max(0.0, dot(n, halfV)), specPow) * specAmt * shadow;

  vec3 col = albedo * (direct + ambient) + uSunColor * spec;

  if (uLightningIntensity > 0.01) {
    vec3 toL = uLightningPos - gp;
    float dL = length(toL);
    float lAtten = 1.0 / (1.0 + dL * dL * 0.35);
    col += albedo * uLightningColor * uLightningIntensity * max(0.0, dot(n, normalize(toL))) * lAtten * 1.45;
  }

  float rimHaze = smoothstep(3.6, 4.95, length(gp.xz));
  return mix(col, skyHorizon * 0.75, rimHaze * 0.35);
}

// Open-sky ocean & distant terrain surface
vec3 renderEarthSurface(vec3 ro, vec3 rd, float dist, vec3 skyHorizon) {
  vec3 gp = ro + rd * dist;
  float shadow = sampleGroundCloudShadow(gp);

  float islandMask = smoothstep(0.61, 0.74, fbm2D(gp.xz * 0.045 + vec2(3.1, 7.4)));
  float ridgeHeight = fbm2D(gp.xz * 0.18) * islandMask;
  float e = 0.08;
  float rX = fbm2D((gp.xz + vec2(e, 0.0)) * 0.18) * islandMask;
  float rZ = fbm2D((gp.xz + vec2(0.0, e)) * 0.18) * islandMask;
  float crag = ridgedRockFbm3D(vec3(gp.x * 0.65, ridgeHeight * 1.8, gp.z * 0.65));
  vec3 islandNormal = normalize(vec3((ridgeHeight - rX) * 3.8 + (crag - 0.5) * 0.45, 1.0, (ridgeHeight - rZ) * 3.8 + (crag - 0.5) * 0.45));

  vec2 waveUv = gp.xz * 1.4 + uWindVector.xz * uTime * 4.5;
  float w1 = valueNoise2D(waveUv * 2.2);
  float w2 = valueNoise2D(waveUv * 4.8 - vec2(uTime * 0.35, uTime * 0.2));
  vec3 oceanNormal = normalize(vec3((w1 - 0.5) * 0.12, 1.0, (w2 - 0.5) * 0.12));

  vec3 viewDir = -rd;
  float fresnel = pow(1.0 - max(0.0, dot(viewDir, oceanNormal)), 4.0);

  vec3 deepWater = mix(vec3(0.012, 0.032, 0.058), vec3(0.025, 0.068, 0.095), shadow);
  vec3 skyReflect = mix(uSkyZenithTint, uSkyHorizonTint, 0.75) * (0.55 + 0.45 * shadow);
  vec3 waterColor = mix(deepWater, skyReflect, clamp(0.15 + fresnel * 0.82, 0.0, 0.95));

  float sunEl = uSunDir.y;
  float nightBlend = 1.0 - smoothstep(-0.08, 0.04, sunEl);
  vec3 lDir = normalize(mix(
    uSunDir,
    normalize(vec3(-uSunDir.x * 0.6, max(0.24, -uSunDir.y + 0.35), -uSunDir.z * 0.6)),
    nightBlend
  ));
  vec3 halfVec = normalize(lDir + viewDir);
  float spec = pow(max(0.0, dot(oceanNormal, halfVec)), 140.0);
  waterColor += uSunColor * spec * shadow * (0.95 - nightBlend * 0.65);

  if (uLightningIntensity > 0.01) {
    vec3 toL = normalize(uLightningPos - gp);
    float lSpec = pow(max(0.0, dot(oceanNormal, normalize(toL + viewDir))), 36.0);
    waterColor += uLightningColor * uLightningIntensity * (0.04 + lSpec * 0.55);
  }

  float landNdotL = max(0.0, dot(islandNormal, lDir));
  vec3 landAlbedo = mix(vec3(0.035, 0.044, 0.042), vec3(0.085, 0.088, 0.082), crag * 0.85);
  vec3 landColor = landAlbedo * (uSunColor * landNdotL * shadow * 1.15 + mix(uSkyHorizonTint, uSkyZenithTint, 0.5) * 0.28);
  vec3 surf = mix(waterColor, landColor, islandMask);

  float haze = 1.0 - exp(-dist * (0.018 + uFogDensity * 0.055));
  return mix(surf, skyHorizon, clamp(haze, 0.0, 1.0));
}

float evalLightningBolt(vec2 uv, vec2 startUv, vec2 endUv, float seed) {
  vec2 pa = uv - startUv;
  vec2 ba = endUv - startUv;
  float len = length(ba);
  if (len < 0.01) return 0.0;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float jitter = (valueNoise2D(vec2(h * 14.0, seed * 0.13)) - 0.5) * 0.05;
  jitter += (valueNoise2D(vec2(h * 34.0, seed * 0.41)) - 0.5) * 0.02;
  vec2 perp = vec2(-ba.y, ba.x) / len;
  vec2 boltPt = startUv + ba * h + perp * jitter * sin(h * PI);
  float d = length(uv - boltPt);
  float core = smoothstep(0.0028, 0.0005, d);
  float glow = exp(-d * 95.0) * 0.34;

  float forkMask = step(0.32, h) * step(h, 0.85);
  vec2 forkPt = boltPt + perp * (h - 0.32) * (0.16 * (hash12(vec2(seed, 3.0)) - 0.5));
  float dFork = length(uv - forkPt);
  float forkCore = smoothstep(0.0016, 0.0003, dFork) * forkMask * 0.6;
  return core + glow + forkCore;
}

void main() {
  // Diagnostic bypass: inspect the flora render target before atmospheric compositing.
  if (uFloraDebug != 0) {
    vec4 floraDebugSample = texture(uFloraTex, vUv);
    if (uFloraDebug == 1) {
      fragColor = vec4(floraDebugSample.rgb * floraDebugSample.a, 1.0);
    } else if (uFloraDebug == 2) {
      float depthValue = texture(uFloraDepthTex, vUv).r;
      fragColor = vec4(vec3(floraDebugSample.a > 0.5 ? depthValue : 0.0), 1.0);
    } else {
      float coverage = floraDebugSample.a > 0.5 ? 1.0 : 0.0;
      fragColor = vec4(vec3(coverage), 1.0);
    }
    return;
  }

  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 viewPos = uInvProjection * vec4(ndc, -1.0, 1.0);
  viewPos /= viewPos.w;
  vec3 rd = normalize((uInvView * vec4(viewPos.xyz, 0.0)).xyz);
  vec3 ro = uCameraPos;

  vec3 color = vec3(0.0);
  bool allowGlobeFx = (uWorldFraming == 1);

  if (uWorldFraming == 0) {
    // 1. Dark architectural studio backdrop outside the snowglobe
    vec3 studioBg = snowglobeEnvironmentalBackdrop(rd);

    // Studio floor at y = -1.18 with soft radial pool & reflection
    float tFloor = (rd.y < -0.001 && ro.y > -1.18) ? (-1.18 - ro.y) / rd.y : -1.0;
    if (tFloor > 0.0 && tFloor < 65.0) {
      vec3 fp = ro + rd * tFloor;
      float rFloor = length(fp.xz);
      float poolGlow = exp(-rFloor * rFloor * 0.022);
      vec3 floorCol = mix(vec3(0.012, 0.015, 0.022), vec3(0.035, 0.048, 0.072), poolGlow);
      // Soft contact shadow under plinth
      float contactShadow = smoothstep(4.6, 6.4, rFloor);
      floorCol *= mix(0.22, 1.0, contactShadow);
      floorCol = mix(floorCol, studioBg, smoothstep(14.0, 48.0, tFloor));
      studioBg = floorCol;
    }

    // 2. Intersect Snowglobe Glass Sphere & Meteorological Plinth
    vec2 gHit = raySphere(ro, rd, GLOBE_CENTER, GLOBE_RADIUS);
    vec3 cylN1, cylN2;
    vec2 pHitUpper = rayCylinder(ro, rd, 5.04, -0.82, 0.02, cylN1);
    vec2 pHitLower = rayCylinder(ro, rd, 5.38, -1.18, -0.82, cylN2);

    float tPlinth = 1e9;
    vec3 plinthNormal = vec3(0.0, 1.0, 0.0);
    bool hitPlinth = false;
    bool isUpperRim = false;

    if (pHitUpper.y > 0.5 && pHitUpper.x < tPlinth) {
      tPlinth = pHitUpper.x;
      plinthNormal = cylN1;
      hitPlinth = true;
      isUpperRim = true;
    }
    if (pHitLower.y > 0.5 && pHitLower.x < tPlinth) {
      tPlinth = pHitLower.x;
      plinthNormal = cylN2;
      hitPlinth = true;
      isUpperRim = false;
    }

    bool insideGlobe = length(ro - GLOBE_CENTER) < GLOBE_RADIUS;
    bool hitsGlobe = (gHit.y > 0.0);

    // Check if plinth blocks globe ray from outside
    if (hitsGlobe && (!hitPlinth || insideGlobe || gHit.x < tPlinth)) {
      allowGlobeFx = !hitPlinth || insideGlobe || tPlinth > gHit.x + 0.05;
      float tMin = max(0.0, gHit.x);
      float tMax = gHit.y;

      // Sky radiance inside the snowglobe
      vec3 sunDisk = vec3(0.0);
      vec3 skyColor = computeSkyRadiance(
        rd,
        uSunDir,
        uSunColor,
        uSolarIntensity,
        uHumidity,
        uFogDensity,
        uIridescence,
        sunDisk
      );
      vec3 interiorBg = skyColor + sunDisk;

      // Terrain & Fjord Sea inside the globe
      bool hitSea = false;
      float tTerr = intersectGlobeTerrain(ro, rd, tMin, tMax, hitSea);
      if (tTerr > 0.0) {
        interiorBg = shadeGlobeTerrain(ro, rd, tTerr, hitSea, skyColor);
      } else if (rd.y < 0.0) {
        // Below horizon inside lower hemisphere shows deep abyssal sea / slate base
        vec3 abyss = mix(vec3(0.015, 0.025, 0.042), skyColor * 0.45, 0.35);
        interiorBg = abyss;
      }

      // Composite 3D Procedural Flora (Space-Colonization trees, L-system conifers, ferns, reeds, grass)
      vec4 floraSample = texture(uFloraTex, vUv);
      if (floraSample.a > 0.5) {
        float floraDepth = texture(uFloraDepthTex, vUv).r;
        float zNdc = floraDepth * 2.0 - 1.0;
        float viewZ = (2.0 * uCameraNear * uCameraFar) /
          max(0.0001, uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear));
        float tFlora = viewZ / max(0.05, dot(rd, uCameraForward));
        if (tTerr < 0.0 || tFlora <= tTerr + 0.18) {
          interiorBg = floraSample.rgb;
        }
      }

      // Composite volumetric clouds inside the globe
      vec4 cloud = texture(uCloudTex, vUv);
      vec3 globeRgb = interiorBg * cloud.a + cloud.rgb;

      // God-rays inside globe
      if (uVolumetricLighting > 0.5 && uSunDir.y > -0.05) {
        float forwardAlign = dot(uCameraForward, uSunDir);
        if (forwardAlign > 0.05) {
          vec4 sunClip = uViewProj * vec4(ro + uSunDir * 50.0, 1.0);
          if (sunClip.w > 0.001) {
            vec2 sunUv = (sunClip.xy / sunClip.w) * 0.5 + 0.5;
            vec2 deltaUv = (vUv - sunUv) * (1.0 / 14.0) * 0.65;
            vec2 sampleUv = vUv - deltaUv * texture(uBlueNoise, gl_FragCoord.xy / 64.0).r;
            float illumDecay = 1.0;
            float rays = 0.0;
            for (int i = 0; i < 14; i++) {
              sampleUv -= deltaUv;
              if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) break;
              rays += texture(uCloudTex, sampleUv).a * illumDecay * 0.065;
              illumDecay *= 0.9;
            }
            float radialFade = exp(-length(vUv - sunUv) * 2.1) * smoothstep(0.05, 0.45, forwardAlign);
            globeRgb += uSunColor * rays * radialFade * 0.35 * smoothstep(-0.04, 0.14, uSunDir.y);
          }
        }
      }

      // Crystalline Glass Shell Fresnel & Specular Rim (fades if camera flies inside)
      if (!insideGlobe) {
        vec3 hitPt = ro + rd * gHit.x;
        vec3 gNorm = normalize(hitPt - GLOBE_CENTER);
        float fresnel = pow(1.0 - max(0.0, dot(-rd, gNorm)), 4.2);

        // Subtle glass studio rim reflection & solar glint
        vec3 reflDir = reflect(rd, gNorm);
        float sunSpec = pow(max(0.0, dot(reflDir, uSunDir)), 96.0);
        float studioRim = smoothstep(0.15, 0.85, fresnel);
        vec3 glassTint = mix(vec3(0.45, 0.62, 0.85), uSkyHorizonTint + 0.3, 0.45);
        globeRgb = mix(globeRgb, glassTint * 0.42, studioRim * 0.48);
        globeRgb += uSunColor * sunSpec * 0.85 + vec3(0.7, 0.82, 1.0) * pow(fresnel, 2.2) * 0.28;

        // If plinth sits in front of lower sphere edge, blend plinth cleanly
        if (hitPlinth && tPlinth < gHit.x + 0.02) {
          // handled below
        }
      }

      color = globeRgb;

      // Overlay plinth if plinth hit is closer than globe front
      if (hitPlinth && (!insideGlobe && tPlinth <= gHit.x + 0.05)) {
        vec3 pp = ro + rd * tPlinth;
        float angle = atan(pp.z, pp.x);
        float tick = smoothstep(0.92, 0.98, cos(angle * 36.0)) * (isUpperRim ? 1.0 : 0.0);
        float brassLine = smoothstep(0.035, 0.01, abs(pp.y + 0.08)) + smoothstep(0.03, 0.01, abs(pp.y + 0.82));
        vec3 baseMat = mix(vec3(0.035, 0.042, 0.055), vec3(0.45, 0.34, 0.18), clamp(brassLine * 0.75 + tick * 0.45, 0.0, 1.0));
        float ndotl = max(0.08, dot(plinthNormal, normalize(vec3(0.5, 0.8, 0.4))));
        float rimSpec = pow(max(0.0, dot(reflect(rd, plinthNormal), normalize(vec3(0.5, 0.8, 0.4)))), 28.0);
        color = baseMat * ndotl + vec3(0.32, 0.38, 0.48) * rimSpec * 0.45;
      }
    } else if (hitPlinth) {
      vec3 pp = ro + rd * tPlinth;
      float angle = atan(pp.z, pp.x);
      float tick = smoothstep(0.92, 0.98, cos(angle * 36.0)) * (isUpperRim ? 1.0 : 0.0);
      float brassLine = smoothstep(0.035, 0.01, abs(pp.y + 0.08)) + smoothstep(0.03, 0.01, abs(pp.y + 0.82));
      vec3 baseMat = mix(vec3(0.035, 0.042, 0.055), vec3(0.45, 0.34, 0.18), clamp(brassLine * 0.75 + tick * 0.45, 0.0, 1.0));
      float ndotl = max(0.08, dot(plinthNormal, normalize(vec3(0.5, 0.8, 0.4))));
      float rimSpec = pow(max(0.0, dot(reflect(rd, plinthNormal), normalize(vec3(0.5, 0.8, 0.4)))), 28.0);
      color = baseMat * ndotl + vec3(0.32, 0.38, 0.48) * rimSpec * 0.45;
    } else {
      color = studioBg;
    }
  } else {
    // Open Sky Planetary Horizon Mode
    vec3 sunDisk = vec3(0.0);
    vec3 skyColor = computeSkyRadiance(
      rd,
      uSunDir,
      uSunColor,
      uSolarIntensity,
      uHumidity,
      uFogDensity,
      uIridescence,
      sunDisk
    );
    vec3 bgColor = skyColor + sunDisk;

    vec2 groundHit = rayEarthLayer(ro, rd, 0.0);
    if (groundHit.x > 0.0 && ro.y > 0.0) {
      vec3 horizonDummy = vec3(0.0);
      vec3 horizonSky = computeSkyRadiance(
        normalize(vec3(rd.x, 0.015, rd.z)),
        uSunDir,
        uSunColor,
        uSolarIntensity,
        uHumidity,
        uFogDensity,
        uIridescence,
        horizonDummy
      );
      bgColor = renderEarthSurface(ro, rd, groundHit.x, horizonSky);
    }

    vec4 cloud = texture(uCloudTex, vUv);
    color = bgColor * cloud.a + cloud.rgb;

    if (uVolumetricLighting > 0.5 && uSunDir.y > -0.05) {
      float forwardAlign = dot(uCameraForward, uSunDir);
      if (forwardAlign > 0.05) {
        vec4 sunClip = uViewProj * vec4(ro + uSunDir * 50.0, 1.0);
        if (sunClip.w > 0.001) {
          vec2 sunUv = (sunClip.xy / sunClip.w) * 0.5 + 0.5;
          vec2 deltaUv = (vUv - sunUv) * (1.0 / 16.0) * 0.72;
          vec2 sampleUv = vUv - deltaUv * texture(uBlueNoise, gl_FragCoord.xy / 64.0).r;
          float illumDecay = 1.0;
          float rays = 0.0;
          for (int i = 0; i < 16; i++) {
            sampleUv -= deltaUv;
            if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) break;
            rays += texture(uCloudTex, sampleUv).a * illumDecay * 0.062;
            illumDecay *= 0.91;
          }
          float radialFade = exp(-length(vUv - sunUv) * 1.85) * smoothstep(0.05, 0.45, forwardAlign);
          color += uSunColor * rays * radialFade * 0.42 * smoothstep(-0.04, 0.14, uSunDir.y);
        }
      }
    }
  }

  // Branching Lightning Bolt Overlay (clipped inside globe when in Snowglobe mode)
  if (allowGlobeFx && uLightningIntensity > 0.08) {
    vec4 lTopClip = uViewProj * vec4(uLightningPos, 1.0);
    vec4 lBotClip = uViewProj * vec4(vec3(uLightningPos.x + 0.2, 0.08, uLightningPos.z - 0.12), 1.0);
    if (lTopClip.w > 0.001 && lBotClip.w > 0.001) {
      vec2 lTopUv = (lTopClip.xy / lTopClip.w) * 0.5 + 0.5;
      vec2 lBotUv = (lBotClip.xy / lBotClip.w) * 0.5 + 0.5;
      float bolt = evalLightningBolt(vUv, lTopUv, lBotUv, uLightningBoltSeed);
      color += uLightningColor * bolt * uLightningIntensity * 1.35;
    }
  }

  // Foreground Rain Streaks or Snow Flurries (clipped inside globe when in Snowglobe mode)
  if (allowGlobeFx && uRainIntensity > 0.05) {
    float isSnow = 1.0 - smoothstep(0.0, 3.5, uTemperature);
    if (isSnow > 0.1) {
      // Gently swirling snowflakes inside the snowglobe
      for (int layer = 0; layer < 2; layer++) {
        float fl = float(layer) + 1.0;
        vec2 snowUv = vUv;
        snowUv.x += sin(uTime * (0.9 + fl * 0.3) + vUv.y * 12.0 + fl * 2.1) * 0.015 + uWindVector.x * uTime * 0.4;
        vec2 sCell = vec2(snowUv.x * (75.0 + fl * 35.0), snowUv.y * (42.0 + fl * 22.0) + uTime * (2.6 + fl * 1.1));
        vec2 sId = floor(sCell);
        float sHash = hash12(sId + fl * 17.3);
        if (sHash > 1.0 - uRainIntensity * 0.28) {
          vec2 f = fract(sCell) - 0.5;
          float dFlake = length(f);
          float flake = smoothstep(0.32, 0.06, dFlake);
          vec3 snowCol = mix(vec3(0.78, 0.86, 0.98), uSunColor * 0.65 + 0.35, 0.4);
          color += snowCol * flake * uRainIntensity * isSnow * 0.48;
        }
      }
    }
    if (isSnow < 0.9) {
      vec2 rainUv = vUv;
      float windTilt = clamp(uWindVector.x * 22.0, -0.35, 0.35);
      rainUv.x += rainUv.y * windTilt;
      vec2 cell = vec2(rainUv.x * 165.0, rainUv.y * 13.0 + uTime * 22.0);
      float streakId = hash12(floor(vec2(cell.x, floor(cell.y))));
      if (streakId > 1.0 - uRainIntensity * 0.32) {
        float fx = fract(cell.x) - 0.5;
        float fy = fract(cell.y);
        float drop = smoothstep(0.22, 0.0, abs(fx)) * smoothstep(0.0, 0.35, fy) * smoothstep(1.0, 0.55, fy);
        vec3 rainTint = mix(uSkyHorizonTint, uSunColor * 0.5 + 0.3, 0.3);
        color += rainTint * drop * uRainIntensity * (1.0 - isSnow) * 0.28;
      }
    }
  }

  // Post-Processing: ACES Filmic Tone Mapping + Vignette + Film Grain
  vec3 finalRgb = color * uExposure;
  if (uPostProcessing > 0.5) {
    finalRgb = acesFilm(finalRgb);
    float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.36;
    finalRgb *= clamp(vig, 0.74, 1.0);
    float grain = (texture(uBlueNoise, gl_FragCoord.xy / 64.0).g - 0.5) * 0.01;
    finalRgb += grain;
  } else {
    finalRgb = finalRgb / (1.0 + finalRgb);
  }

  finalRgb = pow(max(finalRgb, vec3(0.0)), vec3(1.0 / 2.2));
  fragColor = vec4(finalRgb, 1.0);
}
`;
