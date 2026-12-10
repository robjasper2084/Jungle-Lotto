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

The [#398 sustained run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48521660201) and [#400 sustained run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48531600453) independently identify the same rider-shadow stage on desktop and emulated phone. Both full-mode pairs recorded zero gameplay frames. #398 had 2 unconfirmed program links on each device. #400 had 5 on desktop and 4 on emulated phone. The reports do not identify an individual shader as the cause.

On #400, deterministic regression tests demonstrated the delayed paint and late fence on `baac3b7a`. Candidate `13e6c57d` passed 49 targeted checks and `tsc --noEmit`. These include a permanently pending fence, cleanup, context loss and the evidence summarizer. The classic and V3 driver blobs still match `c722b5810a7693e5ece72ed00b4401e7cde7267a` and `98b3746fbee0366667bc25499fbb77503eccb33f`.
