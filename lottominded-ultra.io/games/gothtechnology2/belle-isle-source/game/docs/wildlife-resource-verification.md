# Wildlife resource conservation and release requirements

This document records the initial resource-only candidate `e368e6363d064e2e8547ed4016544b81127fcb0c`. The subsequent reactive fish and activity changes, current test results, and native-validation status are documented in [reactive-fish-activities.md](reactive-fish-activities.md). Its original Linux-only dynamic pose snapshots exposed a portability failure in native macOS CI; current tests instead execute byte-verified original source on the same runtime and retain exact comparisons and negative controls. The historical results below are not a native acceptance claim.

## Scope

This change starts from `main` commit `ca26f829f311adc5f39cd6024e7a35938ca627e9` and removes redundant work in the existing fish implementations. It adds no animals, model files, rendering passes or feature flags. The ordinary `swimFish` path and the `VITE_BELLE_WILDLIFE_PREVIEW` native-fish path remain separate. Deer, birds, collisions, terrain, lights, shadows, reflections, quality presets and the original preparation deadlines are unchanged.

## Demonstrated changes

The native-fish renderer now shares one identical material across each species' three LOD pools. Four species therefore own four material objects instead of twelve. The original species-specific shader cache keys already permitted program reuse; this is not a claim that shader compilations fall from twelve to four. Shared materials are disposed once.

An instance's `fishPhase` is constant while its pool keeps the same occupants. The renderer compares the desired phase with the actual stored Float32 value and marks the attribute dirty only when its bytes change. Matrix updates, animation clocks, population, mesh counts, geometry, culling, LOD selection and bounds retain their original behavior. Changed school membership still publishes changed phase data. Initial GPU buffer creation and restoration do not depend on increasing an unchanged attribute's version.

At the existing beach test camera, twelve moving pose updates retain 60 visible fish and three draws. Matrix attribute version increments remain 36; phase attribute version increments fall from 36 to zero. These are source-level upload notifications, not native frame-time measurements.

The ordinary swimming-fish conversion previously built twenty fin-ray line geometries and four ray materials and then discarded every line object. The conversion now omits those unused objects, including 1,728 bytes of line-position arrays and their associated temporary vectors. Ordinary close-up fishing retains all fin rays. An unused normals array is removed; the actual geometry still uses the original computed normals. After merging, 54 private source geometries, 54 transformed copies and 38 private source materials are disposed once. Retained merged geometry and shared skin textures remain owned by their original consumers. The temporary source was never submitted to the renderer, so this is construction/allocation cleanup rather than evidence of a GPU-memory leak repair.

## Local verification

The final focused commands pass:

```bash
npm run check
npm run test:wildlife
npm run test:expansion
git diff --check
```

The wildlife suite passes 177 tests and the aquatic/deer expansion suite passes 128 tests, with no failures or skips. Both suites retain their original assertions. No original acceptance runner, threshold or historical source projection is changed.

New tests compare against frozen outputs from the unmodified baseline. They never regenerate expectations from current source or require historical Git objects during CI. Native fish retain 26 exact geometry, material, shader, uniform, instance-buffer, visibility and bounds snapshots across all species and LODs, normal/reduced motion, pause/resume, quality changes, culling and revisits. Ordinary fish retain exact geometry/index/normal/color data, close-up materials and rays, and pose/count/cadence traces for moving, slowed, frozen, rewound, empty, returning and capacity-limited sequences. Negative controls detect changed geometry and material appearance.

A focused test uses the installed Three.js `WebGLAttributes` implementation with recorded GL calls. It verifies initial upload of zero-version arrays, updates when occupants change, and repopulation after renderer-cache reconstruction. This dependency-protocol test does not certify a physical device's context recovery.

## Rendered comparison scope

The accompanying local comparison evidence uses the exact baseline and candidate fish modules, original surface textures and material dressing, matching cameras and simulation times. It includes native fish at multiple LODs, ordinary swimming schools, close-up fishing, normal/reduced motion and context restoration. It rejects empty comparisons using separately rendered hidden-fish controls.

All twelve matched 960 x 640 image pairs have zero changed RGBA pixels and zero maximum channel difference: 7,372,800 compared pixels. Four additional before/after context-restoration comparisons also match exactly. The close native-sturgeon views contain 11,236 normal-motion and 13,189 reduced-motion fish pixels relative to their hidden controls, without changing the fish's position, scale or geometry.

After the image captures, an actual WebGL `bufferSubData` observer measures twelve update/render calls at that isolated view:

| Motion | Phase uploads, baseline -> candidate | Phase bytes, baseline -> candidate | Matrix uploads, baseline -> candidate | Matrix bytes, each |
| --- | ---: | ---: | ---: | ---: |
| Normal | 12 -> 0 | 96 -> 0 | 12 -> 12 | 1,536 |
| Reduced | 3 -> 0 | 24 -> 0 | 3 -> 3 | 384 |

This confirms the targeted redundant upload is absent in the software WebGL fixture while required moving matrices still upload. It measures neither GPU execution time nor whole-game frame latency. Candidate source SHA-256 values in the report were independently checked against all three final runtime files.

The renderer is Chromium 158 with ANGLE/Vulkan SwiftShader. This is isolated software WebGL visual evidence. It cannot establish whole-game High/Ultra artistic approval, native p95 latency, physical iPad compatibility or resolution of the existing MacArthur Bridge and Beach stalls.

## Existing full-application blocker

The baseline's [Pages run 48376700355](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48376700355/job/148575188375) fails during application validation, before its build and visual steps. Its main runner records 2,218 passes, 21 failures and four skips. The failures include startup-readiness and historical-source assertions for `sceneWarmup.ts` and `world.ts`.

The unchanged `startupRenderPolicy.test.ts` failure was independently reproduced locally, with the relevant runtime and test files byte-identical to the baseline. This wildlife change does not bypass, replace or weaken those assertions. Full application, production build and native performance acceptance remain blocked until the upstream integration is repaired and verified.

## Release requirements

Keep this work as a draft until the following evidence exists for the exact integrated candidate:

- Full original application checks and production asset inventory pass, with the complete Pages package below 1,024 MiB.
- Original uninstrumented 90-second full-scene runs achieve p95 strictly below 50 ms, with 40 ms or better preferred, and zero eligible intervals above 250 ms. A passing p95 alone cannot excuse a stall.
- High and Ultra retain the original geometry, textures, vegetation, lighting, shadows, reflections, resolution and collisions. The three-second preparation deadline is unchanged.
- Matched gameplay captures use the same camera, weather, lighting, animation time and resolution. Review both unchanged scene regions and the animated animals, including water views and transitions.
- Native desktop/mobile evidence and the physical 11-inch M1 iPad Pro checks pass. Software rendering and a phone viewport are not physical-device acceptance.

No native performance improvement, full-game artistic approval, merge or deployment is established by the local resource and parity checks.
