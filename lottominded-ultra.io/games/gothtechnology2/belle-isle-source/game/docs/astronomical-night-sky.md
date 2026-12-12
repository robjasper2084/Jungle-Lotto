# Astronomical night sky

## Behavior

The night sky now uses 8,920 HYG v4.1 entries with visual magnitude at most 6.5,
including complete naked-eye star patterns in Orion, Ursa Major and Cassiopeia.
The old hash-cell stars are removed. The offline catalog retains supplied J2000
coordinates, V magnitude, B−V and both proper-motion components. Estimated linear
RGB colors come from build-time spectral integration and have unit luminance.
Missing B−V for 40 entries uses neutral white. No catalog service is called during
gameplay. See [catalog provenance](star-catalog-provenance.md).

A single matrix combines IAU 1976 precession and local mean sidereal rotation.
The vertex shader adds catalog proper motion and uses the current camera's
rotation with no finite-distance parallax. Map east is +X, up +Y and south +Z.
The rendered observer's position is inverted through the same origin and scale
as the existing map projection: −83.00175 longitude, 42.34680 latitude, 111,320
metres per latitude degree. It does not request or read device geolocation.

The existing hour control now has an adjacent **Star chart date · Detroit** date
control. With no saved date it uses the current Detroit calendar date. It supports
2000–2100, follows the game clock, pauses with solo play and advances through
midnight, leap days and year boundaries. Detroit's IANA timezone determines EST
and EDT. Simulated time advances as a UTC instant, so a spring gap or autumn
repeated hour cannot reverse the star sphere. An explicitly selected missing
spring hour moves forward by the gap; an ambiguous autumn hour selects its first
occurrence. Room packets can carry the exact UTC instant to identify the second
occurrence. Both optional date/instant fields are validated and copied; old
packets without dates use the host's rendered hour on the guest's fallback date.
The guest date display
uses the host's rendered date and restores the saved solo date on leaving.

The original Sun, Moon, meteor, cloud, lighting and art-direction behavior is
retained. This change makes star positions astronomical; it does not turn the
authored Sun/Moon cycle into an ephemeris or predict planetary positions.

## Rendering and resource ownership

One persistent `THREE.Points` object uses 392,480 bytes of static vertex attributes
(44 bytes per star). There is no per-frame catalog loop, geometry rebuild or
attribute upload. Day/night, quality and reduced-motion changes use uniforms.
The object remains visible to the existing preparation machinery during daytime;
the vertex shader clips stars until night. No readiness deadline or assertion
is changed. Existing preparation/recovery code and native drivers are untouched.

Depth testing with `LessEqualDepth` and far-depth placement hides stars behind
opaque scenery. Depth writing is disabled so stars cannot obscure the world.
The layer renders after the opaque sky and before ordinary transparent scenery.
The same layered cloud/cirrus opacity terms or completed traced-panorama alpha
mask the stars; the existing lunar disc also masks them. The soft core and small
bright-star halo are contained inside a bounded point sprite. There is no new
fullscreen bloom target or pass. Existing sky-only PMREM captures include a
point layer that shares the original star buffers and astronomical/weather
uniforms; no extra capture is scheduled. Its cloned material owns no shared
geometry or textures. Probe size and radiance uniforms are independent of the
main view. Each unresolved probe star deposits its fixed angular energy in one
texel, divided by that texel's exact solid angle. This prevents 32-pixel probes
from receiving four times the star energy of 64-pixel probes. The explicit
zero-magnitude calibration is `60 * 4 / 1024²` linear-radiance·steradians, tied to
the existing screen brightness at a 1024-pixel, 90-degree reference face; it is
an artistic display calibration, not a measured physical Detroit sky luminance.

Twinkling modulates intensity, never position. It strengthens toward the horizon
and combines with horizon extinction. Reduced motion sets its amplitude to zero.
The point-size hardware limit is queried at construction and context restoration,
not during frames. Per-view sizing handles canvas DPR, render targets and XR.
Disposal removes the listener and releases only owned resources.

Depth testing does not reduce the star vertex count or prove a frame-rate target.
The buffer size and draw structure are measured resource facts; native performance
requires the original full gameplay acceptance run.

## Accuracy and reference checks

The model is geometric mean-place astronomy. UTC approximates UT1/TT; nutation,
annual aberration, parallax, atmospheric refraction and measured Detroit light
pollution are not modeled. The 6.5 catalog cutoff is a dark-sky star inventory,
not a claim that every entry is visible from a real Detroit street. The horizon
fade/extinction is a rendering approximation, and B−V-derived colors are
approximate. These limits especially matter close to the horizon.

The game implementation is checked against 20 independent USNO API star positions
at an explicitly fixed test observer (42.3400° N, −82.9850° east-positive longitude):
December 12, 2026 at 05:00 UT1, and March 21, 2026 at 04:00 UT1. Source JSON is
preserved in `src/belle/fixtures/astronomy/`. Unit-vector angular separation is
used to handle north wrap and zenith azimuth degeneracy. The maximum measured
separation is **0.0079545916°**, within the **0.02°** fixture tolerance. This is a
result for those reference cases, not a universal precision guarantee.

Tests also check cardinal directions, polar proper motion, orthonormality and
constellation angular scale. Calendar tests cover pause, invalid timestamps,
clamped long frames, date boundaries and both DST transitions. An independent
review checked 4,464 calendar/packet round trips across old and current DST rules.
The rendered fixture checks actual shader positions, masks, context restoration,
date UI and both modern/legacy room clocks. It also measures actual PMREM LOD0
radiance at both probe resolutions through float readback, with a disabled-star
negative control. Its images are controlled sky views, not full-island screenshots.

## Reproduction

```sh
npm ci
npm run check
npm run test:stars
python scripts/build-star-catalog.py
# Playwright and a Chromium executable must be available; this starts its own server.
npm run test:stars:browser
```

The catalog builder pins both the upstream commit and SHA-256 and uses only
Python's standard library. `--source` accepts a cached verified CSV. Its regenerated
output matched the committed catalog bytes in this environment.

The browser script records its renderer and complete checks in
`output/astronomical-sky/`. It may use SwiftShader in hosted Linux and must not be
reported as a native Chrome/Metal benchmark. All original native 90-second
High/Ultra gameplay, zero stalls above 250 ms, desktop p95 ≤50 ms (preferably
≤40 ms), physical M1 iPad and final ≤1,024 MiB Pages-package gates remain required
for release. The latest measured outcomes are in `TEST_RESULTS.md` and
`PERFORMANCE_BASELINE.json`; earlier package/runtime qualifications do not
automatically qualify this changed candidate.

Actual implementation/review model: **GPT-6 Astra Pro**.
