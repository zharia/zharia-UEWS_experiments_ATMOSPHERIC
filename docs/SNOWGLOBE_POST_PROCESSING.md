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
- **Depth / Normal Edges**: restrained depth/normal discontinuities for broad scene form.
- **Dark Flora Ink**: a separate semantic flora-only contour pass. It detects botanical silhouettes and material-organ boundaries from the flora MRT class mask and depth, leaving snow, terrain and clouds untouched. The contour is dark green-black and softly antialiased by its threshold rather than a broad global outline.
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

The flora classification mask and view-space geometric normals are now exported as attachments 1 and 2 of the existing flora draw (MRT). They do not add another flora traversal or draw call. Attachment 0 remains the visible flora colour; the depth attachment continues to receive the analytic terrain depth prepass and flora depth-tested geometry.

The material mask and normal buffer use byte-precision RGBA storage and nearest filtering. The material mask red channel stores a discrete normalized ID, decoded as round(sample.r * 255). The normal buffer stores view-space normals remapped from [-1, 1] to [0, 1]; it is decoded and normalized in the post shader.

| Encoded ID | Material family |
|---|---|
| 0 | Non-flora geometry (terrain depth prepass); also the cleared value |
| 1 | Bark / woody structure |
| 2 | Deciduous foliage |
| 3 | Conifer foliage |
| 4–5 | Flowers / understory |
| 6 | Moss / bryophytes |
| 7 | Lichen |
| 8 | Alpine rosette foliage |

The post shader only interprets an ID when the depth sample is a valid surface. Thus cleared background (far depth) is not mistaken for terrain. The existing terrain prepass writes depth but no material colour; its zero mask value consequently identifies terrain wherever valid depth exists and no flora fragment has overwritten the mask. Flora writes its class and geometric normal in the same fragment invocation as its visible colour. The post shader uses the exported normal for flora shading/edge comparisons and retains depth-derived normals for terrain.

This is a compact semantic mask, not a full semantic G-buffer. The beauty attachment retains its existing precision; the mask uses unsigned-byte storage and nearest sampling to prevent interpolation across class boundaries. Material response now differentiates deciduous leaves, conifer foliage, rosettes, flowers, moss, lichen and bark rather than inferring them from final RGB. Terrain is currently treated as the snow/ground family. A separate explicit snow-versus-exposed-ground terrain classification remains future work.

## Surface normals and geometric edges

The current post shader reconstructs view-space positions from the depth texture and estimates normals from screen-space derivatives. This is useful for broad terrain and object boundaries, but it is not equivalent to the actual geometric normal:
- thin leaves and needles can be sub-pixel or discontinuous;
- depth discontinuities can dominate derivative estimates;
- silhouettes have no valid neighbouring surface normal;
- the depth target currently represents terrain/flora geometry, not every ray-composed scene element.

Flora geometric normals are now available from MRT. The terrain path still derives normals from depth, and silhouettes continue to rely on depth discontinuities. The normal attachment is geometric rather than the procedural bump normal, deliberately avoiding micro-normal noise that would outline individual leaf and needle detail.

## Atmospheric perspective

The finishing pass does not currently implement a dedicated distance-haze term. Atmospheric perspective for clouds and the ray-composed environment remains in the existing volumetric/composite shaders. Any later depth haze must be restricted to surfaces with valid geometry depth, use the existing atmospheric colour model, and avoid applying a generic fog veil to the volumetric cloud result a second time.

## Deliberate limitations

- The depth source covers the analytic terrain proxy and flora geometry. Volumetric clouds and the ray-composed environmental backdrop do not have geometry depth in this pass; their atmospheric perspective remains authored in the existing composite shader.
- Flora material response uses the explicit MRT class mask and flora edge comparisons use exported geometric normals. Terrain is currently identified as valid depth with no flora class; snow and exposed ground are not yet separated semantically, and terrain normals remain depth-derived.
- Contact occlusion is a small fixed-neighbourhood approximation. It is not multi-bounce ambient illumination and must not be tuned until vegetation becomes muddy.
- Bloom is an optional four-tap bright spread, off by default. It is not multi-scale bloom and must not wash out snow crystals or the glass shell.
- No second tone-mapping curve is applied in the finishing stage; the composite pass already performs exposure/tone mapping.

## Performance and validation

The current finishing stage uses one full-resolution colour target and one full-screen draw. Depth reconstruction and local samples are bounded; no additional scene traversal, ray marching or per-instance flora work is introduced by the current pass.

Semantic flora material classification and geometric normals now use MRT and add no flora traversal or per-instance CPU work. The pass must not introduce per-instance CPU work or increase flora draw-call count beyond what the renderer's existing batching requires.

Validation requirements:

1. Typecheck, simulation tests, browser acceptance and production build pass.
2. Capture the same deterministic scene with post-FX master enabled and bypassed.
3. Inspect the actual rendered frames, not merely shader compilation.
4. Compare snow highlight retention, tree silhouette readability, foliage micro-detail, moss/lichen separation, and cloud/terrain atmospheric continuity.
5. Verify the material mask with a debug visualisation that displays discrete classes; do not accept a mask inferred only from final RGB.
6. Measure the incremental GPU cost on hardware rendering. Software-rendered CI is useful for correctness but is not a performance acceptance environment.


## Botanical ink and surface microtexture

Flora outlining is a distinct post-process treatment, not a global edge filter. It samples the existing semantic material attachment around each flora pixel and compares neighbouring depth. This identifies the outer silhouette against terrain/background and organ transitions between botanical classes. The effect is restricted to valid flora IDs; snow and terrain never receive the dark ink. The current implementation uses an eight-neighbour screen-space kernel with independently adjustable width (default 1.8 depth texels) and opacity, with a softened contour and bounded ink density to preserve fine gaps in crowns. It introduces no extra flora draw or scene traversal.

Flora surface detail now combines higher-frequency world-space pigment with organ-local UV grain and mottle. Leaf venation and conifer needle ridges remain aligned to the organ UVs; the additional high-frequency field is derivative-filtered to suppress shimmer as details approach sub-pixel size. Chromatographic pigment contrast is increased, and moss/lichen surface grain is strengthened. These are procedural shader details, not larger textures or increased mesh resolution; the renderer has no bitmap texture-resolution dependency for these surfaces. The next validation must inspect foliage at both close and normal snowglobe viewing distances for visible structure without temporal aliasing.


## Flora pigment study profiles

The Scene & Time controls expose an **Alpine baseline** and a **Tropical / subtropical lowlands** biome selector. Alpine remains the default. Switching the biome rebuilds only the deterministic flora batches; it does not regenerate terrain, cloud fields or weather textures.

The tropical/subtropical profile uses a separate species assemblage and habitat placement:

- **Canopy:** Ficus-like broadleaf trees and palms occupy moist, gently sloping lowland sites. The generator builds distinct woody branching/leaf and palm-frond architectures rather than recolouring birch or oak.
- **Understory:** Monstera, Alocasia, Croton and tropical ferns are distributed as a moisture-gated shade stratum. Their geometry uses distinct leaf silhouettes and growth forms.
- **Habitat selection:** Bridson Poisson-disc sampling controls spacing; slope, elevation and a deterministic moisture field gate establishment. Canopy and understory use separate sampling scales and probabilities.
- **Pigmentation:** the shader applies specimen-coherent juvenile flush, copper/crimson anthocyanin fields, carotenoid transition bands, mature chlorophyll greens, irregular pale variegation and stronger broadleaf cuticular sheen.

The alpine profile retains birch, oak, spruce, pine, krummholz, alpine ferns, shrubs, reeds, grasses, mosses, lichens and alpine rosettes. The tropical profile is a distinct alternative, not an overlay on the alpine species set.

**Scope boundary:** this is a first tropical/subtropical assemblage, not a complete biome simulation. The generated forms are procedural morphological archetypes, not exact taxonomic reconstructions. The current placement model is a compact deterministic habitat approximation; it does not yet simulate competition, succession, soil chemistry, canopy light transport or species-specific demographic processes. The palette treatment is qualitative, not a measurement of pigment concentration.

The pigment treatment remains qualitative. Anthocyanin-rich juvenile flushing occurs in many tropical taxa, but presence, intensity, timing and ecological role are species-dependent; the shader does not impose a universal red flush or infer exact pigment concentrations from RGB values.


## Tropical and subtropical flora architecture

The tropical/subtropical profile selects a distinct procedural species assemblage rather than recolouring alpine placements:

- **Ficus-type evergreen canopy:** branched woody framework with a spreading crown and individually surfaced ovate leaves.
- **Monstera-type climber/understory:** large laminae with mesh apertures (fenestrations), petioles and broad leaf surfaces.
- **Alocasia-type understory:** large sagittate leaves on separate petioles.
- **Croton-type shrub:** narrow, irregularly distributed leaves with spatially varying green, yellow, copper and red pigment fields.
- **Palm:** ringed trunk, radial crown and pinnate fronds.
- **Tropical fern:** arching fronds with paired pinnae.

The placement pass separates canopy and understory strata. Candidate sites are filtered by the existing terrain slope and procedural moisture fields; the resulting species proportions are deterministic for a given seed. Switching profiles rebuilds only the active flora batches. Inactive species prototypes are not generated, avoiding needless geometry construction and draw calls. The alpine profile retains its original species and placement path.

**Ecological scope limitation:** the present tropical profile is a procedural tropical-forest study, not a validated reconstruction of a named rainforest or subtropical plant community. It still uses the snowglobe's existing terrain-height and moisture proxies; soil chemistry, canopy light attenuation, rainfall seasonality, regional species composition and a non-alpine ground/terrain material remain future work. Species names describe architectural analogues, not taxonomically exact models.

## Tropical and subtropical flora architecture

The tropical/subtropical profile selects a distinct procedural species assemblage rather than recolouring alpine placements:

- **Ficus-type evergreen canopy:** branched woody framework with a spreading crown and individually surfaced ovate leaves.
- **Monstera-type climber/understory:** large laminae with mesh apertures (fenestrations), petioles and broad leaf surfaces.
- **Alocasia-type understory:** large sagittate leaves on separate petioles.
- **Croton-type shrub:** narrow leaves with spatially varying green, yellow, copper and red pigment fields.
- **Palm:** ringed trunk, radial crown and pinnate fronds.
- **Tropical fern:** arching fronds with paired pinnae.

The placement pass separates canopy and understory strata. Candidate sites are filtered by the existing terrain slope and procedural moisture fields; the resulting species proportions are deterministic for a given seed. Switching profiles rebuilds only the active flora batches. Inactive species prototypes are not generated, avoiding needless geometry construction and draw calls. The alpine profile retains its original species and placement path.

**Ecological scope limitation:** the present tropical profile is a procedural tropical-forest study, not a validated reconstruction of a named rainforest or subtropical plant community. It still uses the snowglobe's existing terrain-height and moisture proxies; soil chemistry, canopy light attenuation, rainfall seasonality, regional species composition and a non-alpine ground/terrain material remain future work. Species names describe architectural analogues, not taxonomically exact models.