# Wildlife, water traversal and Seabreacher porpoising

## Scope and access

This candidate is enabled by `VITE_BELLE_WILDLIFE_PREVIEW=1`. It adds shoreline water, fish, birds, exactly six white-tailed deer, dog commands and swimming, player swimming and rock contact, and access to the isolated Seabreacher Z dive lab. The ordinary build retains its existing scene when the flag is absent.

The Nature Center enclosure and shallow beach support geometry are authored game habitat. The six deer are a requested game population, not a claim about the current real preserve. Beach swimming is restricted to validated shallow-water entries and their supported shelf; it does not infer survey depths across the Detroit River. Geographic Seabreacher driving still requires its original coverage and collision evidence. Training porpoising does not authorize geographic operation.

Use the Guide's **Island wildlife** actions to visit the beach, the Nature Center preserve and native birds. Enable the Boerboel in Settings. Tools contains the companion command panel; close the menu to resume movement. Wildlife Guide travel uses the ordinary validated travel action and preserves an anchored dog until Come or Chase releases it.

## Player and dog controls

| Control | Behavior |
| --- | --- |
| Dog Sit, Stay, Lay | Preserve the dog's horizontal coordinate and heading, stop pursuit and pathfinding; Come or Chase releases the hold. |
| Dog Come | Recall to the player's current local game position and invalidate pending pursuit generations. |
| Dog Chase | Select an eligible nearby deer or bird, request a collision-constrained worker route, and refresh interception every 200 ms. |
| Dog Swim / Shore | Approach a verified beach entry, paddle into supported water, or return through a validated dry exit. |
| Player U / Swim button | Enter water through a supported beach route or tread water when already immersed. |
| Player C / Dive button | Dive while retaining clearance from the actual shelf or rock floor. |
| Player Space / Surface button | Return toward the water surface. |
| Player E or R / Return to shore | Navigate to a supported exit and validate the ground transition. |
| Player movement controls | Steer and move in water; body immersion selects locomotion. |
| V | Switch the normal first/third-person camera; the camera's own water contact selects underwater optics. |
| Inspect Seabreacher Z | Open the isolated dive lab while preserving the swimmer's paused position. |

Sit, Stay and Lay take priority over follow, water-route buttons and look-at behavior. A hold entered while afloat retains buoyancy rather than disabling water support. Water tags describe traversable water; riverbed, shore rocks, trees, walls and preserve gates remain physical solids. Public pet-command events carry a validated command only; coordinates and pursuit targets come from the game.

The dog switches between terrestrial gait, wading and paddling, and its wet coat dries over 30 seconds of running simulation. Paused menus, interiors and the dive lab do not advance that drying interval. Player swimming uses the existing authoritative on-foot controller through a bounded, validated handoff; a rejected handoff holds the water state instead of dropping through the normal land controller.

## Rocks and shoreline contact

Rock support samples immutable copies of the actual near-mesh triangles, using the same Float32 placement matrices as the renderer. An 8 m spatial index supports downward contact and swept queries. Near-artwork selection changes the contact profile when the authored asset changes; distance LOD and frustum culling never turn off its physical collision.

The dog uses traction 1.45 on supported rocks, body attitude fitted to four real paw supports, bounded clambers and continuous body sweeps. Four independent two-bone paw IK chains solve after the model's gait animation. Sole offsets are calibrated from the shipped skinned mesh, and stance contacts retain their world position. A continuous triangle-versus-sole-footprint query detects interior ridges that sparse point rays can miss; corrections start from the anatomically reachable solved pose. Ordinary planar contact remains within 24 queries, while complex rock contact has a fixed 68-query limit. Unsupported steep surfaces and other solids remain blocked. Exit transitions require a valid downward contact instead of assigning a terrain height across an obstacle.

For the High-quality rock interaction, use **Visit shoreline rock**, tell the dog **Stay**, use **Visit far side of rock**, then choose **Come**. The Guide resolves the current rendered artwork when used and validates both dry player destinations; it never changes graphics quality or overrides the held dog's position. The final regression exercises the actual imported rock and shipped skinned paws at 20, 30, 60 and 120 Hz, including three previously failing Stay durations at 20 and 60 Hz.

## Wildlife and water rendering

| System | Candidate budget and behavior |
| --- | --- |
| Deer | Exactly six brown white-tailed deer, including a juvenile, inside the authored fenced preserve. Idle, graze, alert and flee states; full-body boundary margins and tree avoidance. |
| Birds | 24 red-winged blackbirds, belted kingfishers and great blue herons, with supported perches, continuous startle launches and species-dependent flight/wing motion. |
| Fish | 28 planned schools containing 288 emerald shiners, 144 yellow perch, four walleye and two lake sturgeon. School envelopes stay inside validated water and below the displayed surface. |
| Shoreline | Complementary opaque river and translucent beach patches, graded shallow-water absorption, sediment detail, no overlapping opaque water cover at the beach. |
| Animal simulation | Behavior at 15 Hz, chase requests every 200 ms, at most 64 new navigation cells prepared per tick. A dedicated worker performs pursuit planning; unavailable worker paths hold safely. |
| Wildlife rendering | Frustum and distance culling, real near/middle/far instance LOD, 30 Hz matrix upload budget, bounded instance counts. Reduced motion retains behavioral state with stable poses. |
| Player underwater camera | One scene capture and one screen-space pass, displayed water contact, IOR 1.333 refraction, depth absorption and a refractive meniscus. No added blur or depth of field. |

Native species selection is based on regional habitat records, not a claim that every modeled individual occupies the mapped island today. Reference sources: [Michigan DNR yellow perch](https://www.michigan.gov/dnr/education/michigan-species/fish-species/yellow-perch), [USFWS emerald shiner](https://www.fws.gov/media/ecological-risk-screening-summary-emerald-shiner-notropis-atherinoides), [USGS Detroit River lake sturgeon](https://www.usgs.gov/publications/lake-sturgeon-response-a-spawning-reef-constructed-detroit-river), [Michigan DNR southern Michigan birds](https://www.michigan.gov/-/media/Project/Websites/dnr/Documents/Education/visitorcenters/southern_Michigan_guide_to_birds.pdf?rev=dc88af116dc04df79f1ad964ecaedc34), and the [2014 Belle Isle ecological report](https://mnfi.anr.msu.edu/reports/MNFI-Report-2014-04.pdf).

## Seabreacher porpoising

Open **Seabreacher Z · Dive lab**. In the training basin, hold Q to reach approximately 8 m depth, then hold B or the visible **Hold Breach B** control. The model must reach at least 8 m/s both vertically in world space and along the sampled water-surface normal. The airspace and exit path must also be valid.

The controller explicitly transitions through Surface, Submerged, Breaching, Airborne and Impact. Submerged ascent assists a requested launch; flight retains velocity and applies gravity at 9.81 m/s². Pitch follows the trajectory and turns downward toward the apex. Re-entry uses the relative impact angle to damp steep entries more strongly, followed by a 0.5 second continuous ramp in pilot authority. Emergency or environment-loss handling retains airborne gravity and continues recovery/effect clocks; unverified horizontal movement is stopped.

Training physics samples the exact triangles of the displaced water plane. Cinematic rendering and physics share one wave clock and wake state. Surface effects use fixed pools of 96 droplets and 12 water sheets, with at most two additional draws. The review exposes actual launch velocities, surface normal, altitude, state, control recovery and event counts for read-only evidence.

The imported cinematic controls retain the explicit native-resolution and fixed 3840 × 2160 HDR review modes. The fixed 4K target is independent of UI scaling; display dimensions are recorded separately so a 1440p window is never reported as a native 4K display. Cinematic water includes layered waves, wake displacement, sun-dependent caustics, depth absorption, particulate, localized glows and cockpit glass refraction. Terrain filtering requests 16× up to the device's reported capability. Review chrome removes the modal backdrop blur. These isolated review settings do not lower the ordinary world's 1440p quality.

## Validation and evidence

Run `npm run check`, `npm test`, and a preview-enabled build. The original test chain is retained, with `test:wildlife` and `test:seabreacher` appended. Historical collision-source fixtures remain unchanged; the additive projection is exact, pinned and tested against mutations in the new integration paths.

`.github/workflows/belle-wildlife-evidence.yml` builds the exact commit on macOS, launches native Chrome Metal at 2560 × 1440 with High quality and all current detail flags, and exercises shipped controls in normal and reduced-motion modes. Its 90-second foreground input gate keeps the existing p95 frame-time limit of 50 ms and zero frames over 250 ms. A performance failure is retained while later functional stages continue, so visual or behavioral success cannot erase a failed frame budget.

The harness records GPU-complete screenshots, normal UI actions, real worker execution, model/pose evidence, deer containment, dog anchors and recall, water entry/exit, camera immersion, breach/recovery and a separate true 3840 × 2160 cockpit capture. It rejects source/build mismatches, software rendering, scene-reduction flags, missing assets and incomplete stages. A separate native 4K viewport and drawing-buffer check distinguishes internal rendering from final display output.

The opt-in `?wildlife-evidence=1` hook is read-only. It is unavailable while real GPS follow is active and remains unavailable after real location has influenced wildlife in that session. A reload is required before recording local wildlife evidence. Game progress, network messages and ordinary performance profiles continue to use the parked authoritative simulation pose.

CPU tests and a successful build do not establish native GPU compilation, visual approval, physical-device compatibility or the sustained 1440p frame budget. Those claims require the corresponding newly generated native workflow artifacts; prior Seabreacher artifacts retain their original source identity.

### Native capture findings and follow-up repairs — 4 December 2026

[Native run 47273252534](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47273252534) tested commit `bb8e1f40e272c4f19ea0f3f96e9c98f507be4e2b` with native Chrome Metal. Both modes failed acceptance. The recorded results remain the baseline; the following repairs do not retroactively change those reports.

| Original 1440p High capture | Normal motion | Reduced motion |
| --- | ---: | ---: |
| Foreground duration | 90.3532 s | 90.3004 s |
| Frames captured and retained | 929 / 929 | 903 / 903 |
| Frame-time p95 | 150.0 ms | 149.6 ms |
| Intervals over 250 ms | 4 | 2 |
| Invalid intervals | 1 | 1 |
| Hidden time / visibility interruptions | 0 / 0 | 0 / 0 |

The six fully successful functional stages covered dog swimming and wet return, native bird perch/flight, anchored commands and recall, dedicated-worker pursuit and recall, hero swimming/diving/shore return, and the separate 3840 × 2160 cockpit capture. The normal-motion run also captured an actual airborne breach and splashdown before its swimmer-position comparison failed. These are functional and rendering receipts, not artistic approval or a performance pass.

The continuation repairs address specific native failures:

- **Clock and focus accounting:** the intentional zero-duration clock-reset render is excluded at its explicit measurement boundary; genuine subsequent invalid intervals and long foreground stalls remain counted. The input observer counts top-level window focus loss, while ordinary element focus changes within Tools and Settings do not count as background interruptions. Its counters bracket the actual movement window.
- **Fish view:** ordinary right-turn input looks along the existing shoreline schools. The same requirement for at least two visible schools is checked before and after the GPU-complete screenshot; fish density and culling are unchanged.
- **Preserve interaction:** after a visible alert, ordinary walking follows the exterior perimeter beyond the alert radius. The inspection observes natural grazing until a deer is within reach of an exterior worker-navigation cell, aligns on that side, and issues Chase. The dog uses its normal worker path to approach the closed fence while the player stays outside the flee radius. The capture requires visible fleeing deer, a completed worker result, an unchanged player position during the chase, and the dog remaining outside the enclosure. Come then ends pursuit while containment observation continues. Exactly six deer and zero escapes remain required throughout.
- **Rock Guide arrival:** a normal RideCore dismount places the person 0.68 m beside the parked wheel. The Guide now plans and collision-validates the wheel's parking point so the person arrives at the authored rock waypoint. Held dog anchors and actual High-detail rock contacts are preserved.
- **Dive-lab handoff:** the swimmer exposes actual residual speed for a stationary-state check. Optional module loading pauses the island from the click onward, with cleanup on success, cancellation or failure. The harness waits for the visible modal before focusing its controls.

The genuine approximately 150 ms p95 remains unresolved by these functional and accounting repairs. The original foreground frame gate still requires p95 ≤ 50 ms and zero intervals above 250 ms, with High quality and all detail flags. A separate instrumented native trace is collected after a primary failure to attribute renderer, browser and GPU-process costs. That trace is explicitly diagnostic and cannot replace or override the original acceptance result.

### Native 4K capability-cache experiment — rejected

[Native run 47373946419](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47373946419) tested candidate `c9e8521fbdbdefc5ba8d0e4447cacc3ce4e0b29b` against the original effect from `70a3446807eb61eb14994b240957939b54a077d5`. Both motion settings retained the full four 45-second A/B/B/A timing blocks, with 90 measured seconds per variant and no timing-integrity errors. The original predeclared gain rule required at least 1 ms and 5% lower mean render CPU time, both candidate block means below both baseline means, no worse actual-render p95, and no increase in intervals over 250 ms.

| Native 4K fixture | Original mean render CPU | Cache mean render CPU | Change | Actual-render p95, original → cache | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Normal motion | 76.557 ms | 73.595 ms | 3.869% faster | 100.5 → 87.2 ms | Below the required 5% gain |
| Reduced motion | 72.468 ms | 76.161 ms | 5.097% slower | 92.6 → 97.3 ms | Regression |

The cache is rejected and the runtime effect is restored byte-for-byte to the original implementation. Its cache-specific tests and automatic comparison job are retired. The original 1440p native wildlife job, full-detail settings, 90-second duration, p95 ≤ 50 ms limit, zero-stall budget and separate 4K cockpit UI inspection remain unchanged. Both unfavorable native comparisons and every scheduled observation remain in the run artifacts. The manual comparison tools remain for a future declared candidate; a native invocation refuses to launch a comparison when the current effect is identical to its pinned baseline. Compile-only checks remain available.

The first four parity cases in each motion setting—chase, cockpit, portrait cockpit and native-target reset—had zero changed pixels and matching matrix, instance-matrix, state and draw-count receipts. Both context-restoration cases timed out after actual context loss, leaving lifecycle parity and later mutable-guard observations incomplete. No full lossless certification follows from these partial parity results. The test fixture now yields to a new task before requesting restoration, as the [WEBGL_lose_context specification](https://registry.khronos.org/webgl/extensions/WEBGL_lose_context/) requires the lost event to finish first; its 30-second restoration timeout and required native restoration event remain unchanged. This repair does not change or retry the rejected cache's timing verdict.

The two immutable capability queries together cost only approximately 0.0445 ms per original normal-motion frame and 0.0383 ms per reduced-motion frame. The unchanged framebuffer-status call accounted for approximately 74.35 ms and 70.01 ms of synchronous call wall time. Those observations identify a waiting location, not GPU execution time or proof that the validation itself is redundant. Live target safeguards remain intact.

### Run 7 full-world native result

The same run's reduced-motion 1440p High capture retained p95 **150.2 ms** and **six intervals over 250 ms**. It passed shoreline fish/depth, dog swimming and wet return, all six deer's grazing/alert/flee/containment, held commands and recall, worker chase, actual High-detail rock traversal, hero swimming/diving/shore return, Seabreacher breach/recovery and the separate native 4K cockpit inspection. The bird-flight screenshot's original before/after visible-state assertion failed. The normal-motion wildlife job was cancelled and supplies no new acceptance evidence.

The bird Guide now derives a validated dry stand and heading from the entire mapped two-perch circuit. The previous view framed only the first perch and lost the outbound flight through the top of the normal camera. Actual map, RideCore dismount and wildlife-controller regressions reproduce the old loss and keep both perches and the whole natural circuit in view at 60 Hz normal motion and 20 Hz reduced motion. Camera settings, bird routes, behavior, culling and observation timeouts are unchanged. Failed screenshot attempts now retain their original before/after state and failure receipt while remaining excluded from successful captures.

The supplemental reduced-motion capture retained a full manual profile and CPU samples, but its raw JSON trace exceeded the 384 MiB transfer limit. The retained prefix is explicitly incomplete; its diagnostic timing cannot replace the independent failed frame gate. Follow-up collection uses bounded gzip transport, retaining both the compressed bytes and exact decoded JSON with hashes and the existing complete-document, source, marker-clock, browser/GPU-process coverage and data-loss checks. Graphics, simulation and collision behavior are unchanged by that collection repair.

The retained diagnostic prefix is 402,653,184 bytes with SHA-256 `262e8010075db2ff1ac8afb99fcecc8ebb4172033a81a15506ef57c31ca12500`. Intact events map a 90.377595-second trusted W-input span with a 66-microsecond marker-clock spread. For its worst 518 ms diagnostic interval, the preceding measured callback took 26.3 ms, including 16.6 ms rendering. Retained graphics-service scopes include a 338.830 ms game-renderer-associated GPUTask followed by a 134.802 ms SwapBuffers scope containing a 127.314 ms IOSurface/Dawn scheduling wait. These overlapping or nested wall spans are not additive and are not hardware GPU execution timings. The missing tail prevents complete cross-thread attribution. The CPU profile also retains 2,191 negative time deltas; analysis uses unweighted sample counts and does not clamp, reorder or silently repair those values. No additional rendering optimization is established by this partial evidence.

Shared branch updates leave an active native run intact so its scheduled samples can finish; the latest queued revision follows it.

### Run 8 — complete reduced-motion trace and chase continuity

[Native run 47396545914](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47396545914) tested exact commit `d52a1632ca58084ac71b89994d95bd3dfb6097e0`. Both source-aligned native Chrome Metal captures retained High quality, 2560 × 1440 output, the original foreground input and complete-sample checks, and the original performance limits. Neither passed performance acceptance:

| Motion | Primary p95 | Intervals above 250 ms | Maximum interval | Interaction stages |
| --- | ---: | ---: | ---: | --- |
| Normal | 100.5 ms | 2 | 332.7 ms | 9 of 10 passed; worker-chase capture failed |
| Reduced | 147.9 ms | 5 | 805.7 ms | All 10 passed |

The rounded display values above do not replace the original unrounded records. Different motion settings and independent runs are not a controlled optimization comparison. The bird's original pre/post capture predicates now pass in both settings. The six-deer preserve, dog swim/held commands, High-detail rock contact, hero water transitions, breach/recovery and native 4K cockpit checks passed. No browser errors or failed asset requests were recorded.

The normal worker-chase screenshot retained `chase` mode, generation 17, a stationary player and six contained deer, but its selected target cleared from `deer:4` to null while navigation revision changed from 3 to 4. One behavior tick later the target was reacquired. The actual controller, navigation builder, worker planner and collision-swept movement reproduce this approximately 0.2-second interruption. The follow-up keeps a still-eligible selected animal through local navigation-window replacement while clearing every old waypoint. Movement resumes only after a response matching the current command generation and navigation revision. The worker's unchanged eligibility rule is shared with the controller; departed, airborne/ineligible and out-of-range targets, failed workers, recall and hold commands still clear pursuit. The native capture predicates, timeouts, 15 Hz behavior cap and 200 ms planning cadence are unchanged.

The gzip transfer retained every exported byte in both diagnostic captures. In normal motion, Chrome nevertheless reported recording loss: its 128 MiB primary trace buffer was exactly full, with 10,784 discarded chunks and no overwritten chunks. The complete 639,861,151-byte JSON document has SHA-256 `bd9cc51db2310b000181870793d6f617e4cd48cd5077d16bb1a990cdff9b745c`, but lacks the native W-up marker and approximately the final ten seconds of renderer activity. Its collection remains incomplete. At the observed 4 KiB mean written-chunk size, attempted recording volume is estimated at 170.125 MiB. The follow-up reserves a bounded 256 MiB recording buffer; categories, duration, 384 MiB compressed transport cap, 1 GiB decoded cap, deadlines and every no-data-loss/coverage guard remain unchanged.

The reduced-motion diagnostic is fully collected: 2,224,352 events in 394,111,494 exact decoded bytes, SHA-256 `94e5af874f3622c69c96748de3e6bd08be22a89cd7890c56ab2ab731467ef3a6`. All collection checks passed, Chrome reported no data loss, the native trusted-input span is 90.186358 seconds, and the three marker offsets differ by at most 77 microseconds. This enables complete source-aligned trace analysis; its instrumented 134 ms p95 does not replace the independent primary failure. The CPU profile's 2,180 negative time deltas remain unchanged and must not be converted into invented weighted CPU time. Numeric graphics-flow IDs exceeding JavaScript's safe-integer range require integer-preserving parsing of the original trace for exact joins.

Integer-preserving analysis uniquely connects all ten selected slow intervals to native frame records and the shipped game callback. For the worst 271.2 ms profile interval, the preceding native animation callback spans 124.039 ms wall time and 52.697 ms thread CPU; its end precedes the next callback by 102.871 ms. Explicit cross-process flow `133627` connects a flush inside that game callback to the game's GPU-process WebGL handler after 442.409 ms. Its endpoint occurs 298.003 ms after the next callback starts. This establishes queued dispatch/service latency, not physical GPU execution time, the duration of a single frame's wait, or a removable operation. Independent original-byte checks confirm the frame and flow joins. Nested and cross-thread durations must not be added.

The complete trace and existing submission receipts do not establish a state-equivalent adjacent draw pair suitable for lossless coalescing. Shared geometry pages alone do not establish matching materials, transforms, uniforms, targets or callbacks, and the existing cost-ranked samples are not a complete ordered draw stream. No speculative draw merge or further runtime performance change follows from this evidence. The original performance failure remains open.

Both native rock-contact images crop most of the dog and paws below the viewport despite valid contact receipts. The follow-up sets the far-side Guide's ordinary camera orbit to `Math.PI - 0.442`, facing back across the rock while preserving the exact person arrival, heading, held-dog anchor, recall route, field of view, follow distance, pitch and physical camera-obstruction checks. The regression executes the shipped Guide, camera and companion-relocation functions. It checks 860 actual animated High-detail contact frames at five desktop/phone/tablet aspects, including 320 × 568, for 4,300 whole-dog and paw envelopes. The largest projected extent is 0.939361946 within the test's ±0.94 framing bound. A separate actual-hero geometry check records zero occlusions across 7,712 paw-center rays, with torso-hit positive controls. These CPU geometry results require a fresh native screenshot before approving the revised composition.

Functional telemetry is not visual approval. The wide bird images do not establish fine wing-animation fidelity, the water/sand transitions still need visual review, and the noon 4K capture has no active lamp glows and therefore does not demonstrate localized bloom. These limits remain distinct from the passing interaction predicates and native 4K dimensions.

The follow-up source passed the complete local chain: 2,757 tests passed, four existing skips, zero failures; TypeScript checking and the build with all seven detail flags also passed. These results cover the chase, camera and diagnostic-buffer changes, not a new native performance verdict. The original run 8 artifacts and the frozen analyses are retained separately from this follow-up source.

### Run 9 — chase confirmation, visible rock contact and complete traces

[Native run 47407393034](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47407393034) tested exact commit `7d160c6759817ec29bb6c44a66e8e78e3c251457`. Both primary captures retained native Chrome Metal, 2560 × 1440, High quality, cap 60, complete foreground samples and the original 90-second gate. Neither passed performance acceptance:

| Motion | Primary p95 | Intervals above 250 ms | Maximum interval | Interaction stages |
| --- | ---: | ---: | ---: | --- |
| Normal | 166.8 ms | 8 | 616.4 ms | 8 of 10 passed; bird perch and rock-contact captures failed |
| Reduced | 133.4 ms | 3 | 649.4 ms | All 10 passed |

Both worker-chase stages now pass, including dedicated-worker execution, continued replanning, recall cancellation and late-reply observation. The native navigation revision stayed at 3 during those stages, so this run does not reproduce run 8's revision-3-to-4 edge; the actual-controller regression remains the evidence for that edge. Both modes retain exactly six deer inside the closed preserve and zero escapes. There were no browser errors or failed asset requests.

Both original rock-contact PNGs now show the whole dog and its contact area inside the viewport, separated from the hero. Reduced motion passes the original capture and subsequent four-paw ground-return checks. Normal motion's retained failed attempt shows ordinary descending clamber: support changes from `boulder:31` to ground while the screenshot is acquired. Its total capture receipt is 2.236 seconds, including a 228.1 ms fence/two-RAF subsection. The remaining time includes frame-counter polling, snapshots, screenshot preparation, acquisition, transport and file writing; it is not all attributed to PNG compression. The failed image and its pre/post states remain excluded from successful evidence.

A separate local CPU experiment rejected using Stay to hold the rock shot. Although the completed-landing anchor and subsequent recall worked, Stay blends the sitting pose with paw IK disabled, leaving the sampled soles approximately 45–88 mm above the rock. Those scratch observations are not native output or a repaired interaction receipt. No Stay workaround or runtime animation change is applied here.

The normal bird stage failed before writing its perch PNG. The bird remained visible but had already transitioned to flight at the GPU-complete pre-check (`visible=1`, `perched=0`, `flying=1`, `startles=0`). That attempt lasted 2.716 seconds; its 477.8 ms fence receipt covers only the fence/two-RAF subsection. The follow-up harness waits for an observed natural flight-to-perch transition under the existing single 45-second deadline. Flight observation starts from the successful perch capture's actual post-state and waits for the next visible flight under its own unchanged deadline. Registered receipts retain the initial/latest observations, observed phase edges, acquired state and failures. No phase is inferred from wing deflection, reset, frozen or retried. Bird behavior, visibility, culling, camera settings and screenshot pre/post predicates remain unchanged. Seven focused tests cover 144 acquisitions through the authored bird cycle; a fresh phase can still expire during a sufficiently slow capture and must then fail normally.

The bounded 256 MiB recording buffer yields two complete supplemental traces with no reported recording loss: normal retains 1,957,385 events / 350,438,851 decoded bytes, and reduced retains 2,760,554 events / 483,800,179 decoded bytes. Exact source, served bytes, marker alignment, input coverage and complete-collection guards pass. Their instrumented timing cannot replace the independent primary failures.

Integer-preserving analysis associates the shipped callback with native frame events. The worst reduced diagnostic interval is 399.5 ms: its preceding callback spans 26.758 ms wall / 25.627 ms thread CPU, followed by 372.862 ms until the next callback enters. Within that gap, a game-associated WebGL command-buffer service span lasts 257.889 ms wall / 5.362 ms thread CPU, and a later IOSurface/Dawn scheduling wait lasts 86.580 ms wall / 0.024 ms thread CPU. These observations are not hardware GPU execution times; overlapping or nested spans are not added. The records do not expose an individual GL opcode or resource/input identity responsible for the delay. Both complete traces show one world render per accepted frame and no observed shader compile/link/status calls. No removable operation or accepted lossless renderer optimization is established.

Native 4K dimensions and functional water receipts still do not establish artistic approval, localized lamp-bloom fidelity or physical iPad compatibility. The original p95 ≤ 50 ms and zero-intervals-above-250-ms gate remains open. All four original artifact ZIPs, including failed attempts, and the frozen exact analyses are retained in `belle-isle-native-run-47407393034-evidence.zip`; later capture-helper work is not represented as run 9 output.

### Follow-up capture qualification

The capture helper acquires the PNG in memory, validates its header and dimensions, and immediately observes the live post-state before hashing or writing the file. Every acquired buffer is retained even if its dimension validation, CDP detachment, post-state read or pose predicate fails. A failed post-state is not retried. File-write failures also prevent a successful screenshot receipt. Separate timings identify the existing rendered-frame-counter polling, native fence wait, two paint opportunities, image acquisition, post-state read and file write. The original greater-than-two-frame counter guard, polling cadence, 60-second fence deadline, two RAF callbacks, live pose predicates and 180-second image deadline remain intact.

Chrome's `optimizeForSpeed` PNG path is a conditional capture candidate, not an accepted renderer optimization. After the original 90-second window and its first successful baseline image, a separate blank page in the same verified native browser displays that retained image at 1:1, 2560 × 1440 and DPR 1. The fixed A/B/B/A comparison retains four observations per block, every acquired PNG, unchanged DOM/focus/dimension receipts and every unfavorable result. There are no discarded warmups or replacement fixtures. Qualification requires zero changed decoded RGBA pixels against both the retained source and the baseline, at least 10 ms and 5% lower mean acquisition time, and both candidate block means below both baseline means. A 180-second calibration watchdog closes only the separate calibration page; incomplete planned observations remain recorded and cannot qualify.

The harness restores and verifies the actual game's foreground focus, High/60 settings and native 1440p buffer before enabling a qualified method. Its already-frozen primary performance result is hash-checked before and after calibration. Failure, incomplete parity or insufficient gain keeps the baseline capture method; a later live capture failure is retained without a baseline retry. The 3840 × 2160 cockpit capture always keeps its original Playwright path because this calibration proves only the 1440p fixture. Static image equivalence does not certify dynamic pose freshness, live screenshot latency, native game frame-time improvement or artistic quality.

The follow-up local wildlife suite passes all 134 tests with zero failures or skips; TypeScript checking and changed-script syntax checks pass. An independent `pngjs 7.0.0` decode matches every RGBA byte from the strict proof decoder for retained 2560 × 1440 rock and 3840 × 2160 cockpit images. Local browser calibration remains blocked because the installed Chromium wrapper's executable and Playwright's cached browser are absent. Its report retains all 16 planned slots as not-run, null timing values and an unqualified verdict. These checks do not establish native acquisition gain; the next exact-source native workflow must qualify or reject the candidate in each motion mode.
