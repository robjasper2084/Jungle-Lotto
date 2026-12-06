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
over 250 ms), including high-quality phone emulation at the 30 FPS target.
The owner explicitly waived the separate physical iPad Pro M1 gate for this
release on December 5, 2026. No physical-device pass or certification is claimed.
Do not reduce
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

## Observed weather and seasonal rendering candidate

- Full weather is loaded before scene/material creation on the explicit `?liveEarth=1` URL (no default-build change to the runtime weather path). The ordinary in-game Live Earth clock toggle still works; the settings link reloads with full weather.
- KDET wind speed and FROM bearing, visibility, humidity, temperature, present precipitation and previous-hour liquid amount are decoded with explicit units and null handling. The last-hour amount is never assumed to be current rain. Existing controller caps and collision/landing rules stay authoritative for Jetson and hoverbike. 
- Session observations override the effective weather without overwriting the user's saved manual preferences. Missing/stale reports restore the manual settings. The existing weather fog shader receives bounded observed visibility, including over the river; this is approximate station-based visibility, not a live image.
- The Detroit local calendar drives the existing month-dependent vegetation and returns to the manual month outside live mode. Winter snowfall reuses the existing precipitation pool. Estimated session-local snow cover accumulates during cold snowfall and melts above freezing on selected existing land materials. It is not measured snow depth, and does not modify collision, traction, road geometry or water. Mixed precipitation is visually approximated. Reduced motion still suppresses precipitation particle movement.
- Weather station availability/CORS, visual snow, full-scene shader compatibility, actual flight and native device performance still need evidence. No production deployment is authorized.

## Exact-source evidence

The dedicated `belle-live-earth-evidence.yml` workflow runs High-quality desktop and phone-emulated Chrome on Metal. Its four matched MacArthur screenshots use the real renderer, a fixed Detroit clock and explicitly controlled NWS-schema weather data. It checks the actual rendered solar vector, season, weather, quality, focus and camera pose; each PNG has a SHA-256 receipt. A separate real-time Jetson ONE flight uses live station data, actual takeoff and lift controls, an aerial capture and a trusted-input 90-second profile. Failures and partial captures are retained. The original native and matched-gallery acceptance workflows are not modified or replaced. Phone emulation is not a physical iPad result. The owner waived the physical iPad gate for this release only; desktop and mobile emulation, all original tests, screenshots and performance thresholds remain required.

## Node 24 compatibility repair

The earlier 19eeac9 candidate failed the maritime-weather suite because the new
WorldWeather constructor declared a TypeScript parameter property unsupported by
Node 24 strip-only mode. The field is now explicitly declared and initialized
in the constructor. This preserves its original behavior and the existing test
suite; exact-head validation is still required.

## December 5 optimization candidate

Baseline `2dd57bedb0d0d1dd9f7860241aff6b0a46731558`, native Live Earth workflow
47551044599: desktop p95 81.1 ms, seven >250 ms intervals, max 10666.7 ms;
phone-emulated p95 79.1 ms, five >250 ms intervals, max 2332.7 ms. The largest
intervals cluster around MacArthur (421–423, 626–629). Render-submit CPU maxima
are 10657.3 ms and 2333.7 ms respectively. Simulation p95 was 4.4/6.6 ms;
world/activity p95 5.2/12 ms. These are CPU and interval observations, not
per-operation GPU attribution; aggressive traffic throttling is not justified.
The candidate adds two existing full-quality warmup calls at the measured
bridge stations, using the elevated chase view and active live sky before the
Jetson ride starts on native Metal. No acceptance interval is excluded. Existing
startup rendering, original collision authority, shadow resolution, geometry,
textures, audio, and runtime quality settings are retained. Recheck startup
cost and the actual 90-second flight; no measured improvement is claimed yet.

Pages workflow 47551044353 failed at 1029.1 MiB. Four exact committed rider/dog
image payloads total 8,321,887 bytes (7.936 MiB), SHA-256 calculated from the
actual fetched binaries, not presumed from filenames. The existing asset URL
resolver and fail-closed Pages pin verification now cover those images, without
rewriting the GLBs, altering pixels, or deleting source assets. Projected savings
are about 7.9 MiB and projected artifact size about 1021.2 MiB before other build
variations. Actual build size, released remote image availability, startup cost,
and real-game browser checks must pass before merge. Physical iPad remains
waived by the owner for this release only.
