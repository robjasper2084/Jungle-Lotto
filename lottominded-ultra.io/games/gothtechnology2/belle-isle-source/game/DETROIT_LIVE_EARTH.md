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
  lighting receive the solar state. No additional rendering passes or geometry.
- NOAA/NWS KDET station observation cloud category and source timestamp, fetched
  asynchronously at most once per ten minutes, with an eight-second timeout and
  90-minute freshness limit; unavailable reports use existing cinematic clouds.
  Cloud morphology remains simulated; the station is not a measurement over the
  entire island. No player location or API credentials are required.
- This phase does not synchronize lunar phase, seasonal geometry, rain/snow/fog
  or physics with observations, satellite imagery, live camera pixels or actual
  individual building lighting. These need separate integration and verification.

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
