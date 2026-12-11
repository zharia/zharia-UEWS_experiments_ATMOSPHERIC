export const POST_PROCESS_VERTEX = `out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const POST_PROCESS_FRAGMENT = `precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uColorTex;
uniform sampler2D uDepthTex;
uniform sampler2D uMaterialTex;
uniform sampler2D uNormalTex;
uniform vec2 uResolution;
uniform vec2 uDepthTexel;
uniform mat4 uInvProjection;
uniform vec3 uSunDirView;
uniform float uNear;
uniform float uFar;
uniform float uEnabled;
uniform float uCelEnabled;
uniform float uEdgeEnabled;
uniform float uAoEnabled;
uniform float uBloomEnabled;
uniform float uCelStrength;
uniform float uEdgeStrength;
uniform float uFloraOutlineEnabled;
uniform float uFloraOutlineStrength;
uniform float uFloraOutlineWidth;
uniform float uAoStrength;
uniform float uBloomStrength;

float linearDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.00001, uFar + uNear - z * (uFar - uNear));
}

vec3 viewPosition(vec2 uv, float depth) {
  vec4 p = uInvProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return p.xyz / max(abs(p.w), 0.00001) * sign(p.w);
}

vec3 surfaceNormal(vec2 uv, float depth) {
  vec3 p = viewPosition(uv, depth);
  vec3 dx = dFdx(p);
  vec3 dy = dFdy(p);
  vec3 normalCandidate = cross(dx, dy);
  float normalLength = length(normalCandidate);
  // Derivatives can collapse at depth discontinuities and sub-pixel flora.
  // Use the view ray as a stable fallback rather than normalising a near-zero
  // vector, then orient the result consistently toward the camera.
  vec3 n = normalLength > 0.000001
    ? normalCandidate / normalLength
    : normalize(-p);
  if (dot(n, -p) < 0.0) n = -n;
  return n;
}

vec3 floraSurfaceNormal(vec2 uv) {
  return normalize(texture(uNormalTex, uv).xyz * 2.0 - 1.0);
}

void main() {
  vec3 source = texture(uColorTex, vUv).rgb;
  if (uEnabled < 0.5) {
    fragColor = vec4(source, 1.0);
    return;
  }

  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  float depth = texture(uDepthTex, vUv).r;
  bool hasSurface = depth < 0.99999;
  vec3 color = source;

  if (hasSurface) {
    float d0 = linearDepth(depth);

    // The MRT stores exact flora classes. ID zero denotes non-flora geometry
    // (the analytic terrain depth prepass); the cleared far plane is excluded.
    // This removes the previous fragile RGB/chromaticity guesses.
    float materialId = floor(texture(uMaterialTex, vUv).r * 255.0 + 0.5);
    vec3 n = materialId > 0.5 ? floraSurfaceNormal(vUv) : surfaceNormal(vUv, depth);
    vec3 lightDir = normalize(uSunDirView);
    float ndl = max(dot(n, lightDir), 0.0);
    float snowMask = materialId < 0.5 ? 1.0 : 0.0;
    float barkMask = materialId > 0.5 && materialId < 1.5 ? 1.0 : 0.0;
    float deciduousMask = materialId > 1.5 && materialId < 2.5 ? 1.0 : 0.0;
    float coniferMask = materialId > 2.5 && materialId < 3.5 ? 1.0 : 0.0;
    float flowerMask = materialId > 3.5 && materialId < 5.5 ? 1.0 : 0.0;
    float mossMask = materialId > 5.5 && materialId < 6.5 ? 1.0 : 0.0;
    float lichenMask = materialId > 6.5 && materialId < 7.5 ? 1.0 : 0.0;
    float rosetteMask = materialId > 7.5 && materialId < 8.5 ? 1.0 : 0.0;
    float foliageMask = max(max(deciduousMask, coniferMask), rosetteMask);
    float mineralMask = max(barkMask, lichenMask);
    float softGroundMask = mossMask;

    if (uCelEnabled > 0.5) {
      float bands = floor(ndl * 3.0 + 0.5) / 3.0;
      float softBands = mix(ndl, bands, 0.58);
      float strength = uCelStrength * (0.48 * snowMask + 0.82 * foliageMask + 0.68 * mineralMask + 0.72 * flowerMask + 0.62 * softGroundMask);
      float shade = mix(1.0, mix(0.76, 1.08, softBands), strength);
      color *= shade;
    }

    if (uAoEnabled > 0.5) {
      float occlusion = 0.0;
      const vec2 offsets[4] = vec2[4](
        vec2(1.0, 0.0), vec2(-1.0, 0.0),
        vec2(0.0, 1.0), vec2(0.0, -1.0)
      );
      for (int i = 0; i < 4; i++) {
        float sampleDepth = texture(uDepthTex, vUv + offsets[i] * uDepthTexel * 2.5).r;
        if (sampleDepth < 0.99999) {
          float delta = d0 - linearDepth(sampleDepth);
          occlusion += smoothstep(0.035, 0.32, delta);
        }
      }
      float ao = 1.0 - (occlusion * 0.25) * uAoStrength * 0.24;
      color *= ao;
    }

    if (uEdgeEnabled > 0.5) {
      float depthEdge = 0.0;
      float normalEdge = 0.0;
      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          if (x == 0 && y == 0) continue;
          vec2 suv = vUv + vec2(float(x), float(y)) * uDepthTexel;
          float sd = texture(uDepthTex, suv).r;
          if (sd < 0.99999) {
            float delta = abs(linearDepth(sd) - d0) / max(d0, 0.1);
            depthEdge = max(depthEdge, smoothstep(0.008, 0.045, delta));
            float sampleMaterialId = floor(texture(uMaterialTex, suv).r * 255.0 + 0.5);
            vec3 sn = sampleMaterialId > 0.5 ? floraSurfaceNormal(suv) : surfaceNormal(suv, sd);
            normalEdge = max(normalEdge, smoothstep(0.34, 0.78, 1.0 - dot(n, sn)));
          } else {
            depthEdge = max(depthEdge, 0.35);
          }
        }
      }
      float edge = max(depthEdge * 0.72, normalEdge * 0.48);
      float materialAllowance = 0.24 + 0.38 * snowMask + 0.14 * mineralMask + 0.08 * flowerMask + 0.06 * softGroundMask;
      color *= 1.0 - edge * uEdgeStrength * materialAllowance * 0.24;
    }
  }

  // Ink only botanical silhouettes and organ boundaries. The semantic
  // material MRT prevents terrain/snow edges from inheriting this treatment.
  if (uFloraOutlineEnabled > 0.5 && hasSurface) {
    float centreId = floor(texture(uMaterialTex, vUv).r * 255.0 + 0.5);
    if (centreId > 0.5) {
      float outline = 0.0;
      const vec2 outlineOffsets[8] = vec2[8](
        vec2(-1.0, -1.0), vec2(0.0, -1.0), vec2(1.0, -1.0),
        vec2(-1.0, 0.0),                         vec2(1.0, 0.0),
        vec2(-1.0, 1.0),  vec2(0.0, 1.0),  vec2(1.0, 1.0)
      );
      float centreDepth = linearDepth(depth);
      for (int i = 0; i < 8; i++) {
        vec2 suv = vUv + outlineOffsets[i] * uDepthTexel * uFloraOutlineWidth;
        float neighbourDepthRaw = texture(uDepthTex, suv).r;
        float neighbourId = floor(texture(uMaterialTex, suv).r * 255.0 + 0.5);
        bool neighbourSurface = neighbourDepthRaw < 0.99999;
        float relativeDepthGap = neighbourSurface
          ? abs(linearDepth(neighbourDepthRaw) - centreDepth) / max(centreDepth, 0.08)
          : 1.0;
        float silhouette = neighbourSurface && neighbourId > 0.5
          ? 0.0 : smoothstep(0.0025, 0.025, relativeDepthGap);
        float organBoundary = neighbourSurface && abs(neighbourId - centreId) > 0.5 ? 0.72 : 0.0;
        outline = max(outline, max(silhouette, organBoundary));
      }
      // Slightly softened ink retains the hand-illustrated look without
      // filling fine leaf gaps or turning dense crowns into black masses.
      float ink = smoothstep(0.18, 0.82, outline) * uFloraOutlineStrength;
      vec3 inkColour = vec3(0.018, 0.026, 0.023);
      color = mix(color, inkColour, clamp(ink * 0.88, 0.0, 0.92));
    }
  }

  if (uBloomEnabled > 0.5) {
    vec3 glow = vec3(0.0);
    glow += texture(uColorTex, vUv + vec2(texel.x * 2.0, 0.0)).rgb;
    glow += texture(uColorTex, vUv - vec2(texel.x * 2.0, 0.0)).rgb;
    glow += texture(uColorTex, vUv + vec2(0.0, texel.y * 2.0)).rgb;
    glow += texture(uColorTex, vUv - vec2(0.0, texel.y * 2.0)).rgb;
    glow *= 0.25;
    float bright = smoothstep(0.68, 0.94, dot(glow, vec3(0.2126, 0.7152, 0.0722)));
    color += glow * bright * uBloomStrength * 0.12;
  }

  // Restrained print-like grade: slightly firmer midtone contrast, no global
  // palette shift, and no second tone-mapping curve.
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, 1.035);
  color = (color - 0.5) * 1.035 + 0.5;
  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
