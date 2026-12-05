# Belle Isle: High/Ultra fidelity and 30–90 FPS

Latest follow-up: December 5, 2026. Native evidence and integration status are recorded first below.

Original review: December 3, 2026. Source baseline: `a0e31ebbf946690201587eb3167c080befa593e1` in `robjasper2084/Jungle-Lotto`.

Original observer-repair scope: the frame-target, pacing and fidelity-verification work. During that earlier publication, the shared branch also received separate wildlife, water-traversal and Seabreacher features in `db90ff436b2e4bee6f85b89ee1d88ff4e6787bf9`. Those features and their tests are preserved. This observer repair does not claim that separate feature work is a lossless rendering optimization; its before/after baseline for that earlier integration was that concurrent commit.

## December 5 integration and native results

The follow-up integrates production main `2118a2a77cd2c889f2aaac9a7f9df135f851c599` into the existing draft upgrade branch, while preserving the concurrent branch through `395e909adc4e04556eb8b5a5674466b5b47157cd`. It also repairs the new frame-target lane's browser setup and failure reporting. It does not change the original native acceptance scripts, deadlines or performance thresholds. The PR remains a draft; main and production deployment are outside this change.

The earlier sections below retain the decisions and evidence leading to this update. Each historical result belongs to its cited source revision. In particular, source preservation for a narrow observer or pacing change does not certify that all separate feature work merged into this branch is pixel-identical to the earlier environment.

### Recovered native results

The previously queued PR runs for head `0942431fa2b493418deee1934962d7813629407e` finished against synthetic merge `6765b20154e34e67c4772a54b79dbf292e165b2c`, tree `d4ccbe2bd45f6d82cd1c40a7e8e246f5d8545d61`. The merge parents are main `0e97c2aba6b1d6c0f64f09c79235d092cbd06bb4` and that PR head. These results do not qualify the later merged source in this follow-up.

| Native lane | Observed result | Qualification |
| --- | --- | --- |
| [Jefferson gallery](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47270777440) | Both builds and all four desktop/phone × baseline/candidate jobs passed. There are 36 valid PNG captures, nine per job. All candidate target-proxy observations are confirmed false; the other distant target remains true. | Confirms the observer repair on the tested source. Desktop uses High, phone uses Smooth; both cap 60, DPR 1, reduced motion and fixed High Noon. Baseline/candidate vary the asset-skin flag on the same source, so this is not a strict prior-build/new-build pixel comparison. Pairing and appearance acceptance remain incomplete. |
| [Original sustained riding, full desktop](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47270777353) | High, cap 60, DPR 1, scale 1: p95 **66.3 ms**, max 167.3 ms, zero intervals over 250 ms. There are 3,531 samples over 89.9823 active seconds and 39.241 observed average FPS. | **Failed** the unchanged desktop p95 ≤50 ms gate. A measured average above 30 FPS is not a guaranteed 30-FPS floor. |
| Original sustained riding, full phone viewport | Smooth, cap 60, DPR 1, scale 1: p95 **32.3 ms**, max 66.6 ms, zero intervals over 250 ms. There are 5,081 samples over 89.9833 active seconds. | Passed that lane's gate. This is a hosted Mac phone viewport, not High or a physical phone/iPad. |
| Original sustained riding, reduced-scene diagnostic | High/cap 60 desktop: p95 83.3 ms, max 298.2 ms, one interval over 250 ms; Smooth/cap 60 phone: p95 33.3 ms, max 117.2 ms. | Desktop failed. The diagnostic deliberately reduces the scene and is not a fidelity-preserving acceptance lane. It is distinct from the reduced-motion setting. |
| [Original Wintergarden](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47270777345/job/144832552443) | Passed entry, kiosk, elevator, upper walk, exits/reentry and phone touch. The 180-interval desktop sample has p95 33.9 ms/max 50.1 ms; phone has p95 33.2 ms/max 61.7 ms. | Short integration observations. The report does not establish selected High/Ultra 90, a 90-second performance result or physical-device qualification. |
| [New frame-target integration](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47270777374) | Both lanes saved 30/60/90, restored 90 after reload, applied High 90 and entered the interior. Both then timed out while waiting for the first real background transition. | **Failed lifecycle integration.** The native 30/60 lifecycle cases were not reached. The first retained submit-timestamp gaps remain in the report: 302.2 ms desktop and 433.1 ms phone. No FPS or visual acceptance follows from the short preceding windows. |

The original sustained runs have no dropped samples or runtime/request errors in the full-scene lanes, but `releasePerformanceVerified` remains false. Their ordinary build markers are unavailable and submission-instrumentation fields are null; the reports do not establish operation-level causality. All these native jobs used hosted ANGLE/Metal on Apple Paravirtual hardware, not a user's physical iPad.

Downloaded archives were checked for byte length, SHA-256 and ZIP CRC; report hashes and gallery image dimensions were independently verified. The frame-target build receipts contain 252-file inventories and matching browser-consumed module hashes. This also confirms the earlier macOS directory-alias receipt repair reached native execution successfully; it does not erase the subsequent lifecycle failure.

The later shared head `8737abfb3ad47cb5a4188ee6d58f6e960e9ade30` also has a [failed native wildlife run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47445072899). Its no-preference 1440p High primary sample has p95 117.5 ms and one interval over 250 ms. Supplemental diagnostics preserved the original primary report hash. The diagnostic observed 261,800 matching pairs of geometry-range reads, but live validation occurs between those reads. Matching observations do not prove that the validation or a read may safely be removed. No cache, guard removal or speculative rendering rewrite is introduced from that evidence. The diagnostic report/profile hashes and all 12 hash-named consumed-source files were independently checked.

### Frame-target browser repair

Pinned Playwright 1.61.1 enables focus emulation for ordinary contexts. Its documented `connectOverCDP({noDefaults:true})` avoids default overrides only for the browser's default context. The prior failed reports contained no focus/visibility events and no failure-time snapshot, so they do not prove the sole cause of the timeout. They also provide no basis for weakening the original `document.hidden && !document.hasFocus()` condition.

The additive frame-target lane now launches an isolated, headed system Chrome with its own temporary profile, the existing Metal arguments and a loopback debugging endpoint. It connects through that public no-defaults API and uses only the default context. The original viewport, DPR 1, phone touch/mobile metrics and motion preference are applied explicitly and retained through reload. No synthetic focus/visibility events, document-property overrides or private Playwright hooks are used.

The AND condition, 15-second transition deadline, 500 ms background observation, 181 distinct-frame requirement, raw stall retention and original acceptance flags remain unchanged. A timeout now retains its actual focus/visibility snapshot and observed events. Setup failures retain the original error, bounded browser stderr and any cleanup failure. The dedicated child/profile are cleaned up with bounded shutdown.

The 32 focused helper/evidence/build tests pass, including rejection of visible-but-blurred and hidden-but-focused transitions. A Linux browser reproduction was unavailable: the Chromium wrapper has no installed executable and the normal Playwright download returned HTTP 403. No alternative browser result or native success is claimed. The repaired setup still needs its own macOS run.

Primary references: [Playwright connectOverCDP and noDefaults](https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp-option-no-defaults), [Chrome DevTools focus emulation](https://chromedevtools.github.io/devtools-protocol/tot/Emulation/#method-setFocusEmulationEnabled).

### Integration safeguards

The PR had 16 merge conflicts after production and the shared upgrade branch advanced independently. The resolution retains both sets of features with one active controller per mode. Default play uses the released water, swimming, companion and Seabreacher paths; the opt-in wildlife preview retains its existing water, companion and review paths. Original production/preview factory bytes were preserved where the implementations can remain separate. Shared dependencies still require native visual verification.

The production water factory and production Seabreacher review/interior modules are byte-identical to main 2118; the preview water factory is byte-identical to branch 8737. The controller merge preserves production free-motion/stop behavior and preview porpoising. Independent replay compared 23,232 per-step CPU states against the two parents, including 24/30/60/120 Hz, waves, breaches and resets. This is simulation parity, not rendered-pixel parity. Mode tests also ensure the production hull shader addition is absent from the original preview path.

The merged companion uses the original production footing solver or preview paw-contact solver as appropriate; it does not allocate or advance both owners. Selective support-ray exclusions do not discard unrelated trees, walls or rocks. Existing query bounds, contact checks and historical rejected routes remain intact.

The first combined test run passed 2,304 cases and failed 20 exact historical-source checks. These failures were retained and investigated. The resolution adds a test-only receipt that reconstructs all three reviewed merged inputs (`flightCollision.ts`, `terrain.ts`, `world.ts`) to both actual parent versions and then to the same original historical authority. The main 2118 integration receipt, the original branch wildlife receipt and expected collision outputs remain unchanged. The prior branch collision entries are copied exactly into the supplementary receipt; the integration-receipt file itself follows main through the merge. Unknown source bytes still fail. Independent start/middle/end byte mutations in all three files were rejected by both parent projections and both existing routing helpers. The 155-case set containing every formerly failing suite now passes, along with 17 final source/readiness tests and TypeScript.

During final validation, the shared branch added 395e909's ordinary Settings ride recorder. Its exact three-file delta was preserved; the recorder implementation and its tests remain byte-identical to that commit. The earlier full-suite run was interrupted so the final verification could run against the combined source. The launcher is allocated without starting a capture; recording begins only after the user's button press, and existing query-enabled capture behavior remains covered.

### Final local verification

| Check on the combined 395e909 + 2118a2a source | Result |
| --- | --- |
| Complete `npm test` chain | **2,988 passed, zero failed/cancelled, four existing skips**, across 2,992 registered test executions and nine command processes. |
| `npm run check` | Passed. |
| Default production build | Passed: 287 output files, 311,954,133 bytes; zero unresolved asset warnings. |
| Full-detail preview build | Passed: 300 output files, 317,443,086 bytes; zero unresolved asset warnings. |
| Source stability | All 1,021 captured application/configuration files remained byte-identical across both builds and the final complete test run. |
| Source/gate review and `git diff --check` | Passed. No unresolved merge markers or index entries. Original native drivers, frozen runner, workflow deadlines and measurement thresholds remain intact. |

The full-detail build uses `BELLE_PAGES_DISTRICT_ASSETS=1` plus the Poly Haven rock, Jefferson ecology, living-island, spatial-audio, staged-architecture and wildlife preview flags. Both builds retain the existing geometry-packaging roundtrip check: 59,618,460 input bytes to 30,417,032 packed bytes over 654 views, with `losslessRoundtrip:true`. That check establishes the geometry codec's roundtrip, not framebuffer equivalence.

The test totals count the registered executions, including suites retained in both parents' command groups; they are not a count of unique test definitions. The four skips remain the existing Windows-specific case and three opt-in CPU benchmarks. The final run includes the earlier failing historical replay suites and the concurrent 395e909 recorder tests. No failed native check was reclassified as a skip or a local pass.

Existing configuration/import-attribute/chunk-size warnings remain visible. Generated timing and packaging bookkeeping were restored to their merged-index bytes. No generated hashed bundle was edited directly; the production bundles already present in main are retained unchanged through the merge. The published Git tree is checked against the locally verified tree before the branch reference is updated.

These local results establish compilation, packaging and tested integration behavior. Native lifecycle execution on the repaired setup, a new sustained High performance pass, pixel equivalence and physical-device qualification remain outstanding.

### Acceptance still outstanding

The nominal budgets remain 33.333… ms at 30 FPS, 16.666… ms at 60 and 11.111… ms at 90. The original 90-second, desktop p95 ≤50 ms and zero intervals above 250 ms gates are preserved; that p95 gate is weaker than a sustained 60/90-FPS guarantee. The reported desktop High result fails even that existing gate. The next native results must bind to the newly published source and retain actual requested/effective quality, framebuffer dimensions, motion preference and all failed samples.

No separate Ultra preset, GPU mesh-shader backend, virtual-texture system, TSR, baked replacement lighting or new occlusion system is added. Strict pixel equivalence, sustained 30–90 FPS, physical-iPad High qualification and production approval remain unverified.

---

## Original status and delivered change

The requested performance range is **30–90 FPS**, while preserving the selected visual result. The nominal frame budgets are 33.333… ms at 30 FPS, 16.666… ms at 60 FPS, and 11.111… ms at 90 FPS. These are targets, not measurements of this candidate.

This performance and verification work contributes the following application changes:

1. `index.html` adds an opt-in **90 FPS target · high-refresh display** option to the existing frame-limit select.
2. `src/belle/main.ts` accepts and restores a saved numeric cap of 90, alongside 30 and 60.
3. The Wintergarden branch uses the existing `rideFrameSlot` scheduler and honors pending frame-clock resets. It retains actual elapsed time for movement, the existing 50 ms simulation clamp, and the same render arguments.
4. The Jefferson review observer reads original street-proxy visibility from the actual constructed tile and batched instance, including its identity and scene ancestry. The renderer continues to choose visibility with the original rules.

These scoped changes preserve the default cap of 60, outdoor scheduling, reference-preview settings, graphics presets, assets, shaders, geometry, collision, lighting and render-resolution policies. Interior cadence is corrected where the old limiter undershot the selected cap. Separate feature work on the shared branch is outside that preservation claim. No measured GPU optimization, full-game FPS improvement, pixel-equivalence pass, physical-iPad pass, merge or deployment is claimed.

## Verified source facts

The game pins Three.js `0.185.1` and creates `WebGLRenderer`. The source defines **Automatic, Smooth and High**. It does not define a separate Ultra preset. The four visual-atmosphere choices are a different setting; they are not an Ultra quality tier.

Explicit High ignores the adaptive `FrameBudget` scale. Automatic can reduce its effective detail and resolution under sustained pressure; selecting a higher frame cap does not disable that policy. Fidelity qualification must therefore record both requested and effective quality.

High already has device/view-specific framebuffer limits in `worldQuality.ts`: DPR is capped at 1.5 normally, 0.7 for software rendering, and 0.72 in tablet flight views. This candidate preserves those existing rules. A claim of display-native rendering or a new Ultra mode needs a separately specified and verified framebuffer contract.

Relevant existing mechanisms:

| Source | Existing behavior |
| --- | --- |
| `staticLocalTransform.ts` | Caches local transforms for fixed, module-owned objects while preserving ancestor/world transformation. |
| `instanceUpload.ts` | Retains allocations and tracks changed instance ranges for upload. |
| `shadowMatrixCache.ts` | Suppresses identical eligible uniform-array uploads with native flattening, context, method, location and epoch safeguards. |
| `staticArchitectureBatch.ts` | Uses supported multi-draw batching for eligible architecture with fallback paths. |
| `batchedIndirectUpdates.ts` | Suppresses unchanged indirect-texture dirtiness with version, layout, mutation and renderer safeguards. |
| `sharedGeometryBuffers.ts` | Shares eligible geometry storage while preserving original draws, order and source authority. |
| `startupWork.ts`, `sceneWarmup.ts` | Prepare textures and color-program variants before the selected scene becomes interactive. |
| `rideShadowWarmup.ts` | Exercises actual depth/shadow programs and selected launch views during preparation. |
| `mapleShadowReuse.ts` | Has a guarded High-mode path for reusing unchanged static maple depth contributions. |
| `macArthurSpanCulling.ts`, `instanceRowCulling.ts` | Preserve source geometry while applying existing conservative span/instance visibility policies; bridge rider and light views are handled separately. |
| `streetDetails.ts` | Already shares a text atlas across wayfinding signs. |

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

The repeated architecture brief also mentions 120 FPS. Its exact nominal budget is 8.333… ms, compared with 11.111… ms at 90, 16.666… ms at 60 and 33.333… ms at 30. Current selectable targets remain 30/60/90. Neither a selectable cap nor a CPU-side draw counter proves a matching GPU or presented-frame rate. A 120-FPS qualification and an Ultra preset need explicit reference settings and measured device evidence; neither is added by this observer repair.

For the strict visual contract, source-asset identity and rendered-pixel identity are separate checks. Preserve source/decoded texels, geometry, sampling state and material inputs. Compare candidate framebuffer pixels with reference framebuffer pixels on the same deterministic backend/state. A lit, filtered and tone-mapped pavement or bark pixel is not expected to equal a raw source texel. Additional streaming, atlasing or culling must preserve every relevant color, shadow and reflection contribution; a main-camera frustum alone is insufficient.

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

### Completed CI for the receipt-repair candidate

The [sustained build job for head `f54ef99`](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47266426023/job/144818048760) subsequently passed TypeScript, the full test chain and production packaging. Its checkout log directly records merge `24924e0beff4e86ea4ae946aa1bb1fe8d67f2d7e`, tree `da60de95f0ea9007cad3da25432a67871e6667a6`, with parents `0e97c2aba6b1d6c0f64f09c79235d092cbd06bb4` and `f54ef99f5fd7d3d8baaaf339c84f4477edb95a60`. This actual checkout takes precedence over an older base SHA in PR metadata.

That merged-source CI run passed **2,531 tests with four existing skips and zero failures/cancellations** (2,535 total across six processes). These counts include current-main changes and must remain separate from local tests of the standalone branch. The build artifact `15808694193` reports 198,622,288 bytes and uploader/API SHA-256 `d077c4685e98be9772e9dbb91d7c66d106fddf922b2175750a1593cd51cf9d3b`; that large archive was not downloaded for independent verification. All four native sustained jobs and both High frame-target jobs were still queued at this inspection.

The [four-zone phone capture](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47266426165/job/144818045496) passed eight visits on the same merge, using **Ubuntu, ANGLE Vulkan SwiftShader, Smooth/effective Smooth, cap30, DPR1 and quick mode**. Its report retains `fpsCertified:false`, 0–2 FPS HUD observations and multi-second software stalls. Errors, failed requests and coverage gaps are empty. These are software screenshot-coverage results; they do not establish macOS helper execution, native High performance, appearance approval, exact-pixel equivalence or physical-phone acceptance.

The [four-zone artifact](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47266426165/artifacts/15809229820) is 3,163,081 bytes, independently verified SHA-256 `046b57272b6a94877d0f2d9a2165bd7d30bad63a9b31146a0194bd19bc2cfe16`. All eleven ZIP members pass CRC verification and all eight PNG hashes/decode dimensions match their 390 × 844 receipts. Report SHA-256 is `dd2aefb9fc552b19fcf67a7918b95f8ecd0a3599c1e0d849ab7f867fd1a0f01a`.

## Original proxy visibility evidence repair

The next repair addresses the qualified Jefferson observer failure above. It is an evidence repair, not a new occlusion algorithm or a measured GPU speedup. The prior `null !== false` native failure remains recorded; a subsequent native gallery run must still satisfy the original strict assertion and capture requirements.

During the existing district construction, `districtTileBatch.add()` returns its already computed tile key. An optional initialization callback from `finish()` supplies the actual created Mesh, or BatchedMesh plus the actual instance ID returned by Three. `addDetroitDistricts()` registers only the two gallery-assigned building IDs and passes the observer into the existing snapshot producer. Geometry merging, source vertices/indices, material identity, tile order, disposal, transforms and both original `>=405` metre visibility updates are unchanged.

`districtProxyVisibility.ts` reads current visibility from those handles and follows the visible parent chain to the exact expected Scene. Missing membership or a missing/invalid handle returns `null`. A hidden valid instance, hidden object/ancestor or detached hierarchy returns `false`. The observer does not reconstruct visibility from distance, replacement publication, a previous snapshot or the architectural exclusion set.

For the pinned `three@0.185.1` BatchedMesh lifecycle, the observer captures the native instance-storage array and slot-record identities through own-data property descriptors. A deleted numeric ID can be recycled for the same geometry, so matching the number and geometry alone is insufficient. Reads reject replaced storage/records, inactive instances, geometry reassignment, malformed metadata and accessor-backed native fields before consulting the public getters. Unsupported metadata stays unknown; no renderer method is replaced and no accessor is executed by this guard.

The public review hook remains query-gated by `jefferson-gallery` and protects location-following sessions. Observations run when the review snapshot is requested; no per-frame renderer callback, GPU query, upload or visibility mutation is added.

### Observer verification

The telemetry regression failed on the original runtime: **three existing tests passed and the new test failed**, because expected live `false`/`true` values were reported as `null`/`null`. The completed focused suite passes **11 cases**, including ordinary/multidraw paths, shared tiles, live changes without movement, the exact 405-metre threshold, nonzero instance IDs, parent/scene changes, missing evidence, same-ID/same-geometry reuse without an intervening read, and accessor rejection without execution. Repeated registration/observation preserves geometry/index contents and versions, matrices, material versions, data-texture/source versions and the native visibility-dirty flag.

The existing asset suite is now registered in `package.json`; the frozen runner is unchanged. TypeScript and independent review pass for the isolated observer candidate based on `f54ef99`. Its complete local `npm test` chain passes **2,528 cases with zero failures/cancellations and four existing skips** (2,532 total across all six processes). These are standalone-branch results before integrating the concurrent feature commit, separate from the preceding merged-source CI counts.

Initial local checks exposed missing runtime and fixture files in the sparse checkout. Two complete-suite attempts stopped with five and then two failures for missing authoring/reference JSON and original hero/mascot GLBs. Those files were restored from the pinned repository; no application behavior or test expectation was changed to resolve the checkout omissions. The successful complete run includes every originally failed suite and the new observer cases. The four skips remain the original Windows-specific case and three opt-in CPU benchmarks.

The final isolated production build passes with **245 output files and no unresolved build-time asset warnings**. The existing Astro-base-configuration, JSON import-attribute, mixed static/dynamic import and chunk-size warnings remain reported. An earlier build was interrupted before completion, and a later preliminary build retained an unresolved mascot URL while the sparse fixture restoration was incomplete; neither is used as complete packaging evidence. The final build includes the restored original asset. Source hashes for all changed application/test/package inputs stayed identical across that final build. Generated timing and packaging-report changes were restored and are excluded from the candidate.

For that isolated repair, explicit byte comparisons preserve the original gallery, Wintergarden, sustained-profile and frame-target drivers, frozen runner, main loop, quality policy and native tile-draw factory. The strict `proxyVisible === false` gallery assertion, original capture deadlines, 90-second performance tests and existing frame-time limits remain in force. The earlier source-qualified native failure is not reclassified as a pass.

### Shared-branch reconciliation

The first publication attempt encountered the concurrent `db90ff4` feature commit. The repair was rebased onto it without a forced ref update. Only `package.json` overlapped: the resolution retains both new wildlife/Seabreacher test commands and adds the observer suite. Independent blob comparison confirms that all other 110 paths changed by the concurrent commit are preserved exactly; the repair still changes only its intended six files.

On that combined source, TypeScript passes and the complete test chain passes **2,704 cases, zero failures/cancellations, with the same four existing skips** (2,708 total across eight processes, including the wildlife and Seabreacher suites). These combined results supersede the isolated counts for the final candidate; neither establishes native visual or performance acceptance.

The combined production build also passes with **249 output files and zero unresolved build-time asset warnings**. Observer application, test and package input hashes remain unchanged throughout the combined check/test/build sequence. Generated timing and packaging-report changes are restored before publication. The final repair is therefore reviewed and compiled together with the concurrent features, while their separate native acceptance remains outstanding.

No matched-pixel result, sustained 30/60/90/120 FPS result, physical-iPad result, merge or deployment is inferred from these observer tests. The current source audit found extensive existing state/buffer caching but no additional current-source native attribution establishing a removable rendering operation.

## Acceptance for the full optimization goal

1. Pin the source, asset hashes, browser-consumed build identity, GPU, browser, viewport, internal framebuffer dimensions, requested/effective quality and cap. Define a real Ultra reference before certifying Ultra.
2. Use the existing source-qualified evidence to identify an avoidable operation. Recover missing evidence or collect a justified current-source diagnostic; do not repeat unchanged rides in search of a favorable result.
3. Make one narrow change with complete mutation and context-lifecycle safeguards. Preserve geometry, textures, vegetation, shadows, reflections, resolution rules, collisions and the four cinematic looks.
4. Compare rendered reference frames with rendered candidate frames at the same deterministic camera, simulation time, sun/weather/wind/wave state and seeds on the same backend. Establish reference repeatability first. Hash source assets separately: a lit, filtered, tone-mapped framebuffer is not expected to equal raw texture pixels.
5. Preserve the original 90-second desktop/phone acceptance, exact-pixel requirements, collision/control checks and all existing failure records. The historical p95 ≤50 ms and zero intervals above 250 ms remain required regression gates; passing them alone does not prove the stronger 30-FPS minimum or 90-FPS goal.
6. Add explicitly labeled measurements for the requested targets, including raw frame intervals, p50/p95/p99/max, over-budget counts, CPU/GPU timing, cold traversal and first-use transitions. Preserve every scheduled sample and adverse result. Distinguish fixed-refresh presentation cadence from rendering workload.
7. Complete the physical iPad Pro High test and the actual desktop run. A hosted Mac using a phone-sized viewport is not physical iPad evidence. Report achieved FPS only for the measured source/device/settings combination.

The application change is ready for review as **90-target settings support and Wintergarden cadence/resume repair**. The larger lossless optimization and sustained 30–90 FPS objective remain unverified.
