# Hierarchical procedural world generation

## Status

The first deterministic world-generation core now contains three independently testable pieces:
1. Seeded multi-octave fractal Brownian fields, ridged multifractals and domain warping.
2. A continuous terrain/ecology field with biome-specific relief, slope, moisture, drainage, temperature and substrate estimates.
3. Weighted Wave Function Collapse (WFC) for habitat tiles, with environmental candidate filtering, minimum-entropy selection, adjacency propagation and deterministic contradiction restarts.

This is a foundational module, not yet the renderer's authoritative terrain source. The existing snowglobe terrain shader and CPU terrain mirror remain in place pending the next integration milestone. Do not treat the new terrain field as visually active until CPU/GPU parity and renderer acceptance are complete.

## Design

### Fractal synthesis

The continuous field combines broad and medium fBm, fine detail, ridged multifractals and two-channel domain warping. Alpine and tropical/subtropical profiles have different relief amplitudes and basin character. All noise is derived from a world seed and domain-separated integer salts, so changing one subsystem need not perturb another.

This is deliberately not plain fBm. Ridged signals create crest-like structures; domain warping bends otherwise isotropic noise; the scale amplitudes differ by biome.

### Environmental fields

Each terrain sample exposes normalised elevation, slope, moisture, drainage and temperature, plus a coarse substrate class. These are suitability fields, not a complete physical hydrology or climate simulation. In particular, the current drainage value is a slope/moisture proxy, not a flow-accumulation solution. A priority-flood depression fill and D8/D-infinity flow accumulation are required before river networks are considered hydrologically authoritative.

### Wave Function Collapse

WFC resolves discrete habitat composition after environmental filtering. Each cell begins with candidate habitats selected from its continuous environmental values. Weighted minimum-entropy selection collapses a state; adjacency constraints propagate the choice. Contradictions trigger deterministic restarts.

The current tile grammar is intentionally small and coarse. It proves the constraint solver and deterministic workflow, not a complete botanical adjacency ontology. Future refinement should introduce hierarchical parent/child tiles, directional edge signatures, rotations, boundary conditions and backtracking rather than endlessly enlarging one flat tile set.

## Next integration stages

1. Replace the hand-sculpted terrain function with a shared seeded field, preserving CPU/GPU equivalence. Prefer a generated height/field texture or generated mesh as the single source of truth over maintaining two independently evolving noise implementations.
2. Add priority-flood depression resolution and flow accumulation; derive channels, wetlands, riparian corridors and soil moisture from drainage.
3. Make flora placement consume the same terrain and habitat fields. Species selection should be constrained by climate, substrate, moisture, slope, light and neighbouring community states.
4. Add hierarchical WFC: macro biome/landform tiles, meso habitat mosaics, then local substrate and flora assemblages.
5. Add visual debug layers for octave bands, domain warp, ridges, slope, drainage, moisture, candidate entropy, collapsed habitat and contradiction/restart counts.

## Invariants

- Same seed, parameters and generator version produce identical fields and WFC assignments.
- Independent subsystem salts prevent flora detail changes from perturbing macro terrain.
- Environmental suitability is applied before WFC; adjacency compatibility cannot override basic physical impossibility.
- WFC must return a complete, adjacency-valid assignment or fail explicitly. It must never silently emit unresolved cells.
- Renderer integration is not complete until the GPU terrain, CPU placement terrain, terrain depth proxy and normal computation consume the same generated field.
