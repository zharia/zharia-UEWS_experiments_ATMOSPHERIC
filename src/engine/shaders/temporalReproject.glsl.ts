import { FULLSCREEN_VERTEX_GLSL3 } from './common.glsl';
import {
  TEMPORAL_HISTORY_CLAMP_ERROR_HIGH,
  TEMPORAL_HISTORY_CLAMP_ERROR_LOW,
} from '../../simulation/temporalHistory';

export const TEMPORAL_REPROJECT_VERTEX = /* glsl */ `
precision highp float;
${FULLSCREEN_VERTEX_GLSL3}
`;

export const TEMPORAL_REPROJECT_FRAGMENT = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uCurrentTex;
uniform sampler2D uHistoryTex;

uniform mat4 uInvProjection;
uniform mat4 uInvView;
uniform mat4 uPrevViewProj;
uniform vec3 uCameraPos;
uniform vec2 uTexelSize;
uniform float uTemporalEnabled;
uniform float uResetHistory;

void main() {
  vec4 current = texture(uCurrentTex, vUv);

  if (uTemporalEnabled < 0.5 || uResetHistory > 0.5) {
    fragColor = current;
    return;
  }

  // Reconstruct far-field world ray to compute reprojected UV in previous frame
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 viewPos = uInvProjection * vec4(ndc, -1.0, 1.0);
  viewPos /= viewPos.w;
  vec3 rd = normalize((uInvView * vec4(viewPos.xyz, 0.0)).xyz);

  // Far-field proxy distance for cloud shell reprojection
  vec3 worldAnchor = uCameraPos + rd * 24.0;
  vec4 prevClip = uPrevViewProj * vec4(worldAnchor, 1.0);

  if (prevClip.w <= 0.001) {
    fragColor = current;
    return;
  }

  vec2 prevUv = (prevClip.xy / prevClip.w) * 0.5 + 0.5;
  if (prevUv.x < 0.0 || prevUv.x > 1.0 || prevUv.y < 0.0 || prevUv.y > 1.0) {
    fragColor = current;
    return;
  }

  // 3x3 current-frame neighbourhood AABB clamp to constrain reprojected history
  vec4 minVal = current;
  vec4 maxVal = current;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      vec4 n = texture(uCurrentTex, vUv + vec2(float(x), float(y)) * uTexelSize);
      minVal = min(minVal, n);
      maxVal = max(maxVal, n);
    }
  }

  vec4 historySample = texture(uHistoryTex, prevUv);
  vec4 history = clamp(historySample, minVal, maxVal);

  // A large correction by the existing neighbourhood clamp is evidence that
  // this history sample may belong to a different visible structure.
  float clampError = length(historySample - history);
  float neighborhoodRange = length(maxVal - minVal);
  float normalizedClampError = clampError / max(0.05, neighborhoodRange);
  float historyConfidence = 1.0 - smoothstep(
    ${TEMPORAL_HISTORY_CLAMP_ERROR_LOW.toFixed(2)},
    ${TEMPORAL_HISTORY_CLAMP_ERROR_HIGH.toFixed(2)},
    normalizedClampError
  );

  float uvDelta = length(prevUv - vUv);
  float blend = mix(0.84, 0.52, clamp(uvDelta * 22.0, 0.0, 1.0));
  blend *= historyConfidence;
  fragColor = mix(current, history, blend);
}
`;
