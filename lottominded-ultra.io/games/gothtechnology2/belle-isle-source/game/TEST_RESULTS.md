# Belle Isle test evidence

## PR 408 · Selected vehicle on Metal · 2026-12-12

GPT-6 reviewed `b4133a01` after the dashboard merge. The [instrumented desktop start](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49010060857/job/150748600627) finished all 15 views. The longest fence was 960.2 ms. The phone layout finished 14 views with a maximum of 1,013.7 ms. Each view had one 3,000 ms deadline.

The [regular Mac ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49010060912/job/150752599330) reached 116.6 ms p95 with four frames over 250 ms. The [staged Mac ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49010060705/job/150749757880) reached 84.3 ms p95 with none over 250 ms. Both restarted for GPS. Their settings differ from the six-switch Pages build, where an earlier run lost WebGL. The [desktop](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49010060705/job/150749757988) and [phone](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49010060705/job/150749757931) entrance tests separately reached the welcome screen but timed out at (0, 0) after selecting the default vehicle.

Hypothesis for that timeout is that the deferred hoverbike introduces new Metal pipelines after island preparation. Submit only the selected actor's colour bindings before its existing texture and program preparation. Retain all shadow and colour verification and the single original fence. TypeScript and 281 focused checks passed locally. Release held.

## PR 413 · Driving, radio and Detroit patrols on production after #412 · 2026-12-12

GPT-6 tested runtime commit `5d175902fe1cc3ebb21a142b875496c0ec1dc349` with all six Pages flags. The production preview includes `main-B-RHaP4C.js` and measured 325,374,231 bytes. The original 90-second High profile passed in Windows Chrome on the RTX 3080 at 1440 × 900 with 5,403 frames, 16.8 ms p95, 49.9 ms maximum, no stalls above 250 ms and no page or request errors. All three GPS states passed. No physical tablet was tested.

In an additional browser run all three cars accelerated through WJLB and WJR, braked to zero and accepted two-finger steering and tuning. Both Detroit patrols moved over 110 m in each observation with the black 300 and silver Cadillac on the island. WJLB played while the optional song-title service returned HTTP 410 for missing metadata, failing that run's zero-console-error assertion. The receiver retained the station information.

The initial hosted test run isolated the production frame without providing its new dashboard dependency. The updated fixture checks the driver clock and camera handoff. The unchanged historical test runner now reaches receiver coverage via the radio suite. Browser fleet assertions require the exact four vehicle types and the two patrol flags. The 51 radio, location and source identity checks passed on Windows with long Git paths enabled for the test process. TypeScript passed.

## Driving with the dashboard radio open · local Windows Chrome · 2026-12-12

GPT-6 tested the High preset with all six Pages build flags. The browser served the same entry script, `main-WWP3vb_M.js` and `style-DjG-xqbK.css` as the 325,241,371-byte local build on port 8411. TypeScript, Vite, both asset packers and 98 targeted tests passed.

The camera close-up and the simulation guard had prevented driving. The in-dash radio now shares the receiver canvas in a panel and retains held controls during tuning. In Chrome on Windows at 1140 × 700, tests held W through a click on the in-car screen, WJLB and WJR, then steered and braked to zero with the panel open. Speeds in mph at those three points were 4 → 11 → 14, 3 → 10 → 13, 3 → 10 → 12 for the Chrysler, hydraulic Cadillac and silver Cadillac respectively. Arrow Up continued accelerating with keyboard focus on a station switch, while selecting WXYT with Enter and through opening and dismissing Scanner & music and the panel.

The first compact layout overlapped the pedals at 390 × 340. Adjusting header and action spacing cleared the overlap. Hit tests checked the radio and driving controls at 920 × 782, 390 × 844, 844 × 390 and 390 × 340. With emulated touch at 844 × 390, each car kept the pedal held while a second finger opened Radio, selected WJLB, switched to WWJ and steered. WJLB showed Live at 11, 11, 10 mph respectively. Browser sound output was muted. No physical device, sustained performance or public release test in this pass.

## In-dash radios · local Windows Chrome · 2026-12-12

GPT-6 tested the production preview bundle `main-v0B4p1OZ.js` with all six Pages flags. TypeScript, Vite, both packing steps and 89 targeted checks passed. The local distribution measured 325,238,188 bytes. The preview on port 8411 served the same JavaScript bytes.

In Chrome at 1140 × 700, the black Chrysler and both Cadillacs accepted a pointer directly on the receiver. Each tuned WJLB via the dashboard, reported Live and showed nonzero audio levels. All five presets reached Live in the Chrysler. Tests checked a drag without activation, previous and next on the mesh, volume changes, pause, the scanner panel, Escape, keyboard activation from the rear center, returning to the selected seat, and the exterior HUD. The browser muted its own output for these tests.

The initial close-up overlapped the alternate map, and touch release could activate the newly exposed preset. The corrected build hides the map during close-up and waits for a completed click before showing controls. Touch opening preserved the selected station without playback. Reviewed 920 × 782 driver framing and emulated portrait 390 × 844 and landscape 844 × 390, with reduced and normal motion. No physical device or sustained performance qualification in this pass.

### Patrol warmup follow-up · local Windows desktop · 2026-12-12

GPT-6 verified bundle `main-B_xjneis.js` with TypeScript, a production Vite build, and 87 passing startup, bridge, audio and menu tests. The unchanged 90-second desktop High test on Chrome D3D11 at 1440 × 900 no longer recorded a slow frame at the SUV entry on MacArthur Bridge. GPS checks passed, with no page or request errors. This run failed the zero-stall criterion elsewhere. It recorded 4,850 frames at 53.73 FPS with p95 of 33.3 ms and two intervals above 250 ms at the stationary position (602.07, 1087.48) near Partners. The intervals measured 316.7 and 366.6 ms. The former included 252 ms of simulation CPU time. The latter followed a 17.7 ms render submission. These measurements do not isolate a cause. The C drive had about 0.4 GiB free at the end. No physical tablet test or release qualification is claimed.

## Detroit Police patrols and scanner · local · 2026-12-12

GPT-6 tested the Windows checkout based on `cef59a6c` with the production preview flags. The island traffic consists of one silver Cadillac, one black 300, one Detroit Police utility and one Detroit Police Charger. The red lowrider remains player-selectable. All 26 autonomous fleet tests passed, including 33,000 steps at 30 Hz with each unit completing the 8,738.96 m mapped circuit, continuous movement at the seam, and separate player yield and release checks. The 160-second CPU regression kept four cars throughout, with zero proximity violations and a minimum sampled separation of 9.09 m.

TypeScript and the Vite build passed. All 61 audio, radio dock and bridge drawable tests passed. Windows Chrome captured both moving patrols at temporary roadside observation points on Riverbank Road and Lakeside Drive. A separate default spawn confirmed the four vehicles. The final model check in Chrome inspected both sides, the cabin instruments and front bumper clearance after the guard adjustment.

Chrome verified the scanner controls on the black Chrysler and hydraulic Cadillac, including the public player destination and a local test tone through the personal receiver, meter and Stop. The first Chrysler run reached the 55-second test limit during lighting warmup. A repeat with the opening flyover skipped via reduced motion and normal motion restored for gameplay passed. The public player runs in its own tab. No provider audio was embedded or recorded. Personal stream availability and cross-origin permissions depend on the source. Phone layout was emulated.

The first full 90-second desktop High run on the RTX 3080 with ANGLE D3D11 failed the stall limit. Bundle `main-C0gg-6TP.js` produced 5,363 frames at 59.42 FPS with p95 of 16.8 ms, one 283.4 ms interval at the utility's 820 m visibility boundary on MacArthur Bridge, and passing GPS checks. A separate WebGL trace recorded 507 ms in getProgramInfoLog for the textured, vertex-colored exterior at 18 seconds. The patrol root had left the visible pool before the return to spawn. The follow-up uses the same exterior handle as the Chrysler so both light layouts include the patrol paint, with no change to the driving test or deadlines.

## PR 408 · Desktop Metal follow-up · 2026-12-12

Reconciled with #412 (`2d3038a0`) after the previous runs. The combined source retains the woodland visit selection, deferred wildlife preparation, the reviewed world and buffer implementations, and the original ride and GPS drivers. The earlier 2,297-pass game suite with three skips predates the woodland merge. The combined version passed TypeScript and 332 focused tests including source reconstruction, deer, companion and startup cases. Rerun native verification on this tree before any release.

The [native-buffer run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48959195443/job/150590071676) and [grouped scenery run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48964022485/job/150600310515) both reached gameplay with the original deadline. On hosted Apple Metal the first recorded 137.7 ms p95 and two stalls, then lost its context on the second launch. The second recorded 133.9 ms p95 and four stalls with a 617.3 ms maximum. It passed GPS restart with two stalls in the off state and one with the marker visible. Median draws fell from 413 to 360. Neither result qualifies. Windows Chrome on the second source passed with 16.8 ms p95, 33.4 ms maximum and no ride or GPS stalls.

Reconciliation after the full test run restores `world.ts` and `sharedGeometryBuffers.ts` to the exact reviewed sources. Select display policy at the renderer boundary and retain the original asset-loading and geometry contracts. TypeScript and 300 targeted checks passed locally, including the source reconstruction tests. The next comparison measures frame submission with full geometry, materials and render resolution.

On the reconciled tree `42d9653e`, [desktop frame-target integration](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48957864780/job/150579991569) completed 30, 60 and 90 FPS selection. The [phone layout](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48957864780/job/150579991854) failed on High reload. Its failure screenshot shows a GPU completion timeout. Apply the early draw on native ANGLE Metal with coarse input as well. This does not change the 3,000 ms fence or the physical iPad renderer selection.

On `d579900b`, Windows Chrome on the RTX 3080 passed both GPS restarts. The first 90-second run had a 250.1 ms bridge frame and four marker stalls. An isolated repeat reached 16.9 ms p95 and 33.6 ms maximum with no stalls. These are Windows regression observations only.

The [parked diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48959861302/job/150586316994) on the earlier Pages artifact still measured 99–100 ms p95 on Mac even when drawing tiny geometry, compared with 18–44 ms when issuing only a quarter of the draws. These reduced workloads cannot qualify a release. Next hypothesis is to reduce submissions by grouping opaque landmark pieces sharing the original material and joining the pavement markings. Local instrumented D3D11 samples on the first 200 metres of the x-axis averaged 369 colour submissions before and 312 after. GPU timing and exact visual equivalence remain unverified on Metal.

GPT-6 investigated the [production run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48932290568/job/150506907245) on `3c2c1f43`. At 1440 × 900 High the 90-second ride reached 135.1 ms p95 with one frame over 250 ms. The second launch lost WebGL during preparation before the GPS watch started. Two instrumented repeats passed GPS but missed timing. The [draw trace](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48943209020/job/150532866088) recorded no shader compiles or links across 1,440 frames.

Hypothesis for the reconciled source `53b9b083` is that reusing already submitted native geometry on ANGLE Metal avoids duplicate allocation and draw validation. Skip only warmed empty draws and retire the renderer on permanent page exit to limit overlap between launches. Cached pages retain their resources. No claim of a proven memory failure. Retest the unmodified driver, all six Pages switches, 3,000 ms per existing fence, 50 ms p95 maximum and zero frames over 250 ms. Release held pending evidence.

## PR 412 · Forest deer and meadow pursuit · 2026-12-12

GPT-6 Codex integrated the wildlife work onto production after #411. Local runtime source `8d4de76148392e556c490ba52a87fe1992bc65c4` passed TypeScript, 108 targeted tests and the production build with Pages flags. The earlier feature preview showed eight forest deer across four Guide locations, the six Nature Center deer and the Boerboel entering and leaving the gate.

The first hosted run exposed 24 failures in historical source checks. Two files changed since #411. The woodland receipt verifies their complete current blobs and reverses only the exact forest loader, camera argument and companion gate changes in the historical tests. The earlier world and collision hashes remain unchanged. The 27 local aquarium and waterfront checks passed, including mutation rejection.

Chrome on the RTX 3080 completed a 90-second 1440 × 900 High ride. The first sample measured 33.3 ms p95, a 416.7 ms maximum and eight frames over 250 ms near MacArthur Bridge. GPS passed. This sample failed the frame gate. A separate run without concurrent local qualification work will distinguish sustained stalls from transient load. No physical tablet was tested.

## PR 410 · Vehicle interiors, radio and bridge traffic · 2026-12-12

GPT-6 tested gameplay source `fabb8b0161ff2656c8c9a316db6b5ddd8b3a0281` on Windows desktop Chrome with an RTX 3080 and ANGLE D3D11. The six production flags were enabled. TypeScript, production build and 176 focused tests passed. The original 90-second High ride at 1440 × 900 recorded 5,400 frames, 59.87 FPS, 16.8 ms p95, 50 ms maximum, zero frames over 250 ms and a passing GPS regression. This result covers the desktop route only.

The previous build `a42ea76` recorded one 350 ms frame. A separate diagnostic measured 336 ms in getProgramInfoLog for the Fleetwood paint at the bridge. The revised warmup includes the existing silver clearcoat drawable alongside the tire. The test and quality settings were unchanged.

Chrome exercised the Cadillac and Chrysler seat choices, the seated 300 passenger, all five Detroit stations and WJLB in the cars, Hoverbike, Jetson ONE, Hydrofest and both river craft. In the Chrysler an injected WDET disconnect displayed Signal lost. Seek reached WJLB and a 457-frame sample measured 30 ms p95, a 41 ms maximum and no WebGL context loss. Both sub dashboards opened the station panel, paused and resumed. The optional WJLB title endpoint returned HTTP 410 when metadata was absent. Both sub runs flagged the console response while live audio continued with station identification. Recorded streams are excluded from the package.

Windows denied creation of symlinks in the separate frame-target provenance fixtures. The Linux candidate build and tests passed on `a42ea76`. The local checks above do not certify a public package or a physical tablet.

## Desktop Metal bridge startup · 2026-12-11

Owner is the Mac startup session on `upgrade-redesign-belle-mac-native-20261212` (GPT-6). Base `2b1deecc`. Native job 150463699558 timed out on the first covered bridge view after 133 polls and 3013.6 ms. Reducing the covered draw range alone was insufficient.

Hypothesis for the first retry: Metal specializes draw pipelines on first use even after shader linking. Submit the bridge, patrol and cyclist bindings once before island preparation so that work overlaps texture and lighting preparation. Keep the normal depth, screen and program checks, the original single 3000 ms fence window and the unchanged 90-second driver. TypeScript and 98 focused tests passed locally, including state restoration after driver failure, context loss, and the late and pending fence controls. Native acceptance remains pending.

For the second retry, integrate the covered lamp selection from #407. Match the camera lighting during early binding, the landing and the normal covered views to prevent cold five-spotlight variants at the unicyclist.

## Native covered-view lighting repair · 2026-12-11

Owner: the native-warmup continuation on `upgrade-redesign-belle-native-warmup-20261212`; actual model: **GPT-6 Astra Pro**. Diagnosis started at main `4eebef698c5137ca32510789f02a411d20925fb8`, tree `1acdd785763166c4ad8db6783205c8019201804c`. The #403 synthetic merge tested by [native diagnostics](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48922614933) has that exact tree. The repair was then fast-forwarded onto the #404 production merge `2b1deecccd7928dc99cd1e7db1f5d9cff3c1c3ca`, tree `043e9e061bc29868641bd961b08de165f309d9e7`, preserving its aquatic changes. None of these production merges was performed by this repair.

Recorded hypothesis before changing runtime source: the ordinary full-screen view at `(483,879)` excludes four finite Boat Club lamps whose influence cannot touch the view, but the next covered unicyclist draw enables a 1×1 scissor. The conservative berth-lamp wrapper then stops applying its view selection, so the same materials change from one to five spotlights. The native reports show 73 new programs on desktop High and 56 on phone Smooth, followed by the original three-second fence timeout. Earlier GPU ownership and late-upload faults are absent in these captured candidates. CPU diagnostic timings include observation overhead and do not measure GPU execution time.

The correction gives only the known covered screen preparation the same conservative full-camera lamp selection. The opt-in matches the renderer, scene, and camera, lasts for one synchronous render, and restores nested state even after an exception. It retains every light's authored state, offscreen/reflection and shadow behavior, full-screen rendering, scene resources, original assertions, and the absolute 3,000 ms native fence. Ordinary scissored rendering keeps its original conservative behavior.

Before the runtime edit, the combined Smooth and mapped-shadow regressions both failed with full/covered spotlight counts `[1,5]` instead of `[1,1]`; the other five tests passed. After the correction, all 28 berth/ride tests passed, including five-spot coverage, nested and failed renders, complete state restoration, and rejection when a fence is first observed at 3,001 ms. On the updated #404 source, the complete focused preparation/ownership/diagnostic selection passed **162/162 with zero skips**. The diagnostic suite also passed **31/31 without installed dependencies**, and its five guarded transforms parsed the pinned historical baseline and previous release heads. The new candidate-only CI step runs the combined lighting regressions without changing the historical baseline or original acceptance drivers.

The final complete `npm test` run on that updated source passed **3,183 test executions, zero failures and four unchanged skips** across 13 invocations. Shared model and QA fixtures absent from the initial sparse checkout were restored from the exact base commit before this successful full run. Strict TypeScript checking passed. The production build passed with all six Pages flags; landmark compression reported `losslessRoundtrip: true`. The only generated metadata difference was `buildMs`; its original bytes were restored, and all other generated source assets remained unchanged. The original 90-second sampler and historical test runner are byte-identical to the base.

Exact-source native results remain pending. The separate occasional cold first-view High timeout, original 90-second acceptance, High/Ultra visual equivalence, physical iPad checks, and final Pages package verification remain unqualified. This isolated repair is for review and native verification; no release acceptance is claimed from local tests.

## #401 → #403 → #404 · current-main reconciliation · 2026-12-11

The user explicitly retained verification before release. The integration owner is the ordered-release session on `upgrade-redesign-release-main-reconcile-20261211`; actual model: **GPT-6 Astra Pro**. No PR in this sequence has been merged or deployed by this work.

Published source before the concurrent main advance:

| PR | Published source | Local full test executions | Other local gates |
| --- | --- | --- | --- |
| #401 | `7a8774d6d701b91b2a0f8646bf47011ebb80578e` | 3,108 pass, 0 fail, 4 unchanged skips | TypeScript and six-flag production build passed |
| #403 | `2730f27ef3282228acc3a26753c1abebb66421ee` | 3,121 pass, 0 fail, 4 unchanged skips | TypeScript and six-flag production build passed |
| #404 | `895f7e5f646c18e2d293614884b2c598f355da99` | 3,147 pass, 0 fail, 4 unchanged skips | TypeScript and six-flag production build passed |

Counts are aggregate executions, including repeated component groups. Focused rider palette 8/8 and passive diagnostic 22/22 checks also passed. These results do not qualify the changed production base or prove native performance.

Main advanced concurrently from `ca26f829f311adc5f39cd6024e7a35938ca627e9` to `d673a5d0269335fcd8d02ae78dae5e971d1a902d`. Direct integration revealed 14 conflicting files. Reconciliation preserves current-main rendering, fleet and iPad features plus the complete shared GPU ownership and trial-hook repairs. The longer covered batch preparation helper is kept software-only: native rendering must not receive a renewed three-second allowance per batch. The original absolute native 3,000 ms check, startup guard, acceptance drivers and negative controls remain required.

New hypothesis under verification: concurrent source changes must execute within the same complete GPU transaction, while native readiness remains governed by its original deadline. The reconciled #401 runtime at `87b466bd6ad0cc9279593a7ad24fe9c71f59da6d` (tree `f7ef94eb3e05c0c0bc9c7ffb02ac9851e137b637`) passed **3,140 full test executions, zero failures and four unchanged skips** across 13 invocations. TypeScript and the production build with all six Pages flags passed. Lossless asset round-trip verification passed; only the generated build timing changed, and its original bytes were restored. Focused reconciliation checks passed 98/98; diagnostic/trial checks passed 39/39, including 22/22 passive diagnostic cases. All five diagnostic transforms parse the merged source and historical baseline, and the exact classic/V3 driver pins match. This evidence update changes documentation only. Exact-source native, physical-device, visual and final packaging verification remains required. The earlier native startup timeout is not yet demonstrated to be eliminated; no current native 90-second pass or physical-device certification is claimed.

### Reconciled #403 local verification

The unified aquatic integration passed **3,153 full test executions, zero failures and four unchanged skips** across 13 invocations. TypeScript and the six-flag production build passed; lossless asset round-trip passed. The build changed only `buildMs`, and the exact indexed metadata bytes were restored. Full tests used runtime tree `0e416e314443d95b26538babd49295b0239e4495`; the build used commit `f40990a69f8b778667646330e1807014be05ec7f`, tree `191aec701297c2ccf81586807d84872e3c28a846`, which differs only in the primary evidence documents. This subsequent record update is also documentation-only.

All 21 aquatic feature paths are preserved: 19 byte-identical files plus the exact 11 original `main.ts` aquatic edits and single `zHost.mjs` edit replayed onto the new primary. Native, physical-device, High/Ultra visual and final Pages package acceptance remains pending. No production release is claimed.

### Reconciled #404 local verification

The aquatic acrobatics integration passed **3,179 full test executions, zero failures and four unchanged skips** across 13 invocations. TypeScript and the production build with all six Pages flags passed; lossless asset round-trip passed. The build changed only `buildMs`; all other JSON fields and bytes matched, and the exact indexed metadata bytes were restored. Full tests and TypeScript used runtime tree `da51ce8505b76bd3f457e816c1f780f9cd6a075c`. The build used tree `93f94e05961a33226f271420127b5c8a145163fc`, which differs only in the primary evidence documents. Incorporating the final #403 evidence and this #404 record changes documentation only.

All 28 aquatic feature paths are preserved: 26 byte-identical files plus the exact 12 original `main.ts` aquatic edits and single `zHost.mjs` edit replayed onto the new primary. These retain opt-in acrobatics, swimming controls, input suspension after context loss, and the one-time shared gyro preference refresh on aquatic exit. The current-main fleet, boat selection, iPad query optimization and strict GPU ownership remain intact. Merging the actual published #403 head `24299e078ff9e0c3eed459c0b6cb6a304577b4d6` into the prior #404 head reproduces the verified runtime exactly. Native, physical-device, High/Ultra visual and final Pages package acceptance remains pending. No production release is claimed.

## #398 • 2026-12-10

| Input and environment | Result |
| --- | --- |
| [Pages activity check](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48521660002/job/149065664949), original PR tree | Desktop timed out at the 50-second outer Beach frame deadline. Mobile and reduced-motion passed their routes. Deployment was skipped. |
| [Native desktop](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48521660225/job/149081516579) and [emulated phone](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48521660225/job/149081516501), original source tree, sibling art-direction build | Both stopped during “Preparing rider shadows” with “Graphics warmup GPU completion timed out” and zero submitted gameplay frames. The requested 90-second rides produced no gameplay p95. Both report Apple paravirtual ANGLE/Metal. |
| Focused Windows Beach route, original helper, local Pages-configured build | Reached Beach on foot in FPP. Chromium 149.0.7827.55 and Playwright 1.61.1, headless SwiftShader, Smooth/30, 1440 × 960. Fence signaled in 7.355 s. Two real paint callbacks completed within 15.078 s of observer entry. No browser or request errors. This route omits the earlier activity interactions. |
| Corrected helper, `node --test scripts/coop-static-server.test.mjs`, Windows Node 24.16.0 | 19/19 passed, including asynchronous GPU completion, two paints, missing or duplicate canvas, state loss, timeout and cleanup. |

The hosted activity archive ID is `16397303901`. Its SHA-256 and diagnostic readings are in PERFORMANCE_BASELINE.json. The historical smoke driver blob is `e098069af5d9a011b0bcfc545c1f5748a69e82f9` and the helper blob is `db6a40fb58378acbc8e2f0a027d360a705b518f0`.

The native reports are from artifacts `16402732163` (desktop, SHA-256 `77f7adc5152683c8d0af173415cc1393a8af6a3f1e325e15ef7233b952ab72b3`) and `16402535086` (emulated phone, SHA-256 `eff02bb9aac59aff1b3086651e17cabee8e40b652818ad118e0b2ff103f26aa8`). In each, the link observer had two unconfirmed programs. Those counts alone do not identify the cause of the fence timeout. The same warmup source file is present in #400.

The local Pages build used the six flags in `.github/workflows/pages.yml`, the PR merge SHA for release URLs, and the game lockfile SHA-256 `8c3c44d95844bb254dba2d5deb9ebac2ebb4bc57b177f47f51f53fd4edfc9345`. The historical and local environments differ. The original 90-second ride, physical M1 iPad checks and final packaged-byte measurement remain outstanding.
