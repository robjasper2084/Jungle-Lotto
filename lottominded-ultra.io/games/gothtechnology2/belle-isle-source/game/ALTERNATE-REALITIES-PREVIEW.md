# Alternate Realities — three styles, experimental Extra High

Only Detroit Noir, Modern Anime and Living Painting are added. The existing graphics quality and art direction settings are separate. No texture, model, collision, shadow or physics replacements are made.

## Opt-in builds
From the game directory, set `VITE_BELLE_ALTERNATE_REALITIES_PREVIEW=1` for the three standard canvas display filters. Also set `VITE_BELLE_ALTERNATE_REALITIES_SCENE_PREVIEW=1` to include the experimental Extra High material shader path. Select Settings & controls > Alternate Realities. Original rendering is the session default; graphics quality is never automatically changed. For high base fidelity choose the existing High (or Ultra where available) separately.

Standard Noir retains strongly red pixels approximately. Standard Anime uses six color steps and a 3×3 luminance edge kernel. Standard Painting uses bounded directional smoothing and warm pigments, without animated noise. Standard filters do not alter raw canvas photo/video exports.

Extra High is a pilot for Anime and Painting only. It bands actual direct diffuse irradiance, or modulates the outgoing color with a deterministic rest-space brush pattern and derivative attenuation, in compatible standard/physical color materials composed by WorldAtmosphere. No per-frame traversal, new draw passes, time uniforms, asset downloads or global ShaderChunk edits. This does not cover every custom sky, water, basic or specialty material. A geometry-based silhouette outline is not implemented. Rest-space design mitigates swimming/aliasing but does not prove motion stability. Extra High can affect raw game photo/video output. Both display and material paths are disabled in immersive VR; original display is restored on disposal. The extra shader variant is present in opted-in builds even when its uniform is zero; production builds do not enable it. Native shader readiness, original pixel parity and performance require verification.

## Verification commands
```sh
node --experimental-strip-types --test src/belle/alternateRealitiesPreview.test.ts src/belle/alternateRealitiesScene.test.ts
VITE_BELLE_ALTERNATE_REALITIES_PREVIEW=1 VITE_BELLE_ALTERNATE_REALITIES_SCENE_PREVIEW=1 npm run build
node scripts/alternate-realities-gallery.mjs
BELLE_ART_DETAIL=extra-high node scripts/alternate-realities-gallery.mjs
BELLE_ART_DEVICE=phone node scripts/alternate-realities-gallery.mjs
```

The separate supplemental profiler `scripts/alternate-realities-profile.mjs` runs the full scene at High for 90 seconds using the original runner's trusted W input and reports game frame timing plus independent browser callbacks. Use `BELLE_ART_STYLE=painting BELLE_ART_DETAIL=extra-high node scripts/alternate-realities-profile.mjs`. This does not change or replace the protected original acceptance runner; callback gaps are not GPU-present timing. The existing native suite remains mandatory.

The capture script adapts the existing real-game gallery: it starts gameplay, navigates through the Guide to MacArthur Bridge, waits for active frame progression and GPU fence, records camera identity, and writes screenshots plus checksums for the three styles and original before/after. Phone emulation is not physical iPad or native acceptance. It is not yet executed for this revision. Expand to canals and lagoon after the bridge run passes. Do not replace the existing protected full suite or acceptance runners.

## Evidence and blockers
Exact display module blob `6bd67ee271d817df362b56093e3f78a28d7bc0c9` passed standalone strict TypeScript and Chromium 2D-canvas tests for all three display modes, repeatable stationary Painting, pixel-identical original restoration, mode-uniform control, and VR bypass. This is not an actual WebGL or material-shader test.

Previous revision ad89cf6: strict standalone TypeScript and controlled 2D Chromium fixture passed for Noir and Anime, including exact original screenshot restoration. No actual WebGL gameplay or native performance claim. Full-suite jobs for ad89cf6 reported 21 failures including historical sceneWarmup/world assertions; sustained native profiling was skipped after build/test failure. See Actions run 48694268648. The new features must not bypass those failures.

Require exact revision, actual gameplay captures, original renderer/pixel parity, moving-camera style stability, native 90-second desktop p95 target <=40 ms (hard max <=50 ms) and zero intervals >250 ms, and physical M1 iPad testing. Include compositor presentation timing, context recovery, deferred materials and vehicle switching. No merge or deployment until evidence passes.
