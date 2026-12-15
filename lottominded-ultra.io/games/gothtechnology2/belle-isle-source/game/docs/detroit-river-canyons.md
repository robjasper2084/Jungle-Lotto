# Detroit River canyons, valleys and rare creature

This candidate implements the corrected request for **underwater canyons and valleys**. Terrain and creature assets were authored and rendered in Blender 4.3.2; Higgsfield generated the limestone/silt and creature-skin base colors. This is authored game geography and an original fictional creature, not surveyed bathymetry or a claim about real wildlife.

Base: `9f0717c1946be1c9b68c20c4f9425f812c3f2f99`; reconciled main `0db39b44242bade70a3fc069fe07c831283f8e1e` after trailer PRs #426/#427. Implementation, asset authoring and review used GPT-6 Astra Pro. The runtime is opt-in with `VITE_BELLE_RIVER_EXPLORATION=1`, alongside the existing `VITE_BELLE_RIVER_REALISM=1`. No deployment workflow is changed.

## Terrain and navigation

| Site | World X/Z centre | Footprint | Deepest authored sample |
| --- | --- | --- | --- |
| MacArthur channel | 80 / 590 m | 220 × 160 m | 13.395 m below datum |
| South channel canyon | 1200 / 1670 m | 320 × 200 m | 14.039 m below datum |
| East channel valleys | 3500 / 1130 m | 300 × 180 m | 13.742 m below datum |

`src/belle/riverExploration/detroit-river-canyons.json` contains canonical float32 heights at 2 m spacing. The Blender export and runtime both use upward triangles `(a,d,b)` and `(b,d,c)` across each grid cell. Collision uses the corresponding triangular interpolation, not bilinear interpolation. The outer 8 m of every tile joins the existing −5.52 m floor.

The original flat underwater floor is replaced in each canyon footprint. A camera-following 192 m mesh samples the same grid and updates only after crossing a 16 m origin boundary. The original flat floor remains in other open-river areas; both underwater floors hide above water. This avoids stacking two visible riverbeds. The submarine and Sea Breacher use the canyon depth provider through their existing unified river volume, including conservative hull-footprint clearance. Beach shelves, vessel collision vetoes, the existing 12 m dive limit and emergency surfacing remain in place.

There are three faint exploration markers per site. Their illumination uses the existing pool of four point lights, with three lights requested only while the camera is submerged at a canyon. No new point-light count or shadow pass is added. The limestone map receives the established bed downwelling and caustics; the shared bed shader now has an explicit authored-base-color mode so it does not overwrite this new map.

## Creature behavior

One roughly 9 m creature uses 11,524 triangles, seven bones, six physical material groups and a four-second `Deep_Channel_Swim` loop. It has natural olive-brown skin, dark eyes and no emissive material. Its standard materials and depth participate in the existing underwater extinction pass.

The state cycle is dormant → lurking → sighting → retreat → cooldown. A validated navigation graph follows deep water and avoids land, shallow shelves and pier/traffic collision rays. Hidden spawns must be sufficiently distant, deep or behind the observer. Route planning is bounded; blocked paths do not fall back to straight-line travel. Movement rechecks collision clearance. Visible creatures retreat behind cover or into depth before retiring, rather than disappearing on a timer in the player's view.

The first event roll requires at least 120 seconds of eligible active time and at least 90 seconds lurking. Later eligible rolls occur every 30 seconds with a 2.5% probability. A visible pass lasts about six to nine seconds before retreat; the minimum cooldown is 300 active seconds. These are design settings, not a guaranteed encounter schedule. Surface sightings are allowed only after route and clearance checks; an underwater pass remains available when surfacing is unsuitable.

Pause, hidden-tab, reduced-motion, duplicated render timestamps and large timing gaps do not advance encounter simulation. The review fixture injects a deterministic random source so QA can inspect a sighting without changing the gameplay probabilities.

## Sound and lifecycle

Low 43/67 Hz tones and a short three-click cue share the existing nature-audio context, user-gesture unlock, volume and enabled state. Distance and stereo placement follow the observer; output is limited to active underwater presence. Surface, pause, focus loss, graphics recovery and disabled sound mute the layer. There is no new autoplay path. Disposal stops oscillators and queued click sources and releases asset resources.

## Asset provenance

| Material | Higgsfield job | Delivered source | New runtime map |
| --- | --- | --- | --- |
| Limestone, dolomite and silt | `adb323ae-c20d-4ef8-a73d-662302361077` | 2880 × 2880 PNG | 2048 × 2048 JPEG |
| Natural creature skin | `81f9ac5a-9f11-493f-90df-7d6b4b461228` | 2880 × 2880 PNG | 2048 × 2048 JPEG embedded in GLB |

The provider named its requested tier “4k”; the delivered originals are 2880 × 2880. Existing High and Ultra textures are not resized. The generated files are base colors; roughness and other material behavior are authored in Blender/runtime. See `river-exploration-provenance.json`, `river-exploration-geometry-verification.json` and the runtime `asset-manifest.json` for prompts, hashes and geometry evidence.

The editable `.blend`, original generated texture PNGs and Blender preview images are supplied separately from the deployed game package. Portable rebuild scripts and instructions are in `../../tools/river-exploration/`.

## Verification and review

From `game/`:

```bash
npm run check
npm run test:river-exploration
VITE_BELLE_RIVER_REALISM=1 VITE_BELLE_RIVER_EXPLORATION=1 npm run build
npm run test:river-exploration:browser
```

The browser command renders the actual component, model and underwater shaders, checks all three sites, the fixed light count, a deterministic sighting, pause/reduced motion and a phone-sized viewport. Its scene is a component fixture, not the complete island. Software WebGL and viewport emulation do not establish native performance or physical-device acceptance. Screenshots from Blender are asset previews and are labelled accordingly.

The fixture runs its own Vite server. It resolves the fish textures from `/src/belle/loadingShots/` and requires the Perch image to decode before capture. At the sighting, it renders two frames at the same simulation time, with the creature hidden and visible. The check requires more than 100 pixels with a summed RGB difference above 12. This catches an invisible or off-screen creature even if the simulation reports a sighting.

To reuse a local browser, set `BELLE_BROWSER_EXECUTABLE` to the Chromium executable and `BELLE_PLAYWRIGHT_PACKAGE` to the absolute path of the parent `gothtechnology2/package.json`. The check writes PNGs and `report.json` under `output/river-exploration/`. The same check runs in `.github/workflows/belle-river-exploration.yml` without deploying. See `TEST_RESULTS.md` and `PERFORMANCE_BASELINE.json` for measured results.

Before release, preserve the original 90-second native desktop test, preferred p95 ≤40 ms and mandatory p95 ≤50 ms, zero intervals over 250 ms, physical M1 iPad testing, matched High/Ultra views and collision checks, and complete Pages inventory ≤1,024 MiB. No native timing, physical-device result or complete package qualification is inferred from this component build.
