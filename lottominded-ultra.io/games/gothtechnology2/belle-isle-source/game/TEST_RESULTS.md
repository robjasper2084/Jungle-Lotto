# Belle Isle test evidence

## Electric unicycle and hero motion, December 20, 2026

The review used the [InMotion P6 road ride](https://www.youtube.com/watch?v=6dqXPzDn6GM&t=152s), [stair test](https://www.youtube.com/watch?v=6dqXPzDn6GM&t=721s), [one-foot balance test](https://www.youtube.com/watch?v=6dqXPzDn6GM&t=1218s) and [X1 suspension footage](https://www.youtube.com/watch?v=bPtmNEGTMUI&t=1139s) as movement references. The animation runs on the existing rig. The videos are not game assets.

- A full-body check on the shipped armored hero measures 30° of knee flexion at 7 m/s on flat ground, compared with 56° before this revision. The static cruise and braking checks cover gaze, hips, hands, ankle targets and repeatable pose evaluation.
- The new scripted sequence samples 942 poses at 60 Hz from the 120 Hz controller. It includes acceleration, left and right turns, braking, a ground plant and launch, the one-foot glide and a curb hop. Loaded ankles remain within 0.1 mm of the authored pedal targets and every checked arm and leg joint advances by less than 0.32 radians per sample.
- Mirrored pickup and dismount checks measure the hand against the handle at the fingers, follow the trailing boot around the case and limit ankle rotation. Crash checks exercise four fall types on both sides of a slope with the shipped geometry. Walk and jog tests now cover changes in speed as well as steady motion.
- Windows and Node 24.16.0 passed 25 rider tests and 84 controller, terrain query, wheel response and presentation tests. Two optional Linux timing benchmarks were skipped. TypeScript reported zero diagnostics for 900 source roots. This was isolated rig and simulation verification. No full island performance run, deployment or physical-device test was performed for this revision.

## Flight controls, mirrors and watercraft, December 20, 2026

The current selectable police units are the electric Mach-E GT 313 and Hoverbike 517. The retired gas Mustang selection maps to 517. The Mach-E keeps its electric tuning and regains its front guard. Unit 517 has a tapered front fairing, swept windscreen, integrated warning strips, a slim upswept tail and a front guard. Its siren operates independently of the lights. The ordinary hoverbike keeps its original tuning.

### Hoverbike rider selection

Unit 517 defaults to Detroit Police. The civilian hoverbike defaults to Hero. Both offer Detroit Police, High-vis officer and Hero under Choose your rider. Solo saves remember the two preferences separately. Split-screen players can use either officer or keep their selected on-foot character. Changing the rider does not grant police equipment to a civilian bike.

- Chromium tested selection and saved preferences at 1100 × 760, 390 × 844, 320 × 568 and 844 × 390. It also tested 12 mounted rider changes across the bikes with repeated cockpit and chase switches in turns.
- The real seated model retained four contact points through left and right banks. Removing the helmet, jacket and carrier restored the hero and left the source geometry unchanged.
- Split-screen checks covered separate selections, cockpit visibility, dismount and remount. Two simulated remote players exchanged 140 updates through the client buffers and renderer. This used local simulation without a live multiplayer server.

### Hoverbike arm fit

- Corrected the shoulder sockets, jacket weights, elbow crease and palm angle on the seated model. The officer outfits and Hero share the same rig. Solo, split-screen officer and remote bike models now use the same physical grip positions.
- In 240 poses through ±60° banks, the largest gap across 120 matched shoulder pairs was 0 m and the largest hand contact error was under 0.001 mm.
- A separate 121-frame sweep checks twist between the palm and forearm and measures the length of upper sleeve edges against the original mesh. Peak wrist roll was 17.60° with cockpit geometry and 18.46° without it. The largest measured upper sleeve edge ratios were 1.729 and 1.713, respectively, for original edges at least 4 mm long.
- A silent studio preview of the three riders played all 216 frames at 1280 × 720 in Chromium. It uses the actual skinned bike model in an isolated scene.

### In-game flight measurements

These are unboosted, airborne simulation results. The turn column measures heading change during the first second at full steering from a 60 mph cruise. The top speed checks cover 30, 60 and 120 Hz updates.

| Vehicle | Mode | 0–60 mph | Turn | Top speed |
| --- | --- | ---: | ---: | ---: |
| Police hoverbike | Standard | 3.017 s | 37.06° | 198 mph |
| Police hoverbike | High | 1.783 s | 68.09° | 225 mph |
| Jetson ONE | Standard | 3.017 s | 37.06° | 198 mph |
| Jetson ONE | High | 1.900 s | 75.52° | 215 mph |
| Jetson ONE with V3 thrust | Standard | 2.358 s | 37.06° | 198 mph |
| Jetson ONE with V3 thrust | High | 1.667 s | 75.52° | 215 mph |

- 5 toggles high performance. It starts on for 517 and off for both Jetson pilots. Only Jetson ONE can roll left and right with 1 and 2 and flip forward and backward with 3 and 4. These moves require 8 m of clearance. Race locks block performance and tricks. Sport steering cannot stack with high performance.
- Chromium verified that 517 ignores all four stunt keys and their numpad equivalents in open air. Both bikes hide the touch moves. Both Jetson pilots completed maneuvers and returned to first person. The isolated preview uses software WebGL and passed playback at 1280 × 720 for all 180 frames. The shield test sampled 180 display and mirror sightlines.
- The latest Windows TypeScript check reported 900 roots and zero diagnostics. All 94 bundled rider, vehicle, mirror, protocol, handling and stunt checks passed, along with 76 co-op and simulation checks. The earlier pass covered 12 passenger and boat checks and 86 co-op and wingman tests. These groups overlap.
- The ride picker passed at 320, 390 and 1100 px. All six Hydrofest team selections remained available. The standalone red and black hydroplane is excluded from production. The dog passenger option belongs only to the offshore speedboat.
- Each mounted viewport shares one rear render across three physical mirrors. The optional HUD pair is off by default. Checked settings toggles, independent textures, door motion, throttling, state restoration and disposal.
- Full multiplayer, public build, native desktop GPU timing, image comparisons, package size and the physical iPad remain unverified.

## Historical two-Mustang comparison before the gas car was retired, December 20, 2026

This comparison records the earlier version of the two-car lineup. The Mach-E GT body, cabin and livery come from the original Detroit electric patrol car. Autonomous traffic uses the Mach-E and the Interceptor Utility and retains its own speed limits.

At full throttle on a level, unobstructed test road, the 120 Hz simulation produced the following gameplay results. These values describe the game tuning.

| Vehicle | 0–60 mph | Quarter mile | Top speed |
| --- | ---: | ---: | ---: |
| Electric Mustang Mach-E GT 313 | 3.575 s | 12.508 s | 100 mph |
| Gas Mustang GT 260517 | 5.175 s | 14.483 s | 85 mph |

The result held at 30, 60 and 120 Hz. Windows passed 35 bundled vehicle and protocol tests, 70 split-screen tests, 16 traffic tests and a TypeScript check of 887 roots. These are targeted reruns with overlap against earlier results. The ride picker showed both Mustangs at widths of 320, 390 and 1100 px. Chromium played the 408-frame silent comparison using both game controllers in an isolated WebGL scene. Full gameplay, native desktop and physical iPad release checks are still outstanding.

## Previous Mustang and river traffic checks, December 20, 2026

The combined Windows source checks passed with 887 TypeScript roots and no diagnostics. The latest groups passed 67 companion tests, 154 vehicle, river, protocol, startup and menu tests, and 102 split-screen checks. These groups include earlier tests and replace the corresponding counts below.

- The Mustang and Charger are independent choices. The patrol tests check wheel contact and drive motion, driver hand and elbow constraints, cabin and exterior views, signals and siren state. Verified the two police choices and six Hydrofest teams in an isolated Chromium picker at 1100, 390 and 320 px widths. The seven original thumbnail targets were selected with the actual revised capture function.
- The earlier CI run exposed a constructor parameter property that could not be stripped by Node, and a thumbnail fixture that selected a non-vehicle label. Converted new parameter properties to ordinary fields and restricted capture to direct ride cards. All five companionSurface tests passed with the native Node TypeScript loader.
- The four hull paint bands come from one original Higgsfield generation. The 4096 × 2304 WebP uses 234,144 bytes. The hull shader applies paint on masked side triangles, preserving deck, rail, glass, rain and lighting behavior. The fixed fleet still uses twelve vessels, including eight fishing boats. Checked the original geometry and collision limits, route clearance, anchor and pause behavior, and boat contact with the displayed waves.
- Both river configurations rendered all nine moving boats in the WebGL 2 shader check with no GL errors. The four-class preview loaded one paint atlas. Chromium played 270 frames of the Mustang and 360 frames of the fleet. The videos use isolated scenes and a test water surface. They do not measure game performance.

This remains a draft. Full CI, the public build, native desktop and physical iPad performance, live voice recognition, image parity and packaged size are outside these local results.

## Voice, Fetch, Go swim, Boat Club and patrol controls, December 20, 2026

Windows with Node 24.16.0. Strict TypeScript passed for 882 source roots. The isolated source harness resolved unchanged modules and asset paths from the pinned worktree. The following groups passed.

- 67 companion tests, including the running checks below. Fetch used the actual start terrain without a teleport. Both controllers threw, retrieved, carried and dropped a ball, including 15 Hz navigation with a 60 Hz rendered pose. Mapped beach tests covered a start on sand and in the shallows, an 11 m swim, a recall, an automatic return and blocked or distant approaches.
- 68 vehicle, boarding and online protocol tests. Seat clearance at both helms was positive and under 6 mm. Peak palm error was below 0.001 mm over 122 steering poses. Checked the dog against the offshore passenger seat and both hydroplane cradles, including the four race detail levels. Tested the Charger on the mapped road, 121 steering positions, moving tires and shocks, cabin, door, emergency signals and siren reset.
- 49 preview, startup menu and startup integration checks. The isolated Chromium picker ran at 1100, 390 and 320 px widths. Each of six Hydrofest teams loaded its own texture, retained the driver eye, showed one detail level and kept its passenger mount on team changes. The selector fixture exercised only the requested ride assets.
- 101 split-screen checks covering choice, simulation, wingman controls, camera and rendering, including two Chargers with independent drivers.
- In Chromium, simulated speech dispatched Sit, Stay, Go swim, Down, Lay, Lay down, Lie down, Come and Fetch through both actual command trays. Covered microphone rejection, cancellation, low confidence, late results and closing the menu. Speech processing depends on browser support and permission. A physical microphone was not tested. With audio output muted, both siren oscillators started and stopped on cue.

Chromium played the silent software-rendered Fetch (370 frames), passenger (270) and patrol (240) clips. They use isolated test scenes. The complete built-game boat smoke script, native desktop and physical iPad runs, release performance, graphics parity, packaging and live gameplay remain unverified.

## Boerboel running animation, December 20, 2026

Windows with Node 24.16.0. Strict TypeScript passed for 872 roots. All 55 tests across eight companion test files passed, including chase, recall, swimming, rock navigation, controller ownership and three new rig tests. The tests load the shipped Elmwood skin.

- Advanced one complete stride at each of eight settled speeds from 2.35 to 7 m/s on level ground. The maximum accumulated forward slide of a planted toe was 0.52 mm. Maximum stance clearance was 14.77 mm. These samples measure steady straight strides, excluding acceleration and cornering.
- At 5.3 m/s all four paws cleared 20 mm together in 13 of 120 samples. The skeleton completed the loop without drift or segment stretch. Tests check pause, turning in both directions, reduced motion, water entry and independent ear animation on cloned skins.
- The High rock and water test covered 860 whole-dog contact frames with zero measured skin penetration. An offline software WebGL 2 preview used the shipped dog and textures on a marked test surface. Chromium played all 346 frames at 960 × 540, including the transition to a gallop, quarter-speed replay, turns and chase.

Native desktop and physical iPad performance, High and Ultra comparisons, packaged size and live gameplay remain unverified for this change.

## Hoverbike seating and both Cadillacs, December 19, 2026

Windows with Node 24.16.0, using the same pinned source and asset checks below. Strict TypeScript passed for 872 roots. There were 102 focused passes across the rider, camera and controller suites (67), movement and recovery (20) and Cadillac tests (15). Two optional Linux timing tests were skipped on Windows.

- Measured the actual seat under both sides of the clothing. The old seat marker sat over the nose of the cushion. Hips now rest 195 mm farther back and 67.5 mm lower in the shipped scene. The test raycasts against the chassis, checks both wrist axes and checks the whole body through idle, turning, braking, pause and reset. The lower garment is fitted in the neutral seated pose. This does not simulate cloth physics.
- Swept 240 poses through ±60° with the moving controls. All 120 original shoulder pairs remained closed. Peak hand error was 6.84e-8 m or less. Elbow angles ranged from 1.254 to 2.382 radians with 105.9 mm neutral outward offset. The cockpit sleeves cleared 480 moving palm sightlines.
- The gray Fleetwood retains the R14 setup. The red car retains R13. The brake faces replace solid backing discs in the wheels. The detailed liners, moving suspension and brakes share the panel draw. The isolated gray fixture has 53,624 triangles before suspension and 61,572 after installation. The red fixture gains 6,548 triangles. Mesh draws stayed at 22 gray and 29 red. These CPU fixture counts exclude the game world. They do not measure frame time.
- Swept 85 gray and 579 red poses, including steering, reverse, compression, ride heights, three-wheel mode and front and rear hops. Verified independent clones, matching showroom geometry, restarts, anchors, steering, rotating brakes and disposal. An initial abrupt 44 cm cross-step exposed contact with the rear tub. A road-dependent visual roll limit now keeps the stance on flat roads and reserves clearance over a step. The regression checks both sides during a three-wheel lift.
- Isolated software WebGL 2 previews used the shipped models on a test floor. The rider clip played through all 279 frames and the Cadillac clip through 209 frames in Chromium. The car cutaways hide a front wheel only in the preview. Native desktop, physical iPad, graphics equivalence and packaging remain unverified.

## Gray Cadillac wheels, December 19, 2026

On the same Windows setup, all 13 Cadillac tests passed against the shipped geometry. The silver Fleetwood has four 195/65 R14 tires on 355.6 mm bead seats, each with 72 chrome spokes, a three-ear gold cap and a 20 mm whitewall. Radius is 304.55 mm. The car sits 41.45 mm lower while keeping the original hub travel, door partitions and steering. The red hydraulic Cadillac keeps its 205/50 R13 setup.

The new tests cover the gray wheel dimensions, material sharing, road contact, forward and reverse roll, fenders and trim at both steering locks, and clearance to the rear liners. The new tires cleared the exterior but the original flat rear liner intersected the tread. Recessing the inner liner on the gray car fixed that overlap without changing the exterior. The gray model keeps 22 mesh draws with 53,768 triangles, down from 53,880. A separate WebGL 2 render shows the fitted gray model and a close-up of its front wheel. The mesh counts exclude the rest of the game scene. No release performance claim is made.

## Hero animation and EUC camera, December 19, 2026

The base is `upgrade-redesign` at `0fa632cb310e8a59a08386667dffe279644d7d73`. GPT-6 Codex tested the animation changes in isolation on Windows with Node 24.16.0. The sparse test setup read unchanged sources from Git, used the installed dependencies, and resolved the three shipped GLBs by matching their Git blob IDs. CPU geometry tests omit browser texture decoding.

| Check | Result |
| --- | --- |
| Strict TypeScript with the game compiler settings | 871 source roots, zero diagnostics |
| Controller, hoverbike controller and rider, camera and hero geometry tests | 66 passed, including both glove contours, 21 lever positions on each side, 480 moving palm sightlines and seven fixed bank angles and the original armored silhouette |
| Running, rider matrix, EUC contact, camera and recovery tests | 20 passed, including the first shadow-to-cockpit frame after two view switches and both front approaches to a remount. Two optional Linux timing tests skipped on Windows |
| Running at 5.4 m/s | 196.4 steps per minute with 0.519 m of trailing reach. Peak knee flexion was 133.2 degrees. The angle from shin to toe ranged from 94.2 to 142.1 degrees |
| Elbow swing | The armored runner folds the forearm toward the chest. Maximum shoulder-to-wrist reach dropped from 467 mm to 388 mm with 92 to 119 degrees of flexion. Normal and reduced-motion tests keep both arm segment lengths within 1 micrometre of rest |
| Seated reach | Both arm segments are fitted to 94% of their original lengths once at rest. Neutral elbow offset fell from 217 mm to 99 mm outside the shoulder. First- and third-person wrists share the same grip-local point. Tests check that sleeves do not block the palm, though camera pitch can put the hands outside the frame |
| Glove fit | The armored gloves scale by 1.22 around the wrist. Cockpit hands span 111 mm. The seated grip retains contact under throttle, brake and clutch |
| Fall joint limits | 1,440 frames covering both sides at 60 Hz across front, rear, lateral and hard-landing cases. Knee flexion stayed within 132 degrees and boot orientation stayed within 45 degrees of the bind pose relative to the shin |
| Isolated Chromium WebGL 2 previews | The initial 402-frame preview confirmed both boots on the first cockpit frame. The 600-frame revision covers the new stride, the fall from both sides, recovery, remount, banking and the cockpit grips. A further 501-frame preview covers full-speed and half-speed running, elbow bends, both banks and cockpit grips. These offline renders use the shipped meshes on a test floor with shadows at 960 by 540 |
| Native driver identity | The original runner is unchanged. The previously failing identity test passed separately |
| Shoulder seams | 120 matched pairs across 240 poses through ±60° banks. Maximum measured gap 0 m. Maximum IK contact error 5.70 × 10⁻⁸ m |
| Full-speed stance | Less than 1 mm of longitudinal ankle drift with normal and reduced motion |
| Pickup and return | Both sides, case clearance, wrist contact, partial-roll recovery, a 10 m/s forward spill, a raised rail at 18 m/s with replay restore, blocked walks, changed ground and blocked mounts |
| First person | Portrait and landscape projection checks through ±0.42 rad of bank. CPU geometry previews checked wheel visibility and the lower-body cut |

Use V to enter first person on the EUC. Look down by dragging, using the enabled gyro, or holding Page Down. Hold Page Up to look up. F dismounts or starts a nearby pickup. R starts recovery. For a distant spill the return path must clear ground and obstacle checks. An unsafe path retains the rescue behavior.

The Wintergarden desktop playtest on the preceding draft 0129c0bd timed out waiting for the welcome screen after 180 seconds. The direct hoverbike startup check passed on that revision. The local checks here do not cover that startup path.

Full WebGL playback, native desktop and physical M1 iPad runs, High and Ultra visual comparisons and the Pages package size remain unverified for this change. Keep release on hold.

## Canal production integration · December 12, 2026

Actual models: GPT-6 Astra Pro (integration), GPT-6.3 Astra High (architecture and
source proof), GPT-6.2 Sol High (native fish), GPT-6.2 Sol Medium (startup audit).
The canonical source is `b4259148d6ab03a6acb14798a68939091864b4be`, full tree
`89ba7f4bae1903cf5495761be1ef16e83b5d8d8a`. It combines branch `7e6f733e`
(including source parent `f5626141`) with production `615b0772`. The following
checks ran against that frozen tree. The later record commit changes documentation
and evidence only.

| Check | Observed result |
| --- | --- |
| Full application TypeScript | Passed |
| Complete `npm test` invocation | 16 groups; 3,402 executions; 3,398 passed; 0 failed/cancelled; 4 original skips |
| Protected original test runner | Unchanged from both parents; blob `3b56571380a6a64ff4c04b53853e226a51fe8f6f` |
| Exact startup Node checks | 99 passed; 0 failed/skipped |
| Sky/calendar/live-weather handoff checks | 29 passed, including date-only and hour-only edits |
| Canal GLSL source compile/link | 96 programs passed in Mesa GLES; both river states and both water constructors |
| Combined sky GLSL source compile/link | 2 programs passed in Mesa GLES |
| Production-flags game build, canal off | Passed; 284 files; 289,122,755 bytes |
| Production-flags game build, canal on | Passed; 284 files; 289,122,755 bytes |
| Media and copied asset manifest comparison | All 204 media files and the asset manifest are identical between the two modes |
| Original public input files after both builds | All 246 files / 358,273,418 bytes unchanged |

The source-history worker additionally passed 178 isolated source/terrain checks,
including 60 deliberate merged-source corruptions. This supporting count is not
added to the complete application count. Six bounded branch inverse spans and
four production inverse spans restore both exact parent worlds before the older
assertions; every older hash and negative control remains. The original four
skips are the Windows path case and three optional CPU proxy/benchmark cases.

Native fish integrate current/wake inputs with production river pools and scale
maps. Their response offsets use the permanent school snapshot. River schools
retain production behavior. River-disabled wildlife previews deliberately retain
the candidate's pinned legacy geometry and camera visibility rule; the enabled
river path retains the production detail. This is not a claim that both parents
have identical off-state output. Live Earth uses one observation instant for the
Sun, Moon and catalog stars; manual edits keep the other visible date/hour field.

Both builds used the same canonical commit and current production flags, changing
only `VITE_BELLE_CANAL_REALISM`. Their copied media content is equal, while the
expected flag-dependent JavaScript chunk names and index references differ.
The build generator changed only `street-detail-stats.json`'s elapsed `buildMs`;
its original bytes were restored after each build. These are game-component
builds, not the complete Pages package.

The previous startup browser workflow passed at `f5626141`, including desktop
and two phone layouts and seven original-model captures. It does not certify the
integrated source: three recorded thumbnail inputs changed in production. The
workflow now watches all recorded source paths for a fresh capture.

No native frame-time, full-scene canal picture, High/Ultra pixel/collision review,
physical M1 iPad or complete Pages acceptance is established by these source and
build checks. The 3,000 ms readiness deadline, 90-second ride, desktop p95 at most
50 ms (preferred 40), zero intervals above 250 ms, physical-device test and
1,024 MiB complete Pages limit remain. The draft remains opt-in. In the full scene,
inspect possible overlap between independently placed canal and freshwater flora.

Machine-readable details: `docs/evidence/canal-integration-20261212/validation.json`.
All prior failures and parent evidence below are retained.

## Startup menu loading · December 12, 2026

Actual model: GPT-6 Astra Pro. The integrated atlas extends startup commit
`06541824bce5f366d71f6752cfc222e9ff3f3a75` and CI follow-up
`fb2fb66cd019b43f044755628982f49f53d6ee0f`, retaining the canal parent.

| Check | Observed result |
| --- | --- |
| Full game TypeScript | Passed |
| Seven focused lifecycle/delivery/readiness/thumbnail groups | **99 pass, 0 fail, 0 skip** |
| Production-mode game build, all six graphics flags | Passed; **306 files / 326,993,427 bytes**; not final Pages assembly |
| Emitted image sheet | **134,684 bytes**, content-hashed URL; bytes equal committed WebP |
| Atlas recovery validation | **11 scenarios pass**, reported as 12 Node results including parent |
| Generator HTTP fixture | Six transformed dependencies plus both public CORLEO path mappings pass |
| Startup-menu HTTP fixture | Seven actual HTML/module/asset checks pass; no browser exercised |
| Integrated desktop / portrait phone / landscape phone browser checks | **All three pass**, exact published source `f562614` |
| Native, physical M1 iPad, full-world High/Ultra and final Pages | Not established by this change |

CI run [49027327728](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49027327728)
used exact source `fb2fb66cd019b43f044755628982f49f53d6ee0f`, Chrome
159.0.8154.58 and ANGLE SwiftShader. It captured all seven original model previews
with GPU completion evidence, then failed during post-capture provenance mapping
of `/public/belle/vehicles/corleo/manifest.json`. It is a failed CI run, not a
passing browser-menu or native performance result.

Artifact 16639269619 (SHA-256
`a871d042d2ce7a9209711fafb60b21aae19df14d044751d23d6630d6bec67296`)
was verified before extraction. All ten recorded source hashes, seven PNG hashes
and three recorded model-input hashes match. The repaired generator maps both
public URL forms and can verify/pack captures without a browser. The original
failed receipt is preserved verbatim; partial original model-input hash coverage
is explicitly recorded. The new lossless sheet reproduces every captured RGBA
pixel, has dimensions 1840 × 664, and decodes to 4,887,040 RGBA bytes. The seven
models and their original framing were visually reviewed.

The production build emitted `assets/ride-thumbnails-nSZ-ddlS.webp` and one
shared lightweight entry reference. The original source models, preview factory,
main/world implementation, readiness policy, original test runner and native
drivers remain unchanged. The protected three-second readiness deadline and
all earlier release thresholds remain mandatory. Only the generated buildMs
metadata value changed during build; its exact tracked bytes were restored.

The new browser fixture preserves the exact tested sheet beside screenshots,
then checks native keyboard/touch controls, film cleanup, one shared decode,
one cold image transfer, repeated-open reuse and no lightweight-menu WebGL/model
requests. Warm-cache observations describe its local Vite server, not the public
hosting cache. Fresh generation follows the committed-asset smoke check.

Hosting audit: the Pages workflow deploys only main and sets no source-controlled
production Cache-Control policy. The parent site registers a worker that can
cache same-origin WebP images (80-asset limit; 3 MiB size bound when reported).
A fresh direct game visit and a worker-controlled return therefore require
separate deployed verification. The game itself registers no worker. No public
cache freshness lifetime is asserted for this unpublished candidate.

Earlier source-only verification passed 88 tests. Its first expanded run found
one original source-order assertion; implementation retained the original
immediate disposal order, and no assertion or negative control was weakened.
Initial sparse-checkout input failures were resolved by restoring exact original
files. The final TypeScript/focused/build results contain no such failures.

Final 99-check log SHA-256:
`e9c167bb58a68ede462577746a678fa2d34da3056d2c166cf635dd8c0f571b92`.
Integrated build log SHA-256:
`cc2d0f2632286682bae78e156122046cbc10149134b7ab99fe25ce4e56166e7e`.
Atlas SHA-256:
`74d095fa1c9fe873c0aa89ec1f2202b034464a700d4ba414385d7558e0906299`.
No startup speedup, GC cause, native p95 improvement or production deployment
is claimed. The supplemental workflow leaves the protected runner untouched.

### Exact published-source browser and build verification

[CI run 49030258345](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49030258345)
completed successfully against `f5626141760dd0e5a7488a93db9807741c4389e7`
(tree `8aac787efe15ab13f63fd9b3bb7d8eb20055d18d`). Chrome 159.0.8154.58,
Playwright 1.61.1 and Node 24.22.3 on Linux executed the committed-asset menu
component at 1100 × 800, 390 × 844 and 844 × 390. The phone cases use touch and
reduced-motion emulation; the desktop case uses keyboard and the real film.

All cases show seven original-model snapshots before game readiness. Each
performed **one image decode and one 134,684-byte image-body transfer**.
Closing/reopening the chooser added neither transfer nor decode. Trusted
keyboard/touch selection retained the native radio control. Use this ride
released the desktop film worker (one created, one terminated) while Start
remained disabled until explicit readiness. No GLB/GLTF request, WebGL context,
runtime/world import, runtime error or failed request occurred in this isolated
menu component. The desktop reload received **304**, with zero image-body bytes
and a recorded 300-byte response transfer. These headers describe the local
Vite test server; public hosting behavior still requires deployed verification.

The nine screenshot hashes were verified, and the selected-Cadillac screenshots
were visually reviewed in all three layouts. Fresh generation passed with 19
model-input hashes, no errors, and all seven PNG hashes identical to the earlier
captures. Its WebP encoding is 134,572 bytes with SHA-256
`db1d52b25de88849203535dab953b643f60492b52460a0bebf71ff2ace346529`.
Both decoded sheets have identical RGBA SHA-256
`3dfa03d741f0dd09f94c6491629467277610772cbadfa9af06732577e50e4cfb`.
The committed/tested sheet remains the original 134,684-byte file; both are
retained distinctly in the artifact. The encoding-byte difference does not
change any decoded pixel.

CI also passed the same 99 focused tests and 11 capture-recovery scenarios
(12 reported Node results, including their parent). Rejected PNG, source,
manifest, browser-error and GPU-evidence inputs cannot replace an existing atlas.

The production-mode game build was repeated with all six graphics flags after
aligning local HEAD to the exact published commit. It passed with 306
files / 326,993,427 bytes; this is the game dist, not final Pages assembly.
The emitted atlas remains byte-identical. Only generated buildMs changed and
was restored. Exact-source build-log SHA-256: `2ee97e3b0ea7c52e36c3d4220e09d330e2da84d9c4b997dcfc0ab5764dd7956c`.

Artifact [16640613369](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49030258345/artifacts/16640613369)
was verified against ZIP SHA-256
`cbb45c04ee89154038af4a0edad46b3f16f3748b76b88a448cad76c8ffb3da2d`.
The complete browser and generation reports plus a compact verification receipt
are retained in `docs/evidence/startup-menu-20261212/`. The browser report's
SHA-256 is `d58c281ae9382ad094c6ea3f57fcda2b02d2b253cccfe044b415d6173940b298`.

This follow-up updates evidence only. It establishes menu behavior, image reuse
and exact asset pixels, while full-island native timing, physical M1 iPad,
whole-world High/Ultra and final Pages release gates remain required.

## Canal material realism candidate · December 12, 2026

Source `19b8cb5bfca37c62c0d5c72d8f5522da6fefc041` / tree `29c0ab6c7b16e50f89b143c17042ae394f5975b1`, based on `upgrade-redesign`
`0a7fcfc6959e8edd09ee9a4669b2815ca0220338`. The separate stone optimization is
`04187745ddbe43b7863f4089a9911c22c0b27729`. Actual models: GPT-6 Astra Pro for integration,
pool optimization and independent review; GPT-6.2 Sol High for material implementation.
The source was committed without changing the tested runtime bytes.

Published runtime `faf71a56ced37f254a5896bd3f72877939f09a71` and tested local
runtime `19b8cb5bfca37c62c0d5c72d8f5522da6fefc041` have the exact same full
tree `29c0ab6c7b16e50f89b143c17042ae394f5975b1`. Published optimization
`cf2da2d306a241b8d40749316f3162ec972aec9c` similarly retains the local
optimization tree. Both off/on game builds were repeated from a clean checkout
of the published runtime, with its actual SHA embedded in release asset URLs;
both retain 282 files / 282,204,475 bytes and the same asset manifest.

| Check | Result |
| --- | --- |
| All 14 original application test groups | **3,314 pass, 0 remaining fail, 4 unchanged skips** / 3,318 executions |
| Protected original runner | 2,301 pass, 0 fail, 4 unchanged skips; runner bytes unchanged |
| New regression coverage | Six material/clock/bounds tests in `test:ecology`; four pool tests in the existing runner |
| TypeScript | Application and final controlled fixture pass |
| Supplemental r185 GLSL | **96 distinct vertex/fragment programs compile and link**, zero failures, Mesa llvmpipe GLES 3.2 |
| Six-flag production-mode game build, realism disabled | Pass; 282 files / 282,204,475 bytes |
| Same game build, realism enabled | Pass; 282 files / 282,204,475 bytes; identical copied-asset manifest |
| Public asset identity | All 246 tracked public files / 358,273,418 bytes remain exact through both builds |
| Browser rendering and screenshots | Blocked before page navigation; no valid browser binary and official download denied |
| Native, physical iPad, whole-world pixels and full Pages | **Not established for this candidate** |

The all-group total combines the first ten successful groups from the complete
`npm test` attempt with the exact original wildlife, Seabreacher, precision-camera
and star commands run after restoring checkout inputs. It is **not** a claim
that one full invocation exited cleanly. The first attempt stopped on missing
shared Elmwood rider assets; the next reached two wildlife provenance failures
because the sparse checkout lacked the tracked workflow. Restoring those exact
repository files resolved both input problems. No assertion, deadline or runtime
code was changed for these failures. The original runner and all previous
failure/negative-control records are preserved.

The material regression retains exact old default lagoon and eight aquatic-plant
shader bytes/cache keys. Stone tests compare complete Float32 instance matrices
with the original writer, including quality changes, hidden-slot reuse, pending
upload ranges and moving reed clocks. This is source/buffer equivalence; it does
not certify whole-game rendered pixels or a native frame-time improvement.

The GLSL capture is source-only and the compiler is Mesa llvmpipe
`OpenGL ES 3.2 Mesa 25.0.7-2+deb13u1`; neither is a browser/native performance test.
The 96 programs cover the standard and wildlife water paths, enabled/disabled
finish, zero/five spotlights, and display/linear scene-capture variants with
existing shadows and atmosphere composition. The controlled fixture passed its
Vite build. Review corrected its consumed WebGL-error reporting by retaining
errors cumulatively; the fixture still has no executed browser evidence.

Connected Chrome and cloud Chrome each returned `ERR_CONNECTION_REFUSED` for
the workspace loopback preview. The cloud browser could not inspect/report its
internal error page under URL policy; automatic approval review also rejected
opening GitHub as an alternate browser destination. Browser attempts stopped.
No screenshots, pixel comparisons or visual acceptance are inferred from these
attempts. Repository publication uses its existing authorized connector.

Both builds used the six existing workflow flags and this source SHA, varying
only `VITE_BELLE_CANAL_REALISM`. Generated research `buildMs` was the only tracked
build change, and its exact original bytes were restored. These are game builds,
not the complete Pages assembly. Log hashes and explicit limits are retained in
`PERFORMANCE_BASELINE.json`.

Keep PR #406 a draft. The new appearance requires both
`VITE_BELLE_CANAL_REALISM=1` and `VITE_JEFFERSON_ECOLOGY_PREVIEW=1`; the default
retains the prior appearance. Original 3,000 ms GPU readiness, 90-second native
High/Ultra, desktop p95 ≤50 ms (preferred ≤40), zero intervals above 250 ms,
physical M1 iPad and final Pages ≤1,024 MiB gates remain unchanged. No merge
or production deployment is qualified by this record. See `docs/canal-realism.md`.

## PR #406 with production #411 · December 12, 2026

Codex (GPT-6) tested efb7644b12f0c4b0e0c345d36c2e9c4881dadb79 on upgrade-redesign. The source tree 34cbbbbe475bcecfc69f58f98f39c0760c94e3f1 matched the GitHub test merge of the sky and vehicle integration with #411. Only the test fixture path and records changed after the build.

Windows Chrome, RTX 3080 via ANGLE D3D11, 1440 × 900, High at scale 1, 60 FPS cap, reduced motion. Both full game runs held W for 90 seconds. The original driver passed GPS off, marker and follow with simulated sensors. The additional run set December 12 at 22:00 Detroit time, clear skies and paused time through Settings. No comparison of speed between runs is implied.

| Ride | Frames | FPS | p95 ms | Max ms | Over 250 ms | Metres |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 5061 | 56.11 | 33.3 | 50 | 0 | 1243.02 |
| Night | 5386 | 59.84 | 16.9 | 33.4 | 0 | 1243.02 |

TypeScript and the six-flag game build passed. The game output contained 303 files and 326,258,954 bytes. All 26 star tests, eight controlled WebGL cases and 77 separate Pages helper tests passed. See PERFORMANCE_BASELINE.json for report hashes.

The original npm test command stopped at three Windows EPERM symlink fixture failures. Running the remaining groups individually exposed a POSIX-only synthetic CPU profile lookup. Resolving its expected path with the platform path library retained the data and digest assertions. All 189 wildlife tests then passed. Across the groups with this rerun there were 3,302 passes, three symlink failures and three skips. No driver, runtime, asset or threshold changed to obtain these results.

Pending at capture time: Linux CI, final Pages bytes at or below 1,024 MiB, physical M1 iPad and full visual and collision review. This branch offers Automatic, Smooth and High. A separate Ultra build was not exercised.

## #406 · astronomical night sky · December 12, 2026

Owner: `upgrade-redesign`; actual model **GPT-6 Astra Pro**. Published runtime
`4ccc31d4078c94b88ad6fbfd412b5189fc6d1bf7` has the exact same full tree
`efd891a3e6ddb357e2a6bcc0689ccc9d5a56166d` as local runtime `2bec7b45d0b4df54ec4bfba0847663d00e41b719`.
The complete application suite and TypeScript ran on the local commit. The eight
browser cases and six-flag game build were rerun on the clean published commit;
the latter embeds its published SHA in asset URLs. The subsequent evidence commit
changes only TEST_RESULTS.md, PERFORMANCE_BASELINE.json and PROJECT_STATE.md;
runtime, fixtures and build-source bytes remain those of the published runtime.

| Check | Result |
| --- | --- |
| Complete application `npm test` | **3,291 pass, 0 fail, 4 unchanged skips**, 14 invocations / 3,295 executions |
| Protected original runner | **2,284 pass, 0 fail, 4 unchanged skips**; runner bytes unchanged |
| TypeScript | Pass; controlled browser fixture also typechecked |
| New astronomy/calendar/renderer group | 26 pass, included in the full-suite total |
| Independent USNO comparison | 20 star positions across winter/spring; maximum separation **0.0079545916°**, below 0.02° |
| Calendar review | 4,464 round trips across 2000–2100 and historical/current DST rules |
| Catalog regeneration | Exact bytes match; 8,920 HYG v4.1 stars through magnitude 6.5 |
| Real browser component checks | **8 cases passed**, no recorded page/shader/GL errors |
| Main star submission | One point draw, 8,920 points, 392,480 immutable attribute bytes |
| Repeated day/night changes | No buffer re-upload or new shader program; geometry/material identities retained |
| Actual cloud/Moon/scenery masks | Pass in controlled point/sky fixture |
| Context restoration | Identical controlled star pixels after restoration |
| Guest clocks | Modern host date/UTC and legacy host hour pass; saved solo date restored |
| Reflection energy at 32/64 px | **0.1793%** relative difference, below 1%; disabled-star energy exactly zero |
| Main-view size during probe capture | DPR 2 retained; probe uniforms do not mutate it |
| Six-flag production-mode game build | Pass; 280 files / 280,527,796 bytes; not a full Pages package |
| Asset identity / lossless packer | All 245 tracked public files byte-identical; lossless round-trip passes |

Browser: Chromium 158.0.8127.0, ANGLE Vulkan SwiftShader, Playwright 1.62.1,
Linux / Node 24.24.0. Desktop viewport 1280×900; mobile emulation 390×844
CSS pixels, DPR 2 and reduced motion. Captures use the actual island sky at High
with the layered cloud renderer, plus an isolated point mode for deterministic
negative controls. These are sky-component screenshots, not whole-island or
physical-device acceptance. The actual reflection test reads linear PMREM LOD0
radiance through a Float32 copy and integrates against each texel's solid angle.

The first angular-energy GPU check exposed nonfinite output from the two-argument
GLSL arctangent near cubemap axes. The mathematically equivalent scalar arctangent
removed it without changing the main Gaussian/halo. Final integrated energies are
0.008531369130481923 (32 px) and 0.008516069356262632 (64 px).

Full-suite log SHA-256: `5c1d60d7a051084f9cb62697d2de42ea98456605afaf393bdf82247525060e94`.
Browser report SHA-256: `b06d8ec0637d1a8442d51f77510e77f8054c73420d22e5a1ae6c9a75fd70d3a7`.
Published game-build log SHA-256: `dceaf97b4644570bc120e80486c1ff5be59a4b3e9479ae944a21ea5e67419c47`.
The clean-source browser manifest hashes 1,132 inputs:
`314b43ffd9b17a95850a5d2cf96bd971ff5241530ddc30bc6d34755df8dc23d4`.
The game build changed only the generated street-detail `buildMs`; its exact
committed bytes were restored. Earlier incomplete full-suite attempts lacked
shared rider assets in the sparse checkout; restoring the tracked assets resolved
those missing-file errors. Three existing UI/source checks now require the new
catalog/date field while retaining their original lighting/weather assertions.

See docs/astronomical-night-sky.md and docs/star-catalog-provenance.md for the
coordinate convention, calendar, source/license and explicit accuracy limits.
Native Chrome/Metal 90-second High/Ultra gameplay, desktop p95 ≤50 ms (preferred
≤40 ms), zero stalls above 250 ms, physical M1 iPad, whole-world visual equivalence
and the final ≤1,024 MiB Pages assembly remain required. Existing startup guards,
deadlines and native acceptance drivers are unchanged. This feature does not
repair or certify the separate native startup issue. Keep #406 a draft.

During the final publication check, production main advanced independently to
`d09ad95eb7912b3619bd3ef06b9cb23585d2a0d1` through the #410 vehicle merge. This
record certifies the published sky candidate above, based on production
`2b1deecccd7928dc99cd1e7db1f5d9cff3c1c3ca`. Integration with the newer vehicle
revision and revalidation of the combined candidate remain pending.

## #406 · natural meadow deer · December 12, 2026

Owner: `upgrade-redesign`; actual model **GPT-6 Astra Pro**. Tested and built source
`a615bc0523f76696681506584d5af909431969f6`, tree `1cd1121fcac42f149433988977fce51551808bfd`.
The subsequent evidence-record commit changes only this file, PERFORMANCE_BASELINE.json
and PROJECT_STATE.md; runtime/test/build-source bytes remain the tested revision.

| Check | Result |
| --- | --- |
| Full original application command, `npm test` | **3,265 pass, 0 fail, 4 unchanged skips**, 13 invocations / 3,269 executions |
| Protected original runner within that command | 2,284 pass, 0 fail, the same 4 skips; runner bytes unchanged |
| TypeScript | Pass |
| Deer appearance / preparation tests | 12 / 4 pass; included in the full-suite count |
| New exact-world projection tests | 3 pass; 35 actual-world mutations rejected; all older receipts and controls retained |
| Deterministic body regeneration | Pass; packed surface SHA-256 `28d8facbb979ab2bbc1190a0a4c67e30dda06a1f2f025d1ae25bd30c16a9c03c` |
| Matched model views | Six before/after views; no page, console or GL errors |
| Near/far shaders and context restoration | Pass in Chromium 158 / ANGLE Vulkan SwiftShader |
| Actual High/Ultra atmosphere composition | Pass in the controlled model fixture; no whole-game visual qualification |
| Game production build | Pass with all six Pages flags and the tested-source SHA |
| Lossless asset round-trip | Pass; generated street metadata changed only build timing, then exact source bytes restored |
| Pages assembly and release stamp | Pass; 56 emitted game files stamped to the tested source |
| Actual final package | **1,056,453,537 bytes / 1007.51 MiB**, 3,116 files; **16.49 MiB** below 1,024 MiB |

Full-suite log SHA-256: `a4e19ee190f20592e486857a0ef26372cbf91483aa91985a3ac138acf65a16ae`.
Environment: Linux, Node 24.24.0, locked Three 0.185.1. The extra provenance test
fails on the prior coat wrapper and passes after retaining the engine's known
shared-geometry/atmosphere callback identities. Unknown callbacks remain rejected.

Near deer triangles fall from 53,708 to 40,764 (24.1%); six near draws, 66 bones
and 1,512 far triangles remain. Whole-meadow geometry buffers fall by 577,920 bytes;
a separate 120,096-byte decoded-body CPU cache leaves a net 457,824-byte reduction
in the measured arrays. One new material separates fur from the original fence.
Fence/grass bytes, all 137 colliders and preserve bounds match exactly. The 48 m,
130 m and 235 m distances remain. All new appearance source is shared across
High/Ultra; no quality threshold changes.

The executed Pages audit has the identical original media plan
`f6fe6a56dc09fd705798ccf41c27ffcfe5907c3e6ce5875d69d292aeb74224df`: 1,607 included / 120 omitted files,
434,464,626 omitted bytes, 568 matching token hits and zero extra/missing hits.
The current corpus contains 537,400,783 code units across 2,504 reference files.
The existing undecodable PNG is retained unchanged by the optimizer.

See docs/deer-appearance.md for anatomy, rig, shader, cleanup and staging details.
The images and shader checks use a model fixture, including deterministic cloud
noise for atmosphere composition. The original full-island High/Ultra 90-second
native routes, p95 below 50 ms (preferred 40 ms), zero intervals above 250 ms,
whole-game visual checks and physical M1 iPad verification remain required.
No native p95, production deployment or repair of the earlier native startup stall
is claimed. The earlier packaged-browser media-transport failure is also not waived.

## #406 · reactive candidate reconciled with production · December 11 evening, 2026

Owner: PR #406 on `upgrade-redesign`. Actual model: **GPT-6 Astra Pro**.
Candidate parent: `e7f88cc43d4a899cb9faa21b51dc25da71b56e40`; integrated main:
`2b1deecccd7928dc99cd1e7db1f5d9cff3c1c3ca`. The six merge conflicts are resolved,
retaining production's bounded Pages scanner, strict startup preparation and
separate original classic/Flight V3 drivers. The later #404 delta also integrates cleanly. Only the same four fish/current
world edits are replayed; new test-only source reconstruction recognizes the
exact integrated input while retaining every earlier receipt and original pin.

Measured before publishing this record, Linux / Node 24.24.0:

| Check | Result |
| --- | --- |
| Complete application `npm test` | **3,246 pass, 0 fail, 4 existing skips**, 13 invocations, exit 0 |
| Original protected runner | **2,284 pass, 0 fail, 4 existing skips**; original runner bytes unchanged |
| TypeScript | Pass |
| Projection and waterfront readiness | 26 pass, 0 fail |
| Latest aquatic acrobatics/gyro/startup integration | 26 pass, 0 fail |
| Startup readiness | 7 pass, 0 fail; original failure/retry controls retained |
| Reactive fish/fishing/golf, unified aquatics and precision camera | 40 pass, 0 fail |
| Classic/V3 identity, trace and diagnostic contracts | 38 pass, 0 fail |
| Pages packaging and release contracts | 122 pass, 0 fail |
| Shared graphics policy | 37 pass, 0 fail; typecheck pass |
| Storefront production build | Pass, 43 pages |

Tested code tree: `69f8422fa16d04a2a985c5743457b8b7bdf6d818`.
Complete test-log SHA-256:
`1157140319834e2ebbd055dcd709d5c9f091b9d73d3b200ea774fce193def44c`.
The first restored-checkout attempt lacked shared rider assets; restoring their
exact tracked files fixed those local missing-file errors without test changes.
The final complete run above contains no such failures.

The prior candidate's [native profile run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48884513915)
failed all four hosted Metal profiles during GPU startup, before the 90-second
rides. No native p95 was collected. Exact-published-commit package assembly and
browser results are reported separately in PR #406's attached verification
receipt. Preserve the native 3,000 ms GPU deadline, p95 below 50 ms, zero stalls
above 250 ms, High/Ultra parity and physical M1 iPad requirements. No merge or
deployment is performed by this integration.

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

## PR 412 · Forest deer and meadow pursuit · 2026-12-12

GPT-6 Codex integrated the wildlife work onto production after #411. Local runtime source `8d4de76148392e556c490ba52a87fe1992bc65c4` passed TypeScript, 108 targeted tests and the production build with Pages flags. The earlier feature preview showed eight forest deer across four Guide locations, the six Nature Center deer and the Boerboel entering and leaving the gate.

The first hosted run exposed 24 failures in historical source checks. Two files changed since #411. The woodland receipt verifies their complete current blobs and reverses only the exact forest loader, camera argument and companion gate changes in the historical tests. The earlier world and collision hashes remain unchanged. The 27 local aquarium and waterfront checks passed, including mutation rejection.

Chrome on the RTX 3080 completed a 90-second 1440 × 900 High ride. The first sample measured 33.3 ms p95, a 416.7 ms maximum and eight frames over 250 ms near MacArthur Bridge. GPS passed. This sample failed the frame gate. A separate run without concurrent local qualification work will distinguish sustained stalls from transient load. No physical tablet was tested.

## PR 410 · Vehicle interiors, radio and bridge traffic · 2026-12-12

GPT-6 tested gameplay source `fabb8b0161ff2656c8c9a316db6b5ddd8b3a0281` on Windows desktop Chrome with an RTX 3080 and ANGLE D3D11. The six production flags were enabled. TypeScript, production build and 176 focused tests passed. The original 90-second High ride at 1440 × 900 recorded 5,400 frames, 59.87 FPS, 16.8 ms p95, 50 ms maximum, zero frames over 250 ms and a passing GPS regression. This result covers the desktop route only.

The previous build `a42ea76` recorded one 350 ms frame. A separate diagnostic measured 336 ms in getProgramInfoLog for the Fleetwood paint at the bridge. The revised warmup includes the existing silver clearcoat drawable alongside the tire. The test and quality settings were unchanged.

Chrome exercised the Cadillac and Chrysler seat choices, the seated 300 passenger, all five Detroit stations and WJLB in the cars, Hoverbike, Jetson ONE, Hydrofest and both river craft. In the Chrysler an injected WDET disconnect displayed Signal lost. Seek reached WJLB and a 457-frame sample measured 30 ms p95, a 41 ms maximum and no WebGL context loss. Both sub dashboards opened the station panel, paused and resumed. The optional WJLB title endpoint returned HTTP 410 when metadata was absent. Both sub runs flagged the console response while live audio continued with station identification. Recorded streams are excluded from the package.

Windows denied creation of symlinks in the separate frame-target provenance fixtures. The Linux candidate build and tests passed on `a42ea76`. The local checks above do not certify a public package or a physical tablet.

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
