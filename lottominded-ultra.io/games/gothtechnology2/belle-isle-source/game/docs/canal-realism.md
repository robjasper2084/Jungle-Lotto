# Canal material realism

## Assignment and scope

December 12, 2026. Owner: canal realism assignment. Integration and final review:
GPT-6 Astra Pro. Material implementation: GPT-6.2 Sol High. Independent pool
optimization and source audit: GPT-6 Astra Pro. Base: `upgrade-redesign`
`0a7fcfc6959e8edd09ee9a4669b2815ca0220338`, already owned by draft PR #406.
The current production branch was observed at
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

`npm test` already invokes `test:ecology`, which includes the six new realism
regressions. The original `run-tests.mjs` bytes and its negative controls are
unchanged. The standalone GLES command requires Linux EGL/GLES libraries and
checks captured r185 shader compilation and linking only. Its capture adapter
does not draw. The browser command requires Playwright and an installed
Chromium binary, optionally supplied with `BELLE_BROWSER_EXECUTABLE`.

For a manual component comparison, start `npm run dev` and visit
`/scripts/fixtures/canal-realism.html?water=standard` or
`/scripts/fixtures/canal-realism.html?water=wildlife`. The fixture can toggle
existing/enhanced materials, three mapped canal views plus Woodside, and the
original quality settings. It deliberately omits full-island scenery and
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

Final source/build receipts are recorded in `TEST_RESULTS.md` and
`PERFORMANCE_BASELINE.json`. The controlled browser attempt was blocked before
navigation: the installed Chromium launcher has no browser binary, and the
official Playwright Chromium download was denied by the environment. No
rendered screenshot, visual improvement, browser pixel equality, native frame
time or physical-device result is claimed from the source/GLSL checks.

## Production integration · December 12, 2026

The combined candidate incorporates production `615b0772` (river rendering,
freshwater texture atlases, woodland deer, vehicle and Live Earth changes) into
the canal/star/activity branch based on `f5626141`. The later startup evidence
commit `7e6f733e` is retained. River and canal appearance keep their separate
feature flags. Production's river flag does not enable the canal candidate.

Native fish retain the environmental current and wake inputs, while accepting
production's river schools and detailed LOD 0 materials. The original beach
shelf remains a creation condition; its presence does not turn on river
rendering when the river flag is off. Environmental response storage is sized
from the permanent schools before recyclable river schools are appended.
Only the permanent beach schools use those environmental responses. The
recyclable river schools retain production's behavior. Wildlife-only previews
with river realism disabled keep the candidate's pinned legacy geometry and
camera visibility rules; the enabled river path keeps production's newer
silhouettes, close-camera exclusion and scale maps. These deliberately different
states cannot be described as pixel-identical to both parents.

Live Earth supplies the same sampled timestamp to the Sun, Moon and catalog
stars. Manual date/time changes leave live mode, shared rooms retain precedence,
and the displayed date uses Detroit's calendar. Changing only the date retains
the visible live hour; changing only the hour retains the visible live date.
The calendar and Live Earth controls remain available together.

The source-history tests verify two independent, bounded inverse receipts for
the combined world. They reconstruct both pinned parent files, replay their
edits to reproduce the actual runtime, and retain all older source hashes,
assertions and negative controls. These receipts are test-only; runtime code
never imports them. They protect source lineage, not a claim that intentional
deer, river or material appearance changes have identical rendered pixels.

The shader capture now covers both river-flag states as well as both water
constructors, both canal-flag states, zero/five spotlights, and display/linear
capture outputs. The startup workflow watches the thumbnail generator's
recorded source inputs so changed vehicle models require fresh capture evidence.
The canal flora and freshwater detail system have separate placement rules;
possible overlap or crowding where both are enabled still needs visual review
in the complete scene.
