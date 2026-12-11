# Snowglobe Post-Processing Pipeline

## Purpose

The renderer now has a distinct full-resolution finishing stage after volumetric cloud accumulation and scene composition. Procedural flora, terrain, atmospheric scattering and the composite shader remain responsible for their own physical and material detail; the finishing stage applies restrained illustration-oriented treatment without baking stylistic effects into those source materials.

## Render order

1. Flora and analytic terrain depth prepass.
2. Volumetric cloud ray march.
3. Temporal cloud reprojection.
4. Scene composition, environmental backdrop, atmosphere and existing tone mapping.
5. Dedicated post-processing pass.
6. Canvas output.

The post-processing pass reads the composed colour target and the full-resolution depth texture produced by the flora/terrain pass. It reconstructs view-space positions and derives screen-space surface normals from depth derivatives.

## Effects and controls

The Rendering panel exposes independent switches:

- **Post-FX Master**: bypasses the entire new stage for a neutral comparison.
- **Soft Cel Bands**: blends a three-interval diffuse-light response into the existing colour rather than replacing material albedo with a flat toon palette.
- **Depth / Normal Edges**: detects discontinuities in reconstructed depth and surface orientation. Edge strength is deliberately low and is not intended to ink every leaf.
- **Contact Occlusion**: estimates local occlusion from nearby depth samples. It is a lightweight screen-space approximation, not a replacement for physically grounded shadowing.
- **Subtle Bloom**: optional four-tap bright-region spread, disabled by default.

The cel response differentiates bright, low-chroma surfaces (snow/ice), green-dominant surfaces (foliage) and remaining mineral/bark-like surfaces. These are chromaticity-derived response masks, not yet explicit semantic material IDs. The existing flora material-kind data is not currently exported as a full-resolution G-buffer.

## Deliberate limitations

- The depth source covers the analytic terrain proxy and flora geometry. Volumetric clouds and the ray-composed environmental backdrop do not have geometry depth in this pass; their atmospheric perspective remains authored in the existing composite shader.
- The current normal field is reconstructed from depth derivatives. It is suitable for broad terrain and object boundaries, but very thin leaf geometry can produce unstable high-frequency gradients. The outline response is therefore restrained.
- Contact occlusion is a small fixed neighbourhood approximation. It is not multi-bounce ambient illumination and must not be tuned until vegetation becomes muddy.
- Bloom is optional and off by default to protect snow detail and avoid washing out the globe.
- Material response is currently inferred from colour characteristics. A future explicit semantic/material G-buffer would provide more exact thresholds without relying on screen-colour classification.

## Performance and validation

The pass uses one full-resolution render target and one full-screen draw. Depth reconstruction and local samples are bounded; no additional scene traversal, ray marching or per-instance flora work is introduced. The browser acceptance test compiles and executes the pass as part of the normal renderer frame and records the rendered snowglobe image. Visual calibration still requires inspection of that captured frame on the target GPU and comparison with the master bypass enabled.
