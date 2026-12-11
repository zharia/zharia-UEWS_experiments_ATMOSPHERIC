# Snowglobe Environmental Backdrop

## Purpose

Introduce a restrained, slowly evolving environmental world outside the Snowglobe Diorama. The snow globe remains the visual subject; the surrounding environment provides depth, scale, atmosphere and a changing sense of place without competing with the globe's glass silhouette, internal weather, terrain or flora.

This is a Snowglobe-framing feature only. It must not change Open Sky framing, the weather model, the globe's internal terrain, precipitation, cloud simulation or the existing glass/plinth treatment.

## Existing renderer contract

The current renderer composites the Snowglobe Diorama in `src/engine/shaders/composite.glsl.ts`. In the `uWorldFraming == 0` branch, rays that miss the globe and plinth receive a dark architectural studio backdrop and floor pool. Rays that intersect the globe receive the existing internal sky radiance, terrain, flora, volumetric clouds and glass treatment.

Replace only the exterior studio backdrop treatment with a procedural environmental backdrop. Preserve the existing globe/plinth intersection and compositing order. Do not put the exterior landscape inside the globe or let its geometry, clouds or lighting leak across the glass boundary.

## Environmental art direction

The environment is a jewel-box setting: an evocative world beyond the glass that makes the viewer want to look into the snow globe. This is an authored piece of visual art, not a meteorological demonstration. The environment is a distant, low-contrast enclosure around the snow globe, not a second diorama and not a conventional photographic skybox.

The governing hierarchy is deliberate: the globe is the jewel; the surrounding world is its atmosphere and stage. Every environment needs a distinct emotional identity, a considered silhouette rhythm, a restrained palette, spatial depth and negative space. Painterly gradients, softened layered silhouettes, translucent mist and delicate illumination are preferred to literal physical realism or noisy terrain detail. The four profiles are compositional starting points, not scientific geographic models.

### Emotional and compositional identities

- **Alpine Escarpment — immense and contemplative.** Monumental overlapping massifs, a few memorable summits, cool blue-ice dusk and luminous mist pooled in the valleys. The scale should feel quiet and inexhaustible, not like a miniature duplicate of the globe's interior.
- **Fjord Reach — mysterious and ancient.** Tall dark headlands frame open corridors of distant water and pearl-grey air. The composition should imply depth beyond what is shown; avoid a continuous cliff wall.
- **Highveld Mesa — expansive and quietly warm.** Broad tablelands, long open intervals and muted late light in ochre, mauve and dusty blue. Warmth should be atmospheric, not saturated desert orange.
- **Basalt Spires — otherworldly.** Sparse, irregular vertical monuments emerge from mineral-violet haze, with generous dark intervals that give each formation presence.

The silhouette construction should reinforce those identities rather than reuse one generic ridge with different colours: Alpine uses a few asymmetric, overlapping crowns; Fjord uses sheer, separated headland masses and open gaps; Highveld uses broad, flat-topped tablelands with broken rims; Basalt uses narrow needles with visible lower buttresses and long intervals of empty sky. Depth is reinforced with restrained light washes just above selected skyline contours and a broken, low-frequency valley-mist pocket between the distant and middle bands. These accents should read as reflected atmospheric light, never as luminous outlines; the mist must remain translucent enough to preserve the landform silhouettes. A subdued foreground shoulder frames the outer panorama quarters while preserving open negative space through the centre; its silhouette is darker than the middle band and receives only a faint, directionally weighted light wash. This framing should suggest looking through a distant landscape toward the globe, not form a literal vignette or symmetrical arch.

Transitions should feel like one world dissolving and another being revealed through veils of atmosphere. Use a spatially varying reveal so portions of the incoming vista emerge at slightly different moments through a restrained moving veil. Avoid whole-panorama crossfades, doubled ridgelines and obvious geometric morphing. The veil belongs at the transition boundary and must recede fully once the new environment is established.

Use a small curated set of procedural environmental profiles:

1. **Alpine Escarpment** — layered distant mountain ranges, broken ridgelines, broad atmospheric valleys and sparse cloud banks. This is the cool, familiar baseline, but should not duplicate the miniature alpine terrain inside the globe.
2. **Fjord Reach** — distant steep coastal cliffs, separated headlands and a low mist bank suggesting water beyond the globe.
3. **Highveld Mesa** — broad elevated plateaus, isolated flat-topped ridges and expansive warm atmospheric distance; avoid desert clichés and saturated orange.
4. **Basalt Spires** — occasional monumental, irregular vertical formations emerging through haze, with generous open intervals between formations.

Each profile should have:
- a continuous sky/atmosphere field with its own broad cloud language: high cirrus over the Alpine ranges, broken low maritime banks in the Fjord, scattered elevated shelves over the Highveld, and sparse high wisps above the Basalt formations;
- cloud forms built from low-frequency angular fields, translucent enough that the underlying sky palette remains visible; they drift slowly by a few degrees over a full environment dwell, enough to keep the sky alive during extended viewing without resembling a second volumetric weather simulation;
-
- at least two distinguishable distant depth bands;
- an irregular, discontinuous horizon silhouette;
- atmospheric perspective that reduces contrast and detail with distance;
- restrained palette and luminance;
- substantial negative space around the globe.

Horizon disruption is compositional, not chaotic: use a rhythm of open intervals, interrupted by ridges, isolated formations and partially obscuring cloud/mist banks. Avoid a continuous wall of mountains, a uniform circular skyline, obvious cubemap seams, or a hard boundary between sky and terrain. The lower contour itself must also vary: avoid a level baseline beneath otherwise irregular peaks. Broad landform undulation, finer erosion and sparse low atmospheric veils should let portions of the skyline dissolve into distance, while retaining enough dark mass to keep the vista legible.

## Visual hierarchy

The globe is always dominant:
- Keep the backdrop darker and lower-contrast than the globe's principal illuminated features.
- Do not apply a persistent milky atmospheric wash over the panorama. Keep horizon and zenith values deliberately dark; mist, vapour and transition veils are local accents with very low opacity. The environmental silhouettes and sky colour must remain plainly visible behind the globe at all times.
- Keep distant geometry lower in detail and restrained in chroma, but preserve clearly legible silhouettes and distinct depth bands at the intended camera framing. Atmospheric perspective may soften edges and shift colour; it must not blur the skybox into an indistinct wash or erase the identity of the environment.
- Do not place high-frequency detail, bright highlights, lightning, strong sun disks or saturated accents immediately behind the globe's central silhouette.
- Preserve the existing studio floor/contact pool as a subtle grounding cue unless visual acceptance demonstrates that it should be reduced.
- The environment must never obscure or modify the globe, glass rim, plinth, snowfall, clouds, terrain or flora.
- Background animation must be slower and lower-amplitude than the internal snow/weather motion.

## Temporal evolution and transitions

Cycle through the curated environments automatically and slowly. The transition must be a continuous, deterministic blend, not a hard scene switch or a rapid slideshow.

Initial tuning targets (subject to visual acceptance):
- Hold each environment for approximately 180–300 seconds.
- Blend to the next environment over approximately 30–45 seconds.
- Use smooth eased transitions and avoid oscillation at boundaries.
- Blend sky illumination, horizon silhouette, distant geometry and haze coherently. Do not crossfade complete rendered frames in a way that doubles the globe, glass or plinth.
- Maintain a stable transition phase across frame rates. Derive it from elapsed simulation time so pause/resume and deterministic replay remain coherent.
- Keep the sequence deterministic for a given seed/configuration; do not randomly choose a new environment every render or on component re-render.
- Provide a stable initial environment on application start and after snapshot restore.

Weather and time-of-day remain authoritative for the globe's internal atmosphere. The exterior environment responds gently to the same solar elevation: a restrained ambient lift in daylight, a more luminous horizon aureole near twilight, and a subdued night palette. It does not inherit storm intensity or dramatic cloud morphology in a way that competes with the globe.

## Rendering and implementation constraints

- Prefer a low-cost procedural shader implementation integrated into the existing composite pass, reusing existing noise functions and uniforms where practical.
- Do not add external textures, downloaded skyboxes, image assets, environment maps or a new simulation subsystem.
- Avoid a second volumetric ray marcher or a high-resolution 3D weather field.
- Avoid per-frame CPU geometry regeneration or allocations.
- If additional geometry is justified for parallax, keep it static/seeded and inexpensive; profile before adopting it.
- Keep all calculations bounded and deterministic.
- Preserve WebGL 2 / GLSL 3.00 ES compatibility.
- Reuse existing atmospheric lighting inputs; do not create a second sun/weather model.
- Any new uniforms or transition state must have explicit units, ranges and ownership.
- Ensure temporal reprojection does not create ghost trails when the backdrop changes. Either keep the background evolution compatible with the existing history assumptions or invalidate/reset history at appropriate transition boundaries without causing visible flicker.

## Acceptance criteria

### Visual
- Snowglobe remains the unmistakable focal point in every environment and throughout every transition.
- Each environment has an authored composition and a legible emotional identity; a technically distinct ridge function alone is insufficient.
- The backdrop reads as an evocative world beyond a jewel-like artefact, not as a scientific visualization or a procedural terrain demo.
- Transitions reveal the next environment through atmospheric veils and coherent silhouette/palette evolution rather than conspicuous mathematical interpolation.
- Visual acceptance requires inspection of actual renderer output at representative camera framing and through a complete transition; passing typecheck, tests or build is not artistic acceptance.
- At least three visually distinct environment profiles are recognisable without relying on labels.
- Each profile has layered depth and a disrupted horizon; none reads as a flat gradient or a photographic panorama.
- Transitions are slow, smooth and free of popping, seams, double silhouettes or visible crossfade ghosts.
- No external environment geometry or lighting contaminates the globe interior.
- The backdrop remains unobtrusive at both bright and dark times of day.

### Behaviour and determinism
- Environment selection and transition phase are stable for a fixed seed and simulation time.
- Pause/resume behaves consistently with the simulation clock.
- Snapshot restore produces a deterministic environment state.
- Switching to Open Sky disables the Snowglobe-only backdrop without affecting Open Sky rendering.
- Resize, camera movement and quality/dynamic-resolution changes do not break the horizon composition.

### Performance and verification
- Reuse the existing composite pass where feasible; no additional full-resolution render target or ray-march pass without measured justification.
- Compare frame time and dynamic-resolution behaviour against the pre-change Snowglobe baseline on the same hardware/browser.
- Add unit tests for environment cycle selection, transition progress/easing and deterministic boundary behaviour.
- Add browser visual checks or documented fixed-seed screenshots for each environment and at least one mid-transition state.
- Run typecheck, simulation tests and production build. A passing build alone is not visual acceptance.

## Explicit non-goals

- No change to the snow globe's internal alpine island or weather simulation.
- No animated wildlife, settlements, buildings, vehicles or foreground objects.
- No dramatic cinematic camera movement.
- No permanent UI controls or environment selector required for the first implementation.
- No high-frequency animated clouds or storms competing with the globe.
- No external image-based skyboxes.

### Interior atmospheric horizon

The sky rendered inside the snow globe must not resolve into a conspicuous blue horizontal band. Retain a blue zenith where it contributes to atmospheric depth, but selectively desaturate low-angle Rayleigh scattering into a restrained warm-neutral limb. This treatment applies only near the atmospheric horizon; it must not flatten the entire sky, bleach the landscape, or remove the existing day/twilight/night variation.
