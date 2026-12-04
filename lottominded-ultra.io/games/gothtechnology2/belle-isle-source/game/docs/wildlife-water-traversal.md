# Wildlife, water traversal and Seabreacher porpoising

## Scope and access

This candidate is enabled by `VITE_BELLE_WILDLIFE_PREVIEW=1`. It adds shoreline water, fish, birds, exactly six white-tailed deer, dog commands and swimming, player swimming and rock contact, and access to the isolated Seabreacher Z dive lab. The ordinary build retains its existing scene when the flag is absent.

The Nature Center enclosure and shallow beach support geometry are authored game habitat. The six deer are a requested game population, not a claim about the current real preserve. Beach swimming is restricted to validated shallow-water entries and their supported shelf; it does not infer survey depths across the Detroit River. Geographic Seabreacher driving still requires its original coverage and collision evidence. Training porpoising does not authorize geographic operation.

Use the Guide's **Island wildlife** actions to visit the beach, the Nature Center preserve and native birds. Enable the Boerboel in Settings. Tools contains the companion command panel; close the menu to resume movement. Wildlife Guide travel uses the ordinary validated travel action and preserves an anchored dog until Come or Chase releases it.

## Player and dog controls

| Control | Behavior |
| --- | --- |
| Dog Sit, Stay, Lay | Preserve the dog's horizontal coordinate and heading, stop pursuit and pathfinding; Come or Chase releases the hold. |
| Dog Come | Recall to the player's current local game position and invalidate pending pursuit generations. |
| Dog Chase | Select an eligible nearby deer or bird, request a collision-constrained worker route, and refresh interception every 200 ms. |
| Dog Swim / Shore | Approach a verified beach entry, paddle into supported water, or return through a validated dry exit. |
| Player U / Swim button | Enter water through a supported beach route or tread water when already immersed. |
| Player C / Dive button | Dive while retaining clearance from the actual shelf or rock floor. |
| Player Space / Surface button | Return toward the water surface. |
| Player E or R / Return to shore | Navigate to a supported exit and validate the ground transition. |
| Player movement controls | Steer and move in water; body immersion selects locomotion. |
| V | Switch the normal first/third-person camera; the camera's own water contact selects underwater optics. |
| Inspect Seabreacher Z | Open the isolated dive lab while preserving the swimmer's paused position. |

Sit, Stay and Lay take priority over follow, water-route buttons and look-at behavior. A hold entered while afloat retains buoyancy rather than disabling water support. Water tags describe traversable water; riverbed, shore rocks, trees, walls and preserve gates remain physical solids. Public pet-command events carry a validated command only; coordinates and pursuit targets come from the game.

The dog switches between terrestrial gait, wading and paddling, and its wet coat dries over 30 seconds of running simulation. Paused menus, interiors and the dive lab do not advance that drying interval. Player swimming uses the existing authoritative on-foot controller through a bounded, validated handoff; a rejected handoff holds the water state instead of dropping through the normal land controller.

## Rocks and shoreline contact

Rock support samples immutable copies of the actual near-mesh triangles, using the same Float32 placement matrices as the renderer. An 8 m spatial index supports downward contact and swept queries. Near-artwork selection changes the contact profile when the authored asset changes; distance LOD and frustum culling never turn off its physical collision.

The dog uses traction 1.45 on supported rocks, body attitude fitted to four real paw supports, bounded clambers and continuous body sweeps. Four independent two-bone paw IK chains solve after the model's gait animation. Sole offsets are calibrated from the shipped skinned mesh, and stance contacts retain their world position. A continuous triangle-versus-sole-footprint query detects interior ridges that sparse point rays can miss; corrections start from the anatomically reachable solved pose. Ordinary planar contact remains within 24 queries, while complex rock contact has a fixed 68-query limit. Unsupported steep surfaces and other solids remain blocked. Exit transitions require a valid downward contact instead of assigning a terrain height across an obstacle.

For the High-quality rock interaction, use **Visit shoreline rock**, tell the dog **Stay**, use **Visit far side of rock**, then choose **Come**. The Guide resolves the current rendered artwork when used and validates both dry player destinations; it never changes graphics quality or overrides the held dog's position. The final regression exercises the actual imported rock and shipped skinned paws at 20, 30, 60 and 120 Hz, including three previously failing Stay durations at 20 and 60 Hz.

## Wildlife and water rendering

| System | Candidate budget and behavior |
| --- | --- |
| Deer | Exactly six brown white-tailed deer, including a juvenile, inside the authored fenced preserve. Idle, graze, alert and flee states; full-body boundary margins and tree avoidance. |
| Birds | 24 red-winged blackbirds, belted kingfishers and great blue herons, with supported perches, continuous startle launches and species-dependent flight/wing motion. |
| Fish | 28 planned schools containing 288 emerald shiners, 144 yellow perch, four walleye and two lake sturgeon. School envelopes stay inside validated water and below the displayed surface. |
| Shoreline | Complementary opaque river and translucent beach patches, graded shallow-water absorption, sediment detail, no overlapping opaque water cover at the beach. |
| Animal simulation | Behavior at 15 Hz, chase requests every 200 ms, at most 64 new navigation cells prepared per tick. A dedicated worker performs pursuit planning; unavailable worker paths hold safely. |
| Wildlife rendering | Frustum and distance culling, real near/middle/far instance LOD, 30 Hz matrix upload budget, bounded instance counts. Reduced motion retains behavioral state with stable poses. |
| Player underwater camera | One scene capture and one screen-space pass, displayed water contact, IOR 1.333 refraction, depth absorption and a refractive meniscus. No added blur or depth of field. |

Native species selection is based on regional habitat records, not a claim that every modeled individual occupies the mapped island today. Reference sources: [Michigan DNR yellow perch](https://www.michigan.gov/dnr/education/michigan-species/fish-species/yellow-perch), [USFWS emerald shiner](https://www.fws.gov/media/ecological-risk-screening-summary-emerald-shiner-notropis-atherinoides), [USGS Detroit River lake sturgeon](https://www.usgs.gov/publications/lake-sturgeon-response-a-spawning-reef-constructed-detroit-river), [Michigan DNR southern Michigan birds](https://www.michigan.gov/-/media/Project/Websites/dnr/Documents/Education/visitorcenters/southern_Michigan_guide_to_birds.pdf?rev=dc88af116dc04df79f1ad964ecaedc34), and the [2014 Belle Isle ecological report](https://mnfi.anr.msu.edu/reports/MNFI-Report-2014-04.pdf).

## Seabreacher porpoising

Open **Seabreacher Z · Dive lab**. In the training basin, hold Q to reach approximately 8 m depth, then hold B or the visible **Hold Breach B** control. The model must reach at least 8 m/s both vertically in world space and along the sampled water-surface normal. The airspace and exit path must also be valid.

The controller explicitly transitions through Surface, Submerged, Breaching, Airborne and Impact. Submerged ascent assists a requested launch; flight retains velocity and applies gravity at 9.81 m/s². Pitch follows the trajectory and turns downward toward the apex. Re-entry uses the relative impact angle to damp steep entries more strongly, followed by a 0.5 second continuous ramp in pilot authority. Emergency or environment-loss handling retains airborne gravity and continues recovery/effect clocks; unverified horizontal movement is stopped.

Training physics samples the exact triangles of the displaced water plane. Cinematic rendering and physics share one wave clock and wake state. Surface effects use fixed pools of 96 droplets and 12 water sheets, with at most two additional draws. The review exposes actual launch velocities, surface normal, altitude, state, control recovery and event counts for read-only evidence.

The imported cinematic controls retain the explicit native-resolution and fixed 3840 × 2160 HDR review modes. The fixed 4K target is independent of UI scaling; display dimensions are recorded separately so a 1440p window is never reported as a native 4K display. Cinematic water includes layered waves, wake displacement, sun-dependent caustics, depth absorption, particulate, localized glows and cockpit glass refraction. Terrain filtering requests 16× up to the device's reported capability. Review chrome removes the modal backdrop blur. These isolated review settings do not lower the ordinary world's 1440p quality.

## Validation and evidence

Run `npm run check`, `npm test`, and a preview-enabled build. The original test chain is retained, with `test:wildlife` and `test:seabreacher` appended. Historical collision-source fixtures remain unchanged; the additive projection is exact, pinned and tested against mutations in the new integration paths.

`.github/workflows/belle-wildlife-evidence.yml` builds the exact commit on macOS, launches native Chrome Metal at 2560 × 1440 with High quality and all current detail flags, and exercises shipped controls in normal and reduced-motion modes. Its 90-second foreground input gate keeps the existing p95 frame-time limit of 50 ms and zero frames over 250 ms. A performance failure is retained while later functional stages continue, so visual or behavioral success cannot erase a failed frame budget.

The harness records GPU-complete screenshots, normal UI actions, real worker execution, model/pose evidence, deer containment, dog anchors and recall, water entry/exit, camera immersion, breach/recovery and a separate true 3840 × 2160 cockpit capture. It rejects source/build mismatches, software rendering, scene-reduction flags, missing assets and incomplete stages. A separate native 4K viewport and drawing-buffer check distinguishes internal rendering from final display output.

The opt-in `?wildlife-evidence=1` hook is read-only. It is unavailable while real GPS follow is active and remains unavailable after real location has influenced wildlife in that session. A reload is required before recording local wildlife evidence. Game progress, network messages and ordinary performance profiles continue to use the parked authoritative simulation pose.

CPU tests and a successful build do not establish native GPU compilation, visual approval, physical-device compatibility or the sustained 1440p frame budget. Those claims require the corresponding newly generated native workflow artifacts; prior Seabreacher artifacts retain their original source identity.

### Native capture findings and follow-up repairs — 4 December 2026

[Native run 47273252534](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47273252534) tested commit `bb8e1f40e272c4f19ea0f3f96e9c98f507be4e2b` with native Chrome Metal. Both modes failed acceptance. The recorded results remain the baseline; the following repairs do not retroactively change those reports.

| Original 1440p High capture | Normal motion | Reduced motion |
| --- | ---: | ---: |
| Foreground duration | 90.3532 s | 90.3004 s |
| Frames captured and retained | 929 / 929 | 903 / 903 |
| Frame-time p95 | 150.0 ms | 149.6 ms |
| Intervals over 250 ms | 4 | 2 |
| Invalid intervals | 1 | 1 |
| Hidden time / visibility interruptions | 0 / 0 | 0 / 0 |

The six fully successful functional stages covered dog swimming and wet return, native bird perch/flight, anchored commands and recall, dedicated-worker pursuit and recall, hero swimming/diving/shore return, and the separate 3840 × 2160 cockpit capture. The normal-motion run also captured an actual airborne breach and splashdown before its swimmer-position comparison failed. These are functional and rendering receipts, not artistic approval or a performance pass.

The continuation repairs address specific native failures:

- **Clock and focus accounting:** the intentional zero-duration clock-reset render is excluded at its explicit measurement boundary; genuine subsequent invalid intervals and long foreground stalls remain counted. The input observer counts top-level window focus loss, while ordinary element focus changes within Tools and Settings do not count as background interruptions. Its counters bracket the actual movement window.
- **Fish view:** ordinary right-turn input looks along the existing shoreline schools. The same requirement for at least two visible schools is checked before and after the GPU-complete screenshot; fish density and culling are unchanged.
- **Preserve interaction:** after a visible alert, ordinary walking follows the exterior perimeter beyond the alert radius. The inspection observes natural grazing until a deer is within reach of an exterior worker-navigation cell, aligns on that side, and issues Chase. The dog uses its normal worker path to approach the closed fence while the player stays outside the flee radius. The capture requires visible fleeing deer, a completed worker result, an unchanged player position during the chase, and the dog remaining outside the enclosure. Come then ends pursuit while containment observation continues. Exactly six deer and zero escapes remain required throughout.
- **Rock Guide arrival:** a normal RideCore dismount places the person 0.68 m beside the parked wheel. The Guide now plans and collision-validates the wheel's parking point so the person arrives at the authored rock waypoint. Held dog anchors and actual High-detail rock contacts are preserved.
- **Dive-lab handoff:** the swimmer exposes actual residual speed for a stationary-state check. Optional module loading pauses the island from the click onward, with cleanup on success, cancellation or failure. The harness waits for the visible modal before focusing its controls.

The genuine approximately 150 ms p95 remains unresolved by these functional and accounting repairs. The original foreground frame gate still requires p95 ≤ 50 ms and zero intervals above 250 ms, with High quality and all detail flags. A separate instrumented native trace is collected after a primary failure to attribute renderer, browser and GPU-process costs. That trace is explicitly diagnostic and cannot replace or override the original acceptance result.

### Provisional lossless 4K optimization

The cinematic effect previously read `MAX_RENDERBUFFER_SIZE` and requested `EXT_color_buffer_float` on every fixed-4K frame. The candidate caches these immutable capability results for the current renderer/context generation. It invalidates the cache on context loss or restoration, renderer/context/canvas replacement, and replacement of either capability-reading function. Disposal removes the owned listeners. A lost context or an interrupted query cannot install successful cached values.

Actual viewport and framebuffer-completeness validation still run every 4K frame. The current texture-size limit remains a live renderer-property read. The candidate changes no geometry, texture, material, shader, water clock, simulation, shadow, reflection, transmission, collision, resolution, render-target format, or multisampling setting. The lifecycle regression invokes the real effect's render path, including failures after a warm cache and restoration of the caller's renderer/camera state.

`scripts/seabreacher-lossless-proof.mjs` compares the candidate with the original effect from commit `70a3446807eb61eb14994b240957939b54a077d5` in the same native Metal context. Pixel/state equivalence and performance improvement are separate results. The bounded fixture is not an island release or physical-device acceptance test. Four equal initialization renders per variant retain the cold/allocation observations separately and establish comparable shader-cache conditions. The subsequent four 45-second A/B/B/A blocks retain 90 measured seconds per variant and every scheduled observation. The predeclared useful-improvement rule for those warmed windows requires at least 1 ms and 5% lower mean render CPU time, both candidate block means below both baseline block means, no worse p95 frame interval, and no increase in intervals over 250 ms. Query-call CPU duration is not GPU execution time.

The candidate remains provisional until that native proof establishes equivalence and a useful gain. Unit tests and fewer API calls alone do not establish a performance improvement. The original 1440p frame budget and separate native 4K UI inspection remain required. Shared branch updates now leave an active native run intact so its scheduled samples can finish; the latest queued revision follows it.
