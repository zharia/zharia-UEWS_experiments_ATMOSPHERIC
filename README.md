<div align="center">

# ATMOSPHERIC

### Real-Time GPU Volumetric Cloud, Weather & Procedural Ecosystem Simulation

[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-r187-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![WebGL 2](https://img.shields.io/badge/WebGL%202-GLSL%203.00%20ES-990000?style=for-the-badge&logo=webgl&logoColor=white)](https://registry.khronos.org/webgl/specs/latest/2.0/)
[![React 19](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Zero External Assets](https://img.shields.io/badge/Assets-100%25%20Procedural-10B981?style=for-the-badge)](#why-this-project-is-unique--innovative)

*Sculpt living skies, summon supercell storms, and explore a self-contained alpine ecosystem—generated mathematically in real time inside your browser.*

<br />

<img src="docs/images/Screenshot_2026-12-01_18-33-51.png" alt="ATMOSPHERIC Snowglobe Diorama showing volumetric cumulus clouds, bump-mapped snow-capped alpine peaks, and multi-strata procedural flora" width="100%" />

<sub><em>Snowglobe Diorama — Volumetric cumulus cloud bank drifting behind bump-mapped alpine peaks and a multi-strata procedural forest on a stepped meteorological plinth.</em></sub>

</div>

---

## Experience Atmospheric *(In Plain Language)*

Imagine holding a living, breathing alpine world inside a crystal snowglobe—or stepping straight out onto an endless ocean horizon. **ATMOSPHERIC** is an interactive 3D sky, weather, and nature studio designed for visual wonder rather than dry weather charts.

- **Real, Sculptural Clouds:** Instead of flat painted backdrops or drifting puffs, clouds are carved out of real 3D atmospheric mist. Sunlight pours through their silver-lined edges, deep storm bellies darken overhead, and shifting cloud shadows glide across the mountains and fjord below.
- **Living Weather & Dynamic Skies:** Dial the clock from crisp sunrise to amber golden hour, twilight crimson, or starlit midnight. Summon coastal mist, wispy high-altitude ice ribbons, or towering thunderheads complete with falling rain shafts, evaporating virga curtains, frost-triggering cold snaps (turning rain into swirling snow), and branching lightning bolts that light up surrounding clouds from the inside out.
- **A Living Mountain Ecosystem:** Beneath the glass dome sits a rugged, sculpted alpine island where granite crags catch the sun and forests respond to the climate. Birches, oaks, spruces, pines, ferns, flowering shrubs, and shoreline reeds bend in the wind, glisten when wet, dust with frost in freezing air, and flash beneath thunderbolts.
- **Total Creative Control:** Switch seamlessly between a **Snowglobe Diorama** and an **Open Sky** planetary horizon, orbit or fly freely through the clouds, lock to **Meteorological Mode** (where temperature, humidity, pressure and wind drive bounded, research-informed visual heuristics) or **Artistic Mode** (for iridescent generative sky sculptures), and save or share exact deterministic moments via JSON snapshots or PNG frames.

<p align="center">
  <img src="docs/images/Screenshot_2026-12-01_18-36-50.png" alt="ATMOSPHERIC Coastal Stratus morning preset with volumetric valley mist, encapsulated rainfall streaks, and frost-dusted mountain ridges" width="92%" />
  <br />
  <sub><em>Coastal Stratus &amp; Mist (07:23 · 12°C) — Morning solar scatter, encapsulated rainfall streaks, valley mist wrapping the alpine slopes, and wind-swaying conifers.</em></sub>
</p>

---

## Why This Project Is Unique & Innovative

Most browser 3D weather demos rely on pre-baked textures, static skyboxes, or billboarded sprite clouds. **ATMOSPHERIC** takes a fundamentally different path: **zero external 3D models, zero downloaded textures, and zero backend computation.** Every mountain fracture, botanical branch, cloud eddy, and blue-noise dither pattern is synthesized deterministically in TypeScript and GLSL 3.00 ES from a single integer seed.

1. **Volumetric Cloud Ray-Marching Inside a Dual-Framing Glass Diorama**
   Seamless switching between a bounded crystalline **Snowglobe** (complete with stepped anodized-and-brass meteorological plinth, studio lighting pool, Fresnel glass refraction rim, and encapsulated precipitation) and an **Open Sky** curved planetary shell (`EARTH_RADIUS = 6371 km` analytical ray-sphere intersection).
2. **Depth-Synchronized Cloud & Flora Interaction**
   Unlike typical post-process cloud shaders that draw over scene geometry naively, the volumetric ray-marcher reads the hardware `DepthTexture` from the 3D flora pass so low-lying clouds and valley mist physically wrap behind and around mountain ridges and tree canopies.
3. **Five Distinct Botanical Algorithms Working Together**
   Rather than repeating generic cones or spheres, each plant species is grown via classical mathematical morphology (Space Colonization, Murray's Pipe Model, stochastic L-systems, golden-angle spiral phyllotaxis, and Bezier splines) and distributed across elevation, slope, and soil moisture biomes using Bridson's fast Poisson-Disc sampling.
4. **Triplanar Surface-Gradient Mountain Bump Mapping**
   Steep alpine cliffs receive 3D ridged multifractal granite fractures, warped geological strata veins, cavity occlusion, and wind-carved snow sastrugi via tangent-plane gradient projection—eliminating UV stretching on sheer rock faces.
5. **Meteorological Coherence Separated from Artistic Sculpture**
   A dedicated atmospheric evaluator couples normalized weather controls to bounded visual heuristics for cloud base, convection, wind shear, lifecycle waves (*Forming → Growing → Mature → Decaying → Dissipating*), virga appearance and deterministic storm flashes. The cloud-base estimate uses a Magnus dewpoint approximation and a bounded LCL-inspired rule of thumb based on temperature and relative humidity; it is not a full thermodynamic parcel-ascent calculation. Artistic Mode remains intentionally unconstrained.

---

## Snowglobe Environmental Backdrop

The Snowglobe Diorama's exterior environment is being extended with restrained, procedural landscapes and a slowly evolving horizon. The globe remains the focal point while distant Alpine Escarpment, Fjord Reach, Highveld Mesa and Basalt Spires environments provide atmospheric depth and subtle variation. See the [Snowglobe Environmental Backdrop design contract](docs/SNOWGLOBE_ENVIRONMENTAL_BACKDROP.md) and [implementation issue #2](https://github.com/zharia/zharia-UEWS_experiments_ATMOSPHERIC/issues/2).

---

## Algorithm & Research Reference

The implementation's academic and algorithmic foundations, source-code mappings, fidelity notes, and scientific limitations are catalogued in **[Algorithm and Research Reference Catalogue](docs/ALGORITHM_AND_RESEARCH_CATALOGUE.md)**. This is the development reference for established methods and their adaptations; it distinguishes implemented algorithms from visual heuristics and future research directions.

The implementation roadmap for adopting selected research-informed improvements while preserving the real-time procedural architecture is documented in **[Real-Time Atmospheric Systems Workstream](docs/REAL_TIME_ATMOSPHERE_WORKSTREAM.md)**. It is subdivided into milestones and implementation sprints with dependencies, acceptance criteria, numerical/visual verification and performance gates.

---

## Technical Deep Dive

### Multi-Pass WebGL 2 Rendering Pipeline

Orchestrated by `CloudRenderer.ts`, every frame executes a four-stage GPU pipeline using `HalfFloatType` render targets (with automatic `UnsignedByteType` fallback) and zero per-frame JS heap allocations:

```text
  ┌─────────────────────────────────────────────────────────────────────────┐
  │ Pass 0 · Full-Res 3D Procedural Flora + Terrain Depth Proxy             │
  │   → InstancedMesh batches + GLSL3 wind sway + hardware DepthTexture     │
  └───────────────────────────────────┬─────────────────────────────────────┘
                                      ▼
  ┌─────────────────────────────────────────────────────────────────────────┐
  │ Pass 1 · Scaled Volumetric Ray-Marcher (volumetricCloud.glsl.ts)        │
  │   → Adaptive step march + blue-noise golden-ratio temporal jitter       │
  │   → Clamped against globe terrain & flora DepthTexture                  │
  └───────────────────────────────────┬─────────────────────────────────────┘
                                      ▼
  ┌─────────────────────────────────────────────────────────────────────────┐
  │ Pass 2 · Temporal Reprojection (temporalReproject.glsl.ts)              │
  │   → Far-field camera reprojection + 3×3 AABB neighborhood clamping      │
  └───────────────────────────────────┬─────────────────────────────────────┘
                                      ▼
  ┌─────────────────────────────────────────────────────────────────────────┐
  │ Pass 3 · Full-Res Composite & Post-FX (composite.glsl.ts)               │
  │   → Rayleigh/Mie/Ozone sky, bump-mapped terrain & fjord sea, snowglobe  │
  │     glass rim, god-rays, lightning bolt, rain/snow, ACES Filmic, grain  │
  └─────────────────────────────────────────────────────────────────────────┘
```

### Procedural Noise & Volumetric Cloud Physics
- **3D Noise Volumes (`src/engine/noiseGenerator.ts`)**:
  - `64³` tileable **Perlin-Worley + multi-octave Worley FBM** `Data3DTexture` for primary cloud massing.
  - `32³` high-frequency **Worley + curl-noise** `Data3DTexture` for domain warping and filament erosion.
  - `64²` rank-equalized **Blue-Noise** `DataTexture` combined with golden-ratio frame indexing (`0.61803398875`) to break up ray-marching banding.
  - `256²` seamless macro **Weather Map** (`coverage`, `moisture`, `heightVar`, `flow`).
- **Light Transport (`volumetricCloud.glsl.ts`, `common.glsl.ts`)**:
  - **Dual-lobe Henyey–Greenstein** phase function (`g_back = -0.25`, configurable forward anisotropy) for pronounced silver linings.
  - **Beer–Powder** multi-scattering approximation paired with a 6-step directional shadow march and density-gradient shading.
  - **Volumetric Lightning**: 3D point-light attenuation + phase scattering inside the cloud volume (`uLightningPos`), synchronized with terrain/flora illumination and a branching bolt overlay.
  - **Six Cloud Morphologies**: Distinct vertical height profiles, shear tilts, and wave modulations for **Cumulus**, **Cumulonimbus** (with anvil spread), **Cirrus**, **Altocumulus**, **Stratus**, and **Stratocumulus**.

### Procedural Flora & Triplanar Terrain Detail
- **Flora Geometry (`src/engine/flora/floraGenerator.ts`)**:
  - **Birch & Montane Oak**: *Space Colonization Algorithm* (Runions et al., 2007) with 3D crown attractors, phototropism, and bottom-up *Murray's Pipe Model* ($r_p^{2.2} = \sum r_c^{2.2}$) trunk/branch tapering.
  - **Norway Spruce, Scots Pine & Timberline Krummholz**: Stochastic parametric *L-Systems* with golden-angle whorled phyllotaxis and wind-sheared growth.
  - **Giant Alpine Ferns**: Golden-angle spiral phyllotaxis ($137.508^\circ$) along logistic arching fronds with pinnate leaflet envelopes.
  - **Flowering Alpine Shrubs, Meadow Grass & Fjord Reeds**: Forked woody L-system stems with 3D star-petalled blossoms, quadratic Bezier grass blades, and cattail spikes.
- **Ecological Zonation (`src/engine/flora/ecosystemDistribution.ts`)**: Bridson's $O(N)$ Poisson-Disc sampling filters candidate sites by elevation, slope normal, and FBM moisture across four vertical strata.
- **Terrain Bump Mapping (`common.glsl.ts`, `composite.glsl.ts`)**: Evaluates 3D central-difference gradients of ridged multifractal rock noise, warped bedding strata, and 2D wind-sculpted snow sastrugi, projected onto the macro terrain tangent plane (`surfGrad = grad - macroN * dot(macroN, grad)`).

### Performance & Diagnostics
- **Dynamic Resolution Scaling** with hysteresis targeting 60 FPS on GPU hardware.
- **Software WebGL Detection** (`SwiftShader` / `llvmpipe` / `WARP`) using `fenceSync` `afterDraw` GPU-completion pacing so headless or CPU-rendered environments stay responsive without altering scene geometry.
- **WebGPU Readiness Probe** exposed in the Rendering diagnostics tab alongside live FPS, frame time, and scaled target dimensions.

---

## Getting Started

### Prerequisites
- **Node.js** (v18+ recommended)
- A modern browser with **WebGL 2** support

### Run Locally

```bash
npm install
npm run dev
```

Open **`http://localhost:3000`** in your browser.

### Build & Type-Check

```bash
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production Vite bundle -> dist/
npm run preview  # Preview production bundle locally
```

### GitHub Pages Deployment

This repository includes an automated GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) that type-checks, builds with the detected Pages base path (`VITE_BASE_PATH`), and publishes `dist/` directly as an interactive GitHub Page on every push to `main` (or manual dispatch):

1. Open your repository **Settings → Pages** on GitHub.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main` (or trigger **Deploy ATMOSPHERIC to GitHub Pages** from the **Actions** tab).

---

## Controls & Shortcuts

| Input / Shortcut | Action |
| :--- | :--- |
| **Left Drag** | Orbit around the snowglobe/sky (or look around in **Free Fly** mode) |
| **Scroll Wheel** | Zoom radius (Orbit) or dolly forward/backward (Free Fly) |
| **`W` `A` `S` `D` / Arrows** | Fly horizontally (`Q` / `E` for altitude, `Shift` for boost) in **Free Fly** mode |
| **`Space`** | Pause / Resume atmospheric simulation |
| **`L`** | Trigger a manual volumetric lightning strike |
| **`H`** | Toggle **Cinema Mode** (hide/show HUD and bottom dock) |
| **`F`** | Toggle fullscreen |

Explore the collapsible 4-tab bottom dock for **Scene & Time** (8 weather presets, 6 cloud morphologies, 6 time-of-day presets, 5 damped camera modes, Snowglobe vs. Open Sky framing), **Atmosphere** (temperature, humidity, pressure, wind, shear, instability, updrafts, turbulence, rain, fog), **Cloud Sculpture** (density, coverage, altitude, thickness, erosion, curl warp, anvil, wispiness, iridescence), and **Rendering** (quality profiles, ray-march steps, octaves, anisotropy, exposure, PRNG seed).

---

## Project Structure

```text
src/
├── simulation/
│   ├── AtmosphericModel.ts          # Artistic solar curve, cloud-base heuristic, convection, lifecycle & lightning state
│   ├── presets.ts                   # Weather, morphology, time-of-day & quality profiles
│   └── prng.ts                      # Deterministic mulberry32 & hash utilities
├── engine/
│   ├── CloudRenderer.ts             # Multi-pass WebGL 2 renderer, cameras & dynamic scaling
│   ├── noiseGenerator.ts            # 3D Perlin-Worley, 3D Worley/curl, blue-noise & weather maps
│   ├── flora/
│   │   ├── floraGenerator.ts        # Space Colonization, L-Systems, Phyllotaxis & Bezier flora
│   │   ├── ecosystemDistribution.ts # Bridson Poisson-Disc biome placement & InstancedMesh setup
│   │   └── terrainHeight.ts         # CPU mirror of globe terrain heightfield & depth-proxy mesh
│   └── shaders/
│       ├── common.glsl.ts           # Ray-sphere/terrain math, 3D ridged noise & Rayleigh/Mie sky
│       ├── volumetricCloud.glsl.ts  # GPU volumetric cloud, rain-shaft & valley-mist ray-marcher
│       ├── temporalReproject.glsl.ts# 3×3 AABB variance-clamped temporal reprojection
│       ├── flora.glsl.ts            # Wind sway, cloud shadows, subsurface translucency & frost
│       └── composite.glsl.ts        # Bump-mapped terrain, fjord sea, snowglobe glass, god-rays & ACES
└── components/
    ├── ControlDock.tsx              # Collapsible 4-tab bottom control dock
    ├── TopHudBar.tsx                # Minimal readout & viewport actions (Cinema, PNG, JSON, Lightning)
    └── SceneStorageModal.tsx        # Deterministic seed/camera/config JSON import & export
```

---

## Known Limitations

- **Single Volumetric Cloud Deck:** Evaluates one unified cloud shell whose vertical profile adapts across the six morphologies rather than ray-marching multiple independent overlapping cloud layers simultaneously.
- **Snowglobe-Scoped 3D Flora:** The multi-strata procedural botanical ecosystem is built for the Snowglobe alpine island; switching to **Open Sky** transitions to procedural oceanic islands with bump-mapped ridges and cloud shadows.
- **Simplified Atmospheric Model:** Prioritizes physical coherence, visual responsiveness, and real-time frame rates over full Navier–Stokes numerical weather prediction (NWP).
- **WebGL 2 Execution Baseline:** Volumetric ray marching runs in GLSL 3.00 ES on WebGL 2 everywhere; `navigator.gpu` is probed for adapter diagnostics without a duplicate WGSL compute pipeline.
- **Screen-Space Crepuscular Rays:** God-rays use radial screen-space transmittance marching toward the projected sun rather than full 3D froxel light shafts.
