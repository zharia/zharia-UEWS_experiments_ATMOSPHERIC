# Real-Time Atmospheric Systems Workstream

**Status:** in progress (art-first development; cloud morphology and Snowglobe environmental backdrop actively evolving)  
**Priority:** high  
**Scope:** incremental improvements to the live ATMOSPHERIC experience  
**Product constraint:** remain a procedural, interactive real-time visual system; do not evolve into a numerical weather prediction (NWP), climate, or cloud-microphysics simulator.  
**Research index:** [Algorithm and Research Reference Catalogue](./ALGORITHM_AND_RESEARCH_CATALOGUE.md)

## 1. Objective

Create a compelling, living atmospheric artwork: expressive cloud forms, beautiful light, layered environmental depth, graceful evolution and memorable weather compositions. Use scientific relationships selectively when they improve what the viewer sees; artistic intent remains authoritative.

The objective is **perceptual impact**. Prefer changes that make the image more beautiful, legible, expressive or alive. Keep implementation appropriately economical, but do not turn measurement, physical fidelity or algorithmic completeness into ends in themselves.

### Explicit non-goals

- No Navier–Stokes or other general-purpose fluid solver.
- No prognostic cloud microphysics, hydrometeor size distributions, or water-mass conservation system.
- No high-resolution 3-D weather grid or CPU/GPU simulation volume.
- No requirement that Artistic Mode obey physical constraints.
- No increase in ray-march sample counts as the default remedy for visual shortcomings.
- No geospatial Earth, climate, or operational weather-data integration in this workstream.

### Flora material and chromatic pass

- [x] Add world-space multi-scale procedural pigment variation to the flora fragment shader; avoid UV seams and repeated texture tiling.
- [x] Separate bark, deciduous foliage, conifer needles and flowers through material-kind chromatic responses.
- [x] Add longitudinal bark grain, fine foliage mottling and restrained micro-pigment variation.
- [x] Use per-instance moisture with rain/humidity to subtly darken wet vegetation; add restrained wet-surface sheen.
- [x] Add spatially varied frost response on exposed upper surfaces without allowing weather uniforms to control baseline visibility.
- [ ] Inspect close, medium and normal viewing distances for aliasing, excessive noise, colour clipping and species readability.
- [ ] Tune species palettes against the live snowglobe lighting and terrain palette; current shader response is a first visual pass, not final art direction.

**Acceptance:** bark reads as fibrous and species-appropriate; leaves and needles show layered chromatic variation without looking speckled; wetness and frost remain subordinate to the underlying botanical colour.

## M0 audit record

The source-level audit is recorded in [M0 Runtime and State Audit](./M0_RUNTIME_AND_STATE_AUDIT.md). It identifies state contracts and implementation limitations. Runtime profiling and detailed instrumentation are deferred unless a visible performance problem demands them; they are not prerequisites for artistic work.

## 2. Engineering principles

1. **Protect the viewing experience.** Keep the artwork responsive and avoid obvious stutter or quality collapse. Investigate performance only when it visibly harms the experience; instrumentation is optional, not a gate.
2. **Prefer existing architecture.** Reuse `AtmosphericModel`, existing uniforms, procedural noise/weather maps, current cloud ray marcher and temporal pass wherever practicable.
3. **Separate controls from derived quantities.** User-facing artistic controls remain authoritative in Artistic Mode. Research-derived values inform Meteorological Mode and may be blended or overridden intentionally.
4. **Use explicit units.** Document temperature (°C or K), pressure (hPa or Pa), relative humidity (0–1 or %), altitude/distance (km or scene units), wind speed and vector coordinate spaces at module boundaries.
5. **Keep time-step behaviour stable.** Evolve state using elapsed time, not frame count; clamp pathological deltas and ensure pause/resume and deterministic snapshots remain coherent.
6. **Bound every heuristic.** Define valid input ranges, output ranges, smoothing constants and fallback behaviour. Avoid NaN/Infinity propagation.
7. **Judge the image first.** Each visual sprint should have a clear artistic intention and a before/after review. Fixed seeds and camera positions are useful comparison aids, not laboratory obligations. Measure cost only when a change appears to threaten the experience.
8. **Maintain provenance.** Update the research catalogue whenever a method is introduced or materially adapted. Distinguish reference algorithm, adaptation and heuristic.

## 3. Milestone overview

| Milestone | Focus | Expected result | Priority |
|---|---|---|---|
| M0 | State integrity and essential safeguards | Stable controls, deterministic time and snapshots; optional diagnostics | Supporting |
| M1 | Atmospheric controls and solar character | More expressive cloud placement and convincing light evolution | Supporting |
| M2 | Living cloud evolution | Distinctive, coherent cloud motion, growth and dissolution | Highest |
| M3 | Cloud character and atmospheric phenomena | Recognisable cloud forms, beautiful precipitation, mist and layered skies | Highest |
| M4 | Image stability and visual refinement | Remove visible ghosting, shimmer and sampling artefacts without sacrificing detail | High |
| M5 | Environmental composition and finishing | Cohesive Snowglobe/Open Sky compositions, flora response, presets and final polish | High |

Milestones are sequential where dependencies require it, but implementation may overlap after the relevant contracts are established. Do not begin expensive work merely to keep all milestones active.

---

## 4. Milestones and sprints

### M0 — Baseline, state contracts and measurement

**Purpose:** keep state, time and snapshots reliable. Detailed performance baselining is deferred; it is not a prerequisite for making the artwork better.

#### Sprint 0.1 — Runtime instrumentation (deferred)
- [ ] Add GPU/CPU timing or memory instrumentation only if a visible performance problem cannot otherwise be diagnosed.
- [ ] Keep a lightweight list of obvious stutter, resolution collapse or quality defects encountered during artistic review.

**Status:** deliberately deferred. No detailed benchmark suite or performance report is required to proceed with visual development.

#### Sprint 0.2 — State and units audit
- [x] Trace atmospheric inputs from UI/types through `AtmosphericModel` into renderer uniforms (source audit recorded; runtime confirmation remains part of acceptance).
- [x] Document declared units, coordinate spaces, ranges and ownership for temperature, humidity, pressure, wind, shear, cloud base/height, precipitation and solar time (see M0 audit; ambiguous runtime conversions remain implementation work).
- [x] Identify duplicated, ambiguous or implicitly converted values (see M0 audit).
- [ ] Define the distinction between user controls, derived meteorological helper values and visual output parameters.
- [ ] Confirm pause/resume, snapshot import/export and deterministic seed behaviour.
- [x] Add an automated invariant test harness and CI gate for typecheck, tests and production build (initial test coverage is intentionally limited; see audit).

**Acceptance:** controls remain predictable, time and pause/resume behave coherently, and snapshots restore the intended composition. Physical helpers are optional artistic tools, not a fidelity mandate.

### M1 — Low-cost thermodynamic and solar calculations

**Purpose:** improve global coherence using inexpensive scalar calculations, not a weather solver.

#### Sprint 1.1 — Temperature-aware dewpoint and LCL-inspired cloud base
- [x] Review the existing humidity-only cloud-base heuristic and all call sites; call-site audit found the derived `lclAltitudeKm` contract already feeds Meteorological Mode and existing renderer uniforms.
- [x] Implement a documented Magnus dewpoint approximation using air temperature and relative humidity, with guarded input domains and explicit Celsius units.
- [x] Derive an LCL-inspired estimate using the 125 m/°C dewpoint-depression rule of thumb; document assumptions and validity range.
- [x] Keep Artistic Mode's authored sculpture altitude authoritative; the derived estimate only influences Meteorological Mode's effective base calculation.
- [x] Define behaviour for low humidity, saturation, non-finite inputs and temperatures outside the supported configuration domain through explicit clamping and finite fallbacks.
- [x] Add numerical tests against a representative Magnus reference condition and invariant tests for finite, bounded, monotonic behaviour.
- [x] Compare derived cloud-base estimates across all eight shipped presets and add regression coverage; retain the existing visual blending rather than tuning the thermodynamic equation.

**Acceptance:** cloud-base response supports the intended visual placement; outputs remain finite and bounded; artistic controls stay authoritative. Label it an LCL-inspired visual parameterization, not a full parcel model.

#### Sprint 1.2 — Compact solar-position calculation
- [ ] Identify the current time-of-day curve and all dependencies.
- [ ] Implement a compact solar-position calculation using date, time, latitude and longitude when supplied.
- [ ] Keep local time/time-zone conversion at the input boundary; calculations should use a defined time standard.
- [ ] Preserve an artistic sun path as a deliberate override and provide a sensible default location/date when geographic inputs are absent.
- [ ] Validate sunrise/sunset, solar-noon and seasonal trends against a trusted reference calculator or published test cases.
- [ ] Ensure sun direction updates existing lighting uniforms without adding a render pass.

**Acceptance:** solar direction changes smoothly and plausibly across time/date/location; legacy artistic control remains available; negligible CPU/GPU cost.

### M2 — Wind-driven procedural cloud evolution

**Purpose:** make the atmosphere feel alive through coherent motion of existing procedural fields.

#### Sprint 2.1 — Wind-field contract and coordinate advection
- [x] Trace current wind and shear controls through atmospheric state, UI, renderer uniforms and cloud shader.
- [x] Define the wind-vector scene coordinate space, conversion factors, altitude profile and sign conventions in `src/simulation/windField.ts`.
- [x] Verify and retain time-based advection of existing cloud/noise coordinates using simulation time (`uTime`), not frame count.
- [x] Verify and retain height-dependent shear using the existing quadratic height-fraction profile; no 3-D velocity grid is introduced.
- [x] Verify elapsed-time advancement and pause/resume behaviour through the simulation clock; shader displacement is evaluated from absolute simulation time.
- [x] Keep global wind translation separate from local time-varying detail-noise domain deformation.
- [x] Add deterministic tests for zero wind, constant wind, linear speed scaling, direction reversal, shear mapping, framing scales and elapsed-time partition equivalence.

**Acceptance:** wind gives clouds convincing direction, scale and layered drift in both Snowglobe and Open Sky. Unit tests protect deterministic behaviour; visual review decides whether the motion feels right.

#### Sprint 2.2 — Turbulent deformation and weather-map flow
- [x] Audit the existing noise construction; rename misleading curl terminology and explicitly document that the current RGB warp is not a divergence-free vector field.
- [x] Confirm the weather-map alpha channel is a scalar Perlin flow-noise signal, not a vector field, and is not consumed by the current cloud-density shader path.
- [x] Retain bounded detail-noise domain warping as the low-cost local deformation method; no curl-field solver or additional texture is justified yet.
- [x] Reuse the existing periodic 3-D noise textures and repeat-wrapped sampling; no new texture or render pass is introduced.
- [x] Confirm the shader's warp amplitude is bounded by the existing `uDomainWarp` and turbulence domains.
- [ ] Review whether existing turbulence/domain-warp controls provide sufficient independent artistic control; add no new low-level controls without a visual need.

**Acceptance:** cloud detail deforms continuously and expressively without obvious swimming, seams or destructive distortion.

#### Sprint 2.3 — Cloud evolution and lifecycle coherence
- [x] Replace independent coverage/thickness-only modulation with a shared lifecycle signal that also modulates cloud density and erosion.
- [x] Keep the numeric lifecycle envelope continuous and bounded; the displayed lifecycle phase remains a descriptive discrete label, not a simulation state machine.
- [ ] Couple lifecycle progression to humidity, instability/updraft, shear and wind inputs through bounded rules; current coupling uses updraft for cycle frequency and humidity/instability for cloud response, while wind/shear influence morphology and deformation separately.
- [x] Keep lifecycle timing seeded and reproducible from the configuration seed and simulation time.
- [ ] Ensure cloud fields evolve continuously when presets or controls change; audit live preset/slider transitions for hard state discontinuities.

**Acceptance:** cloud forms visibly grow, evolve and dissolve as coherent structures; live controls remain expressive and transitions do not pop. No fluid solver or high-resolution state grid is required.

### Sprint 2.4 — Evolving weather phenomena

- [x] Reuse the seeded cloud lifecycle to create a delayed shower-intensity envelope.
- [x] Couple virga and storm flash strength to the evolving convective phase.
- [x] Add a slower, independent fog-breathing cycle; preserve zero-intensity controls.
- [x] Move the primary Snowglobe storm cell along the prevailing wind with bounded lateral meander and lifecycle-linked vertical motion.
- [x] Keep every effect deterministic from seed and absolute simulation time; no frame-random state or added render passes.
- [ ] Visually tune cycle periods and amplitudes so changes are legible but never look like a looping animation.

**Acceptance:** a running Snowglobe scene visibly transitions through cloud growth, shower intensification and retreat, fog thickening/thinning and moving storm structure. Pausing freezes every phenomenon; resuming continues from simulation time without catch-up jumps.

### Sprint 2.5 — Overlapping weather systems

- [x] Add two independently drifting, wind-aligned convective cells with distinct growth/decay rhythms; derive their phase from global time and scene wind so their centres remain spatially coherent.
- [x] Let the same moving cell field reshape cumulus/cumulonimbus coverage and interiors, building towers in local clear gaps as well as concentrating precipitation into passing shower cores.
- [x] Keep shower, sleet, snow and virga intensity under existing user controls; zero precipitation remains visually dry.
- [x] Confine the added weather-cell field to Snowglobe framing; retain existing Open Sky behaviour.
- [ ] Tune cell size, overlap and pulse periods against the rendered Snowglobe; avoid visibly repetitive orbital paths.

**Acceptance:** over time, shower cores pass across the island, overlap and separate; convective cloud mass responds in the same regions. The field remains deterministic and pause-safe, with no additional render pass, texture read or ray-march step.

### M2/M3 atmospheric phenomena extension — precipitation phase

- [x] Add a bounded wet-bulb estimate using the Stull approximation.
- [x] Partition precipitation continuously into rain, mixed-phase sleet and snow.
- [x] Render snow as slower, broken flurries and retain streak-like rain/sleet/virga.
- [x] Test phase continuity, conservation of configured precipitation amount, and finite boundary behaviour.
- [ ] Visually tune phase appearance across cold, near-freezing and warm Snowglobe scenes.

The phase partition is a visual near-surface approximation. It does not model an elevated melting layer, wet-bulb-zero height, hail growth or hydrometeor size distributions.

### Shear-driven cloud-top billows

- [x] Reuse the existing shear vector to orient Kelvin–Helmholtz-inspired billows along the flow.
- [x] Confine the wave train to the upper cloud boundary and fade it continuously with shear strength.
- [x] Reuse the existing shape/detail sampling path; add no texture fetches, simulation grids, render passes or ray-march steps.
- [ ] Visually tune crest scale and amplitude across stratocumulus, altocumulus and cumulonimbus scenes.

**Acceptance:** strong shear produces legible, flowing cloud-top billows; calm scenes remain unaffected; the effect does not read as a regular static stripe pattern.

### M3 — Cloud morphology and precipitation coherence

**Purpose:** strengthen the visual identity of cloud forms and make precipitation appear to originate from plausible atmospheric conditions.

#### Sprint 3.1 — Morphology profiles
- [x] Audit the six existing morphology profiles and identify where their parameters currently affect density, vertical shape, shear and erosion.
- [x] Refine the six shader height profiles into distinct visual envelopes: buoyant cumulus crowns, cumulonimbus trunk/anvil, tapered high cirrus, shallow altocumulus bands, broad stratus sheets and deeper stratocumulus rolls.
- [x] Add morphology-specific procedural structure using existing weather/noise samples: shear-aligned cirrus stretching, multi-scale altocumulus waves, long stratocumulus streets, subtle stratus lamination and gentle cumulus crown fullness.
- [x] Add height-dependent lateral expansion to cumulonimbus shape and detail coordinates so the upper anvil broadens coherently with the existing anvil envelope.
- [ ] Visually tune cumulonimbus anvil development, cirrus filament scale and cloud-layer proportions against representative scenes.
- [x] Wire the existing per-morphology `cellularScale` preset parameter into the cloud shader's shared shape/detail sampling scale; verify all six profiles are bounded and distinct.
- [ ] Define transition behaviour when morphology changes during runtime.
- [ ] Keep profile parameters data-driven in presets rather than scattering type-specific conditionals through shader code.
- [ ] Record visual comparisons at fixed camera/seed and assess additional shader operations.

**Acceptance:** each morphology has a recognisable silhouette and personality at a glance; changing type feels deliberate and visually coherent.

#### Sprint 3.2 — Rain shafts, virga and fog coupling
- [x] Trace existing precipitation, cloud-base, humidity, temperature and wind parameters through model, renderer and shader.
- [x] Preserve bounded precipitation visibility/intensity gating by moisture and weather-map precipitation pockets.
- [x] Couple virga intensity to sub-cloud humidity and temperature with an explicitly heuristic relationship; storm morphology boosts are now gated by actual precipitation.
- [x] Apply mean-wind advection to precipitation streak coordinates using the same scene-axis convention and Snowglobe/Open Sky framing multipliers as cloud advection.
- [ ] Improve valley/terrain mist placement using existing depth and terrain data; avoid a new volumetric simulation grid.
- [x] Preserve artistic overrides and avoid implying that droplet microphysics is solved.
- [x] Add tests for zero-precipitation behaviour, dry/humid response and bounded virga intensity.

**Acceptance:** rain visibly originates from cloud regions; virga dissipates coherently below cloud base; fog/mist respects scene depth; effects remain bounded and inexpensive.

#### Sprint 3.3 — Weather-state transition integrity
- [x] Audit preset switching and live slider changes for discontinuities across cloud, wind, rain and fog; discrete lightning events remain immediate.
- [x] Add a 0.9-second smoothstep transition for continuous weather parameters on named-preset changes; cyclic time, solar azimuth and wind direction use shortest-arc interpolation.
- [x] Keep direct slider edits immediate by cancelling the preset blend when the configuration becomes custom; camera/rendering controls and discrete morphology/mode choices remain immediate.
- [x] Keep deterministic lightning timing/intensity tied to the selected target preset's storm potential and morphology during visual blending; bolt geometry follows the interpolated cloud body.
- [ ] Visually review representative preset transitions and confirm perceived latency is acceptable.

**Acceptance:** weather changes feel continuous while controls remain immediate; seeded snapshots reproduce the same initial state and deterministic event sequence within the documented contract.

### M4 — Temporal reconstruction and image stability

**Purpose:** remove visible ghosting, trails, shimmer and loss of delicate cloud detail. Pursue only the corrections that improve the image.

#### Sprint 4.1 — Reprojection correctness audit
- [x] Trace current history UV calculation and camera-motion assumptions in the temporal pass.
- [x] Determine where far-field reprojection is valid and where it fails for nearby cloud structures.
- [x] Audit history reset/invalidation on camera cuts, projection changes, viewport resize, quality changes and scene-mode transitions; record gaps rather than assuming every change resets history.
- [x] Identify disocclusion and invalid-history cases.
- [ ] Add a reproducible camera-motion test matrix and capture representative artefacts.

**Acceptance:** documented reprojection assumptions and a reproducible list of failure cases; no speculative shader rewrite before the audit is complete.

#### Sprint 4.2 — History validation and disocclusion rejection
- [x] Add a clamp-correction confidence heuristic using the already-sampled history value and current 3×3 neighbourhood; no additional texture samples are required.
- [x] Retain the current neighbourhood AABB clamp and reduce history weight when the clamp correction is large relative to local range.
- [ ] Add true depth/motion-based disocclusion rejection; the temporal pass currently has neither depth nor motion-vector inputs, so the new colour-space confidence is explicitly heuristic.
- [x] Modulate history weight by both existing UV displacement and clamp-derived confidence.
- [ ] Test fast camera motion, static camera, cloud motion, scene transitions and low render scales.

**Acceptance:** materially reduced ghosting and trails in the test matrix; thin cloud structures remain legible; no increase in ray-march samples is required to obtain the improvement.

#### Sprint 4.3 — Visual quality and adaptive rendering
- [x] Retain the existing bounded empty-space stepping, detailed re-entry and transmittance termination; no blanket sample-count increase.
- [ ] Review visible shimmer, cloud-edge breakup, temporal trails and thin-feature loss in representative scenes.
- [ ] Adjust adaptive quality only when it visibly damages the composition or responsiveness.
- [ ] Prefer preserving fine cloud detail over chasing an abstract frame-time target, provided interaction remains usable.

**Acceptance:** the image remains stable and richly detailed during ordinary camera and weather movement; performance tuning is driven by visible defects, not measurement completeness.

### Snowglobe interior — terrain snow response

The island terrain now combines persistent high-alpine snow with transient fresh cover during cold precipitation. Fresh cover is broken up by the existing geological field, favours gentler terrain, and is redistributed towards lee-facing slopes while wind-exposed faces remain more scoured. This is a deterministic shader response derived from current weather controls; it does not introduce a persistent snow grid or touch the exterior backdrop.

### M5.0 implementation note — procedural forest is the production path (2026-12-11)

The visible forest placement pattern is now applied directly to the established procedural species system in `buildSnowglobeFloraSystem`. Its deterministic terrain-sampled grid creates instances of the existing botanical meshes: space-colonization birch/oak, L-system spruce/pine, plus the existing krummholz, fern, flowering shrub, fjord reed and meadow-tuft generators. Bridson Poisson-disc placement remains as the ecological enrichment layer.

The temporary unlit silhouette forest has been removed from `CloudRenderer`. There is one production flora path: generated species geometry, instanced in `floraScene`, shaded by `FLORA_VERTEX_GLSL3` / `FLORA_FRAGMENT_GLSL3`, and composited through the snowglobe interior. Canopy instances use landscape-relative scales (approximately 0.66–0.90 before species-specific adjustments), four independently seeded procedural exemplars per species, and a sparser placement pattern to avoid oversized, repetitive, overlapping crowns. The deterministic grid and Poisson-disc ecological placement remain distinct layers.

**Remaining limitations — deliberately not marked complete:**
- Visual acceptance must confirm species-specific branching/crown silhouettes, landscape-relative scale, terrain occlusion and legibility during camera movement; source-level integration is not proof of rendered fidelity.
- The deterministic canopy grid uses terrain height and radial bounds; the Poisson-disc layer adds slope/moisture filtering. A unified ecological weighting function remains future refinement.
- Wind sway, wetness, frost/snow and lightning response still require the integration audit in Sprint 5.1.
- Botanical architecture and species proportions still require comparison against the reference forest.

The primitive silhouette layer is not to be reintroduced as a parallel production system. If distant readability needs improvement, refine the procedural species geometry, instance scale, placement or flora shader itself.

### M5 — Ecosystem response and integration

**Purpose:** make the existing procedural environment respond coherently to the improved atmosphere, without expanding into an ecosystem simulator.

#### Sprint 5.1 — Flora response coherence
- [ ] Audit existing wind sway, wetness, frost/snow and lightning illumination inputs.
- [ ] Ensure flora wind response uses the same wind direction and time basis as cloud/precipitation advection.
- [ ] Smooth transitions for wetness, frost and snow accumulation appearance using bounded visual state.
- [ ] Avoid per-frame CPU updates across individual plant instances where shader uniforms or shared attributes suffice.
- [ ] Validate that weather changes do not cause visible popping or excessive instance updates.

**Acceptance:** flora responds consistently to atmospheric conditions and wind; GPU instancing remains effective; no ecological growth simulation is introduced.

#### Sprint 5.2 — Cross-system integration and tuning
- [ ] Tune representative combinations: warm humid cumulus, dry high cloud, strong-shear cumulonimbus, stratus/fog, rain/virga and clear-sky solar transitions.
- [ ] Verify Artistic Mode overrides remain expressive and Meteorological Mode uses the improved derived relationships.
- [ ] Verify Snowglobe and Open Sky modes, camera movement, resize, pause/resume and snapshot import/export.
- [ ] Update presets only after the underlying behaviour is stable.
- [ ] Update README claims to reflect actual implementation fidelity.

**Acceptance:** integrated weather states remain visually coherent across both scene framings and all supported controls; no new feature regresses deterministic snapshots or core interaction.

#### Sprint 5.3 — Artistic finishing and implementation notes
- [ ] Refine the atmosphere's overall visual identity, presets, lighting, cloud silhouettes and Snowglobe/Open Sky compositions.
- [ ] Remove visual experiments that weaken the composition; retain optional styles only when they add a genuinely different mood.
- [ ] Update the algorithm catalogue and README where implementation descriptions materially change.
- [ ] Record useful deferred artistic directions and why they were postponed.

**Acceptance:** the atmosphere feels like a coherent finished artwork; documentation accurately describes the implemented experience. A formal performance report is not required.

---

### Snowglobe interior — orographic cloud response

- [x] Add a low-cost, wind-directional terrain influence field using analytic approximations of the island's dominant peaks.
- [x] Enhance moist low clouds on windward slopes and gently reduce density on lee slopes.
- [x] Fade the effect with altitude and disable it for high cloud morphologies; reuse existing wind and humidity uniforms.
- [ ] Visually tune the windward cloud bank and lee-side clearing across calm, reversed-wind and humid presets.

**Acceptance:** mountain-facing cloud build-up and a readable lee-side break should emerge as wind direction changes, without altering the exterior skybox or adding texture reads, ray-march steps or render passes. The field is a visual analogue, not a resolved orographic-flow model.

## 5. Cross-cutting verification

### Numerical and deterministic checks
- Finite outputs for all valid and invalid boundary inputs.
- Explicit unit conversion and range enforcement.
- Monotonicity where a relationship is expected to be monotonic.
- Time-step/frame-rate independence within defined tolerance.
- Deterministic seeded initial conditions and repeatable event scheduling.
- Stable pause/resume and snapshot import/export.
- Periodicity and boundedness for advected procedural coordinates where periodic textures are used.

### Visual acceptance matrix
Use fixed seeds, camera paths, viewport sizes and quality settings for:
- sunrise → solar noon → sunset → night;
- calm wind → strong wind → reversed wind;
- low humidity → high humidity at more than one temperature;
- cumulus growth and dissipation;
- cumulonimbus with anvil and precipitation;
- virga in dry sub-cloud air versus rain in moist sub-cloud air;
- static camera versus fast camera movement;
- Snowglobe versus Open Sky;
- pause/resume and live preset changes.

### Responsiveness guardrails
- Keep the experience responsive during ordinary camera and weather interaction.
- If visible stutter, resolution collapse or quality degradation appears, simplify the offending effect or investigate its cause.
- Do not require GPU timers, memory accounting, formal frame-time reports or a benchmark suite for routine artistic work.
- A successful build or test suite establishes implementation integrity, not visual quality; the rendered artwork remains the final arbiter.

## 6. Dependency and implementation order

```text
M0 Baseline + Contracts
  ├── M1 Thermodynamic + Solar Helpers
  ├── M2 Wind Advection
  │     └── M3 Morphology + Precipitation Coupling
  └── M4 Temporal Reconstruction
          └── M5 Integration + Final Tuning
```

M1 and M2 can proceed independently after M0 contracts. M3 depends on stable wind and cloud-state semantics from M2. M4 can proceed after M0 and should be coordinated with M2/M3 to avoid repeatedly retuning history around changing cloud motion. M5 integrates all accepted work.

## 7. Deferred research directions

The following remain catalogue references, not implementation commitments:
- Full Navier–Stokes / shallow-water / large-eddy atmospheric flow.
- Cloud microphysics and explicit water/ice phase budgets.
- High-resolution 3-D weather grids and volumetric state textures.
- Full multiple-scattering solutions that require costly additional integration.
- Multi-layer cloud-volume architecture.
- Data assimilation or real-world weather feeds.

Reconsider only if a demonstrated visual requirement cannot be met by the existing procedural architecture and the expected perceptual gain justifies the measured cost.

## 8. Workstream completion definition

This workstream is complete when:
- all accepted M1–M5 deliverables are implemented or explicitly deferred with rationale;
- the atmosphere exhibits coherent solar motion, cloud-base response, wind-driven cloud evolution, morphology and precipitation behaviour;
- visible temporal artefacts are acceptably controlled;
- flora and atmospheric effects share consistent environmental inputs;
- the experience remains enjoyable and responsive during ordinary interaction;
- tests, visual acceptance evidence, README and research catalogue agree with the implementation.

**Maintenance rule:** update this workstream whenever scope, dependencies, acceptance criteria or implementation decisions change. Keep sprint checkboxes honest; mark an item complete only after its acceptance evidence exists.

## 9. M0 snapshot integrity progress

- [x] Validate snapshot version, timestamp, simulation clock, camera vectors/FOV, enum values, booleans and bounded finite configuration values before restore.
- [x] Reject malformed snapshots before the restore callback can mutate application or renderer state.
- [x] Add positive and negative snapshot-validation tests to the CI suite.
- [ ] Verify export/import round-trip against a running browser session, including camera pose and simulation-clock continuity.
- [ ] Record runtime browser/hardware baseline and visual defect inventory.

The structural validation work is complete. Browser-session snapshot round-trip remains a useful reliability check; runtime profiling is deferred and does not block artistic development.

- [x] Isolate pause-aware, elapsed-time simulation-clock advancement and test freeze/resume behaviour without paused-duration catch-up.


### M1.1 implementation note — 2026-12-11

The first implementation slice is committed: `thermodynamics.ts` supplies the Magnus dewpoint and bounded LCL-inspired cloud-base estimate, and `AtmosphericModel` consumes it without changing the existing derived-state or renderer-uniform interfaces. Numerical coverage includes representative reference conditions, saturation, monotonic humidity response, temperature sensitivity and invalid/boundary inputs.

The remaining M1.1 work is visual comparison/tuning across the shipped presets and runtime confirmation that the changed cloud base improves coherence without unacceptable perceptual side effects. No claim of full thermodynamic LCL accuracy is made. M0's live-renderer acceptance and target-hardware baseline remain outstanding.


#### M1.1 preset comparison — 2026-12-11

The helper was evaluated against every shipped weather preset. Values below are the derived LCL-inspired estimate, before the existing morphology-specific blend into `effectiveBaseKm`.

| Preset | Temperature | RH | Dewpoint | Derived cloud base |
|---|---:|---:|---:|---:|
| Golden Horizon | 21 °C | 64% | 13.93 °C | 1.334 km |
| Trade-Wind Cumulus | 25 °C | 58% | 16.16 °C | 1.555 km |
| Supercell Anvil | 29 °C | 88% | 26.81 °C | 0.724 km |
| Coastal Stratus & Mist | 12 °C | 91% | 10.58 °C | 0.628 km |
| Stratospheric Cirrus | 14 °C | 36% | -0.85 °C | 2.306 km |
| Mackerel Twilight | 16 °C | 54% | 6.69 °C | 1.613 km |
| Midnight Tempest | 19 °C | 93% | 17.84 °C | 0.595 km |
| Iridescent Generative | 18 °C | 66% | 11.55 °C | 1.256 km |

Interpretation:
- The high-humidity storm and marine presets produce low cloud bases, while drier presets produce higher estimates, consistent with the intended direction of the approximation.
- The cirrus preset's 2.306 km near-surface estimate does not drag its cloud layer down: the existing cirrus morphology rule retains a 7.2 km effective base.
- Artistic Mode continues to use authored sculpture altitude; its artistic cloud placement is not constrained by the derived estimate.
- The comparison exposed no reason to alter the equation or the existing morphology blend. Regression tests now cover all eight presets and explicitly protect the high-altitude cirrus behaviour.

This is a deterministic source-level/preset comparison, not a visual scene review or a measured performance benchmark. M1.1's numerical and preset-comparison work is complete; runtime visual confirmation remains subject to the M0 hardware/browser acceptance work.
