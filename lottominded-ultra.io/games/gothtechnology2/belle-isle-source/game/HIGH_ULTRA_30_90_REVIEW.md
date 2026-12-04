# Belle Isle: High/Ultra fidelity and 30–90 FPS

Review date: December 3, 2026. Source baseline: `a0e31ebbf946690201587eb3167c080befa593e1` in `robjasper2084/Jungle-Lotto`.

## Status and delivered change

The requested performance range is **30–90 FPS**, while preserving the selected visual result. The nominal frame budgets are 33.333… ms at 30 FPS, 16.666… ms at 60 FPS, and 11.111… ms at 90 FPS. These are targets, not measurements of this candidate.

This candidate makes three application changes:

1. `index.html` adds an opt-in **90 FPS target · high-refresh display** option to the existing frame-limit select.
2. `src/belle/main.ts` accepts and restores a saved numeric cap of 90, alongside 30 and 60.
3. The Wintergarden branch uses the existing `rideFrameSlot` scheduler and honors pending frame-clock resets. It retains actual elapsed time for movement, the existing 50 ms simulation clamp, and the same render arguments.

The default cap of 60, outdoor scheduling, reference-preview settings, graphics presets, assets, shaders, geometry, collision, lighting and render-resolution policies remain unchanged. Interior cadence is corrected where the old limiter undershot the selected cap. No measured GPU optimization, full-game FPS improvement, pixel-equivalence pass, physical-iPad pass, merge or deployment is claimed.

## Verified source facts

The game pins Three.js `0.185.1` and creates `WebGLRenderer`. The source defines **Automatic, Smooth and High**. It does not define a separate Ultra preset. The four visual-atmosphere choices are a different setting; they are not an Ultra quality tier.

Explicit High ignores the adaptive `FrameBudget` scale. Automatic can reduce its effective detail and resolution under sustained pressure; selecting a higher frame cap does not disable that policy. Fidelity qualification must therefore record both requested and effective quality.

High already has device/view-specific framebuffer limits in `worldQuality.ts`: DPR is capped at 1.5 normally, 0.7 for software rendering, and 0.72 in tablet flight views. This candidate preserves those existing rules. A claim of display-native rendering or a new Ultra mode needs a separately specified and verified framebuffer contract.

Relevant existing mechanisms:

| Source | Existing behavior |
| --- | --- |
| `staticLocalTransform.ts` | Caches local transforms for fixed, module-owned objects while preserving ancestor/world transformation. |
| `instanceUpload.ts` | Retains allocations and tracks changed instance ranges for upload. |
| `staticArchitectureBatch.ts` | Uses supported multi-draw batching for eligible architecture with fallback paths. |
| `batchedIndirectUpdates.ts` | Suppresses unchanged indirect-texture dirtiness with version, layout, mutation and renderer safeguards. |
| `sharedGeometryBuffers.ts` | Shares eligible geometry storage while preserving original draws, order and source authority. |
| `startupWork.ts`, `sceneWarmup.ts` | Prepare textures and color-program variants before the selected scene becomes interactive. |
| `rideShadowWarmup.ts` | Exercises actual depth/shadow programs and selected launch views during preparation. |

The presence of these mechanisms is established by source inspection. It does not independently prove their native performance or pixel equivalence, and they should not be presented as newly implemented by this change.

## Treatment of the proposed architecture

| Proposal | Decision for strict visual preservation |
| --- | --- |
| Virtual texture streaming | Conditional research. Preserve the original sampling result, including the required mip/filter footprint and every shadow/reflection/transmission pass. Missing pages, replacement mips, filtering changes or popping are unacceptable. Paging itself adds work; benefit must be measured. |
| GPU mesh shaders | Not a drop-in feature of the current WebGL2 backend. Standard WebGPU/WGSL currently exposes vertex, fragment and compute stages, not a hardware mesh-shader stage. A backend migration is a separate project. |
| Persistent buffers and precompiled state | Relevant when a trace identifies repeated allocation, upload, compilation or encoding. Existing caches already address parts of this. Persistent storage does not eliminate GPU draw execution. Keep mutation, lifecycle and context-restoration invalidation. |
| Temporal super resolution | Temporal reconstruction changes how output samples are formed. It cannot be certified as a zero-difference optimization merely because its output is 4K or appears sharp. |
| Baked radiosity/lightmaps | Replacing a dynamic lighting solution with a baked one changes the reference under time-of-day, weather, moving geometry and shadow changes. Current initialization uses PCF shadow maps; a presumed runtime ray-traced-GI cost is not an established target. |
| Compute occlusion | Requires a suitable backend. WebGL2 exposes occlusion queries but not a portable compute stage. Any visibility optimization must be conservative for each render pass; off-camera objects can still affect shadows/reflections. |
| Texture atlasing | Conditional. Preserve texels, mip chains, UV derivatives, wrapping, filtering, color space and precision. An atlas alone does not combine draw calls, and “memory-mapped atlasing” is not a browser capability switch. |

Sources: [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [WGSL stages](https://www.w3.org/TR/WGSL/#shader-stages), [WebGPU](https://www.w3.org/TR/webgpu/), [WebGL2](https://registry.khronos.org/webgl/specs/latest/2.0/), [Texture sampling state](https://threejs.org/docs/pages/Texture.html), [virtual texturing limitations](https://dev.epicgames.com/documentation/unreal-engine/streaming-virtual-texturing-in-unreal-engine), [temporal reconstruction](https://dev.epicgames.com/documentation/en-us/unreal-engine/temporal-super-resolution-in-unreal-engine), [static lighting](https://dev.epicgames.com/documentation/en-us/unreal-engine/static-light-mobility-in-unreal-engine).

## Recovered native evidence and its limits

The existing [PR #329 operation diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/46793712185/job/143163389363) completed an instrumented observation but **failed** because `/__belle_test_build.json` returned HTTP 404. It reported 2,821 frames over 90.6518 active seconds, 31.119 average observed FPS, 67.8 ms p95, 106.2 ms p99, and a 250.0 ms maximum interval. The report explicitly records `baselinePassed:false`, `releasePerformanceVerified:false` and `frameQualityAccepted:false`.

Average FPS above 30 does not establish a 30-FPS floor. This was an instrumented diagnostic on older source, not acceptance of this candidate or a physical iPad run.

At sample 1856 near Floral Clock Hill / Bridge Entrance, a 63.8 ms render-submit callback contained 20 program-status/introspection calls totaling 52.5 ms, two shader compilations and one link. Its largest direct-render scope was a 53.4 ms `MeshDepthMaterial` draw labeled `Mapped park facilities`. These overlapping durations must not be added together. The report supports a **suspected first-use shadow-program preparation cost**, not a proven redundant operation or a reason to remove validation.

The worst 250 ms interval at MacArthur Bridge island landing has no compile/link/status work in its current or previous recorded callback. It remains unexplained by this shader lead.

Source identity is incomplete: preflight checks identify synthetic merge `7d8018e78b7b98540ab78855e96c33ad55bc76c2`, but runtime build markers are unavailable and the artifact lacks a cryptographic hash of the browser-consumed main module. There is no native stack/GPU timestamp join proving the shader aggregate's causal attribution. The current main has already changed facilities batching and added preparation positions at bridge fraction 0.94 and, on High, 285 m past the landing. Applying the older hypothesis directly would risk duplicating an existing change.

The downloaded [artifact 15562324634](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/46793712185/artifacts/15562324634) is 15,881,310 bytes, SHA-256 `fde377f098abf14f559a735f535ef75e1907cf5ce14f4487b83721090b7a6dc2`. All 21 ZIP members pass CRC verification. Report SHA-256 is `00ded6b0d47c4b35ba98c4a8ed6d844e8fd5c221bf7224046277a87d11549286`.

## Initial settings-candidate validation

- `npm run check`: passed after restoring missing files from the pinned source into the sparse checkout. The first attempt failed on absent checkout dependencies; no application source was changed to hide those errors.
- Existing `frameBudget`, `worldQuality`, `sunsetReferencePolicy` and `rideShadowWarmup` suites: **32 passed, zero failed or skipped**.
- Deterministic scheduler checks: all 12 combinations of caps 30/60/90 and callback rates 60/90/120/144 Hz produced the expected frame counts over ten simulated seconds. Long-gap handling and menu/background caps were checked.
- Saved-settings checks: all nine cases passed, including numeric 90 and rejection of unsupported values such as 120 and the string `"90"`.
- `git diff --check`: passed. Independent review found no missing ordinary-ride cap plumbing.

These initial results cover source and logic. At that review stage, no live game render, image diff, native GPU benchmark or physical iPad execution had been performed for the candidate. Subsequent build, regression and native CI observations are recorded below.

### Cadence limits

A 90 target on a fixed 120 Hz display selects three of four callbacks: intervals include 8.333… and 16.666… ms. It can average 90 FPS without every interval being 11.111… ms. A 60 Hz callback stream cannot display 90 distinct frames per second.

The original Wintergarden interval gate reset `lastRender` to the actual callback time. On fixed 120 Hz callbacks, a selected 90 target allowed only about 60 render opportunities per second. The follow-up described below corrects that separate interior gate. Scheduling opportunities still do not establish GPU throughput or presented FPS.

## Wintergarden follow-up

The interior now uses the same phase-preserving scheduler as ordinary riding. Scheduled slots determine whether a draw is due; actual callback timestamps continue to determine movement and elevator elapsed time. Hidden/unfocused callbacks still return before rendering, and reduced motion and night lighting are forwarded unchanged. The interior continues to use the selected cap directly: treating its own modal dialog as an exterior overlay would incorrectly throttle it to 10 FPS.

The existing focus/visibility/modal boundary sets `resetFrameClock`, but the original interior branch ignored it. The repair consumes that reset before the next eligible draw. After callbacks are fully suspended in the background, the first resumed frame receives zero simulation delta, avoiding a background-time movement or elevator advance. Leaving the interior retains the separate exterior clock reset.

| Ten-second callback schedule | Original render opportunities | Repaired render opportunities |
| --- | ---: | ---: |
| 90 target / 60 Hz callbacks | 600 | 600 |
| 60 target / 90 Hz callbacks | 450 | 600 |
| 90 target / 120 Hz callbacks | 600 | 900 |
| 30 target / 144 Hz callbacks | 288 | 300 |
| 60 target / 144 Hz callbacks | 480 | 600 |
| 90 target / 144 Hz callbacks | 720 | 900 |

These are deterministic executions of the actual branch from `main.ts`, with a recording boundary in place of GPU rendering. All twelve cap/refresh combinations deliver the expected bounded counts, and accumulated simulation time stays ten seconds. They are not native performance benchmarks.

The new `wintergardenFramePacing.test.mjs` suite had **four expected failures and four passes before the repair**, reproducing undershot caps and the ignored resume reset. All eight pass after the repair. It covers real elapsed time, no catch-up bursts, hidden/focus suppression, fully suspended resume, reduced motion, night lighting, inactive handoff and cap changes. The test is registered beside `wintergardenLayout.test.ts` in the existing `package.json` test chain. The historically pinned `run-tests.mjs` stays byte-identical to the base. A combined run with frame-budget, quality, Wintergarden collision/layout and reference-setting tests passes **40/40**, with no failures or skips. TypeScript and independent review pass.

The Wintergarden workflow now also triggers for changes to `main.ts`, `frameBudget.ts` and the settings HTML. Its native browser script, inputs, timing and assertions are unchanged. The branch handoff test does not execute the complete exterior loop; native integration and physical-device qualification remain separate.

## Initial PR candidate validation

| Check | Result |
| --- | --- |
| `npm run check` | Passed. |
| `npm run build` | Passed, including authored asset generation, Vite compilation and the existing packaging steps. |
| Complete `npm test` chain | Passed: **2,497 passed, zero failed, four skipped**, across all six command groups (2,501 total test cases). |
| Focused cadence, quality, layout and reference tests | **40 passed**, zero failed or skipped. |
| Source review and `git diff --check` | Passed. No rendering assets or generated timing metadata are included in the change. |

The four skips are the existing Windows-specific path case and three opt-in CPU benchmarks. They are not failed native checks reclassified as passes, and no native performance acceptance is inferred from this unit-test run.

The initial complete-suite attempt failed on two omitted sparse-checkout fixtures and a source-integrity assertion. The fixtures were restored from the pinned repository. The integrity failure came from adding the new suite to the historically frozen `run-tests.mjs`; registration was moved to the existing `package.json` test chain instead. The original runner, expected hashes, projections, native scripts and thresholds are unchanged. The subsequent complete `npm test` run passed, including that integrity assertion.

The successful build retains warnings about the ancestor Astro TypeScript configuration, JSON import attributes, mixed static/dynamic imports and chunk size. These are reported rather than suppressed. The final build has no missing-asset warnings. Its generated `street-detail-stats.json` elapsed-time change was restored and is excluded from the candidate.

These results establish compilation, packaging and tested behavior on the pinned source. They do not establish native presented FPS, GPU headroom, exact framebuffer equivalence or physical-iPad performance.

## Additive native frame-target integration

Review of the original Wintergarden playtest found that its fresh browser context uses Automatic/cap60. It never selects 90, reloads the saved setting or backgrounds the page. Its 180-interval observation has no FPS acceptance threshold, and its reentry condition can reuse an older interior timestamp. These facts limit what a successful original playtest can establish; its original script and requirements are preserved.

The separate `Belle Isle frame-target integration` workflow adds independent desktop and phone-viewport jobs on native macOS Metal, with `fail-fast: false`. Each new job has its own 35-minute budget. The original Wintergarden and 90-second riding workflows, scripts, deadlines, quality rules and frozen runner stay byte-identical to the first published PR candidate.

The new `scripts/frame-target-browser.mjs` driver:

1. Selects High and each supported cap through the public Settings controls, then reloads and verifies the saved numeric 90 target. It checks the applied exterior HUD values as well as the UI and saved state: requested/effective High, scale 1, selected cap and DPR1.
2. Uses the public Guide and Riverwalk entrance for interior visits at 90, 30 and 60. Every entry requires an interior timestamp newer than the pre-entry snapshot. Every exit requires actual exterior frame progression and the original Riverwalk location allowance.
3. Retains every observed RAF timestamp and distinct interior-frame snapshot during its sampling windows. Summaries retain all raw intervals, p50/p95/p99/max, observed submission rate and every interval over 250 ms. A 60-FPS observation with a selected 90 cap never becomes a 90-FPS acceptance result.
4. Moves to another actual browser tab and back. It requires trusted focus/visibility events, two unchanged observations while hidden/unfocused, and a fresh resumed interior frame. The foreground-paint wait has an explicit host deadline. Partial snapshots and events survive a failed assertion. This does not expose or claim native proof of the private first-resume simulation delta; the deterministic branch test covers that exact value.
5. Records the actual Metal renderer, both initial and reloaded HTML hashes, and browser-consumed index/main/Wintergarden JavaScript hashes. Same-origin HTTP failures and request failures are retained. Only an old-navigation `ERR_ABORTED` observed during the deliberately requested reload is classified as an intentional reload cancellation; its record is still retained.

`frame-target-build.mjs` binds the source commit/tree, actual workflow SHA, original-script identities, complete built-file inventory and generated timing provenance. It rejects dirty or untracked inputs, a preexisting build at input capture, changed assets and generated changes beyond `buildMs`. Its receipt is kept outside the served build. The old sustained-trace receipt helper has a different historical harness pin; that contract is left untouched rather than repurposed for this lane.

At commit `a8ae4af156b61f5c6efb5c8d037fbe86ff18dd01`, the new evidence and receipt modules had **18 focused unit tests**, including negative controls for stale timestamps, wrong/string-valued caps, quality reductions, synthetic events, source/build drift, asset changes, forged timing evidence and retention of long stalls. They are registered in the existing npm test chain without altering the frozen runner. Independent review corrections preserve failed focus observations, the pre-reload observer receipt and the reloaded document's source identity.

The complete Linux `npm test` run for that integration change passed **2,515 cases, zero failures, with the same four existing skips** (2,519 total). Syntax checks passed for all new scripts, the workflow YAML parsed successfully, and explicit byte comparisons confirmed the original workflows, native drivers, frozen runner, historical receipt contract and runtime loop were unchanged. These are historical local results; they do not supersede the subsequent macOS failures below.

The native entry point correctly refuses this Linux workspace before browser execution and writes a failed preflight receipt. Actual native execution remains pending. Every integration report explicitly keeps native performance, pixel equivalence, physical-device and release acceptance false, even when settings/lifecycle integration succeeds.

## macOS verification repair and native CI results

The first CI results for head `a8ae4af156b61f5c6efb5c8d037fbe86ff18dd01` test synthetic merge `9119b728d3b1ab95d9abba464fd9bf228c0dca9d` (tree `c1e2b9564d8dcc8cdc68d067ae95debabf3e9a55`) against main `aba4a8e5ea682a257b1ac651a766985fdc09a663`.

### Receipt-path failure and narrow repair

The [four-zone desktop job](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181232/job/144632197549), [three-stop desktop job](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181810/job/144632200780) and [Poly Haven capture job](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181306/job/144689002337) failed in the new receipt unit tests before their native captures. On macOS, fixture paths use `/var/folders/...`, while Git reports the same repository under `/private/var/folders/...`. `timingSource()` compared these paths without resolving their directory aliases. Six of its seven existing cases consequently failed while constructing valid input provenance. The preceding test stage passed 2,152 cases with four existing skips; the next stage passed 221 and failed six. Those failures are retained as failures, and no desktop capture acceptance is inferred from these jobs.

The repair canonicalizes both the Git root and timing-file path before computing the repository-relative name. It rejects empty, absolute and parent-escaping results before reading the pinned Git object. Head/tree/workflow binding, original harness hashes, timing-byte equality, permitted generated changes and every built-file hash remain required.

Two regression cases reproduce and bound the repair:

- A directory symlink outside the fixture repository exercises the alias mismatch on Linux. It records and seals a build through the alias, requires the correct committed timing path, then verifies the same receipt through both the alias and physical path.
- A clean, committed timing-file symlink pointing outside the repository is rejected by the explicit containment guard, even when its target has identical bytes.

The receipt suite produced **seven passes and two failures before the repair**, then **nine passes after it**. The combined receipt, evidence, actual Wintergarden branch and frozen native-contact identity suites pass **40 cases with zero failures or skips**. Syntax and whitespace checks pass; independent review found no weakening of the existing checks. This narrow helper repair does not change rendering or rerun the full application suite locally. The earlier 2,515-pass Linux result belongs to the previous tree. Native macOS confirmation requires the new CI result.

### Original Wintergarden native playtest

The unchanged [original Wintergarden playtest](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181269/job/144632188627) passed on the above merge. Both reports identify `ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)` and contain no errors. Guide travel, on-foot entry, the lobby kiosk, keyboard dismissal, the glass elevator, upper-level walking and repeated exit/reentry completed; the phone-viewport case also completed touch walking.

| Observation | Desktop, 1440 × 900 | Phone viewport, 390 × 844 |
| --- | ---: | ---: |
| Submitted-frame intervals | 180 | 180 |
| Median interval | 16.7 ms | 17.3 ms |
| p95 interval | 33.5 ms | 33.8 ms |
| Maximum interval | 50.0 ms | 50.1 ms |

The [downloaded artifact](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181269/artifacts/15792648718) is 389,775 bytes, SHA-256 `9f8e0660c696ccdd53862d0b4edacca61127633426a660a228f56771ae6e7ef8`; all six ZIP members pass CRC verification. The original driver remains Git blob `119ac85ab3ab947add07d5fc13e632aa127466ff`.

The fresh-context Automatic/cap60 setting is inferred from the exact source and driver; these small reports do not directly record the active quality or cap. This is a short integration observation, not the 90-second performance gate, a High 30/60/90 result, an exact-pixel comparison or a physical-iPad result. The separate [frame-target integration](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181424) and native portions of the [sustained profile](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181452) were still queued when inspected.

### Separate Jefferson visibility-evidence blocker

The [Jefferson candidate phone job](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181396/job/144694565107) failed after its route and native frame/GPU-fence check. The exact assertion was `proxyVisible: null` where the gallery requires `false` for `detroit-38139`; no PNG capture passed. The observer in `detroitAssets.ts` derives this field from permanent exclusion-set membership and does not observe the actual original proxy tile. This establishes missing visibility evidence, not observed visibility or invisibility. A repair needs to read the actual mesh or BatchedMesh instance flag and parent visibility. The strict assertion, runtime rendering and original failed artifact remain unchanged by the receipt-path repair.

The [Jefferson artifact](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47212181396/artifacts/15808496219) is 16,203 bytes, SHA-256 `b9f44ed5bd2b2359c75ad6d3349f1fd578a2b92263e6fb4e5139752b44747045`. It records hosted Metal, a 390 × 844 viewport and Smooth quality. Its 281,976 ms elapsed time is below its existing deadline; the failure is the visibility assertion. It supplies no High, physical-phone or performance acceptance.

## Acceptance for the full optimization goal

1. Pin the source, asset hashes, browser-consumed build identity, GPU, browser, viewport, internal framebuffer dimensions, requested/effective quality and cap. Define a real Ultra reference before certifying Ultra.
2. Use the existing source-qualified evidence to identify an avoidable operation. Recover missing evidence or collect a justified current-source diagnostic; do not repeat unchanged rides in search of a favorable result.
3. Make one narrow change with complete mutation and context-lifecycle safeguards. Preserve geometry, textures, vegetation, shadows, reflections, resolution rules, collisions and the four cinematic looks.
4. Compare rendered reference frames with rendered candidate frames at the same deterministic camera, simulation time, sun/weather/wind/wave state and seeds on the same backend. Establish reference repeatability first. Hash source assets separately: a lit, filtered, tone-mapped framebuffer is not expected to equal raw texture pixels.
5. Preserve the original 90-second desktop/phone acceptance, exact-pixel requirements, collision/control checks and all existing failure records. The historical p95 ≤50 ms and zero intervals above 250 ms remain required regression gates; passing them alone does not prove the stronger 30-FPS minimum or 90-FPS goal.
6. Add explicitly labeled measurements for the requested targets, including raw frame intervals, p50/p95/p99/max, over-budget counts, CPU/GPU timing, cold traversal and first-use transitions. Preserve every scheduled sample and adverse result. Distinguish fixed-refresh presentation cadence from rendering workload.
7. Complete the physical iPad Pro High test and the actual desktop run. A hosted Mac using a phone-sized viewport is not physical iPad evidence. Report achieved FPS only for the measured source/device/settings combination.

The application change is ready for review as **90-target settings support and Wintergarden cadence/resume repair**. The larger lossless optimization and sustained 30–90 FPS objective remain unverified.
