# Alternate Realities — isolated Noir and Anime pilots

Owner-selected styles: Detroit Noir first, Modern Anime second, Living Painting third. No other new styles are in scope. Existing rendering and existing artistic lighting presets are unchanged.

These prototypes grade the browser's game canvas using an SVG/CSS display filter, not a new scene shader. It is deliberately separate from graphics quality and never changes meshes, collision, shadows, materials, weather, light settings, or texture allocation. It defaults to original rendering every session. Screen-space red dominance retains red pixels approximately; it cannot identify emissive materials. The feature bypasses immersive VR and does not apply to in-game raw canvas photo/video exports. Anime uses six discrete color steps and a single 3x3 luminance-edge kernel. It is not true material cel shading or a geometry silhouette pass. Browser composition itself may add GPU cost and is unverified on native hardware.

## Run
From the game directory: `VITE_BELLE_ALTERNATE_REALITIES_PREVIEW=1 npm run dev` (or build with the same explicit opt-in variable). Open Settings & controls > Alternate Realities. Select Detroit Noir or Modern Anime, then Original rendering to revert. Living Painting remains disabled until implemented. Ordinary builds omit the feature.

Focused tests: `node --experimental-strip-types --test src/belle/alternateRealitiesPreview.test.ts`. Do not change protected historical test registrations.

## Release blockers
- Actual matching game captures at MacArthur Bridge, canals and lagoon, including daylight and night, original vs Noir vs Anime vs restored original.
- Native Chrome/Metal desktop 90-second p95 target <=40 ms, hard maximum <=50 ms, zero intervals >250 ms; verify with compositor-inclusive presentation timing, not only WebGL submission metrics.
- Physical M1 iPad: test browser support and toggle behavior, sustained 90-second ride, no stalls or WebGL recovery regressions.
- Verify that original renderer state, pixel output, shadows, reflections, textures, collisions, and frame performance remain unchanged when disabled or reverted. Test in-game photo/video behavior and immersive VR fallback.
- Modern Anime still requires a separately validated scene-level cel-shading and edge pipeline; Living Painting requires a stable painterly approach. The prototype is not a match to the supplied concept art and is not release-ready.

## Controlled browser evidence — December 10, 2026
- Exact preview module blob `c2b176b448e411db2c5e9d03566b69e5934f9516` passed standalone strict TypeScript compilation and a headless Chromium **2D canvas fixture**, 400 × 160 pixels. The test used saturated color patches, a grayscale ramp and a high-contrast rectangle; not actual 3D gameplay.
- Noir retained a strongly red patch (255, 13, 10); green and blue patches became grayscale. Anime produced six distinct grayscale bands and an ink response at the rectangle boundary.
- Both modes retained the raw canvas data URL and returned to a pixel-identical original screenshot after immersive bypass, switching back, and disposal; toggling immersive off restored the active style pixel-identically.
- A WebGL context could not be created in the available browser environment, so no WebGL visual or native performance acceptance is claimed. Neither pilot is release-qualified.
