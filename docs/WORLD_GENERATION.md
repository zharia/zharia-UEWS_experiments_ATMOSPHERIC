# Hierarchical procedural world generation

## Implemented core

- Seeded multi-octave fBm, ridged multifractals and two-channel domain warping.
- Hierarchical geomorphology: continental-scale elevation fields, linked alpine uplift belts and massifs, tropical/subtropical plateau systems and escarpments, intermontane/depositional basins, valley incision, secondary ridges and fine surface relief.
- Biome-specific relief amplitudes and terrain response; the renderer's vertical relief scale is increased to make major landforms legible.
- Biome-specific continuous elevation, slope, moisture, drainage, temperature and substrate estimates.
- Weighted habitat WFC with environmental candidate filtering, minimum-entropy selection, adjacency propagation and deterministic contradiction restarts.
- Priority-Flood depression filling, deterministic D8 downstream routing and upslope contributing-area accumulation.

## Hydrology

`deriveHydrology` accepts a rectangular elevation grid. Its boundary is treated as an open hydrological boundary. Priority-Flood fills interior depressions to their lowest spill elevation while retaining a parent pointer toward the outlet. Reverse flood order accumulates contributing area along this acyclic drainage tree, including across flats. A configurable accumulation threshold marks candidate river cells.

The terrain generator now provides a coherent landform hierarchy, but hydrology is not yet a true erosion solver: drainage is derived after the heightfield is generated. River incision, sediment transport, hillslope diffusion, glacial carving and long-term uplift are not yet coupled back into terrain elevation. This is a first raster hydrology model, not a full geomorphological simulation. D8 routing can create directional bias; D-infinity or multiple-flow-direction routing should be evaluated before high-fidelity river morphology. The current moisture field remains a climate/topographic suitability proxy until it consumes flow accumulation and distance-to-channel fields.

## Integration boundary

The generated terrain field is authoritative in the snowglobe renderer: GPU ray intersection, CPU flora placement, depth proxy and normals share the same materialised heightfield.

## Invariants

- Same seed, parameters and generator version produce identical fields and WFC assignments.
- Hydrology is deterministic; every interior cell has a downstream parent and all flow reaches an open boundary.
- Total contributing area at all boundary outlets equals the number of grid cells.
- Environmental suitability is applied before WFC; adjacency compatibility cannot override physical constraints.
- Contradictions fail explicitly; unresolved cells are never silently emitted.


## Renderer integration

The snowglobe now materialises one `GeneratedTerrainField` per seed and biome.
Its Float32 height array is the source of truth for CPU flora placement and
orientation, the terrain depth-proxy mesh, and GPU terrain ray intersection.
The shader maps world coordinates to texel centres before linear sampling so
its filtering convention matches the CPU bilinear sampler. Terrain normals are
derived from finite differences over that same sampler.

Changing either the seed or the flora biome disposes the previous height
texture, rebuilds the depth proxy, updates the raymarch uniform, and regenerates
flora against the replacement field. The former analytic alpine terrain
equation remains only as a legacy fallback for callers that do not supply a
generated field; it is no longer used by the snowglobe renderer path.


## WFC-to-flora ecological coupling

The renderer constructs a deterministic 19x19 habitat patch at 0.55 world-unit
cell spacing (covering +/-4.95 around the origin) from the same seed and biome
as the terrain field. Flora candidates are generated against the shared
heightfield, then filtered by their species' admissible WFC habitats. Forest
trees establish in forest/woodland (with selected riparian tolerance); reeds
require wetland/riparian; cryptogams, grasses and understory species have
distinct substrate and moisture-zone tolerances. Water and rock cells no
longer receive arbitrary vascular canopy species.

The exported world-space habitat lookup performs a deterministic nearest-cell
query and returns null outside the WFC footprint. The 0.55-unit WFC cell is
deliberately coarser than the 257x257 terrain field: it controls ecological
patch structure, while the heightfield retains fine continuous relief. This
is a first ecological constraint pass, not a species-population model:
competition, succession, dispersal, soil chemistry and seasonal phenology
remain separate future processes.


## Terrain diversity and current limits

The heightfield is no longer a low-amplitude fBm surface with a positive ridge overlay. It combines broad continental structure with biome-specific uplift and depositional forms. Alpine terrain emphasises linked massifs, ridge crests, intermontane basins and valley cuts. Tropical/subtropical terrain emphasises broad lowlands, elevated plateaux, dissected margins, isolated uplands and weathered basins. Regional fields are domain-warped and seed-derived rather than placed at fixed coordinates.

The materialised heightfield remains the single CPU/GPU source of truth. Its vertical relief multiplier is now 4.4 (previously 2.1). Acceptance tests sample the central terrain in both biomes and require both a 5th–95th percentile height spread above 0.55 world units and a total range above 1.0 unit; this prevents a statistically non-flat but visually negligible field from passing. Determinism and hydrology invariants remain independently tested.

Important distinction: this is procedural geomorphology, not yet a physically evolved landscape. The next fidelity step is to derive drainage on the same heightfield and feed flow accumulation, stream power, hillslope transport and sediment deposition back into a bounded erosion pass. The present WFC habitat raster remains an ecological classification layer; it must not be mistaken for a geological simulation.
