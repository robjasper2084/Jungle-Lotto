# Belle Isle test evidence

## #466 native retest and canopy timing, January 1, 2027

**Hold release.** GPT-6 Codex and three supporting agents reviewed 434e82bf. The original [Metal run on 3f39323d](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53188234354) finished at 133.2 ms High with zero gaps over 250 ms and 133.3 ms Ultra with two. The optional trace measured 108 whole display queries at 21.29 ms p95. These GPU samples exclude presentation and cannot explain the full frame interval by themselves.

### Local tests of 434e82bf

| Platform | Quality | Welcome | Active | Frames | p95 | Maximum | Over 250 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| M1 Safari 2388 × 1480 | High | 89.994 s | 91.020 s | 1,647 | 81 ms | 274 ms | 1 |
| M1 Safari 2388 × 1480 | Ultra | 89.165 s | 91.648 s | 1,680 | 79 ms | 183 ms | 0 |
| RTX 3080 D3D11 | High | — | 90.001 s | 5,301 | 16.8 ms | 50.1 ms | 0 |
| RTX 3080 D3D11 | Ultra | — | 90.118 s | 5,407 | 16.8 ms | 17 ms | 0 |

Each physical ride covered 1,243 m with native resolution throughout. High recorded 1,013 intervals over 50 ms, including 274 ms near X243 Z439. Ultra recorded 946 intervals over 50 ms. Both had a gap near X78 Z141 on Jefferson. Neither met the 50 ms limit. The Windows rides passed their GPS checks. Each pair ran sequentially on its own GPU. The iPad and Windows sessions shared a host for local file delivery. Treat timings as specific to each test.

### Separate diagnostic

The earlier nature counter excludes the Sunset Point maples and Jefferson cottonwood and sycamore canopies. To check their contribution, alternate between these two groups on the existing loopback desktop Metal diagnostic only. Measure the first contiguous display run between whole-frame samples for camera X285–470. Record elapsed GPU time, calls and triangles in canopyRows separately. A group sample can include intervening work and does not measure all foliage or the whole frame. A missing sample has no timing value. The original driver, quality settings, deadlines and frame checks are unchanged.

Strict TypeScript and all 14 observer tests passed. A local RTX 3080 WebGL2 fixture retained 6 draws and 28,800 triangles on all 75 frames with complete submission coverage. Eight image comparisons matched. Tiny two-call batches first returned some zero-duration queries, which the observer rejected. At 9,600 triangles per group both sets reported valid timings. Among all 351 delivery files, only the diagnostic module differed after normalizing hashed JS references. With Pages flags the local Vite delta against 3f39323d is +5,528 bytes. Verify the final artifact on GitHub. The two-slot pigment and detail experiment added more sampler writes than the texture operations it saved and is excluded.

## #466 tree workload and route checks, January 1, 2027

**Keep release on hold.** The full-resolution M1 iPad rides on 3f4dd602 (the sampler, wake and startup changes) both exceeded 50 ms p95. Neither showed a pause longer than 250 ms. The first launch of the parent and the later launches had different cache states. The Windows evidence below covers cf212627, which additionally trims offscreen desktop Metal streetlights. Windows results cannot verify Apple Metal.

| Platform | Quality | Seconds | Frames | p95 | Maximum | Above 250 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| iPad Safari 2388 × 1480 | High | 91.03 | 1,319 | 97 ms | 191 ms | 0 |
| iPad Safari 2388 × 1480 | Ultra | 91.09 | 1,281 | 98 ms | 207 ms | 0 |
| RTX 3080 D3D11 | High | 90.13 | 5,408 | 16.8 ms | 17 ms | 0 |
| RTX 3080 D3D11 | Ultra | 90.17 | 5,403 | 16.8 ms | 33.4 ms | 0 |

Both Windows rides ran sequentially and passed the full-scene GPS checks. High and Ultra on the tablet reached welcome at 134.960 and 134.189 seconds. A separate visible Safari blank page delivered 180 intervals at 29.99 Hz with a 34 ms p95. The reason for that cadence is unknown.

### Tree investigation

An instrumented M1 High ride on cf212627 covered 1,625 callbacks in 91.275 s. It measured 81 ms p95 with one gap above 250 ms. The largest gap was 456 ms near X412 Z745, following a 54 ms callback. Tree and ground-cover selection and culling took 2 ms on that callback and averaged 0.58 ms per frame. Render submission averaged 25.13 ms, including 14.13 ms in direct draws. These observer timings exclude some vegetation layers from the nature counter, including Jefferson and Sunset Point, and cannot separate browser scheduling from GPU delays.

A separate Windows High probe timed named tree batches using disjoint GPU timer queries. It alternated grouped tree samples with whole frame samples and retained every draw. Excluding the start and unresolved queries, 147 tree samples averaged 0.285 ms with 0.682 ms p95. Near and distant trees including Sunset Point maple leaves averaged 0.123 ms, distant cards 0.006 ms, Jefferson cottonwood and sycamore 0.089 ms, and identified tree shadows 0.067 ms. The 147 whole frame samples averaged 9.724 ms. Query boundaries add overhead. Keep X310–360 under review on Apple GPUs as several canopy and garden layers overlap.

### Follow-up

After visibility selection, Three still visits zero-count Jefferson pools. The new code skips only warmed empty display groups and restores them between views. In a 1,351-position paired simulation, empty group visits fell from 1,043 to 3 and buffer updates from 1,758 to 1,548. All 56,588 submitted instances matched. A second turning-camera replay matched all 73,110. Retain independent shadow, reflection and first-use paths. No device timing has been attributed to this last change.

The historical bridge test originally rejected the new shader warmup bytes. Four exact inverse edits now reconstruct the original pinned source in tests alone. The original hashes and driver remain unchanged. Strict TypeScript passed. The combined regression run passed 598 tests, with one optional contact CPU benchmark skipped. This includes mutation checks, tree visibility, shadow-only casters, turns, collision and historical replay. The hosted package and both native Apple rides remain open.

## #466 shared textures, river wakes and tablet preparation · January 1, 2027

**Hold release.** GPT-6 Codex and three supporting agents checked 3f39323d. The [desktop Metal Ultra ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53188234354/job/164712479390) measured 133.3 ms p95 with two intervals over 250 ms. High was queued at the check. Keep the original 90-second tests, both full presets, 50 ms p95 ceiling and zero intervals above 250 ms.

On the physical M1 at 2388 × 1480, the first High launch hit the shader submission watchdog. Ultra reached welcome in 223.125 s and measured 97 ms p95 with one 369 ms gap over 91.59 s. The High retry reached welcome in 133.156 s and measured 96 ms p95 with a 209 ms maximum over 91.248 s. These are parent results. Cache state differed between launches.

### Candidate

- Reserve stable slots for three shared textures on small standard-material layouts. Keep Three's per-draw allocations, texture updates and original shader code. Across eight isolated camera and lighting pairs, 13,284,000 pixels matched on each of SwiftShader and RTX 3080 D3D11. Changing cloud noise changed every comparison image.
- Pack the two distant wake quads together and use narrow indices when safe. A paired replay matched all 68,712 indexed references and reduced buffer updates from 11,442 to 5,721.
- Group adjacent tablet shader batches while the existing programs stay warm. Retain every drawable, link check and deadline. The 10,000-object synthetic replay took 40 compile calls instead of 157 with the same ten links.
- On desktop Metal only, trim offscreen streetlight groups from the main color pass. Twenty isolated software comparisons at both display sizes matched color and resolved depth across 33,210,000 pixels. Preserve original indices for picking and other passes.

Strict TypeScript and 267 focused tests passed. Separate instrumented D3D11 High rides with the sampler and wake changes sampled 27 original and 25 modified frames between Z1 and Z780. Mean texture binds fell from 594 to 440.9. Frame p95 rose from 16.8 to 33.2 ms. The first run's GPS follow-up overlapped the next test, so timing is inconclusive. These checks cannot establish full-scene Metal or iPad acceptance.

## #466 desktop Metal, Conservatory glass and Jefferson pedestrian uploads · 2027-01-01 19:27 UTC

**Hold release.** GPT-6 Codex and supporting agents verified [the original 90-second desktop Metal tests](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53162492871) at 0b60beb7. The first two Ultra jobs ended in the queue without a runner. The third attempt ran only Ultra and used the same build artifact 18410408679. Both source trees matched. Acceptance requires p95 at most 50 ms and no gaps above 250 ms on both presets. iPad testing remains paused.

| Preset | p95 | Maximum | Over 250 ms | Intervals | Held input |
| --- | ---: | ---: | ---: | ---: | ---: |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53162492871/job/164629875512) | 151.6 ms | 384.4 ms | 9 | 920 | 90.028 s |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53162492871/job/164700256635) | 134.1 ms | 290.9 ms | 1 | 1069 | 90.010 s |

High exceeded 50 ms on 899 of 920 intervals. Ultra exceeded 50 ms on 987 of 1,069 intervals. Its one 290.9 ms gap ended near X215/Z388 on MacArthur Bridge after 25.0 ms of recorded CPU work. Both rides passed GPS with zero invalid or dropped samples. Even replacing all intervals above 250 ms with fast ones would still leave p95 at 150.1 ms on High and 133.9 ms on Ultra at the same sample counts.

The [supplemental trace](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53162492871/job/164650588144) measured 116.4 ms p95. Its 117 primary GPU queries had median 15.65 ms and p95 20.37 ms. All 108 next-frame fence polls were pending. During the sampled eight seconds, the GPU process ran tasks during 99.5% of the 39 long gaps between main frame tasks. WebGL service overlapped 64.6% of the gap time and swaps overlapped 32.6%. These times overlap. No shader compile, link or status operations were recorded. The diagnostic and the scored rides are separate measurements.

### Local candidate for the next paired test

Reduce recurring submission work on desktop Metal. When the ten distant Conservatory panes are contiguous, submit their triangles in the original sorted pane order with back faces then front faces per pane. Keep the original vertex attributes, normals, depth and lighting. The original path handles partial visibility, other passes and changed materials. On Jefferson, retain full skeleton updates and avoid redundant uploads only for unchanged reduced-motion poses.

At 1440 × 900 and 1800 × 1125, all 73,062,000 pixels in 44 isolated day and night SwiftShader comparisons matched. Another 44 matched when alternating the vehicle headlamp and a controlled four-spotlight berth group. Each lighting variant compiled once per context. An intentional WebGL reset on each preset also matched the first restored image. The private buffers now release on context loss so cleanup cannot delete stale graphics handles. Hiding one pane changed at least 39 pixels in every comparison. Each eligible view kept 1,968 submitted triangles and went from 20 glass draws to one. CPU replay removed 19 program switches per eligible view. Each preset used the same glass shader for nine covered views and all 12 sampled eligible views along the forward route. A separate High camera turn toward the marina compiled a five-light variant. Across eight installations and four simulated context resets with a later pass installed, all 72 tracked private references were released.

In the isolated software test, median CPU submission time fell by 1.04 ms on High and 1.12 ms on Ultra over 24 paired trials each. Time including pixel readback fell by 1.13 ms on High and rose by 1.85 ms on Ultra. Hardware timing remains open. The real walker replay matched every draw byte while reducing cold held uploads from 481 to 7 and keeping all 511 moving uploads.

TypeScript and the build passed with 317 non-code files identical. A separate dry run with the Pages flags added 8,288 bytes to the Vite output. The previous Pages job had 18,461 bytes left. The new hosted package remains to be checked. The focused suite passed 624 checks. The full suite passed 3817 and skipped 4. Native timings for this candidate remain unmeasured. The first test registration triggered three runner identity failures. The new test now uses the existing river test discovery. The original runner, workflow, driver, deadlines, graphics and acceptance checks are unchanged.

## #466 desktop Metal, patrol draws and suspension transfers · 2027-01-01 15:12 UTC

**Hold release.** GPT-6 Codex and supporting agents checked [both original 90-second Metal rides](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53149474178) at c9129272, merge 2a853ade. Both used the same verified archive, passed GPS, had no dropped samples or browser errors and exceeded 50 ms p95. High also exceeded the 250 ms stall limit.

| Preset | p95 | Prior p95 | Maximum | Over 250 ms | Intervals | Held input |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53149474178/job/164587360161) | 133.1 ms | 145.4 ms | 268.0 ms | 1 | 1,083 | 90.024 s |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53149474178/job/164587360315) | 116.5 ms | 133.6 ms | 234.8 ms | 0 | 1,339 | 90.007 s |

Neither scored run recorded another interval above 250 ms at X229. High's longest gap ended at X33.08/Z59.75 on Jefferson Avenue after 18.7 ms of recorded CPU work. Welcome and ride-start checkpoints were 96.152 and 112.224 seconds on High, 97.316 and 107.684 on Ultra. Different runners and travel distances preclude attributing those changes to the warmups. The retained slow frames do not establish whether the shoreline plant upload occurred.

The [separate High diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53149474178/job/164594670274) measured 150.2 ms p95 with five gaps over 250 ms. Its 89 primary-view queries had median 17.44 ms and p95 27.42 ms. All 82 next-frame fence polls were pending with no runtime shader compile, link or status calls recorded. During the eight-second Chrome slice, 72 gaps of at least 50 ms between main frame tasks totaled 5,179 ms. WebGL work in the GPU process overlapped 64.9% of that time, swaps 31.3% and renderer main tasks 2.8%. These measures can overlap. They cannot isolate the cause. The [Pages package](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53149474286) left 21,715 bytes of headroom. Deployment was skipped.

### Candidate for the next paired run

- In the desktop Metal display view, batch the 14 skinned panels on the private industrial Jetson seat into three material groups. Preserve each part's visibility, depth order, vertex attributes, skinning and motion. Require the original model structure and material assignment. Keep original paths for alternate meshes, unsupported camera types or render states, shadows and offscreen targets.
- Upload only the combined changed joint span in each Cadillac suspension position and normal buffer across renderers. Keep queued changes through hidden and skipped views. Initial allocations and context restores upload the full arrays. The game and preview fit independent geometry. Each fitted copy belongs to one live renderer.
- These changes target the visible vehicles. Delays earlier on the route still need investigation. Keep all graphics, collision, instrumentation, scoring and timeout settings intact. iPad testing remains paused.

### Local verification

TypeScript, 517 focused tests and the production build passed. The full suite passed 3,816 with 4 skips. All 317 non-code files matched the previous hosted archive. The focused Cadillac ride test used the same esbuild transform as the repository suite.

Across 15 isolated software WebGL2 views at 1440 × 900 and 1800 × 1125, both the default and enabled Jetson matched the previous version's color and resolved depth over 23,085,000 pixels per comparison. The full aircraft took 96 draws instead of 107 with all 105,832 triangles. Separate 560-step CPU buffer replays of each Cadillac matched every recorded byte on the simulated GPU, with 669 writes per car. The suspension sent 29.1% fewer bytes on silver and 28.2% fewer on red. Native frame timing and full-scene visual parity are unverified.

## #466 desktop Metal, bridge and shoreline first use · 2027-01-01 13:52 UTC

**Hold release.** The [paired Metal rides](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53136053875) on b22783d9 used the same verified build archive from merge 57108c05 and the original 90-second driver. Both exceeded 50 ms p95 and both had a gap above 250 ms. GPT-6 Codex and supporting agents reviewed the evidence.

| Preset | p95 | Prior p95 | Maximum | Over 250 ms | Intervals | Held input |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53136053875/job/164548461978) | 145.4 ms | 116.2 ms | 250.2 ms | 1 | 1,060 | 90.009 s |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53136053875/job/164548461934) | 133.6 ms | 118.5 ms | 317.0 ms | 1 | 1,072 | 90.006 s |

High's longest interval ended at X228.73/Z413.13 on MacArthur Bridge after 24.3 ms of recorded CPU work. Ultra's ended at X228.79/Z413.25 after 120.5 ms. Both passed GPS and had no dropped samples or recorded browser errors. The two largest gaps are close in space. That does not establish a cause. A further 986 High and 931 Ultra intervals exceeded 50 ms.

The [separate High diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53136053875/job/164561007945) measured 117.9 ms p95. Its 106 primary GPU queries had a median of 16.76 ms and p95 of 29.50 ms. All 98 next-frame fence polls were pending. There were no recorded runtime program compile, link or status calls. During the eight-second Chrome slice, 66 gaps of at least 50 ms between main frame tasks totaled 4,693 ms. GPU process WebGL work overlapped 65.6% of that time, swaps 30.4% and renderer main tasks 2.3%. These overlaps can coincide. They do not isolate GPU execution or display latency. The [Pages package](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53136053894) had 22,238 bytes of headroom. Deployment was skipped.

### Candidate for the next paired run

- Use an existing covered desktop Metal High or Ultra view to prepare the shared circling gull body and wing buffers. The station sequence holds simulation time fixed, so the normal bird update can miss this view. Restore the hidden representative before leaving preparation. Keep all bird visibility and simulation rules in gameplay.
- Include the shoreline plants' vertex flex texture in the normal pending-image and texture warmup path. The texture is referenced by a custom shader hook, so the collector previously missed it until the shelter approach. Keep all sampling, lighting, shadows, geometry, collisions and graphics presets unchanged.
- The changes target first use. The widespread slow frames still need investigation. Both scored paths, workflows, timers and requirements remain unchanged. iPad testing stays paused.

### Local verification

TypeScript, 373 focused tests and the production build passed. The full suite passed 3,812 with 4 skipped. All 317 non-code assets matched the previous hosted archive.

Isolated software WebGL2 controls on both tiers moved seven buffer allocations totaling 95,364 bytes and one 512 × 256 texture upload into covered preparation. Display draws, triangle counts, color and resolved depth matched across 19,926,000 pixels in 12 comparisons. These include four route views and two nonempty closeups per tier. Some route views contained no visible plant pixels. Native Metal performance and visual parity remain unverified.

## #466 desktop Metal, private reflections and Chrome timing · 2027-01-01 12:05 UTC

**Hold release.** The [90-second Metal rides](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53121420564) on bd3c54eb used the same verified build archive from merge 580a9dce and the unchanged desktop driver. Neither met the p95 limit of 50 ms and both had one gap above 250 ms. GPT-6 Codex and supporting agents verified the evidence.

| Preset | p95 | Prior p95 | Maximum | Over 250 ms | Intervals | Held input |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53121420564/job/164503774207) | 116.2 ms | 132.4 ms | 250.8 ms | 1 | 1,440 | 90.008 s |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53121420564/job/164503774233) | 118.5 ms | 115.9 ms | 337.7 ms | 1 | 1,136 | 90.010 s |

High's longest interval ended at Shelter #1 near X540/Z975 after 9.3 ms of recorded CPU work. Ultra's ended on the Jefferson approach near X12/Z21 after 19.1 ms. Both rides passed GPS with no dropped samples or recorded browser errors. Both excluded the supplemental timer. Runner and route variation prevent attributing timing changes to a single fix.

The [separate High diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53121420564/job/164525381946) recorded 97 valid main view GPU queries with median 16.51 ms, p95 22.53 ms and maximum 34.14 ms. Its frame p95 was 133.6 ms. All 88 next-frame fence polls were pending. No runtime shader compilation, linking or program status checks were recorded. The query excludes the bridge reflection in world update and subsequent presentation. Availability latency is distinct from elapsed execution. The [Pages package](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53121420321) had 28,111 bytes of headroom. Deployment was skipped.

### Candidate for the next paired run

- Keep all six reflection finishes, both capture resolutions, cadence, lighting and the visible scene. During eligible desktop Metal captures omit the four upper finishes only where the continuous double-sided underside fully covers them in the reflected camera. Restore private visibility on return or throw.
- Validate all 234 underside panels and bound each upper triangle at setup. Recheck the actual view, target, clipping, attribute versions, material and depth state at capture. Unknown views and insufficient precision keep the original draws. Four subpixel bits require the eye to be at least 430 m along the span on High. Ultra and higher precision High can start at 110 m. All stop after 675 m or 6 m off center. This relies on the game's immutable, versioned static geometry.
- Only in the separate desktop diagnostic, request eight seconds of Chrome process events 30 seconds after trusted ride input. Count time overlapping gaps between completed main frame tasks using the trace clock. Discard raw events and report missing or ambiguous evidence. This probe cannot identify exact display presentation or establish a cause on its own. Both scored paths, workflows and deadlines remain unchanged. iPad testing remains paused.

### Local verification

TypeScript, 256 focused checks and the production build passed. The full suite passed 3,811 with 4 skips. All 317 non-code assets matched the previous hosted archive. The isolated Chrome control verified the primary page and excluded GPS.

Across 18 fixed reflection comparisons, all 13,271,040 RGBA pixels matched. The four-bit software renderer applied the change in three High and seven Ultra captures. Six full camera controls also matched color and resolved depth over 9,963,000 pixels with identical display draw and triangle counts. In 12 alternating pairs per tier the isolated reflection plus one-pixel readback was faster in 10 High and 9 Ultra pairs. These are software WebGL2 observations. Native results remain pending.

## #466 desktop Metal, texture channels and approach water · 2027-01-01 09:47 UTC

**Hold release.** Both [foreground rides](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53108243392) used cbd86086 on merge c97ffe6a, with the same verified game archive and the unchanged 90-second driver. Both recorded zero intervals above 250 ms. Both missed the maximum p95 of 50 ms. GPT-6 Codex and supporting agents reviewed the results.

| Desktop preset | p95 | Previous p95 | Maximum | Over 250 ms | Key hold | Intervals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53108243392/job/164458308106) | 132.4 ms | 101.0 ms | 210.0 ms | 0 | 90.006 s | 1,227 |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53108243392/job/164458308206) | 115.9 ms | 139.2 ms | 233.7 ms | 0 | 90.010 s | 1,374 |

High's longest interval ended near X239/Z431 on the bridge after 25.5 ms of tracked CPU work. Ultra's ended near X518/Z936 at Floral Clock Hill after 10.7 ms. On High 99 of the 100 slowest intervals followed at most 50 ms of tracked work. On Ultra all 100 did. Both rides passed GPS with no dropped intervals or recorded browser errors. High and Ultra ran on different hosts and traveled different distances. These results do not isolate the impact of any one change.

The [supplemental High trace](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53108243392/job/164467579593) recorded all 85 sampled fences still pending at the first poll and zero compile, link or program-status operations during gameplay. The trace had three intervals above 250 ms and is excluded from scoring. A pending fence alone cannot measure GPU execution time. Pages packaging passed at 1,023.9 MiB and deployment was skipped. A separate desktop gallery check lost its graphics context on the eighth view at Detroit Yacht Club. iPad testing remains paused.

### Changes awaiting the next paired run

- Preserve the original 512 × 512 images, roughness and height channels, water normals, anisotropy, mip levels and all pigment textures. Use RG8 storage for 29 linear maps whose shaders read only red and green on eligible desktop Metal. This reduces nominal storage by 19.3 MiB before driver padding.
- Keep one near-water draw. Validate the ramp grid, slope limits, winding, materials and render order before extending the existing scissor to covered ground on either side. Keep the old coverage if any additional proof fails.
- On the separate local desktop trace only, sample elapsed GPU time for the main view if timer queries are available. Report unavailable counters explicitly. Keep both scored paths, the driver, all thresholds and the workflow unchanged.
- Excluded a second water draw and an experimental shortcut in the ground shader after mixed results. Kept the original radio blur after a local comparison showed changed pixels.

### Local verification before Metal

TypeScript, 197 focused tests and the production build passed. The full suite passed 3,811 with 4 skips. All 317 non-code files matched the previous hosted build byte for byte.

Chromium SwiftShader read back 20,272,450 red and green channel values across 29 textures and all ten mip levels with zero differences. Twelve paired views at 1440 × 900 High and 1800 × 1125 Ultra matched color and resolved depth over 19,926,000 pixels, with unchanged draw and triangle counts.

In separate software tests the near-water draw was faster in 5 of eight High pairs and 6 of eight Ultra pairs. Median time for that draw fell by 6.5% and 16.1%. These measurements exclude other work in the frame. Native Metal timing and driver-specific filtering still need verification.

## #466 desktop Metal, bridge deck and first crossing · 2027-01-01 07:40 UTC

**Hold release.** GPT-6 Codex with three supporting agents. Both [90-second rides](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53098155377) used fb5d97fd on test merge 00930b64, the same verified game archive and the unchanged driver. The requirement is at most 50 ms p95 and zero intervals over 250 ms in each preset.

| Desktop preset | p95 | Previous p95 | Maximum | Above 250 ms | Hold | Intervals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53098155377/job/164434885884) | 101.0 ms | 117.2 ms | 269.5 ms | 1 | 90.009 s | 1,504 |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53098155377/job/164434885866) | 139.2 ms | 117.7 ms | 254.5 ms | 1 | 90.010 s | 1,055 |

High's longest gap ended near X429/Z774 on MacArthur Bridge, with 26.5 ms measured during the preceding callback. Ultra's ended near X18/Z33 on Jefferson after 28.1 ms in the preceding callback. The preceding callback took at most 50 ms for 100 of the 100 slowest High intervals and 96 of 100 on Ultra. The rides traveled different distances. Neither the CPU totals nor comparisons across hosted runners isolate the cause. Both passed GPS with no missing intervals or browser errors.

The [separate High trace](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53098155377/job/164446134912) reported 92 of 92 sampled fences pending on the next poll. During the ride it recorded 0 compiles, 0 links and 0 program status operations. These checks alone do not measure GPU execution time. The Pages build passed at 1,023.9 MiB. Deployment was skipped.

### Changes for the next pair

- On desktop Metal High and Ultra, exclude lower rows of the concrete draw only when all 300 asphalt triangles were already submitted to the same depth buffer and the entire strip lies inside the known road footprint. A material, viewport, geometry or camera change, missing program or incomplete replay retains the full draw. The original deck, asphalt and rock streams, draw order, lighting and collision geometry are preserved.
- On the descending island approach, validate the 26 m center strip before excluding the water underneath. Stop before Floral Clock Hill raises the ground. Preserve every visible wave and use the original draw if geometry, material, camera or draw order cannot establish coverage.
- Request four linear reflection programs using temporary material owners before the existing island batches. Stage visible aircraft and unicyclist programs before the first covered bridge draw. Preserve all views, fences, deadlines and readiness checks. The two long tasks in the earlier diagnostic spanned the mirror and the covered display preparation. No native startup gain has been established.
- Excluded the experimental surface coordinate change after mixed software timing results and kept far rocks unchanged. Their distance fade still permits sliver coverage.

### Verification before native testing

TypeScript and 141 focused checks passed. The full suite passed 3,805 with four existing skips. The eight-flag production build used the parent's media reference and produced 350 files and 346,737,398 bytes. All 317 non-code files matched the hosted build by SHA-256.

In Chromium SwiftShader, six paired deck views and six paired island descent views at 1440 × 900 and 1800 × 1125 with 4× MSAA matched color and resolved depth over 19,926,000 pixels. A separate fixed-cut experiment reduced median time for the concrete draw alone by 21.3% on High and 21.9% on Ultra across 18 pairs per tier. The island water draw took less time in five of six single comparisons and more time in one Ultra view. Timing varied by order and these draws were not timed as a full route. Six isolated linear reflection captures matched all float RGBA values and moved the four first-use links earlier. The actor fixtures were CPU-only. Software comparisons cannot establish Metal timing or full-game equivalence. Physical iPad testing remains paused.

## #466 desktop Metal and water coverage · 2027-01-01 01:03 Detroit

**Hold release.** GPT-6 Codex with three supporting agents. The [river workflow](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53081388824) tested 286d1dde on merge dcb6e8ca. Both presets used the same build. Both completed the full foreground ride and GPS checks. Neither met the 50 ms p95 requirement. High also exceeded the 250 ms limit.

| Preset | Key hold | Intervals | Over 50 ms | p95 | Maximum | Over 250 ms |
| --- | --- | --- | --- | --- | --- | --- |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53081388824/job/164376374553) | 90.013 s | 1,206 | 1,042 | 117.2 ms | 402.0 ms | 1 |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53081388824/job/164376374557) | 90.009 s | 1,179 | 1,006 | 117.7 ms | 216.8 ms | 0 |

The independent browser callback log also recorded High's 402 ms gap near X494/Z893 on Floral Clock Hill. The preceding callback measured 109.1 ms, including 68.2 ms in render submission. The rest of the gap is unattributed. Ultra's longest gap was on MacArthur Bridge at X212/Z382. The preceding callback used at most 50 ms in 96 of High's and 98 of Ultra's 100 slowest intervals. In the [separate diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/53081388824/job/164396870813), all 118 sampled GPU fences remained pending at the next poll. It recorded no program compile, link or status operations during riding. These observations do not identify the cause of the High gap. The site build passed at 1,023.9 MiB. No deployment.

### Changes for the next paired run

The candidate tests whether omitting covered near-water fragments and redundant geometry work improves delivery. It retains the original water shader, draw order, render dimensions, texture sets, vegetation, shadow maps, reflections and collision assets. Covered startup still performs every distinct view and completion check. The original driver, deadlines and release limits are unchanged. Physical iPad testing remains paused.

- A scoped scissor excludes only near-water rows hidden by the Jefferson approach, a verified bridge depth draw or an intact island lawn triangle. Prior-pose reconstructions suggest eligibility at 84 of 100 High anchors and 78 of 99 available Ultra anchors. These are estimates. The first Ultra interval has no preceding pose.
- Deck occlusion also permits a shorter near-rock stream. A covered view at station 641 m drew 302 of 500 near rocks. Camera and resource changes fall back to the original data. For streetlights and the beach, conservative bounds can skip warmed, offscreen draws without changing the geometry range. A forced submission failure preserves picking. The armored rider's opaque sun pass reuses matching joints, positions and weights while retaining all triangles and color inputs.
- The nearby vegetation path reuses only identical ordered placements and float fades. CPU replay over 1,160 steps per preset reduced nearby buffer writes from 2,556 to 1,652 on High and 2,600 to 1,694 on Ultra. There was no evidence that these writes caused the 402 ms gap.
- Desktop Metal overlaps six mandatory Jefferson transfers with world construction and posts startup batch yields on a private channel with a fallback. Two spawn checks remain because a vehicle can finish loading between them. The standalone desktop cinematic check timed out in river preparation. A local traced software replay timed out later. Changing software submission overlap did not resolve it and is excluded.

### Local verification before native testing

Strict TypeScript and 217 focused checks passed. The full suite passed 3,799 with four existing skips. The eight-flag production build produced 350 files and 346,730,200 bytes. All 317 non-code files matched the previous hosted build by SHA-256.

Fixed world views isolated the water, bounds and near-rock changes. Twenty paired WebGL2 comparisons in Chromium SwiftShader at 1440 × 900 and 1800 × 1125 with 4× MSAA found zero color or resolved D24 differences across 33,210,000 pixels. They covered the approach, bridge, shoreline and both High gap positions, with the candidate tested both first and second. Both series used the final candidate code. Ten separate armored-rider comparisons matched display color and directional shadow depth. These comparisons do not establish native speed or full-game parity.

## #466 desktop Metal and MacArthur Bridge · 2026-12-31 22:19 Detroit

**Hold release.** GPT-6 Codex and three supporting agents. The [river run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52858220849) tested ebf3beee on merge 5fbb14a6. Both desktop presets used the same build. Both GPS checks passed. Both rides missed the required p95 of 50 ms and the limit of zero gaps above 250 ms.

| Preset | Key hold | Intervals | Over 50 ms | p95 | Maximum | Over 250 ms |
| --- | --- | --- | --- | --- | --- | --- |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52858220849/job/163641678160) | 90.006 s | 1,169 | 1,012 | 132.7 ms | 333.1 ms | 2 |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52858220849/job/163641678295) | 90.046 s | 1,009 | 957 | 133.5 ms | 301.4 ms | 2 |

Three long gaps occurred on Jefferson Avenue and one on the bridge. The prior callback took at most 50 ms on 94 of the 100 slowest High intervals and 97 of the 100 slowest Ultra intervals. The [separate diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52858220849/job/163699576087) recorded zero shader compilations, links or program status checks during riding. All 93 sampled GPU fences were still pending at the next frame. The observations cannot identify a single responsible pass.

### Changes for the next paired ride

When the opaque concrete deck has actually drawn and the camera is safely over it, the desktop Metal color pass can skip limestone triangles entirely hidden beneath the deck. This preserves the original span order and restores the original index and draw range after each draw. Other views, shadows, reflections and collision geometry stay on their existing paths. The approach keeps the asphalt depth pass and all color passes while removing an extra concrete depth draw. The hidden unicyclist skips settled joint updates and still publishes a pending pose. These changes may reduce wasted work. Native performance remains unverified.

- Strict TypeScript and all 140 focused checks passed. The full local suite passed 3,775 tests with four existing skips. After moving the four masonry cases into the river test pattern, all 59 tests in that group passed. The original 90-second driver, deadlines, preset settings and acceptance checks are unchanged.
- Both local eight-flag builds produced 350 files. The candidate totaled 346,709,407 bytes. All 317 non-code files matched the parent by SHA-256, including all three Ultra color maps.
- Isolated software WebGL2 checks at 1440 × 900 and 1800 × 1125 with 4× MSAA compared six views per tier. Across 19,926,000 pixels, none differed in color or resolved 24-bit depth. The chase view submitted 4,100 limestone triangles instead of 31,692. Side and underside views retained the original index. The comparisons use fixed lighting in a bridge fixture and exclude world shadows. No physical iPad test, merge or deployment was performed.

## #466 desktop Metal, shadow work and startup · 2026-12-30 17:44 Detroit

**Hold release.** GPT-6 Codex. Four concurrent agents. The [river workflow](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52838397784) used f740f92d on test merge 0559312b. High and Ultra require 90 seconds at the original settings, p95 at or below 50 ms and no gaps above 250 ms on the same revision. iPad testing remains paused.

- [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52838397784/job/163568963284) measured 84.3 ms p95 and 168.1 ms maximum. Of 2,105 intervals, 733 exceeded 50 ms and 0 exceeded 250 ms. The trusted hold lasted 90.005 seconds. GPS passed. The prior callback used at most 50 ms of measured CPU time for 44 of the 44 slowest intervals.
- [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52838397784/job/163568963341) measured 150.7 ms p95 and 497.8 ms maximum. Of 894 intervals, 881 exceeded 50 ms and 4 exceeded 250 ms. The trusted hold lasted 90.012 seconds. GPS passed. The prior callback used at most 50 ms of measured CPU time for 86 of the 100 slowest intervals.

High moved for 81.12 seconds and ended at a tree with Recover visible. Ultra moved for 89.48 seconds. Both metrics include the complete eligible measurement. Stationary GPS-off p95 was 68.6 ms on High and 140.7 ms on Ultra. The [separate trace](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52838397784/job/163620868228) is supplemental.

[Supplemental High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52838397748/job/163579071222) measured 115.7 ms p95, including a 583.4 ms gap near X411/Z743. Its build lacked the river preview flags. The reduced scene measured 102.7 ms. Neither counts toward the river pair. The [desktop opening](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52838397865/job/163565485236) exceeded 180 seconds. The new candidate reached the welcome screen in 78.28 seconds in a single local instrumented SwiftShader run with 108 initial batches, 427 color bindings and 69 depth draws. Race Day used the media fallback. This cannot clear the hosted timeout.

### Candidate changes and limits

The next run tests whether reducing redundant sun vertices, early water overdraw, lighting work and palette uploads can close the gap while preserving all detail. The candidate also speeds up sky texture generation and skips unused pigment uploads at launch. No change to route, graphics settings, workflows, deadlines, test harness or release gates.

- The MacArthur depth draw reuses exact position indices on four approved finishes. Distinct references fell from 194,623 to 76,951 with 990,240 extra bytes for static indices on each of CPU and GPU. The color pass keeps the original attributes. Jefferson adds at most one concrete depth draw in the modeled chase sweep. Mean visible river depth coverage fell from 33.33% to 19.15% of the frame across 50 approach positions. This models potential rejection only.
- The shader skips fully black direct light and avoids back-facing directional PCF where there is no clearcoat. Five comparison taps still sample the single map level. The walker body and gloves share their own actor's bone palette. Palette updates fell from 960 to 461 over 842 CPU views. The desktop Metal mock made 44 initial texture calls instead of 57. Source images still decode. Each cloud texture matched all 1,048,576 bytes. Local CPU generation medians fell from 145.56 to 22.03 ms for layered clouds and from 136.56 to 15.84 ms for the volume.
- The 84 individual waterfowl wakes reuse one constant position buffer per species in each scene. In 9,360 local CPU views, appearance data and transforms matched and the authored position storage fell from 32,256 to 768 bytes. This avoids repeated uploads, without establishing the cause of the bridge gaps.
- All 1,044 lamp posts retain their triangle order and streams. Reusing identical cap centers reduced the record count from 133,632 to 112,752 for the same 75,168 triangles. Sixteen isolated 4× MSAA captures at both preset dimensions matched.
- Physical environment sampling reuses the unscaled atlas face and coordinates for both mip levels, retaining the texture taps and mix. A 40-pair isolated software sphere test measured 195.35 to 186.70 ms median draw through fence. The result varied by order and one of four sessions regressed. All 32 color and 10 linear half-float comparisons matched. There is no native performance claim.
- Strict TypeScript and 101 focused checks passed. Full suite passed 3,774 with zero failures and four existing skips. The eight-flag production build produced 350 files and 346,702,055 bytes. All 317 non-code files matched the hosted parent by name and SHA-256.
- Earlier isolated software checks covered 18 shadow, 18 lighting and 16 pavement pairs before wake, lamp and cubemap edits. The final candidate repeated 16 combined 4× MSAA scene comparisons against the parent at 1440×900 and 1800×1125 with the layered sky, HDR, real water, span reflections, joined pavement and two test casters. Color and depth matched over 26,568,000 display pixels and 52,428,800 sun depth texels in this last set. These fixtures cannot establish Apple driver parity or frame time.

## #466 local GPU, startup and test review · December 30, 2026

**Hold release.** GPT-6 Codex · Four agents · 2026-12-30 15:52 Detroit

[Ultra on cd472386](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092699/job/163514840494) recorded 150.0 ms p95, 249.1 ms maximum and zero gaps over 250 ms. The 90.011 s hold produced 934 intervals, including 909 above 50 ms. [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092699/job/163514840642) was cancelled at 3:50:29 PM Detroit time after 82 minutes 44 seconds without a runner. It ran zero steps and produced no timing, log or artifact. The conditional trace was skipped. The [run annotations](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092699) describe repeated failure to acquire a hosted runner, limited macOS arm64 capacity and a separate internal server error. The local patches have no native Metal measurement. The existing job, iPad pause and release requirements remain intact.

### Local results

- TypeScript passed. The full suite passed 3,761 tests with zero failures and four existing skips. These were one Windows path spelling case and three optional CPU benchmarks. All 33 final focused checks passed, including five native verification tests, nine wheel tests, three bridge tests and 16 software startup tests.
- The eight-flag build produced 350 files totaling 346,695,816 bytes. Hashes matched the hosted build for all 75 models and buffers, 150 images and textures, 24 data files and 68 other non-code files. Changed code and derived filenames were expected. Both production and cinematic builds succeeded.
- Two MacArthur finishes now reference 65,803 distinct vertex records instead of 79,776. Every one of 119,664 indexed corners retained its exact position, normal and zero UV for each of two asset encodings. The 17.5% figure concerns those two meshes only. The test did not measure Metal execution time.
- Fourteen isolated SwiftShader comparisons matched color, shadow depth, triangle counts and draw counts at High and Ultra dimensions. The comparison included 23,247,000 display pixels and 45,875,200 shadow texels. A separate model of 100 slow Ultra positions retained 3,519,063 triangles across 363 positive camera and shadow ranges.
- Eight additional local WebGL pairs matched the next full image, all 644,693 visible-pass triangle submissions, 40 draw calls and 24 fences across the views. The hidden binding probe went from 644,693 triangles to 38. Its one-pixel scissor and complete subsequent draw are intact.
- The chooser passed three isolated browser cases using the main desktop baseline, the candidate desktop and an emulated phone viewport. Each loaded all seven models with zero failed requests. The original game menu is unchanged.
- Six scheduling checks and 128 local condition cases passed. The experimental patch preserves all 219 existing steps and 15 manual routes. It gives both presets and the conditional trace precedence over 48 secondary Mac jobs. Nineteen Linux jobs remain independent of those Mac checks. Required status names and runner behavior still need hosted verification.

### Desktop startup diagnostics

These are independent, cold, local Linux Chromium 140 sessions with SwiftShader at 1440 × 960. Both used the original 180-second welcome limit with no failed requests or page errors.

| Local opening | Welcome ready | Responses | Ride view preparation | Weather |
| --- | ---: | ---: | ---: | ---: |
| Skip scenes | 94.0 s | 254 | 35.9 s | 18.5 ms |
| Built-in short reel, no Skip input | 118.8 s | 309 | 36.9 s | 16.1 ms |

Three earlier runs crashed. The default movie encountered two remote delivery errors. A full offline reel also crashed, and a Skip attempt was killed by signal 9 at river reflections after 218 successful responses. After the other tests stopped and duplicate temporary builds moved out of memory, the two checks above reached the welcome screen. The evidence cannot establish the exact cause of the crashes or isolate a startup speedup. The hosted full opening still needs verification. No hardware timing conclusions follow from these tests.

## #466 Desktop PCF shadows and MacArthur reflections | December 30, 2026

**Hold release.** At 2:59 PM Detroit time the [parent build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092699/job/163506755344) passed 3,758 tests and five driver checks with four skips. The [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092699/job/163514840642) and [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092699/job/163514840494) jobs for cd472386 at merge eb76f433 were waiting for Macs. All three [warmup builds](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092941) passed the unchanged 33 diagnostic checks. Leave the old fd74139d observer patch unapplied.

On [fd74139d](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52782265462), High ended cancelled with zero steps. Ultra recorded 1,059 frames, p95 132.3 ms, peak 187.5 ms and zero intervals over 250 ms. Of those intervals, 1,011 exceeded 50 ms. CPU time submitting draws reached 23 ms p95. Neither that timer nor the difference between percentiles measures GPU duration.

The new experiment keeps the stock depth shader and depth writes. For the single desktop sun it masks only the unused colour writes to a validated PCF map. Custom depth materials retain their original path. Colour state returns before changing targets and on errors. The previous store hint may already remove some of the cost. Only the original 90-second Metal runs can establish the effect on gameplay.

| Isolated Chromium SwiftShader check | Pairs | Matching display pixels | Matching shadow texels | Draws with colour masked |
| --- | ---: | ---: | ---: | ---: |
| High dimensions, 1440 × 900 and 1536² | 14 | 18,144,000 | 33,030,144 | 92 |
| Ultra dimensions, 1800 × 1125 and 2048² | 14 | 28,350,000 | 58,720,256 | 92 |

The comparison used the five original MacArthur finishes, instanced maple trunks and leaves, a moving caster and a custom depth control with 4× MSAA. Both maple cache installation orders exercised cache creation, a hit, a failed depth copy and recovery. Each sequence ended with an unmodified frame. SHA-256 matched for every display and depth readback. The draw, vertex and triangle totals also matched. These isolated comparisons cover the specified views only.

The reflection pass previously stopped looking after three large offscreen intervals. It now keeps the three largest proven gaps and submits the remaining triangles in their original order. The new regression failed on the parent and all 13 bridge tests passed with the raw source GLB. An independent comparison against an exhaustive selector passed 32,000 seeded layouts at the production stride, including 5,717 cutoff ties. All 65,536 layouts at the scaled two-block threshold also matched. The same geometry was exercised with Three Reflector, the spandrels and the storage changes active at both sizes.

| Mirror | Pairs | Draws per version | Triangles before | Triangles after | Matching RGBA16F texels |
| --- | ---: | ---: | ---: | ---: | ---: |
| 768 × 384 | 21 | 258 | 1,377,144 | 1,276,568 | 6,193,152 |
| 1536 × 768 | 21 | 258 | 1,377,144 | 1,276,568 | 24,772,608 |

Twenty views at each size contained nonzero texels. The last contained only the clear value. Eight views at each size submitted fewer triangles. The 7.3% reduction applies only to these sampled reflection draws. Neither X303/Z547 nor X308/Z556 saved triangles.

A [reduced-scene diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092746/job/163510863075) on eb76f433 reached 84.1 ms p95 with two gaps over 250 ms. Its worst interval of 383.8 ms near X303/Z547 followed 7.4 ms in the five recorded CPU phases. Its scene reduction excludes it from acceptance. The previous [full Ultra profile](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52699472919/job/163102800250) had a 330.5 ms interval at X302.72/Z546.79, just 0.31 m from the diagnostic sample. This recurrence warrants checking the transition, but the intervening fd74139d run had no intervals over 250 ms. The cause remains open.

Type checking, 165 focused tests including five driver guards and the eight-flag production build passed. After restoring the missing bridge material source manifest to the local test checkout, the clean shadow-only and combined runs each passed 3,761 tests with four skipped. Against [the hosted parent artifact](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092699/artifacts/18271680625), all 75 model and binary buffer files, 150 images and textures, and 24 data and manifest files were byte-identical. This comparison used the parent merge as the asset URL reference. The code and its generated filenames changed.

The separate [ride chooser](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092921/job/163506755966) stopped on the main-branch baseline before reaching the candidate because scrolling did not reveal Jetson. A local comparison passed both desktop cases and then the browser crashed in the phone viewport. A separate local run with the same controls passed all three cases. The hosted failure remains open. The [desktop cinematic review](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52821092698/job/163506756091) timed out at the welcome screen after 180 seconds despite 261 successful HTTP responses. Neither check yields a ride timing. Keep the original High and Ultra p95 limit of 50 ms, zero intervals above 250 ms and all graphics and gameplay checks. Physical iPad testing stays paused.

## #466 Desktop shadow and reflection storage | December 30, 2026

**Hold release.** The [Detroit River run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52782265462) covers fd74139d at test merge 8ed1988b. Both presets require a 90-second native ride, p95 at most 50 ms and no interval over 250 ms. Parent jobs are shown as of 11:39 a.m. Detroit time. The follow-up still needs its own Metal measurements.

| Parent ride | State | p95 (ms) | Peak (ms) | Over 250 ms |
| --- | --- | ---: | ---: | ---: |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52782265462/job/163377916079) | queued | — | — | — |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52782265462/job/163377916259) | queued | — | — | — |

The previous 5a1bd2f4 bridge trace was cancelled before it got a runner and supplied no timing. The [warmup diagnostics](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52782265809) rejected two source locations for the same covered colour draw. The final desktop view now stages unused meadow buffers and restores them around one draw, including on exceptions. The unchanged diagnostic suite went from 2 passing and 31 failing to all 33 passing. The separate [Linux software review](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52782265628/job/163373892527) timed out preparing river optics. Its original deadline remains in force.

On desktop Metal, allow the driver to discard just the unused colour attachment of the directional PCF map and the private depth buffer of the bridge mirror. Keep the sampled shadow depth and reflection colour. This applies only when the recognised single-sample target returns to the display. Actual savings depend on the driver.

In isolated SwiftShader checks, 8 Jefferson views and 22 bridge captures matched across 29,504,160 output pixels and texels. Each pair exercised the new call and retained the same triangle count. Overwriting the unused data after the call produced identical output both immediately and on the next render, including reuse of the previous shadow map. These checks cover the selected views only. The earlier shoreline reservation experiment was dropped because a full covered startup already resized those batches before motion.

TypeScript and the production build passed. The focused checks passed 120 tests. The full suite passed 3,758 tests with 4 skipped after limiting concurrency. Five processes exited on the first run. Two exited during a four-core rerun. All completed with a three-core limit. All 71 geometry files and 150 textures matched the hosted build, and the original timing driver is unchanged. iPad testing remains paused.

## #466 Desktop launch and frame scheduling | December 30, 2026

**Hold release.** Both native Metal rides require 50 ms p95 or better and zero gaps above 250 ms. The original 90-second driver tested 5a1bd2f4 at merge 61c45529. The previous pair ran on 721ba981 at merge ef29c4bf. The routes covered different distances, so individual changes cannot be credited with the timing differences.

| Desktop preset | Previous p95 (ms) | Tested p95 (ms) | Peak (ms) | Over 250 ms |
| --- | ---: | ---: | ---: | ---: |
| [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52711184313/job/163143585682) | 115.7 | 133.8 | 404.1 | 1 |
| [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52711184313/job/163143585657) | 168.2 | 135.7 | 303.2 | 1 |

High's 404.1 ms interval at X89/Z160 followed 42.1 ms in the five recorded CPU phases. Ultra's 303.2 ms interval at X228/Z412 followed 20.9 ms of CPU work. At that crossing the prior Ultra ride recorded 216.7 ms, while the latest High ride recorded 151.4 ms within two metres. The slowdown also persists away from the peaks. High exceeded 50 ms on 958 of 1,060 frames and Ultra on 943 of 976.

The [separate diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52711184313/job/163148312310) was still queued at 09:54 UTC. The earlier trace on a4f9b0cb still had 87 of 87 sampled fences pending at the next frame. That earlier trace cannot identify the cause of these intervals.

### Local follow-up awaiting Metal validation

- Replay one nearby visible cell for early Jefferson depth. The normal asphalt draw keeps its full range. Six approach comparisons reduced the extra pass from 138,948 to 10,644 triangles in total. All 9,072,000 pixels matched including a seventh view on the bridge.
- Prepare idle meadow buffers at the final covered desktop view. In a 222-frame movement replay at each resolution, first-use buffer allocations dropped from 12 to zero. The launch used an extra 365,056 bytes per run. Each variant submitted the same 345,977 instances over 1,733 draws per resolution. All 19,926,000 pixels matched across 12 comparisons.
- Reserve the next browser frame before drawing when desktop Metal exposes an idle WebXR API. In the [earlier diagnostic](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52687159013) the API was available with zero XR callbacks. Browser checks covered 12 desktop frames and two simulated headset frames, with one active desktop request and none left after stopping. Three retains headset scheduling.

These isolated Chromium checks used SwiftShader. The pixel comparisons ran at 1440 × 900 for the road and at 1440 × 900 and 1800 × 1125 for grass, with 4× MSAA. Two full-world local attempts crashed before comparison. No physical iPad testing. The updated source still needs both native rides.

Type checking, 161 focused tests, 5 native driver checks and the production build passed. The full suite passed 3,756 tests with 4 skipped. The packaged graphics comparison used the same unchanged opening media revision as the hosted build. All 71 distinct model and data files and 150 image and texture files matched after unpacking. Across the two packages 339 of 350 files were byte-identical. Differences were confined to the HTML entry and JavaScript bundles. See metalDesktopQueueAndGrass20261230 in PERFORMANCE_BASELINE.json.

## #466 Jefferson pavement and hidden water | December 30, 2026

**Hold release until the native High and Ultra rides both pass.** On test merge ef29c4bf, [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52699472919/job/163102800280) measured 115.7 ms p95 over 1,399 frames with two gaps above 250 ms. Its 268.2 ms Jefferson interval at X64/Z116 followed 135.7 ms of submission CPU time. The 266.4 ms interval near X540/Z976 followed 5.6 ms of submission CPU time. [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52699472919/job/163102800250) measured 168.2 ms p95 with two such gaps and spent 375 of 889 frames above 100 ms. Two rare stalls alone cannot explain that result.

A 360 × 225 visibility probe used simplified materials and real geometry. At the approach 48 m before the span the rolling river covered about 76% of the frame before mainland terrain drew over most of it. The later asphalt occupied about 51% of the screen. These are coverage estimates, not GPU timings.

On the desktop Metal approach, draw the queued pavement depth before the water. Keep all colour draws in their original order and reuse the same camera, vertex shader, material and index range. The bridge and mainland asphalt have distinct material instances. A first implementation with a shared-material assumption never executed the extra draw and was rejected. The revised test covers separate instances, changed hooks, secondary cameras and restoration on error.

Five local 1440 × 900 comparisons of the ground, deck, water, sky and pavement passes with 4× MSAA confirmed the additional draw ran. Each replayed between 22,461 and 26,358 triangles. All 6,480,000 pixels matched with and without the extra draw. One on-span control produced no mainland draw and also matched. The additional vertex and submission cost may offset fragment savings. SwiftShader cannot establish the Metal result.

Strict type checking, 159 targeted tests and the flagged production build passed. The final full suite passed 3,752 with no failures. One Windows-specific test and three optional CPU benchmarks were skipped. No change to the original driver, quality controls or release limits. No iPad run.

## #466 Jefferson launch preparation | December 30, 2026

**Hold release.** The [Ultra ride on the previous test merge](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52699472919/job/163102800250) recorded 168.2 ms p95 and two intervals above 250 ms. The largest was 330.5 ms near X303/Z547 on MacArthur Bridge. The other was 299.3 ms near X68/Z122 on Jefferson. The preceding callbacks spent about 34 ms and 32 ms respectively in measured CPU phases. The pauses and sustained cost both need a fresh native check. Paired High was still queued when this record was prepared.

A local survey of the static world with draw submissions recorded instead of executed found nine grass buffers and a blackbird material at the Jefferson approach absent from the previous covered views. No new buffers were found at the bridge gap in that sample. This suggests a possible first-use cost at Jefferson. The survey cannot attribute the gap to those draws or account for moving traffic.

The desktop Metal ecology build now draws one extra approach view behind the launch screen 48 m before the span. This may add startup time. All previous views, render settings, input timing and touch paths remain intact. The regression failed on the original view plan and passed after the change. Strict type checking, 110 focused tests and the production build with the Detroit River flags passed. The preceding reflection and shadow revision passed 3,749 tests with four skipped. Two local software gallery attempts timed out waiting 150 s for the welcome screen and produced no visual verdict. Physical iPad testing remains paused.

## #466 MacArthur reflections and Jefferson shadows | December 30, 2026

**Hold release.** On parent 721ba981, the [separate High Metal profile](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52699473111/job/163099874448) recorded 116.7 ms p95 and one 283.5 ms interval at X154/Z278. The preceding callback spent 6.5 ms submitting rendering. That timing does not establish the cause of the gap. The paired Detroit River checks for this change still need a native Mac. Keep the original 90-second rides at 50 ms p95 or better and zero gaps over 250 ms on each preset. Physical iPad testing is paused.

The bridge mirror now tests internal runs as well as the ends. Each extra command must exclude at least 2,048 fully clipped triangles. At most three splits per finish preserve the original order. The mirror keeps its own oblique clipping plane, texture sizes, lighting and update policy. For Jefferson, this draft reuses the district shadow optimization from d613f1f2. The warmed sun pass can trim fully clipped ends, including a 0.70 m margin for pennant motion. The ordinary street view, collision meshes and picking stay intact.

| Local Chromium comparison | Pairs | Pixels checked | Different pixels | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Reflection targets at 768 × 384 and 1536 × 768 | 22 | 16,220,160 | 0 | 3,036,960 | 2,317,024 |
| Four Jefferson views at 1440 × 900 with 1536 and 2048 PCF maps | 8 | 10,368,000 | 0 | 1,695,088 | 1,364,608 |

These are isolated SwiftShader comparisons using actual game assets. Triangle counts cover only the measured pass. A separate CPU sweep across 921 chase camera positions produced 745 reflection captures per preset. Nonempty draws increased from 4,225 to 7,441 while triangles fell from 95,598,016 to 78,725,712. Only native timing can establish the net effect. The original test driver and quality controls are unchanged.

Strict TypeScript, 32 focused checks and the production build with the full Detroit River flags passed. See bridgeReflectionDistrictShadow20261230 in PERFORMANCE_BASELINE.json.

## #466 Jefferson frame delays | December 30, 2026

**Hold release.** GPT-6 Codex tested the draft after the iPad and East Jefferson integration at 59b2a99c. The earlier [desktop High sustained ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52687158918/job/163060900014) ran the original driver against merge a4f9b0cb on Apple Paravirtual Metal. Its median was 66.6 ms, p95 was 116.2 ms, and p99 was 148.3 ms. GPS passed. Each new native preset needs its own 90-second foreground run at p95 at most 50 ms and zero gaps above 250 ms.

| Trial | Platform and preset | Welcome (s) | Frame p95 (ms) | Maximum (ms) | Over 250 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | iPad high | 203.4 | 117 | 479 | 2 |
| 1 | iPad ultra | Failed before selection | — | — | — |
| 2 | iPad high | 218.98 | 117 | 349 | 1 |
| 2 | iPad ultra | Failed before selection | — | — | — |
| 2 | D3D11 high | — | 16.8 | 700.2 | 1 |
| 2 | D3D11 ultra | — | 16.8 | 700.1 | 1 |
| 3 | iPad ultra | 230.96 | 141 | 304 | 3 |
| 3 | iPad high | Failed before selection | — | — | — |
| 3 | D3D11 high | — | 16.8 | 750 | 1 |
| 3 | D3D11 ultra | — | 16.8 | 666.8 | 1 |
| 4 | iPad high | 212.86 | 135 | 304 | 2 |
| 4 | D3D11 high | — | 16.8 | 33.4 | 0 |
| 4 | D3D11 ultra | — | 16.8 | 33.4 | 0 |

Trial 1 reused full-precision bone products on the private Jefferson walker clones. Trial 2 streamlined the packed skinning arithmetic and prevented a second CSS fade after the snapshot dissolve. The worst High interval near X79/Z143 dropped from 479 to 349 ms between those trials. High still took 46 ms on average to submit rendering. Both starts missed 180 seconds, so these are diagnostic readings only. Both second launches hit the 45-second tablet shader submission deadline before selecting Ultra.

On Windows, both presets paused for about 700 ms near X86/Z155 in trial 2. A separate 25-second CPU sample showed a blocking program log query in the draw path. Trial 3 added a small optional WebAssembly routine to calculate the same bounds, kept the JavaScript fallback, and indexed only identical tree canopy vertices. It also preloaded the pedestrian assets but missed a return after the Boat Club view on D3D11. Trial 4 stages the same meshes under the launch lights in the existing restore path. The separate native Metal and iPad view sequences remain intact.

The packed math matched Three across 200 model comparisons. The canopy draws kept the original triangle order, materials, lighting and seasons. In 72 D3D11 comparisons, 119,556,000 RGBA pixels matched. Median time for these two draws alone improved by about 6–8% in road views. These checks do not establish Metal performance.

The diagnostic transform now recognizes the existing link-checked reflection helper. The frame-target check requires the exact HTML module and separate game and Wintergarden responses with verified digests, including builds where both first modules have a main prefix. The release driver is still c722b5810a7693e5ece72ed00b4401e7cde7267a. Strict TypeScript and 352 targeted game tests passed. In the separate tooling suite, 71 checks passed and three Windows symlink fixtures hit EPERM. Keep the original macOS checks enabled.

Before these changes, the paired [High](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52687159013/job/163066569423) and [Ultra](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52687159013/job/163066569422) Metal tests on a4f9b0cb recorded p95 of 150.0 and 133.4 ms. They had five and two intervals above 250 ms respectively. High averaged 92.97 ms per frame, with 20.97 ms across the five recorded CPU phases. The remaining time includes work outside those phases and cannot be assigned to a particular GPU operation.

Windows High and Ultra both passed the local trial 4 rides including GPS, at native preset scale with no diagnostic reduction. The late iPad Ultra ride used the three resident Ultra architecture textures. Safari stopped responding during its second launch. An isolated High retry finished late as well. Physical testing is paused. All tablet numbers remain diagnostic. Use new Metal runs for a decision on the changed revision.

## #466 merged test candidate | December 30, 2026

**Release held.** The first iPad integration at 327f428f could not start a PR check because the release branch had advanced to dafac29b. GPT-6 Codex integrated the published East Jefferson and Serengeti changes into the draft and retained their existing delivery and rendering work. The game keeps the published final-pair rider snapshot API and tests both sets of fixed-step replays. Its render path keeps the early callback reservation and dormant point-light guard described below.

The two Jefferson pedestrian models could first issue skinned draws after motion started on desktop Metal. Prepare both under the existing last covered launch camera, with the same geometry, lights and shadows. Return the actors to their pool with the prior pose bounds and clean up on a failed draw. Prepare vehicle programs once per view. On iPad the added canal views keep their own draw selection. The two exact archived terrain versions remain recoverable from the combined source. No acceptance threshold, original driver, preparation deadline or graphics setting changes.

## #466 paired desktop Metal candidate | December 30, 2026

**Hold release.** GPT-6 Codex prepared the 61-file iPad follow-up against the exact tree of 18c98513. This includes the Cadillac clearance, patrol display, music and shader preparation fixes. The separate One Wheel and bridge worker experiments remain research. Their results below are historical.

On the earlier desktop build, the trace measured a mean 73.2 ms between one callback returning and the next starting. The production game will reserve the following browser frame before the current draw on desktop Apple Metal when WebXR is absent. It uses the original browser clock and still draws each eligible view. A driver-side animation observer is already active during measurement, so the change may have little effect. Physics still runs every fixed step. Like the iPad build, desktop Metal now publishes only the two terminal rider poses needed by interpolation.

On the four-light road shader, skip the point-light loop only when all four unshadowed lights are exactly black and retain their authored range and decay. Even one nonzero channel restores all four original iterations in order. The isolated r185 shader comparison on Windows with ANGLE D3D11 and RTX 3080 matched every RGBA pixel across 192 pairs of 1440 by 900 images. Two other variants changed output and were rejected. Dark-light median GPU times fell on the controlled fixtures. Tail timings varied, and one fixture regressed from 66.944 to 100.992 microseconds at p95. Only the native run can establish the full ride result.

Strict TypeScript passed. The 44-file game suite passed 516 tests. The dedicated lighting and quality checks passed 187 tests. Archived replay and rider tests caught an extra test registration that changed a pinned historical runner. The runner now verifies all 17 additions exactly once and reproduces the same original hash. Negative controls cover missing, duplicate and replaced registrations.

High uses the original, pinned 90-second desktop script. Ultra uses the same script with just the desktop preset changed in a temporary sibling. Both jobs check the actual renderer and settings at both ends. Ultra needs all three resident surface textures. Use p95 at most 50 ms with zero intervals over 250 ms. Keep all graphics flags, resolution policies, lighting, shadows, reflections, foliage and collision checks. The separate diagnostic samples a fence once per 12 browser frames during trusted input, without flushing or waiting for it to signal. A pending fence is evidence of unfinished prior commands at the observation point. It does not identify a particular slow draw or measure presentation.

Archived tests reverse only 35 reviewed edit ranges in seven exact files. Both the updated and preceding files must recover the original archived hashes. The native build and live collision tests use the updated files directly. Results from December 29 below belong to earlier trees.

## #466 desktop Metal on December 29, 2026

**Hold release.** The [original 90-second High test](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52413130751/job/162933029910) ran on macOS 15 with ANGLE Metal reporting an Apple Paravirtual device. The 1440 by 900 test measured **135.2 ms p95** against a 50 ms ceiling. One frame interval exceeded 250 ms. The limit is zero. The driver reported 1,078 frames, 89.58 seconds moving and 933.38 m covered. Median frame time was 83.3 ms and p99 was 183.0 ms. The synthetic GPS regression passed.

The [build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52413130751/job/162928517194) checked out merge `44c1576c` of head `18c98513` and base `64310cae`. It retained all production detail flags and the pinned driver. The test logs counted 3,561 passes and four skips across 15 test summaries. The native job downloaded the same build digest. Earlier attempts 4 and 5 each ended without an assigned macOS runner, with zero executed steps. Only attempt 6 produced the measurements below. This job did not exercise Ultra or the separate iPad candidates.

| MacArthur Bridge gap ending at X, Z | Interval (ms) | Prior render submission CPU (ms) | Prior world update CPU (ms) |
| --- | ---: | ---: | ---: |
| 238.33, 430.48 | 250.3 | 12.1 | 3.2 |
| 229.13, 413.86 | 249.1 | 14.0 | 1.2 |
| 187.70, 339.04 | 230.0 | 86.8 | 9.9 |
| 299.43, 540.84 | 225.4 | 41.5 | 6.7 |

CPU submission p95 was 23.3 ms. World update p95 was 4.7 ms. The five recorded CPU phases in the callback before the longest gap totalled 17.4 ms. These values do not identify the source of the rest of that interval or establish GPU completion. The previous callback at X187.24, Z338.21 contained the largest single submission of 86.8 ms.

The [supplemental bridge trace](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52413130751/job/162939126537) used the same build digest on another macOS 15 runner. It recorded 920 accepted callbacks at 150.0 ms p95 with the extra instrumentation. The average elapsed time inside the callback wrapper was 24.4 ms. The average gap from the preceding callback exit to the next entry was 73.2 ms, about 75% of the combined observed time. No program compile, link or status queries were recorded in the measured ride. The gap covers any browser scheduling, presentation and driver delays. The trace does not separate those causes. No association was available for the longest traced interval. These supplemental readings cannot replace the original acceptance result.

See `metal466Attempt6_20261229` in PERFORMANCE_BASELINE.json for the job identifiers and recorded metrics.

## #466 covered bridge landing views on the M1 iPad | 2026-12-29

**Release held.** Both native presets must reach 50 ms p95 over at least 90 active seconds with zero intervals above 250 ms and welcome within 180 seconds. The iPad results cannot certify desktop Metal.

The preceding supplemental view removed three first-use uploads in the Loop Canal area, but the lily pool stayed out of view. R83 adds two views 120 m and 234 m after the end of the authored bridge, following the bounded launch lane. Both run on the existing covered path after graphics selection. The original approach and garden views, spawn restoration, player input, flight and vehicle paths, render settings, scene contents and deadlines remain intact. No experimental timing hooks are present in the game.

The canal scene's real pre-render filter selected no lilies at the later view even though the distance-only check selected the pool. The earlier view was chosen from the overlap observed with both camera positions and lane limits. The new lane test runs alongside the previous checks. The 44-file suite passed all 516 tests with no skips. Strict TypeScript passed. All 61 source and test files replayed on the pinned merge. Relative to R82, only the tablet warmup plan and its test changed. The build contains 335 files with 311 unchanged non-script, non-HTML assets.

| Requested | Welcome or failure (s) | Active (s) | Median (ms) | p95 (ms) | Max (ms) | Over 250 ms | Submit p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 207.677 | 91.237 | 58 | 91 | 182 | 0 | 36 |
| Ultra | 121.417 failed | - | - | - | - | - | - |
| Ultra | 204.553 | 91.06 | 72 | 107 | 209 | 0 | 46 |

The High ride covered 1,243 m at 2388 by 1480. Its two added views took 142 ms and 374 ms after welcome with no additional shader programs in either view. All 12 gaps over 100 ms were available in the report. None ended within one metre of the four prior Z coordinates 858.459, 929.205, 963.361 or 970.025. The same windows in the preceding High playback diagnostic contained 183, 185, 177 and 177 ms gaps. Different runs have different observer loads and thermal histories. Absence in a window means no recorded interval over 100 ms there. It does not mean a 50 ms pass.

The High ride still had a 154 ms interval near Z8, 120 ms near Z974 and 172 ms near Z1040. The longest interval was 182 ms near spawn and 1,325 of 1,437 intervals exceeded 50 ms. World update p95 was 10 ms. Submission and world timing are CPU wall clocks. They cannot measure completion of the corresponding GPU work. The first Ultra request failed at 121.417 seconds during tablet shader submission in Automatic before preset selection or either new view. The test retained the failed launch.

Ultra retried on the same build and covered 1,088 m at 2388 by 1480 with concrete, limestone and brick resident. Its two added views took 187 ms and 460 ms with no new programs. All 1,177 frame intervals exceeded 50 ms. The recorder retained 100 out of 137 intervals over 100 ms. The retained entries end before the four targeted windows, and the shorter ride does not establish traversal of all four. No claim of Ultra clearance at those locations is supported. The Ultra maximum was 209 ms at Jefferson X4.466/Z8.066. World update p95 was 12 ms.

Both attempted presets kept scale 1, pixel ratio 2, 60 FPS cap and the original graphics quality. Both completed rides missed the 180-second welcome deadline and are diagnostic only. R83 records timing with the ordinary game entry and without extra audio or WebGL observers. R82 provided the separate active playback check. Different test order, device load, battery level and ride distance prevent attributing the whole-route p95 change to the added preparation. No desktop Metal qualification or release.

See the bridgeLandingM120261229 entry in PERFORMANCE_BASELINE.json for the build hashes, observed intervals and sample counts.

## #466 Cadillac clearance and Safari callback timing on the M1 iPad | 2026-12-29

**Release held.** Both native presets must reach 50 ms p95 over 90 active seconds, with zero intervals above 250 ms and welcome within 180 seconds. The physical iPad checks do not certify desktop Metal. The latest native desktop job on the PR head was cancelled.

### Uninstrumented game with its built-in ride recorder

All completed rides used the One Wheel route, trusted forward input, 60 FPS cap and a 2388 × 1480 buffer at scale 1. The shared High environment is intentional in WorldQuality. Ultra also requires its own active flag and three resident architecture textures. The recorder checked the build marker at both ends. A failed launch has no ride. A late welcome makes the ride diagnostic only.

| Build | Requested | Welcome or failure (s) | Active (s) | Median (ms) | p95 (ms) | Max (ms) | Over 250 ms | Submission p95 (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| R79 | High | 166.803 failed | — | — | — | — | — | — |
| R79 | High | 226.979 | 91.062 | 95 | 136 | 275 | 1 | 59 |
| R79 | Ultra | 133.883 failed | — | — | — | — | — | — |
| R80 | Ultra | 216.831 | 91.112 | 99 | 144 | 324 | 1 | 62 |
| R80 | High | 93.202 failed | — | — | — | — | — | — |
| R80 | High | 230.912 | 91.016 | 96 | 139 | 288 | 1 | 61 |

The first R79 attempt exhausted the shared 90-second graphics preparation deadline during river capture. R79 Ultra and the first R80 High attempt lost the WebGL context during rider shadow preparation in Automatic, before preset selection. R80 ran Ultra first in separate Safari sessions. All launch failures are retained. The tests did not establish whether device temperature, GPU memory or compiler state caused the timing variation.

### Trunk timing in separate High diagnostics

The traffic Cadillac moved its trunk while the driver was hundreds of metres away. Every recorded opening and closing used 168 sample points. The timing hooks measure synchronous game work and pair that callback with the interval to the following one. These extra builds intentionally fail the standard build marker check. The changes to the recorder and graphics probes are absent from the field builds.

| Build | Action | Rider X | Rider Z | Sweep (ms) | Toggle (ms) | World (ms) | Following interval (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| R78 | Open | 89.743 | 162.097 | 40 | 75 | 81 | 129 |
| R78 | Close | 226.209 | 408.587 | 41 | 41 | 44 | 113 |
| R79 | Open | 68.536 | 123.793 | 51 | 51 | 58 | 119 |
| R79 | Close | 176.726 | 319.209 | 52 | 52 | 57 | 118 |
| R80 | Open | 44.314 | 80.041 | 19 | 19 | 34 | 132 |
| R80 | Close | 122.559 | 221.371 | 16 | 17 | 24 | 102 |

R78's two largest world updates coincided with the two toggles. The R79 opening near Jefferson took 51 ms in a 119 ms interval. The 104 ms MacArthur interval near X308/Z556 had no toggle, 4 ms of traffic, 39 ms of submission and 51 ms from the end observer to the next callback. That gap includes any remaining application work, browser scheduling and possible GPU delay. It does not identify GPU completion. Both recordings contain long intervals away from the toggles. The built-in recorder lists at most 100 slow frames, so an absent coordinate in a long run cannot establish a pass.

R79 uses the covered launch to prepare the existing Cadillac body indices and exercise clearance only for an already requested actor. The parking decision and live checks remain in place. R80 also proves whether the current obstacles can reach a four-metre half-extent around the parked car. Every point still checks height. Every padded point or short segment outside the proof uses the normal queries. The ordinary ray test also handles lengths at or above its first land sample of 0.2 m. The proof is discarded at the end of that one synchronous motion. Populated cells, changed scenery and custom terrain methods retain live checks.

### Verification

Strict TypeScript and 431 tests passed, including all 121 focused tests. The geometry replay compared 1,800 panel movements at 200 positions, including 600 partial motions and 636 blocked results. It also checked 61,600 point and short-ray results. All matched. The Windows CPU replay used the actual silver Cadillac model and bay with mapped lamps, trees and rocks. In forward then reverse order, warm sweep medians were 3.548 and 3.655 ms on R78, 2.060 and 2.177 ms on R79, and 0.393 and 0.394 ms on R80. Windows timings do not predict a physical iPad frame budget.

The R78 rebuild matched all 335 asset hashes. The R80 patch applied to the pinned merge and reproduced all 59 source and test files. The build preserved all non-script and non-HTML asset hashes. The test harness restored missing local fixtures, including the uncompressed landmark model verified against the parent Git tree. Test assertions, gameplay, collision sampling, native output, lighting, detail and shader deadlines remain intact.


### Remaining stalls and submission study

All 887 High and all 865 Ultra R80 field intervals exceeded 50 ms. Both slowest intervals ended at X4.466/Z8.066 on Jefferson. The respective world-update maxima fell to 32 and 28 ms. The large early interval in the separate R80 High probe was 290 ms, with 210 ms after the callback's end observer. Its first timer reading was 190 ms after the observer, including fence insertion. A zero-timeout poll was still pending at that reading. A fence observes earlier GPU work, not the cause of a delayed browser task.

In the same supplemental ride, both trunk checks used the new footprint proof. Opening and closing together consumed 36 ms, down from 116 ms in the first R78 diagnostic. The two R80 actions occurred before the bridge window. Neither action coincided with the worst intervals in the X66/Z119 or X308/Z556 windows. The code never removes distant actors or disables the trunk.

Between Z280 and Z680 an independent probe permitted identical repeats of the 400-byte batch index texture for an 83-part mapped facility batch. Six groups of four 19-frame blocks alternated native and repeat conditions in ABBA order. All 456 frames were aligned to the following callback. Controls issued eight color uploads and measured 130 ms p95. The repeat condition issued 228 and measured 131 ms. Post-observer gaps were 61 ms p95 in both groups. This does not support adding redundant uploads. No probe operates in the normal game.

### Music checks

The private test page scoped its audio overrides to the test document. It used the unmodified R80 entry for the two full soundtrack-off rides. Neither requested a soundtrack file, and both retained the native drawing buffer and original non-music settings. High measured 90 ms p95 and a 188 ms Jefferson stall at X4.466/Z8.066. Ultra measured 104 ms p95 and a 208 ms stall at the same position. The welcome times were 204.617 and 188.602 seconds respectively. Neither ride passed. Test order, temperature and warmup differed between these and earlier rides. Cross-run differences do not establish a music penalty.

For comparisons within a single diagnostic, the game used its existing music switch from second 6 through second 86. Twenty four-second blocks alternate in groups of ABBA and BAAB. Playback advances only count with an unpaused and unmuted element, available data and a running audio output. Pause samples require no media clock advancement. The steady analysis excludes the first 500 ms of each block and intervals crossing block boundaries. The recorded evidence also includes all transitions and counts. No device output volume was changed.

| Mode | Verified playing frames | Playing p95 (ms) | Verified paused frames | Paused p95 (ms) | Actual switches | Longest switch interval (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 427 | 105 | 439 | 107 | 14 | 128 |
| Ultra | 444 | 102 | 464 | 99 | 14 | 119 |

The High comparison had 14 switch intervals and seven resumptions. The median time from a resume action to the playing event was 10 ms. Both queued microtasks completed within 1 ms of the observer at Z7.586, while the next timer task took 145 ms. No probe fence was inserted in this ride. Exact attribution of that delay remains open.

In the High comparison the player's first local track received an ended event within 470 ms of forward input. The second started within 722 ms. The first file reports 192.88 seconds in ffprobe. Four isolated three-second iPad starts used the same player and verified MP3 assets, two with the ordinary audio connection order and two connected first. All four stayed on track 01. None produced a media error or an ended event. The isolated helper had two unclassified HTTP 404 responses. Its four two-byte probes and four full track responses succeeded. The R80 uninstrumented High server also recorded an interrupted track 01 range and two completed responses for that track. The tests confirm media state, not speaker output or continuous playback through an entire song.

The separate audio, buffering, gesture, vehicle sound and radio suites passed all 79 tests after restoring the verified station fixture. No test media or audio instrumentation is included in the game changes.

### iPad track recovery

The R80 Ultra comparison caught a native end event before the game handled it. Track 01 reported 192.914 seconds and entered playback 412 ms after forward input. At 421 ms the media reported an end with both duration and position zero, despite 17.685 seconds of buffered content. In the two music-off rides the early Jefferson gap still appeared without any music request. In the alternating Ultra ride the timer queued at Z7.586 ran 117 ms after both microtasks returned. No consistent playback penalty of the size needed to explain the missed budget appeared in either comparison.

R81 changes only the music player and its tests relative to R80. A track with a positive catalog duration gets one reload if the active player receives an end signal with ended true, duration zero and position zero. A second zero end stops automatic recovery, with the existing manual retry and next controls available. Normal completion advances as before. Pauses and disposal invalidate pending play promises. Three regression tests failed on the original player and passed after the change. All 82 audio tests passed, and the combined suite passed 513 tests with no skips. Strict TypeScript passed. The combined patch replayed all 61 game and test changes against the pinned merge. No audio assets were changed.

An additional Ultra run with a faulty test page is excluded from playback and performance comparisons. The observer referenced an uninitialized collection before calling the native player. It logged no music requests. The corrected observer restores the same local media tracking used by the alternating tests and forwards playback even if tracking fails. A local mock checked native play forwarding and collection of the final media clock.

The iPad also ran four isolated three-second player tests through the game audio bus. Two were ordinary starts. Two deliberately injected a synthetic zero-duration end into the real media element after playback began. Both injections produced a second playing event on track 01 and advanced more than 1.9 seconds after recovery. All six media probes and six full range responses succeeded. The test page also logged two unidentified HTTP 404 responses. A separate local mock confirmed that a manual retry can request playback after two failed starts. The single automatic reload allowance remains exhausted until the user changes tracks. Those tests have no 3D workload.

### Repeated route gaps

The two rides with no soundtrack requests and the two alternating music diagnostics also reached repeated gaps later on the route. Their positions are measured at the callback after the gap. The peaks below are the largest recorded intervals within one metre of the Z values 8.066, 858.459 and 929.205 m respectively. Repetition at the same place warrants checking the prior frame's draw and upload work. It cannot identify the cause.

| R80 preset | Test | Z8 (ms) | Z858 (ms) | Z929 (ms) |
| --- | --- | ---: | ---: | ---: |
| High | off | 188 | 193 | 164 |
| High | mixed | 231 | 237 | 209 |
| Ultra | off | 208 | 201 | 198 |
| Ultra | mixed | 188 | 209 | 195 |

In the retained R78 High upload trace, the calls before the intervals at Z858.46, Z929.21 and Z970.03 allocated 58,480, 14,808 and 24,600 buffer bytes respectively. The first signature matches a distant fragrant water lily with 1,302 vertices and 80 instance slots. Running the game's fish geometry and actual school plan reproduced both remaining signatures on the distant yellow perch (144 slots) and emerald shiner (288). The larger 267,360-byte allocation at Z962.53 also included a geometry signature matching the distant belted kingfisher. None of these callbacks linked a shader. The earlier Z8 stall in that trace had no buffer allocation. A separate offline test of a covered view 234 m beyond the bridge end selected both fish species and distant lilies at each lane limit and the original offset, in both first- and third-person camera positions. Pool selection alone does not demonstrate real upload timing.

### R81 physical playback retest

The private test page observed native media events and the built-in ride recorder. These runs are diagnostic only. The game entry, native rendering settings and frame limits were unchanged. The final media time comes from the player clock on key release.

| Preset | Welcome or failure (s) | Active (s) | p95 (ms) | Max (ms) | Over 250 ms | Final track | Media time (s) |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Ultra | 162.116 failed | - | - | - | - | - | - |
| High | 159.046 failed | - | - | - | - | - | - |
| High | 183.555 | 91.059 | 101 | 188 | 0 | track-02.mp3 | 90.005 |

The first Ultra and High launches exhausted the shared 90-second preparation budget during river optics, before the ride began. The first valid High recording then caught a skip even though both clock readings rounded to zero milliseconds. Its played range was 0.000074375 seconds and Safari reported the end at 459 ms. The next song ran to 90 seconds. An interrupted transfer for track 01 was recorded. The order of cause and effect between the interrupted transfer and the premature end is unresolved.

### R82 sub-millisecond recovery

The held version accepts only a native ended state, two nonnegative clocks each strictly below one millisecond and a catalog duration of at least a second. The cap stays at one automatic reload per track selection. Measurements now retain fractional seconds. A regression reproducing 74.375 microseconds advanced to the next track on R81 and stayed on the selected track on R82. The new boundary test protects longer and invalid readings. The 44-file suite passed all 515 tests with no skips, including both new tests. Strict TypeScript reported zero errors across 948 project files. All 61 changed source and test files replayed on the pinned base, and all non-script, non-HTML assets remained byte-identical.

### R82 physical playback retest

The private test page observed native media events and the built-in ride recorder. These runs are diagnostic only. The game entry, native rendering settings and frame limits were unchanged. The final media time comes from the player clock on key release.

| Preset | Welcome or failure (s) | Active (s) | p95 (ms) | Max (ms) | Over 250 ms | Final track | Media time (s) |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| High | 181.744 | 91.218 | 95 | 195 | 0 | track-01.mp3 | 90.016 |
| Ultra | 191.087 | 91.194 | 91 | 192 | 0 | track-01.mp3 | 89.943 |

Both iPad rides caught a real premature end. High reported a duration and position of 70 microseconds and returned to playing the same track in 327 ms. Ultra reported 68.708 microseconds and returned in 340 ms. The first track remained selected and the audio clock advanced to about 90 seconds with a running audio context in both cases. The High server recorded one interrupted response for the first track, followed by a completed reload. Ultra also requested the same track twice. This verifies recovery on both presets for the observed ride lengths. It does not confirm speaker output or a complete song transition.

**Hold #466.** The music retry worked and the measured trunk checks were shorter. Both native graphics settings missed the welcome and p95 requirements. Neither exceeded 250 ms during the latest two playback rides. The clean R80 rides still had one such interval each. The four alternating playback conditions missed the budget by similar margins. Turning music off is unsupported as a frame-time fix.

### Separate camera experiment

A test build added one private covered camera 234 m beyond the end of the bridge. The normal rider view and the game clock were left alone. This was a separate High diagnostic with buffer allocation and draw observers. The supplemental camera is absent from R82. Seven offline checks passed for that proposed view. Markers and timing instrumentation disqualify the experiment for certification.

The welcome screen took 187.537 seconds. The added camera then took 419 ms. The 91.640-second High ride recorded 92 ms p95 and a maximum of 216 ms with no interval above 250 ms. Three locations showed lower peaks and zero new buffer allocation in a one-metre Z window. The numbers compare different rides and include monitoring overhead. They do not imply a comparable change to the full ride.

| Approximate Z | Previous High interval (ms) | Probe interval (ms) | Buffer bytes on preceding probe callback |
| ---: | ---: | ---: | ---: |
| 8 | 185 | 172 | 0 |
| 858 | 183 | 179 | 58,480 |
| 929 | 185 | 59 | 0 |
| 963 | 177 | 58 | 0 |
| 970 | 177 | 57 | 0 |

The fish, kingfisher and timber perches drew in preparation. The fragrant water lilies were within range of the added camera but outside its forward view. Their first allocation remained at Z857.35. A subsequent offline render-selection check using the actual canal scene hook reproduced this difference. A different 17,520-byte upload at Z1040.27 preceded a 173 ms gap. No buffer upload occurred in the callback immediately preceding the Jefferson gap. In the two R82 music rides, 1,307 of 1,348 High and 1,322 of 1,403 Ultra intervals exceeded 50 ms. Reducing isolated gaps cannot bring that distribution inside the frame budget.

See the bridgePanelM120261229 entry in PERFORMANCE_BASELINE.json for timings, probe hashes, launch failures and sample counts.

## #466 Jefferson and MacArthur approach tests on the M1 iPad | 2026-12-29

**Release held.** Neither revision met the 50 ms p95 limit. R78 had no intervals over 250 ms and missed the 180-second welcome limit on both presets. The launch and frame limits, graphics controls, simulation, route and input duration are unchanged. These physical Safari checks do not certify desktop Metal. The last native desktop job for this head was cancelled.

### Full route without supplemental hooks

The iPad13,4 ran at 2388 × 1480 and 60 FPS cap with trusted forward input, adaptive scale 1 and the requested preset throughout. Ultra retained all three resident architecture textures. The in-game profiler confirmed the build marker at both ends of each ride. Each row covers more than 90 active seconds. An asterisk marks a late start and makes that ride diagnostic only.

| Revision | Preset | Welcome (s) | Distance (m) | Median (ms) | p95 (ms) | Max (ms) | Over 250 ms | Jefferson (ms) | MacArthur (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| R77 | Ultra | 177.633 | 1243 | 58 | 90 | 201 | 0 | — | — |
| R77 | High | 212.551* | 1243 | 61 | 92 | 200 | 0 | — | — |
| R78 | High | 229.119* | 1175 | 66 | 100 | 222 | 0 | 205, 111 | 104 |
| R78 | Ultra | 228.308* | 1221 | 64 | 96 | 223 | 0 | 203 | — |

The final two columns list only gaps **above 100 ms** ending within ±4 m X and ±7 m Z of X66/Z119 and X308/Z556. A dash means no such recorded gap. Each ride had fewer than 100 slow intervals, so the recorder did not truncate that list. Gaps end at callback entry. The work in the previous callback is the relevant comparison.

R74 previously measured 82 ms p95 on both presets with 157 ms peaks. Runs differed in start order, elapsed time, observed battery level, route distance and startup cost. Device temperature and compiler cache state were not controlled. No overall speedup is demonstrated. On R78, 1,266 of 1,269 High intervals and 1,303 of 1,317 Ultra intervals exceeded 50 ms. Fixing a handful of large gaps cannot meet the p95 goal.

### Evidence and changes

A supplemental High trace of R74 found the first Jefferson blackbird draw at X65.45/Z118.21. The 385,296 bytes submitted to bufferData match the four geometry attributes and both instance buffers. The callback took 32 ms, then 95 ms passed before the next callback. No shader linked there. At X309.57/Z559.16 the Sunset Point garden appeared. Triangles rose from 1,336,447 to 2,357,585 and bufferData totaled 4,957,784 bytes. This transition followed the original X308 report and cannot explain an earlier gap by itself.

The same trace recorded 370 ms after X267.40/Z482.99 and 144 ms two callbacks later. The new buffer totals of 3,072 and 6,816 bytes match the actual Jetson rotor blur and motor haze. A replay of the observed time steps on the aircraft model reproduced both effects in that order. The trace measures CPU submission and callback timing. It does not measure the exact GPU completion time.

R77 added two covered preparation views after quality selection and exposed the dormant motor draws only during covered patrol preparation. Its expanded suite found a changed function signature. R78 restores the existing interface, explicitly prelinks the haze shader, and calculates pilot bounds using double-precision bone products once per mesh query. First live bounds still use the real flight pose. The wider preparation camera is private and restores its field of view. The measured garden position depends on the current start lane.

The two additional views on R78 took 0.173 and 1.735 seconds on High, 0.178 and 1.821 seconds on Ultra, after the welcome screen. Before that screen the X399/Z708 preparation alone added 101 programs. The private file server logged one interrupted audio response for track-01.mp3 and three completed responses for that file. No HTTP 4xx or 5xx was recorded. Playback continuity was not independently established.

### Checks

The local R74 rebuild matched all 335 original asset hashes. The R78 source patch applied cleanly to the pinned test snapshot. Both candidate builds preserved all non-JavaScript media hashes. Strict TypeScript and 342 targeted tests passed on R78 with zero skipped. The pilot tests covered 122 skinned meshes in 18 poses, with 2,196 exact bounding sphere and frustum comparisons. A separate 166-frame CPU replay of the Jetson model preserved rotor matrices, motor data and visibility for normal and reduced motion. These checks do not constitute a whole-game pixel comparison.

### Follow-up trace and remaining risk

The first R78 observer run stopped during tablet shader submission at 125.5 seconds. On retry, WebGL observers attached at trusted forward input. The welcome screen took 221.6 seconds. High completed the diagnostic at 100 ms p95 with a 210 ms maximum. Both station traces use separate, instrumented scripts with a custom marker that fails the normal build identity check. They are supplemental only. The clean route runs used the original identity checks and no observer overlay.

The retry recorded the blackbird, maple leaves, rotor blur and motor haze drawing during preparation. At the first live blackbird draw the observer recorded zero new bufferData bytes. At the first live garden draw it recorded 1,038,048 bytes. Across X309–313, bufferData totaled 1,083,168 bytes compared with 6,196,600 in the original diagnostic. The two runs had different frame rates and camera samples. The autonomous aircraft never became visible during the retry, so the live rotor activation spike still needs an on-device comparison.

The latest 210 ms interval began after the callback at X62.09/Z112.15. The callback itself took 184 ms including 138 ms of world and activity work. No new buffers or shader links were recorded in that callback. An earlier trace showed the same pattern at a different location. The two largest world updates in each trace occurred about 13 and 29 seconds after forward input, roughly 16.2 seconds apart. The repeated timing points to another cause alongside location-based uploads.

A CPU replay of roadFlow on the shipped map with ParkTerrain placed the ambient Cadillac in its bay at 13.1 simulation seconds. Its opening and departing thresholds are 0.9 and 17 seconds after parking, 16.1 seconds apart. An independent CPU replay using the silver car model measured 19.48 ms for its first trunk opening sweep and 8.43 ms for closing on Windows. This is a timing hypothesis. The iPad trace did not measure that function directly, the replay clocks have different origins and neither result establishes the cause. Preserve all clearance checks. The trace also had 240 gaps of 34 ms or longer outside the recorded callbacks. The underlying GPU and Safari work remains unresolved.

See `bridgeStationM120261229` in PERFORMANCE_BASELINE.json for the build and report hashes, startup stages, frame measurements, failed checks and observation limits.

## #466 full One Wheel renderer in an iPad worker | 2026-12-29

**Release held.** GPT-6 Codex tested a dedicated Safari worker against the original R74 game bundle. Both full route presets must meet 50 ms p95, zero frames above 250 ms and the original 180 second welcome limit. Native desktop Metal job 162258673914 remains cancelled. The test adapter lives outside production in `scripts/onewheel-worker-study`.

### Matched game files and physical results

The prior uninstrumented R74 runs measured 82 ms p95 each and 157 ms maximum. Median intervals were 53 ms High and 52 ms Ultra. The worker owns the live Three renderer, simulation, scene, camera, WebGL 2 context and both map canvases. The page sends input, decodes images and updates selected HUD fields. All 335 game files were checked against the R74 manifest. This is the original full world with One Wheel physics, lighting, traffic and Detroit River rendering. The HUD and media interfaces are experimental.

The first two rows use the initial worker mirror. The last two use only the DOM lookup cache, in reverse order. Welcome and duration are seconds, distance is metres and times in the final six columns are milliseconds except the count of intervals above 250. Input measures page callback to worker receipt, excluding display latency.

| Preset | Welcome | Duration | Distance | Frames | Median | p95 | Maximum | Above 250 | Submission p95 | Input p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 175.396 | 91.10 | 1243.0 | 1569 | 58 | 80 | 184 | 0 | 42 | 58 |
| Ultra | 180.170 | 91.12 | 1108.5 | 1213 | 78 | 102 | 235 | 0 | 56 | 80 |
| Ultra | 193.933 | 91.21 | 962.1 | 1050 | 89 | 118 | 408 | 2 | 64 | 88 |
| High | 213.626 | 91.06 | 945.4 | 1030 | 90 | 119 | 283 | 1 | 64 | 87 |

All four runs kept the iPad13,4 in landscape at 2388 × 1480, native scale, automatic antialiasing, enabled shadows, 60 FPS cap and no diagnostic quality reduction. Both Ultra captures kept concrete, limestone and brick resident. The game reported unchanged capture settings, continuous foreground input, no dropped recorder samples and a MacArthur Bridge crossing. Each ride retained the original in-game manual recorder. The actual key events on the page were trusted. The worker received separate forwarded events. The verification checked both sets of counts and durations.

### What the timings show

The first High worker test recorded 80 ms p95, but its median rose to 58 ms from 53. Its five CPU measurements averaged 50.40 ms in total compared with 35.60 ms in the earlier field run. The remaining mean interval fell from 20.25 to 7.66 ms. Ultra recorded 102 ms p95 and a 78 ms median. Its CPU timers averaged 66.10 ms compared with 35.13 ms, with the remaining interval falling from 20.43 to 9.02 ms. Those residuals include scheduling and any unmeasured work. They are not GPU timings.


The cached mirror reuses results for selected document queries until membership changes. Eight alternating Windows measurements of 160 rounds of seven lookups each recorded matching hits and median totals of 68.26 ms without and 7.82 ms with the cache. This small test did not predict the outcome in the game. The cached Ultra run spent 408 ms on a frame interval at the Jefferson approach near X66/Z119 and 313 ms on the bridge near X309/Z557. High recorded a 283 ms interval on the bridge near X307/Z555. The two bridge stalls occurred within four metres of each other. The diagnostics measured 42 and 52 ms CPU submission times in the reporting callbacks. These times alone cannot account for the preceding intervals. Target X308/Z556 for further profiling. The recorder observed the crossing on both cached rides, but Ultra covered 962.1 m and High 945.4 m, short of the study's separate 1,000 m distance comparison. Their scenery exposure differed from the earlier rides. Each configuration ran once per preset. Neither thermal state nor shader cache state was controlled. Do not attribute the difference solely to the selector cache.

### Texture and compatibility verification

The original worker-side image conversion changed 1,341,441 pixels across foliage and sand. The corrected page uses native image decoding and passes RGBA data to the worker during asset loading. Two corrected physical texture tests each matched the native reference across 9,874,086 pixel positions on 13 samples from 12 real files, including the full mip chains. The two independent native references also matched. Each test read 29,622,258 pixels in total. No resolution, shader, texture, shadow or reflection setting was reduced. These checks cover a sample of texture uploads, not final-frame parity.

Initial attempts exposed page-only audio construction, a screen orientation listener, missing pinned image URLs and menu animation calls. These incomplete attempts are excluded from frame comparisons. The diagnostic now forwards these operations to the page and checks missing images, context health and preset state. Eight offline interface and graphics checks passed before the cache test. Query invalidation and map checks also passed. Ten corrupted input controls were rejected.

This experiment is isolated from the live entry. The page mirrors selected HUD values and maps and owns HTML media elements. Full Web Audio, menus, accessibility, touch and other vehicle behavior have not been qualified. Bridge rendering still needs less CPU submission work, and the full display path requires independent verification. Do not deploy or merge on this evidence. See `oneWheelWorkerM120261229` in PERFORMANCE_BASELINE.json for hashes, failed checks, counts and timings.

## #466 M1 Safari worker rendering and sampled full rides | 2026-12-29

**Release held.** The R74 game measured 82 ms p95 on High and Ultra in the latest observer-free pair. The limit is 50 ms with zero intervals over 250 ms. This study changes no gameplay, settings, quality options or release gates. Native desktop Metal certification remains outstanding.

### Bridge comparison

The M1 iPad rendered the same 2388 × 1480 scene on the page and in a dedicated worker. The worker owned its WebGL 2 context, model, shaders and shadows. Timed moving draws sent just a camera position. The table gives p95 milliseconds between consecutive starts and consecutive CPU receipts, including callbacks that found the worker busy.

| Additional simulated CPU work | Preset | Page starts | Worker starts | Page receipts | Worker receipts |
| --- | --- | ---: | ---: | ---: | ---: |
| None | High | 14 | 17 | 15 | 12 |
| None | Ultra | 14 | 17 | 15 | 13 |
| 10 ms | High | 25 | 12 | 25 | 12 |
| 10 ms | Ultra | 25 | 12 | 25 | 12 |

Each condition pooled 190 intervals within two ordered blocks. The worker helped when CPU tasks could run concurrently. Without extra work it delayed p95 starts, with 33 busy callbacks on High and 38 on Ultra. Receipts measure the return to the page. GPU fences ran at block boundaries only. This leaves display latency unmeasured.

The test used the landmark model, deck, landing, all seven embedded images and refreshed shadows at 1536 or 2048. It excluded the full sky, river, rider, traffic, HUD and additional Ultra textures. Draw and triangle counts matched at every moving index. Before and after timing, the two renderers matched across 56,547,840 pixels at three distinct poses with one repeated. The four-pose command replay also matched. Its 9 ms p95 starts exclude live command encoding. The complete comparison covered 2,304 timed frames. See `scripts/bridge-worker-study` for the reproducible checks.

### Full-game transport diagnostic

The additional rides ran the same R74 build with 335 files verified. All drawing stayed on the page. Every 19 to 25 callbacks a recorder tried sending one WebGL packet to a worker for validation. The table reports the instrumented frame intervals and the successful packets. Packet bytes include array inputs only. Reply latency includes scheduling on both threads. All times are milliseconds except welcome and ride duration.

| Tier | Welcome, s | Ride, s | p95 | Peak | Over 250 | Valid packets | Median calls | p95 bytes | p95 send | p95 reply |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Ultra | 173.493 | 91.14 | 84 | 191 | 0 | 70/75 | 4,420.0 | 2,450,392 | 3 | 40 |
| High | 207.474 | 91.33 | 96 | 212 | 0 | 58/63 | 4,461.5 | 1,688,872 | 3 | 10 |

High missed the original 180-second startup deadline. Island lighting, river reflections and rider shadows took 45.807, 34.157 and 56.287 seconds on High versus 30.388, 23.700 and 46.715 seconds on Ultra. These three phases account for 35.448 seconds of difference before packet sampling began. The diagnostic cannot establish why the phases varied.

Of 138 attempts, 128 packets passed structure and array checks. Five on each tier failed capture. The failures include buffer, program and vertex-array creation, vertex-array deletion and ImageData. They all executed natively. The High sample at 11.070 seconds included program creation during play. A 57 ms observed callback cannot identify the time spent compiling. No native draw was replaced. Reply delays are neither pure transfer time nor GPU measurements.

### Shader preparation follow-up

In both the R74 field pair and the two packet diagnostics the covered X399/Z708 bridge view prepared 372 objects. Its program inventory grew by 101 each time. Prelinking took 0.815 seconds on High and 0.776 on Ultra in the earlier pair. In the packet diagnostic it took 18.935 and 12.867 seconds respectively, before packet recording. The source files match. The reports do not establish driver cache state, contention or thermal conditions.

A separate High run observed existing WebGL shader calls without installing the packet recorder. The welcome screen appeared at 179.904 seconds. The same 372-object view added 102 programs and spent 21.272 seconds prelinking. The 180-second gate stayed unchanged. The instrumented ride lasted 91.272 seconds. All 1,178 recorded frame intervals exceeded 50 ms, with a median of 72 ms, p95 of 106 ms, maximum of 244 ms and zero intervals over 250 ms. Median CPU time in render submission was 38 ms and p95 was 46 ms. This capture includes observer overhead.

The ride created five programs. Two were depth variants, one with a double-sided map and one instanced. Three were shader materials, including EquirectangularToCubeUV and PMREMGGXConvolution. None appeared at precisely the time of the earlier packet rejection. Across those five programs the measured synchronous calls totaled 17 ms. The largest individual info-log query took 5 ms. This cannot explain the sustained frame deficit on its own. The probe omits GPU execution and any deferred work outside those calls.

There were 40,719 parallel completion checks and 39,970 returned pending. The programs created during rider shadow preparation had 67 info-log queries totaling 2.026 seconds, with one at 1.238 seconds. Calls on existing handles stay in their original creation group. The group totals are not wall times for the whole phase. Preserve compile and link verification. The evidence favors investigating queue readiness and avoiding synchronous first access to unfinished programs during setup.

Use a worker-owned scene with small state messages for further testing. Copying observed WebGL calls has incomplete coverage and requires moving thousands of operations per packet. Check the original settings, all passes, image parity, startup, input and end-to-end ride timings before changing the game. Desktop Metal job 162258673914 was cancelled without a runner.

GPT-6 Codex checked 862 poses and shadow transforms per tier on Windows. Three recorder tests and a shader observer test passed. The portable analyzer reproduced the measured intervals and rejected three negative controls. The rebuilt probe matches the running code apart from bundler path comments, and the live sampler matches byte for byte. See `bridgeWorkerM120261229` in PERFORMANCE_BASELINE.json for input hashes, stage timings and counts.

## #466 native M1 bridge trials and patrol display uploads | 2026-12-29

**Release held.** The final field rides both measured 82 ms p95 against a 50 ms ceiling. Each peaked at 157 ms and had zero intervals above 250 ms. Only the frame budget failed on the final pair. Changing the patrol display reduced a small submission cost. There was no overall p95 improvement over R71.

The paired iPad13,4 ran Safari at native 2388 × 1480, with scale 1, a 60 FPS cap and all graphics options retained. The game implements Ultra using the High environment with Ultra active. Its architecture textures were resident. Each test used trusted forward input for at least 90 seconds, crossed MacArthur Bridge and recorded roughly 1,243 metres. The welcome limit remained 180 seconds. The two presets ran sequentially, Ultra first, with no extra GL observers in the field measurements. The results include every accepted frame, including the approach and stationary time after the collision.

| Build | Preset | Welcome, s | Recorded, s | Median, ms | p95, ms | Max, ms | Over 250 ms | Submission p95, ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| R71 | Ultra | 89.060 | 91.24 | 53 | 82 | 232 | 0 | 29 |
| R71 | High | 88.020 | 91.23 | 52 | 82 | 186 | 0 | 29 |
| R72 | Ultra | 158.313 | 91.47 | 52 | 82 | 257 | 1 | 28 |
| R72 | High | 90.293 | 91.13 | 56 | 87 | 185 | 0 | 34 |
| R73 | Ultra | 91.124 | 92.21 | 52 | 82 | 143 | 0 | 29 |
| R73 | High | 89.181 | 91.20 | 55 | 86 | 218 | 0 | 41 |
| R74 | Ultra | 89.142 | 91.00 | 52 | 82 | 157 | 0 | 29 |
| R74 | High | 88.527 | 91.03 | 53 | 82 | 157 | 0 | 29 |

The first R72 launch spent 22.741 seconds preparing lighting, 22.854 on river reflections and 40.249 on rider shadows. The next launch used 3.440, 2.227 and 11.551 seconds. The first launch's three phases account for 68.690 seconds of the 69.253 second increase compared with R71 Ultra. The reports contain no direct evidence of cache misses. R72 Ultra also recorded a 257 ms interval at X203/Z367. R74 peaked at X237/Z428 on Ultra and X240/Z434 on High. The submission readings of 27 and 25 ms describe the current callback, while the frame interval ends at its start. They cannot explain the earlier delay or establish when the GPU or compositor finished.

### Candidate changes

* R72 keeps the original vegetation order and cutoffs while looking up nearby plant slots. The Windows comparison covered 655 positions and 17,729 draw slots. Only newly merged rigid leaves with fixed local transforms reuse their local matrix. In a separate Jetson replay 23 leaves avoided 2,760 compositions over 120 traversals while their world transforms matched.
* R72 also extends the earlier verified-link optimization to the station shader path. The explicit link check and error handling stay in place. The short synchronous scope can suppress advisory warnings from successful shaders. Custom reporters, failure diagnostics and deadlines remain intact.
* R73 packs the two ground-cell indices into one integer when both fit signed 16 bits. Coordinates outside that range use a separate key. No samples persist across poses. The five-rig comparison matched all 1,240 poses, 1,860,012 sampled vertices and 16,718 terrain requests. In 17 alternating Windows rounds, whole settled-pose CPU time fell from 1.480 to 1.369 ms and moving fall or recovery time fell from 1.558 to 1.455 ms. Those are local CPU tests.
* R74 snapshots only changed traffic Mach-E display pixels on iPad. It reuses the texture, preserves the original 512 × 256 canvas, and permanently reverts to the canvas for an individual display if a read fails. Player cabins keep their original path. A different trial with willReadFrequently changed 107,670 of 2,621,440 source and uploaded pixels. That trial was rejected.

### Separate physical diagnostics

The exact R74 display implementation matched all 10,616,832 framebuffer pixels, including the initial blank display, plus 2,621,440 separately checked source pixels. In 80 alternating updates with a repeated control, update plus render submission measured 4 ms p95 for each control and 2 ms for ImageData. With readback it measured 7 and 5 ms respectively. The typed array experiment also passed in isolation. ImageData kept the original texture type and allowed a simpler fallback.

The additional observer-enabled Ultra rides measured 82 ms p95 on R71 and 103 ms on R74. Across 1,618 and 1,224 recorded frames, total CPU time observed in texture uploads was 99 and 26 ms. The largest upload took 12 and 2 ms respectively. The dashboard appeared among the most expensive draws in 10 and 0 of the 100 highest render-time samples. These diagnostic lists are truncated. The dashboard’s absence from the second list cannot establish how many times it drew. Average time in direct draw submissions rose from 14.1 to 22.4 ms per observed frame, while total callback time averaged 37.1 and 52.6 ms. These two runs are not interchangeable with uninstrumented ride measurements.

A small worker using a transferred canvas drew the expected WebGL 2 color, kept antialiasing, exposed multi-draw and delivered four animation callbacks on this iPad. This establishes basic support only. The game still renders on its existing thread. Frame logs show recurring time between callbacks. Route replay places the Jetson patrol visibility threshold near this stretch for one plausible flight time. No timestamp ties its first visible frame to the spike. The next experiment should compare end-to-end main-thread and worker completion for identical bridge render commands, including transfer and presentation time, before changing the render loop.

### Checks and limitations

GPT-6 Codex ran strict TypeScript and 475 focused tests with the optional CPU benchmarks. The final 13 patrol checks also passed after refining the texture identity assertions. Windows staging initially ran out of memory before device access. Buffered copying and verification at 128 KiB preserved the hashes of all 335 files. One track-01.mp3 transfer was interrupted during each of the R73 and R74 ride pairs. Three other transfers for that asset completed during each pair. The final supplemental trace had two interruptions on the same asset. The logs do not establish whether playback was affected.

On Windows RTX 3080 D3D11, R72 High and supplemental Ultra passed at 16.8 ms p95, as did R73 High. Their GPS checks passed. The R73 Ultra process stopped progressing after the GPS follow screenshot and was stopped without a final report. R74 Windows Ultra recorded 16.8 ms p95, 50.0 ms maximum and 0 intervals above 250 ms. Both the ride and the GPS retry passed with zero reported errors or failed requests. R74 Windows High was not rerun. Some Windows end images showed one long pause in the broader session counter outside the controlled timing report. Its exact timing is unknown.

R74 production entry SHA-256 7ad4ebbece19bc2e9b380991099705a5d2b182b5d3e6f28d616c6a3c7dbaf3af. The cumulative patch was applied and reverse-checked against verified original files. See bridgeNativeTrialsM120261229 in PERFORMANCE_BASELINE.json for per-run hashes, settings, diagnostics and limitations. GitHub job 162258673914 for desktop Metal on the unchanged PR was cancelled without a runner. These local tests cannot certify desktop Metal. No branch or deployment was updated.

## #466 verified link diagnostics and arm transforms | 2026-12-29

**Release held.** The target is 50 ms p95 or better on both iPad presets with no interval above 250 ms, a welcome time within 180 seconds and unchanged graphics. No iPad ride was recorded on this build. The paired device disappeared from USB while recovering from the preceding 10% cutoff. Its last observed level was 14%. The last completed High ride was 110 ms p95 on the earlier build. Ultra timed out in island lighting on that build. A later Ultra retry stopped for battery protection. Those observations remain separate from the current Windows results.

In the joined tablet lighting and river-capture paths, Three r185 normally reads one program log and two shader logs on first use. A successful completion poll and link verification already precede reflection. During that one synchronous reflection, the candidate avoids the duplicate status and log work if no custom error handler is installed. It restores the previous debug flag on return or exception. This can suppress warnings for successfully linked programs on the eligible path. Failed links still read the program log and fail preparation. Shader sources, the complete reflection sweep, epoch validation and application deadlines are unchanged.

Two paired Windows Ultra probes at 2388 by 1480 simulated the tablet renderer path. The first control reached welcome in 30.975 seconds and the trial in 29.465. With order reversed, the trial took 29.136 seconds and the control 31.494. The same 717 programs linked, with 48,932 uniform and 2,164 attribute lookups in each run. Log queries fell from 2,151 to 942. These are instrumented desktop times and cannot establish an iPad speedup. Only nine repeated vertex stages were still live before the first control reached welcome. No shader object cache was introduced.

The arm calculation now reads the three joint positions from one standard chain refresh. The five-rig replay matched all 1,240 poses, 1,860,012 contact vertices and 16,718 terrain samples against the preceding runtime. A desktop riding pose averaged 699.125 matrix multiplications, down from 749.125. One CPU sample measured 0.302 and 0.277 ms respectively. Recovery timing was slightly slower in the same sample.

Strict TypeScript and all 355 focused tests passed, including the optional CPU benchmarks and seven checks for diagnostic scope, failed links, reflection errors, custom hooks, existing debug settings, desktop and synchronous fallback. Two separate full-rig replay checks passed.

Both Windows RTX 3080 D3D11 rides at 1440 by 900 completed the original 90-second test with trusted forward input and passing GPS checks. Both recorded 16.8 ms p95, no interval above 250 ms, no errors and no failed requests. High peaked at 49.9 ms and supplemental Ultra at 50.0 ms. P95 CPU submission was 11.7 and 8.9 ms respectively. The broader gameplay counters in both end images showed one long pause. Their exact times are unknown. The controlled recorder starts in Settings and ends on trusted key release, before the screen capture.

Production entry SHA-256 `4ee8a28e2fa531326e05d0052cb5d13bdb2fdcdf8e374bf4e46babb8875e58de`. See bridgeVerifiedLinkM120261229 in PERFORMANCE_BASELINE.json. Desktop Metal job 162258673914 on the unchanged PR was cancelled without a runner. Neither the PR branch nor the live site changed.

## #466 island shader queue and Ultra retry | 2026-12-29

**Release held.** The preceding Ultra attempt failed during island lighting. This follow-up checks the rest of the first queue rotation before taking an idle delay after eight pending results. Each task still checks at most eight programs. The existing queue thresholds, link checks, reflection, 45-second submission deadline, 90-second hard deadline and 180-second welcome requirement remain unchanged. No graphics settings or draw operations changed.

The physical M1 iPad retry began at 13% on USB. Its battery guard stopped the test at 10% in the lighting stage, before quality selection or timed gameplay. The last startup sample was at 101.357 seconds. This incomplete attempt supplies no Ultra timing or evidence that the timeout was fixed. The preceding High ride measured 110 ms p95 on the parent build. The follow-up did not get a High iPad run. Neither tier is approved for release.

All five new regressions failed on the prior queue and passed on the follow-up. In the out-of-order fixture, the first 24 shaders were still pending while later shaders were ready. The old path waited three times for 12 ms before reaching them. The new path yielded between tasks without those waits. The other cases cover a completely pending first pass, a late link failure, context loss and deadline expiry. Strict TypeScript passed. All 347 focused tests passed, including optional CPU benchmarks, with zero skips.

Across 72 simulated schedules with 1,280 drawables and 400 shader wrappers, the same four schedules reached a deadline on both versions. For the 68 completed pairs, 20 improved, 20 regressed and 28 were unchanged to the nearest millisecond. The median change was zero, ranging from a 35 ms loss to a 55 ms saving. The simulation provides no evidence of a general device speedup.

Both 90-second Windows D3D11 rides at 1440 by 900 passed at 16.8 ms p95. High peaked at 50.0 ms and supplemental Ultra at 49.9 ms. CPU submission reached 9.4 and 8.6 ms p95, respectively. The timed reports show no intervals above 250 ms, no errors, no failed requests and passing GPS checks. The broader on-screen stall counters show zero on High and one on Ultra. That cumulative Ultra pause remains unexplained. Windows does not establish iPad performance.

`ede0df5d12a4981087a76c8a55f6647e62815a320b2e507f458cdfc486ec242f` is the production entry SHA-256. The bridgeLightingQueueM120261229 record in PERFORMANCE_BASELINE.json contains the evidence. No branch or release changed. The current PR’s native desktop Metal job was cancelled before a runner started.

## #466 rider transforms and tablet shader warmup | 2026-12-29

**Release held.** Both native iPad tiers must reach 50 ms p95 or better with no interval above 250 ms. The welcome deadline stays at 180 seconds. A late start remains a failure even if a ride can be recorded.

High reached welcome in 209.577 seconds. The subsequent 91.254-second ride is diagnostic only. All 1,128 recorded intervals exceeded 50 ms. The median was 75 ms and p95 was 110 ms. The one interval above 250 ms reached 299 ms near X309/Z558 on MacArthur Bridge. Its render submission reading was 39 ms. High stayed at 2388 by 1480, scale 1 with the 60 FPS cap, trusted forward input and no lost context. It reached 1,041 m, short of the previous 1,243 m run. The earlier High p95 was 90 ms. P95 CPU submission increased from 35 to 50 ms, even as p95 draws fell from 481 to 474. Differing preparation times, coverage and power conditions limit attribution.

Lighting took 37.756 s, river reflections took 33.138 s and rider shadows took 64.387 s. The bridge preparation at X399/Z708 added the same 101 programs and rendered 403 calls and 1,196,392 triangles. Its prelink time was 22.439 s, compared with 14.418 s in the preceding High test. There is no measured device improvement to recommend for release.

The Ultra attempt stopped at 136.366 seconds during island lighting, before graphics selection and before the ride. It reported the original tablet shader submission timeout. No Ultra frame time exists for this build. The previous 105 ms Ultra result belongs to the earlier build. The server saw no HTTP errors. Battery went from 15% at High start to 12% when the Ultra attempt stopped.

The rider solver reads matrices already refreshed by the child’s world query. Adapters and noncontiguous chains retain independent queries. The desktop replay covered 1,240 poses on five rigs, including falls and recovery. It matched 1,860,012 contact vertices and 16,718 terrain queries. Riding matrix multiplication counts fell from 1,280.125 to 749.125 per pose. Desktop timings varied with host load. They do not predict Safari performance.

On tablet startup, the final parallel compiler queue wait now uses part of its existing sleep time to inspect completed programs. Each slice has an 8 ms budget. One synchronous reflection can overrun that budget. Link success, identity, context lifetime, the final sweep and the original deadlines remain mandatory. In 48 simulated schedules this ranged from 4.5 ms slower to 1,746.1 ms faster. A separate Windows probe recorded 717 program links and 672 distinct ordered pairs of shader sources and attribute bindings. The first repetition arrived at 36.6 seconds, after welcome at 31.7 seconds. No shader stages or link checks were removed.

The additional pane optimization remains experimental. A separate Windows trial included that cache and preserved the number of pane draws. It changed private Three.js program state for a small CPU saving in simulation. The tested production build excludes the cache. Windows sample distributions differed in triangle counts and timings, so the trial cannot isolate an improvement.

In the older diagnostic M1 ride, 254 of 1,612 intervals had more than 33 ms after the last application timestamp. Of 253 consecutive separations between these events, 236 were five, six or eight frames apart. A descriptive subset with gaps of at most 33 ms still measured 60 ms p95. The complete ride remains 84 ms p95. The estimated number of draws between events varied across the three groups when matched to Windows route positions. These observations do not identify a fixed command limit or the cause of the browser delays.

The test copy initially lacked two shipped GLBs. After restoring them, the rider test detected that the getter spy missed cached parent reads. The test harness now records each cached quaternion before inversion and compares count, ordering and values with the original eager getter. Assertions and tolerances are unchanged. Strict TypeScript passed. On Windows, 342 tests passed with zero skips, including both opt-in CPU benchmarks.

Windows D3D11, RTX 3080, 1440 by 900, original 90-second forward-input test. Both tiers passed GPS and the recorded frame budget with no request failures. High measured 16.8 ms p95, 49.9 ms maximum and 11.6 ms p95 CPU submission. Supplemental Ultra measured 16.8 ms p95, 50.0 ms maximum and 9.7 ms p95 CPU submission. Neither recorder logged an interval above 250 ms. The cumulative on-screen counter in the High end image showed one long stall and Ultra showed zero. The counter starts with gameplay, while the recorder starts in Settings and stops at trusted key release before the screenshot. The exact time of the High stall is unknown. Both end images show the rider falling at the same tree after the automated straight-line ride.

Desktop Metal job 162258673914 on the existing PR was cancelled without a runner. The held candidate has no desktop Metal result. No PR branch, release gate or live deployment changed.

Production entry SHA-256 `c6a776421a868a391cdee13c0b6cd681aa89240d4c8de7eaeed7b723818ab33f`. See the bridgeRiderWarmupM120261229 record in PERFORMANCE_BASELINE.json.

## #466 Ultra frame submission study | 2026-12-29

**Supplemental only.** The experiment used the posted callback path with an explicit WebGL flush after every complete draw in the treatment group. It did not add a wait or a partial frame flush. A second set of timestamps covered loading the ground cover and cherry models. The build passed strict TypeScript and 12 focused tests. The game code in the held commit excludes all of these probes.

The Ultra recorder measured 143 ms p95 and 4 intervals above 250 ms. The welcome time was 211.764 seconds. Compare only adjacent frames inside each complete block. Across 18 pairs of 32-frame blocks, the recorded completion intervals measured 124 ms p95 without an added flush and 121 ms p95 with one. The average treatment change was -0.201 ms. The full interval across all trusted callbacks, including transitions, measured 123 ms p95. These are CPU wall times and do not measure display scanout. The observed average completion change had a descriptive resampling interval from -2.034 to +1.310 ms. The comparison does not isolate a reliable advantage. Both the posted schedule and the extra flush remain excluded. The trial misses the 50 ms target.

Ground-cover load and parse took 281 ms and cherry load and parse took 593 ms. Another 4.713 seconds elapsed before the meadow builder started. The long ground-cover delay on the preceding Ultra launch did not repeat. This time lighting took 36.730 seconds, river reflections took 36.780 seconds and rider shadows took 65.783 seconds. Those three phases account for 139.293 seconds of startup. The 180-second deadline stayed in force.

See `bridgePostFlushObservation20261229` in PERFORMANCE_BASELINE.json for the diagnostic record.

## #466 map visibility and native frame scheduling | 2026-12-29

**Release held.** The M1 Safari target remains 50 ms p95 with no intervals over 250 ms. The 180-second welcome limit, original shader deadlines, trusted input, scene detail and 60 FPS cap stayed unchanged. A late start fails even if the ride completes.

High reached welcome in 178.083 seconds. The 91.05-second profile measured 58 ms median, 90 ms p95, 198 ms maximum and 0 intervals above 250 ms. Submission cost 35 ms p95 on the CPU clock. Failed checks were frameBudget.

Ultra reached welcome in 242.021 seconds. The 91.26-second profile measured 71 ms median, 105 ms p95, 248 ms maximum and 0 intervals above 250 ms. Submission cost 46 ms p95 on the CPU clock. Failed checks were frameBudget, welcomeWithin180s.

This trial removes the R62 texture-unit experiment after its matched comparison showed no speedup. It keeps the original browser frame schedule. When the solo HUD hides the legacy map, the game retains the latest pose and paints the map as soon as it has a visible box. The reference map and the visible update cadence are unchanged.

A separate M1 Ultra experiment moved each full frame to a message task posted from its original animation callback. It measured 85 ms p95 in the built-in recorder. Independent start-to-start and completion-to-completion measurements were worse at 103 and 106 ms p95. During trusted input, 173 delayed tasks had to run inside a later animation callback. Although the median browser interval was 41 ms, the delay from the browser callback to work starting reached 69 ms p95. The trial was rejected. It passed 104 focused tests. Its code and timing probes are absent from this candidate.

The current High launch took 30.784 seconds preparing lighting, 25.157 seconds for river reflections and 48.593 seconds for rider shadows. At X399/Z708 the High station spent 14.418 seconds preparing programs, compared with 0.795 seconds on the earlier R62 High run. Both added 101 programs and recorded 403 calls and 1,196,392 triangles. These repeated counts do not establish the cause of the timing variation.

Ultra started late and is diagnostic only. It spent 52.154 seconds in the ground-cover stage, compared with 5.904 seconds on High. The reported cherry download took 1.055 seconds. Safari omitted the ground-cover request from the filtered resource list, and this stage also covers fauna, canals and geology. The exact source of this delay is unresolved. Ultra then spent 33.317 seconds on lighting, 28.524 on river reflections and 58.168 on rider shadows. Both rides crossed the bridge with the original 2388 by 1480 output at scale 1. High covered 1,243 m and Ultra 1,098 m on the same forward input. Its shorter distance and the changing preparation times limit comparisons with earlier tests. The preceding R62 build had measured 83 ms p95 on both tiers. The new build failed to improve that result. The test server logged an interrupted audio range response for the first track. The observations do not establish an audio cause.

The isolated test copy initially lacked the map, vehicle manifest and HUD stylesheet. After restoring the original fixtures, strict TypeScript and 240 targeted tests passed with no skipped tests. A Chrome component fixture used the game CSS and the native 420 by 420 canvas. It observed zero draws for 350 hidden requests and zero differing pixels across 25 visible and restored comparisons, covering 4,410,000 pixels with synthetic map markers. This covers repaint behavior. It does not establish whole-scene pixel parity or fewer frame stalls.

Windows D3D11 on the RTX 3080 passed both 90-second 1440 by 900 rides and GPS checks with no failed requests or intervals above 250 ms. High measured 16.8 ms p95 and 50.1 ms maximum. Ultra measured 16.8 ms p95 and 50.0 ms maximum. Windows Ultra was supplemental. The existing native desktop Metal job on the active PR was cancelled with no runner. The PR head, release requirements and live build are unchanged.

Production entry SHA-256 `6a0ce85721a8b3600ce7915657e192416704797a3cbf1b104a0fdff3e08d1af0`. See `bridgeMapRestoreM120261229` in PERFORMANCE_BASELINE.json for hashes and individual checks.

## #466 M1 callback and GPU observation | 2026-12-29

**Diagnostic only. Release held.** This separate Ultra test used the same full-resolution route as the preceding experiment. It recorded 84 ms p95 and 0 intervals above 250 ms. GPU completion was sampled on four of every 13 callbacks. A fence was placed after application work. The test used nonblocking polls in a posted task, on timers and at the next game callback without forcing a flush. Timers can themselves be delayed. The time a poll first saw a finished fence is an upper bound on when the work finished.

On the bridge from Z350 to Z820, the 395 intervals without added probes measured 85 ms p95. The 176 sampled intervals measured 85 ms p95. Both groups share a single instrumented session. Across this section, work after rendering inside the game took 2 ms p95. Application work from entry to end took 43 ms p95. The gap from the last clock reading in an unprobed callback to the next entry took 46 ms p95. Of 290 unprobed bridge intervals above 50 ms, 288 crossed the limit after that clock reading.

Among 30 sampled bridge intervals with at least 33 ms between callbacks after game work, 30 fences had signalled on an earlier poll, 0 were first observed complete at the next callback, and 0 were still pending then. In 29 of those 30 cases the first successful poll ended in the same millisecond as the next callback entry. In one it ended 1 ms earlier. Delayed timers leave the actual completion time uncertain. A fence covers previously submitted GL work. It cannot measure the compositor, display scanout or the cause of a late browser callback.

The gap also appeared on frames without a HUD refresh. Those unprobed intervals measured 46 ms p95 from the last clock reading to the next entry. The measurements place most threshold crossings between callbacks but cannot attribute them to a specific browser or GPU operation.

See `bridgeDiagnosticM120261229` in PERFORMANCE_BASELINE.json for independent probe and HUD counts, timings and hashes. The clock and fence code is excluded from the candidate.


## #466 tablet textures, vegetation and river preparation | 2026-12-29

**Release held.** Both full M1 Safari rides measured 83 ms p95 against 50 ms. Only the frame budget failed. Each native 2388 by 1480 ride kept scale 1, a 60 FPS cap, the original One Wheel input and the complete route. The 180-second welcome deadline, shader timeouts and stall limits stayed in effect. Ultra retained the concrete, brick and limestone 4K assets.

| M1 iPad | Welcome | Active | Distance | Frames over 50 ms | P95 | Maximum | Over 250 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 125.079 s | 91.004 s | 1,243 m | 1,067 of 1,613 | 83 ms | 158 ms | 0 |
| Ultra | 88.302 s | 91.146 s | 1,243 m | 1,077 of 1,608 | 83 ms | 189 ms | 0 |

The preceding build measured 101 ms on High and 112 ms on its completed Ultra retry. The earlier 357190b9 measured 82 and 96 ms. Start order, device state and driver caches were uncontrolled. The difference between runs cannot be attributed to a particular change. Both new rides measured 29 ms p95 for CPU-side render submission, including possible driver waits. Across the whole run the mean time outside the tracked CPU phases was 20.3 ms on High and 20.4 ms on Ultra. That residual includes browser scheduling and is not a GPU timer. No callbacks were skipped for a pending fence or context loss.

High peaked on the bridge at X253/Z458. Ultra peaked on Jefferson at the start. The rider shadow phase took about 12.36 seconds on both launches. The time labelled loading rocks, grass and flowers varied from 40.502 seconds on the High launch to 5.785 on the Ultra launch. This spans multiple tasks including fauna, canals and geology. The High cherry model transfer took 420 ms. The production record excludes small resources and cannot isolate the reason for that delay. The local server observed two interrupted first-track audio responses and two completed responses for that track with range requests. No causal link to the frame times was established.

The tablet river preparation change increases the number of outstanding shader links only for the linear world pass with parallel compilation. All checks, final rendering passes and fallback limits remain. In 12 simulated delayed-compiler scenarios the queue needed fewer completion polls. All 225 links were checked and reflected in all 18 simulations. Full meadow cells now use contiguous copies and tree card buffers avoid unchanged uploads. A replay matched 574,689,408 bytes of meadow data. Each tree replay matched 853,332 float values. On High, upload requests fell from 816 to 657 in the replay, and on Ultra from 816 to 709. Those component costs are too small to account for the remaining gap.

The guarded sampler trial reserves unused texture units on already warmed Three r185 tablet materials. It leaves the last implicit unit free and retains the default path for uncertain layouts. In 36 RTX 3080 test views with and without shadows, all 18,432,000 pixels matched. A separate instrumented Windows tablet simulation averaged 601.75 texture binds per sampled frame on the control and 491.32 with the guard. The mean draw count was 453.75 in both runs. Mean submission time moved from 9.226 to 10.540 ms and GPU time from 9.338 to 9.992 ms. The smaller bind count alone does not establish a speedup.

TypeScript and 653 targeted checks passed, including the separately enabled benchmarks. The cumulative 30-file patch applied and passed a reverse check against the verified source. The full Windows D3D11 RTX 3080 rides at 1440 by 900 passed GPS checks with no failed requests or intervals over 250 ms. High measured 16.8 ms p95 and 50.1 ms maximum. Ultra measured 16.8 ms p95 and 50.0 ms maximum. The Windows Ultra ride is supplementary. The separate GitHub native desktop Metal job for the active PR was cancelled without a runner. These results do not certify desktop Metal.

A separate, instrumented M1 Ultra ride alternated reserved and original texture units in four-frame blocks. Each eight-frame pair reversed the previous order. Both groups used the same observation wrapper. The diagnostic used 201 complete pairs with a following time sample. Original and reserved p95 intervals were 83 and 83 ms. Mean interval change was +0.07 ms with a descriptive 95% resampling range of -0.63 to +0.72 ms. Mean render submission change was +0.29 ms. Positive means slower. This single ride does not establish a release improvement.

In the instrumented bridge section from Z350 to Z820, 404 of 571 intervals between observed frame starts exceeded 50 ms. In 4 cases the CPU clock was already past 50 ms when rendering returned. Submission measured 31 ms p95. The interval from the observed frame start through render return measured 42 ms p95. The extra observation work is excluded from the production candidate. See the supplemental results for the startup markers and resource timestamps. They describe only this launch.

The diagnostic executed every one of 1,618 animation callbacks. There were no pending-fence skips, context losses, hidden intervals or focus losses. Of the 404 bridge misses, 400 crossed 50 ms between the end of the rendering work and the next observed frame start. This portion reached 46 ms p95. It includes HUD work, browser presentation, scheduling and possible driver waits. The captured timestamps do not distinguish them. Do not promote the reserved texture units on these results. Further measurement should separate time from submission to callback exit, time until the next animation callback and nonblocking GPU completion. Keep event and update rates unchanged.

On this extra launch the ground-cover load and parse took 292 ms and the cherry load and parse took 446 ms. Another 4,975 ms elapsed between returning from the nature builder and entering the meadow builder. The earlier long delay did not recur. No transfer or decoding fault can be inferred from this launch. The paired diagnostic changes were kept separate from the game code.

Production entry SHA-256 `a4adb67f4d6da55a39cdc0a4f14eff6c91ec175dae9bea5f6bd5d93567b2e4d7`. See `bridgeSubmissionRiver20261229` in PERFORMANCE_BASELINE.json for run hashes and individual checks.

## #466 M1 pose publication and vehicle headlamp trial | 2026-12-28

**Experimental build held.** The physical M1 still exceeds the 50 ms p95 gate. The tests retained the 180-second startup limit, both native quality options, the 60 FPS cap and the original 90-second route. Late starts only provide diagnostic timing. No desktop Metal result is available for these changes.

High reached the welcome screen in 206.651 seconds and recorded 101 ms p95, 230 ms maximum and 0 intervals over 250 ms. Render submission took 42 ms p95. Failed checks were frameBudget, welcomeWithin180s.

The Ultra start failed at 180.5 seconds during Preparing river reflections. No ride measurement. Island could not load. Graphics preparation deadline expired during river optics.

Ultra reached the welcome screen in 220.153 seconds and recorded 112 ms p95, 276 ms maximum and 2 intervals over 250 ms. Render submission took 48 ms p95. Failed checks were frameBudget, noLongStalls, welcomeWithin180s.

These tests used the original shader queue. The first Ultra attempt exceeded the river optics deadline before tier selection. The Ultra retry retained the concrete, limestone and brick textures at 4K and recorded a 276 ms bridge gap near X307/Z555 and a 268 ms Jefferson approach gap near X66/Z119. Both completed rides retained native 2388 by 1480 output at scale 1. The local server saw two interrupted audio responses and subsequent range requests on the Ultra retry. The observations do not establish an audio cause. At X399/Z708 the High view spent 20.833 seconds preparing GPU programs, versus 0.797 seconds in the earlier High-first test of 478f67cb. Both views added 101 programs and made 403 calls for 1,196,392 triangles. The identical counts do not explain the time difference. Preloading and the measured ride are separate. The earlier 357190b9 also ran faster on High. Device and driver conditions remain uncontrolled.

This build retained the entire 120 Hz physics loop on the iPad, publishing the last adjacent pose pair for interpolation. In Windows replay all 73,578 steps across 9,000 callbacks matched the previous build. The uniform cache only holds a fixed camera-space position while the single guarded vehicle lamp is dark. With the light on it immediately resumes the ordinary updates. The shader and the light object are unchanged. In 36 RTX 3080 views there were no differences across 18,432,000 compared pixels. Position writes during the blackout test went from 14 to zero, with 15 active writes in both runs. These isolated results do not establish an iPad improvement.

TypeScript and 640 targeted checks passed on Windows including three optional benchmarks. Fifteen rider checks initially lacked the hoverbike fixture. The isolated test copy was restored from the verified game and all 281 checks in that group passed on rerun. A separate underwater test needed the original swimmer stylesheet in the isolated copy. With its repository hash verified, all 34 river checks passed. Both Windows rides passed GPS and the active measurement limit. High measured 16.8 ms p95 with a 49.9 ms maximum and 0 intervals over 250 ms. Ultra measured 16.8 ms p95 with a 50.0 ms maximum and 0 intervals over 250 ms.

A separate 24/12 queue trial recorded 93 ms p95 on Ultra with a late welcome. Both subsequent High starts timed out before quality selection. That queue change was dropped. A separate end-of-frame depth discard fixture matched 36,864,000 desktop pixels with antialiasing both on and off. The change was excluded from the candidate and tested separately on the iPad.

During independent M1 profiling, the renderer asked WebGL2 to discard only the finished canvas depth after all views. It retained the full color output and never invalidated shadow maps. The test alternated four frames per condition and reversed order for each pair. The instrumented build used the full shader queue and the pose change, without the new vehicle light cache. The paired analysis counts only eight-frame blocks with a following timestamp. All frames remain in the original ride reports. Positive deltas mean slower frames. The bootstrap describes variability on one route and device.

High had 169 complete pairs. The average change in callback interval was -0.12 ms. The original and modified blocks measured 93 and 92 ms p95. A descriptive bootstrap of adjacent pairs placed the mean change between -1.47 and +1.12 ms at 95%. Ultra had 122 complete pairs. The average change in callback interval was -0.17 ms. The original and modified blocks measured 129 and 125 ms p95. A descriptive bootstrap of adjacent pairs placed the mean change between -2.99 and +2.51 ms at 95%.

On High, 262 of 1355 complete intervals already exceeded 50 ms by the end of draw submission. From Z350 to Z820, the 95th percentile was 56 ms through submission. The renderer alone measured 42 ms p95. On Ultra, 979 of 980 complete intervals already exceeded 50 ms by the end of draw submission. From Z350 to Z820, the 95th percentile was 70 ms through submission. The renderer alone measured 53 ms p95. CPU-side wall time can include driver waits. These measurements are separate from GPU execution time and are ineligible for release.

The full diagnostic rides measured 93 ms p95 on High, with no intervals over 250 ms, and 128 ms on Ultra, with four such intervals. Ultra first stopped once during river optics and once during lighting. Its completed run reached the welcome screen late at 214.472 seconds. It peaked at 406 ms near X65/Z118. Full-resolution checks, motion and bridge traversal passed on both diagnostic rides. The gain changed sign with test order. Exclude the discard hint. In the Ultra diagnostic, submission alone took 57 ms p95 before allowing for any other work. These measurements cannot establish whether the main source of the delay is CPU execution or driver backpressure.

Production entry SHA-256 `4920c2eb1f05aa610f192414777f8679e97b5f42af7e5f5b0d0881c0d664551c`. See `bridgePoseAndLampTrial20261228` in PERFORMANCE_BASELINE.json for run hashes and individual checks.

## #466 render submissions and iPad callback scheduling | 2026-12-28

**Release on hold.** The M1 continued to miss 50 ms on the MacArthur Bridge ride. The full ride on High measured 82 ms p95 with a maximum of 156 ms. The first Ultra attempt lost the WebGL context during automatic startup before tier selection. The new Safari session started late at 205.37 seconds, then measured 96 ms p95 with a maximum of 214 ms on Ultra. Both completed rides used native 2388 by 1480 output at scale 1, 60 cap, and had zero gaps above 250 ms. High started in 173.413 seconds. The local media server saw aborted range requests followed by a partial-content seek. Keep that observation separate from the ride timing.

The build reserves the next browser callback earlier on non-XR iPad, reuses settled contact transforms, updates only changed spans in the Jetson pilot indices, indexes repeated fence positions, and stabilizes light positions only in the zero-emission guard. No changes to resolution, assets, quality options, visibility policy, collision coverage or test limits.

TypeScript and 513 targeted tests passed, including the three optional cases on rerun. The Windows High and Ultra 90-second rides each measured 16.8 ms p95, 49.9 ms maximum and zero intervals over 250 ms. The GPS checks passed. Separate RTX 3080 comparisons found zero changed pixels in 36,864,000 samples across two focused fixtures. These comparisons do not establish whole-scene Apple equivalence.

On 3,000 recorded pilot views the index upload payload fell from 212,479,548 to 87,459,588 bytes. The 50 fence tiles retained all 62,268 line segments. The 28-frame Ultra sample averaged 18.29 point-position writes per frame, down from 366.29. Submission CPU averaged 9.67 ms versus 9.47 ms in that desktop sample, so there is no measured submission speedup. A later texture unit trial increased in-scene binds and is excluded.

Production entry SHA-256 `6a85d44201d4146ffeb3fbecc7d302febabf6df526db5c6675a69bcd8c0a9e83`. See `bridgeSubmission20261228` in PERFORMANCE_BASELINE.json for run hashes and individual checks.

## #466 prepare the Jetson pilot on the covered bridge approach | 2026-12-28

**Release on hold.** GPT-6 Codex tested the M1 startup correction and this follow-up against 18c98513 at 44c1576c. The tablet previously linked the Jetson programs at the first approach without a matching draw. Queue the real actor in the existing covered Apple GPU view at X223/Z406, then restore position and visibility before the same GPU fence. The route, first-appearance radius, deadlines, shadows, textures, reflections, vegetation, collision and input logic remain unchanged.

An earlier trial retained the pilot's idle visibility spheres and changed a batch's first-flight triangle order. Exclude those results. The correction restores previously uncomputed skinned spheres, including on a render failure. With the real pilot GLB, the first animated bounds and ordered batch indices now match an unstaged actor. On the RTX 3080, twelve isolated animated pilot views, including four near the frame edge, gave no differences across 6,144,000 pixels. This is not a full-scene iPad pixel test.

TypeScript and 209 focused checks passed with zero skips. The isolated test copy needed original map, vehicle, script and landmark fixtures. Supplied the missing files and checked the four landmark and map blobs against the PR. The new approach test failed on the original launch path before the fix. Desktop and software warmup calls keep their original behavior.

### M1 iPad readout

Both 90-second rides verified 335 files, the build identity, foreground motion, bridge traversal, native 2388 by 1480, a 60 fps cap and scale 1. Ultra ran first with all three architecture sets loaded. The earlier excluded trial ran High first. These observations do not isolate a speed change from device conditions. The 50 ms p95 limit remains unchanged.

| Tier | Welcome s | Active s | Movement s | Metres | p95 ms | Max ms | Over 250 ms | CPU submission p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Ultra | 88.205 | 91.028 | 90.331 | 1243.02 | 97 | 154 | 0 | 43 |
| High | 104.970 | 91.135 | 90.840 | 1164.94 | 101 | 233 | 0 | 43 |

The server recorded one interrupted response during the paired ride. The observer originally removed a prefix twice, so the file is unknown. The in-game resource entries all recorded decoded bytes. No general claim about every transfer follows from those entries.

### Supplemental timing

A separate M1 High diagnostic of the shader correction alone recorded 1,284 complete intervals. In 234 intervals, at least 32 ms elapsed after the recorder ran. For 118 of those long gaps with a queued task, the median time to that task was 2 ms and the median time from the task until the next frame was 47 ms. This measures scheduling, not GPU execution. None of the observers or test-only timing code is included in the game.

### Windows regression checks

Chrome D3D11 on RTX 3080, 1440 by 900, 90-second drive and simulated GPS checks. Used the original High driver and a separate Ultra run with its own output location and Ultra selected. Each loaded the same entry bytes as the corrected iPad candidate.

| Preset | Frame p95 ms | Max ms | Over 250 ms | Request failures | Errors | GPS | Passed |
|---|---:|---:|---:|---:|---:|---|---|
| High | 16.8 | 50.1 | 0 | 0 | 0 | Pass | Yes |
| Ultra | 16.8 | 50.2 | 0 | 0 | 0 | Pass | Yes |

The desktop run cannot certify iPad or macOS Metal. The original Mac job 162154342851 was cancelled before a runner was assigned. Only the Mac job was requested again using the completed build. The draft branch and production remain unchanged.

A separate High diagnostic placed zero-wait completion checks after submission on 368 frames. The 828 unprobed intervals measured 104 ms p95 versus 107 ms with the observer. Through the end of recording work alone, 560 of the 828 unprobed frames exceeded 50 ms, with p95 at 63 ms. The 368 probes reported completion by the next callback. Among 82 sampled post-submission gaps of at least 32 ms, only one observed completion at least 10 ms before that callback. Sparse polling and late timer callbacks prevent a precise split between GPU work and scheduling. These are diagnostic observations, separate from the paired acceptance checks.

In the earlier submission diagnostic on the same shader-only build, 784 frames used the normal command order. Between Z440 and Z750, CPU time in the renderer averaged 26.66 ms. Work after the shadow pass accounted for 15.61 ms, shadow submission 2.31 ms, matrix updates 2.61 ms, camera setup and scene hooks 3.14 ms, and selection through the start of shadows 2.96 ms. These are elapsed CPU-side measurements including any driver waits. The device delivered a different overall frame rate in each diagnostic, so the studies cannot be combined into a single timeline.

### Same build with partial media responses

A separate diagnostic identified an interrupted response to the first in-game radio track. The local test server had sent full files for partial media requests. Added single byte range support to the local harness, kept the private prefix and file checks, and passed 13 transport checks on synthetic bytes. The game and the production hosting configuration are unchanged. The subsequent pair repeated the same entry and patch hashes, with High first.

| Tier | Welcome s | Active s | Movement s | Metres | p95 ms | Max ms | Over 250 ms | CPU submission p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| High | 86.245 | 91.256 | 76.901 | 1243.02 | 83 | 195 | 0 | 29 |
| Ultra | 103.249 | 90.993 | 90.567 | 1075.44 | 108 | 236 | 0 | 47 |

The local server recorded 9 partial responses and 1 interrupted responses during this pair. Neither run met 50 ms. Differences in test order and device conditions prevent attributing a timing change to media delivery alone.

One response for the second radio track was interrupted. Four other responses for that track and four for the first track completed. The counts include partial requests, so they do not establish uninterrupted playback. Neither device pair recorded an in-game resource with a zero decoded byte count. The Mac and iPad gates remain open.

## #466 M1 iPad shadow compiler correction | 2026-12-28

**Hold for frame time.** GPT-6 Codex tested from 18c98513 at test merge 44c1576c. The first stock pair gave 83 ms p95 on each tier, with one interval above 250 ms each. The local launcher sent patch-only fields for the unmodified build, so the in-game marker failed. Both runs are excluded. Two retries after correcting the launcher stopped while preparing island lighting. The Metal translation of the PCF shader required an integer lvalue for the sample index and could not accept the original literals.

On iPad, after the precision check, specialize the integer arguments in both five-tap shadow patterns for Three r185. Keep the original floating point expressions, rotation, tap order and filtering. The desktop game path stays unchanged. The new test was registered in the suite after the runs. Seven graphics tests passed. An isolated RTX 3080 comparison of both shaders in 44 park facility views gave 88 matching image pairs with zero changes in 32,440,320 pixels. This comparison covers the Windows shader output only.

### Physical M1 rides

Both local builds used all production flags and verified 335 files. The in-game build marker matched at both ends of all four rides. Each drove One wheel forward for 90 seconds in foreground Safari at 2388 by 1480 with a 60 fps cap and scale 1. Ultra kept all three Ultra architecture sets loaded. No supplemental GL observers were active. Each ride passed all checks except the 50 ms p95 requirement. The maximum allowed number of intervals above 250 ms remains zero.

| Patch | Preset | Welcome s | Motion s | Metres | Frame p95 ms | Max ms | Over 250 ms | CPU render submission p95 ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Shader correction | High | 162.504 | 89.385 | 1243.02 | 91 | 187 | 0 | 39 |
| Shader correction | Ultra | 96.876 | 90.684 | 1242.60 | 94 | 201 | 0 | 40 |
| Combined trial | High | 94.020 | 90.661 | 1120.19 | 103 | 213 | 0 | 43 |
| Combined trial | Ultra | 102.575 | 90.536 | 1110.65 | 104 | 228 | 0 | 44 |

During the first corrected High startup, the rider shadow, river reflection and island lighting messages were shown for about 42.5, 26.0 and 22.8 seconds. On the next three starts the rider shadow stage took about 12.5 to 13.3 seconds. Labels include other work performed during those intervals. Both corrected builds had no zero decoded byte entries among recorded in-game resources.

The combined trial also separated facility draw indices by pass and batched seven compatible rider depth draws. TypeScript and 80 focused checks passed. A separate Windows trace showed integer texture uploads fell from 1.45 to 0.03 per moving frame, with about six fewer draw calls. The tablet did not show an improvement. Because the rides were consecutive, this does not establish which change caused the slowdown. The combined trial is excluded from this fix. Per-build hashes and metrics are in PERFORMANCE_BASELINE.json. No Mac Metal pass or production release is claimed.

### Scheduling diagnostic

A separate High run alternated groups of four frames with and without an explicit flush after the shadow pass. Across 196 paired groups, the early flush added a mean of 4.88 ms per frame. It was excluded. A 528 ms interval coincided with submitted draws rising from 428 to 567 near Z464. The submission itself took 209 ms and the gap until the next update was about 304 ms. The timestamp after submission includes browser scheduling and other work. It is not an isolated GPU timer. The diagnostic server also recorded one interrupted response with no identified game asset. No recorded in-game resource had a zero decoded size.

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

## Explore Detroit · East Jefferson delivery on Pages · 2026-12-29

GPT-6 Codex reviewed the previous Pages assembly failure on #478. Job 162301160438 measured 1,025.8 MiB against the 1,024 MiB limit. This change uses the existing first-party asset delivery path for nine files on the street and in the separate Blender tour. The source revision is f3110240. Direct binary requests use the same resolver as the Three.js loaders. Authoring and loopback builds retain the local copies.

- The production build using all nine Pages options and the parent media revision passed, as did TypeScript and 105 focused tests. The packaging rehearsal verified the hashes of the nine local source files before removing 29,549,797 duplicate bytes from a temporary artifact. The game alone went from 341,421,262 bytes to 113,271,253 bytes including the existing shared assets. The release stamp found all five required features. Only hosted assembly measures total site size.
- The physical parent test verified 2,687 source inputs and both asset groups. The automation handshake timed out and a second attempt failed to open Safari before High started. Neither preset has a new performance measurement. The separate v10 launcher passed 49 offline tests. No device, native desktop or performance clearance is inferred.
- The requested release precedes the remaining frame time fixes. Both native 90-second rides still need p95 at or below 50 ms with zero intervals over 250 ms. Verify gallery entry, return, the four district visits and desktop Metal separately.

## East Jefferson frame pacing · draft · 2026-12-29

GPT-6 Codex reviewed the physical iPad report from 4c80d27c. Both native rides exceeded 90 seconds with no intervals above 250 ms. High reached 83 ms p95 and 160 ms maximum. Ultra reached 88 ms p95 and 144 ms maximum. Both missed 50 ms. High verified automatic entry, return and four block visits. Ultra opened the door after 2.413 seconds. A Safari inspection timeout left the live interior, return and block visits unverified.

- A replay of 92 views reduced the static bridge triangles submitted to reflections from 15,474,400 to 12,279,512. Only the outer runs beyond the reflected view are trimmed. Shadow preparation skips warmed empty commands and trims provably invisible trailing tree instances. Resolution, refresh schedules, detail and the wind shader remain unchanged.
- The terrain and rider changes keep the 120 Hz simulation. The terrain comparison matched 52,064 height and land pairs and 13,016 ground samples. A local Linux replay of 1,513 frames had identical endpoints, with median CPU time of 492.897 ms before and 362.017 ms after across nine rounds. These observations cannot predict iPad performance.
- The source replay tests reconstruct the exact prior terrain from four pinned ranges and reject altered bytes. Historical pins remain unchanged. Five startup and preload failures also reproduced on 4c80d27c. The launch fixtures now exercise pedestrian staging and cleanup. The HTML preloader handles a missing path while excluding the Blender page from game preloads.
- TypeScript and a production build using the nine Pages options passed with the parent revision for remote references. All 15 stages of the game test suite ran in two groups after restoring required checkout assets. 3550 passed and 4 were skipped. The separate Windows launcher replay retains the 20-second approach and still requires the live scene and a return to the street.
- Release remains on hold for physical High and Ultra retests at native resolution, 90 seconds per ride, p95 at or below 50 ms and no intervals over 250 ms. Both need the gallery and all four visits. Desktop Metal and release checks remain required.

## East Jefferson tablet preparation and gallery approach · draft · 2026-12-29

GPT-6 Codex reviewed the physical iPad report for parent 6291c54f. High recorded 1,513 samples with 83 ms p95 and stalls of 1,653 and 262 ms. Initial pedestrian shaders and textures appear in the matching slow frames. The High welcome took 178.03 seconds. Automatic entry from the sidewalk timed out. The next run stopped during initial rider shadow preparation before Ultra selection. There is no Ultra frame score.

- Start required tablet district transfers alongside world construction. Stage the actual pedestrians during the covered ride launch, warm both skins and return the actors to their pool. A failed load preserves proximity retry. Limit only the existing one-pixel binding pass to a primitive per binding. The normal view, shadow draws and completion gates stay intact.
- Record warmup receipts and on-demand approach state for manual tests. The route regression enters through the original threshold. It does not verify trusted keyboard delivery on Safari.
- Retain every clock boundary. A first attempt at caching accumulator objects broke access-order coverage. The revision retains live named counters. Simulated replays with the observed call totals matched at coarse and fine precision, each with 3,272,668 clock reads, plus 60 fault frames and 368 reentry cases.
- TypeScript, the production build with the nine Pages options, 18 district tests and 113 related tests passed. The local build used the parent revision for remote references and retained the existing import and bundle warnings. Cloud Chrome lost the WebGL context during the separate street preview. Game captures and video playback do not count as a device pass.
- This draft still requires new physical High and Ultra evidence, gallery entry and return, block visits, the desktop runs and release checks. No change to the 50 ms p95 limit, zero stalls above 250 ms, 90-second runs or the 180-second welcome deadline.

## Original Jefferson scene and surface transfer · draft above #478 · 2026-12-29

GPT-6 Codex used the Blender 4.3.2 source that supplied the district. This draft is based on bdba3998. It keeps the original USB candidate and production untouched.

- The prior geometry collapsed 85,497 lettering triangles to zero area. The finer sign grid preserves nonzero area for all 323,408 sign triangles. The conversion retains all 1,217,290 district triangles and all five texture dimensions. Existing degenerate faces on other objects are not counted as sign fixes.
- The scene export retains 480 additional shared meshes, 4,230,693 unique triangles before instancing, 19 additional full-size WebP maps, 1,563 trees, 35 cars, 27 pedestrian tracks, eight cuts and the fitted gallery. The separate gallery sequence checked all 12 cuts and 57 hinges against the game’s digest-pinned interior model. Lighting approximations and interactive-camera differences are documented in scripts/jefferson/README.md.
- TypeScript and 13 focused Node tests passed. The production build with all nine Pages options completed with the existing JSON import and large-chunk warnings. All 245 manifest paths resolved. The dist directory contained 348 files and 341,413,280 bytes. This is the game build alone, before the whole Pages package.
- A Chromium WebGL2 district harness rendered both storefront references, a night view, moving and reduced-motion Armory views, and the tower without a context loss. The original-set test rendered the coffee and mural cameras and timeline frames 217 and 757 in SwiftShader. Early comparison frames preceded the contrast, culling and precision refinements. The separate interior was exercised with a local copy of the exact pinned gallery pack. These checks cover rendering functionality only.
- Full gameplay acceptance is open. The parent draft encountered a software-renderer startup timeout before entering the district. No physical iPad, desktop native 90-second pass or deployed Pages package is claimed here. The 50 ms p95, zero intervals over 250 ms and High and Ultra quality requirements still apply.

## East Jefferson approach · draft above #475 · 2026-12-29

GPT-6 Codex checked the game source on top of `c57324f9`. The first packaged build used that revision for the unchanged remote film URLs. Production deployment remains on hold.

- Blender 4.3.2 exported the 219 mapped exteriors, 35 details, five surface images and two gait cycles again. The generated mesh package, images, district index and walking data matched byte for byte.
- TypeScript and the production build passed with all nine Pages settings. The initial artifact before the canopy collision follow-up contained 339 files and 319,217,847 bytes. All 242 manifest entries resolved. All 16 pinned assets and 14 startup gzip round trips matched. All six approach payload hashes matched. The build retained the existing JSON import and chunk-size warnings.
- Seven district tests passed, including the 27 routes, both real character rigs, the four dismount sites, every decoded index and the interrupted download cases. The first fuel-lane test found the map's original solid canopy. All three lanes now pass and an upward ray still contacts the roof. The three aisles were checked every quarter metre.
- The wider focused run covered the gallery, Jefferson, terrain, flight, vehicle contact and street assets. A missing sparse checkout fixture initially blocked the contact suite. The four adjacent Elmwood models were restored from matching Git blobs. The complete focused rerun passed 217 tests with the optional CPU benchmark enabled.
- Chromium WebGL2 via SwiftShader rendered 11 district views using the game geometry, signals, sidewalk, pavement, walking rigs and a test light rig. The four street views drew 10, 35, 14 and 13 district groups. The two animated Armory frames differed. Two reduced-motion frames were byte-identical and reported zero active motion groups. No WebGL context loss or shader errors occurred in this scene.

The full-game startup check used Chromium with SwiftShader on Linux and blocked external network requests. The first software renderer run exhausted the 90-second graphics preparation budget at river optics. A second run on its own reached the island shader inactivity limit. Bounded submission on software GL then cleared both stages in two runs. Software launch draw verification subsequently timed out on draw 0 of 426, then 79 of 426 after smaller initial submissions. This draft caps the remaining speculative software groups at four draws. Native rendering, the full launch view and all three-second fences are unchanged. The first playable frame and performance remain unverified at packaging time.

A synthetic click on a hidden button after the failed launch exposed an uninitialized Guide callback. Move the preparation state ahead of Guide setup and reject all six actions during incomplete startup. The callback fixture verified no early movement or retry and exactly one dismount at each of the five valid walking destinations from both title and active play. After the change, TypeScript, production bundling, the asset audit and a focused 98-test rerun passed.

### Canopy collision follow-up

The four-draw test at `121243bb` reached the rider preflight and still hit the original 3-second fence at the group starting at draw 79 of 426. No first playable frame was observed. The hosted river component check also flagged the change to the reviewed terrain source. Restored the exact parent terrain implementation and used the existing elevated-sign collision API for the station roof. The roof uses 384 circumscribed discs whose maximum edge overhang is under 21 cm. Ground travel sees only the four pump islands. All 92 follow-up tests passed locally, including the three previously failing historical source checks, all 429 roof grid intersections, pump lane clearance and the 27 walking routes. The historical source checks and their input hashes are unchanged.

These checks provide no physical frame-time measurements. Require a native 90-second High ride and Ultra ride on the paired iPad, p95 at most 50 ms and zero frames over 250 ms for each. Verify automatic gallery entry, exit and all four block visits. Keep the existing desktop Metal, hosted build, merge, package and deployment requirements. The parent timing regression documented below remains open until the new revision passes its own runs.

## Bridge and gallery follow-up for #475 | 2026-12-28

GPT-6 Codex reviewed the [hosted ride](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52419609578) of GitHub's merge tree for `12a59be9`. These are parent measurements. No performance result is available for this follow-up.

| Hosted ride | p95 | Maximum | Stalls over 250 ms | Location of maximum |
| --- | ---: | ---: | ---: | --- |
| Desktop, High | 99.1 ms | 262 ms | 1 | MacArthur Bridge, X221 Z399 |
| Emulated phone, Smooth | 33.3 ms | 299.9 ms | 1 | MacArthur Bridge, X224 Z404 |

Desktop submission used 5.7 ms of CPU in the preceding callback. On the phone emulation that figure was 314.1 ms. This suggests a useful shared staging area but does not establish a common GPU cause. The separate desktop diagnostic pass peaked at 616.4 ms at X141 Z255. The physical v3 rerun stopped on a revision mismatch before building. The v4 archive matched the draft and base references, and all 2,643 build inputs passed its byte verification against the draft.

### Candidate changes and local scope

* Stage the active camera, rider, lights and traffic at the observed crossing under the selector on ANGLE Metal. Keep the later spans. Safari reporting Apple GPU retains its own preparation path. Measure any extra launch time when retesting.
* Use the scoped desktop rider queries and the river and shoreline changes from #466 at `18c98513` to avoid redundant vessel descendant walks, wake index rewrites, and rock visibility checks.
* Dispatch the first uncovered software shadow batch in pairs and preserve all draws, the fence and the original timeout. Missing GPU completion remains a failure.
* Capture the first main-canvas interruption before the automatic reload obscures the failure. In the Yacht Club gallery, distinguish a failed wait, loss of context and timeout. The preceding runs reached seven of eight stops and did not distinguish the outcomes.
* Isolated desktop staging passed 85 focused checks. The separate software preparation change passed 84 focused checks. Strict TypeScript passed on the isolated desktop and water changes together and on the isolated software change. These groups overlap. Follow-up logic checks covered the desktop and touch lane positions, ten simulated fence outcomes and the main-canvas loss observer. These checks are independent of the full game.
* The workspace went offline before the combined revision could be built. Require a fresh type check, full suite, build, desktop Metal, real iPad High and Ultra with 3D gallery return, hosted galleries and packaging. Keep 90-second p95 at most 50 ms with no intervals above 250 ms. No live rollout.

## Native iPad retest and gallery handoff | 2026-12-28

GPT-6 Codex reviewed the physical M1 Safari report for `42b3ad754759ccb66208cbb9031c59dc2cf95860`. Each ride covered 1,243 m in the foreground for about 91 seconds under trusted input. Both started and ended at native 2388 × 1480. All three Ultra 4K surfaces were present. The previous five intervals over 250 ms did not recur in these two samples. Neither ride met the 50 ms p95 requirement.

| Parent ride | Welcome | p95 | Maximum | Over 250 ms | Render submission CPU p95 | Walk after the ride |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| High | 171.408 s | 85 ms | 245 ms | 0 | 31 ms | Door at 2.401 s, ready at 14.276 s, street return confirmed |
| Ultra | 177.552 s | 89 ms | 193 ms | 0 | 35 ms | Safari inspector reported WirError during the gallery check |

The parent also signaled ready for fallback photos. High therefore lacks proof of a 3D entry. The Ultra result does not isolate a failed door, renderer or inspector command. The submission timings measure CPU work only. Neither this report nor the local tests establish GPU timing.

### Follow-up in this draft

* The sandbox reports a separate photo state. The visit patches three verified markers in the digest-pinned HTML and supplies it as a Blob, avoiding a full payload edit as text. Closing releases the URL. Larger menu and return controls accommodate the tablet layout while fonts load.
* Adapted selected #466 work for static garden, woodland, flora, bridge and dialog processing. Frozen transforms now include the static gallery block. Bridge bounds use smaller groups and the depth pass requires a matching queue and unchanged assets. The original color passes and quality settings remain. The changes need measurement on the tablet.
* Strict TypeScript, a game build with all nine Pages flags, the historical contact check and 93 focused cases passed locally. The 15 standard test groups passed 3,544 checks with four skips. All three opt-in CPU checks passed when run separately. One Windows-specific check remains unrun on Linux. Counts overlap.
* Isolated Chromium with software WebGL opened the pinned room on both sides, confirmed the live canvas, checked all 16 kitchen, 12 bar and 9 zero-proof entries, returned to the street and rejected reuse of the revoked URLs. A truncated download and forced loss of WebGL availability did not produce a 3D success. A separate touch test at 1194 × 740 and DPR 2 used the photo fallback to exercise the same menu controls. All three tabs selected the expected lists. The close target was 48 × 48 and the street return was 136 × 48 CSS pixels. These are functional checks only.
* The parent hosted [environmental review](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52412460962/job/162127623462) lacked a confirmed GPU frame at the Yacht Club. The [cinematic review](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/52412460882/job/162127618786) reached an error state during startup. Both need fresh checks.

Release remains on hold pending full hosted checks and packaging, desktop Metal, and fresh native M1 High and Ultra runs with 90 seconds each, p95 at most 50 ms, no intervals over 250 ms, a verified 3D entry and a street return.

## Explore Detroit storefront and M1 bridge follow-up | 2026-12-28

GPT-6 Codex reviewed the physical M1 Safari report for parent `cc3166c17bea24047daaad660fdf46f4104a156b`. Both trusted forward rides lasted over 91 seconds and covered 1,243 m. Selecting Native yielded 1791 × 1110 instead of the expected 2388 × 1480. All three Ultra 4K surfaces were resident.

| Parent run | Welcome | p95 | Longest frame | Over 250 ms | Serengeti |
| --- | ---: | ---: | ---: | ---: | --- |
| High | 170.114 s | 85 ms | 752 ms | 3 | Doors at 15.429 s, interior at 15.960 s, street return confirmed |
| Ultra | 177.566 s | 87 ms | 807 ms | 2 | No automatic entry within 20 s |

The longest intervals followed costly shader queries on the patrol Mustang and Chrysler around X148 Z268 and X249 Z449. These events alone do not account for the missed 50 ms p95. The report lacks a frame trace for the later Ultra walk. A slow-frame replay showed that the 10 m approach can exceed the time limit with the existing 50 ms simulation step cap.

### Changes under test

The Guide starts the on-foot visit 4.6 m from the front, compensating for the dismount offset and keeping the original navigation marker. The entrance still requires actual inward movement. The native scale, covered traffic preparation, patrol batching, contact reads, sky and asphalt work adapt selected changes from #466 at `2d499671`. The test fixtures now include the gallery and the current settings. The original performance limits, historical fixture hashes and full-resolution Ultra assets remain in force. A separate experimental compiler queue edit was dropped after it failed historical source checks.

### Local checks

* Strict TypeScript and 307 focused tests passed. Across the 15 standard game test groups, 3,533 tests passed and 4 were skipped. The first 12 groups ran via npm test. The wildlife group initially lacked its workflow file in the sparse checkout. After restoring that file from the same revision, the final three groups passed separately. The three optional CPU benchmarks also passed separately. Windows path handling remains platform-specific.
* The production game built with the nine Pages flags and the unchanged reel pinned to the parent commit. Game dist totaled 311,758,907 bytes before complete site assembly. This does not certify the full Pages artifact.
* A Guide fixture checked startup deferral, label, travel and dismount. Real movement on the mapped block triggered entry in under 20 seconds at simulated 2, 3, 5, 10, 30 and 60 fps. The 10 m sidewalk route and both door pairs remain covered.
* Chromium 140 with SwiftShader rendered the isolated block at 2388 × 1480. Closed and open door frames were inspected. The walker entered on the left without a WebGL error. In 10 separate 640 × 384 shader comparisons with fixed inputs, the five asphalt and five sky outputs matched the parent byte for byte. This covers specific shader cases only.

Keep the draft open. The new commit needs native M1 High and Ultra tests for full resolution, 90-second p95 at or below 50 ms, zero stalls above 250 ms, gallery entry and street return. Full-game visual and desktop Metal checks, Pages validation and the other hosted checks still apply.

## Explore Detroit guide | 2026-12-28

GPT-6 Codex added Serengeti to the destination list and minimap on draft ded0559. Local strict TypeScript and 43 targeted Jefferson and gallery tests passed after restoring the matching RideCore and Elmwood sources. A simulated Guide check covered selection, label drawing, startup deferral and on-foot arrival. Overview bounds include the player and storefront at six sampled east-west positions. Full game browser, 90-second ride and physical iPad checks remain pending.

## Automatic gallery doors | 2026-12-26

GPT-6 Codex tested the door changes against the Serengeti draft at 70758b7. Both arches open on approach and forward motion selects the corresponding side of the gallery. The matching interior stays in a separate sandboxed view. On a cold visit there can be a short wait at the entrance while the gallery loads.

* Strict TypeScript and all 43 targeted Node tests passed across serengetiBlock, serengetiExterior, jeffersonBuildings and jeffersonTravel. Checks include the Guide dismount, uninterrupted forward movement, both openings, the central pier, lateral passes and return without re-entry. The block uses 10 opaque meshes and 52,077 triangles.
* Chrome displayed the approach, open doors, gallery and return to the sidewalk in the separate street preview. Simulated keyboard and joystick inputs also reached the interior without an entry button. The preview used local copies of the pinned assets. Catalog validation found 37 items and a compressed walk of 12,934,386 bytes.
* Full game media delivery, production Pages size, desktop 90-second ride, High and Ultra comparison and physical M1 iPad testing remain pending.

## Serengeti Galleries and East Jefferson block | 2026-12-26

Draft work by GPT-6 Codex on a local game source snapshot with touched files refreshed from 64310cae5f55dfb55eab83e05fdd6347b6e062c3. The six district footprints keep their city collision records. The new scene uses 10 opaque meshes, 52,461 triangles, 34 street furniture collision shapes and no new light objects. The Guide arrival and RideCore walking simulation reached the on-foot prompt at the arched entrance. The five neighbors are exterior reconstructions. Interior layouts and prices are proposed.

* Strict TypeScript passed. Node 24 passed 39 tests across serengetiBlock, serengetiExterior, jeffersonBuildings and jeffersonTravel. The last pavement change needed an arrow function to retain the canvas context null check in TypeScript. The corrected build passed.
* Local DOM simulation checked opening on demand, canceled requests, wrong-frame messages, playback controls, object URL disposal, error retry and return to the street. The gallery simulation exercised 37 menu items, quantity and subtotal updates, receipt, all 15 views, stairs and the tour. No payment or order leaves the scene.
* The separately pinned walk weighs 12,923,663 bytes compressed. The H.264 film weighs 4,866,013 bytes. Both local payloads matched the uploaded git blob identifiers and the runtime integrity checks. Run `node media/Serengeti/catalog.mjs` from the repository root to validate the menu and print hashes.
* The local esbuild comparison grew from 8,385,186 to 8,423,239 bytes including the new CSS. The same existing CSS, WebP and Supabase runtime were external in both comparisons because this snapshot lacks their full build inputs. This is an estimate.
* Pending before release are production Pages size, real browser delivery, a full 90-second desktop ride, High and Ultra verification and a physical M1 iPad check. No changes to release limits or graphics settings.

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
