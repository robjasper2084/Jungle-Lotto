# Canal material realism

## Local integration

On December 12, 2026, GPT-6 Codex isolated the two canal commits from draft
PR #406 on top of `615b0772`, which includes the river and aquatic updates.
The local implementation at `89e43ac2` remains opt-in. The rest of the
draft stays separate.

## Original assignment and scope

December 12, 2026. Owner: canal realism assignment. Integration and final review:
GPT-6 Astra Pro. Material implementation: GPT-6.2 Sol High. Independent pool
optimization and source audit: GPT-6 Astra Pro. Base: `upgrade-redesign`
`0a7fcfc6959e8edd09ee9a4669b2815ca0220338`, already owned by draft PR #406.
At the time of that draft the production branch was
`74a3a0617d4215f5e6c360ee075de398db8357db`; this assignment does not deploy it.

The testable hypothesis is that canal optics and weathering can reuse the
existing water/shore materials and native planting pools, while redundant
submerged-stone writes can be removed without changing their output. New
appearance work is opt-in. Native frame-time improvement is not assumed.

## Preview

Enable `VITE_BELLE_CANAL_REALISM=1` together with the existing
`VITE_JEFFERSON_ECOLOGY_PREVIEW=1`. The flag extends the existing Loop, Nashua
and Sylvan canal ecology. It is independent of the river realism work in #409.
Ordinary builds retain their existing material appearance.

The component fixture at `scripts/fixtures/canal-realism.html` uses actual
mapped banks, water constructors, submerged stones and native plant models.
It is a controlled material comparison, not a full-island performance test.

## Following the shore

The original planting list leaves the nearest water segment about 25 m
from the Loop Canal Guide camera. The preview now indexes shoreline segments
of planted bodies within the three zones, including holes. It selects at most
12 segments near the eye using reusable records. In each Guide view, the
closest bank is less than two metres away.

The water shader projects the reflected view ray onto the nearest shoreline
tangent and estimates whether it reaches the 2.005 m lip. Soil and turf colors
modulate the existing indirect specular light after the sky pass. This is a
local approximation. It does not capture trees, boats or other scene objects.
The overlapping shallow ribbons fade at their sides and ends. Woodside stone
gets a separate dry mineral and lichen finish.

Three r185 can reuse compiled programs without executing the material’s
compile hook again. The canal layer retains per-scene uniform bindings for
reinstallation, including the active camera, segment count and zone data.

## Implemented behavior

- **Canal water:** replace the existing margin diffuse treatment with bounded
  sediment variation, wavelength-dependent extinction, a two-way bottom-return
  term and a grazing-angle limit. The host physical material continues to own
  sky reflection, specular illumination, waves and transparency. This is an
  authored optical treatment using the existing analytical bank-distance depth
  proxy, not surveyed bathymetry, a new fluid solver or screen-depth refraction.
- **Weathered banks:** reuse the two existing named canal-bank materials for
  waterline darkening, damp roughness, sediment staining, moss and filtered fine
  grain. The joined bank mesh is masked to the three authored canal zones; the
  separate Woodside stone-bank mesh is already local. Shared materials used by
  unrelated geometry are excluded. No textures, decal meshes, render targets or
  extra render passes are added by this finish.
- **Living aquatic plants:** retain the existing instanced lily, pickerelweed
  and arrowhead assets, pool counts, quality rules and planting positions.
  Pickerelweed and arrowhead receive root-pinned authored sway with a maximum
  local displacement of 0.0065 m and expanded culling bounds. Lily pads retain
  their existing behavior. Sway uses the held weather clock, or displayed-water
  clock in the component fixture, and honors pause and reduced motion. It is not
  a wind-force simulation and does not derive its direction from weather wind.
- **Submerged-stone updates:** retain the selected stone order, instance count,
  transforms and existing range/budget rules while avoiding writes for slots
  that still contain the same immutable placement. Pending dirty upload ranges
  are merged correctly across updates before a GPU upload.

The new water, bank and sway appearance is explicitly opt-in. The new false
path retains the old lagoon and all eight aquatic-plant shader sources and
cache keys. The stone optimization applies independently; its regression
compares complete Float32 matrix buffers with the original writer. Neither
source equality nor buffer equality is a substitute for full rendered-pixel
and collision verification.

## Reproduce the checks

Run from `belle-isle-source/game` with the repository's locked dependencies:

```sh
npm run check
npm test
npm run test:ecology
node scripts/canal-realism-programs.mjs
python3 scripts/canal-realism-gles.py output/canal-realism-programs
npm run test:canal-realism:browser
```

`npm test` already invokes `test:ecology`, which includes the nine realism
regressions. The original `run-tests.mjs` bytes and its negative controls are
unchanged. The standalone GLES command requires Linux EGL/GLES libraries and
checks captured r185 shader compilation and linking only. Its capture adapter
does not draw. The browser command requires Playwright and an installed
Chromium binary, optionally supplied with `BELLE_BROWSER_EXECUTABLE`.
Set `BELLE_CANAL_NATIVE=1` to check the hardware renderer. The default
uses SwiftShader. Both run the same assertions.

For a manual component comparison, start `npm run dev` and visit
`/scripts/fixtures/canal-realism.html?water=standard` or
`/scripts/fixtures/canal-realism.html?water=wildlife`. The fixture can toggle
existing/enhanced materials, three Guide views, Woodside, the Loop Canal
waterline and the original quality settings. Both finishes share a fixed HDR
sky in the reflection sampler. It deliberately omits full-island scenery and
cannot establish full-game performance or appearance acceptance.

## Acceptance boundaries

Preserve the original 3,000 ms native GPU completion deadline and the original
90-second gameplay tests: desktop p95 at most 50 ms (preferred at most 40 ms),
zero intervals above 250 ms, required physical M1 iPad play, and the complete
Pages package at or below 1,024 MiB. High/Ultra graphics, navigation surfaces,
collisions and all existing scenery remain under their original gates.

The water already uses physical materials. Its canal greenery ribbon is a tint,
while its environment reflection contains sky radiance. This change does not
add scene-reflected trees, a full dynamic GI system, scanned tree assets,
virtual texturing or a new renderer. Those require their own asset/provenance,
visibility and native performance work. Appearance-changing LOD or compressed
textures must not be described as exact lossless optimization.

## Validation status

The local Chrome checks passed on the RTX 3080 and SwiftShader. Each run
covered ten pinned comparisons, two motion and quality checks and a phone
viewport. See `TEST_RESULTS.md` and `PERFORMANCE_BASELINE.json`. The local
production bundle check held its output in memory and skipped asset copying.
The full Pages package, native ride and physical iPad remain unqualified for
this candidate. No release was made.
