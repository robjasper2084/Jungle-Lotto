# Belle Isle test evidence

## #466 renderer correction and archived routes | 2026-12-28

The [previous build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52410297183/job/162120398717) stopped at 14 historical collision tests and one Safari source check. The Mac ride was skipped. GPT-6 Codex restored sunsetGarden.ts byte for byte to 737dd584. The historical recordings, source projections, expected hashes, workflow and acceptance driver are unchanged.

The renderer now subdivides only static flower rows when it registers them. Ordinary 128-instance boundaries stay in place. A gap over 12 m between consecutive instance translations starts another box. The gap alone never hides a plant. The renderer checks each box against the camera, including all transformed vertices, both levels of petal detail and a 2 cm margin for GPU coordinates. Meadow rows retain their live storage. No change to textures, distance, shadows, reflections, resolution, collisions or controls.

### Regression checks

- With the original producer restored and before the renderer fix, the new camera test drew 128 instances where the first 19 sufficed. With the fix, TypeScript and 186 focused tests passed, including all 15 failures above. None were skipped. The first local runs lacked archived route and model fixtures. The local fleet group also stopped when its hoodie texture was absent. After supplying the originals, that group passed 29 of 29.
- Compared the original and corrected renderer on 108 matched flower views, including the first and repeated garden packet draws. No channel differences in 95,424,480 pixels and no WebGL errors. The same 88 comparisons drew fewer triangles, with 13,810,802 becoming 13,107,914 across all comparisons. Every per-view triangle count reproduced the previous flower trial. These are isolated flower views.
- In separate Windows traces of 740a75bc using the tablet rendering options at 2388×1480, the nearest samples to X253/Z457 showed 527 High and 491 Ultra draw calls. Each had one utility cover draw and 20 glass draws. The desktop count of 19 utility cover draws in the earlier investigation does not apply to the tablet path. Actual Metal and iPad timings remain necessary.
- A separate instrumented Windows desktop Ultra trace of the earlier Mach-E build had a 42.5 ms submission at X395.7/Z714.8. Eighteen of the 23 CPU samples aligned to it were in getProgramInfoLog during shadow rendering. The program count rose by one. D3D11 lacks the Apple-specific launch views. Its effect on native Apple devices is unknown.

### Corrected build on Windows

RTX 3080 via Chrome D3D11, 1440×900 viewport, native scale and 60 fps cap. Same 335 verified files on both runs. High used the original 90-second driver. The supplemental Ultra run changed the preset and output location and retained all three architecture sets. The input held forward for the full ride. Both covered about 1,243 m before coming to rest at the tree. The stationary portion is included. GPS inputs were synthetic. Zero failed requests and zero page errors.

| Tier | Active s | Moving s | Frames | p95 ms | Max ms | Above 250 ms | GPS p95 ms off / marker / follow |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| High | 90.23 | 67.6 | 5404 | 16.8 | 50 | 0 | 17.6 / 18.1 / 18.4 |
| Ultra | 90.17 | 67.6 | 5406 | 16.8 | 50 | 0 | 18.8 / 17.9 / 17.4 |

Release stays on hold. The M1 iPad last measured 82 ms High and 87 ms Ultra on 4552c818. The corrected renderer needs fresh native tests with the original 50 ms p95 and zero intervals above 250 ms limits.

## #466 bridge garden rendering | 2026-12-28

GPT-6 Codex tested the change against 4552c818, the Mach-E-only police car follow-up to 2d499671. The release remains on hold for a physical M1 retest and a native Mac Metal result. On the older head, job 162032652676 was cancelled without a runner or ride. The previous iPad bridge measurements on the Mach-E build were 82 ms High and 87 ms Ultra. They cannot certify this change.

### What changed

The renderer previously treated each 128-instance flower row as a single bounding box. A row could span several lamps on different roads. The new rows break at planting boundaries and retain every previous row boundary. Stems and petals stay in the original order, with the same transforms, tint, geometry, distance thresholds and collision registrations. Only the offscreen tail is skipped. Tiled and whole-garden draws use the same rule.

### Clean desktop runs

Chrome on Windows, RTX 3080 via ANGLE D3D11, 1440×900 viewport, 60 fps cap, unchanged presets. High used the original sustained-ride driver c722b581. The supplemental Ultra driver kept the same input sequence, timing thresholds and GPS checks with the preset and report destination changed. Both ran the same game entry without supplemental profiling code. The build contained 335 verified files. The ride script holds forward input. In both runs the rider travelled about 1,243 m, then came to rest at a tree. Timing includes the final stationary portion. All three GPS modes use synthetic sensors.

| Tier | Active s | Moving s | Frames | p95 ms | Max ms | Above 250 ms | GPS p95 ms off / marker / follow |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| High | 90.18 | 67.6 | 5407 | 16.8 | 50 | 0 | 17.5 / 19 / 18.1 |
| Ultra | 90.17 | 67.6 | 5405 | 16.8 | 50 | 0 | 17.4 / 17.7 / 17.8 |

TypeScript and 43 focused tests passed. Both rides recorded zero failed requests and zero page errors. Ultra kept all three architecture texture sets. Native-scale High and Ultra, shadows, vegetation, reflections, collision, the 50 ms p95 limit and the zero-stall requirement are unchanged.

### Separate rendering measurements

The baseline rebuild matched all 335 files. The instrumented runs used the existing Apple garden rendering path on the RTX 3080 at 2388×1480. Each had 286 detailed frames and 734 valid asynchronous GPU timer samples with zero disjoint samples. One run per build limits timing comparisons.

- Mean flower triangles per sampled frame fell from 77,434 to 65,763. Mean triangles for the whole scene went from 1,366,765 to 1,354,397. Whole-render GPU p95 went from 11.771 to 11.011 ms, CPU submission p95 from 9.3 to 9.4 ms. The instrumented candidate trace included one 335 ms submission at the origin. The clean runs above determine desktop timing.
- The shared straight route ended at X602/Z1087 with about 23 seconds at rest. Before reaching that point, flower triangles averaged 64,589 and 57,471, GPU p95 was 12.112 and 11.596 ms, and CPU submission p95 was 9.5 and 9.7 ms. Around Z445–465 the mean call count stayed near 547 and sampled GPU p95 did not improve. The earlier iPad spike near X253/Z457 remains unresolved.
- In separate full draw captures of the earlier build near X252/Z455 High and X248/Z448 Ultra, 19 nonempty utility cover draws shared a single material, 43 used monument materials and 20 used the same transparent conservatory glass material. These counts identify candidates for investigation. They do not measure time per object or establish what caused the iPad spike.
- An isolated matched-camera WebGL comparison exercised whole and tiled flowers in the Fountain and Casino and Aquarium gardens, including first draws and repeated packet use. Across 108 comparisons at 1194×740 all 95,424,480 pixels matched. No GL errors. This test isolates the affected materials.
- A second trial trimmed trailing grass instances. It matched 84,821,760 pixels across 96 comparisons and reduced grass triangles. Whole-render GPU p95 was 11.144 ms. The extra work showed no consistent timing benefit over flower grouping alone, so both meadow files remain unchanged.

## Mach-E patrol and frame work | 2026-12-28

**Hold #466.** GPT-6 Codex tested a Windows build based on 2d499671. The physical iPad target remains 50 ms p95 with no intervals above 250 ms. The new build has no native macOS Metal certification.

### Changes and coverage

- Retire the Interceptor from the simulation, model builder, and livery. One Cadillac, one black Chrysler and one electric Mustang Mach-E GT 313 make up the island fleet. The playable Mustang, police hoverbike and Jetson remain. The former #366 ten-car roster and the #464 two-patrol roster conflict with this request.
- Apply #234's fixed local transform approach to the leaf litter mesh and Jefferson plant pools. Instance matrices, moving parents, geometry, visibility, shadows and collision rules remain dynamic where required. Extend #253, #255 and #257 dialog reuse across the frame loop, sky and weather. Pending mutations remain visible on the very next read.
- Existing street, ground contact, garden, parking, water-camera and shader readiness work from #222, #246, #250, #367, #390, #394 and #400 was checked for overlap. Reapplying those older branches would duplicate changes. No historical acceptance result transfers to this build.
- Passed TypeScript, 53 vehicle tests, 140 rendering and input tests, and three shared fleet guide tests. Chromium compared eight patrol and player cases across 140 mesh visits and 13 atlas checks. No differences in the checked transforms, material values, geometry buffers or atlas bytes. Native dialog checks saw zero new scans across 10,000 stable reads and 2,000 text replacements.
- In separate High and Ultra Chrome checks on the RTX 3080, all three vehicles were visible and driving by the end of each 54.7 second run. The Mustang moved about 445 m in both. These checks establish fleet behavior only.

### Physical iPad13,4 Safari

Native 2388 x 1480 at scale 1, cap 60, trusted forward input for at least 90 seconds across the bridge. Ultra retained all three 4K architecture sets. One ride per tier per build. Frame and CPU values in milliseconds.

| Tier | Parent p95 | New p95 | New max | Over 250 | Welcome seconds | Render submission CPU p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 88 | 82 | 154 | 0 | 171.417 | 28 |
| Ultra | 83 | 87 | 193 | 0 | 174.278 | 33 |

The changes were tested together. One paired sample cannot isolate any single optimization. The former Interceptor starts outside the bridge draw range. Its removal saves simulation work there, with no guaranteed drop in draw calls. The parent desktop cinematic job 162022474790 reached the river optics deadline on its first attempt with zero failed requests. All original graphics, time limits and acceptance conditions remain in effect.

## MacArthur Bridge asphalt and sky | 2026-12-28

**Hold #466.** GPT-6 Codex tested the Windows candidate. The target remains 50 ms p95 with zero frame intervals over 250 ms. The following physical iPad rides missed the frame budget. Native Metal validation of this patch is still outstanding.

### Parent measurements on f754d532

The Detroit River test on c38d1abf (job 161973167475) measured 118.5 ms p95 on Metal with no failed requests. The two long intervals measured 301.5 ms near X361 Z652 and 254.1 ms near X73 Z132. Physical iPad13,4 Safari at 2388 x 1480 measured 82 ms High and 93 ms Ultra. Neither ride had a gap over 250 ms. The Ultra welcome took 184.3 seconds against a 180 second limit. At X399 Z708, prelink alone took 12.1 and 16.9 seconds.

### Shader work

The baseline Windows bridge trace recorded 3,309 frames at 2388 x 1480 and 47 complete draw samples. The deck shader ran the street repair hash and edge filter inside a region where the final repair amount was always zero. Keep the original mask at its boundaries and skip the hash only in the interior. Derivatives run before the branch. An earlier version without the guard changed 86 color channels in oblique views and was rejected.

A ready traced panorama supplies both sky color and cloud cover. Calculate layered sunlight and haze only on the fallback path. Retain the day photo, celestial effects, weather, horizon and final color transforms. Both changes use existing programs. No settings, view distances, shadows, reflections, textures, geometry, collision code, launch deadlines or pass criteria changed.

### Physical M1 retest

Both 90-second Safari runs used the verified shader candidate at 2388 x 1480, native scale and a 60 FPS cap. The tablet received trusted forward input on the same 1,243 m route. Ultra retained all three 4K architecture textures. GPU observers were off.

| Tier | Welcome seconds | Rider preparation seconds | Median ms | p95 ms | Worst ms | Above 250 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 171.962 | 43.73 | 59 | 88 | 205 | 0 |
| Ultra | 167.788 | 40.78 | 52 | 83 | 182 | 0 |

The welcome deadline passed on both. At X399 Z708, prelink took 15.03 s on High and 12.47 s on Ultra. Render submission p95 was 35 ms and 27 ms respectively. These are CPU submission times. The longest High interval was 205 ms near X245 Z443. The longest Ultra interval was 182 ms near X252 Z455. The associated submission numbers (28 and 23 ms) describe work in the callback after each gap. They do not identify the cause of the preceding gap. Single runs in a different order cannot isolate the effect of the shader edits or the device thermal state.

### Windows verification

The production build used all eight existing flags and the local entry SHA-256 393ce747167280bf42710afcb5f1a1e3448dcecff02a3a0fab3795df9653545b. The 312 files outside HTML and JavaScript matched the previous build byte for byte. The local entry and script total grew by 481 bytes. The parent Pages audit measured 1,073,481,343 bytes. Run the hosted audit again on this revision.

| 90-second desktop ride | Frames | p95 ms | Worst ms | Above 250 ms | GPS |
| --- | ---: | ---: | ---: | ---: | --- |
| High | 5402 | 16.8 | 49.9 | 0 | Pass |
| Ultra | 5396 | 16.8 | 49.9 | 0 | Pass |

Chrome on an RTX 3080 used the 1440 x 900 full route. High used the original driver. The supplemental Ultra run set the requested tier to Ultra. Both used local files with verified digests, so these runs do not assess remote media reliability. Both passed the GPS regression and reported zero failed requests. TypeScript and 204 focused tests passed.

### Separate rendering diagnostics

In 54 isolated 1440 x 900 comparisons, all 69,984,000 pixel pairs matched. These covered the deck edges and ends, adjacent roads, near and distant views, traced and layered lighting, the switch threshold, photo skies and night. EXT_disjoint_timer_query_webgl2 measured 36 alternating batches per version with eight renders per batch. Median microseconds per isolated render were 30.976 to 16.768 for traced sky, 42.112 to 26.752 with photo, 40.960 to 34.304 on the deck and 41.088 to 41.856 off the deck. The off-deck measurement was slightly slower. These samples do not predict Apple frame times.

In a separate full-game Windows probe at 2388 x 1480, the parent and candidate drew the same opaque object consecutively using the same camera, uniforms and depth test. High had 15 comparisons that wrote visible color and Ultra had 15. No color channels differed in the framebuffer reads. The extra draws and readbacks were excluded from all timing runs.

## MacArthur Bridge patrol pilot | 2026-12-28

**Hold #466.** GPT-6 Codex tested a two-file follow-up to df013c29. The local production entry had SHA-256 0f49e3295e2fb8353dbd5e490a39d5fcab41ab0bf1230128c0c71bfeaefee318. A new Metal run and both physical M1 tiers still need to pass at 50 ms p95 with zero intervals above 250 ms.

### Work observed at the bridge

On the parent, Detroit River job 161953741230 measured 150.7 ms p95 on Metal. Its three longest gaps were 311.3 ms at X280 Z505, 285.1 ms at X358 Z646 and 250.3 ms at X229 Z414. CPU render submission reached 98.9 ms in the callback before the largest gap. The ride recorded no failed requests and GPS passed.

In a separate instrumented Windows ride, the Jetson patrol first submitted 80 individual pilot geometries with fresh buffer uploads near Z502. The first clipped part sent its entire material group down the individual mesh path. The fix applies the existing frustum test to each part and keeps the visible index ranges together in native depth and object order. Independent edits, hidden parts, shadow casters and fully clipped groups retain their previous fallback. Models, animation, lighting, materials, visibility distances, resolution and collision data are unchanged.

### Follow-up checks

- In two 36.2-second RTX 3080 traces at 2388 by 1480, the count of pilot geometries first submitted with new buffers between Z480 and Z540 fell from 80 to zero. CPU submission at Z490 to Z517 measured 17.2 ms p95 across 95 frames before and 11.7 ms across 97 frames after. These traces locate work in the Windows renderer. They cannot prove the cause of a Metal stall.
- An isolated comparison rendered the shipped professional pilot in 25 animated views crossing both screen edges. Triangle counts matched in every view. All 9,830,400 pixel comparisons matched, including 11,956 covered samples. The renderer made 682 fewer draw calls in total, up to 74 fewer per view. No GL errors occurred. This is limited to the pilot.
- The new visible-index test failed on the original code. With the fix, TypeScript and 219 checks passed, including the original fallback and shadow behavior.

| Windows Chrome · RTX 3080 · 1440 by 900 | Ride s | Frames | p95 ms | Max ms | Over 250 ms | Failed requests |
| --- | --- | --- | --- | --- | --- | --- |
| High | 90.22 | 5393 | 16.8 | 66.7 | 0 | 0 |
| Ultra | 90.17 | 5404 | 16.8 | 50 | 0 | 0 |

High used the original sustained ride driver. The Ultra trial selected Ultra and stored output separately with the same acceptance limits. Both passed GPS. The paired M1 iPad was still detected, but Safari did not appear in Web Inspector on two attempts. Neither started gameplay. The prior physical candidate measured 109 ms High and 100 ms Ultra at native resolution. Those measurements do not cover the pilot change.

On df013c29, desktop High, desktop Automatic and phone Smooth shallow-water captures all reached the submerged stone bed through the Guide with a completed fence and two paint opportunities. All three had zero request failures. The default and opt-in lighting captures also completed. These capture checks are separate from hardware performance and visual approval. The cinematic desktop check encountered a welcome error and the compact landscape check recorded HTTP 503 responses for a Race Day segment, Perch.webp and chrysler.json.

## M1 bridge rides, rider contacts and startup | 2026-12-28

**Hold #466.** Both physical rides missed 50 ms p95. GPT-6 Codex ran the local changes on top of 93368952 using the test merge marker 174e20ff. The production entry SHA-256 was 7c2cf05bb5d01dc0622019f825c35d07ebfd12b8e829fe11b48b047878dbf1ab. All 335 files were checked before each device test. The comparison used the prior entry from 93368952. The earlier local startup work documented below is included in this candidate.

### Physical M1 iPad Safari

Trusted forward input on the One Wheel route reached MacArthur Bridge. Native output was 2388 by 1480 at scale 1 with a 60 FPS cap. All three 4K architecture surfaces were resident on Ultra. Startup includes the title. The preparation column includes several covered views. X399 is the shader prelink time at Z708, with 372 inputs and 101 additional programs. The last column measures CPU submission, which can include waiting for the GPU.

| Build and tier in test order | Ride s | Frames | p95 ms | Max ms | Over 250 ms | Welcome s | Preparation s | X399 s | Submit p95 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Candidate Ultra | 91.20 | 1258 | 100 | 231 | 0 | 164.55 | 42.74 | 17.93 | 42 |
| Candidate High | 91.01 | 1105 | 109 | 246 | 0 | 160.49 | 41.08 | 15.03 | 49 |
| Parent High repeat | 91.03 | 1134 | 108 | 233 | 0 | 208.41 | 56.10 | 24.55 | 46 |

Both candidate rides reached the welcome screen within 180 seconds and passed all the device checks except the frame budget. The control repeat missed the startup deadline and is diagnostic only. It also missed the frame budget. An earlier attempt at the control was interrupted during startup and contributed no ride samples. The candidate reached the bridge view faster than this control, but 109 versus 108 ms p95 does not show a High frame improvement. The parent also recorded 81 ms High and 83 ms Ultra in an earlier session. Device load, shader caches and run order were not controlled across sessions.

### Work retained

The rider contact path reads native packed position, bone and weight arrays and computes the same weighted xyz values in the same order. It retains all 2,096 support probes and updates the joint transforms per pose. Morphs and nonstandard layouts keep their reader paths. The Windows Node comparisons covered 124 armored poses. Across ten paired samples of 122 calls, median settled contact time went from 1.982 to 1.851 ms, and mixed fall time from 1.756 to 1.642 ms. This is a CPU measurement. It cannot establish an iPad frame gain.

The tablet compiler now overlaps station submissions where parallel completion is available. The software renderer waits for the actual first title fence before enabling play. Both changes keep the original deadlines and readiness tests. Geometry, texture selection, lighting, shadows, reflections, vegetation, resolution and collision data are unchanged.

### Excluded rendering experiments

Indexed plant corners matched 10,321,920 pixels across 14 species in isolated Windows color and depth tests. The iPad recorded 91 ms High and 96 ms Ultra, with a late 202.895 s welcome on Ultra. An architecture multi-draw trial lowered p95 calls to 444 but measured 109 ms High. Its 52-monument comparison changed 331 pixels across five views. Reproducing the individual matrix precision and original order restored those pixels in the isolated comparison only. Neither experiment is in this build.

A subsequent buffer trial moved 229,968 bytes of vertex uploads out of active travel on the RTX 3080. Two new geometries at X227 Z409 were the gull body and wings. The shell of the Onyx Black Chrysler shared one interleaved vertex buffer. Its 53,772-byte index buffer still uploaded on approach. The trace identifies upload locations but cannot attribute the Metal stall to them.

That separate trial measured 120 ms High and 122 ms Ultra on the iPad. Ultra recorded a 278 ms interval at Jefferson X52 Z94. The private server logged 185 HTTP 200 and three HTTP 304 responses during Ultra, with no HTTP errors. This does not verify public loading. The buffer trial and its associated diagnostic edits are excluded from this draft.

### Other checks

TypeScript passed. Of 437 selected checks, 434 passed and three optional benchmarks skipped. A final overlapping set of 214 checks, including the original diagnostic, passed after the experimental files were removed. Windows Chrome on RTX 3080 at 1440 by 900 ran the original sustained High driver and a separate Ultra selection with the same ride and thresholds. High measured 16.8 ms p95 and 66.6 ms maximum over 90.10 s. Ultra measured 16.8 ms p95 and 66.7 ms maximum over 90.23 s. Both passed the GPS checks, with no failed requests and no intervals above 250 ms.

On the parent, dedicated Detroit River Metal job 161505567877 was cancelled without a runner. A separate sustained desktop Metal job 161506083838 recorded 116.7 ms p95 and a 483.9 ms stall. A new hosted run, full visual comparisons, packaging and passing physical Apple rides are still required.

## Native iPad rides and startup follow-up | 2026-12-28

GPT-6 Codex tested the submitted #466 draft at 93368952. The two startup changes described below remain local. They require separate iPad and hosted verification.

### Submitted source

Both M1 Safari rides held the original 2388 by 1480 drawing buffer, covered 1,243 metres with trusted input and reached MacArthur Bridge. Only the frame budget failed in the ride reports.

| Quality | Seconds | Frame p95 | Maximum | Gaps over 250 ms | Welcome | Rider preparation |
| --- | --- | --- | --- | --- | --- | --- |
| High | 91.20 | 81 ms | 181 ms | 0 | 95.71 s | 17.36 s |
| Ultra | 91.27 | 83 ms | 216 ms | 0 | 169.40 s | 16.79 s |

Ultra had all three 4K architectural textures resident. Its page clock restarted once during startup. Welcome time includes the reload, while the rider phase refers to the successful page load. High completed without a reload after a separate attempt stopped on low battery. Each ride recorded 27 ms p95 for CPU render submission. The slowest interval occurred at the Jefferson launch. The second slowest occurred near X253 Z456 on both rides. The reports do not assign the delay to a specific GPU operation.

Windows RTX 3080 at 1440 by 900 passed 90 seconds on High at 16.8 ms p95 and Ultra at 16.9 ms p95. Both passed GPS with zero gaps over 250 ms. The full sustained hosted desktop Metal ride failed at 116.7 ms p95. The phone timing and golden reference jobs passed. The hosted before/after comparison timed out on the default baseline after 90 seconds. Only the candidate image was captured.

### Local follow-up

The hosted High shallow-water and phone environment failures occurred before the first ride depth draw at spawn. Both logged 188 programs and zero passes. Desktop Automatic and phone Smooth reached the shallow-water scene. A Windows Chrome 159 SwiftShader trace using the default feature settings showed the menu was available before the GPU had finished drawing the title. The new code waits for the original software frame fence and acknowledges only the already drawn paused view. The two traces recorded a wait of 2,798 ms before the first ride depth draw on the submitted code and 161 ms in the trial. Both ran 52 passes. The work needed to render the title still counts towards startup. The original deadlines stand.

The local High test with the final graphics guard and no trace wrappers reached the Lagoon submerged stone bed through the Guide, completed the fence and two paint opportunities, and saved a screenshot with zero failed requests. The local test used Windows Chrome and verified fixture files. A fresh hosted run is required.

A separate forced tablet startup trial on Windows RTX 3080 used two baseline runs bracketing two candidate runs. At X399 Z708 the 371 inputs and 100 new programs matched. Median prelink time fell from 7,237.9 to 6,503.1 ms and the rider phase from 15,584.05 to 14,889.70 ms. The trial changed parallel shader scheduling. It preserved the original link, identity, reflection, context, draw and timeout checks. The results do not predict iPad performance.

TypeScript and 263 focused tests passed. The combined local suite recorded 2,547 passes, three skips and two failures. All 15 landmark identity tests passed on rerun with Git long paths enabled for that process. Windows denied creation of the media server junction fixture. That test remains unverified locally. The submitted draft and the local trial remain unapproved for release.

## Bridge startup and local opening assets | 2026-12-27

GPT-6 Codex tested a local candidate based on PR #466 at 2ffb3ad8, test merge 73b70f93. The unchanged High desktop driver on an RTX 3080 ran 90.201 seconds and recorded 5,408 frames at 16.8 ms p95 with a 49.9 ms maximum, zero gaps over 250 ms, no request failures and passing GPS checks. The production build and TypeScript passed. Of 744 targeted checks, 743 passed and one optional CPU benchmark was skipped.

The previous iPad run measured 60.94 s in a combined rider stage that includes bridge station preparation and weather. The new opt-in profile records station timestamps, program counts, prelink duration, covered bindings, verification, final fence and weather time. In a Windows-only diagnostic enabling tablet preparation, X399/Z708 added 100 programs across the view and took 7.95 s in prelink. X223/Z406 avoided 6,886 repeated instance submissions during hidden preflight. That manual-profile harness lacked its optional build marker. A repeat in standard profiling mode during the software capture reported zero failed requests, the same counts at both stations and 10.06 s in berth prelink. Windows timings under background load are indicative only. The production playback and desktop ride diagnostics together loaded all four affected assets from the game origin and reported no request failures. Later film segments used verified local copies of the pinned media.

The initialized shadow map comparison used a 768 by 512 instancing fixture in baseline, candidate, candidate, baseline order. Hidden triangles fell from 9,600 to 3. Full shadow and color submissions matched, with zero pixel changes or GL errors. An earlier fixture began without shadow storage and triggered a sampler warning on its first baseline preflight. The game tablet path initializes depth first. The fixture covers the instancing change only.

Both Windows SwiftShader diagnostics reached the Lagoon submerged stone bed through the Guide and completed GPU fences and two paint opportunities without request failures. The original three-second batch check, final shadow pass and ride deadlines remain in effect. These are local captures with the checked candidate manifest. The hosted shallow-water checks and full visual equivalence remain open.

The four local assets add 5,311,392 bytes. The previous Pages artifact contained 1,068,165,461 bytes. The estimated candidate is 1023.75 MiB before a fresh hosted packaging check. Keep release on hold. Hosted Apple Metal job 161433917844 measured 150.2 ms p95 with three gaps above 250 ms and a 683.8 ms worst frame on the unmodified PR. Neither physical iPad quality has been certified for this candidate.

## Bridge terrain and tablet shader replay | 2026-12-27

GPT-6 Codex checked 9cc64cd1 at test merge 0d3ab4e3. The Windows RTX 3080 High ride passed 90 seconds with 16.8 ms p95, 66.6 ms maximum, zero intervals over 250 ms, GPS passing and no failed requests. The M1 iPad verified 331 files for both attempts. Both stopped in Automatic before the preset picker at the original 45-second tablet shader submission deadline. The High attempt ended at 112.530 seconds. The Ultra attempt with startup-only diagnostics ended at 114.433 seconds. Its observer counted 154 distinct program pairs and 138 completed handles. Neither attempt produced a ride p95. A separate local early prelink experiment also timed out and was excluded.

The 18 historical replay failures in job 161424112265 blocked the Mac step. The test-only reconstruction now checks each reviewed preimage and the exact previous blob for the four terrain modules and tablet scheduling. Mutation controls reject unknown bytes. All 171 tests in the affected group passed locally. The game, timing gates, original hash pins and historical captures are unchanged by this replay fix. Hold release pending real Apple results.

## M1 terrain query follow-up | 2026-12-27

GPT-6 Codex tested the previous deck and shoreline changes on the M1 iPad with the in-game frame recorder and no supplemental graphics observers. High started after 198.046 seconds and missed the 180-second deadline. Its diagnostic ride measured 104 ms p95 with two intervals over 250 ms. The Ultra attempt timed out in tablet shader submission before quality selection. No Ultra result was recorded for that build.

The next candidate bounds terrain queries around the Boat Club, Yacht Club, Floral Clock and Aquarium before computing local positions. The original and revised queries matched across 100,000 terrain samples and 2,950 simulated movement frames. Strict types and 437 focused tests passed. Two tests were skipped. The terrain-only follow-up ran for 90 seconds on the RTX 3080 at 16.8 ms p95 with no frames over 250 ms and passed GPS.

On iPad the new candidate spaces out unchanged shader status polls and moves speculative reflection to rider fitting. An experimental spotlight loop was rejected after 13 of 13,107,200 pixels changed by one channel step across 20 WebGL frames. The unmodified repeat frames matched. The rejected experiment recorded a late Ultra ride at 110 ms p95, maximum 285 ms and two intervals over 250 ms. The original spotlight shaders, culling and final verification are intact. GitHub job 161397383841 on 17fb86e5 was cancelled without a macOS runner or ride. The 331-file build preserves the graphics settings and timing limits. These checks do not establish an iPad frame-time improvement. Hold release.

## MacArthur Bridge and shoreline follow-up | 2026-12-27

The physical M1 iPad checked #466 at 17fb86e5, test merge 31a1b9ad. All 331 files verified. Both 90-second rides measured 2388 x 1480 with native 2x pixels. High recorded 109 ms p95 and 247 ms maximum with no intervals over 250 ms. Ultra recorded 136 ms p95 and 309 ms maximum with four intervals over 250 ms and all three 4K finishes resident. Both missed the 50 ms requirement. Peak program query time fell to 2 ms on High and 3 ms on Ultra. The older 1791 x 1110 measurements used fewer pixels, so they cannot establish an equal-resolution speed change.

GPT-6 Codex wired the existing road depth pass for iPad and the existing scoped obstacle query for desktop Metal. The main view now reuses complete, fully visible rock tiles. The unmodified collision test compared 2,400 simulation steps and exercised long rays and new walls. Across 2,340 straight and rotating views the rock counts, matrix and color prefixes and buffer versions matched. Forward-view individual stone checks fell from 2,469,808 to 936,655.

A separate RTX 3080 D3D11 diagnostic compared the actual bridge draw prefix with and without asphalt depth. All 24 frames at 2388 x 1480 matched, including a repeat draw. The median time for the deck pair across 93 observations fell from 455,680 to 244,736 ns. This covers the bridge draw prefix only. Strict types and 308 focused tests passed. The five-field time-trial assertion matched the production save function and rejected missing, changed or extra keys. The full time-trial browser checks still need a rerun.

The local eight-flag build retained 331 files. The locked 90-second Windows High ride measured 16.8 ms p95 and 50 ms maximum with 0 intervals over 250 ms. The GPS check passed. Windows exercises the shared shoreline code and the existing deck path. It cannot validate Apple hardware. Require a new native Metal and M1 run, full High and Ultra pixel and collision comparisons and the remaining release checks. Hold release.

## MacArthur traffic shaders and Native iPad resolution · December 27, 2026

GPT-6 Codex investigated #466 at e521b880 on the GitHub test merge 9fe91b4d. Desktop Metal job 161314980426 failed at 133.4 ms p95 with two intervals over 250 ms. The first physical M1 attempt missed the 180-second welcome deadline. A second run of the same game reached the welcome screen in 101.527 seconds. High recorded 93 ms p95. The 714 and 679 ms stalls followed draws of the Chrysler 300S and police Mach-E. The preceding frames spent up to 548 and 523 ms in shader queries. Ultra took 139.227 seconds to start and measured 115 ms p95 with 2 intervals over 250 ms. Both Ultra stalls also followed the Chrysler and Mach-E exteriors. Their preceding draws reached 955 and 949 ms, including 944 and 870 ms of shader queries. The three Ultra architecture textures were resident.

The iPad requested Native but High drew at 1791 × 1110 instead of 2388 × 1480. Keep the full-resolution requirement. The new code lets explicit High and Ultra Native use 2× on Apple tablets within hardware and 4K limits. It preserves preset, software, automatic and flight limits. The covered tablet binding pass uses one triangle for eligible meshes before the complete original view. The selected ride now prepares the off-camera traffic materials before the existing fence.

The river shader rejects rays that cannot reach the bridge before rising above it. A separate RTX 3080 WebGL2 comparison of the original and revised intersection functions found zero differing channels for 41,943,040 rays over 10,485,760 pixels. This checks the intersection function only. Strict TypeScript and 274 focused checks passed. The eight-flag build retained 331 files. The original 90-second Windows High control and the intermediate build before the tablet changes both measured 16.8 ms p95 with zero stalls over 250 ms.

The candidate still needs physical M1 and native Metal verification, full High and Ultra visual and collision checks, and all release gates. No production release.

## M1 Ultra verification of #467 | 2026-12-20

GPT-6 Codex tested the integrated game source for 288e8630 locally with all nine Pages flags on a physical M1 iPad (iPad13,4, iPadOS 27.0.1, Safari). The first attempt had no accessible tab and never launched. After a new tab opened, three timed rides finished. Each remained in Ultra with a 1791 × 1110 drawing buffer, 4× MSAA, 16× filtering, shadows, reflections and 4K architectural textures. The player stopped at the Newsboy statue for the last 22 seconds. The timer covers active gameplay, including that stop.

| Run | Startup (s) | Active (s) | Moving (s) | FPS | p95 (ms) | Max (ms) | Launch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| M1ReleaseB | 34.953 | 90.226 | 67.703 | 42.194 | 28 | 121 | Clean |
| M1ReleaseC | 26.281 | 90.228 | 67.661 | 42.016 | 29 | 114 | Clean |
| M1ReleaseD | 42.765 | 90.222 | 67.692 | 40.722 | 29 | 124 | One restart |

No timed ride lost graphics or exceeded 250 ms per frame. The third launch included a WebKit GPU memory termination while preparing shadows before the timer. Startup time includes recovery. Settings were restored. Three consecutive clean starts remain unverified. On the RTX 3080, two local 90-second desktop runs averaged 44.32 and 48.78 FPS. They exceeded 250 ms on 11 and 5 frames, respectively. Desktop stalls remain unresolved.

The historical route tests now reconstruct the five changed inputs from 80ebeddb. The checks cover all 32 edited sections and unexpected trailing data. TypeScript and 202 tests across the nine affected files and four related runtime test files passed. This follow-up changes only tests, their data and these results. The measurements above use the unchanged game code from #467.

## M1 Safari startup integration | 2026-12-20

GPT-6 Codex integrated the Safari changes on 80ebeddb, retaining the new road fleet, the separate race boat path and animated boat pilots. The pre-merge production-mode code build used all nine Pages flags. TypeScript passed. The focused suite had 416 passes, two optional skips and three missing-model failures. After restoring the exact pilot fixture, all four tests in that file passed. The iPad measurements below cover the earlier branch and do not certify this integration.

### Physical iPad measurements before integration

Safari on iPad13,4 running iPadOS 27.0.1, Apple GPU. The three completed 90-second Ultra rides on 6be22337 plus source fingerprint 1b42aa1b74b7206f7d9bb807b0404c5abd40aa6b716a5e125a78d5ce9a6524e5 took 43.03, 23.53 and 26.33 seconds to play. They ran at 42.04, 41.73 and 42.01 FPS with p95 of 29 ms and no frame over 250 ms. All three stopped at the statue after about 67.7 seconds of motion. All retained native selection, a 1791 × 1110 drawing buffer, 4× MSAA, 16× filtering, adaptive scale 1, shadows, reflections and the three 4K architectural textures. The third completion followed a Safari restart. Two earlier runs on the same build using Remote Automation averaged 15.60 FPS and 89.39 seconds to play. The transport, process state and cache differed. The results do not establish a controlled speedup.

**Launch reliability remains unresolved.** Five other starts failed during the resumed set. Device logs identified WebKit GPU high-water terminations during repeated starts. A change to separate depth and color work and defer three additional base textures failed its physical checks and was reverted. The retained path releases the temporary river capture after land startup preparation, keeps full-size capture for water, and ends the muted automatic iPad intro at the first verse near 31 seconds. Explicit Race Day playback reached 66.36 seconds with zero dropped frames and entered gameplay after Skip. The automatic opening passed once. A later automatic start reached the menu but lost graphics while preparing the handheld camera. The additional moving check never started. No performance or stability waiver is implied by these measurements.

## Public road fleet and Race Day handoff · 2026-12-20

GPT-6 Codex checked the #464 sources at 1be4544bec. The public test waited for ten vehicles and both candidate tests still named a Charger. All three now wait for the simulation to publish its count and require exactly four unique cars with the correct roles and island routes. The Guide follows the black Chrysler to its nearest accessible path before visiting Scott Fountain for the Jetson. The original 180-second timeout and the mobile Cadillac trunk checks remain in force.

Windows Node 24.16.0 passed 51 startup, traffic and patrol checks plus three shared verification tests. The 160-second map simulation retained one silver Cadillac, one black Chrysler, the Mach-E and the Interceptor Utility through all 4,800 steps with zero proximity violations. The nearest separation was 144.96 m. The shortest vehicle journey was 1,173 m.

Chrome decoded the first Race Day segments from the pinned media commit using offline routes. Both desktop and emulated phone released the player before the pending 8.m4s response finished, then completed all three requests without failure. A separate simulated MediaSource test covers sound-on skip with 188.m4s pending and all 174 segments through end of stream. This does not certify full-length playback on a physical iPad, public network delivery or native rendering performance.

## MacArthur asphalt depth and river shading · December 27, 2026

GPT-6 Codex tested a local change to #466 at 663061b5 on test merge a5c7711c with main 64310cae. The last native Metal ride (52122121038, job 161214176161) failed at 134.6 ms p95, 428.7 ms maximum and three intervals over 250 ms. The recurring X229/Z413 delay still needs a native measurement.

The asphalt covers most of the concrete deck. Write its depth before drawing the concrete, preserving both original color draws. Only use the matching opaque pair in the primary desktop view. An earlier local version touched world.ts and failed historical collision source checks. This version binds after world creation and leaves world.ts unchanged. The water shader reuses range and bank calculations and skips reflection work for rays that miss.

Windows Node 24.16.0 passed strict TypeScript and 119 focused checks, including waterfront and collision checks. An isolated replay on #470 at 552f5920 passed 18 checks and retained its sky sampling. The eight-flag build contained 331 files, including 191 unchanged media files supplied from a hash-verified local cache.

On an RTX 3080 with Direct3D 11, the original desktop High ride at 1440 × 900 and scale 1 covered 1,243.02 m in 90.05 seconds. It recorded 5,396 frames at 59.92 FPS, 16.8 ms p95, 50 ms maximum, zero intervals over 250 ms and no errors or failed requests. All three synthetic GPS modes passed. A separate diagnostic observed depth replay on 2,198 frames, zero pixel differences in 49,248,000 pixels across 38 deck views and the original path on 14 outside views.

The full local suite remains incomplete. After restoring checkout inputs, 35 local-server checks, four symbolic-link checks and one POSIX path assertion still failed on this restricted Windows host. Keep their original assertions. Native Metal, High and Ultra equivalence, physical M1 and release checks remain open. No change to the locked driver, quality settings, thresholds or deadlines.

## Covered flower uploads and Cadillac panel preparation · December 27, 2026

GPT-6 Codex reviewed [the native river test](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52086123755/job/161056687204) on 7f186da3, test merge b73bcf57 with 64310cae. The 90-second High run at 1440 × 900 recorded 1,082 frames and 938.99 m. Metal failed at 134.9 ms p95 with three intervals over 250 ms. The 318.1 ms gap near X314/Z568 followed a 306.9 ms render submission. The 404.8 ms gap near X229/Z414 followed only 40.6 ms of submission. Even excluding all three spikes, the mean interval was 82.4 ms. The cause of the sustained delay remains open.

Hypotheses recorded before the respective edits. The first partial flower selection creates instance buffers on the moving bridge view. The existing covered desktop Metal view can prepare the immutable rows ahead of time while retaining the original draw and the live selection checks. Independently, the traffic Cadillac has a fitted, double-sided vertex-color suspension material absent from the wheel and paint list. Compile that same mesh under the existing covered lights even while the car is hidden. No new views, visibility changes or adjustments to the driver, scene quality, GPU deadline or acceptance limits.

Three new regressions failed before the fixes. Strict TypeScript, the full build and 91 focused tests passed. A Three.js buffer recorder replayed 1,804 flowers, the five covered stations and both live camera paths. Active matrix and color bytes, order and draw counts matched across 506 packet draws per camera. The initial 800,976 bytes moved under cover. Chase saved that full amount in motion. First person needed 331,984 extra update bytes, leaving a net reduction of 468,992 bytes. This measures CPU-side transfer requests only.

On Windows Chrome 159 with the RTX 3080 and verified local asset responses, the original 90-second desktop High ride failed with a 366.6 ms interval at X287/Z519. A separate instrumented run captured a 283.3 ms interval near X286/Z516. The preceding submission included a 266 ms PanelReveals draw and a maximum 263.1 ms shader query. These inclusive observations can overlap. The changed build ran with tracing off and recorded 5,302 frames over 1243 m, 16.8 ms p95, 66.7 ms maximum and 0 intervals over 250 ms. The driver passed and synthetic GPS passed. Direct3D does not exercise the Metal flower path. Native verification and release remain on hold.

## Reuse unchanged flower rows · December 26, 2026

GPT-6 Codex checked [the native desktop river ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52034359382/job/160891526246) on 0b1e359f, merge e5a4a222 against 64310cae. The unchanged 90-second High driver at 1440 × 900 recorded 1,140 frames, 999.33 m, 132.5 ms p95 and four intervals over 250 ms. The worst gap was 399.8 ms near X313/Z565 after a 393.7 ms render submission. Submission p95 was 22.9 ms. GPS passed. The shorter route and changed runner timing prevent an isolated attribution to flower packing.

Hypothesis recorded before editing: the packet rewrites and schedules the entire active prefix even when a visibility change leaves some or all of those rows unchanged. The new regression failed on the parent when returning to a previous selection. Keep the last packed mask separate from camera state, preserve ordered leading rows, and update only the remaining suffix. Keep pending writes intact until Three consumes them. Initial buffer allocation already copies the whole array.

Strict focused TypeScript and 18 tests passed in isolation against both branch and test-merge inputs using Node 24.24.0 and Three 0.185.1. In each comparison the CPU harness sampled 921 stations (0–1,150 m every 1.25 m along the bridge heading), two camera offsets and High and Ultra. It used the mapped garden and Three WebGLAttributes with a memory-backed buffer recorder. Across 3,684 views, 2,960 direct flower and stem draws matched in order, geometry index count, instance count, matrix and tint bytes. Subsequent update requests fell from 300 to 276 and from 30,740,224 to 16,451,328 bytes. The initial allocation total remained 3,203,904 bytes. These are simulated buffer transfers. A new native ride, visual and collision comparisons and applicable device checks are still required.

## Static flower rows in the Metal colour pass · 2026-12-26

GPT-6 Codex reviewed [the 90-second native High ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/51981811682/job/160852799418) on d7816376, test merge 6b8fa025. The 1440 × 900 Apple Metal sample failed at 100.4 ms p95 with 105 intervals above 100 ms. One 262.8 ms gap at X318 Z575 followed a 266.6 ms CPU render submission. Submission p95 was 17.5 ms. GPS passed. Keep the isolated spike separate from sustained frame cost.

The original draw stops at the last visible flower row. It still submits fully clipped rows between visible ones. The regression failed on the parent. The change packs eligible direct flower and stem rows only after their visibility stabilizes, preserving the matrix and tint bytes in order. Reflections, shadows, XR, fallback and picking use the original geometry.

Strict TypeScript and 17 focused garden tests passed separately on the branch and test-merge sources with this change. A CPU sweep of 1,844 mapped first-person and chase views on High and Ultra agreed on both sources. Independent plane checks covered every omitted row and byte comparisons covered the retained transforms and colours. The direct draws omitted 31,754,240 of 111,659,584 triangles across those views. They scheduled 288 buffer updates covering 64,195,616 bytes of active data. The quarter-draw threshold experiment saved fewer triangles for little bandwidth benefit. Buffer cost and native performance remain unverified. Keep the full original ride and all visual, collision and physical-device gates.

## Sunset Point maple draws · December 26, 2026

GPT-6 Codex reviewed the [native Metal ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/51929025349/job/160700507358) for 60f51d55 tested as 4dac8c04. High recorded 1,301 frames at 1440 × 900, 116.6 ms p95, 233.4 ms maximum and zero intervals over 250 ms during the ride. The GPS follow prelude recorded one interval over 250 ms. The ride failed the 50 ms p95 limit. CPU render submission measured 17.6 ms p95 and peaked at 230 ms before the frame near X 311.12, Z 561.96. This does not identify the cause of the sustained delay.

The distant limestone prototype had 60 distinct records for 60 corners, so reindexing it would not help. The next hypothesis concerns static maple leaves. Where a visible tile ends in fully clipped trees, omit those trailing instances for this colour view alone. Use bounds covering both authored leaf shapes. Preserve the original draw order, shadows, reflections, camera detail thresholds and collisions. Accept only native or verified non-wind atmosphere hooks. Fall back when the source buffers or shader change.

The regression failed before clipping and again with the real atmosphere applied before shader recognition was added. Strict TypeScript and 16 focused tests passed with the current main garden dependencies. A Windows Node 24.16.0 fixture used the mapped Sunset Point garden, WorldAtmosphere, 191 simulated bridge positions, two camera modes and High and Ultra. In 488 of 764 views, the candidate skipped 792 groups of 2,400 leaves. Independent transformed bounds for every omitted group were completely outside a camera plane. This removes 1,900,800 of 50,577,600 cumulative leaf submissions across those views. These counts do not measure frame time. Full-scene pixel and collision comparisons, the native Metal ride and physical tablet checks remain open.

## Sunset Point renderer and source checks · 2026-12-26

GPT-6 Codex reviewed the [build failure](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/51923184623/job/160535074204) on 4cb80121 tested as 380e8b76. Fourteen historical collision checks and one Safari check rejected the edited sunsetGarden.ts. GitHub skipped native-desktop. No frame p95 or stall count was recorded.

Restore the garden producer exactly. Test whether identical vertex reuse on stable Metal colour packets reduces work without modifying the geometry used by picking, shadows or original draws. The renderer keeps the original path on changes to the source buffers or draw range. No changes to the ride driver, workflow, historical projections or expected source hashes.

The restored garden matches abb131a9 on the branch and 737dd584 with main 64310cae. The original projection functions recover archived eaa002a2 and reject all five mutated edits. The packet regression failed before the renderer change. Fourteen focused tests and strict TypeScript passed on the branch and with current production garden dependencies. In each 1440×900 Chromium SwiftShader crown fixture, the High and Ultra settings produced ten matching before/after images with identical draw and triangle counts, 310 matching ray hits and 240 matching flight solids. All eleven combined crown draws used indexed geometry. Full-scene equivalence and native Metal performance remain unverified.

## Sunset Point crown indexing · 2026-12-26

GPT-6 Codex reviewed [the native desktop ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/51903942989/job/160487215450) and report.json from artifact 17902010583. PR head 4f7a2d9c was tested as 42040cd2 with main 64310cae. High at 1440×900 on Apple Paravirtual Metal recorded all 1,267 frames, 116.8 ms p95 and two intervals above 250 ms. At X 311.76 Z 563.11 the 316.7 ms interval followed 314.1 ms of CPU render submission. At X 393.29 Z 710.37 the 393.8 ms interval followed only 12.4 ms of submission. Submission p95 was 18.5 ms. Neither GPU execution time nor the cause of the longest interval is established.

Hypothesis — the first Sunset Point view repeats vertex processing on non-indexed inner crowns. Share only identical position, normal and UV tuples within each prototype, retaining every triangle in order. Near storage falls from 540 to 101 vertex records, distant from 240 to 57. Leave the limestone and leaf meshes alone. At two simulated 60° forward views near the logged positions the same 520 and 290 visible instances referenced 29,640 and 16,530 distinct per-instance vertex records, down from 124,800 and 69,600. These are input counts, not measured shader invocations.

The new test failed before the change. All 14 garden and packet tests and focused strict TypeScript checks passed with Node 24.24.0 and Three r185. A mapped garden comparison matched all 240 flight solids and 310 ray hits. Ten 1440×900 Chromium SwiftShader images of the garden fixture (five views at each High and Ultra garden setting with shadows) matched byte for byte with unchanged draw and triangle counts. These isolated checks do not certify full-scene visual equivalence or Metal timing. The original native acceptance test is required.

## MacArthur span boundaries · 2026-12-26

GPT-6 Codex reviewed the [90-second native Metal failure](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/51883982941/job/160445643417) on 4cb73c28. High at 1440×900 produced 1,783 frames, 100.0 ms p95, 118 ms p99, 234 ms maximum and zero intervals above 250 ms. The two longest intervals followed 233.4 ms and 216.4 ms CPU render submissions on the bridge and island landing. Submission p95 was only 16 ms. These outliers do not identify the cause of sustained frame time.

Hypothesis — the diagonal crossing leaves invisible triangles at both ends of the selected range. Bound contiguous groups of 32 triangles within each span and trim only disjoint ends for each camera and light. Retain one draw, index order, original raycasts and offscreen-target fallback. Reuse the compacted procedural index to avoid a copy and avoid wrapping block numbers above 255.

Node 24.24.0 passed both new cases in src/belle/macArthurSpanCulling.test.ts (both failed before), six garden packet cases and strict targeted type checking. A synthetic 10 m sweep from the mainland along the bridge axis at 81 positions used the five pinned GLB meshes and 19 procedural bays. With a 60° perspective view and 130 m orthographic light, submitted bridge triangles fell from 6,371,789 to 6,206,307 for colour and 3,878,845 to 3,589,252 for shadows. Including two extra samples at the logged positions, every one of 462,072 additional omitted triangles lay fully outside a frustum plane. The six display indices matched byte for byte.

Eight 480×300 Chromium SwiftShader fixture views using standard GLB surface proxies, procedural concrete and directional shadows matched every RGBA byte. All 126 ray hits matched including distance, face index and object name. These checks cover the isolated geometry. Full High/Ultra equivalence and native Metal performance remain unverified for this change.

## Garden instance uploads · 2026-12-25

GPT-6 Codex reviewed [the original Metal ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/50678369901/job/156381282830) on 314b8e96. The 90-second High run produced 1,527 frames at 101.9 ms p95 and one interval above 250 ms (268.7 ms at Shelter #1). MacArthur Bridge at X 313.18, Z 565.67 had a 257.8 ms render submission followed by a 249.7 ms interval.

The existing preparation pass drew the tiles individually while combined instance buffers first became eligible during play. Test whether populating them during covered desktop Metal views reduces first-use work. Keep preparation draws native and limit subsequent buffer updates to the rewritten prefix. The cause of the Shelter #1 stall remains unresolved.

All six packet tests and the focused strict TypeScript check passed. A three-tile Chromium SwiftShader fixture with shadows produced identical RGBA bytes over eight frames and matched all 144 ray intersections. The first gameplay frame used four draws instead of six including shadows. This fixture does not establish full-scene equivalence or native performance. The unchanged Metal test is pending.

## MacArthur Bridge garden and wake grid · 2026-12-20

GPT-6 Codex used production merge 80ebeddb as the comparison. The earlier Metal rides stalled on the launch lane near (312.90, 565.17) and (311.08, 561.88). The desktop Metal loading pass now uses the full rider and shadow view at (311.94, 563.44) with the original completion deadline. The four later views and spawn restoration remain in place.

The new coordinate and grid translation checks failed on the previous code. After the change, all 46 focused tests passed on Windows and TypeScript passed. A comparison of 1,440 updates across four moving vessel classes found identical position and patch tag bytes, live indices and draw counts. Individual wake patches rebuilt their indices 886 times instead of 2,635. Both versions uploaded the combined index buffer 577 times. This is a reduction in CPU work. Native acceptance still requires 90 seconds on Metal at 50 ms p95 or better with no intervals over 250 ms.

## Rider and fleet integration from #459 · 2026-12-20

GPT-6 Codex integrated #459 (b20d6c289) with the production Cadillac release (860b3a431) and the rider, phone HUD and Race Day fixes from #462 (6be223375). The original staging Pages run failed the runner digest and three frame clock tests. The integration registers all six patrol suites in both runner lists and projects only those exact additions for the original digest. The isolated frame clock now owns a mirror disposal stub.

Windows Node 24.16.0 passed strict TypeScript. The targeted run passed 366 checks, skipped three optional benchmarks and failed the Python authoring check because the executable could not start. The wider local suite also encountered unavailable loopback HTTP, restricted temporary Git writes and missing local fixtures. Hosted validation remains required. Boat support and steering tests passed after fitting the current offshore cushion and helm, and the Mustang now starts in its own driver seat. Detailed river hulls retained the original collision envelopes with 10,506 and 10,182 vertices on the two freighters, 10,782 on the tanker, 9,996 on the excursion vessel and 2,484 on the fishing boat. The two Python authoring checks passed after selecting the installed interpreter. This brings the targeted results to 367 passed and three skipped. The local build matched 41 pinned assets. On 4315d8c7, GitHub Pages run 50664005691 passed the full game check, tests, build and Greater Detroit policy.

The chooser comparison previously paired the old factory with new rider and passenger inputs that have no preview slot. The comparison now loads setup, CSS, choice and car data from the same Git revision as its factory. The real GLB checks passed locally for the original desktop, new desktop and new phone chooser using SwiftShader and local file routes. Vite compiled the fixture and all five baseline modules. The original assertions, input requirements and deadlines remain in place.

On an RTX 3080 in Chrome using ANGLE D3D11 and offline static files, the High desktop rerun recorded 5,391 frames over 90 seconds, 67.6 seconds moving and 1,243.02 m. Frame time reached 16.8 ms p95 and 50 ms maximum with no intervals over 250 ms. The first local GPS test lacked the map file. With the map restored and offline routes attached to the second browser context, GPS off, marker and follow passed at 17.5, 18.1 and 17.6 ms p95, each with zero intervals over 250 ms. The emulated phone ride reached 16.8 ms p95 and zero intervals over 250 ms. Its initial GPS session was denied local HTTP access. The rerun with the same offline transport passed the phone ride and all three GPS modes at 17.4, 17.5 and 17.5 ms p95. The Pages run for 4315d8c7 passed 2,494 game tests, skipped four, passed desktop, mobile and reduced motion, and produced a 1,018.6 MiB package.

**Release on hold.** The 90-second Detroit River check on the Apple Metal virtual GPU measured 133.2 ms p95 for b6cc7064 (job 156344432483). The prior release candidate measured 116.7 ms (job 156326388413). The required ceiling remains 50 ms with no intervals over 250 ms. A physical M1 iPad and High versus Ultra visual equivalence have not been verified.

The cinematic job attempted to choose the offshore boat in a build without river realism. With Pages flags, a local 390 × 844 touch check then found Hatch over High. Moving Hatch below the map restored both 44 px targets. Boat boarding, steering, throttle, braking, cockpit, pause, return and touch input passed with local static files.

A moving rectangular wake changes positions without always changing the triangle layout. Reuse the index buffer when both patch counts and strides match. Across 1,440 updates for four vessel classes the active indices, positions and patch tags matched the original bytes. Index update notifications fell from 1,394 to 577 and requested index ranges fell from 126,981,576 to 124,185,768 bytes. These are buffer measurements only. Eight river, geometry and livery checks and strict TypeScript passed. Repeat the unmodified Metal ride on this revision before release.

## Cadillac Pages validation repair · 2026-12-20

GPT-6 Codex traced the three failures from Pages job 156298632260 on PR #463 at 162000fe. The speedboat fixture now resolves from the game root after bundling. Node can load the Cadillac panel class with type stripping alone. The landmark comparison accounts for exactly the eight new build and test registrations and keeps its original runner digest. Missing, changed and duplicate registrations are covered.

On Windows with Node 24.16.0, TypeScript and all 30 tests in the three affected suites passed, including the original GLB, collision and historical driver assertions. Git needed a writable temporary folder and long paths for its synthetic repository. These are local checks. The earlier 283.4 ms pause remains recorded below.

## Cadillac suspension, trunks and audio · 2026-12-20

GPT-6 Codex combined the Cadillac parts of 10e5f5ae with 85190e09 and 9757cbd9 on top of the Race Day game at c08ebbc8. The six-speaker lid on the silver car uses two moving woofers, two mids and two tweeters. Both trunks use the three-pump rack adapted from the Fleetwood Blender reference. The red trunk has the pump display without the speaker panel. The red car's full hop is still limited to 0.46 m. The reference video showing a rear bumper stand is beyond this range.

- 184 focused tests passed. TypeScript passed with no diagnostics. The local production-mode bundle used the nine Pages flags and the c08ebbc8 loading-shot assets. SHA-256 of the entry module was 124f532a9dcdf18a03646fc4fed025fe150adb1afc94c12028e2d132ee1e604f.
- The initial mirror housing reached through the glass. After moving the assembly into the cabin, windshield rays and projected screen corners passed on both fitted models at low, cruise and raised stances. The corrected silver trunk tub blocks sight lines to the road.
- The suspension suite sampled 85 silver and 579 red poses. The finished cars used 24 and 31 mesh draws respectively with 7,864 and 8,000 added triangles. Moving the red mounts inboard kept the spring wire at least 20.86 mm from the tire envelope. The raised tank and swept pipes cleared pavement by at least 10.99 mm over 16 switch combinations and three steering inputs.
- Chrome on Windows, RTX 3080, D3D11, 1380 × 848, local static assets, reduced motion. Both trunk controls, cabin views, occupants and acceleration passed with zero page or asset errors. The silver car covered 8.88 m and the red car 10.33 m in these short functional checks. The debug overlay counted long intervals during initial loading and camera changes. These runs do not establish hitch-free gameplay.
- The music graph and simulated input tests cover bass filtering, signed speaker travel, independent lid and plate movement, the metallic panel signal, muting and cleanup. Listening on the physical device is outstanding.
- The desktop High run at 1440 × 900 and DPR 1 covered 90.001 seconds and 5,244 frames. p95 was 16.8 ms. One 283.4 ms gap near X 285, Z 515 on MacArthur Bridge failed the 250 ms gate. The preceding render submission took 286.4 ms. All three GPS windows passed with no page or asset errors.
- A direct connection to the Apple mobile device service on this Windows host failed with EACCES. Physical M1 iPad verification and the packaged Pages result remain separate release checks.



## Race Day startup · 2026-12-20

GPT-6 Codex tested the production-mode game with the Pages configuration, the published Race Day MP4 and the existing island assets. TypeScript passed, as did 57 startup, opening and stability tests. Chrome played the 355-second master muted on launch. Enabling sound, pausing, resuming past 23 seconds and skipping released the video and sound control. The startup browser suite passed on desktop and both reduced-motion phone viewports after following the original request across GitHub media redirects.

A first run on an earlier preview timed out reopening the ride menu. The final runtime at 15e3581b completed the 90-second High Onewheel ride on Windows RTX 3080 with 5,246 frames, 16.8 ms p95 and zero frame gaps above 250 ms. The driving test uses reduced motion. The film playback check ran separately. These observations cover desktop Chrome and viewport emulation only.

## M1 iPad weather and sky verification · 2026-12-15

GPT-6 Codex ran 90-second Onewheel rides on a physical iPad13,4 in Safari on iPadOS 27.0.1. Private builds used the Pages flags and public game assets. All 24 original Vite JavaScript and CSS assets matched the public hashes. The local HTML lacked the Pages music destination. A local SHA-256 implementation verified the GLBs on HTTP. All rides used Ultra with the 60 FPS cap, 1791 × 1110 drawing buffer at startup, full adaptive scale, shadows and all three Ultra architecture textures. The test restored the saved settings.

| Local build | Distance | Average FPS | p95 | Longest frame | Calm mist |
| --- | ---: | ---: | ---: | ---: | ---: |
| Particle fix 6dbb90aa | 1,243 m | 17.54 | 82 ms | 158 ms | 0 |
| Original 2410df8e | 1,042 m | 12.52 | 107 ms | 219 ms | 32 |
| Particle and sky fixes ebfc0167 | 1,042 m | 12.51 | 109 ms | 253 ms | 0 |

The last two rides covered the same four locations in 1,129 frames each. Median draws fell from 440 to 439. Both spent a median of 40 ms in CPU render submission alone. One frame exceeded 250 ms in the combined build. These rides missed 60 FPS. The earlier public result and the longer local route cannot isolate the effect of either change.

On both updated builds, 8 m/s wind and a storm with no wind each submitted 32 mist instances. Clear weather at 2 and 3 m/s and fog at 1.5 m/s submitted none. Rain stayed visible during the storm.

The public relative HDR path returned 404. The worker now resolves the same pinned file as the main loader. The pinned response matched the expected hash and size of 4,434,394 bytes. A separate Safari startup check observed the worker returning the 2048 × 1024 sky and 512 × 256 reflection probe while island models loaded. The local sky tests compared the pixels and texture sampling with the fallback. No startup speedup was established.

TypeScript and all 36 focused weather, sky and asset checks passed. The full Windows suite encountered three frame-target fixture failures at symbolic link creation (EPERM) and a separate wildlife test that assumes a Unix path for a synthetic profile. Three optional CPU benchmarks were skipped. The original checks and performance limits remain in place.

## Ultra Cinematic on the live M1 iPad · 2026-12-15

GPT-6 Codex tested public build 2410df8e before the local mist change. Safari on the physical iPad13,4 verified the deployment manifest and HTML hash, then loaded main-BctWvtMU.js. The game was playable in 44.41 seconds with the opening scenes skipped. The automated Onewheel ride started at Jefferson Avenue with the 60 FPS cap. Ultra was active with all three architecture textures resident at both endpoints. The test restored the previous graphics preference.

The 90.234 seconds of foreground gameplay included 68.021 seconds moving and 1,243 m of travel. The game recorded 2,625 frames at 29.09 FPS, below the 60 FPS target. Frame time was 40 ms at p95, 58 ms at p99 and 143 ms at worst. One frame exceeded 100 ms. There were zero visibility interruptions, dropped samples or context losses.

## Windborne mist in calm weather · 2026-12-15

GPT-6 Codex compared the local change with 2410df8e. TypeScript, git diff --check and 92 focused tests passed. Coverage included manual and observed weather, calm transitions, ground, water, flight, shelter, reduced motion and the particle preference. Wind at 6 m/s or higher, storms and precipitation of at least 80% intensity qualify for mist.

The local Three.js controller comparison ran 5,400 updates per condition at a fixed 1/60 second step. The camera moved east 0.25 m per update from (170, 3, 80) over exposed land in High. Calm weather went from 32 mist instances per view to zero and avoided 5,400 land queries, 258 height queries and 675 shelter checks. Wind at 6 m/s and storms at 15 m/s retained 32 instances per view. Light rain at 2 m/s retained all 597,714 rain instances across the run. These are controller counts without a GPU timing measurement.

## Birdsong in submersibles and underwater · PR #399 · 2026-12-15

GPT-6 Codex tested the audio changes based on 3c9d4e0b. TypeScript and 97 focused tests passed. Simulated Web Audio nodes verified recorded calls, delayed decoding, procedural fallback chirps, spatial stereo and eight-channel output. The swimming test covers an above-water chase camera during a dive and the return to the surface. A separate check of the cabin audio branch passed 16 combinations of vessel, depth, pause and river audio availability. No physical speaker or device listening test was performed.

## Detroit hydroplane and Jasper reel · PR #454 · 2026-12-15

GPT-6 Codex tested the game and media at bc9ae1e0. All 123 focused tests and TypeScript passed. FFmpeg decoded all 30 revised clips. Chrome played the 15.059-second map trace, 52 scenes and 12 story cards in order, then opened the menu and entered gameplay. Sound started on request with 53 cues. The two retired clips were never requested. The map appeared left in portrait and right in landscape across five emulated viewport sizes. The full 90-second desktop run on Windows with the RTX 3080 recorded 5347 frames, a 16.8 ms p95 and no frames above 250 ms. GPS regression passed with emulated positions. No physical iPad or Mac measurement was taken.

## Electric unicycle mirrors · PR #399 · 2026-12-15

GPT-6 Codex tested the mirror changes based on 92099b1c. TypeScript and 117 focused tests passed, including race physics, split-screen mirror captures, co-op seat selection and wheel controls. A separate check of the solo render branch covered all five wheel profiles with reduced motion on and off. The race renderer is unchanged. These were local logic and renderer tests. No new FPS or device measurement was taken.

## Sea Creature and rear-camera integration · local · 2026-12-14

GPT-6 Codex on a3c8fa92 with the rear lighting revision. The game build with Pages flags passed. Local Chrome started Sea Creature, the GHOULIES speedboat, Detroit Jetson ONE and the black 300S, accelerated and toggled live mirrors. The speedboat hatches responded to touch and J. The asymmetric amber eye, gills and fangs were checked on both sides. All 27 delivery and sharing checks and five fleet checks passed. See PERFORMANCE_BASELINE.json for the High ride results.

The Windows test run on the fleet branch covered 3,322 cases across the complete script groups, counting repeated suites. 3,315 passed and three were skipped. Windows refused three symlink fixture setups. The allocation cleanup test looked up a POSIX path on Windows. The original test files and limits remain intact. Hosted Linux results are separate. No physical tablet or deployment result is inferred.

## Fleet mirrors and Detroit finishes · local · 2026-12-14

GPT-6 Codex, base 8a9b2e50. The final focused suite passed 327 checks with two skipped. TypeScript and the local river build passed. Chrome at 1140 × 700 verified live mirror frame updates, steering and M on the speedboat, jet ski, Jetson ONE, 300S and both Cadillacs. Twelve view cases showed the correct left, center and right targets. The three views use a single shared rear panorama. Chrome opened the speedboat hatches by touch, closed them with J and checked acceleration, throttle motion and GHOULIES paint selection. The Detroit Jetson loaded both graphics. These checks cover local functionality. They do not establish physical-device performance.

The release branch integrated the #443 and #444 flight and engine changes from 01d9e13b. TypeScript passed again after integration. See the pull request for hosted build results.

## Mach-E GT, Interceptor Utility and 2010 Chrysler 300S · local · 2026-12-14

GPT-6 Codex, base 8a9b2e50. All 250 focused tests passed. TypeScript and the local build with VITE_BELLE_RIVER_REALISM=1 passed. The prior Lancer preview is superseded. These checks cover desktop behavior only.

- A fresh Chrome session at 1140 × 700 with touch enabled started the 300S, opened the Ride tab and exercised Whisper, Engage and Unbridle with both the standard and custom 400 hp settings. The simulated patrols were the Mach-E GT and Interceptor Utility. Their operating modes change acceleration within existing road limits. Fleet tests still check both patrols and both civilian vehicles. The meshes, markings, rolling wheels and light effects are procedural. The distribution and preview have no dependency on the Lancer archive.
- J opened all six panels on the parked Chrysler. C showed the trunk audio deck. After closing everything, E, 3, 1, 2, T and U each toggled an individual panel in both directions. A menu tap and U during acceleration operated the roof. The scripted camera review also checked the passenger's head rotation in two poses. Reduced motion and door-side reactions passed automated tests.
- The production 300S payload matched the game's source SHA-256. The preview responded with HTTP 200. No deployment, physical mobile check or frame rate certification was performed.

## Detroit road and river vehicles · local · 2026-12-14

GPT-6 Codex on base 8a9b2e50. TypeScript and the production build passed with VITE_BELLE_RIVER_REALISM=1. All 236 focused tests passed. These were functional checks. No FPS, physical iPad or publication result is inferred.

- The 300C's close mesh now has a single chrome surround, recessed diamond screen and separate wing badge. The player door still owns its trim and glass. Three paint levels passed the normal and index checks. Chrome rendered matching before and after views from both sides, at the grille, front quarter, rear quarter and with the driver door closed and open. The build and source model SHA-256 values matched. New continuity checks sample inside both doors at four or more shared heights. An initial check assumed a 1.4 m span between vertices on every row, which the independent door triangulations did not supply.
- Earlier local Chrome checks in this worktree exercised both Cadillac dashboards. A parked front switch took both front channels from 0.44 to 1. A rear command worked while accelerating from 4 to 6 mph. WJLB tuning and the expanded controls responded. External radio stream availability varies. Rear plates were checked on both Cadillacs and the 300C.
- Sea Creature and Detroit Rise reported ready. The default build hid the speedboat and jet ski, so the local preview was built with the river flag. The visible controls use the marine console. Reading the underlying telemetry while accelerating returned 19 mph offshore and 32 mph on the jet ski. These are brief samples, not top speeds. All four wraps use Higgsfield artwork.
- The owner-supplied Lancer is private. The loopback preview returned HTTP 200 for the local model. The distribution contains no Lancer GLB. The optional local path substitutes the nearby patrol sedan and keeps the normal distant traffic model.

## Wildlife production port · December 14, 2026

GPT-6 ported the wildlife changes from `27494f40` onto production `01d9e13b`. The production school planner and fishing session remain intact. The source now registers both new fish tests in the wildlife suite. The branch-specific results below describe the original development checkout.

- TypeScript, the deer body reproduction check, 73 focused tests and 66 additional shoreline and world checks passed. The focused 77-module Vite build preserved all four binary assets byte for byte. A Chromium WebGL check exercised both animated and frozen poses, including two instanced walleye.
- The Windows wildlife suite passed 176 of 177 tests. The existing CPU cleanup diagnostic uses a hardcoded POSIX key for a path built with platform-specific resolve. Its test file passed all 12 checks with Node's POSIX path module. The diagnostic and assertions are unchanged.
- These are preflight results. Production publication and live iPad measurements require separate verification.

## Freshwater fish · December 14, 2026

GPT-6 updated the local `upgrade-redesign-deer-20261214` branch based on `0fa632cb31`. The eight existing fish species now have Blender meshes, moving gills, jaws, fins and tails. Loading starts on approach. The original meshes cover loading, failures and the two distant native school levels. Species selection, population and habitat plans are unchanged.

- Blender 5.2.1 reopened the packed scene independently. All eight meshes have four animated shape keys plus Basis, two textures are packed and the start and end vertex positions match within 0.0001 model units for each action.
- The focused Node suite passed 127 tests with no skips or failures, including 53 fish and aquatic tests and 74 shared material and deer tests. The new tests check the binary layout, motion, close and distant pools, one shared asset request, catch orientation and disposal. TypeScript passed with `tsc --noEmit`.
- A focused production Vite build of the six entry points transformed 68 modules. Both WebPs and the animation cache matched the source bytes. Chromium with SwiftShader rendered an animated instanced walleye pair and reproduced the same image when the clock stopped. All six rendering paths installed the new meshes with no WebGL errors. The offline viewer was checked at desktop and phone viewport sizes. The 20-second, 1280 × 720 video decoded successfully.
- These were isolated scene checks. The full island build, physical device frame times and production deployment were outside this run.

### Texture origin and authoring

Higgsfield generated two high-quality 2K sheets with GPT Image 2.6 from the supplied bass and multi-species references. The game ships WebP encodes at quality 88 and effort 6. The user's reference photos stay outside the game.

| Sheet | Job | Original PNG SHA-256 |
| --- | --- | --- |
| lake | `89019af6-1010-4e65-a369-59780ebeb31a` | `79bdc188fa3fa6eaca1f09d084e4f96ddbde544045aed209ecfd3485ae28d319` |
| river | `ed4aa7fd-244e-404b-8576-f70cb6d8d667` | `50c25f31f8f083f59a15189771a2b619c08ca437533a15b17d01865730444c13` |

To reproduce the editable scene and motion cache, run these commands from the game directory with Blender 5.2.1 and a fresh output directory.

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/companion-authoring/freshwater/build_fish.py -- src/belle/freshwater fish-export
blender --background --factory-startup --disable-autoexec fish-export/Belle-Isle-Fish.blend --python-exit-code 1 --python scripts/companion-authoring/freshwater/verify.py
```

The meshes use the two source sheets in `src/belle/freshwater`. Keep the generated `swim.bin` and `swim.json` together when updating the game. The viewer and video use the runtime shader and the same baked animation data.

## White-tailed deer · December 14, 2026

GPT-6 worked on the deer in the local `upgrade-redesign-deer-20261214` checkout based on `0fa632cb31`. The animal mesh and material are shared by the Nature Center meadow and four forest clearings. No world staging, collision, behavior or release files changed.

- The original frontal render showed the eyes outside the cheek. The rebuilt contour and forward-facing lids place their inner corners inside the cheek. The first texture projection repeated the nose under the jaw and stretched the crown. The revised projection confines the nose to its own surface and blends the profile around the jaw.
- `node --test src/belle/deer*.test.* src/belle/realisticMaterials.test.ts` passed 74 tests with zero failures or skips. This includes shared image loading across five concurrent habitats, eye and ear attachment, grazing and fleeing, hoof contact, culling, material reuse, buffer limits and unchanged meadow fixtures.
- TypeScript passed with `tsc --noEmit`. The offline mesh builder passed `node ../tools/build-deer-body.mjs --check`. A focused Vite production build of `src/belle/deerHerd.mjs` emitted a byte-identical 2,048 × 2,048 WebP with a content hash. All game source references resolve relative to the deer module.
- Chromium with SwiftShader rendered the game herd under fixed preview lighting from the front, side and three-quarter views and in a grazing pose. The offline comparison viewer passed input and layout checks at 1024 × 800 and 390 × 844 with reduced motion. These checks used an isolated scene. Full gameplay performance, physical devices and production deployment remain untested.

### Texture origin

Higgsfield job `af965620-a428-4260-b4ef-c83105ddcf8d` generated one 2K sheet with GPT Image 2.6 on high quality from the user-supplied close-up of a doe. The source PNG has SHA-256 `41edf96c16b692fdadedf6fea6e461d8eb3a929d4f93006d419c982e9d1b3c3d`. The game uses a WebP encode at quality 88, effort 6. The profile, frontal face, flank fur and ear interior each occupy one quadrant. The game derives the white coat and preserves the original fawn spot pattern in the shader. Only the generated texture ships. No reference photos are bundled.

## Chrysler 300 V8 · local · 2026-12-14

Codex (GPT-6). The generic sport loop had one pitch curve and no distinct exhaust under load. Rendered two original clips from synthesized V8 pulses and the existing ElevenLabs sport texture. The user’s references guided the 5.7 HEMI tuning. No video audio was bundled.

- TypeScript and all 99 focused tests passed. The new tests cover ignition, loop timing, shift hysteresis, free revs, automatic reverse, cruise, mute, photo mode, restarts and switching to the Cadillac.
- Built the changed code with Vite using the prior staged static files. Chrome 158 drove the Onyx Black 300 Sport and the Cadillac control with no page or HTTP errors. The Chrysler fetched both new clips and neither previous car loop. The Cadillac retained its own V8. Combined Chrysler clips add 69210 bytes.
- A Chrome game capture included ignition, idle, throttle, an upshift from about 3930 to 2853 modeled rpm and lift-off. These estimates come from the playback rate of the 2,700 rpm sample. The local preview played in Chrome and fit a 390-pixel phone viewport. No 90-second High ride or Pages run in this pass.

## Drone rotors and Cadillac ignition · local · 2026-12-14

Codex (GPT-6). Local base 8a9b2e50. Reproduced the three motor clips with Node and FFmpeg using the existing ElevenLabs recordings. The new imports total 218343 bytes, down from 247110 bytes. The original recordings remain render inputs.

- TypeScript passed. All 97 focused tests passed across vehicle motors and cues, Belle audio, Cadillac audio and ride, Jasper speech and avionics, and Jetson mechanics. The sparse checkout needed the tracked radio manifest, aircraft, pilots and hydraulic Cadillac fixtures. Node used TypeScript transformation for parameter properties.
- Built the game code with Vite and reused the static files from the prior locally staged main build. Chrome 158 started all four rides at 1440 × 900. No page errors or failed HTTP responses were observed. Both Cadillacs started at offset zero and looped from 1.25 s in the 5.75 s clip. The hydraulic car also loaded pump and valve sounds. Both aircraft played the Jasper intro and varied rotor pitch under thrust and boost. See PERFORMANCE_BASELINE.json for measured rates.
- The first starter sounded too tonal. Added mechanical engagement and a pulsing load, rendered again and checked both cars and flights in Chrome. These are targeted sound checks. The 90-second High ride, physical devices and Pages release were outside this pass.

## iPad Boat Club driving stall · local · 2026-12-13

Physical iPad13,4 (iPadOS 27.0.1) through Safari Remote Automation over LAN. Pages flags, hydraulic Cadillac, first-person driver, radio open, five station changes, 90 seconds at up to 41 mph. Each run used the existing Automatic policy, ending on Smooth at 0.65 adaptive scale and 0.813 pixel ratio. No deadline changes. Results are individual observations. Device temperature and power state were uncontrolled.

| Build | Selector | Entry | Average FPS | p95 | Worst driving frame | Over 250 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged baseline 96a189de | 196.975 s | 45.424 s | 17.24 | 86 ms | 1,484 ms | 1 |
| Four reserved slots | 233.324 s | 24.338 s | 16.86 | 88 ms | 273 ms | 1 |
| Retained main-CMNCEcdN.js | 225.416 s | 23.476 s | 16.95 | 88 ms | 229 ms | 0 |
| Reverted early architecture pass | 243.931 s | 23.319 s | 16.64 | 90 ms | 227 ms | 0 |

The retained car startup keeps the island's spotlight count stable as the club enters view. It avoids counting incoming dock lights twice while compiling and loops over unshadowed spots without maps. The baseline driving spike at 57.2 seconds did not recur. The remaining peak came at 17.45 seconds. The retained run had no context loss or logged errors. It missed the 180-second selector target and did not raise mean FPS. Excluding user input, combined wait rose from 242.399 to 248.892 seconds. Earlier preparation of architecture and expanded batching coincided with a 14.453-second gap and were reverted.

All 509 targeted tests and TypeScript passed on the restored source. All 321 rebuilt files matched the device package by SHA-256. All 296 files other than JS and HTML matched the baseline. The package manifest digest was 85ea1ce1845138e914e6feff17eeda075e79adbbcc6b758994ddd3110f785c52. Local evidence is in Detroit-Live-Earth-Panels/review/ipad-drive-{a,b,e,f}-physical.

## M1 iPad Cadillac driving stalls · local · 2026-12-13

Physical iPad13,4 (iPadOS 27.0.1), Safari Remote Automation over LAN. Same Pages flags, release media and Automatic quality policy as the preceding comparison. No timeouts or graphics settings changed.

- A diagnostic drive traced the long bridge stall to first use of six moored boat programs. Draw calls took 2,567 ms on that frame. The retained build prepares the hulls, approaching traffic and shallow water during covered car entry. Automatic car starts defer the underwater pass until a non-car or water launch. The first such switch still needs device timing.
- main-BfKmsoBl.js reached the picker in 202.506 s, 22.506 s over target. The largest opening frame gap was 11.516 s during rider shadow preparation. Car entry took a further 35.778 s versus 11.619 s before. Combined wait increased from 220.904 to 238.284 s, excluding user input time.
- First-person hydraulic Cadillac with the radio open, up to 41 mph. 1,567 intervals in 90.059 s averaged 17.40 FPS, p95 85 ms and p99 96 ms. One interval exceeded 250 ms, peaking at 455 ms at 55.712 s versus 2,675 ms before. All five station selections responded. WebGL stayed active. A single comparison against 17.16 FPS does not establish a sustained improvement.
- Reverted a follow-up with eager river preparation and patrol lights after the river optics deadline expired. TypeScript and 196 targeted tests passed. All 296 rebuilt files matched the tested manifest (4b8d80f6cf51916bda08e9d58a6f63850c0fc04f11490163d16a5621bff51941). Physical evidence is under Detroit-Live-Earth-Panels/review/ipad-m1w-physical in drive-summary.json and result.json.

## iPad bridge warmup and Automatic opening · local · 2026-12-13

Safari Remote Automation on iPad13,4 (iPadOS 27.0.1), LAN build with Pages flags and release media from b45130f6. The default Automatic preset used its existing adaptive settings. Neither the three-second fence nor the island deadline changed.

- Baseline main-C6CvPWsI.js reached the first full bridge station (223,406) but timed out at 314.840 seconds. GPU submission took 3,377 ms before the first poll.
- Retained main-CyjSrYpG.js overlapped Automatic assembly with the reel, finished the current chapter, primed cold pipelines in covered batches and rendered the original full view. The picker appeared at 209.285 seconds, missing the 180-second target. Rider shadow preparation included a 7.163-second frame gap.
- In the first-person hydraulic Cadillac with radio open, 1,545 frame intervals over 90.028 seconds averaged 17.16 FPS. The p95 was 86 ms and the maximum 2,675 ms at about 55 seconds. Speed reached 41 mph. The WebGL context remained active. The earlier 17.06 FPS run used a different build and does not establish a significant gain.
- Rejected main-BlSbjlIQ.js added another cabin and rider view at the landing. The picker appeared at 217.087 seconds. The drive averaged 16.99 FPS with an 85 ms p95 and a 2,685 ms maximum. Removed this extra pass.
- TypeScript and 169 targeted tests passed on the retained version. All 296 rebuilt files matched the tested SHA-256 manifest (9a5fc71faab3c28953fbf3be88add421d05a186e9b57637ab42b1fee65e799b6). Further work is needed on startup and frame pacing.

## PR 408 · MacArthur Bridge and GPU restart · 2026-12-12

GPT-6 reviewed the [reel build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49046498511/job/150871476678) and [canal build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/49051672217/job/150891427835). The former lost WebGL during the GPS restart and the latter restarted successfully. Both stalled on the bridge. The latter recorded a 283.2 ms interval around (313, 566) after 264.5 ms of rendering submission.

Test the first garden view before the original late bridge views, group eligible static garden tiles on desktop Metal and submit the initial island materials in smaller groups. TypeScript and 438 targeted checks passed locally on the changes based on `3d21371b`. The original 90-second driver and 3,000 ms GPU deadline remain unchanged. This is a candidate pending native comparison. Release held.

## iPad renderer on reopen and opening video · 2026-12-13 · local

GPT-6.2 Sol tested the physical M1 iPad with Safari Remote Automation. The gameplay source was based on `9ca1c2e7` with the released opening media from `923357f73`. TypeScript and 111 targeted tests passed. The build retained the authored render settings and deadlines. The Cadillac cabin reuses frame transforms and one cabin inverse for both head anchors.

- On iPad, leaving the document releases WebGL even when Safari caches the page. Back loads a new document when the old renderer was retired. Changing tab visibility alone leaves the current ride active.
- This local test used two automatic iPad chapters. The merged version retains the full reel and overlapping world assembly from #437. The existing full-reel and story links still play their selected cuts. The menu videos wait for the picker. The drone shot plays once and keeps its last frame visible. In an isolated menu check on the iPad, the actual video ended at 9.959 s and held that frame across a two-second check, with its loop property false.
- The previous local candidate `main-C_G-xQ_6.js` reached the picker at 228.208 s, beyond the 180 s limit. Its 90.035 s Cadillac drive averaged 17.06 FPS with p95 82 ms and one 2,268 ms stall.
- The final candidate `main-BC8CYuvz.js` failed fresh startup during river optics preparation at 227.015 s. On leave and reopen, Safari retained the old page and reported its GPU context released. The new page retained an active WebGL context and hit the GPU warmup timeout during rider shadows at 134.869 s. No final-build FPS measurement was possible. The result remains unqualified for release.

## Detroit Live Earth on M1 iPad · December 12, 2026

GPT-6 tested Pages #418 (665172a94f50e9d0e546f659a3638596eb5f3ed1) and two private builds via Safari Remote Automation on a physical iPad13,4 running iPadOS 27.0.1. All three 90-second forward rides ran with Live Earth active, High graphics, 30 fps cap, automatic AA, pixel ratio 1.5 and scale 1. All samples were retained. The full 28 seconds of footage played in every run.

| Build | Ready (s) | Ride view (s) | FPS | p95 (ms) | Max (ms) | Frames over 250 ms |
|---|---:|---:|---:|---:|---:|---:|
| Pages #418 | 86.812 | 88.031 | 29.9902 | 44 | 81 | 0 |
| Extra shader warmup (removed) | 85.031 | 88.453 | 28.2465 | 44 | 76 | 0 |
| Startup only | 96.719 | 97.906 | 28.3101 | 44 | 73 | 0 |

The extra shader warmup added five startup programs without preventing the four new traffic links during the ride. The retained iPad patch uses native playback with one chapter buffered ahead. On High it starts island assembly after the opening chapter and waits for the film before full island shader preparation. No changes to quality settings, frame cap, shader deadlines or the public marker check.

Each timing starts at document launch. Private modules were staged before timing, so these single runs cannot establish a cold network improvement. Private builds lacked a public release marker. No new performance baseline was accepted. Local Pages build, TypeScript and 233 focused tests passed.

## M1 iPad shader startup and Cadillac retest · 2026-12-12 · local only

GPT-6 tested the paired iPad13,4 running iPadOS 27.0.1 with Safari Remote Automation and the local LAN SHA-256 helper. All drives used the same 90-second driver-seat hydraulic Cadillac scenario, Up Arrow, five dashboard preset taps and active island traffic. FPS measures animation callbacks over the full window including stops. Each preset displayed Live during the first two final runs. This does not measure physical sound output.

- The previous package timed out waiting for shaders or GPU completion. On iPad the shader verifier now checks up to 16 pending entries per sweep, rotating unfinished links to the back. It still requires every original handle, link, reflection and context check. Prelinked bridge views submit a flush every 16 color draws in the same render. They retain the final GPU fence, three-second completion limit, render order, full draw sizes and all material bindings.
- The shader change alone (`main-D7Vs6ODL.js`) reached the selector in 173.151 s. The 90.028 s driving sample averaged 15.27 Hz with p95 98 ms and a 265 ms maximum. One gap exceeded 250 ms. After the drive, a local 1 MiB digest took 1,076 and 1,032 ms on the tablet versus 24 ms in each direct word comparison. The LAN helper runs in JavaScript. HTTPS Web Crypto timing is not established by this comparison.
- The final build (`main-GZmVjwv0.js`) compares equal-length embedded rock images with the same MIME type and sampler byte for byte, including their unaligned tails. The test confirmed exactly three shared pairs and distinguished every single-byte mutation on buffers of length 1–12. This replaces a deduplication hash only. The longest callback gap during rock loading went from 8,495 ms to 1,114 ms on a fresh launch and 609 ms on reload.
- TypeScript and 533 tests passed. Three optional CPU benchmarks were skipped. The full production build and both asset packers completed. All 304 file digests matched the device test package, totaling 325,449,379 bytes. No quality settings, timing thresholds or game assets were changed. The original Automatic mode used the 60 FPS setting and adapted to Smooth at scale 0.65.

| Navigation | Selector | Start to entry | Longest entry gap | Mean FPS | p95 | Worst frame | Over 250 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Fresh launch | 136.472 s | 7.071 s | 975 ms | 18.38 | 80 ms | 209 ms | 0 |
| Direct reload | 136.028 s | 8.528 s | 861 ms | 18.06 | 84 ms | 212 ms | 0 |

Both drives reached 41 MPH. The first two windows together averaged 18.22 Hz over 180.030 seconds. They passed startup without automatic graphics recovery. The 40 ms p95 goal remains unmet. Loader animation still paused for up to 4.976 and 5.009 seconds. Lighting preparation varied from 25.464 s in the intermediate run to 2.130 and 2.020 s in these runs. The small sample does not isolate the cause of the timing variation.

The release branch integrated these changes with production base 2e21f3445. GPT-6.2 Sol checked TypeScript and ran 235 targeted tests against the integrated source, including the exact historical replay and mutation checks. The physical iPad measurements above were taken before this integration.

### Leave and reopen failure

The additional run navigated to about:blank, then to a new game document. Safari reported a persisted first page with an intact context. The new document lost WebGL during rider shadows at 139.890 s. The automatic retry spent 45.585 s in lighting preparation and reported a graphics warmup GPU completion timeout when checked at 201.331 s on its own clock. This path failed, with no valid driving sample. The test demonstrates intermittent startup failure despite the two successful entries above. The material and shader changes are local and unqualified for release.

## M1 iPad startup profiling and lossless preparation · 2026-12-12 · local only

GPT-6 used Safari Remote Automation on the paired iPad13,4 with iPadOS 27.0.1, the Pages build flags and the local LAN SHA-256 helper. All drives used the first-person hydraulic Cadillac, Automatic graphics, the 60 FPS setting, held Up Arrow and trusted touches on WJLB, WJR, WDET, WXYT and WWJ. Rates are requestAnimationFrame callbacks including stationary time. Radio status is a UI observation. No physical audio measurement or screenshot occurred in the driving window.

- A diagnostic load of `main-RY_NViWZ.js` took 152.007 s. The sky through shoreline phase lasted 29.276 s. The instrumented renderer counted about 153 MB of buffer data and an estimated 634 MB of texture storage at the selector. Storage is an approximation that includes uncompressed equivalents, not a reading of physical GPU memory. The production tests below omit the graphics instrumentation.
- `main-BrkGxWS2.js` started HDR work during the film and overlapped serial KTX2 decoding with surface setup. The iPad requested the worker and the sky through shoreline phase took 21.408 s. The selector appeared in 154.511 s. The 90.000 s drive averaged 18.46 Hz with p95 82 ms and maximum 203 ms. The second navigation lost WebGL at 101.251 s during meadow preparation and missed 180 s after automatic recovery began.
- `main-DFirRRFw.js` reused exact polygon queries, bounded beach proximity checks and split skinned vertex measurement into short tasks. The sky through shoreline phase fell to 17.082 s with a 4.242 s maximum gap. A later gap under the rider label reached 15.751 s and lighting preparation took 39.349 s. The selector was observed at 193.674 s in the page clock, failing the 180 s check. The subsequent 90.045 s observation averaged 17.40 Hz with p95 89 ms and maximum 176 ms. Reopening lost WebGL at 139.334 s during shadow preparation. All 304 build file digests matched after the run.
- In both repeat tests Safari reported a persisted page with an intact context at pagehide. The test navigates through about:blank to a new game document. This differs from a direct reload or Back. These runs establish a repeat-navigation failure. They do not establish its cause.
- The final local build `main-CCFFs2Ay.js` also splits subsystem setup across tasks and checks road samples in distance, X, Z order. On the shipped map, obstacle calls fell from 16,727 to 9 and median local catalog time fell from 174 ms to 27 ms over five calls per version. All six stop coordinates and heights matched. Median shoreline plan time fell from 667 to 214 ms across four local calls per version, with identical serialized SHA-256 `91ea235f66f4c7bfb6e88a9df8f0a63e52fe0ccaf3ce7064e6bf1de7bc09b4b2`.
- TypeScript passed. 521 targeted tests passed and three optional CPU benchmarks were skipped. The worker test compares the original HDR and filtered pixels, sampling flags and loader fallback. The shipped rider test compares sole samples, stance and poses after sliced preparation. Asset packers passed, including lossless landmark verification. The package totals 325,448,780 bytes. No quality, frame cap, physics or GPU deadline changes were made.

### Final build startup checks

- First load and direct reload both missed 180 s and then reported `Graphics warmup GPU completion timed out` at page times 210.291 s and 208.070 s. The previous document reported non-persisted pagehide and a released context. The new tab stayed visible and focused with an intact WebGL context after the reload failed. Neither attempt produced a driving sample.
- The sky through shoreline stage lasted 17.533 and 17.571 s. Maximum callback gaps in that stage were 4.382 and 4.182 s. The longest gaps under the broad rider fitting and subsystem setup label were 5.074 and 4.766 s. Both still had about 8.5 s without an animation callback under the rocks, grass and flowers label. Lighting preparation lasted about 46 s in each run.
- A separate diagnostic reload wrapped the existing WebGL2 calls after navigation. It reproduced the timeout at 197.298 s. The observed synchronous fenceSync call alone took 5,826 ms during rider shadow preparation. A later getProgramParameter call took 2,304 ms. A fence on the idle context after the previous failed run took 1–10 ms to complete across six probes. The instrumented measurements are diagnostic only. The unchanged GPU submission deadline is 3,000 ms.
- A new Safari session without instrumentation missed 180 s and stopped at page time 182.539 s with 172 of 197 island shader programs verified. All 304 packaged files matched the digest list after testing. The final build has no valid driving FPS sample. Startup, repeat navigation and the 40 ms frame p95 target remain unqualified. No merge or public deployment.

## M1 iPad startup and dashboard driving · 2026-12-12 · local only

GPT-6 tested the hydraulic Cadillac in first person on the paired iPad13,4 running iPadOS 27.0.1 with Safari Remote Automation. The local LAN server used the previously verified SHA-256 helper. No screenshots were taken during the timing windows. The driver used the Up Arrow and trusted touch taps on all five dashboard presets. Frame rates below measure animation callbacks over 90 seconds including time stopped. This test did not measure physical audio output.

- The earlier `main-D0T_pD5T.js` diagnostic took 145.6 s to reach the selector and 7.2 s from Start to entry. The largest observed gap during vehicle entry was 1,593 ms. A Safari screenshot separately caused a 526 ms gap. The prior two comparable driving windows averaged 19.26 and 19.31 Hz with p95 of 77 ms.
- Fixed scenery now avoids redundant matrix walks. A local replay preserved the local and world matrix digest on 231 nodes from the three authored hierarchies. All 1,246 eligible road segments kept the original spawn ordering. Across 1,000 controller advances and 25,920 obstacle comparisons, results matched the prior terrain implementation. Median local Node time per 50 ms simulated advance fell from 0.347 ms to 0.181 ms over eight alternating runs. This isolated benchmark does not predict GPU frame time.
- `main-hclFpua5.js` prelinked the Cadillac view. The first navigation missed the 180 s selector check, including a 44.628 s gap during rider preparation. The start label changed at 244.622 s. The first car start returned to the selector with a retry prompt. A second tap succeeded. The first drive measured 20.96 Hz, p95 67 ms, with four gaps above 250 ms and a maximum of 2,865 ms. The repeat with Recover measured 21.46 Hz, p95 69 ms and a maximum of 113 ms with no gaps above 250 ms. Both reached 41 MPH, reported Live on all five presets and retained WebGL.
- `main-DFLzDtAf.js` added prelinking to the first iPad bridge views. One navigation was interrupted and produced no result. A fresh session reloaded after WebGL context loss, reached the selector in 161.811 s and completed the drive at 24.65 Hz with p95 64 ms, maximum 124 ms and no gaps over 250 ms. A subsequent load lost WebGL during rider shadows at 142.835 s. Both reloads count as startup failures.
- `main-Dqu-o7ri.js` split early iPad shader submissions into groups of at most 48 drawables and yielded between major scenery tasks. The first launch reached the selector in 134.719 s with no recovery. The 90-second window averaged 22.66 Hz with p95 93 ms and a 132 ms maximum. Another navigation via a blank page lost WebGL during rider shadows after 143.65 s and recovered automatically. It failed the initial startup check.
- `main-RY_NViWZ.js` additionally stops rendering and releases WebGL on a discarded iPad page. A page saved in the back/forward cache retains its resources. The device logged a non-persisted page and a released context on a deliberate reload. The reload and the blank-page navigation were measured separately.
- The original 60 FPS setting, automatic graphics behavior, render sizes, shadow policy, simulation steps, input handling, shader checks and GPU deadlines remain in place. These tests cover Automatic. TypeScript and 482 targeted tests passed. Three optional CPU benchmarks were skipped. The MacArthur shadow fixture now awaits the real asynchronous world construction step and retains its geometry and shader assertions.

### Retained local build on the physical iPad

| Navigation | Selector ready | Start to entry | Longest entry gap | Mean FPS | p95 | Worst frame | Frames over 250 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Fresh launch | 138.875 s | 6.220 s | 494 ms | 24.86 | 64 ms | 123 ms | 0 |
| Direct reload | 147.832 s | 4.935 s | 590 ms | 20.38 | 75 ms | 173 ms | 0 |

Both starts succeeded on the first tap without graphics recovery. Each 90-second window reached 41 MPH and all five presets displayed Live. HUD samples indicated approximately 61 and 64 seconds in motion. Automatic adapted to Smooth at 0.65 scale on both drives. The combined 4,073 intervals in 180.071 seconds averaged 22.62 Hz. This is a small sample, with a slower repeat. The 40 ms p95 target remains unmet.

The selector timings include the opening film. The largest loading pauses were 8.498 s during scenery preparation and 8.801 s during the sky stage. Rider shadow preparation had individual pauses of 3.358 s and 2.492 s. A separate 3.167 s pause occurred between choosing the seat and pressing Start on the reload. These are animation frame gaps and do not identify the cost of an individual GPU call.

**Remaining failure.** Navigating to a blank page and reopening the local game retained the old page in Safari's back/forward cache. WebGL was lost on the new page at 128.866 s while preparing the unicyclist. The new document missed the 180 s startup check. Automatic recovery returned it to the selector. The recorded cache state establishes the sequence, not the underlying cause of the loss.

A discarded experiment (`main-Bd46sxFl.js`) evicted source-backed GPU textures on cached page hides. The cold launch and a drive both experienced WebGL loss before exercising the cache change. A subsequent completed drive averaged 19.18 Hz. On re-entry, a context loss at 196.915 s followed the missed deadline and Back required a new load. The trial did not establish a fix and was removed. The retained configuration leaves cached pages intact.

The six-flag production build and both packers passed. The final local package totals 325,376,966 bytes. All 303 file hashes matched the iPad-tested output after rebuilding with independent copies. The landmark packer verified a lossless round trip.


## M1 iPad car frame times · 2026-12-12 · local only

GPT-6 tested the hydraulic Cadillac in the driver seat with the tuner open on a paired iPad13,4 running iPadOS 27.0.1. Safari Remote Automation held Up Arrow while trusted touchscreen actions changed the station. The route ran straight along MacArthur Bridge toward Floral Clock Hill. The 90-second observation includes time stopped at the end. Animation frame intervals measure browser cadence. They do not establish 90 seconds of motion, simultaneous two-finger input or physical audio output. The LAN test used the previously verified SHA-256 helper. No quality controls, driver deadlines or acceptance limits changed.

- The original local drive on `main-B8vTgpEr.js` measured 13.93 Hz, p95 90 ms, five gaps above 250 ms and a longest gap of 16,821 ms. Two instrumented repeats reached 22.04 and 22.30 Hz, p95 68 and 69 ms. Each had a hitch near 52 seconds (564 and 557 ms). The shader trace recorded 48 shader submissions as the four dock lights entered the scene. This identifies one repeatable hitch. It does not establish the cause of every long gap.
- A rejected broad shader preload (`main-AHQKx91o.js`) incurred a graphics recovery, missed the recovery readiness wait, then reached 17.25 Hz with p95 79 ms and 13 gaps above 250 ms, worst 4,943 ms. The renderer ended at 502 programs.
- The replacement uses a covered car view with the existing warmup fence and restores the launch pools. Apple tablets also use the original geometry buffers at all presets. The pavement check on the island map and road surface retained 55 road covers, 41 walk markings and all 533,544 bytes of vertex attributes across 34 source tiles. Six modeled bridge viewpoints changed from 16–28 draws to one, submitting 4,042 triangles instead of 2,440–3,530 for this material.
- TypeScript and 283 targeted tests passed. The six-flag Vite build and both packers succeeded. The local package is 325,375,267 bytes, including `main-D0T_pD5T.js`. Landmark packing passed its lossless round trip.
- On the intermediate `main-CRo6CuHA.js` build, two 90-second runs reached 24.26 and 22.82 Hz, p95 67 and 68 ms and zero gaps over 250 ms. A third, including Recover, ran at 18.10 Hz and had 11 gaps over 250 ms (longest 300 ms), all in the first 35 seconds when the driver requested repeated fleet diagnostics. A fourth used the same preset taps without the intermediate status reads and recorded 18.81 Hz with a 99 ms maximum. These slower runs remain part of the record.
- Four isolated fleet status reads on Safari took 215, 204, 196 and 215 ms. The detector previously tested every shoreline edge for each coordinate on all four routes. The final revision builds a temporary row index for each query and runs the exact crossing predicate against candidate edges in the original order. Tests compared the result with the original full polygon test on the 3,233-point patrol circuit, shoreline vertices and row boundaries, including a moved outline.
- The final local session reached the dashboard without a recovery reload. Automatic graphics kept the 60 FPS cap and adapted to Smooth at 0.65 scale. Both windows included the original fleet status reads while tuning. The second included Recover without screenshots. Motion estimates use the last observed HUD speed sampled about every 500 ms. All five presets reported Live. Both patrols advanced and WebGL remained available.

| Run | Seconds | Intervals | Mean FPS | p95 ms | p99 ms | Worst ms | Over 250 ms | Estimated seconds moving |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| window | 90.035 | 1734 | 19.26 | 77 | 89 | 183 | 0 | 64.5 |
| continuous | 90.038 | 1739 | 19.31 | 77 | 87 | 115 | 0 | 63.4 |

Four isolated traffic status reads after the timed drives took 12, 11, 11, 12 ms. The game recorded 1 gaps above 250 ms before the first timer, 2 before the second and 2 by its end. Session maximum 752.0 ms. The cumulative counts include periods outside the timed samples. Frame p95 remains above 50 ms. This local build is not qualified for sustained frame rate or release. The raw frame logs and summary are in `review/ipad-m1-verify`.

## Fountain Drive traffic · local follow-up to PR 413 · 2026-12-12

GPT-6 tested local changes based on `23c82225ec882ce7826643df48e68f3caf57e9fd`. The previous route kept the black Chrysler beyond the Guide test's 300 m limit. The car now cruises Fountain Drive. Closed lanes carry speed and remaining distance through the lap boundary, while a driver in the lane still has priority. Open routes retain their existing restart checks.

- All 31 targeted tests passed, including two laps with an observer and braking and resuming for a driver. The 160-second simulation kept four cars through 4,800 updates with zero proximity violations, 144.96 m minimum separation, at least 1,173 m travel per car and a 0.508 ms peak Node simulation step.
- TypeScript, the Vite build with all six Pages flags, lossless landmark packing and startup packing passed. Local output `main-B8vTgpEr.js` belongs to a 325,374,306-byte game build.
- The unchanged Windows Chrome desktop High test passed all nine checks at 1440 × 900 with SwiftShader. Normal Guide travel loaded the black 300 at 117 m. The four cars advanced and the Jetson patrol was visible. No errors, warnings or WebGL context loss were reported.
- Supplemental Windows Chrome D3D11 captures at the bend used the normal Guide and mouse look. The black Chrysler rendered at LOD 0 at 32.0, 22.8, 15.9 and 11.0 m. Speed fell from 8.93 to 3.84 m/s as it approached the player. No game or asset errors were recorded.
- All nine functional checks passed in the original Chrome touch test at 393 × 852, DPR 2, High. Guide travel loaded the Chrysler at 92.77 m with LOD 1. The 3× CPU-throttled SwiftShader window recorded 134 animation frames over 28.75 s (4.66 Hz) with 47 intervals above 250 ms. No browser errors occurred. This leaves native phone smoothness unverified.
- All 52 audio and dashboard tests passed. A new test covers the sequence from a valid WJLB title to a 410 response and back. The receiver clears stale text, keeps one audio stream playing, recovers on the next poll and stops polling on suspension.
- In local Chrome all three cars accelerated with the tuner open, retuned by keyboard and touch and braked to zero. Both police vehicles moved at least 114 m in each check. WJLB reached Live, but the browser runs failed the final clean-console assertion. The optional iHeart currentTrackMeta endpoint returned HTTP 410 on both attempts in each car and reported no metadata for station 1141.
- The original 90-second desktop High test ran on Windows Chrome, RTX 3080, D3D11. Run 1 passed (16.9 ms p95, 216.7 ms maximum, 18 frames above 100 ms). Run 2 failed (66.6 ms p95, 683.3 ms maximum, seven stalls above 250 ms). GPS passed in both.
- The next comparison used the same unmodified tests, CPU and GPU sampling, and the same packed media. Rebuilding the original traffic code reproduced `main-B-RHaP4C.js` and 325,374,231 bytes. This control failed with 50 ms p95 and eight stalls. The candidate passed with 17 ms p95 and 50.1 ms maximum. Median host CPU usage differed (42% versus 25%). Both passed GPS. The runs show intermittent stalls on both versions and do not establish a cause.
- Physical iPad13,4, iPadOS 27.0.1, 1194 × 740 CSS pixels, DPR 2. A paired USB Safari Remote Automation session used the production build `main-DQvTrxby.js`. The Chrysler in driver view reached 12 mph using the touch joystick with the dashboard open. With Up Arrow held, trusted taps on WJLB and WJR kept acceleration going from 9 to 25 mph. Both stations reached Live and Pause worked. Safari delivered the second simulated touch as movement of the first contact, so simultaneous two-finger operation remains unverified. These checks read playback state without recording speaker output.
- The iPad rejected model verification on plain LAN HTTP because Web Crypto was unavailable. The temporary test page then loaded the existing Flight345-iPad/digest.js SHA-256 implementation. It matched Node for all 12 staged GLBs. The game bundle and asset checks stayed unchanged. The Caddy startup triggered a graphics recovery reload before reaching the driver view on retry.
- During a 90.014-second Safari observation of the local hydraulic Cadillac, the player held Up Arrow and tapped the dashboard presets. Each station reached Live with the tuner open (WJLB at 29 mph, WJR at 36, WDET at 39, WXYT at 40 and WWJ at 41). Both Detroit patrols accumulated distance. The game remained visible and WebGL was available at the end. Automatic graphics with a 60 FPS target produced 1,254 animation frame intervals (13.93 Hz), 90 ms p95, 200 ms p99 and five gaps above 250 ms. The longest gap was 16,821 ms at 57.39 s with WWJ already Live. The car finished stopped near Floral Clock Hill. This supplemental test failed the smoothness target. It does not isolate the cause or represent a full 90 seconds of continuous motion.
- On the same iPad, normal Guide travel to James Scott Memorial Fountain loaded the Chrysler at 98 m with LOD 1. Its odometer advanced from 1,310 to 2,085 m on Fountain Drive. A 55.12-second sample within that visit recorded 318.29 m of travel, distance 3.96–112.15 m, one lap boundary at 6.60 m/s and no stopped samples. The silver Cadillac and both Detroit patrols continued moving.
- Separately, the public PR 413 build passed driving and tuning in the black Chrysler and both playable Cadillacs with the radio open. WJLB metadata returned successfully on this run. Availability depends on the upstream feed.
- No deployment was performed for this change. Twenty jobs across seven earlier hosted workflows reported a GPU startup timeout on the release candidate. The three-second deadline and original assertions are unchanged. The iPad radio checks do not certify Mac Metal or sustained iPad performance.


## PR #429 · native desktop and physical Safari · 2026-12-12

GPT-6 Codex tested the two-flag candidate at `b0440801` on the #419 base. The later #433 trailer update was outside this build.

- The original 90-second full desktop ride passed on Windows Chrome, RTX 3080, D3D11, High, One wheel. It recorded 5,350 frames over 89.98 active seconds, p95 16.8 ms, maximum 33.5 ms and zero intervals above 250 ms. The synthetic GPS checks passed with zero such stalls in the off, marker and follow windows. Free space stayed above 590 MiB in two-second samples. This single pass does not explain the earlier stalls.
- Physical Safari on iPad13,4 (27.0.1) rendered all three canyon sites on Apple GPU with the flat bed hidden, no WebGL errors and no context loss. The Perch skin decoded. The deterministic sighting changed 7,950 pixels against its hidden control.
- The full-island Safari test did not reach a measured ride. The default opening remained on the model-loading label for 150 polls. Selecting One wheel early advanced to rider-shadow preparation before the USB observer timed out. The follow-up could not acquire Safari automation. These observations do not establish the cause.

Release remains on hold pending full physical gameplay, matched High/Ultra views, complete Pages sizing and CI.

## Jasper flight recordings · 2026-12-12

GPT-6 Codex tested 509e9070 with 159 passing focused checks. All six Jasper announcements produced audio in the Chrome flight mixer. Browser checks confirmed that the clips match the production files and that muting clears speech. The first 90-second High ride passed at 53.83 FPS with no stalls above 250 ms. The separate GPS marker and follow simulations recorded six and five stalls. A repeat overlapped other GPU profiles and failed with five ride stalls while all GPS states were clear. Both results are retained in PERFORMANCE_BASELINE.json.

Integrating main through 6c386b0a preserved the shoreline and flight records. All 182 focused checks passed with the updated startup. See PR #430 for the final integrated ride and Pages results. Physical devices remain unverified.

## Jasper, vehicle sounds and Boerboel commands · 2026-12-12

GPT-6 Codex worked from 23e3edc8 on a separate local branch. TypeScript and 122 focused tests passed. The first shoreline excursion test showed that arrival tolerance could leave the dog just short of land. Requiring a dry approach to the landing point fixed the same test without adjusting its assertions.

The Pages-configured Vite client included 19 MP3 files totaling 1,340,392 bytes. Local Chrome used existing packaged game media. It recorded both horn activations (key and button) and indicator ticks in the Chrysler, motor and suspension sources in the hydraulic Cadillac, Jasper and lift sounds on Jetson ONE and the hoverbike, and the wheel, pedal and bark sources during the unicycle ride. All five rides loaded the river, canal and fountain recordings. The Cadillac check required restoring the original mascot model in the sparse checkout. The five successful runs reported no page or HTTP errors. A separate phone-width playback check played all 19 files one at a time and stopped on Escape.

The measurements cover browser playback and behavior. No physical device, listening-room calibration, sustained frame profile or deployment was part of this local change.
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
