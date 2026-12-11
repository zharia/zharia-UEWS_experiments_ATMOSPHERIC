# Tropical and Subtropical Flora Biome

## Scope

The flora selector now chooses between two distinct procedural ecosystems:

- **Alpine baseline** retains the existing birch, oak, spruce, pine, krummholz, fern, shrub, reed, grass, moss, lichen and alpine-rosette system, now supplemented by prostrate dwarf-willow and bilberry shrubs.
- **Tropical/subtropical lowlands** instantiates a separate canopy and understory assemblage: Ficus-like evergreen broadleaf trees, palms, tree ferns, upright bird-of-paradise paddles, banana pseudostem clumps, Monstera-like fenestrated climbers, Alocasia-like sagittate leaves, Croton-like patterned foliage and tropical ferns.

This is a procedural visual study, not a taxonomic reconstruction of a particular reserve. Species labels identify architectural analogues; they should not be interpreted as claims that every generated specimen is a botanically exact species.

## Geometry

Tropical laminae are generated as curved, UV-mapped meshes with a longitudinal midrib cue, broad-scale camber and specimen-level variation. Monstera-like leaves contain actual mesh apertures rather than painted dark marks. Ficus-like trees use a branched woody scaffold with elliptic leaves; palms use a single trunk and radial fronds; Alocasia-like leaves have a sagittate envelope; Croton-like leaves use narrower laminae with irregular pigment banding; tropical ferns use radial fronds and paired pinnae.

Geometry prototypes are seeded and generated only for the selected biome. The inactive biome's prototypes are not created, placed or submitted for drawing. Switching the selector rebuilds the flora batches, not the weather or cloud simulation.

## Ecological placement

The tropical profile uses separate canopy and understory sampling passes. Canopy Ficus/palm placement is filtered by terrain slope, elevation and moisture. Monstera, Alocasia, Croton and tropical fern placement is a denser, moisture-gated understory pass. This gives the two strata different spatial densities and habitat constraints instead of uniform scattering.

The current snowglobe terrain remains the shared substrate. Consequently, the tropical profile is a botanical/visual study on the existing terrain, not a complete tropical climate or terrain conversion. A future biome milestone should add suitable warm, humid climate presets and tropical terrain/hydrology rather than implying that the current alpine snowfield is ecologically compatible.

## Pigment and surface interpretation

Tropical foliage geometry exports its leaf laminae and fronds as the deciduous-foliage semantic material class so that the existing flora material buffer and outline/post-processing pipeline treat leaves as foliage rather than bark. Woody scaffolds remain bark. Each placement carries a heuristic light-exposure factor: canopy Ficus and palms are assigned higher exposure; Monstera, Alocasia and ferns lower exposure; Croton intermediate/high exposure. The shader uses this to shift mature chlorophyll greens between sun- and shade-acclimated tendencies and to modulate leaf sheen. Vertex pigment variation is spatially attached to the specimen and leaf surface. The tropical shader study supplies juvenile anthocyanin/copper transitions, carotenoid transition bands, irregular variegation and stronger cuticular sheen.

These are artistic, literature-informed tendencies, not fixed universal rules. Juvenile red flush varies by species and developmental stage; sun/shade acclimation and wax/trichome optics require more explicit per-organ data before they can be called physiologically modelled.

## Known limitations

- The six tropical architectural groups are stylised procedural analogues, not full botanical taxonomies.
- Current tropical understory and canopy placement are terrain-moisture and light-exposure heuristics; there is no simulated canopy light field, ray-traced shading/competition model or photosynthetic acclimation model.
- The shared alpine terrain/climate remains in place.
- Palm pinnae and fern pinnae are currently simplified tubular elements; future work should replace these with thin leaflets and frond-specific rachis geometry.
- Pigment state is not yet a time-evolving phenology model. Juvenile flush is a specimen-coherent shader treatment, not a simulated leaf-age distribution. Sun/shade response is a per-stratum exposure heuristic, not a physiological photosynthesis model.
- Structural colour, wax crystal microgeometry, trichome scattering and measured reflectance spectra are not yet implemented.

## Acceptance criteria

1. Alpine remains the default and retains its existing species placement and scale.
2. Tropical selection produces only tropical species batches; alpine species prototypes are not instantiated.
3. Tropical selection contains both a sparse canopy stratum and denser moisture-gated understory.
4. Monstera apertures are geometric openings.
5. Tropical leaf laminae carry the foliage semantic material ID, while woody trunks remain in the bark class.
6. Changing biome replaces only flora batches; it does not regenerate weather/cloud textures or add per-frame flora CPU work.
7. Typecheck, simulation tests, browser acceptance tests and production build pass.


## Diversity and outline refinement

The specimen catalogue now includes three additional tropical growth forms:
banana-like pseudostem clumps with broad paddle laminae, upright bird-of-paradise
paddles, and caudex-bearing tree ferns. The alpine assemblage gains prostrate
dwarf willow and bilberry forms, including visible berry structures. Each is
generated as a separate species prototype family with seeded specimen variants.

The illustrated finish has been restrained: default botanical ink strength is
reduced from 0.90 to 0.36, default sampling width from 1.8 px to 1.0 px, and
internal organ-boundary ink is weakened. The outline toggle and sliders remain
available for stronger stylisation when desired.
