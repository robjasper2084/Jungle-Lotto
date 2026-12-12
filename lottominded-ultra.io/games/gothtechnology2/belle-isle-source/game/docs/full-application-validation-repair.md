# Full-application validation repair — 2026-12-11

## Current-main integration — December 11 evening, 2026

The original repair below remains historical evidence for `e7f88cc4`. Its remote
Pages run passed application and browser validation, then failed while joining
the reference corpus into one oversized JavaScript string. The associated native
rides subsequently failed at GPU startup before collecting frame-time samples.

This continuation integrates production
`2b1deecccd7928dc99cd1e7db1f5d9cff3c1c3ca`, which contains #401, #403 and #404,
into the reactive candidate. Six textual conflicts are resolved. The existing
bounded reference scanner and independent inventory audit are retained directly
from production. Its startup ownership, shader-link checks, covered preparation,
classic acceptance driver and separate Flight V3 driver are also retained. The
original native GPU completion deadline remains 3,000 ms.

The later #404 aquatic-control delta integrates cleanly and its focused controls
pass 26 tests. Its world bytes match the #403 base. The same four aquatic world
edits are replayed onto that base. A new, separate
whole-file-pinned receipt maps merged world `4ce702dc75c2c24814921c1b0e82e36c4f35450d`
back to current-main world `e71334441f8cf897e607572f53cd4a41f4e78f53`.
The old aquatic receipt and all production/GPU/ownership receipts remain byte
identical. Tests exercise both the legacy and merged inputs, 42 aquatic mutation
cases, all 36 original production-region controls and 18 whole-file controls.
Runtime and native drivers always execute the actual source.

On Linux, Node 24.24.0, the complete `npm test` command exits 0 with
**3,246 passes, zero failures and four unchanged skips** across 13 invocations
(3,250 executions). The protected original runner contributes 2,284 passes and
the four existing skips; its original Git blob remains
`3b56571380a6a64ff4c04b53853e226a51fe8f6f`.
TypeScript passes. Separate checks pass: 26 projection/readiness tests,
7 startup tests, 40 reactive/aquatic/camera tests, 38 driver/diagnostic tests,
122 packaging/release-contract tests and 37 shared graphics-policy tests plus
their typecheck. The storefront production build also passes.

The tested pre-documentation tree is
`69f8422fa16d04a2a985c5743457b8b7bdf6d818`. Subsequent changes before publication
record these results in documentation only. Full exact-commit package assembly,
native timings, whole-game High/Ultra comparisons and physical iPad checks are
separate gates; their latest receipts are linked from PR #406. No native startup
or p95 pass is inferred from these functional tests.

## Purpose and evidence

This repair resolves the 21 application-test failures recorded for the reactive
fish/activity candidate `bb5129bc8a08f2d12b8b386dfddd02b77393db3b` in
[Pages build 48848063053](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48848063053/job/150205765900).
The same failure set was present on production base
`ca26f829f311adc5f39cd6024e7a35938ca627e9` in
[build 48376700355](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48376700355/job/148575188375).

The original runner recorded 2,218 passes, 21 failures and four skips. The
failures prevented subsequent commands in `npm test` and the build from running.
All 21 now pass in the complete application run. `npm test` exits successfully
with **3,135 passed, zero failures and four existing skips** across its twelve
test groups (3,139 test executions). The original runner itself now records
2,242 passes, zero failures and the same four skips.

This is a validation-only change. Runtime source, models, textures, materials,
geometry, collisions, render settings and asset selection are unchanged from
the candidate. No GPU preparation deadline or performance threshold changes.

## Causes and corrections

### Fourteen retained native route and sampler failures

The historical replay loader requires exact earlier dependency bytes. Approved
production changes to GPU preparation lifetimes, world preparation hooks,
maritime presentation and geometry diagnostics had changed six dependencies.
The loader stopped on the first source-identity mismatch before executing the
retained geometry and stopping assertions.

The repair reuses the exact six-file reverse-projection receipt independently
retained in commit `13e424c8ca90293ddef0387ddf52376a606ba986`. It reconstructs
the historical dependency snapshots only inside the historical test loader.
The game and native acceptance drivers continue using the actual current source.

The receipt's Git blob is `1eb228b5c1bf2faf077c6c1b8c4b7f23c5f785c9`.
All six complete input files were checked against production Git objects; all
six reconstructed files were checked against independently stored original Git
objects. The 36 replacements require exact preimages, ordered and bounded byte
ranges, and an exact final file hash. An unrecognized source remains unchanged
and fails the existing historical assertion.

New tests pin the receipt, prove all six current-to-original reconstructions,
verify that input buffers are not mutated, and reject 54 altered inputs: one
mutation in each of the 36 declared regions plus three whole-file mutations per
file. Rejections must be assertion failures. Positive reconstruction tests
prevent an implementation that rejects every input from passing.

The original route tests, source pins, body radii, stopping envelopes, search
budgets, unsafe native fixtures, and all 256 retained C3 sweeps remain intact.

### Six world/source-authority failures

The world had acquired a reviewed production preparation stage between the
existing autonomous-world and aquatic-world stages. The historical reconstruction
chain did not recognize that intermediate stage.

The source helper now reverses the exact aquatic additions, then the exact
production preparation changes, then the existing autonomous additions. Every
stage requires its complete pinned input and reconstructs its original output.
All original authority hashes remain unchanged:

| Reconstructed stage | Original Git blob |
| --- | --- |
| Autonomous integration | `a8c6b8b3d7f7527ac30e01cb98847b61b388ae98` |
| Previously merged world | `17a528e1bafc7180e0bd7d14f1b4548e2a41b9f4` |
| Wildlife predecessor | `0c85e9069a4d098640af7ad2f0bd49b87d3b6c85` |
| Archived collision source | `d5c61693b4c4cd4be9e7d580f2942b5a958338f1` |
| Original world authority | `5dd2bdc7dc7b8703eb7f5bed184d5e7543f11bc2` |

Four additional mutations act directly on the current world: unicyclist preload,
nearby berth preparation, shader preparation, and dock camera forwarding. These
and all seven existing autonomous mutations must fail through the merged-parent,
wildlife, historical collision, and original authority checks. Existing wildlife
and aquatic negative controls remain in place.

### One startup readiness failure

Production recovery inserted `graphicsGuard.presented(gameGl)` immediately
before the existing prepared/Ready transition. The original test required two
statements to remain adjacent, rejecting the legitimate new guard.

The replacement examines the actual TypeScript syntax tree and executes the
shipped render/readiness statements. It verifies actual rendering, presentation,
the healthy-context check, the graphics receipt, the prepared/Ready transition,
graphics unlock and activity availability in the required order. The source must
publish Ready once, with the original destination count, inside the real frame
callback. Existing chooser, hover, renderer detection and resumed-loop checks
remain.

Behavioral cases cover successful startup, subsequent rendering, failed context
followed by a healthy retry, render exceptions, and presentation exceptions.
Eleven source mutations reject missing, premature, repeated, reordered or
unguarded readiness and loss of frame-loop ownership. No runtime readiness code
was changed.

## Verification

The environment is Linux with Node 24.24.0 and npm 11.21.3. The original
`run-tests.mjs` is byte-identical to the candidate, Git blob
`3b56571380a6a64ff4c04b53853e226a51fe8f6f`. The only package-script change
registers the three new production-source tests in `test:expansion`; dependencies
and build commands are unchanged.

| Check | Result |
| --- | --- |
| TypeScript (`npm run check`) | Passed |
| Retained native route/cadence/transport focused groups | 24 + 111 passed, zero failures/skips |
| Production inverse standalone tests | 3 passed, including 54 rejection controls |
| World/roof/aquatic source checks | 26 passed, zero failures/skips |
| Startup readiness checks | 6 passed, including 11 rejection controls |
| Complete `npm test` | 3,135 passed, zero failures, four existing skips; exit 0 |
| Original protected runner within `npm test` | 2,242 passed, zero failures, four existing skips |
| Wildlife within `npm test` | 188 passed, zero failures/skips |
| Seabreacher within `npm test` | 115 passed, zero failures/skips |
| Build with the Pages feature flags | Passed, exit 0; landmark and startup compression roundtrips passed |
| Greater Detroit graphics policy and TypeScript | 37 tests passed; typecheck passed |

The four existing skips in the original runner are a Windows-only path-spelling
case and three explicitly optional CPU microbenchmarks. This repair adds no
skips and does not turn native or physical-device acceptance into a unit-test
pass.

The build used the Pages job's district-assets, Poly Haven, Jefferson ecology,
living-island, spatial-audio and staged-architecture flags. Every emitted asset
manifest entry exists. The new validation receipt and helpers are absent from
the emitted file inventory. The build's generated street-detail timing was
verified to differ only in `buildMs` and restored before committing. Existing
JSON-import-attribute and large-chunk build warnings remain nonfatal; this
repair changes no runtime bundle source to address those separate concerns.

## Release scope

Successful automated application checks establish that the repaired validation
suite accepts the reviewed source and retains its original rejection behavior.
They do not measure native GPU frame time or establish full-scene visual parity.
This change cannot itself remove the MacArthur Bridge/Beach GPU stalls because
it changes no runtime rendering code.

PR #406 remains a draft until the other release gates pass: the complete Pages
artifact and media inventory, the below-1,024-MiB package limit, exact-source
uninstrumented 90-second High/Ultra desktop/mobile runs with p95 below 50 ms
(40 ms or better preferred) and no intervals above 250 ms, matched full-game
visuals, and physical M1 iPad sustained-play/recovery checks.

No merge, deployment, physical-device pass or native-performance improvement is
claimed by this validation repair.
