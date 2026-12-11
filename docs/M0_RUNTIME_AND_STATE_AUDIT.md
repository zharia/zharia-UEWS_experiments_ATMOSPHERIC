# M0 Runtime and State Audit

**Date:** 2026-12-11  
**Status:** source audit complete; runtime baseline pending  
**Scope:** M0 / Sprints 0.1 and 0.2  
**Audited branch:** `main`  
**Purpose:** record what the current implementation actually does before introducing research-derived changes.

This is a source-level audit. It does not claim that browser performance measurements, visual captures, or runtime acceptance tests have been performed.

## 1. Executive findings

1. The current atmosphere is a procedural visual system with a useful separation between configuration and derived state, but several calculations are explicitly heuristic.
2. The current cloud-base estimate now uses air temperature and relative humidity through a Magnus dewpoint approximation followed by a 125 m/°C dewpoint-depression rule of thumb. It remains an LCL-inspired visual estimate, not a parcel-ascent calculation; pressure is not used.
3. Solar direction is an artistic time-of-day curve. The configuration contains no date, latitude, longitude, or time-zone input; this is not a solar ephemeris.
4. Cloud motion already uses elapsed simulation time and a wind vector to advect existing noise/weather coordinates. This is a valuable foundation, but its units and coordinate-space scaling are implicit.
5. The so-called curl-noise channel is not a vector curl field. The detail texture stores three Worley scalar channels plus one scalar periodic-Perlin channel; the shader reads the RGB channels as a vector for domain warping. The weather-map alpha channel stores a scalar flow value, but the cloud shader's sampled weather channels are RGB and do not consume that alpha flow value.
6. Temporal reconstruction uses a fixed far-field proxy distance and camera reprojection with 3×3 neighbourhood clamping. It does not explicitly compensate for cloud-field advection or validate history against scene depth/motion.
7. Current diagnostics report frame cadence/FPS and scaled target dimensions. They do not provide GPU timer-query measurements, CPU phase timings, or memory usage. The reported frame interval must not be labelled GPU frame time.
8. The repository initially had no dedicated numerical/unit-test runner or CI workflow. A Node test-runner suite and GitHub Actions verification workflow have now been added. The repository still has no committed lockfile, so dependency resolution is not yet fully reproducible.

## 2. State and unit contract

### User-authored atmospheric inputs

| Field | Declared unit/range | Current use / audit note |
|---|---|---|
| `temperature` | °C, -20..42 | Used in sub-cloud dry-air heuristic, rendering/terrain response, Magnus dewpoint estimate and LCL-inspired cloud-base estimate. |
| `humidity` | %, 10..100 | Used as percentage in moisture heuristics and converted to a 0..1 fraction only inside the Magnus dewpoint helper. Shader uniforms retain percentage semantics. |
| `pressure` | hPa, 965..1040 | Normalized offset from 1013 hPa contributes to convective drive; not a pressure-coordinate model. |
| `windSpeed` | m/s, 0..45 | Converted to a compact scene displacement scale using multiplier 0.0022. The resulting vector is not expressed in m/s. |
| `windDirection` | degrees, 0..360 | Converted to radians; vector convention is X = sin(direction), Z = -cos(direction). |
| `windShear` | normalized 0..1 | Drives a perpendicular-ish shear vector and shader deformation; not a measured vertical wind profile. |
| `instability` | normalized 0..1, CAPE-like | Artistic/heuristic convective drive, not CAPE in physical units. |
| `updrafts` | normalized 0..1 | Used for lifecycle frequency and vertical wind-vector component. |
| `turbulence` | normalized 0..1 | Modulates domain warp and erosion; not a resolved turbulence field. |
| `solarIntensity` | 0.2..2.2 | Artistic intensity multiplier. |
| `precipitation` | normalized 0..1 | Visual precipitation control, gated by humidity in Meteorological Mode. |
| `fogDensity` | normalized 0..1 | Visual fog control with humidity/wind heuristic coupling. |

### Cloud sculpture inputs

- `altitude` and `thickness` are declared in kilometres.
- Density, coverage, erosion, domain warp, anvil and wispy factors are dimensionless artistic controls.
- Snowglobe mode remaps kilometre controls into the bounded dome's compact scene coordinates. Open Sky uses the kilometre-like world coordinate convention directly.
- Renderer documentation states 1 scene unit = 1 km, but Snowglobe is intentionally a stylized compact mapping, not a literal geospatial scale.

### Derived quantities

- `lclAltitudeKm` is produced by `estimateCloudBase(temperatureC, relativeHumidityPercent)` in `src/simulation/thermodynamics.ts`. Dewpoint uses the Magnus constants a = 17.625 and b = 243.04 °C; cloud-base height uses 125 m per °C of dewpoint depression plus a 0.45 km project visual datum, clamped to 0.45..4.8 km. The estimate is temperature- and humidity-aware but omits pressure, virtual-temperature variation and a parcel/environment profile; it is not a full thermodynamic LCL solution.
- `windVector` is a compact scene-space advection vector: horizontal components are wind speed multiplied by 0.0022; vertical component is updraft control multiplied by 0.012. Shader motion then multiplies this vector by simulation time and framing-specific factors (8 for Snowglobe, 28 for Open Sky).
- `shearVector` is a dimensionless deformation control, not a velocity in m/s.
- `timeOfDay` is a 0..24-hour scalar. Solar azimuth and elevation offset are artistic controls. There is no calendar date or geographic coordinate in `SimulationConfig`.

## 3. Rendering and temporal audit

### Current pass architecture

1. Full-resolution flora/terrain depth pass (Snowglobe only).
2. Scaled volumetric cloud ray-march pass.
3. Temporal reprojection/accumulation pass.
4. Full-resolution composite.

The cloud and history targets use half-float when the relevant colour-buffer extension is available, otherwise unsigned-byte. The flora target is full resolution and includes a depth texture.

### Performance instrumentation actually available

- FPS and average frame interval are accumulated over approximately 350 ms.
- Dynamic resolution uses frame-interval thresholds of 20.5 ms and 13.0 ms, with a 1.2-second update interval and scale multiplier bounded to 0.65..1.0.
- Diagnostics expose render-target dimensions, effective scale, backend label, software-renderer detection and optional WebGPU availability.
- Software WebGL uses a fence/poll pacing path and caps ray-march steps; this is a compatibility path, not a representative hardware performance baseline.
- No GPU timer query is implemented. No explicit CPU phase breakdown or GPU/CPU memory accounting is exposed.

**M0.1 consequence:** record FPS and frame interval as cadence proxies only. Do not claim GPU timings or memory measurements from the current diagnostics. A true GPU timing addition should be considered only after checking timer-query extension support and the perturbation/availability characteristics on target browsers.

## 4. Motion and procedural field audit

- Cloud/weather coordinates are translated using `uWindVector * uTime` with framing-specific scale factors.
- Vertical shear displacement is applied as a height-dependent quadratic offset.
- Detail-domain warping reads the detail texture's RGB channels. Those channels are Worley scalar fields, not the three components of a curl vector.
- The fourth detail-texture channel is a scalar periodic-Perlin value; it is not sufficient to establish a divergence-free vector field.
- The weather map stores coverage, moisture, height variation and a scalar flow channel. Current cloud-density sampling uses RGB channels; the flow alpha is not currently part of a documented vector-flow contract.
- The shader includes a `sampleWeather` helper which should be checked for actual use before being treated as active behaviour.

**M0.2 consequence:** M2 must first correct naming and semantics. Do not claim curl-noise advection or divergence-free turbulence until a valid vector field is actually constructed and tested. A low-cost deterministic analytic/vector field may be preferable to a new 3-D texture.

## 5. Time, pause and determinism

- Wall-clock delta is clamped to 0.001..0.1 seconds.
- Simulation time advances by `rawDt * timeScale` only while not paused.
- Render frames continue while paused; simulation-driven cloud motion and lifecycle time therefore stop while camera/rendering remain active.
- The PRNG/noise textures are seeded from the configuration seed.
- Lifecycle phase is derived from deterministic trigonometric functions of simulation time and seed.
- Automatic lightning uses deterministic time slots and seeded hashes. Manual lightning is a stateful one-shot request.
- Snapshot export records version, timestamp, simulation time, camera pose/FOV and the full `SimulationConfig`. Import validates nested configuration and camera data, including finite numeric bounds, tuple lengths and enum values, before applying the snapshot.
- Snapshot restore sets config, simulation time and camera pose. It does not serialize transient manual-lightning request state or other potential runtime-only state. Therefore the UI claim that it restores the “exact deterministic simulation state” is too strong; it is a configuration/time/camera snapshot, not a complete runtime checkpoint.
- Pause is implemented by stopping simulation-clock advancement while continuing to render. This is coherent for pausing atmospheric evolution while retaining camera/UI responsiveness, but requires runtime confirmation for resume continuity.

## 6. Defects in claims and documentation to correct

- Replace “solar ephemeris” with “artistic solar-position curve” until date/location-aware calculations exist.
- Describe the current calculation as a Magnus dewpoint approximation plus an LCL-inspired cloud-base rule of thumb; do not claim a full thermodynamic parcel-ascent LCL.
- Describe instability as a normalized CAPE-like artistic input, not a CAPE calculation.
- Describe curl-noise as a proposed future method, not an implemented vector field.
- Distinguish frame cadence from GPU frame time.
- Treat weather-map alpha flow as generated data with no established runtime role until its use is verified.

## 7. M0 completion status

| Item | Status | Evidence / remaining work |
|---|---|---|
| Source-level state/unit audit | Complete | `src/types/atmosphere.ts`, `AtmosphericModel.ts`, `CloudRenderer.ts`, cloud and noise shaders audited. |
| Existing instrumentation inventory | Complete | FPS/frame interval, scale and target dimensions identified. |
| Fixed reproducible scene matrix | Pending | Must be captured in the running browser at fixed viewport, seed, camera, preset and quality. |
| Snapshot import validation | Implemented; browser acceptance added, CI pending | Nested configuration, timestamp, simulation time, camera vectors/FOV, enum values, booleans and bounded numeric controls are validated before restore. Chromium tests exercise export/import and invalid-payload rejection. |
| Snapshot completeness | Partial by design | Config, simulation clock and camera are captured; transient runtime state such as a pending manual lightning event is not. |
| Hardware/browser performance baseline | Pending | Requires target browser/device execution; source inspection cannot supply it. The automated browser test is functional acceptance, not a performance baseline. |
| GPU timing and memory baseline | Pending / not currently instrumented | Decide whether to add low-overhead measurement after checking extension support. |
| Numerical test harness | Implemented; CI execution pending | Node test runner via `tsx`; initial invariants cover determinism, sun-vector normalization, wind-axis convention and bounded finite outputs. |
| Visual defect inventory | Pending | Requires current application captures and explicit observations. |

M0 is **not complete** until the runtime baseline and reproducible visual evidence are recorded. This document closes the source-audit portion only.

## 8. Automated verification added

- `npm test` runs `tests/simulation/AtmosphericModel.test.ts` using Node's built-in test runner through the already-declared `tsx` dependency.
- `.github/workflows/ci.yml` runs on pushes and pull requests targeting `main`, and on manual dispatch.
- The workflow performs TypeScript checking (`npm run lint`), simulation tests (`npm test`) and a production Vite build (`npm run build`) on Node.js 22.
- The initial tests are invariant-oriented; they do not assert that the humidity-only cloud-base heuristic is meteorologically correct.
- Dependency installation currently uses `npm install` because no npm lockfile exists. The first CI attempt exposed a real peer-range conflict: Vite 8.4 requires esbuild `^0.27.0 || ^0.28.0`, while the manifest pinned `^0.25.0`. The manifest has been corrected to `^0.28.0`; the workflow actions were also advanced to v5. The corrected run must still pass before the gate is considered green. A committed lockfile remains outstanding.

## 9. Immediate implementation implications

1. Correct inaccurate README and catalogue claims before adding new science.
2. Keep M1's LCL calculation separate from artistic cloud-base controls; use a recognised approximation with explicit validity bounds.
3. Keep solar ephemeris optional and additive: the existing time-of-day curve remains the artistic fallback.
4. Make M2 wind units and scene-space conversion explicit before modifying advection.
5. Replace the misleading curl-noise representation with either a mathematically valid vector field or accurately named scalar domain warp.
6. Defer temporal shader changes until camera/cloud-motion artefacts have been captured in a repeatable matrix.
7. Retain the scene-configuration wording and complete a browser-level export/import round-trip, including camera-controller continuity.

---
**Maintenance:** update this audit as M0 evidence is collected and mark individual pending rows complete only when their stated evidence exists.

## 10. Snapshot validation implementation

The imported-scene path now validates the entire payload before invoking the application restore callback. Validation covers schema version, parseable timestamp, finite non-negative simulation time, three-component finite camera vectors, camera FOV, required configuration structure, enumerated modes/presets, booleans, and bounded finite numeric controls. Invalid payloads are rejected before either React configuration or renderer camera/clock state is touched.

Validation is implemented in `src/simulation/sceneValidation.ts` and exercised by the CI test suite. The validator returns a fresh camera-vector structure; configuration values are accepted only after all nested fields pass validation. This is structural/range validation, not a cryptographic integrity check or a guarantee that future schema versions can be losslessly migrated.

The current scene format remains version 1. Any future incompatible shape change must introduce an explicit version/migration path rather than silently widening this validator.

### Simulation-clock pause/resume invariant

The render loop continues while paused, but simulation time is now advanced through the explicit `advanceSimulationClock` function. Paused state and zero time scale preserve the current simulation time; resumption advances only by the current frame's clamped elapsed delta multiplied by time scale. Because wall-clock bookkeeping continues during pause, the paused interval is not added as a catch-up jump. This behaviour is covered by unit tests. It does not yet constitute a browser-level snapshot export/import round-trip test.

## 11. Camera-controller restore correction

A source-level restore audit found that applying a saved camera pose alone was insufficient for orbit and free modes: the next render tick recomputed the camera from stale controller parameters and could move it away from the imported pose. Snapshot restore now also reconstructs orbit centre/radius/yaw/pitch or free-camera position/yaw/pitch from the validated pose. The reconstruction is isolated in pure helpers with numerical tests for orbit-position equivalence, free-camera direction equivalence, vertical viewing directions and degenerate vectors. The snapshot's camera mode is passed explicitly, and the renderer receives the snapshot configuration synchronously before controller state is restored, avoiding a one-frame race with React's post-render configuration effect.

This is a source-level correction. The browser-level round-trip and visual continuity still require runtime verification; no such runtime result is claimed here.

### Autonomous camera-mode restore semantics

The camera-controller reconstruction applies to the interactive `orbit` and `free` modes. The `cinematic`, `diorama` and `follow` modes are intentionally autonomous: their next camera update derives a new target pose from simulation time, world framing and/or derived atmospheric state, then damps toward it. Importing a snapshot in one of these modes restores the serialized pose immediately, but the next render tick resumes the mode's prescribed motion and may move away from that pose. The snapshot therefore does not pin an autonomous camera to an arbitrary imported framing. This is expected mode behaviour, not an orbit/free controller-state defect.

The browser acceptance test should cover both classes separately: interactive modes must retain the restored controller pose after subsequent frames; autonomous modes must resume their deterministic/config-driven motion without being misrepresented as persistent pose overrides. Exact visual equivalence still needs browser execution.


## 12. Browser snapshot acceptance coverage

A Chromium/Playwright browser suite now mounts the production `SceneStorageModal` component through a small Vite test harness. It reads the exported JSON from the modal's read-only field, imports that same payload through the user-facing textarea and Restore Scene control, and asserts that the restore callback receives the original configuration, simulation time, camera pose/FOV and camera mode. The callback uses the same `restoreSceneSnapshot` orchestration function as the application, and the test verifies the order: renderer configuration, React configuration, simulation clock, then camera/controller pose.

Separate browser cases submit malformed JSON and a structurally invalid camera field. Both must show a validation error and leave the restore callback untouched.

This is browser-level functional acceptance of the modal, validation boundary and restore orchestration. It does **not** instantiate the production WebGL renderer or prove rendered-frame continuity. Orbit/free controller reconstruction remains covered by numerical unit tests; autonomous camera modes resume their configured motion on subsequent renderer frames. A live renderer/browser visual check remains desirable, and the target-hardware performance baseline remains wholly outstanding.

CI now installs Chromium and runs `npm run test:browser` between the simulation tests and production build. The first non-cancelled run of this expanded workflow is the verification gate for these additions.


## 13. M1.1 thermodynamic helper implementation

The humidity-only cloud-base expression has been replaced by a pure, bounded helper in `src/simulation/thermodynamics.ts`.

- Inputs: air temperature in °C and relative humidity in percent, clamped to the existing UI/configuration domain (-20..42 °C; 10..100%).
- Dewpoint: Magnus approximation over liquid water (a = 17.625, b = 243.04 °C).
- Cloud-base estimate: 125 m per °C of dewpoint depression, plus the existing 0.45 km visual datum, clamped to 0.45..4.8 km.
- Pressure is deliberately not used. This is a low-cost near-surface LCL rule of thumb, not a parcel ascent model; no pressure profile, virtual-temperature correction or environmental lapse rate is solved.
- The existing `lclAltitudeKm` output and renderer uniform contract are preserved. No shader, render pass or per-frame GPU work was added.
- Numerical tests cover a representative 20 °C / 50% RH dewpoint, saturation, humidity monotonicity, temperature sensitivity, invalid/boundary inputs and model integration.

These source and unit-test results do not establish visual improvement or performance impact. Those remain runtime acceptance questions.


## 14. Shipped-preset cloud-base comparison

The temperature-aware helper was evaluated against all eight shipped weather presets. The derived values (before morphology blending) are:

| Preset | Temperature | RH | Dewpoint | LCL-inspired base |
|---|---:|---:|---:|---:|
| Golden Horizon | 21 °C | 64% | 13.93 °C | 1.334 km |
| Trade-Wind Cumulus | 25 °C | 58% | 16.16 °C | 1.555 km |
| Supercell Anvil | 29 °C | 88% | 26.81 °C | 0.724 km |
| Coastal Stratus & Mist | 12 °C | 91% | 10.58 °C | 0.628 km |
| Stratospheric Cirrus | 14 °C | 36% | -0.85 °C | 2.306 km |
| Mackerel Twilight | 16 °C | 54% | 6.69 °C | 1.613 km |
| Midnight Tempest | 19 °C | 93% | 17.84 °C | 0.595 km |
| Iridescent Generative | 18 °C | 66% | 11.55 °C | 1.256 km |

The existing morphology mapping remains important: cirrus explicitly retains a 7.2 km effective base rather than following the near-surface LCL-inspired estimate. Artistic Mode continues to honour authored sculpture altitude. Automated regression tests cover all eight preset estimates and the cirrus exception. These are deterministic model-level comparisons; they are not a visual review or target-hardware performance measurement.


## 15. M2.1 wind-field and cloud-advection contract

The wind controls are defined in `src/types/atmosphere.ts` and exposed by the UI as follows:

| Input | Declared unit/domain | Interpretation |
|---|---|---|
| `windSpeed` | m/s, 0..45 | Horizontal wind-speed control |
| `windDirection` | degrees, 0..360 | Scene travel bearing: 0° points along -Z; 90° along +X |
| `updrafts` | normalized, 0..1 | Artistic vertical-motion control |
| `windShear` | normalized, 0..1 | Artistic vertical shear strength |
| `turbulence` | normalized, 0..1 | Local deformation intensity |

The direction convention describes the direction the cloud field travels. It is not the meteorological convention of the direction from which wind originates.

### Analytic conversion

`src/simulation/windField.ts` now owns the CPU-side conversion constants and derivation:

- Horizontal wind: `windSpeed × 0.0022`, projected onto X/Z. The result is scene-coordinate units per simulation second before framing scale. The 0.0022 factor is an authored visual conversion, not a physically calibrated mapping from metres to world coordinates.
- Vertical motion: `updrafts × 0.012` scene-coordinate units per simulation second before framing scale.
- Shear magnitude: `windShear × 0.65`, oriented 0.45 radians away from the mean wind bearing. This is a pre-profile scene-space offset vector, not a second physical velocity.
- The cloud shader applies a framing multiplier of 8 in Snowglobe and 28 in Open Sky to the wind-vector displacement. These existing values are now shared from the wind-field module rather than duplicated as shader literals.

### Shader application and time basis

`CloudRenderer` supplies simulation time in seconds to the cloud shader's `uTime` uniform. Cloud density sampling subtracts the wind displacement from the sample position, and weather-map sampling uses the horizontal wind displacement. Shear is applied as a quadratic height-fraction offset (`hFrac²)), multiplied by a framing-specific visual scale (0.85 Snowglobe; 2.4 Open Sky). Thus low cloud layers receive little shear while upper layers receive the full authored offset.

Global translation and local deformation remain distinct:

- Global translation is driven by the analytic wind vector and simulation time.
- Vertical detail-coordinate drift and animated detail-noise domain warping are separate local procedural effects. The current RGB detail-noise sample is used as a bounded vector-like domain warp; it is not a mathematically constructed curl field and must not be described as divergence-free.
- The weather map's alpha channel is not established as a vector-flow field by this contract. The current cloud-density path samples weather-map RGB.

### Verification and limitations

The new `tests/simulation/windField.test.ts` checks zero horizontal wind, scene-axis direction, exact direction reversal, linear speed scaling, independent updraft/shear mappings, preserved framing multipliers and elapsed-time partition equivalence. Existing atmospheric-model tests continue to verify the derived vector integration, and the simulation-clock tests cover pause/resume and time-scale advancement.

These are deterministic source/unit-level checks. They do not prove that the chosen conversion factors look meteorologically convincing, that visible cloud drift is aesthetically optimal, or that GPU cost is unchanged. Those require fixed-camera runtime comparison on the target browser/hardware. M2.1 is therefore complete at the contract and invariant-test level; visual acceptance remains open.


## 16. M2.2 procedural noise and weather-map channel audit

The existing textures already provide sufficient periodic scalar fields for the current cloud-shaping approach. The audit found no basis for calling the current construction curl noise:

- The 64³ shape texture stores Perlin-Worley in R and three Worley scales in G/B/A.
- The 32³ detail texture stores three Worley scales in RGB and one periodic Perlin scalar in A.
- The 256² weather map stores macro coverage in R, moisture in G, cloud-height variation in B and a scalar periodic-Perlin flow signal in A.
- The cloud shader consumes weather-map RGB for coverage/morphology modulation. Its cloud-density path does not consume weather-map alpha as a vector field.
- The detail shader path reads detail-noise RGB as three decorrelated scalar values and remaps them to a bounded vector-like domain offset. This is procedural domain warping, not a curl field and not guaranteed divergence-free. Detail alpha is not part of that warp.

Misleading `curlScalar`, `curlSample` and weather-map "flow vector" terminology has been removed or clarified in the generator/shader source. No texture layout or rendered output was intentionally changed.

### Existing deformation bounds and periodicity

The domain-warp offset is multiplied by `0.085 × uDomainWarp × (0.5 + 0.5 × turbulence)`. With the current effective domain-warp clamp of 0..1.6 and turbulence range of 0..1, each remapped RGB component contributes at most approximately ±0.136 in shape-texture coordinate space. The shape and detail 3-D textures use repeat wrapping; their underlying Perlin fields are generated periodically. Time-varying offsets therefore traverse a repeating procedural domain rather than requiring an ever-growing texture allocation.

This existing construction is inexpensive relative to adding a new 3-D velocity field or extra texture sampling. It is retained pending visual evidence that a more structured deformation field would materially improve cloud edges. A mathematically valid curl field remains a possible future experiment, not a property of the current implementation.

M2.2's source-semantics audit and terminology correction are complete. Whether the current domain warp produces sufficiently coherent visual deformation, and whether the existing controls are expressive enough, remains a runtime/visual acceptance question.


## 17. M2.3 shared cloud lifecycle modulation

The existing deterministic lifecycle signal is derived from simulation time and a seed-dependent phase. Its numeric envelope is continuous:

`lifecycleFactor = lerp(0.86, 1.14, lifeWave)`

The lifecycle frequency is influenced by normalized updraft strength. The human-readable phase label (Forming/Growing/Mature/Decaying/Dissipating) is a threshold-based classification of the continuous wave; it is not a discrete cloud-state machine and does not itself drive discontinuous state changes.

The shared signal now modulates multiple visual dimensions in Meteorological Mode:

- Coverage retains its existing bounded lifecycle modulation.
- Vertical thickness is multiplied by `lifecycleFactor`.
- Density now uses the same `lifecycleFactor` after moisture/convective modulation.
- Erosion now varies inversely with the lifecycle wave: more connected mass during the stronger phase, greater detail exposure during the weaker phase.

The modulation is intentionally modest and bounded; it does not create, advect or destroy conserved water mass. Humidity and instability/updraft continue to determine the broader density/coverage/thickness response. Wind and shear continue to influence translation, deformation and morphology rather than directly controlling lifecycle phase timing.

A new deterministic model test samples the lifecycle over a fixed time range and verifies the density/thickness/coverage relationship, inverse erosion response and exact shared-signal normalization. This is a source/unit-level coherence check, not visual acceptance. The phase labels can change at their classification thresholds even though the underlying numeric cloud parameters remain continuous.

Outstanding M2.3 work includes testing live preset/control changes for discontinuities and reviewing whether the modest coupled changes are perceptually useful in the browser.


## 18. M3.2 precipitation and virga coupling audit

The existing precipitation path is an inexpensive screen-space/ray-marched visual effect, not a cloud-resolving precipitation model. The atmospheric model gates surface rain using a humidity readiness curve and estimates virga tendency from sub-cloud dryness and temperature. The shader samples weather-map coverage/moisture to localise shafts and uses a vertical mask to fade virga toward the ground.

The audit found a morphology-specific edge case: cumulonimbus previously received an additive virga boost even when configured precipitation was zero. The boost is now inside the precipitation-scaled term, so zero precipitation yields zero rain and zero virga for every morphology.

Virga remains a bounded heuristic:
`precipitation × (0.35 + 0.65 × drySubCloud + stormVirgaBoost)`
where `drySubCloud` combines inverse humidity and warm sub-cloud temperature, and the cumulonimbus boost is 0.25. It does not estimate droplet size, fall speed, evaporation rates or water mass.

Rain-streak coordinates now include horizontal wind displacement using the same wind vector and Snowglobe/Open Sky framing multipliers as cloud-density/weather-map advection. This aligns the visible streak pattern with the mean cloud-field travel convention; it does not model wind shear or individual droplet trajectories.

Model tests verify zero virga without precipitation (including cumulonimbus), stronger virga tendency in dry sub-cloud air, increased surface-rain readiness in humid air and bounded output. Additional tests verify that fog response rises with humidity, weakens with stronger wind and remains zero when configured fog density is zero. The shader change adds no sampling pass or persistent simulation state. Source inspection confirms fog rays terminate at the existing terrain-depth proxy in Snowglobe mode and the ground intersection in Open Sky mode; the visual quality of this placement remains unverified.


## 19. M3.3 preset transition implementation audit

Named weather-preset changes now blend continuous atmospheric and cloud-sculpture controls over 0.9 seconds using a smoothstep progression. The blend includes temperature, humidity, pressure, wind speed/direction/shear, instability, updrafts, turbulence, solar intensity, precipitation, fog density, cloud density/coverage/altitude/thickness/erosion/domain warp/anvil/wispy/iridescence, time of day and solar azimuth/elevation offset. Cyclic time, azimuth and wind direction interpolate over their shortest angular path.

The target preset's discrete choices (simulation mode, morphology, seed and framing) remain immediate. Lightning event timing and intensity are evaluated against the selected target preset's storm potential rather than the interpolated atmosphere; bolt placement follows the interpolated cloud geometry. Rendering and camera controls remain immediate. A direct atmospheric/sculpture edit changes the configuration to `custom` and cancels any in-flight preset blend, so user manipulation does not inherit transition latency. A subsequent preset selection begins from the currently displayed interpolated state. Snapshot restoration cancels the transient blend and applies the serialized target state directly; transition progress is not serialized.

The renderer advances the blend using wall-clock frame delta, even when the simulation clock is paused. This is a presentation transition, not a change to the deterministic simulation clock or seeded lifecycle. Unit tests cover continuous interpolation, discrete target adoption, shortest-arc cyclic interpolation, progress bounds and input immutability. They include a deterministic storm-flash regression proving that event timing, intensity and bolt seed remain tied to the selected target preset during visual blending. They do not prove visual acceptance or production WebGL continuity.


## 20. M4.1 temporal reprojection source audit

### Current reprojection model

The temporal pass reconstructs a world-space view ray from current-frame UV using `uInvProjection` and `uInvView`. It anchors that ray at a fixed distance of 24 scene units from the current camera, projects the anchor through the previous frame's view-projection matrix, and samples history at the resulting UV. The renderer treats one scene unit as one kilometre, so this is a 24 km far-field proxy, not a per-cloud-sample reprojection.

History is a ping-pong pair of render targets. The current cloud result is written through the temporal pass, then the buffers are swapped and the current view-projection matrix becomes the next frame's previous matrix. Invalid previous clip W and out-of-range previous UV reject history. No previous-frame depth, cloud motion vector, scene motion vector or depth-consistency test is supplied to this pass.

The shader clamps history RGBA to the min/max of the current pixel and its 3×3 current-frame neighbourhood. It then uses a blend weight from 0.84 down to 0.52 as the distance between current and reprojected UV increases. This is a neighbourhood AABB clamp plus camera-UV heuristic; it is not variance clipping or a measured history-confidence model. The previously declared but unused `uWeatherMap` temporal uniform was removed during M4.2 cleanup.

### Validity assumptions and failure cases

- Most defensible case: distant, slowly varying cloud structure under modest camera motion, where a fixed far-field anchor approximates the cloud layer's depth.
- Camera translation/rotation: reprojection follows camera matrices, but the fixed 24-unit anchor cannot represent the depth variation of nearby cloud structures.
- Cloud advection with a stationary camera: history is not compensated for cloud motion, so moving detail can trail or be clamped away.
- Nearby structures and disocclusion: there is no cloud/scene depth comparison or motion vector to determine whether the previous sample represents the same visible structure.
- Large camera motion or a newly exposed region: UV/W rejection handles off-screen projections, but an in-bounds projection can still refer to unrelated content.
- Abrupt changes to cloud morphology, weather, ray-march quality or other shader inputs can leave a semantically incompatible history sample; the current neighbourhood clamp is only a partial defence.

### History invalidation observed in source

The renderer sets a two-frame history reset after seed changes, world-framing changes, camera snapshot application, simulation-time restoration, render-target dimension changes, window resize and WebGL context restoration. The initial renderer state also begins with two reset frames. During camera movement, the previous view-projection matrix is updated each frame and history is retained for reprojection.

There is no explicit reset on every camera-mode change or on ordinary changes to morphology, weather parameters, ray-step count, noise octave count or scattering settings. Resolution changes generally trigger the render-target resize path and therefore a reset; changes that leave target dimensions unchanged do not. Disabling temporal accumulation still writes the current frame through the pass, so re-enabling it does not simply revive an untouched old buffer, but this behaviour has not been browser-verified.

### Test matrix still required

1. Static camera and static weather: establish whether history converges without visible drift.
2. Slow orbit/pan with stationary clouds: measure reprojection stability at several camera distances.
3. Fast translation/rotation: identify UV-valid but depth-inaccurate history.
4. Stationary camera with strong cloud advection: expose missing cloud-motion compensation.
5. Camera motion across cloud edges and nearby terrain: inspect disocclusion and depth mismatch.
6. Preset/morphology changes and quality changes at unchanged render dimensions: test history contamination.
7. Resize, world-framing change, camera snapshot restore and context restore: verify the two-frame reset path.

This is a source audit only. No shader rewrite, production WebGL acceptance, captured visual artefact set or GPU performance claim is made here.


## 21. M4.2 clamp-derived history confidence

The temporal pass now measures the difference between the raw history sample and the sample after its existing 3×3 neighbourhood AABB clamp. That correction is normalized by the current neighbourhood's RGBA range (with a 0.05 floor), then mapped through a smooth confidence curve: full confidence below 0.08 normalized correction, zero confidence above 0.42, and a smooth interpolation between. The existing UV-displacement blend remains and is multiplied by this confidence.

The implementation reuses the history sample and neighbourhood values already fetched; it adds no texture reads, render passes or ray-march work. The unused `uWeatherMap` temporal uniform was removed. Pure-function tests cover zero correction, monotonic confidence reduction, local-range normalization, bounded output and non-finite inputs.

This is a colour-space mismatch heuristic. It can reduce accumulation when history has to be pulled substantially into the current neighbourhood, but it cannot identify an in-bounds disocclusion whose old and new colours happen to overlap. It is not a substitute for depth or motion vectors, and it may suppress legitimate thin-cloud history at sharp transitions. Visual evaluation against the M4.1 camera-motion matrix remains mandatory before claiming ghosting reduction or tuning the thresholds.


## 22. M4.3 adaptive sampling and quality-control audit

The cloud shader currently uses several bounded adaptive mechanisms:

- The configured ray-step count is floored at 20; the loop has a hard upper bound of 128 iterations. The normal UI range is 24–112, with software rendering capped at 36.
- The base step is derived from the smaller of ray-march distance and a framing-specific maximum chord (11 scene units in Snowglobe, 52 in Open Sky), divided by the configured step count.
- After more than three consecutive near-empty density samples, the marcher doubles the step length and skips expensive detail sampling. If a coarse step lands in cloud density, it backs up by 0.75 base steps and re-evaluates with detail enabled.
- Marching terminates when transmittance falls below 0.015.
- Dynamic resolution uses the measured wall-frame interval, not GPU timer queries. It evaluates after the rolling frame accumulator reaches roughly 0.35 seconds, with at least 1.2 seconds between scale adjustments. Above 20.5 ms it reduces the dynamic multiplier by 0.08; below 13.0 ms it raises it by 0.05. The multiplier is bounded to 0.65–1.0.
- Software rendering is capped at 0.42 of requested resolution and bypasses dynamic-resolution adjustment. Render-target size changes reset temporal history.

The wall-frame interval includes CPU scheduling and GPU completion effects and must not be represented as isolated GPU pass time. There are no GPU timestamp queries, per-pass CPU timings or memory-accounting measurements in the current diagnostics. Consequently, the present evidence cannot identify whether ray marching, shadow/light sampling, temporal reconstruction, compositing or CPU submission is the dominant bottleneck.

No ray-step increase or new sample-allocation heuristic is justified before the M0 runtime baseline records reproducible CPU and GPU timings on the representative scenes. The existing empty-space skip and transmittance termination are source-audited but have not yet been profiled against a fixed-quality baseline. Dynamic-resolution hysteresis is documented; its stability and perceptual impact still require runtime measurement.


## 23. M3.1 artistic morphology refinement

The cloud shader now gives the six morphology profiles more distinct vertical envelopes and procedural structure while reusing the existing weather map, shape noise, detail noise and uniforms:

- Cumulus retains its buoyant dome profile and receives a restrained crown-fullness modulation.
- Cumulonimbus retains its broad storm trunk and separate anvil envelope.
- Cirrus uses a thinner, tapered high-level profile. Its procedural coordinates are stretched along the current shear direction rather than along a fixed world axis, so filament orientation responds to the configured shear.
- Altocumulus uses a shallower mid-level band and two interacting wave frequencies rather than one repeated sinusoidal stripe.
- Stratus uses a broad, shallow sheet with subtle vertical lamination.
- Stratocumulus keeps a low, deeper body and gains longer cloud-street structure with slower cross-street variation.

The changes are deliberately restrained: they alter the shape field before density integration and add no texture reads, render passes or new simulation state. The existing six profile data definitions and per-morphology cellular scale remain authoritative. These are artistic procedural forms, not a physical cloud microstructure model.

Automated CI can validate TypeScript/build integrity but cannot establish that the resulting silhouettes are beautiful or correctly proportioned. Representative fixed-camera visual review remains required, especially for cirrus orientation and the relative strength of stratus/stratocumulus layering.


## 24. Cumulonimbus anvil silhouette refinement

Cumulonimbus now applies a height-dependent lateral expansion to the shared morphology coordinate used by both low-frequency shape noise and high-frequency detail. Expansion rises through the upper cloud body using the existing anvil factor and height fraction, reaching at most a 32% reduction in horizontal noise-coordinate scale. This broadens the upper cloud structure without adding texture reads or a separate cloud layer, and keeps coarse shape and fine erosion aligned.

The change is deliberately tied to the existing anvil profile and preset parameter; other morphologies are unaffected. It is a procedural silhouette treatment, not a simulated spreading outflow. Visual review is still needed to judge whether the overhang is too broad or too weak at the shipped cumulonimbus presets.
