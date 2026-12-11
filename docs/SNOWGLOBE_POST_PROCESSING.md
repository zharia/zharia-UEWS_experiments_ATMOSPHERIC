# Snowglobe Post-Processing Pipeline

## Purpose

The renderer has a distinct full-resolution finishing stage after volumetric cloud accumulation and scene composition. Procedural flora, terrain, atmospheric scattering and the composite shader remain responsible for their own physical and material detail; the finishing stage applies restrained illustration-oriented treatment without baking stylistic effects into those source materials.

The target aesthetic is a sophisticated illustrated alpine diorama: coherent form, readable botanical structure and atmospheric depth, without indiscriminate cartoon outlines or flattened foliage.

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
- **Soft Cel Bands**: blends a soft three-interval diffuse-light response into the existing material colour rather than replacing material albedo with a flat toon palette.
- **Depth / Normal Edges**: detects discontinuities in reconstructed depth and surface orientation. Edge strength is deliberately low and is not intended to ink every leaf.
- **Contact Occlusion**: estimates local occlusion from nearby depth samples. It is a lightweight screen-space approximation, not a replacement for physically grounded shadowing.
- **Subtle Bloom**: optional four-tap bright-region spread, disabled by default.

The current cel response uses screen-colour heuristics to distinguish bright, low-chroma surfaces, green-dominant surfaces and residual materials. These are *not* semantic material IDs. In particular, the current bright/low-chroma heuristic cannot reliably distinguish snow from ice, cloud highlights or pale bark; likewise, green chromaticity is not a reliable classifier for every botanical species.

## Material classification: required next stage

The flora shader already receives a per-vertex/per-instance material-kind value. Its current material taxonomy is:

| ID range | Material family |
|---|---|
| 0 | Bark / woody structure |
| 1 | Deciduous foliage |
| 2 | Conifer foliage |
| 3–4 | Flowers / understory |
| 5 | Moss / bryophytes |
| 6 | Lichen |
| 7 | Alpine rosette foliage |
| Terrain | Snow / exposed ground, classified separately |

The classification pass should export a compact material mask independently of the beauty colour. It must preserve the visible flora pass and the existing analytic terrain depth test. Terrain must receive an explicit terrain class; it must not be inferred from a zero-valued flora pixel alone where that would conflate terrain with background.

A first implementation may use a dedicated low-bandwidth classification target rendered from the existing flora batches. This is a correctness-first fallback, not the desired final architecture: it adds a second flora draw and therefore measurable geometry submission and vertex-processing cost. The preferred production implementation is a multi-render-target (MRT) output from the existing flora draw, subject to verified WebGL2/Three.js support and render-target compatibility on the target GPU. Do not introduce a second flora draw permanently merely to avoid implementing MRT.

The classification encoding should be stable and documented, with normalized IDs or integer attachment semantics chosen to avoid filtering/interpolation across class boundaries. Sample it with nearest filtering. The post shader should use class IDs for material response, not reconstruct botanical identity from RGB. Keep material families distinct enough to permit different cel-band softness and edge allowances; do not collapse moss, lichen, deciduous leaves and conifer needles into one generic green class.

## Surface normals and geometric edges

The current post shader reconstructs view-space positions from the depth texture and estimates normals from screen-space derivatives. This is useful for broad terrain and object boundaries, but it is not equivalent to the actual geometric normal:
- thin leaves and needles can be sub-pixel or discontinuous;
- depth discontinuities can dominate derivative estimates;
- silhouettes have no valid neighbouring surface normal;
- the depth target currently represents terrain/flora geometry, not every ray-composed scene element.

The next quality improvement is to export a geometric normal alongside material classification, preferably from the existing flora/terrain render rather than by adding another scene traversal. Use the normal attachment for broad-form lighting and normal edges; retain depth discontinuities for silhouettes and occlusion. Do not use normal edges to outline every individual leaf or needle.

## Atmospheric perspective

The finishing pass does not currently implement a dedicated distance-haze term. Atmospheric perspective for clouds and the ray-composed environment remains in the existing volumetric/composite shaders. Any later depth haze must be restricted to surfaces with valid geometry depth, use the existing atmospheric colour model, and avoid applying a generic fog veil to the volumetric cloud result a second time.

## Deliberate limitations

- The depth source covers the analytic terrain proxy and flora geometry. Volumetric clouds and the ray-composed environmental backdrop do not have geometry depth in this pass; their atmospheric perspective remains authored in the existing composite shader.
- Material response is currently inferred from colour characteristics. This is a known temporary approximation, not a semantic G-buffer.
- Contact occlusion is a small fixed-neighbourhood approximation. It is not multi-bounce ambient illumination and must not be tuned until vegetation becomes muddy.
- Bloom is an optional four-tap bright spread, off by default. It is not multi-scale bloom and must not wash out snow crystals or the glass shell.
- No second tone-mapping curve is applied in the finishing stage; the composite pass already performs exposure/tone mapping.

## Performance and validation

The current finishing stage uses one full-resolution colour target and one full-screen draw. Depth reconstruction and local samples are bounded; no additional scene traversal, ray marching or per-instance flora work is introduced by the current pass.

A semantic material/normal G-buffer should preferentially use MRT to avoid another flora traversal. If a temporary second-pass implementation is used, report its GPU cost separately and keep it behind a quality/performance gate until it is replaced. The pass must not introduce per-instance CPU work or increase flora draw-call count beyond what the renderer's existing batching requires.

Validation requirements:

1. Typecheck, simulation tests, browser acceptance and production build pass.
2. Capture the same deterministic scene with post-FX master enabled and bypassed.
3. Inspect the actual rendered frames, not merely shader compilation.
4. Compare snow highlight retention, tree silhouette readability, foliage micro-detail, moss/lichen separation, and cloud/terrain atmospheric continuity.
5. Verify the material mask with a debug visualisation that displays discrete classes; do not accept a mask inferred only from final RGB.
6. Measure the incremental GPU cost on hardware rendering. Software-rendered CI is useful for correctness but is not a performance acceptance environment.
