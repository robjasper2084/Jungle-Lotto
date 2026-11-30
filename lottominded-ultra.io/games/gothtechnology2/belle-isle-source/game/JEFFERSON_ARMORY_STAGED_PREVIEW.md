# Jefferson corridor staging: actual game Armory integration

The default build renders a procedural Detroit Naval Armory façade with stacked windows and masonry bands. It uses the footprint and shell height already in the game and shares the existing building materials and meshes.

The separate **opt-in visual-only study** uses the verified [187-building game-map crosswalk](https://github.com/robjasper2084/Jungle-Lotto/pull/214). Its GLB is packaged only for staging.

## Actual verified disposition

- 187 City footprints from the bounded 2026-11-24 study
- 75 unique one-to-one candidate matches: 20 park map, 55 district map
- 84 without an overlapping existing game building candidate
- 28 with overlapping candidates below 0.80 intersection-over-union
- No competing assignments among the 75
- Armory City object 38712 matches original game object 59264442; IoU 0.920103

The 75 candidates are **not automatically replaced**. The 112 unresolved are not silently moved or generated, and their individual status remains in the crosswalk artifact. This first staged replacement covers the Armory only. Legacy collision persists for every building and remains the authoritative movement surface.

## Test the 3D model in the real game

Build with `VITE_STAGED_JEFFERSON_ARMORY=1` to compare the study directly with the legacy Armory shell. The staged Armory loads only within 750 m. Its exact 2,764,484 original bytes are SHA-256 verified before GLTF parsing, texture upload and shader warmup. The legacy Armory facades and roofs are isolated into a separate group in `serviceBuildings.ts`. They stay visible if any download, hash, decode, texture, shader or preparation step fails. After preparation succeeds, the study replaces that group. Both the default façade and the study use the same existing game collision.

The model contains local Three.js LOD0/LOD1/LOD2 groups at 0/180/480 m, placed at game (347.303359,2,-198.411080) with no added rotation. The renderer combines compatible opaque parts within each level while keeping glass and shadow behavior. The custom authored roof reaches approximately 16.3 m above its ground, compared with the old nominal 11.1 m collider. This **unresolved height difference makes flying collision acceptance mandatory before release**.

## Requirements for promoting the study

1. Complete full source tests, TypeScript and lossless asset build.
2. Real browser matched-angle before/after captures near Jefferson and Baldwin; verify no duplicate facades, no missing roof, correct orientation and fit. Use the user's prior ride video as baseline only.
3. Walk, drive and flight collision sweeps; reconcile the 2.626 m footprint boundary and 5.2 m modeled-vs-collider height gap without silently altering collisions.
4. Full original native 90 s High desktop and Smooth phone viewport ride, p95 <=50 ms and zero frame intervals above 250 ms, unchanged input, quality and MSAA. Physical phone remains separately unverified.
5. Verify City-derived source terms, lidar height attribute units, and representative facade roof photography. Keep all unsurveyed dimensions as estimates.

Do not merge or deploy based on static viewer images or unit tests.
