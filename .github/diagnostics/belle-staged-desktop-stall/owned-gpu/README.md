# Owned GPU native stacks: additive diagnostic, C3 input

This source adds a separate native stack observation to the original full #271 ride. It is based on published PR288 `77b97fee4cd8f9a69422a95e8dcdb1ba603d4d5c`, tree `719a154e922ec2174fed49cb36a04a53bbbe8e5f`. Its workflow YAML and real application/build input remain exactly PR288: C3 `6449eaa35a1dca826447dfe7d18e55427b51e5a3`, tree `54fe7d2f1af7dead0d138b8d56d73b9ba6c44d91`, staged artifact `15272129512`, ZIP SHA-256 `8a19fb93e9dbbec753ffd6d7fd3afba517d8be1700653e184ce8ff0e7e625676`.

## Separate correction of the retained PR292 setup failure

Published PR292 `db75e036ae9f3d32e1dae2dbdd818ebe16ff71d6`, tree `6cc2afd744a3425fd138bd8a3b834ac5d4271de0`, remains unchanged. Its original strict profile and trace collection passed, but the additional GPU observer was unavailable before supervisor launch. The retained observer JSON has SHA-256 `ffa3bc20de4dcc29e1a1c785c043bd9c00d861e188f2aafab01c63bfdc48ee3c`. It records two setup errors: the zero-argument renderer-probe page was mistaken for the game page, and the GPU helper path predicate rejected metadata. No supervisor or native sample was produced. The rejected raw process row was not serialized, so that old executable, UID and start identity remain unknown.

This separate source variant keeps the same direct PR288 parent and changes only the supplemental setup, metadata retention, related validation/tests and this explanation. The original driver first creates and closes `browser.newPage()` as a WebGL probe, then creates the exact desktop game page. The new binding recognizes that exact ordered pair, requires the probe to be closed, and verifies the returned page/context/browser aliases, exact options, actual viewport and original observer target. It does not skip arbitrary pages or accept a viewport match alone. The original observer installs its asynchronous hook first; the supplemental completion hook receives the same returned page and preserves the preinstalled promise. Later GPS uses an isolated context's `newPage`, outside this two-call browser API sequence.

The helper check accepts only four Chromium-defined names: `Google Chrome Helper`, `Google Chrome Helper (GPU)`, `Google Chrome Helper (Aperitif)` and `Google Chrome Helper (Aperitif GPU)`. The exact matching app and executable must be inside the owned application's `Google Chrome Framework.framework`, through `Helpers` or its numeric/`Current` version directory. Traversal, extra nesting, another framework/app, renderer/alerts names, mismatched inner names and ambiguous process-type flags are rejected. CDP PID, ordinary UID, direct parent, unique `--type=gpu-process`, and stable start identity remain mandatory. This finite family establishes legitimate source possibilities; it does not identify the lost PR292 path.

Every fixed-PID `ps` result is now saved before parsing or validation, including stdout, stderr and execution errors. Three separately named files cover main-process preparation, supervisor preparation and the post-sample identity check. Each has at most four fixed process queries, restricted to the owned browser and GPU PIDs with the existing timeout/output limits. Rejected values remain available. Persistence failure prevents sampling. Final validation replays the successful raw query rows, checks request order and all cross-links, and binds them to the sampler identity; a saved success flag alone is insufficient. These are source-bound diagnostic receipts, not independent operating-system attestation.

The exact PR292 lifecycle function, supervisor lifecycle and all numeric limits are conserved by tests. No native run of this corrected setup has occurred merely because its source contracts pass. Its eventual result cannot replace PR292's unavailable outcome.

### Pinned helper-selection evidence

PR292's actual browser identified Chrome `158.0.8127.89`, revision `1de57fa19722fa6d6841d4f596c394d015580656`. The matching official Chromium tag provides these primary sources:

- [GPU process selection](https://chromium.googlesource.com/codesearch/chromium/src/+/refs/tags/158.0.8127.89/content/browser/gpu/gpu_process_host.cc), blob `1b29f20028bf25a1f6fa1084c05b4917f87313e4`: GPU process creation selects the GPU or normal helper by `IsSwiftShaderAllowed`, then adds the GPU process type.
- [Child helper naming](https://chromium.googlesource.com/codesearch/chromium/src/+/refs/tags/158.0.8127.89/content/browser/child_process_host_impl.cc), blob `b88914c13590e3d22804b7131f9224bd76f63faf`: the Aperitif feature and normal/GPU choice produce the four allowed names with matching app and executable names.
- [Helper suffixes](https://chromium.googlesource.com/codesearch/chromium/src/+/refs/tags/158.0.8127.89/content/public/app/mac_helpers.gni), blob `fee0e6ca014154e211e027d1a3499e5ff96a6c21`, and [Chrome bundle layout](https://chromium.googlesource.com/codesearch/chromium/src/+/refs/tags/158.0.8127.89/chrome/BUILD.gn), blob `06bfcf5a90d093b9ac8e255e93ef2ffd0a00421e`: the framework packages these helper bundles and their exact inner names.
- [SwiftShader permission predicate](https://chromium.googlesource.com/codesearch/chromium/src/+/refs/tags/158.0.8127.89/ui/gl/gl_features.cc), blob `d35e3fcf5f4d3f68df30bc04c940bdb7d2e803d5`: when compiled with SwiftShader support, the unsafe-SwiftShader switch permits the GPU helper; `--no-sandbox` is not this predicate's selector.

The integrity-pinned installed Playwright `1.61.1` source supplies the default unsafe-SwiftShader and no-sandbox flags for the unchanged launch options. The retained native `SystemInfo.commandLine` actually contains both flags. This evidence does not reveal the rejected GPU process path, the active Aperitif feature, or its build configuration. No launch flag or sandbox setting is changed here.

The retained uninstrumented C3 p95 failure and separate PR288 strict failure remain failures. Native collection of this new observer has not occurred merely because its source and local synthetic tests exist. A later route-script-only application revision remains a different source identity, even if its compiled rendering bytes are proven equal.

## Exact integration and source conservation

The preload gains one explicit import and one synchronous installation call after the original observer is installed. The original observer, parser, validator, archive implementation, strict driver, GPS, all 39 original tests and all native workload/quality/coverage settings are unchanged. Neither the original 90-second ride nor its requested 1 ms renderer CPU profile, full trace, categories, 256 MiB buffer or 60-second post-stop collection is shortened or replaced.

All 27 parent diagnostic files are preserved with Git blob/SHA-256 identities. The child requires sole parent PR288 at the existing depth-two checkout. Five compact raw Git tree objects and the historical commit bytes prove the inherited 12 historical files without assuming that a third commit generation is fetched. The previous binding tests keep every native conservation assertion; the former literal preload identity expectation becomes an exact projection that removes only the two declared added lines. New negative controls and lifecycle tests run through the existing supplemental test command. The workflow itself is byte-identical.

## Owned process and native input boundary

Only the single `GPU` PID returned by the original browser's CDP `SystemInfo.getProcessInfo` can be selected. A fresh response must agree with the original response. PID-specific `/bin/ps` reads then require the ordinary runner UID, a stable process start identity, the exact Chrome app executable, GPU helper executable/type, and direct parentage to that owned browser. The same identities are checked again in the independent supervisor and after capture. Unexpected process topology, restarts, ambiguous inventory or unavailable metadata are explicit unsupported outcomes. There is no global process-name scan or alternative target selection.

The original first W-down call must complete after the original trace is armed. The sidecar observes completion without awaiting its work in the driver. Heartbeat W-down calls cannot trigger another sample. The only sampler command is:

```text
/usr/bin/sample <verified-owned-GPU-PID> 50 10 -f <separate-evidence>/sample.txt
```

It requests 50 seconds at 10 ms intervals. Sampling must start within five seconds of the completed original W-down. A dedicated ordinary-user Node supervisor has an independent 55-second lifetime watchdog for the sampler, followed by 250 ms termination-to-kill grace. The original host also has a 60-second observer deadline. A child-process error is retained but does not establish closure: the independent deadline and kill grace remain until an actual close event. Those signals address only the spawned sampler handle. No browser or GPU process is signalled. No elevation, debugger entitlement, security-setting change, browser flag, extension enabling or additional native input is used.

The sampler normally finishes well before the original 90-second W-up. For unexpected early W-up, the sidecar requests termination before forwarding that exact native call and preserves its receiver, arguments, promise and rejection. It cannot await termination without changing native input timing. Therefore containment is unavailable unless sampler closure was already observed before W-up was forwarded. A late or interrupted capture is retained and cannot be presented as a sample confined to the original trusted W interval.

## Evidence and failure behavior

All five host timestamps must be finite and ordered: original W-down completion, launch request, observed sampler start, observed sampler close, then original W-up request. The first four may coincide; sampler close must precede W-up strictly.

Separate evidence includes process inventories and PID-specific metadata, installed sampler identity/manual hash when available, exact command, host lifecycle times, raw native sample/stdout/stderr, exit/signal/timeout outcomes and source-bound original trusted markers. The original process exit code and strict verdict are never set or replaced by this observer. Successful diagnostic collection may coexist with the original performance failure. A denied attach, missing native stacks, wrong PID, early release, output/identity failure or invalid original trace remains explicitly unavailable.

The sample report must identify the expected GPU and browser parent and retain its call graph and binary-image identities. This checks provenance and structural usefulness; symbol resolution still needs independent review. Original raw trace and renderer CPU profile remain complete and unmodified. New native output must be inspected before inclusion in a curated evidence package.

## Overhead and interpretation limits

The 10 ms interval and 50-second subwindow bound requested sampling work; they do not establish a negligible or known performance overhead. Chromium explicitly documents substantial observer impact, including symbol-loading interference, and warns that `sample` does not distinguish idle and active stacks. Its macOS guide notes that official Chrome samples may need separate symbolization. No private symbol service is assumed and no symbol download or browser modification is performed here.

An aggregate call graph can expose Chrome/ANGLE/Metal-service or wait stacks missing from renderer JavaScript samples. It does not provide one timestamped stack per eligible frame, GPU execution timing, a causal explanation for a particular p95 interval, or a performance acceptance result. A supported source correction would still require a concrete mechanism and final unchanged uninstrumented native validation.

Primary references consulted for this implementation:

- [Chromium profiling documentation](https://chromium.googlesource.com/chromium/src/+/6fb600b01d7e50eb815d4db13217f5b01f019d3c/docs/profiling.md): native sample command shape, availability and observer-impact limits.
- [Chromium macOS debugging documentation](https://chromium.googlesource.com/chromium/src/+/2a68c4fd7cf393738d3453acf0c9e25d516c8add/docs/mac/debugging.md): sampling and official Chrome symbolization limits.
- [Node.js child-process documentation](https://nodejs.org/download/release/v25.4.0/docs/api/child_process.html): an error can describe a failed termination and does not establish process closure.
- [Apple ps keyword implementation](https://github.com/apple-oss-distributions/adv_cmds/blob/main/ps/keyword.c) and [printing implementation](https://github.com/apple-oss-distributions/adv_cmds/blob/main/ps/print.c): `comm` selects the command path without arguments; `lstart` uses the C-locale full start date. Native output is still verified rather than assumed.
- [Chrome DevTools Protocol SystemInfo](https://chromedevtools.github.io/devtools-protocol/tot/SystemInfo/): browser-owned process type, PID and cumulative CPU inventory.

Local tests use synthetic process identities, sample text, timers and child handles. They do not demonstrate that the eventual native runner permits sampling its signed Chrome GPU helper, that symbols will be useful, or that the sidecar's overhead meets an acceptance threshold.
