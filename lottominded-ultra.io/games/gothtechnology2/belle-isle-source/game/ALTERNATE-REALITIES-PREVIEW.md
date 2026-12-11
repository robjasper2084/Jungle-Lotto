# Alternate Realities — isolated Noir pilot

Owner-selected styles: Detroit Noir first, Modern Anime second, Living Painting third. No other new styles are in scope. Existing rendering and existing artistic lighting presets are unchanged.

This first prototype grades the browser's game canvas using an SVG/CSS display filter, not a new scene shader. It is deliberately separate from graphics quality and never changes meshes, collision, shadows, materials, weather, light settings, or texture allocation. It defaults to original rendering every session. Screen-space red dominance retains red pixels approximately; it cannot identify emissive materials. The feature bypasses immersive VR and does not apply to in-game raw canvas photo/video exports. Browser composition itself may add GPU cost and is unverified on native hardware.

## Run
From the game directory: `VITE_BELLE_ALTERNATE_REALITIES_PREVIEW=1 npm run dev` (or build with the same explicit opt-in variable). Open Settings & controls > Alternate Realities. Select Detroit Noir, then Original rendering to revert. The two planned styles are disabled until implemented. Ordinary builds omit the feature.

Focused tests: `node --experimental-strip-types --test src/belle/alternateRealitiesPreview.test.ts`. Do not change protected historical test registrations.

## Release blockers
- Actual matching game captures at MacArthur Bridge, canals and lagoon, including daylight and night, original vs Noir vs restored original.
- Native Chrome/Metal desktop 90-second p95 target <=40 ms, hard maximum <=50 ms, zero intervals >250 ms; verify with compositor-inclusive presentation timing, not only WebGL submission metrics.
- Physical M1 iPad: test browser support and toggle behavior, sustained 90-second ride, no stalls or WebGL recovery regressions.
- Verify that original renderer state, pixel output, shadows, reflections, textures, collisions, and frame performance remain unchanged when disabled or reverted. Test in-game photo/video behavior and immersive VR fallback.
- Modern Anime requires a separately validated cel-shading and edge pipeline; Living Painting requires a stable painterly approach. The prototype is not a match to the supplied concept art and is not release-ready.
