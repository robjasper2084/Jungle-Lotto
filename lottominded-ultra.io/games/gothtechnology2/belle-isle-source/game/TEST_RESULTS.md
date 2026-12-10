# Belle Isle test evidence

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
