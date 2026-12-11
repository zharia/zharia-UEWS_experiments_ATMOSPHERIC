# Hierarchical procedural world generation

## Implemented core

- Seeded multi-octave fBm, ridged multifractals and two-channel domain warping.
- Biome-specific continuous elevation, slope, moisture, drainage, temperature and substrate estimates.
- Weighted habitat WFC with environmental candidate filtering, minimum-entropy selection, adjacency propagation and deterministic contradiction restarts.
- Priority-Flood depression filling, deterministic D8 downstream routing and upslope contributing-area accumulation.

## Hydrology

`deriveHydrology` accepts a rectangular elevation grid. Its boundary is treated as an open hydrological boundary. Priority-Flood fills interior depressions to their lowest spill elevation while retaining a parent pointer toward the outlet. Reverse flood order accumulates contributing area along this acyclic drainage tree, including across flats. A configurable accumulation threshold marks candidate river cells.

This is a first raster hydrology model, not a full geomorphological simulation. D8 routing can create directional bias; D-infinity or multiple-flow-direction routing should be evaluated before high-fidelity river morphology. The current moisture field remains a climate/topographic suitability proxy until it consumes flow accumulation and distance-to-channel fields.

## Integration boundary

The new generator is not yet the renderer's authoritative terrain source. The existing terrain shader and CPU mirror remain active until replaced together. GPU terrain intersection, CPU flora placement, depth proxy and surface normals must consume one generated heightfield or mathematically identical seeded field before the new terrain is enabled in the scene.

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
