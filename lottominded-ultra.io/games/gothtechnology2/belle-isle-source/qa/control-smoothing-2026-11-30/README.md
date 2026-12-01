# Hover bike and wheel control smoothing

Implementation checkpoint: November 30, 2026. Baseline: `cf47a5e04e8951dcab4fd6d33de8517922234bb2`.

This change replaces abrupt movement commands with a brief, damped transition while retaining full steering authority, speed limits, deliberate braking, and collision protection. The user subsequently authorized finishing verification, merging, and publishing this control update. Release remains subject to the repository's existing checks.

## Movement changes

### Hover bike

Steering and classic thrust now use the existing closed-form critically damped spring inside each controller's fixed simulation step. Steering onset, reversal, and neutral return have separate response rates so a soft initial turn does not leave a prolonged turn after release. Keyboard, touch, and co-op commands enter the same controller.

Drone movement now eases toward the requested velocity and decelerates smoothly on ordinary release. Deliberate braking remains immediate. The original 14 m/s² powered acceleration bound remains. The altitude spring already uses near-critical damping (stiffness 15, damping 7.8), so it was retained; the new damping addresses the abrupt horizontal commands.

Cruise cancellation previously restored stale drone velocity, causing a large speed discontinuity. The dormant drone response now follows actual world momentum during cruise and resumes from that momentum on cancellation.

### Electric wheel

Motor acceleration now eases in through a critically damped response bounded by the original launch jerk. Release uses a faster response and retains the original release jerk. Deliberate braking uses the original torque sequence exactly, including brake-to-stop and neutral-before-reverse behavior.

Normal steering uses `.36x + .64x³` after the existing inner deadzone, replacing `.48x + .52x³`; the first-person curve is also gentler around center. Both still reach exactly full lock. The existing bank and yaw springs remain, avoiding another layer of steering latency.

### Touch and visible controls

The shared wheel joystick now has a continuous 10% radial deadzone and a gentle quadratic response, `0.8r + 0.2r²`. The old exponent of 0.92 amplified small thumb movements. Hover touch uses the same continuous radial remapping with a linear output because its physics already applies a cubic curve. Race and co-op wheel/hover sticks use the corresponding calibration. Existing gamepad and VR adapter deadzones and neutral rearming remain intact.

Hover fan pods and handlebars use filtered steering, eliminating the raw-input fan snap. Pointer ownership, cancellation, held buttons, and existing reduced-motion handling are retained.

## Safety and lifecycle

- Brake, reverse, and cruise cancellation use the immediate requested action.
- Stop, reset, mode changes, course starts, landing, collision stops, dismount, pause, and focus loss clear the appropriate stored command state.
- Wheel focus clearing retains physical momentum and bank while discarding held motor and steering demand.
- Wheel authoritative snapshots include the new motor response; older snapshots initialize it from their existing motor value.
- Hover collision sweeps now include every nonzero displacement. This prevents a very small eased launch from repeatedly bypassing the previous 0.00001-metre cutoff. Collision radii, heights, and stopping margins are unchanged.
- The change does not reduce geometry, textures, scenery, resolution, shadows, reflection quality, or vehicle speed limits.

## Measured response

These are deterministic CPU simulations using the actual controllers on clear, flat terrain at 120 physics steps per second. A simulation step is 8.33 ms; these numbers do not measure native input latency or rendering performance.

| Measurement | Baseline | Candidate |
| --- | ---: | ---: |
| First hover steering step, absolute yaw rate | 1.0500 rad/s | 0.01840 rad/s |
| Largest yaw-rate increment during hover onset | 1.0500 rad/s | 0.07679 rad/s |
| First hover throttle step, acceleration | 10.0000 m/s² | 0.08137 m/s² |
| First wheel throttle step, acceleration | 0.18333 m/s² | 0.02260 m/s² |
| Touch output at 20% displacement | 0.14314 | 0.09136 |
| Wheel steering output at 20% input | 0.08013 | 0.06117 |
| Full wheel steering output | 1.0 | 1.0 |
| Drone ordinary release below 0.1 m/s | Instant snap | 0.292 s |
| Drone cruise-cancel speed discontinuity in the tested handoff | 18.0091 m/s | 0.01421 m/s |

Hover reversal crosses neutral in approximately 58 ms in the test. Full-turn release adds about 2.06 degrees of controlled settling and is effectively settled by 250 ms. Wheel motor demand reaches about 94% within half a second. From full motor demand, release falls below 0.05 m/s² by 300 ms and below 0.001 m/s² by 400 ms.

Classic hover braking loses exactly 1.8 m/s in the first 100 ms in both versions. Drone deliberate braking retains zero speed and displacement in its first braking step. Wheel brake torque and speed traces match exactly from identical starting snapshots. Ordinary wheel release adds only 0.01643 m/s of integrated residual motor impulse versus baseline, approximately 1.9%; peak additional speed is 0.732607 versus 0.731539 m/s.

## Verification at this checkpoint

- TypeScript check: passed.
- Production build, including existing lossless asset packing: passed.
- Independent baseline/candidate response checks: 12/12 passed, including 30/60/120 Hz trajectories, reset, pause, cruise transition, and authoritative snapshot replay.
- Wheel response tests: 12/12 passed, including additional 90/144 Hz cadence checks, braking, release impulse, independent actors, collision, and remount.
- Existing wheel controller and race physics tests: 22/22 passed, including bridge and building access plus all complete island race routes.
- Hover controller, drone, cruise, and transmission tests: 37/37 passed.
- Co-op and flight collision tests: 28/28 passed.
- Fresh final-source hover courses: 4/4 passed, including both full-island hover circuits, with original limits and collision assertions.
- Touch/co-op/VR input tests: 56/56 passed.
- The first complete runner execution reported 2,100 passed, one failed, and four skipped. Its only failure was the immutable-runner hash guard: registering the new wheel tests directly in `run-tests.mjs` changed that protected file. The runner was restored byte for byte, and the new tests were registered in the existing `package.json` post-runner test chain. The unchanged contact/runner safeguards then passed 12/12. The final complete CI result and release checks are recorded in the pull request; targeted counts above overlap and must not be added as a total.

The bounded local browser smoke did not reach gameplay: the real built game remained on its loading screen through the unchanged 120-second startup budget. It recorded no JavaScript errors or failed requests; its failure screenshot also exceeded its 20-second limit. No keyboard or pointer gameplay checks ran. This is an incomplete browser acceptance result, not a gameplay pass or evidence identifying a controls regression. It does not replace the existing release browser workflows or native sustained-performance gates.

## Reproduce and inspect

From `belle-isle-source/game`, run:

```sh
npm run check
npm test
npm run build
node scripts/compare-control-response.mjs
```

The comparison reads the pinned baseline from Git and writes reports to `game/output/control-comparison`. `CONTROL_COMPARISON_BASE` and `CONTROL_COMPARISON_OUTPUT` may select another baseline or output directory. The command exits unsuccessfully if any candidate comparison check fails.

- `comparison-summary.json`: concise measurements and individual check results.
- `control-comparison.json`: all sampled values and SHA-256 fingerprints of the measured controller sources.
- `interim-findings.md`: retained unfavorable early release/brake measurements and the original drone cruise defect.
- `browser-smoke.json`: retained incomplete local browser attempt.

Production merge, deployment, and live-version verification must be assessed from the corresponding GitHub workflow results and published commit identity.
