# Detroit River realism candidate

## Boat Club cameras and clear water · December 12, 2026

Enable `VITE_BELLE_RIVER_REALISM=1` for the five river rides. Choose a boat in the ride menu or use `?ride=jetski`, `?ride=speed`, `?ride=race`, `?ride=red` or `?ride=silver`. The Belle Isle 325 sits inside the east pier near both submarines. Its bow points away from the floating dock. On the jet ski and boats, W and S control power, A and D steer, Space brakes, R returns to the berth and F goes ashore.

Tap a view at the top of the screen or press its number. V keeps the original camera switching behavior. C recenters. Drag the scene while steering to look around. On the subs, drag in Chase to circle the hull or in Cockpit to look around from the seat. Dragging in Orbit stops the automatic pan. Scroll in Chase or Orbit to adjust distance. The periscope falls back to Chase when the surface is out of reach or blocked.

| Key | Jet ski, hydroplane and offshore boat | Seabreacher and silver sub |
| --- | --- | --- |
| 1 | Chase | Chase |
| 2 | Cockpit | Cockpit |
| 3 | Wide | Orbit |
| 4 | Low | Follow |
| 5 | High | Scope |

The original Blender model combines the supplied jet ski references with a stepped saddle, twin mirrors and adjustable bars. The [Watercraft Zone review](https://watercraftzone.com.au/sea-doo-rxp-x-325-review-speed-tests-prices-and-specifications/) informed its approximate 73 mph game speed. Runtime controls animate the rider, bars, levers, nozzle and impeller independently. The shared foam and spray respond to turns and surface contact. The ambient fleet uses the same foam pattern while underway.

Rebuild the model with `blender --background --factory-startup --python scripts/boat-authoring/build-ski.py -- --render` from this directory using Blender 5.2.1. The script writes the editable six-second animation, preview and neutral-pose GLB alongside itself. Copy the reviewed GLB to `src/belle/jet-ski.glb` to update the playable model.

Q dives and E rises in either sub. Clear turquoise water and open-channel fish are artistic choices. The daylight haze, underwater light and suspended particles still respond to weather and depth. Submerged cameras activate a bounded grid of nearby fish schools with repeatable paths. Beach and lagoon populations remain in place.

The underwater view samples the live surface normal map and sky radiance. Each facet refracts overhead light or reflects the water below it according to the view direction. A depth check preserves nearer fish and the hull. The reflected riverbed is an approximation using the existing scene capture, with a tinted fallback for areas outside the camera frame.

## River ride follow-up · 2026-12-12

GPT-6 Codex continued the draft locally on `upgrade-redesign` from PR #409 at `0916d3e2de7b27ebfcff7078b8dca088247bb8d1`. The original implementation and its test history are recorded below. The following changes apply to the opt-in river build (`VITE_BELLE_RIVER_REALISM=1`).

Use `?ride=red` and start in Chase view. Accelerate with W, steer with A or D, tap B at speed, then release it. Q dives and E rises. From 2.6 m or deeper, hold B for a powered breach in clear water. V cycles the cameras. The ride menu now launches the actual river even when wildlife preview is enabled. The separate dive basin is outside this work. Its simulation and assets are unchanged.

| Visual reference | River behavior |
| --- | --- |
| [Low skip and spreading wake](https://www.youtube.com/watch?v=E41kFAL0UUo&t=19s) | A tapped surface jump has a shorter arc. The wake widens behind the shoulders, separates at takeoff and restarts on impact. |
| [Dolphin jump and re-entry](https://www.youtube.com/watch?v=BG4MY_O9jQc&t=2s) | The hull dips after touchdown. A damped lift response restores the planing attitude and forward trim. Dive or pitch input cancels assisted resurfacing. |
| [Model Z on plane](https://www.youtube.com/watch?v=FLF23jkmkPk&t=459s) | Bow lift builds with relative forward flow. The stern slips outward under turning load, while the spray fans farther on the outside of the turn. |

The clips inform appearance and timing qualitatively. The 8 m/s game speed limit, collision sweeps, authored bed and clearance checks remain in place. The current is an authored game vector. Short wind waves use two filtered normal bands at 15.27 and 18.16 radians per second in the moving water frame. The five existing buoyancy samples still follow the rendered swells. No wave measurements were extracted from the edited footage.

The camera and hull now use the same water clock during the ride. Submerged chase view moves closer to keep the craft visible through the silt. A critical-angle approximation replaces skyline leakage with a lit underside where the refracted view would be outside the image. The wildlife renderer uses the same two-triangle offshore floor at −5.52 m as the standard renderer. It draws only underwater. Spray uses a fixed pool and a single draw while active. The surface trail reuses the existing boat strip. Reduced motion suppresses new spray and trail deposits. A zero-power lamp no longer requests a new lighting variant for the whole island.

## Original draft

Status: isolated opt-in implementation; native and physical-device release verification is pending. The feature flag defaults off; the new validation build explicitly enables it. Do not infer a release approval from these implementation or software-compiler results.

## Source and scope

Base: `robjasper2084/Jungle-Lotto` main `2b1deecccd7928dc99cd1e7db1f5d9cff3c1c3ca` (tree `043e9e061bc29868641bd961b08de165f309d9e7`). Integration branch: `upgrade-redesign-detroit-river-realism-20261212`.

Actual integration/review model: GPT-6 Astra Pro. Underwater and bed/foam implementation agents: GPT-6 Sol, high reasoning, as specified by the repository instructions. The change was made in isolated worktrees; no production branch or generated distribution is edited.

The implementation extends both the standard water renderer and the production wildlife-preview renderer. It changes river appearance. Exact pixel equivalence with the previous water is therefore not a valid acceptance claim; unrelated scenery, display resolution, contacts, collisions and reflection/shadow policies retain their original requirements.

## Implemented behavior

| Area | Implementation | Boundaries |
| --- | --- | --- |
| Surface | Advect existing normal detail, add filtered fine capillary normals over the existing displaced swells, and form localized boil/ring normals and aerated streaks downstream of mapped MacArthur Bridge pier noses. | Constant-cost nearest-pier calculation; no new surface draw, sampler, texture or displaced geometry. The drift is authored visual movement, not a surveyed current field or a new force on boats. |
| Reflection | Water IOR 1.333, normal-incidence reflectance about 2.04%, and Schlick Fresnel in the existing PBR, photographic/HDR and shoreline paths. | Existing sky/urban reflection sources and refresh cadence are retained. Shallow water approaches full reflection at grazing incidence. |
| Sediment and transmission | One mutable RGB absorption/scattering profile controls the main river, shallow shelf, foam and underwater view. Existing shelf depth determines above-water transmission. | Coefficients are art calibration per world metre, not sampled Detroit River water chemistry. No invented depth map. |
| Underwater | Scene-depth-bounded RGB extinction, green/brown scattering, near-field suspended sediment and short sunlight shafts. The effect reads the refracted color and matching depth coordinates. | Uses the existing full-resolution color/depth capture and single post pass, including its MSAA policy. No separate particle draw or raymarch target. The existing screen-space reconstruction cannot show off-screen objects. |
| Foam | Warm grey/tan sediment tint for shoreline wash, breakers, traffic wakes, boat wakes and hull spray; fresh aeration stays lighter. | Original geometry, contact masks, lifetimes and wake placement are retained. Foam appearance is not used to label pollution. |
| Riverbed | Procedural silt, limestone-like bands and gravel variation on the existing shelf/bed, with depth- and turbidity-attenuated caustics. | Visual material variation only. Existing topography and collision authority are retained; surveyed limestone shelves have not been introduced. |
| Sky and motion | Existing time-of-day/cloud lighting drives direct sunlight and reflected color. Reduced motion freezes the shared water clock; pause, co-op pause, blocked input and suspended XR stop fallback motion. | Optional weather remains optional. Separate scenes do not share mutable lighting or weather state. |

In the production wildlife path, the existing two-pass underwater compositor is retained. A build without wildlife opts into that same compositor when the river flag is enabled; its prior legacy swimmer alone did not have that capture/post pair.

The feature is controlled by `VITE_BELLE_RIVER_REALISM=1`. Without the flag, original water hooks and the original underwater fragment source remain intact. Lagoons keep their original optics. The legacy exterior swimmer's teal volume/CSS overlay is disabled only while the new river optics own that view, avoiding double attenuation.

## Startup and renderer ownership

River preparation runs under the existing loading state. It prepares the scene's actual linear color-capture output configuration and the lightless full-screen output materials. The same full-resolution capture target is retained for first use and later waterline crossings. Renderer targets, viewport/scissor and state must be restored after success or failure.

The island plus auxiliary preparation share the original absolute 90-second ceiling. The original three-second strict GPU draw-completion deadline, asynchronous link/reflection checks, epoch invalidation, acceptance-driver hashes and frame accounting remain unchanged. Compiling a shader does not prove that the first draw will meet the deadline. Context restoration still follows the existing full startup recovery path.

## Reproduce

From `lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game` with the pinned lockfile and Node 24:

```sh
npm ci
npm run check
npm test
npm run test:river-realism
```

To build the actual production-detail path with the candidate enabled:

```sh
BELLE_PAGES_DISTRICT_ASSETS=1 \
VITE_POLYHAVEN_ROCK_PREVIEW=1 \
VITE_JEFFERSON_ECOLOGY_PREVIEW=1 \
VITE_BELLE_LIVING_ISLAND_PREVIEW=1 \
VITE_BELLE_SPATIAL_AUDIO_PREVIEW=1 \
VITE_STAGED_BELLE_ARCHITECTURE=1 \
VITE_BELLE_WILDLIFE_PREVIEW=1 \
VITE_BELLE_RIVER_REALISM=1 npm run build
```

Supplemental shader compilation requires a machine with surfaceless EGL and GLES 3 libraries:

```sh
node scripts/detroit-river-programs.mjs /tmp/detroit-river-programs
python scripts/detroit-river-gles.py /tmp/detroit-river-programs
```

The source-capture script expands actual material hooks with the pinned Three r185 implementation. It covers original/realistic standard and wildlife water, shelf/offshore materials, foam, bed and underwater post, with both screen and linear capture output variants. The Python runner actually compiles and links these expanded GLSL pairs on EGL/GLES. This is a shader compatibility check, not a browser simulation, screenshot, or native performance measurement.

`.github/workflows/belle-detroit-river.yml` builds with the flag plus all six production visual flags and runs the unchanged original desktop 90-second acceptance driver on macOS/Chrome. Its original driver blob pin is `c722b5810a7693e5ece72ed00b4401e7cde7267a`. The workflow contains no deployment or merge step. A normal above-water ride does not establish first-dive behavior or physical M1 iPad compatibility.

## Recorded local validation

Tested runtime commit `71d055c34a6d05ea18d9c42a26f87d0fcea01972` has tree `aa99cda2a88f4bc392220dc4ecb93f346f1d76a9`. TypeScript passed. The complete game test command passed 3,203 aggregate executions, with zero failures and four unchanged skips; all 20 river-specific tests passed. The production-detail build with all six visual flags plus the river opt-in passed its existing lossless packing checks. All 76 expanded shader pairs compiled and linked on Mesa GLES 3.2 / llvmpipe, and the final integration regenerated those exact sources. Detailed results are in `TEST_RESULTS.md`, `PERFORMANCE_BASELINE.json` and `docs/detroit-river-gles-report.json`.

The local runtime has no usable Chrome binary or physical M1 iPad. The GLES check did not render pixels. Native performance and visual acceptance therefore remain pending.

## Required visual and release review

Before enabling the feature in a release, capture actual High and Ultra gameplay on the exact candidate: clear sun, overcast, rain, sunset and night; nadir and grazing surface angles; shoreline, near/far patch seam and bridge pilings; stationary and moving hull foam; shallow/deep water and first waterline crossing; and reduced motion. Compare stable views to ensure unaffected scenery, architecture, shadows, reflections, contact geometry and collisions remain correct. Water itself intentionally changes.

Retain the original 90-second foreground run, desktop p95 at most 50 ms (preferred 40 ms), zero intervals over 250 ms, strict startup checks, physical M1 iPad evidence, and final complete Pages package at most 1,024 MiB. No local software GLES result certifies any of those native limits. First-submersion capture allocation/draw cost, High/Ultra pixel review, and later vehicle/light topology changes need native evidence.

## Environmental references and calibration limits

- [Detroit River Canadian Cleanup aesthetics assessment](https://detroitriver.ca/wp-content/uploads/2022/02/BUI-11_FINAL_DR-Aesthetics-Assessment-Report_withappendix-FINAL-ua.pdf), published 2014, observations from 2011–2013: describes blue/blue-green water in sunny conditions, grey under overcast skies, and variable turbidity. Natural foam can be tan/brown or white. The report did not find a consistent local rainfall/wind relationship in its measured turbidity series. The candidate's bounded weather response is an artistic control, not a fitted forecast model.
- [USGS measured and modeled velocities near Belle Isle, 2014–2017](https://www.usgs.gov/data/measured-and-modeled-water-velocities-detroit-river-near-belle-isle-2014-2017): supplies measured depths and velocities plus modeled shear/vorticity around reef remediation. These data have not been imported into this candidate. A surveyed spatial current or bathymetry update needs a separate source/coordinate/collision review.
- [Physically Based Rendering, transmittance](https://pbr-book.org/4ed/Volume_Scattering/Transmittance): basis for exponential attenuation. The implementation is a bounded artistic approximation of an absorbing/scattering medium, not a full multiple-scattering or hydrodynamic solver.

Industrial surroundings influence the rendered reflections through the existing scene and sky. No blanket pollution tint or invented contamination classification is applied.
