# Belle Isle test evidence

## #400 SwiftShader scratch pass

At the unchanged spawn view, a Windows SwiftShader diagnostic counted 69 depth draws in the 1 × 1 scratch pass and zero during the scissored display pass. Explicitly suppressing shadow updates during the display pass left both draw counts identical. Scratch fences were first observed after 7,439.2 and 9,892.2 ms. Both runs expired at the original deadline. The paired diagnostic adds fences and flushes, so these times describe those runs. Repeating the shadow map was ruled out at this view. The source was left unchanged. Exact-head release evidence also timed out at x=0, z=0 in its golden-reference and phone-timing cases. [Hosted release evidence](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48658882879).

## #400 hosted replay preflight

On the same head, the Pages desktop, mobile and reduced-motion activity checks reported `Graphics warmup GPU completion timed out`. Both direct-hoverbike startup cases also reached a welcome-screen error with the same exception. These captures ended before gameplay. [Pages activity job](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48658882861/job/149554082555) and [direct startup jobs](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48658882609).

On `e79340379d9ace966f79a54cfbd5656edf7ddfbf`, the hosted npm suite passed 2,230 tests and failed 15 on the sceneWarmup.ts source identity. The Metal job was skipped. Commit `0c1afec05003940676addf6ada22ca705cdee6ef` updates the reviewed GPU fixture to reconstruct the same original bytes. The collision pins, assertions, runtime and acceptance driver retain their previous identities. On local Git-blob inputs, 199 of 214 replay/readiness cases passed initially; all 15 fixture-dependent failures were covered by a passing selective rerun after staging the five tracked compressed samples. All 19 waterfront source and mutation checks also passed independently.

The repaired hosted suite passed 2,245 cases with zero failures and produced game artifact 16460514734. Hosted jobs when recorded: build success, profile (desktop, full) queued, profile (phone, full) queued, profile (phone, diagnostic) queued, profile (desktop, diagnostic) queued. [Workflow](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48658882851).

## #400 GPS timing repeat on e7934037

The fresh uninstrumented control on the same commit measured 0 ride stalls (p95 16.8 ms, maximum 150 ms). In three separate 30-second synthetic GPS windows, off, marker and follow recorded 0, 0, 0 stalls over 250 ms, respectively. Follow p95 was 24.5 ms and maximum was 43.9 ms.

The original run recorded 15 follow stalls. With V8 sampling and selected GL calls traced on the same build, follow recorded zero stalls (47.2 ms maximum), marker recorded zero, GPS off recorded seven and the preceding ride recorded two. The GPS-off trace included a 655 ms gap between CPU samples at a requested 2 ms interval. The captured GL queries and uploads did not show a matching long call. The unsampled interval cannot identify a responsible function or Windows process. The full receipts and hashes are in PERFORMANCE_BASELINE.json.

## #400 Chrysler exterior and Jetson spin-up

The native trace identified the Midnight Chrysler 300C exterior on LOD 2. The scene-owned traffic model used 2,170 vertices and 6,105 indices from `chrysler.json`. A 306 ms first-use query had a one-spotlight key. Its warmed counterpart had five spotlights. Separate Jetson propeller queries used the transparent spin-up material on the back and front faces. The intermediate full ride cleared the bridge and recorded four 283.3–350.1 ms frames at Shelter #1 and Partners. A separate full-route diagnostic did not reproduce those inland frames and recorded a 196.7 ms first-use query on the instanced Jetson rotor blur. Startup now prepares that draw as well.

On `e79340379d9ace966f79a54cfbd5656edf7ddfbf`, the original 90-second High OneWheel ride traveled 1243.02 m across the same seven places on the RTX 3080 at 1440 × 900. Across 4456 frames it measured 33.4 ms p95, 216.7 ms maximum, 0 frames over 250 ms. The previous ride had one 316.7 ms stall. GPS passed. The separate GPS-follow sample had 15 stalls over 250 ms and a 1172.2 ms maximum. The separate native checker verified every selected material and both propeller faces in each light layout. The focused suite passed 76 tests and TypeScript passed. Full report SHA-256 `a772f570b86622dacd6679ee7d10783073a5d0e17ccaeb4e5d1482f3aa009f2e`.

## #400 Jetson, Cadillac tire and hoodie shaders

The original desktop full ride requested 90 seconds on Chrome, RTX 3080 D3D11, High, 1440 × 900. Every comparison covered 1,243.02 m through the same seven named places. The final report identifies `143594a2e6e05c7527a106057a5b87d727f136dc` and contains 5,026 sampled frames over 89.9842 seconds. GPS passed with zero browser and request errors.

| Ride | p95 | Worst frame | Frames over 250 ms | Navigation to ride start |
| --- | ---: | ---: | ---: | ---: |
| Original #400 `5456d077` | 16.8 ms | 1,766.6 ms | 4 | 28.743 s |
| First targeted shader preparation | 16.8 ms | 566.6 ms | 2 | 34.258 s |
| Final #400 `143594a2` | 23.7 ms | 316.7 ms | 1 | 33.550 s |

The first trial cleared the Boat Club and mid-bridge intervals. Its separate instrumented ride confirmed 22,670 draws across the selected carbon fiber, industrial paint, pilot armor, whitewall and hoodie reused prelinked handles. Its next expensive Jetson callback contained the ivory headrest, canopy glass and dynamic dashboard. Those original drawables were added to the final candidate. The independent hardware checker confirmed linked Jetson, Cadillac tire and skinned hoodie programs in both one- and five-spotlight scenes. All 68 focused tests passed, along with TypeScript and the source build.

The final acceptance ride retained a 316.7 ms frame near x185.55/z335.15. The original 250 ms limit still blocks release. In a separate short bridge approach, a shader log query occupied 305.3 ms on an unnamed white standard-material mesh with 2,170 vertices near x185.06/z334.27. This is a lead for attribution. No named owner has been established. That short route also observed two slow program queries during a Jetson propeller draw. Its query timings are independent of the acceptance run. [Hosted profile](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48646506904).

The shared native checker is `scripts/check-bridge-traffic-programs.mjs`. It ran in a separate browser from the acceptance driver. The final report SHA-256 is `e3e237aa006cc6b3c032d5201ed449af644837a5bde5b5c704af384f4d76e849`. The program matrix, file digests and exact drive inputs are in PERFORMANCE_BASELINE.json.

## #400 single Boat Club view on native D3D11

Both full-scene rides used the original 90-second Windows desktop driver, Chrome, 1440 × 900, High and an RTX 3080. The source change prepares one existing five-light view before input on hardware D3D11 and restores the starting view. It reuses the world-owned geometry, lighting, materials and shader compiler.

| Result | Material-group fix `6fc366bd` | Boat Club warmup `5456d077` |
| --- | ---: | ---: |
| Time from navigation to ride start | 21,075 ms | 28,743 ms |
| Captured gameplay | 92.551 s | 90.001 s |
| Frames | 2,573 | 5,180 |
| p95 | 33.3 ms | 16.8 ms |
| Longest interval | 42,950.4 ms | 1,766.6 ms |
| Intervals above 250 ms | 6 | 4 |
| GPS | Passed | Passed |

The four remaining intervals measured 1,766.6 ms near x191.83/z346.49, 1,083.4 ms near x394.10/z711.83, 283.4 ms near x189.08/z341.52 and 250.1 ms near x285.15/z515.05. Keep the zero-stall requirement. The earlier traced Jetson and Cadillac/unicyclist draws occurred near the first two locations. A subsequent instrumented run on this commit confirmed the objects and materials below.

The original startup and shadow checks passed 56/56 with the pinned Metal assertions, followed by TypeScript and a source build. The working tree was measured before commit. Its entry source Git blob `a582d7a5f2d61f1a0bb4e9b8ba645520d5accc72` was verified against `5456d077696d53daafc1f81168bae17ca47a0eea`. The report therefore has a null source head. Report SHA-256 `a747ffe005a10d6332de155a960d11a771b0d8a92aaa704fb986848fcedcc503`. Build entry digest and GPS details are in the associated receipts. [Hosted native profile](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48638716639) and [Pages PR build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48638716783).

On the exact `5456d077` build, the instrumented ride placed a 1,811.6 ms render callback near x194.0/z350.5. Jetson shoulder carbon fiber took 343.8 ms, the batched carbon-fiber draw 322.2 ms, and industrial paint 319.7 ms. Two one-light carbon-fiber program log reads took 657.2 ms total. Near x394.0/z711.7, a 1,147.4 ms callback included an unnamed draw at 439.6 ms, Cadillac whitewall and tread at 391.6 ms, and the unicyclist hoodie at 300.2 ms. The third diagnostic stall was 300.0 ms with an unnamed draw. Instrumented counts are kept separate from the original release ride. Raw trace and shader summary digests are in PERFORMANCE_BASELINE.json.

## #400 • source reproduction and scratch-pass trial

The local source build of `13e6c57d9033d94180b9f813ba39cc17801afbc1` reproduced all 50 bundled JavaScript, CSS and other assets from hosted artifact `16437135485` byte for byte. Its HTML matched after normalizing Windows line endings. Subsequent source trials used the same Vite configuration, locked dependencies, original actors and CI static files.

The scissored scratch-color trial used one triangle per overlapping material group while preserving all material bindings, instances, full-screen submissions and original deadlines. The original code failed a targeted material-group range check. The trial passed nine warmup tests and TypeScript. In the comparable Chromium 149 SwiftShader spawn trace, the color pass dropped from 10,605,065 submitted indices or vertices to 882,119 across the same 523 GL draws. Scratch-depth and color buffer allocation/upload counts stayed at 856 and 772. The game still timed out after 178 polls. The trial was removed from the candidate. Trace SHA-256 `7ee9a337effcc072dafc4b0c50f6ac1fdd15ec559135e784cb56eb072cf8ab6e`.

The compact ride reader at commit `e267eac04ef136f30552da4162dd690db6f0bb56` retains frame count, observed duration, effective quality, count of intervals over 250 ms, worst located stall, and the GPS result. A startup failure leaves unmeasured counts null. Four reader tests passed.

## #400 material-group correction

The old depth probe selected indices 9–11 for a draw whose active material starts at index 18. The new probe intersects the geometry and material ranges. Regression checks cover an ordinary draw, a later group, an empty intersection, a clipped intersection and restoration of the original geometry. The original fixture failed before the correction. All 56 targeted startup, shadow and evidence checks passed afterward, as did TypeScript and the source build. Commit `6fc366bd2ffdb5a2121d3a0a0cfe6c3da0a97fd8` updates the existing draft.

On unmodified SwiftShader, the GPU marker immediately before the `char1_7` shadow draw signaled after 140 ms. The marker directly after the draw signaled after 10,979 ms. The former marker signaled on the first poll and the latter on poll 523. This is a queue-completion observation and includes preceding work. A corrected-source trace showed the 54-bone rider’s badge sampled its original 512 × 512 circuit emblem. That time the long delay appeared between the two mascot-charm draw markers. The unchanged game fence expired on both. Individual assets remain insufficient to explain the variation.

The baseline command trace SHA-256 is `0eea27e762cddd892de24549405d886ebab0da7ab3a50e62ce0718f284b56edb`. The corrected-source trace SHA-256 is `7d8520f302a3e356fa49a364dd2693422b073e2c3854b50bee197e4ad8bca8fa`.

The Windows High full ride at `6fc366bd2ffdb5a2121d3a0a0cfe6c3da0a97fd8` captured 2,573 frames over 92.5508 seconds. Desktop p95 was 33.3 ms but 6 frames exceeded 250 ms. The longest interval was 42950.4 ms near x407.31/z735.70. GPS passed. Raw report SHA-256 `fd933c527996f2bd87b48ba153d2c5103ebd4afb3235b770df74af3d9b275667`.

The reusable sidecar `scripts/trace-rider-shadows.mjs` was tested against this build. It captured all 59 scratch depth submissions and 118 signaled markers. The game reported its timeout independently. The two markers around the cuffs draw were first observed after 151.1 ms and 7,223.6 ms. The observation adds fences, so its timings describe the diagnostic run.

## #400 native source comparisons

Both Windows trials used the original 90-second full-scene driver on Chrome, High, RTX 3080 D3D11 at 1440 × 900. The two-station trial captured 4,823 frames, 16.8 ms p95, five stalls above 250 ms and a maximum of 1,883.4 ms. Its first attempt was interrupted by a host restart and was excluded. The source build that preloaded the Jetson and unicyclist captured 3,742 frames, 49.9 ms p95, 14 stalls and a 1,366.6 ms maximum. GPS passed on both. Neither experiment qualified. The worktree contains neither experiment.

A separate instrumented two-station run located a 2.106 s callback with first-use Jetson carbon fiber, industrial paint and pilot armor draws near x198/z358. A 1.330 s callback near x394/z711 included the silver Cadillac tire and the unicyclist hoodie. The instrumented run is diagnostic evidence only. Object summary SHA-256 `eed7075f70fb947565451ae28e2a1b08ebe7adea929b834d982c7be556c118ad`.

The original [hosted full phone test](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48609065703/job/149387421127) failed on a full-screen bridge view at x413.25/z736.93 after 129 polls and 3,018.7 ms, before playable frames. It ran on Apple paravirtual Metal in an emulated phone viewport.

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

The full local desktop activity case on `e0a66941` completed the Beach view, qualified the fountain photo, saved the album and reported zero browser errors. Host request to Beach frame evidence took 15.75 s, including 8.00 s from GPU submission to observed signal followed by two paint opportunities. The reviewed image shows the sand, wet margin and open water. PNG SHA-256 `ab0cc9d7b6a94d35af2ae02c96713f99fdd5e5fc0b514b4a0d48933953da47ca`.

The same original activity driver completed all three local cases on Windows Chromium with zero browser errors and zero failed requests. Desktop, mobile emulation and reduced-motion all passed, including browser teardown. The native 90-second rides use a different driver.

The [hosted activity step on the corrected head](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48605622113/job/149363603771) also passed all three cases with zero errors. Its report records merge commit `cf2b990688f0e27bf4e6c07a7334bfe28e459234`. The desktop receipt records 6.114 s from fence submission to signal, two paint opportunities and 19.150 s from the host request until capture began. The reviewed 1440 × 960 shoreline image shows sand, wet margin and open water. Archive `16436306551` has SHA-256 `172f9a0695859244e25d5ad223c9614e38795085317143fb9a9505589f2b8016`. The image has SHA-256 `2bc94b27fe4601e69cb7b81a80f02053e0be75df56af8090590c344d860b8f75`.

The complete Pages workflow passed. Merge commit `cf2b990688f0e27bf4e6c07a7334bfe28e459234` and PR head `e0a66941` both have tree `d26ac1820ece6c4fcc4401af6752e1612718e6fb`. Archive `16437825571` contains the actual byte and media inventory receipts, SHA-256 `07ef2711bac8cb63d0b7daab1cc5d957e9d05b8176073f37120c66975d4317e1`. There were 3,120 files and 1,056,337,982 bytes under the 1,073,741,824-byte limit. Both media selection plans hashed to `f6fe6a56dc09fd705798ccf41c27ffcfe5907c3e6ce5875d69d292aeb74224df`. No production deployment ran.

The [#398 sustained run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48521660201) and [#400 sustained run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48531600453) independently identify the same rider-shadow stage on desktop and emulated phone. Both full-mode pairs recorded zero gameplay frames. #398 had 2 unconfirmed program links on each device. #400 had 5 on desktop and 4 on emulated phone. The reports do not identify an individual shader as the cause.

On #400, deterministic regression tests demonstrated the delayed paint and late fence on `baac3b7a`. Candidate `13e6c57d` passed 49 targeted checks and `tsc --noEmit`. These include a permanently pending fence, cleanup, context loss and the evidence summarizer. The classic and V3 driver blobs still match `c722b5810a7693e5ece72ed00b4401e7cde7267a` and `98b3746fbee0366667bc25499fbb77503eccb33f`.

## #398 • desktop acceptance

The [#398 desktop Metal run on the corrected head](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48605622140) also timed out during rider-shadow preparation with zero gameplay frames and two unconfirmed programs. Full desktop artifact `16439580451` has SHA-256 `4f8bff6eef1349aef093e330fc174d65be2398c7040ecd71dbc78aac160cc7be`. It tested merge commit `cf2b990688f0e27bf4e6c07a7334bfe28e459234` on the Apple paravirtual Metal renderer.

The original 90-second full ride on the #398 local Pages build reached gameplay on an RTX 3080, Windows Chrome 158.0.8127.88, D3D11, 1440 × 900, High/60. It recorded 2,485 frames, p95 33.4 ms, p99 83.4 ms and nine intervals above 250 ms. The worst interval was 55,667.1 ms at MacArthur Bridge x416.44/z752.19. Peak renderer submission CPU was 55,655 ms. The game recorded 108.98 eligible seconds, ending on trusted W-keyup. The GPS regression passed, with zero stalls above 250 ms in Off, Marker and Follow. Ride report SHA-256 `20889c040caf97e1e46d690c44e347f40cdab52fd18262b00428428fb35a1adc`.

## #400 • spawn GPU fence

The [hosted Pages job](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48609065422/job/149376066530) failed in all three activity cases. The failed view was x=0, z=0 with a launch camera and scissored screen draw. Each case polled 185–187 times during the original 3,000 ms fence window. No case reached gameplay.

Windows Chromium 149.0.7827.55 with SwiftShader reproduced startup failure at 390 × 844 using the [sustained build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48609065703), artifact `16437135485`, SHA-256 `14d9ea60eea05bf013b18c8549f08319db49eaaf0d77f0d163e3ff2da923cebb`. Markers inserted immediately after each pass first signaled 4,814 ms after the 1 × 1 scratch pass and 10,448 ms after the scissored color pass. Each marker includes earlier queued work and observer delay. The game itself recorded 179 unsuccessful polls. The scratch pass issued 58 draws and the color pass 523, totaling 10,605,065 submitted indices or vertices including instances for the color pass. Trace SHA-256 `8d5a7cd000c43d801122912712243af1616a4c4e43e04a516430bb37812676f1`.

A separate trace counted 856 buffer allocations/uploads totaling 56,953,458 bytes in the scratch pass and 772 buffer allocations/uploads in color. A diagnostic intervention deferred 203 visible leaf meshes that neither cast nor received shadows and restored them before color. Scratch allocations fell to 667 and color allocations rose to 934. The shadow and color draw counts remained 58 and 523, and the game still timed out after 178 polls. The two resource traces have SHA-256 `a45549081da9d52ad12fa6231f19899f4fdd06f191d2b347ea1b20606ecf5dc2` and `2b261f7ef69ddba28d9202e957fa2375178303227bdfd6547e58dd98a3e7f867`. All measurements are startup diagnostics on software rendering.

## #400 • desktop acceptance

On the same RTX 3080, Windows Chrome and D3D11, the full 90-second driver on the hosted sustained build reached gameplay. High/60 at 1440 × 900 yielded 2,651 frames and 91.83 eligible seconds. At p95 16.8 ms, six intervals exceeded 250 ms. The longest interval was 41,983.8 ms on MacArthur Bridge at x405.70/z732.78. Peak render submission CPU reached 41,984.7 ms. GPS passed with zero stalls above 250 ms in each of its three states. Report SHA-256 `d8667661bfe5d6bb5b3896fb41b547e5e762bcd9031daa26b0da87ef70738396`. #398 used a Pages-configured build and #400 used the sustained-workflow artifact. An improvement attributable to the fence change would require a matched A/B.

The [hosted desktop Metal job](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48609065703/job/149387421062) archived the compact summary and raw report in artifact `16444867343`, SHA-256 `5e6a258545881dc227649ed695260815e19f162b8422ffc014037739aea20c16`. The scissored preparation view failed at x209.8698/z369.5784, six programs remained unconfirmed, and the last of 25 fence polls returned after 4,228.4 ms against the 3,000 ms deadline. No gameplay frames were submitted on the Apple paravirtual renderer. The software-renderer failure occurred at a different station.

## MacArthur Bridge shader traces and local experiment

On #398 the built-in diagnostic covered 2,613 callbacks on D3D11. At x412.58/z745.21, renderer submission took 45,422.1 ms, including 45,191.3 ms in program status queries. A second scoped observation timed the existing native calls without adding any WebGL queries. During the held-key interval it measured 39,918 ms across 102 program-info-log reads for shaders declaring five spotlights, and 2,496 ms across 10 one-spotlight program-info-log reads. The observation includes driver work on which a synchronous call waited. Method report SHA-256 `ee90eb09e6986c88cc75984ae4b33ca998a27ca933fb91b67fb0bf726d1b462c`.

A local trial on #400 primed the real five-light scene at the existing x472/z871 approach station during ride preparation, then restored the normal spawn view. It used the same hosted artifact, Chrome, D3D11 and original 90-second driver as the #400 Windows baseline. Only the local game JS changed. Baseline and trial entry hashes were `246344b56c3e1448ceb72fab71ba3f423943edd45beeba5f63ac504db15cbe9a` and `204449c4409362afbba051a739f6882e9e023dd9662381e600ea022606bed2cc`. The trial recorded 5,171 frames, p95 16.8 ms, three stalls above 250 ms, maximum 1,800 ms, and 1,100 ms at x394/z712. GPS passed. Its report SHA-256 is `e5a76d32bb25512cee46e22f604d301d5713ee3e400d7c52902dc1d0e19b27fb`. This is one local prototype run. All release gates remain active.

## #395 • island landing terrain, flight and props

The reported route was a flight from the bridge into the island landing on [production Belle Isle](https://robjasper2084.github.io/Jungle-Lotto/lottominded-ultra.io/games/gothtechnology2/arcade/belle-isle-explorer/). That endpoint served `assets/index-D8FN9QCp.js`. The most recent successful Pages deployment at capture was `0e945be76c3bc4501f0098b1f2b698927207d727`, before the [#395 terrain repair](https://github.com/robjasper2084/Jungle-Lotto/pull/395) merged as `ca26f829f311adc5f39cd6024e7a35938ca627e9`.

On all 58 unique raised sample locations, the live dry-land polygons contained a second flat lawn below the sloping one. The merged assets had zero overlaps at those 58 points. On the repaired ramp all six planned streetlight feet and the one mapped tree base agreed with the triangular ramp within 3 mm. The actual hover controller crossed the landing on three lines, starting 35 m before the island abutment with lateral offsets −8, 0 and +8 m. Each reached 108 m into the approach; minimum vehicle-origin clearance on the apron ranged from 0.926 to 1.378 m. Footings and trajectory receipt SHA-256 `c1820ffdb6e5d172a724fdf2a550f8568837b8fc14007796755628d20456256`. The unchanged exact-main pavement, terrain and hover suites passed all 49 tests.

Matched 1277 × 801 High Chrome captures used the public Guide and two diagnostic camera positions in the real scene. In the live bridge-side image the lamp and vegetation are visibly suspended above an open gap. The repaired #398 Pages build shows the graded bank beneath them. Live and repaired bridge-side PNGs have SHA-256 `02ebe619fc85ca9bb93626f94c76dc7f82f50bebfd86f62b301641eb7b47189a` and `9a78a4ae1ff6b55a6ffb17d6c95efd14dfc4aa64584d642c8aa3730b1b16de47`. The second camera looked back towards the span. Its PNGs have SHA-256 `2a162f7e522e0e13c083a80bd241070ceb9f1b604970cc20019b079594b6ffce` and `41b381b28c2a43f0ab718a417274aa625d1b528d4c9719d6ffa3ea12065061e4`. The screenshots verify those views. The flight traversals were separate controller tests.
