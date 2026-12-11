# Ultra Cinematic — experimental rendering preset

## Implemented in this candidate
- Fourth persisted setting, opt-in. Automatic, Smooth and High preserve their previous policies; Ultra uses the existing High world tier rather than passing an unknown quality through subsystem switches.
- Native framebuffer cap 2 DPR (1.25 minimum on low-DPR desktop); coarse-pointer cap 1.5; software uses High fallback and tablet flight retains its existing framebuffer cap.
- Directional sun shadow map 2048 instead of 1536 on capable native hardware; existing tablet flight and software budgets remain. Existing cadence and shader layout are unchanged.
- MacArthur reflection target 1536×768 instead of 768×384 on supported native views, with cached projection invalidation on resolution changes; no extra reflection pass schedule.
- Leafy 3D crown transition extends from 165–235 m to 205–300 m; ordinary far foliage horizon 1300 to 1550 m; existing instance allocations, source assets, physics, diagnostics and tablet-flight bounds remain.
- Existing PBR materials, traced sky choice, water, vehicle materials, geography and collisions are retained. No new 4K assets, screen-space AO, GI, full-river planar reflection, new vehicle materials or shoreline shader are claimed by this first increment.

## Before merge
Run npm run check, npm test, npm run build; check exact media inventory and package under 1024 MiB; confirm High pixel/geometry/material/collision parity and actual Ultra screenshots on matching viewpoints. Test hardware desktop and physical M1 iPad, including bridge approaches, Beach, Yacht Club, flight, water, active vehicle changes, graphics switching and recovery. Run the unchanged 90-second acceptance drivers, desktop p95 <=50 ms (preferred <=40 ms), zero >250 ms; target 60 FPS desktop and 30 FPS iPad Ultra separately. No release or deadline relaxation if these fail. Investigate existing GPU shader preparation and native stalls separately; this is not a proven performance fix. Future true 4K textures require an audited source asset inventory and memory/packaging budget; AO/GI and richer PBR/wet surface work need real render proof. No generated imagery substitutes for gameplay evidence.

## Second increment — source-level build repair and wet/painted surface detail
- Corrected the optional fourth reflection argument in the TypeScript declaration after the phone co-op build reported TS2554.
- Defer reflection target resizing until a visible, eligible bridge view.
- Native Ultra adds bounded material micro-relief, tighter existing paint/metal/graphite roughness, sharper nearby water normal/highlight response, and wet-band-specific limestone/riverbank roughness. Existing glazing, optical instruments, texture maps, geometry, collision, sky and pass cadence are retained. A renderer-local uniform is used across existing and deferred materials, with no tier-switch program invalidation or added texture lookup. High follows the original arithmetic branches; real pixel equivalence remains required.
- Surface inventory: current world-refresh color maps are 1024² and detail maps 512² (existing provenance tests). The original source images inspected are 2048², not 4K. Do not upscale and describe them as genuine 4K. New licensed 4K assets, measured texture-memory budget, higher-quality sky sampling, AO/GI and full-river reflections remain future work.
