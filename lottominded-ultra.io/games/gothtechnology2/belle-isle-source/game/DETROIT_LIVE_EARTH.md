# Detroit Live Earth V1 — staged environment candidate

This source-only change is based on upgrade-redesign. Enable the staging candidate
with `?liveEarth=1` or Settings → Sky → Detroit Live Earth. It is deliberately
opt-in until the original visual and performance release gates pass. The authored
title screen, cinematic time presets, room-host authority, quality tiers and manual
weather remain intact. Selecting manual sky settings leaves live mode.

- Real Detroit local time (America/Detroit, daylight saving handled by Intl).
- Approximate geographic solar direction based on UTC, date, Belle Isle latitude
  and longitude, and equation of time; seasonal dawn/dusk palette remapping.
- Existing sky, shadows, bridge/street lights, facade illumination and water
  lighting receive the solar state. The original world controller reads its
  existing authored lighting phase, derived from actual solar elevation at
  twilight; no world-source or collision changes. No additional rendering passes
  or geometry. Existing shader sky palette, horizon fog color, indirect light and
  exposure-compatible solar glow supply the cinematic transition.
- Low-precision real-date lunar direction and illuminated fraction; the existing
  night-sky shader shows the illuminated lunar face, and the existing directional
  light fades to zero at the horizon before moonlight fades in. Daytime lunar
  rendering and observatory-grade ephemeris validation are not included.
- NOAA/NWS KDET station observation cloud category and source timestamp, fetched
  asynchronously at most once per ten minutes, with an eight-second timeout and
  90-minute freshness limit; unavailable reports use existing cinematic clouds.
  Cloud morphology remains simulated; the station is not a measurement over the
  entire island. Cloud transitions and stale fallback use the same eight-second
  exponential easing. No player location or API credentials are required.
- This phase does not synchronize seasonal geometry, rain/snow/fog or physics
  with observations, satellite imagery, live camera pixels or actual individual
  building lighting. A new post-processing bloom/exposure pass is deliberately
  excluded until native GPU validation. These need separate integration and
  verification.

## Release gates
Run detroitLiveEarth.test.ts, the complete Belle Isle test and typecheck suites,
and the original exact-source native desktop/phone gates, with live mode both off
and on. Test the Detroit clock at daylight-saving boundaries, offline and stale
weather, cloud transitions, camera matched dawn/noon/sunset/night, and manual/room
control. Capture 90-second high-quality rides (desktop p95 <=50 ms; zero stalls
over 250 ms) and physical iPad Pro M1 high-quality 30 FPS target. Do not reduce
graphics, geometry, shadows, reflections, vegetation, collisions or thresholds.
Actual results, screenshots and GPU timing are required before enabling by
default, merging or deploying to production.

## First candidate repair
The first exact-head CI run passed all four original live-earth tests but failed
8 legacy tests: two unsupported settings stubs and six byte-identity checks.
The repair restores the reviewed world.ts and run-tests.mjs blobs exactly and
registers new tests as a separate package command. No historical hash, deadline,
assertion or evidence gate is changed. The live UI is installed only for a sky
controller supporting live mode; fixed reference reviews retain their authored
lighting. The new candidate requires fresh exact-head verification.
