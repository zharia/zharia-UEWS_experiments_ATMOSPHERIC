# ATMOSPHERIC — Algorithm and Research Reference Catalogue

**Status:** initial source-linked audit  
**Audit date:** 2026-12-11  
**Repository:** https://github.com/zharia/zharia-UEWS_experiments_ATMOSPHERIC  
**Audited revision:** `8678d4776132df5b4848ff9c3675f284fa07ac05` (the source revision returned during this audit)

This catalogue records the scientific, mathematical, procedural-generation, and real-time-rendering foundations visible in the repository. It is intended as a development reference: implementations should be traced to these established methods, and deviations should be explicit rather than silently presented as physically validated models.

## 1. Reading the evidence

The labels below distinguish provenance from resemblance:

- **Implemented / direct:** the source code visibly implements the named method or a recognizable computational form of it.
- **Adapted / inspired:** the code uses the method's core idea but modifies it for an artistic, real-time, or simplified setting.
- **Related reference:** academically relevant background, but the current code does not implement the paper's full method.
- **Unverified:** a README description or code comment asserts a lineage that needs a more exact implementation-level comparison.

A citation establishes intellectual provenance, not scientific validity of the resulting simulation. ATMOSPHERIC is a real-time visual simulation, not a numerical weather prediction system. It does not solve the atmospheric conservation equations or assimilate observations.



## 1B. Shear-driven cloud-top billows

The cloud-density shader adds a Kelvin–Helmholtz-inspired billow train at the upper cloud boundary. The effect is aligned to the existing analytic shear vector, its amplitude rises smoothly with shear and turbulence, and its vertical envelope confines it to the cloud-top region. A nested sinusoidal phase perturbs the crest spacing and a small cross-shear domain displacement carries the billow into the existing shape/detail sampling.

This is a deliberately inexpensive visual analogue, not a solution of the Kelvin–Helmholtz instability equations. It adds no texture fetch, simulation state, render pass, or extra ray-march step. At weak shear the effect fades away; under stronger shear it produces repeating rolled crests that break the otherwise smooth cloud-top silhouette.

## 1C. Snowglobe orographic cloud shaping

The Snowglobe cloud-density field uses two inexpensive Gaussian lobes aligned with the island's dominant massif and secondary peak. Their analytic gradient is projected onto the existing travel-direction wind vector: rising terrain modestly enhances moist low-cloud density on the windward face, while descending lee slopes receive a restrained density reduction. The influence fades with height above the approximate terrain and through the upper cloud layer. It is disabled for cirrus and altocumulus.

This is a deliberately broad terrain-response heuristic, not a terrain-resolved airflow or precipitation model. It approximates the visual consequences of orographic ascent and a lee-side rain shadow without evaluating the full FBM terrain function inside every ray-march sample, adding texture reads, or introducing a simulation grid. The existing terrain geometry remains the authority for the visible landform; the two Gaussian lobes are only the low-cost atmospheric influence field.

**Primary reference**

- David R. Roe, “Orographic Precipitation,” *Annual Review of Earth and Planetary Sciences* 33, 2005, pp. 645–671. DOI: https://doi.org/10.1146/annurev.earth.33.092203.122541. The review discusses windward enhancement, mountain-wave effects and lee-side precipitation shadows. ATMOSPHERIC borrows only the broad visual pattern; it does not implement the coupled dynamics or cloud microphysics reviewed in the paper.

## 1D. Time-evolving weather activity

The atmospheric model reuses its seeded cloud lifecycle to drive a family of slower weather responses. Precipitation intensity rises as the cloud system matures and recedes as it weakens; virga follows the same shower envelope. Near-surface fog uses a second, slower seeded oscillation, allowing mist to gather and thin independently of the convective cycle. Storm lightning intensity is gently weighted by the same maturity signal. In Snowglobe framing, the primary storm cell follows a wind-aligned, bounded meander and rises and falls with cloud lifecycle.

These are deterministic temporal envelopes evaluated from absolute simulation time. They require no per-frame random state, particle simulation, weather grid or additional render pass. The configured precipitation and fog controls remain upper bounds/authoritative zeroes: a dry preset does not spontaneously rain, and disabled fog stays disabled. The envelopes are artistic timescale approximations, not a forecast model.

## 1E. Overlapping, time-evolving convective cells

The Snowglobe cloud shader now derives two deterministic convective cells from the existing wind-advected weather coordinates. Their centres follow distinct wind-aligned meanders and their activity pulses at different rates. Cell phase is derived from global simulation time and the scene wind, not per-pixel weather noise, preserving coherent world-scale structures. In cumulus and cumulonimbus, the cells gently enhance the lower and middle cloud body; in the precipitation pass, the same field concentrates rain, sleet, snow and virga into moving shower cores. The slower cell envelopes make systems overlap, separate and wax or wane rather than translating one static precipitation mask.

This is a compact procedural analogue of multicellular convection and passing shower bands. It does not resolve storm dynamics, cold pools or cloud microphysics. It adds a few scalar operations and exponentials to existing cloud/precipitation samples, with no extra texture fetch, render pass, ray-march step or CPU-side state. It is confined to Snowglobe framing; Open Sky behaviour is unchanged.

## 1A. Product objective and fidelity policy

**Primary objective: a live, real-time atmospheric visual system.** ATMOSPHERIC is not intended to become a digital twin, numerical weather-prediction model, climate model, or comprehensive physical simulation. Its purpose is to create a coherent, responsive and temporally convincing atmosphere whose state evolves continuously while remaining within a practical interactive rendering budget.

Research is used in three complementary ways:

1. **Algorithm provenance:** identify established algorithms actually used by the code, with enough detail that future developers can maintain or replace them without inventing undocumented substitutes.
2. **Design inspiration:** record scientific observations and computational models that can inform convincing behaviour, even when the implementation deliberately uses a cheaper artistic approximation.
3. **Selective scientific improvement:** adopt inexpensive, high-value relationships where they materially improve coherence or plausibility without imposing disproportionate CPU/GPU cost or architectural complexity.

Scientific fidelity is therefore a means, not the product objective. A visually effective approximation is acceptable when it is stable, controllable, deterministic where appropriate, and honestly documented. Do not introduce a costly physical solver merely because a more complete model exists in the literature.

### Fidelity and implementation labels

In addition to the provenance labels in section 1, use these implementation-cost classes when proposing changes:

- **Very low cost:** scalar equations, remapping curves, lookup tables, parameter constraints, deterministic event scheduling, or small CPU-side calculations.
- **Low cost:** a few additional shader operations, extra scalar/vector samples, or modest changes to existing sampling and temporal logic.
- **Moderate cost:** additional render passes, meaningful increases in volume samples, persistent 3-D state, or non-trivial CPU-side simulation.
- **High / presumptively out of scope:** fluid-dynamics solvers, cloud microphysics, high-resolution 3-D grids, large precomputed datasets, or methods that materially increase frame time, memory use, latency, or implementation burden.

Every proposed research-derived improvement should state:
- the visual or behavioural defect it addresses;
- the research principle being borrowed;
- whether it is a faithful method or a deliberately simplified adaptation;
- expected CPU, GPU, memory and implementation cost;
- the cheaper fallback;
- how the improvement will be measured (visual comparison, invariant, frame-time or stability test).

Prefer improvements that reuse existing state, shader passes, noise fields and controls. Avoid adding a new simulation subsystem when a constrained parameterization or better temporal evolution of existing fields achieves the desired result.

### Preferred improvement opportunities

These are candidate directions, not claims that the work has already been implemented:

| Opportunity | Research-informed change | Expected cost | Recommendation |
|---|---|---:|---|
| Cloud-base coherence | Use air temperature and relative humidity to estimate dewpoint with a standard approximation, then derive an LCL-inspired cloud-base estimate using a documented low-cost thermodynamic approximation. Retain artistic offsets and clamps. | Very low | High value. More coherent than a humidity-only mapping; no atmospheric grid required. |
| Solar motion | Replace the fixed time-of-day curve with a compact solar-position calculation if date and location inputs are available. Keep artistic exposure and seasonal controls separate. | Very low | High value where geographic/time coherence matters. |
| Wind-driven cloud evolution | Advect existing procedural cloud coordinates or density fields using wind vectors and height-dependent drift; use bounded domain warping for turbulence. | Low–moderate | High value. Prefer coordinate advection over a fluid solver. |
| Cloud morphology | Use published cloud-form observations and established procedural cloud-shape methods to tune vertical profiles, anvil spread, erosion and edge structure. | Low | High value when it improves recognisability without increasing march cost. |
| Temporal stability | Improve history validation, motion-aware reprojection, disocclusion rejection and adaptive sampling before increasing ray-march counts. | Low–moderate | High value because it improves quality per sample. |
| Precipitation coherence | Couple rain shafts and virga to cloud-base height, cloud depth, humidity and wind using smooth, bounded rules. | Very low–low | High value as a visual coherence improvement; no droplet microphysics required. |
| Ecological appearance | Use botanical and ecological literature to improve species silhouettes, height distributions, clustering and elevation bands while retaining procedural placement. | Low–moderate | Useful, but secondary to atmospheric quality and frame time. |
| Full fluid dynamics / cloud microphysics | Solve prognostic flow, thermodynamics and hydrometeor processes. | High | Out of scope unless a future, explicit requirement justifies the cost. |

A low-cost thermodynamic relationship does not turn the product into a meteorological simulator. It is a better-informed input to a visual system. Similarly, advecting a procedural density field is not computational fluid dynamics; document it as wind-driven procedural advection.

## 2. Executive audit

The implementation is a hybrid procedural graphics system with a lightweight rule-based atmospheric controller. Its strongest, readily identifiable research lineages are:

1. Procedural solid noise: gradient noise and cellular/Worley noise.
2. Volumetric rendering: ray integration, participating-media transmittance, phase functions, and economical multiple-scattering approximations.
3. Temporal rendering: history reprojection and neighborhood clamping.
4. Procedural botany: space-colonization tree growth, stochastic L-systems, phyllotaxis, and parametric curves.
5. Spatial ecology: Poisson-disc sampling with terrain/climate suitability filters.
6. Terrain shading: fractal/ridged noise, finite-difference gradients, and tangent-plane normal perturbation.
7. Atmospheric appearance: Rayleigh/Mie-inspired sky shading and analytic sun positioning.
8. Meteorological heuristics: LCL-inspired cloud-base control, humidity/instability/shear coupling, cloud lifecycle modulation, precipitation and virga heuristics.

The first six are recognizable graphics algorithms. The meteorological layer is deliberately much less rigorous: its LCL altitude is an empirical control heuristic, and its storm lifecycle, precipitation, and lightning are procedural state generators rather than prognostic atmospheric physics.

## 3. Algorithm catalogue

### A. Procedural noise and stochastic fields

| Algorithm / concept | Repository location | Status | Role and implementation notes |
|---|---|---|---|
| Improved Perlin gradient noise | `src/engine/noiseGenerator.ts` | Adapted / direct family | A seeded permutation table, 3-D gradient evaluation, quintic fade, and trilinear interpolation generate periodic gradient noise. The implementation combines three frequencies into an FBM-like field. |
| Worley / cellular noise | `src/engine/noiseGenerator.ts` | Direct family, periodic adaptation | Feature points are seeded in a periodic 3-D grid; neighbouring cells are searched and nearest-feature distance is converted to a cellular field. Multiple grid frequencies supply cloud shape/detail channels. |
| Perlin–Worley hybrid | `src/engine/noiseGenerator.ts` | Adapted | Gradient-noise structure is remapped and combined with cellular fields to produce cloud-mass topology. This is a procedural synthesis recipe, not a universal physical cloud model. |
| Fractional Brownian motion (FBM) | noise generation, terrain and biome fields | Adapted | Multiple octaves are combined with decreasing weights. Octave count, frequency, amplitude and normalization are implementation parameters, not physical constants. |
| Scalar-noise domain warping | `src/engine/noiseGenerator.ts`, `src/engine/shaders/volumetricCloud.glsl.ts` | Three scalar Worley channels remapped to a bounded offset vector | Low-cost local deformation only; not a vector curl field and not guaranteed divergence-free. Existing periodic textures and bounded offsets are reused. |
| Blue-noise sampling / temporal jitter | noise generator and volumetric shader | Adapted | Rank-equalized 2-D noise decorrelates ray sample positions; golden-ratio frame indexing changes the temporal phase. This is a sampling strategy, not a physical atmospheric process. |
| Seeded PRNG and integer hashing | `src/simulation/prng.ts` | Direct utility | Deterministic procedural variation and repeatable scene snapshots. The seed is part of the visual reproducibility contract. |

**Primary references**

- Ken Perlin, “An Image Synthesizer,” *ACM SIGGRAPH Computer Graphics* 19(3), 1985, pp. 287–296. DOI: https://doi.org/10.1145/325165.325247
- Steven Worley, “A Cellular Texture Basis Function,” *Proceedings of SIGGRAPH 1996*, pp. 291–294. DOI: https://doi.org/10.1145/237170.237267

**Implementation caution:** the repository's periodic noise and compact Worley grids are project-specific variants. Do not claim bit-for-bit reproduction of Perlin's reference implementation or Worley's complete basis-function family. Document periodicity, feature-point distribution, normalization and channel semantics alongside any future changes.

### B. Volumetric cloud rendering and light transport

| Algorithm / concept | Repository location | Status | Role and implementation notes |
|---|---|---|---|
| Ray–volume intersection and front-to-back ray marching | `src/engine/shaders/volumetricCloud.glsl.ts` | Direct family | Camera rays traverse a bounded cloud region, sampling density and accumulating radiance/transmittance. Adaptive stepping trades detail for frame time. |
| Beer–Lambert extinction / transmittance | volumetric cloud shader | Adapted | Density attenuates light/view transmittance along ray segments. The exact extinction coefficient and step integration determine whether the implementation is numerically stable and physically interpretable. |
| Henyey–Greenstein phase function | cloud shader / common shader code | Direct family, dual-lobe variant | Models angular scattering anisotropy. The implementation uses a backward lobe and configurable forward anisotropy to art-direct silver linings. |
| Beer–Powder approximation | cloud shader | Heuristic approximation | A common real-time cloud-lighting approximation intended to mimic increased apparent brightness from multiple scattering. It is not a full multiple-scattering solution. |
| Directional light/shadow march | cloud shader | Direct family | A short secondary march estimates attenuation toward the sun. Six steps are a quality/performance choice. |
| Density-gradient lighting | cloud shader | Adapted | Local density variation provides a shading normal/gradient cue for cloud edges and internal structure. It should not be mistaken for a full phase-space solution. |
| Depth-aware volumetric compositing | `CloudRenderer.ts`, cloud shader | Direct implementation pattern | Scene depth constrains the volume march so clouds/mist are composited against terrain and flora rather than blindly overlaying them. |
| Cloud morphology profiles | `src/simulation/presets.ts`, `src/simulation/AtmosphericModel.ts`, `src/engine/CloudRenderer.ts`, cloud shader | Data-driven stylized templates with distinct analytic height profiles | Cumulus, cumulonimbus, cirrus, altocumulus, stratus and stratocumulus use hand-authored vertical profiles, shear, anvil/wispy controls and per-profile cellular sampling scale. The `cellularScale` preset field now drives shared shape/detail noise frequency through `uCellularScale`; this adjusts characteristic feature size without adding texture samples or a render pass. These are stylized morphology templates, not resolved cloud microphysics. |
| Rain shafts, virga and valley mist | cloud shader + atmospheric controller | Heuristic visual effects | Density/height/weather parameters drive visible streaks and mist. No explicit droplet-size distribution, sedimentation, collision–coalescence or thermodynamic evaporation equation is solved. |
| Volumetric lightning illumination | atmospheric controller + cloud/composite shaders | Procedural | A seeded event schedule drives a point-light contribution in the volume and a screen-space branching bolt. It is an aesthetic event model, not an electrification/discharge simulation. |

**Primary references**

- Tomoyuki Nishita, Yoshinori Dobashi and Eihachiro Nakamae, “Display of Clouds Taking into Account Multiple Anisotropic Scattering and Sky Light,” *SIGGRAPH ’96*, pp. 379–386. DOI: https://doi.org/10.1145/237170.237277
- L. G. Henyey and J. L. Greenstein, “Diffuse Radiation in the Galaxy,” *The Astrophysical Journal* 93, 1941, pp. 70–83. DOI: https://doi.org/10.1086/144246. The phase function is used widely in radiative transfer; the paper's original astrophysical context is not cloud meteorology.
- Beer–Lambert attenuation is a foundational radiative-transfer relation. The implementation should document its extinction coefficient, density units and per-step integration convention; this catalogue does not attribute a specific paper to the current shader implementation.

**Important distinction:** the shader's dual-lobe phase function and Beer–Powder lighting are real-time approximations. Nishita et al. (1996) is a relevant multiple-anisotropic-scattering reference, but the present shader does not reproduce that paper's full method.

### B2. Precipitation phase and mixed hydrometeor appearance

| Concept | Repository location | Status | Role and implementation notes |
|---|---|---|---|
| Wet-bulb temperature | `src/simulation/precipitationPhase.ts` | Stull (2011) approximation, domain-clamped | Estimates near-surface wet-bulb temperature from air temperature and relative humidity. It is used as a compact precipitation-phase cue, not as a vertical thermodynamic profile. |
| Rain / sleet / snow partition | precipitation phase helper + volumetric shader | Stylized phase partition | A smooth wet-bulb transition allocates the configured precipitation amount between rain, a mixed-phase sleet band, and snow. The shader renders rain/sleet as denser streak curtains and snow as slower broken flurries. No particle-size distribution, melting layer, ice habit or sedimentation microphysics is resolved. |

**Primary reference**

- Roland Stull, “ wet-bulb temperature from relative humidity and air temperature,” *Journal of Applied Meteorology and Climatology* 50, 2011, pp. 2267–2269. DOI: https://doi.org/10.1175/JAMC-D-11-0143.1

### C. Temporal accumulation and sampling

| Algorithm / concept | Repository location | Status | Role and implementation notes |
|---|---|---|---|
| Temporal reprojection | `src/engine/shaders/temporalReproject.glsl.ts` | Adapted | Reprojects previous-frame cloud radiance using camera motion / far-field assumptions, allowing samples to accumulate across frames. |
| Neighborhood AABB history clamping | temporal reprojection shader | Direct family | A 3×3 current-frame neighborhood bounds reprojected history to reduce ghosting and disocclusion trails. |
| Golden-ratio temporal phase progression | volumetric shader | Adapted | Changes the sampling phase by a low-discrepancy additive sequence to reduce repeated banding patterns. |
| Dynamic resolution scaling with hysteresis | `CloudRenderer.ts` | Engineering control algorithm | Changes internal render resolution based on measured performance while hysteresis avoids rapid oscillation. Not a research-derived atmospheric algorithm. |

**Primary reference**

- Lei Yang, Shiqiu Liu and Marco Salvi, “A Survey of Temporal Antialiasing Techniques,” *Computer Graphics Forum* 39(2), 2020, pp. 607–621. DOI: https://doi.org/10.1111/cgf.14018

This survey is a broad reference for temporal accumulation, history validation, reprojection and clamping. It is not evidence that this implementation is a complete TAA pipeline; ATMOSPHERIC's temporal pass is a cloud-history reconstruction technique.

### D. Procedural botany and plant architecture

| Algorithm / concept | Repository location | Status | Role and implementation notes |
|---|---|---|---|
| Space Colonization Algorithm | `src/engine/flora/floraGenerator.ts` | Adapted / direct family | Crown attractor points guide branch growth. The method produces tree-like branching structures from local attraction/competition rules. |
| Murray's pipe model / branching radius law | flora generator | Inspired, empirical exponent | Branch radii are accumulated bottom-up using an exponent (README reports (r_p^{2.2} = sum r_c^{2.2})). Murray's original physiological principle concerns minimum work in arterial branching; using it for trees is a botanical/graphics analogy, not a direct biological law for all species. |
| Stochastic parametric L-systems | flora generator | Adapted | Production rules generate branching conifer, shrub and reed structures. Stochastic rule selection and growth parameters create species variation. |
| Phyllotaxis / golden-angle placement | flora generator | Direct geometric pattern | Leaves, needles, whorls and fern leaflets are distributed with a golden-angle increment near 137.5 degrees. This is a geometric growth pattern, not a universal biological generator. |
| Bezier curves | flora generator | Direct mathematical primitive | Parametric curves shape grass blades and other slender plant structures. |
| Procedural crown attractors and phototropism | flora generator | Heuristic | Growth direction is biased by attractor geometry and a light-facing direction. It is not a full plant carbon-allocation or photomorphogenesis model. |
| Instanced geometry | flora system / renderer | Rendering technique | Batches repeated plant geometry to reduce draw calls. It is not a botanical algorithm. |

**Primary references**

- Adam Runions, Brendan Lane, Przemyslaw Prusinkiewicz, “Modeling Trees with a Space Colonization Algorithm,” *Eurographics Workshop on Natural Phenomena* (2007). DOI: https://doi.org/10.2312/NPH/NPH07/063-070
- Przemyslaw Prusinkiewicz and Aristid Lindenmayer, *The Algorithmic Beauty of Plants*, Springer, 1990. DOI: https://doi.org/10.1007/978-1-4613-8476-2. Open author-maintained book resource: https://algorithmicbotany.org/papers/
- Cecil D. Murray, “The Physiological Principle of Minimum Work Applied to the Angle of Branching of Arteries,” *Journal of General Physiology* 9(6), 1926, pp. 835–841. DOI: https://doi.org/10.1085/jgp.9.6.835
- Helmut Vogel, “A better way to construct the sunflower head,” *Mathematical Biosciences* 44(3–4), 1979, pp. 179–189. DOI: https://doi.org/10.1016/0025-5564(79)90080-4

**Caution on Murray's law:** Murray's original derivation is a minimum-work model for blood-vessel branching. The exponent 2.2 in the project is an artistic/empirical adaptation. The documentation must not label it a validated tree hydraulic law without a separate plant-physiology source and validation.

### E. Spatial ecology and biome placement

| Algorithm / concept | Repository location | Status | Role and implementation notes |
|---|---|---|---|
| Bridson Poisson-disc sampling | `src/engine/flora/ecosystemDistribution.ts` | Direct family; verify exact sampler details | Generates spatially separated plant sites and avoids conspicuous clumping. |
| Terrain suitability masks | ecosystem distribution + `terrainHeight.ts` | Project-specific heuristic | Candidate placement is filtered by elevation, surface normal/slope and an FBM moisture field. |
| Multi-strata zonation | ecosystem distribution | Procedural ecological abstraction | Four vertical/elevation strata and species-specific filters create a legible alpine ecosystem. These rules are not calibrated ecological niche models. |
| Blue-noise distribution | Poisson-disc sampling | Related mathematical property | Minimum-distance sampling suppresses low-frequency clumping and creates a visually even distribution. |

**Primary reference**

- Robert Bridson, “Fast Poisson Disk Sampling in Arbitrary Dimensions,” *ACM SIGGRAPH 2007 Sketches*, 2007. DOI: https://doi.org/10.1145/1278780.1278807

The classic algorithm uses an active list, a background grid and rejection sampling in an annuli around existing samples. The code should be checked for those exact mechanics before claiming exact Bridson conformance. The README's (O(N)) statement assumes a fixed candidate-attempt count and bounded-neighbour checks.

### F. Terrain, surface detail and geometry

| Algorithm / concept | Repository location | Status | Role and implementation notes |
|---|---|---|---|
| Fractal / ridged multifractal noise | `common.glsl.ts`, `composite.glsl.ts`, `terrainHeight.ts` | Adapted | Creates multiscale rock, ridge and terrain detail. |
| Domain warping / warped strata | common and composite shaders | Procedural | Distorts scalar fields to create nonuniform geological bands and fractured surfaces. |
| Finite-difference gradient estimation | composite shader | Direct numerical method | Samples the scalar field at small offsets and estimates its gradient. Step size is a quality parameter and should be scale-aware. |
| Tangent-plane gradient projection | composite shader | Direct vector operation | Removes the component of the detail gradient normal to the macro surface: (g_t = g - n(n\cdot g)). This keeps perturbation tangent to the base surface. |
| Triplanar mapping / world-space procedural detail | composite shader | Adapted | Avoids conventional UV stretching on steep rock faces by evaluating detail in 3-D/world space. |
| Ray–sphere and ray–terrain intersections | common shader | Direct geometry | Bounds the globe and terrain ray queries; not a full planetary geodesy model. |

### G. Atmospheric appearance and solar geometry

| Algorithm / concept | Repository location | Status | Role and implementation notes |
|---|---|---|---|
| Rayleigh scattering appearance | `src/engine/shaders/common.glsl.ts`, composite shader | Inspired / simplified | Produces blue-sky and horizon colour effects. The current renderer does not implement a validated spectral radiative-transfer solution with atmospheric density profiles and precomputed transmittance tables. |
| Mie/aerosol scattering appearance | common/composite shaders | Inspired / simplified | Contributes haze and forward-scattering-like sky effects. |
| Analytic sun-position curve | `src/simulation/AtmosphericModel.ts` | Artistic approximation | Solar elevation is derived from time-of-day with a fixed maximum elevation and hand-tuned offsets. It is not a date-, latitude-, longitude- and time-zone-aware solar ephemeris. |
| Fresnel reflectance | composite shader | Direct approximation | Used for water and glass rim appearance. |
| ACES filmic tone mapping | composite shader | Direct operator family | Compresses scene radiance into display range. The chosen constants are a tone-mapping curve, not atmospheric physics. |

**Primary references**

- Tomoyuki Nishita, Takao Sirai, Katsumi Tadamura and Eihachiro Nakamae, “Display of the Earth Taking into Account Atmospheric Scattering,” *SIGGRAPH ’93*, pp. 175–182. DOI: https://doi.org/10.1145/166117.166140
- Eric Bruneton and Fabrice Neyret, “Precomputed Atmospheric Scattering,” *Computer Graphics Forum* 27(4), 2008, pp. 1079–1086. DOI: https://doi.org/10.1111/j.1467-8659.2008.01245.x
- Sébastien Hillaire, “A Scalable and Production Ready Sky and Atmosphere Rendering Technique,” *Computer Graphics Forum* 39(4), 2020, pp. 13–22. DOI: https://doi.org/10.1111/cgf.14050

These papers are important reference implementations for physically based atmospheric rendering. They should be treated as upgrade paths and comparison baselines, not as descriptions of the current simplified shader.

### H. Meteorological parameterization and event heuristics

| Quantity / behaviour | Repository location | Status | Audit finding |
|---|---|---|---|
| Dewpoint and LCL-inspired cloud base | `src/simulation/thermodynamics.ts`, consumed by `AtmosphericModel.ts` | Magnus approximation + near-surface rule of thumb | Dewpoint uses the Magnus relation (a = 17.625, b = 243.04 °C); cloud-base height uses 125 m per °C of dewpoint depression plus a 0.45 km visual datum. Inputs are °C and RH percent; output is km. This is temperature-aware but omits pressure, virtual-temperature variation and parcel/environment profiles; it is not a full LCL solution. |
| Pressure influence | AtmosphericModel | Artistic control term | A normalized pressure offset boosts convective drive. It is not a pressure-coordinate atmospheric model. |
| Convective instability / updraft coupling | AtmosphericModel | Rule-based | Weighted UI controls alter cloud thickness/density. No CAPE/CIN calculation or parcel ascent is performed. |
| Wind shear | AtmosphericModel + shaders | Parametric | Shear changes cloud warp, anvil tendency and wispy appearance. No vertical wind profile or dynamical momentum equation is solved. |
| Cloud lifecycle | `src/simulation/AtmosphericModel.ts` | Seeded simulation-time oscillator with a continuous 0.86–1.14 envelope | In Meteorological Mode, the shared signal modulates coverage, density and vertical thickness together, while erosion varies inversely. Phase names are threshold-based descriptive labels; this is not a cloud-resolving lifecycle model. |
| Rain / virga / fog | AtmosphericModel | Heuristic | Humidity, temperature, precipitation and wind are combined using smoothstep/clamp rules. No water budget or microphysical mass conservation is maintained. |
| Lightning | AtmosphericModel | Deterministic event scheduler | Storm potential controls flash frequency; seeded slots create repeatable flicker and positions. No charge separation, electric-field threshold or leader propagation model is present. |

**Meteorological references for future calibration**

- Mark G. Lawrence, “The Relationship between Relative Humidity and the Dewpoint Temperature in Moist Air: A Simple Conversion and Applications,” *Bulletin of the American Meteorological Society* 86(2), 2005, pp. 225–233. DOI: https://doi.org/10.1175/BAMS-86-2-225. Includes a useful approximate relationship for cloud-base/LCL estimation. The implementation uses a Magnus dewpoint approximation and a separate 125 m/°C cloud-base rule of thumb; it is not a direct implementation of Lawrence's full discussion.
- David Bolton, “The Computation of Equivalent Potential Temperature,” *Monthly Weather Review* 108(7), 1980, pp. 1046–1053. DOI: https://doi.org/10.1175/1520-0493(1980)108<1046:TCOEPT>2.0.CO;2. Relevant for thermodynamic parcel calculations and LCL temperature; not currently implemented by the project.

**Recommended scientific boundary:** preserve the current fast heuristic mode for visual control, but name it accurately (e.g. “LCL-inspired cloud-base heuristic”). If a physically defensible meteorological mode is desired, implement a separate thermodynamic evaluator with explicit units, temperature/dewpoint conversion, pressure, parcel lifting, LCL, and documented validity ranges. Do not retrofit a few extra coefficients and call the result numerical meteorology.

## 4. Rendering pipeline map

The README describes a four-pass pipeline:

1. **Terrain/flora depth pass:** instanced terrain and flora provide the scene depth proxy.
2. **Volumetric cloud pass:** adaptive ray marching, noise sampling, light attenuation and depth termination.
3. **Temporal reprojection pass:** reprojects prior cloud history and clamps it to a local 3×3 neighbourhood.
4. **Composite pass:** combines sky, clouds, terrain, flora, precipitation, lightning, glass and post-processing.

The source-of-truth for exact attachments, formats, resolution scaling, history invalidation and pass ordering is `src/engine/CloudRenderer.ts` plus the shader files. The README is a useful architectural summary, but changes to the renderer should update this section and the table above.

## 5. Known scientific and numerical limitations

1. **Not an NWP model.** There is no discretized Navier–Stokes system, continuity equation, thermodynamic energy equation, moisture conservation, pressure solver, or data assimilation.
2. **No cloud microphysics.** Cloud droplets/ice crystals, size distributions, nucleation, collision–coalescence, sedimentation and phase-change budgets are not represented.
3. **LCL is not thermodynamic.** The current humidity-only cloud-base mapping is a visual heuristic. Temperature and pressure do not enter a parcel-based LCL solution.
4. **No calibrated geography or solar ephemeris.** The analytic sun curve is not tied to a real date/location, and the globe is a stylized scene rather than a geospatial Earth model.
5. **No ecological calibration.** Elevation/slope/moisture filters provide plausible-looking zonation but are not fitted to species distribution observations or a validated alpine ecological niche model.
6. **Approximate light transport.** Beer–Powder, short shadow marches, dual-lobe phase scattering and screen-space god-rays are quality/performance approximations.
7. **Temporal history risks.** Reprojection may ghost or leak across disocclusions; clamping reduces but does not eliminate these artefacts. History reset conditions and camera-motion assumptions deserve tests.
8. **Numerical units need explicit contracts.** The code uses kilometres in some atmospheric controls and compact scene units in the snowglobe. Every parameter crossing these domains should declare its units and conversion.
9. **Algorithm attribution must be exact.** A shared name (e.g. “curl noise”, “Murray's law”, “Bridson”) does not prove the reference method is implemented without material deviation.

## 6. Development-agent rules

When changing any algorithm covered here:

- Locate and read the current implementation before coding.
- Prefer the cited reference or a recognized reference implementation over an invented substitute.
- Record whether the change is a faithful implementation, a documented adaptation, or a new heuristic.
- Preserve source attribution and add a citation when introducing a new established algorithm.
- State parameter units, ranges, coordinate spaces, normalization and deterministic-seed behaviour.
- Add a small numerical or invariant test where the method has testable mathematical properties (periodicity, minimum sample distance, monotonic attenuation, finite outputs, bounded ranges, deterministic replay).
- For approximate physics, document the approximation and its validity limits; do not describe visual plausibility as physical validation.
- Keep visual controls distinct from research-derived helper calculations. Artistic controls may intentionally depart from physical relationships; any research-informed calculation must expose its assumptions, units, bounds and approximation status.

## 7. Reference bibliography

1. Perlin, K. (1985). An Image Synthesizer. *ACM SIGGRAPH Computer Graphics*, 19(3), 287–296. https://doi.org/10.1145/325165.325247
2. Worley, S. (1996). A Cellular Texture Basis Function. *SIGGRAPH ’96*, 291–294. https://doi.org/10.1145/237170.237267
3. Nishita, T., Dobashi, Y., & Nakamae, E. (1996). Display of Clouds Taking into Account Multiple Anisotropic Scattering and Sky Light. *SIGGRAPH ’96*, 379–386. https://doi.org/10.1145/237170.237277
4. Henyey, L. G., & Greenstein, J. L. (1941). Diffuse Radiation in the Galaxy. *The Astrophysical Journal*, 93, 70–83. https://doi.org/10.1086/144246
5. Yang, L., Liu, S., & Salvi, M. (2020). A Survey of Temporal Antialiasing Techniques. *Computer Graphics Forum*, 39(2), 607–621. https://doi.org/10.1111/cgf.14018
6. Runions, A., Lane, B., & Prusinkiewicz, P. (2007). Modeling Trees with a Space Colonization Algorithm. *Eurographics Workshop on Natural Phenomena*. https://doi.org/10.2312/NPH/NPH07/063-070
7. Prusinkiewicz, P., & Lindenmayer, A. (1990). *The Algorithmic Beauty of Plants*. Springer. https://doi.org/10.1007/978-1-4613-8476-2
8. Murray, C. D. (1926). The Physiological Principle of Minimum Work Applied to the Angle of Branching of Arteries. *Journal of General Physiology*, 9(6), 835–841. https://doi.org/10.1085/jgp.9.6.835
9. Vogel, H. (1979). A better way to construct the sunflower head. *Mathematical Biosciences*, 44(3–4), 179–189. https://doi.org/10.1016/0025-5564(79)90080-4
10. Bridson, R. (2007). Fast Poisson Disk Sampling in Arbitrary Dimensions. *ACM SIGGRAPH 2007 Sketches*. https://doi.org/10.1145/1278780.1278807
11. Nishita, T., Sirai, T., Tadamura, K., & Nakamae, E. (1993). Display of the Earth Taking into Account Atmospheric Scattering. *SIGGRAPH ’93*, 175–182. https://doi.org/10.1145/166117.166140
12. Bruneton, E., & Neyret, F. (2008). Precomputed Atmospheric Scattering. *Computer Graphics Forum*, 27(4), 1079–1086. https://doi.org/10.1111/j.1467-8659.2008.01245.x
13. Hillaire, S. (2020). A Scalable and Production Ready Sky and Atmosphere Rendering Technique. *Computer Graphics Forum*, 39(4), 13–22. https://doi.org/10.1111/cgf.14050
14. Lawrence, M. G. (2005). The Relationship between Relative Humidity and the Dewpoint Temperature in Moist Air: A Simple Conversion and Applications. *Bulletin of the American Meteorological Society*, 86(2), 225–233. https://doi.org/10.1175/BAMS-86-2-225
15. Bolton, D. (1980). The Computation of Equivalent Potential Temperature. *Monthly Weather Review*, 108(7), 1046–1053. https://doi.org/10.1175/1520-0493(1980)108<1046:TCOEPT>2.0.CO;2

## 8. Audit follow-up items

- [x] Audit the purported curl-noise field: current detail texture channels are scalar Worley/Perlin values, not a vector curl field. See [M0 Runtime and State Audit](./M0_RUNTIME_AND_STATE_AUDIT.md).
- Verify the Poisson-disc sampler's active-list/grid mechanics and whether the implementation actually satisfies the stated (O(N)) assumptions.
- Compare the space-colonization loop and branch-radius aggregation against the cited algorithms; document deviations and parameter values.
- Add unit tests for periodic noise seams, deterministic seeded output, minimum plant spacing, bounded cloud parameters, and temporal-history invalidation.
- [x] Replace the humidity-only cloud-base mapping with an explicitly documented temperature-aware LCL-inspired heuristic; a full parcel-based thermodynamic implementation remains deferred.
- [ ] Correct any source comments that imply full physical cloud/atmosphere simulation where the code is a visual approximation.
- [x] Record the source-level state, motion, temporal and instrumentation audit in [M0 Runtime and State Audit](./M0_RUNTIME_AND_STATE_AUDIT.md).

---

**Maintenance rule:** this file is the algorithm and research provenance index. Update it whenever an algorithm is introduced, replaced, materially modified, or promoted from a heuristic to a scientifically calibrated model.


## 9. Real-time implementation decision rule

The governing decision rule for future work is **perceptual gain per unit of runtime and engineering cost**.

Before adopting a more sophisticated algorithm, answer these questions in order:

1. Is there a visible or behavioural shortcoming in the current system? Name it precisely.
2. Does the cited research address that shortcoming, or is the citation merely adjacent subject matter?
3. Can the useful principle be implemented by improving an existing equation, field, shader pass or temporal process?
4. What is the measured or estimated cost at the target quality settings?
5. Does the result improve temporal coherence and visual plausibility enough to justify that cost?

If the answer to the first question is no, do not add complexity solely for scientific ornamentation. If a cheap approximation delivers nearly the same perceptual result, prefer it and document the difference from the reference method.

**Non-goal:** progressively converting this project into a physically complete atmosphere. The catalogue should grow as an intellectual and technical reference while the runtime system remains deliberately selective, procedural and real-time.


## 10. Implementation workstream

The implementation plan for the selected low-cost, research-informed improvements is maintained separately in [Real-Time Atmospheric Systems Workstream](./REAL_TIME_ATMOSPHERE_WORKSTREAM.md). It defines milestone sequencing, sprint tasks, dependencies, numerical and visual acceptance criteria, and performance gates. This catalogue remains the provenance and algorithm-reference source; the workstream is the execution plan.
