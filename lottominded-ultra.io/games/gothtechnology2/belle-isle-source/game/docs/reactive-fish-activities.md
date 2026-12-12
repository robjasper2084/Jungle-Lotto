# Reactive fish, fishing and golf candidate

## Current integration checkpoint

The candidate now includes production `2b1deecccd7928dc99cd1e7db1f5d9cff3c1c3ca`
and its #401/#403/#404 packaging, startup, camera and aquatic-control changes. The
complete integrated application suite passes **3,246 tests, zero failures and
four existing skips**. The [validation report](full-application-validation-repair.md)
records the reconciliation and retained rejection controls. Earlier image and
UI results below remain scoped to their original feature commit; they do not
qualify the newly integrated full scene.

Ordinary Seabreacher launch follows the production unified-river path. The
legacy isolated basin's fish tests and 28-fish count are retained evidence for
that isolated component, not a count or acceptance result for the main river.
Native performance, whole-game High/Ultra parity and physical iPad verification
remain release requirements. This draft does not claim that production's
startup changes have passed those gates for the reactive candidate.

## Scope and integration

This draft extends the resource-only wildlife work in PR #406. It preserves the
existing art assets, High/Ultra presets, lights, shadows, reflections, scene
geometry, collision geometry and native acceptance thresholds. New gameplay
motion and ball trajectories are intentional changes, so an unchanged screenshot
at every gameplay time is not the acceptance criterion for those new behaviors.
Matched-pose asset parity and behavior/contact checks are separate requirements.

Native fish already use instancing, three geometric LODs, frustum/range culling
and GPU tail animation. Their existing bounded population and LOD distances are
retained. No new rendering pass, shader variant, texture, model or animal count
increase is introduced. Native fish reuse a pose object instead of allocating one
per fish. The previous material-sharing and phase-upload improvements remain.

The current renderer is Three.js WebGLRenderer. True WebGPU compute would require
porting the project's custom onBeforeCompile materials, not just changing one
fish loop. Three.js documents that incompatibility at
https://threejs.org/manual/pages/webgpurenderer. GPUComputationRenderer uses float
textures and fragment-shader render passes; adding those passes is not assumed
to repair the existing GPU stalls. Neither compute migration nor speculative
terrain-occlusion removal is included in this candidate.

## Reactive schools and water inputs

The new optional school-response controller consumes at most four actual vessel
wakes and one local current sample per school per fixed 30 Hz step. It caps
catch-up work at sixteen steps, follows the existing fish simulation clock, and
does not accumulate pause debt. Current and wake responses remain inside each
school's original habitat envelope. Rejected terrain, obstacle or shelf movement
falls back to the original pose without deleting fish or widening visibility
distances. Offscreen schools keep deterministic response state for revisits.

The island passes the same player/fleet/traffic wake selection used by its water
renderer through a reusable four-entry bridge. Water datum and optional physical
source depth prevent a river or submarine wake from affecting the wrong water
body. The existing precedence of fleet, player and ambient traffic is preserved,
including an explicitly empty fleet list. The new collector removes temporary
concatenation arrays while retaining source identities and ordering.

`aquaticEnvironment.ts` exposes an explicitly **authored** river current of
(-0.12, +0.08) world metres/second, shared by island fish and fishing. Inland water
has no imposed through-flow. This is gameplay tuning, not a live Detroit River
measurement, hydrology feed, or inference that wind speed equals water current.
The separate Seabreacher training scene uses its own actual craft pose/depth and
bounded basin schools; it is not evidence of unrestricted underwater travel in
the island scene.

## Fishing

The existing four catch species retain their names, models and journal records.
Each has authored pull, burst, reel and slack characteristics. Time of day, water
body, rain, wind and current influence activity or load through bounded inputs.
The rod, bobber, reel and existing 24-point line show the resulting buoyancy,
tension, slack and load rather than adding new drawables.

Fishing integrates at 120 Hz with at most six steps per update and the original
0.05-second admitted-frame limit. Buoyancy uses the displayed water surface as
its absolute rest height. Lure drift stays inside the validated cast corridor.
Holding the reel can break the line; prolonged slack can lose a fish; managed
load can land all four species. Keyboard, touch, pointer cancellation, focus
loss, pause and reduced-motion paths retain explicit control behavior. Catch
journal storage remains `belle-fishing-journal-v1` with its original record shape
and twenty-record cap. Species values are gameplay approximations, not fishing
advice or predictions of real fish activity.

## Golf

The existing six-hole course and its visual models remain. The ball receives a
single impulse at the procedural club's contact time, with power and the new
centered-by-default contact-offset control affecting launch and follow-through.
The existing club and ring provide feedback. Reduced motion keeps the same
physics/contact time and suppresses the optional swing and pulse.

The fixed simulation uses 120 Hz, at most twelve steps per admitted 0.1-second
update. It samples real terrain normals outside the existing rendered flat
green/fringe/bunker overlays and places the ball against the actual support
surface. Flight drag uses velocity relative to the game's weather wind.
Humidity changes modeled air density; it does not imply wet turf or silently
change rolling friction. Weather comes from the existing controller. Missing
temperature/pressure use explicit 20 C / 1013.25 hPa model defaults, not invented
live observations. These are short-game approximations, not a calibrated
professional ball-flight model. `belle-golf-best` and scoring remain compatible.

## Exact reference integrity

The first resource-only native run failed before rendering on a machine-specific
dynamic pose digest:
https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48840077737.
The repair does not bless the candidate's output, weaken tolerances or remove an
assertion. Four raw production sources from
`ca26f829f311adc5f39cd6024e7a35938ca627e9` are committed as test fixtures. Their
original Git blob hashes are checked before execution. Baseline and candidate
then run on the same JavaScript runtime, comparing exact buffer bytes, pose,
bounds, material/shader state, clocks, counts and visibility. Static original
geometry/material snapshots and changed-geometry/material/pose negative controls
remain. No Git-history access or network request is needed during the tests.

A separate four-edit, whole-file-hash-checked historical projection reconstructs
the exact pre-feature `world.ts` bytes. It lets the historical negative controls
keep their original four-argument call literals after the intentional fifth
environment argument was added. Every original mutation/assertion remains; new
negative controls reject edits in the current integration before reconstruction.
At feature commit `bb5129bc`, the old historical hash expectations and existing
upstream failures were unchanged. The subsequent
[full-application validation repair](full-application-validation-repair.md)
preserves those original hashes and resolves all 21 failures with exact source
reconstruction and a behavioral startup-readiness check.

## Validation and release status

Feature verification recorded for `bb5129bc` (retained below). The subsequent
validation repair passes the complete application suite with **3,135 passed,
zero failures and four existing skips**, TypeScript, and the build with Pages
feature flags. See the [repair report](full-application-validation-repair.md)
for its exact scope and remaining release gates.

| Check | Result | Scope |
| --- | --- | --- |
| TypeScript | Pass | Complete included game source |
| Wildlife tests | 188 passed, no failures/skips | Original suite plus bounded current/wake checks |
| Expansion/activity tests | 165 passed, no failures/skips | Aquatic/deer coverage, fishing, golf, exact source inverse |
| Matched fish renders | 24 pairs; 14,745,600 RGBA pixels; zero changed pixels | High/Ultra fish modes, both motion preferences, identical pose and lighting |
| Context restoration renders | 8 exact before/after matches | Local software WebGL context loss/restoration |
| Actual-class UI checks | 6 contexts, 15 groups each; no page errors | 960x640, 390x340, 320x568; normal/reduced motion |
| Compact notice reachability | Pass | Real scroll input exposes the full Golf contact notice |

The rendered map plans 438 native fish in 28 schools. The training basin retains
28 swimming fish across four instanced draws. Hidden-fish controls confirm
nonempty pixel comparisons. The captured source hashes match the final fish
runtime files. The renderer is Chromium 158 ANGLE/Vulkan SwiftShader.

The compact UI exercise found and repaired an 11-pixel top clip at 390x340. The
initial Golf panel now fits within y=18.8125..332; longer contact notices remain
reachable within the viewport using scrolling and retain 44-pixel buttons.

Results and exact source receipts are recorded in the accompanying verification
report. Local software WebGL comparisons and compact browser layouts cannot
certify native p95 latency, full-game art equivalence, physical-device recovery,
or repair of MacArthur Bridge/Beach stalls. The full application runner and
native workflow remain authoritative; no original assertion, deadline or
performance threshold is bypassed to collect a passing screenshot.

Keep this candidate draft until the exact integrated source passes:

- The original full application checks and complete production build, with media
  inventory equivalence and package size below 1,024 MiB.
- Original uninstrumented 90-second desktop and mobile runs with **p95 <50 ms**
  (40 ms or better preferred) and **zero intervals above 250 ms**.
- Matched full-game High/Ultra scenes in the shallows, from the submersible, and
  during fishing/golf; preserved scene artwork, supporting surfaces and controls.
- The actual M1 iPad Pro checks, including sustained play and graphics recovery.

No merge, deployment, native performance pass or full-game visual signoff is
implied by implementation or isolated verification.
