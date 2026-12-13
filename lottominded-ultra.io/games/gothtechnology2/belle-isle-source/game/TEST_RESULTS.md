# Belle Isle test evidence

## PR #429 · native desktop and physical Safari · 2026-12-12

GPT-6 Codex tested the two-flag candidate at `b0440801` on the #419 base. The later #433 trailer update was outside this build.

- The original 90-second full desktop ride passed on Windows Chrome, RTX 3080, D3D11, High, One wheel. It recorded 5,350 frames over 89.98 active seconds, p95 16.8 ms, maximum 33.5 ms and zero intervals above 250 ms. The synthetic GPS checks passed with zero such stalls in the off, marker and follow windows. Free space stayed above 590 MiB in two-second samples. This single pass does not explain the earlier stalls.
- Physical Safari on iPad13,4 (27.0.1) rendered all three canyon sites on Apple GPU with the flat bed hidden, no WebGL errors and no context loss. The Perch skin decoded. The deterministic sighting changed 7,950 pixels against its hidden control.
- The full-island Safari test did not reach a measured ride. The default opening remained on the model-loading label for 150 polls. Selecting One wheel early advanced to rider-shadow preparation before the USB observer timed out. The follow-up could not acquire Safari automation. These observations do not establish the cause.

Release remains on hold pending full physical gameplay, matched High/Ultra views, complete Pages sizing and CI.

## PR #429 · river browser verification · 2026-12-12

GPT-6 Codex integrated main through #419 (`6c386b0a`), including the #431 startup changes. The component server previously skipped the reel URL definition, causing a Perch image decode error. The corrected fixture requires the decoded skin and checks that the sighting changes visible pixels.

- Windows, Node 24.16.0, matching game and parent lockfiles. TypeScript passed. All 167 tests passed without skips on `0afa939a`, covering 55 river, 23 startup, 55 related audio, vessel and water checks, plus 34 canal and waterfront tests. The byte checks used the repository's LF files. Removing exactly five exploration additions restored the shoreline world byte for byte. Mutations inside or adjacent to the additions failed to qualify.
- Chromium 149.0.7827.55 with SwiftShader passed all seven cases without page or console errors. All three sites rendered with the old bed hidden. The sighting changed 10,465 pixels at 1280 × 850. Surface, pause, reduced motion and a 390 × 844 viewport passed. The phone viewport is emulated.
- The build with both river flags enabled passed on `f2b84505`, including lossless landmark packing. The game output measured 391,924,606 bytes. Subsequent changes affected only tests, workflow and documentation. The complete Pages package remains unmeasured.

**Release remains on hold.** The earlier full 90-second High ride at `bad64704` (through #428) on RTX 3080 / D3D11 recorded 3,630 frames, p95 33.5 ms, 12 intervals above 250 ms and a 1,433.4 ms maximum at MacArthur Bridge. Synthetic GPS functional checks passed. Free storage briefly reached zero during the subsequent GPS checks. This run does not establish the cause of the stalls. Repeat the original profile with adequate space on the latest candidate.

The paired iPad's Safari automation session was occupied, so there is no physical-device result. Matched High/Ultra views remain outstanding. The current candidate's graphics menu offers Automatic, Smooth and High.

## River canyons and rare creature · isolated candidate · 2026-12-12

GPT-6 Astra Pro implemented the corrected underwater canyons/valleys request on base `9f0717c1946be1c9b68c20c4f9425f812c3f2f99`, in an isolated local `upgrade-redesign` checkout. The new feature remains opt-in (`VITE_BELLE_RIVER_EXPLORATION=1`). See [implementation, materials and review commands](docs/detroit-river-canyons.md). Blender 4.3.2 produced the editable terrain, rigged creature and four-second swim loop; Higgsfield supplied the two base-color maps.

- TypeScript passed. `npm run test:river-exploration` passed **55/55**, zero failures or skips, covering exact triangular floor sampling, visible/collidable floor agreement, conservative vessel clearance, actual-terrain route validity, rare encounter timing, pause/reduced motion and bounded gesture-owned audio.
- The candidate build with both river flags passed. Lossless landmark packing reported a successful round trip. This is a game-component build, not the complete Pages inventory. The generated build-duration-only change was restored.
- All **38,993** exported Blender terrain vertices match the authoritative float32 grid with **0 m** height error; all triangles face up. The four-second loop endpoint error is approximately `1.04e-18`. [Geometry evidence](docs/river-exploration-geometry-verification.json).
- Local browser rendering is unverified: Chromium is absent, and its standard Playwright download returned network HTTP 403. The new `belle-river-exploration.yml` workflow renders the actual component, assets and shaders without deploying. Blender previews are labelled asset renders.
- Reconciled current main `0db39b44242bade70a3fc069fe07c831283f8e1e` after trailer PRs #426/#427. Kept its startup presentation behavior and the new aquatic audio update. TypeScript, the same 55 river checks, **21/21** trailer/startup tests and the candidate build passed again.
- No native 90-second performance result, matched complete-island High/Ultra result, physical M1 iPad pass or complete ≤1,024 MiB Pages qualification is claimed. Original release limits and existing acceptance drivers are unchanged.


## PR 408 · Prepare the selected vehicle lighting · 2026-12-12

GPT-6 isolated the effect of the default bike lights on surrounding materials. The new covered pass submits the selected bike and its surroundings before normal vehicle preparation, restoring visibility and renderer state even if the context is lost. No timers, lighting choices, full validation passes or release thresholds changed.

The [original staged desktop walk](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49038345209/job/150840980903) on isolated commit `a2970e35` advanced past the previous timeout, completing two passages, two contacts and eight captures without errors. With #417's startup reel restored, TypeScript and 388 focused checks passed locally. This evidence does not establish sustained gameplay performance or GPS restart reliability. Repeat the original native checks on the combined source. Release held.

## PR 408 · Startup reel integration · 2026-12-12

GPT-6 combined the startup reel in #417 with the existing Metal work. TypeScript and 385 focused checks passed locally. Windows denied symlink creation for the separate thumbnail recovery fixture. The [upstream Linux fixture](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49040507165) passed on #417.

The following results belong to the earlier `4f4fd0b0` build. The [desktop](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49026305818/job/150817722618) and [phone-layout](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49026305818/job/150817722594) startup probes completed 15 and 14 views. Every view kept one 3,000 ms deadline. The longest waits were 883.7 and 559.4 ms. The [staged hoverbike](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49026305818/job/150817722555) timed out after Start, with two more visible spotlights and 475 programs before the launch draw versus 248 after the previous view.

The [Mac production settings](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49026738853/job/150806670504) reached 133.2 ms p95 with two stalls above 250 ms on the original 90-second ride. GPS restarted successfully. The [regular build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49026305880/job/150803951097) and [river validation](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49026305785/job/150805513363) both lost WebGL during the second launch. Windows RTX 3080 passed at 16.8 ms p95 with a 33.5 ms maximum. The [Pages package](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49026305781/job/150810355412) measured 1,015.5 MiB. Deployment was skipped. Repeat verification on the combined revision. Release held.

## PR 408 · Detroit River integration · 2026-12-12

GPT-6 reconciled `000aaa2e` with `615b0772` including #409 and #415. The Metal bridge pass keeps the berth light selection. The river timer still starts immediately before island lighting and includes river post-processing. The GPU deadline remains 3,000 ms. Local TypeScript and 325 focused tests passed. Repeat startup, the staged hoverbike entrance, the original 90-second ride and the GPS restart on the combined source. Release remains on hold.

An isolated [earlier production test](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49019311630/job/150777791173) of `1e17b8bd` measured 117.1 ms p95 and six frames above 250 ms. GPS restarted without context loss. [Submitting the hoverbike colour bindings early](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49019265134/job/150788035289) still timed out on the launch draw at (0, 0) after 3,004.9 ms. That experimental change is excluded. The results predate the Detroit River merge.

## Full-reel startup release · December 12, 2026

GPT-6 Codex isolated the ride chooser and preload changes from the development
branch on production base `615b0772`. The two additional river rides use the
same build switch as the river renderer. The opening menu now reads that switch
without importing Three. The automatic four-scene reel and graphics handoff
remain intact. The production release excludes unrelated development features.

Before integration, local Chrome tests on Windows measured the median time to
install the seven decoded thumbnails at 990 ms across three emulated phone
visits, down from 5,969 ms. Two desktop runs with all scenes reached Ready at
66,941 and 56,469 ms, down from 76,073 and 79,658 ms. See PERFORMANCE_BASELINE.json
for the throttle settings. These development measurements do not establish
production timing or physical device performance.

The production-based candidate at `47a0756e` passed the original 90-second
High desktop ride on Windows Chrome 158 with an RTX 3080 at 1440 × 900.
It recorded 5,389 frames, 59.88 FPS, p95 of 16.8 ms and a maximum of 33.4 ms.
The ride and all three synthetic GPS samples had zero stalls over 250 ms.
The local client used all seven Pages flags with matching local media.
The HTML hook now also supports packaging checks without a Vite context.
All 49 emitted client files matched the profiled build byte for byte after
that correction. TypeScript and all 117 focused tests passed.

## Higgsfield shoreline materials · 2026-12-12

GPT-6 Codex tested four new color maps totaling 3,071,940 bytes. Earlier shader compilation exposed a reference to a normal before Three made it available. Deriving the limestone projection from world position derivatives fixed that error. The canal comparison passed 13 cases in Chrome on the RTX 3080 and 13 with SwiftShader, including the emulated phone. The focused suites passed 69 tests.

The first desktop High ride on `1f385af7` recorded two 283 ms frames at MacArthur Bridge. The slow steps varied between render submission and a mix of simulation, HUD and submission. Transient host contention was suspected but unconfirmed. All three synthetic GPS checks passed.

The second build on `a9e1d6ee` incorporated the new menus and HUD from #418. Its tree is identical to `153e8ffd` after integrating #416. The local production client used the Pages flags and unchanged packed media. The original 90-second full High ride on Windows Chrome 158 with RTX 3080 D3D11 at 1440 × 900 passed at 59.79 FPS with a 16.8 ms p95, 16.9 ms p99 and 49.9 ms maximum. No frames exceeded 250 ms in the ride or GPS checks. No thresholds or deadlines changed. These results cover Windows desktop only.

Guide travel to Loop, Nashua, Sylvan and Beach loaded all four maps. The banks used three additional textures and no extra draws or render targets. No plants were rejected and the browser reported no errors.

## Canal comparison on the aquatic release · 2026-12-12

GPT-6 Codex integrated only the two canal commits on `615b0772` and tested the code committed as `89e43ac26d8ed63efe9b3561bfe7f5c4b37da15b`. The reports were captured before the local implementation commit. Both recorded the same instrumented input hashes, which match the final source.

The initial standard renderer comparison found zero changed pixels at Woodside. Repeating the same camera on the RTX 3080 showed that the renderer reused a program whose finish uniform remained zero. The correction reuses scene-specific bindings for the banks and water. A later wildlife capture at Sylvan showed a one-unit difference in one color channel on one pixel when a compositor screenshot separated comparisons. The desktop images now come directly from the preserved WebGL canvas. The exact repeat and round-trip hash checks, error assertions, draw counts and collision checks all remain in force.

Loop Canal’s nearest authored margin was 25.36 m from the Guide view. Mapped bank selection finds an edge within 2 m for each Guide camera and sends at most 12 segments. The waterline view exposed sharp intersections between shoal strips. Feathering their ends and sides uses the existing indexed vertex pairs. A test checks their ordering, the existing clock and restoration of the original shader.

With the river and canal flags active, Chrome 158 passed 13 cases on ANGLE D3D11 with the RTX 3080 and 13 on SwiftShader. Each run covered two water renderers, five views, pause and reduced motion, three quality settings and an emulated DPR 2 phone. In all ten camera comparisons per run, the original and enhanced images differed, returning to each finish restored its hash, and the draws, triangle counts and 905 collider records remained unchanged. Neither run reported WebGL or browser errors.

All 45 ecology and 13 shallow water, native fish and aquatic detail tests passed, as did TypeScript. The in-memory production Vite check produced 16 chunks and located the bank, silt, reflection and shoal code. It skipped the runtime asset copy. The local offline slider passed five image-pair checks, keyboard input, pointer dragging and layout checks at widths 390 and 1440. These are component results only. Full Pages package size, gameplay timing, High and Ultra island review and physical iPad checks remain open. There was no publication.

### Initial release test before the startup reel merge

The unchanged 90-second desktop High test passed at `e4fb8bd3` on Windows Chrome, RTX 3080, ANGLE D3D11, 1440 × 900. Across 4,994 frames the game averaged 55.39 FPS with a 33.3 ms p95, 33.4 ms p99 and 66.7 ms maximum. The ride and all three synthetic GPS windows recorded zero intervals above 250 ms. Browser GPS behavior passed separately.

The full game’s Guide reached Loop, Nashua and Sylvan with 12, 11 and 12 nearby bank segments respectively. All three used the new silt and bank shaders with no placement rejections or browser errors. This Windows run used a fresh Vite build with Pages settings and unchanged packed media from the aquatic release. It does not establish physical iPad or Mac performance.

The first Guide check requested an unavailable manual profiling marker. Running the same three destinations through the ordinary game with the ecology observer passed without browser errors. Recheck the combined startup and canal runtime after merging the new base.

## River release and freshwater detail · 2026-12-12

GPT-6 Codex verified the river release at `5a34621e08e744363b100ca0c82e86552e36ccce` on main after the dashboard, patrol and Live Earth updates. Three 90-second High trials recorded 14, 4 and 5 intervals over 250 ms while other test activity overlapped. After waiting for the other headless tests to finish, the original unchanged driver passed on Windows Chrome with RTX 3080 and ANGLE D3D11 at 1440 × 900. The test recorded 5,394 frames over 90.0008 s, 59.93 FPS, p95 of 16.8 ms, p99 of 16.9 ms and a maximum of 33.5 ms. No frames exceeded 250 ms in the ride or any of the three synthetic GPS samples. The red Seabreacher dived to 3.99 m and resurfaced. PR 409 merged at `3825f3f920c4a2b0927385f2f9d075022e430f6c`. Hosted graphics checks have separate results. No Metal or physical iPad certification is claimed.

The follow-up at `a34cf923444ea9c09de563411786b3a943e07c66` uses four generated sheets. The WebP files total 5,663,422 bytes including the derived relief and flex maps. The placement test found 992 plants and 118 floating leaf fragments. The original fish tests, two new aquatic tests, 32 river suite tests, TypeScript and the Pages-flag game build passed. A Three.js inspection at the pond verified ten moving instances in one draw in addition to a reference plane. The game itself completed a red sub dive to 3.99 m, all five views, manual orbit, zoom, recenter and return to the surface with no browser errors. The local build resolves the unchanged external reel assets from the river release branch commit.

The aquatic build passed its own original High profile. It recorded 5,356 frames over 90.2175 s at 59.37 FPS, 16.8 ms p95, 33.2 ms p99 and a 33.5 ms maximum. The ride and all three synthetic GPS samples recorded zero frames over 250 ms. Neither run measures physical iPad performance.

## PR 409 · Detroit River and Boat Club release · 2026-12-12

GPT-6 Codex tested `4730369d698e79eabd0bcc2d6c9747b99d6885d6` after integrating PR 413. Pages enables `VITE_BELLE_RIVER_REALISM=1`. The local production build used the same detail flags. The river workflow built successfully with TypeScript and npm tests. The historical collision checks retain the exact pier plan and reconstruct the three reviewed world edits.

The unchanged 90-second foreground driver passed at High on Windows Chrome, 1440 × 900, RTX 3080 with ANGLE D3D11. The 1,243 m ride recorded 5,228 frames at 58.09 FPS with p95 of 16.9 ms, p99 of 33.4 ms, a 50 ms maximum and zero frames over 250 ms. An earlier pre-413 run on `8de25761` recorded one 266.7 ms frame near the Newsboy statue. A prior disconnected run produced no complete report.

The separate synthetic GPS functional check passed. Its GPS-off sample had eight intervals over 250 ms, with zero in marker and follow. These samples are outside the original ride interval. Hosted macOS frame-target checks timed out waiting for the welcome screen. No Metal or physical iPad acceptance is claimed.

The jet ski left the dock and passed five view switches, drag, recenter, acceleration, turn and reset checks on High. The red sub passed surface camera controls. Its first dive reached 1.5 m with fish visible but did not meet the local 2.65 m check within 45 seconds. The following integration retains both the live weather and river test commands.

## Boat Club fleet, cameras and water · 2026-12-12

GPT-6 Codex implemented the opt-in river update locally on `upgrade-redesign` at `de79b3fab7861a733005286b45e86b19ef0673f3`. See the [ride guide and Blender rebuild notes](docs/detroit-river-realism.md).

- TypeScript passed. The focused serial Node suite passed 269 tests without skips. The boat material fixture used the project esbuild path. The exported Blender GLB and the game asset had matching SHA-256 hashes.
- Across local High previews on Windows Chrome at 1440 × 900 on RTX 3080, the five camera keys selected the expected views on both subs, the offshore boat, hydroplane and jet ski. Boat Club trials included steering, wake emission, R reset, F exit and reboarding. The jet ski cleared the dock after the launch heading adjustment.
- The final red sub run checked screen drag, wheel zoom, Orbit hold, recenter, submerged Chase and Cockpit, fish in the river and surfacing. The in-memory Vite preview reused the local asset manifest and verified staged model blobs. Browser GPU warnings were present. A separate offshore boarding check needed a second observation after a delayed first click.
- Early surface turns averaged 52.30 fps over 90.014 seconds. The 95th percentile was 25.2 ms with three stalls above 250 ms, peaking at 2405.2 ms. The final dive trial averaged 38.17 fps over 90.0091 seconds with p95 of 31.8 ms, 36 stalls over 250 ms and a 1520.1 ms maximum. These local diagnostics do not establish release acceptance. No packaged build, deployment or physical iPad run was performed.

## Seabreacher Z on the Detroit River · local follow-up · 2026-12-12

GPT-6 Codex continued PR #409 locally from `0916d3e2de7b27ebfcff7078b8dca088247bb8d1`. Source commit `58de26a9a4349e70369785ce224fd72f78efd1a6` contains the ride changes. River behavior, controls and qualitative video references are in [the river notes](docs/detroit-river-realism.md). The dive basin was excluded from the river controls. The default flag remains off.

- TypeScript passed. The serial Node 24.16 suite passed 241/241 with no skips. It covered hull dynamics at 30, 60 and 120 Hz, powered breach, collision veto, motion reduction, wake clipping, sprite reuse, water, materials, launch lighting and startup recovery. The project’s esbuild step bundled the boat material test. Running the expanded suite serially avoided a memory exhaustion failure during concurrent browser and test execution. The dedicated `npm run test:river-realism` command also passed all 27 cases, included in the 241.
- An in-memory Vite production build used the six visual options including wildlife and the river opt-in, existing local assets, and staged models verified by Git blob ID. The final browser trial preceded an order-only change to registration of two independent dock callbacks, test additions and documentation. The checked-in startup integration test requires the existing bridge callback registration to remain last. The browser result applies to that local preview, with no exact packaged release claim.
- Windows headless Chrome, ANGLE D3D11 on RTX 3080, High, 1440 × 900, motion enabled. Starting the red craft took 11.75 seconds from Start click to controls. The run recorded a plane at 8 m/s, a surface skip, impact, recovery to zero depth, orbit view, a bank of 16.3°, a 2.66 m dive and a return to zero depth. Nine images were captured. No page, asset or console errors were reported. Shader warnings persisted. The first turn-to-dive capture interval was about 34 seconds including input, simulation and capture. This transition still needs profiling.

The local diagnostic held W and D for 90 seconds after the functional ride. It sampled distinct pilot frames from the foreground page on animation callbacks. Each run covers a moving surface turn. It does not reproduce the original island release route or measure first entry into the water. The three runs used different cache states and starting positions, so they cannot establish the isolated effect of prewarming.

| Local trial | Frames | Mean FPS | p95 ms | Max ms | Over 250 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before dock preparation, first turn | 3,555 | 39.50 | 21.9 | 13,706.8 | 19 |
| Same session, warm repeat | 5,005 | 55.61 | 23.8 | 340.9 | 2 |
| With dock lighting prepared | 5,036 | 55.95 | 20.3 | 1,646.6 | 6 |

**The zero-stall requirement remains unmet.** The original release run, full production package, Ultra review, and physical M1 iPad validation remain outstanding. No release or deployment was performed.

## Detroit River realism · opt-in candidate · 2026-12-12

Runtime commit: `71d055c34a6d05ea18d9c42a26f87d0fcea01972`, tree `aa99cda2a88f4bc392220dc4ecb93f346f1d76a9`, based on main `2b1deecccd7928dc99cd1e7db1f5d9cff3c1c3ca`. The published runtime tree exactly matches the tested local tree. Subsequent evidence files change documentation only. Actual integration/review model: **GPT-6 Astra Pro**; underwater and bed/foam implementation agents: **GPT-6 Sol High**. See [implementation and calibration notes](docs/detroit-river-realism.md).

| Check | Observed result |
| --- | --- |
| TypeScript | `npm run check` passed. |
| Complete game test command | `npm test` exited 0: **3,203 passes, zero failures, four unchanged skips**, across 14 invocations / 3,207 aggregate test executions. This includes the new 20/20 river-specific cases. Counts include repeated groups, not 3,207 distinct tests. |
| Actual shader compilation | **76/76** expanded Three r185 GLSL program pairs compiled and linked on Mesa GLES 3.2 / llvmpipe. Covers screen and linear capture output, original and realistic standard/wildlife water, shelf/offshore, bed, foam and underwater post. Final integration regenerates identical expanded programs. [Machine-readable report](docs/detroit-river-gles-report.json). This check produces no pixels and is not native performance evidence. |
| Production-detail build | `npm run build` passed with all six Pages visual flags, district assets, and `VITE_BELLE_RIVER_REALISM=1`. Existing lossless landmark and startup packagers passed their round-trip checks. Tracked generated asset bytes are unchanged; the only generated metadata difference was `buildMs`, whose exact original bytes were restored. |
| Native / physical device / visual / complete Pages package | **Pending.** No new native p95, stall count, screenshot, physical M1 iPad result or complete Pages package size is claimed. |

The first full test attempt stopped at three missing sibling hero-model fixture errors in the sparse checkout. The exact tracked model directories were restored; all affected tests then passed and the complete command above was rerun successfully. No original assertion or skip was changed.

Implementation review corrected the production wildlife renderer path, legacy swimmer double attenuation, no-weather reduced motion/pause behavior, true grazing-angle shoreline Fresnel, and first-submersion capture-output shader preparation. Capture and lightless post variants use the actual full-resolution target and existing GPU preparation lane within one original 90-second startup ceiling. The original three-second strict draw fence and acceptance driver remain unchanged.

The feature defaults off. `.github/workflows/belle-detroit-river.yml` enables it with full production detail and uses the unchanged native desktop 90-second driver, blob `c722b5810a7693e5ece72ed00b4401e7cde7267a`. This workflow is validation only. Full first-dive coverage, later lighting/vehicle variants, matched High/Ultra review, physical M1 iPad, the original p95/stall limits and final 1,024 MiB package ceiling still require evidence. No merge or deployment is part of this candidate.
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
