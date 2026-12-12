# Detroit Live Earth V1

Open the Belle Isle Explorer game with `?liveEarth=1` for the Detroit clock and full weather. Settings → Sky also includes a real-time switch and a link to open full weather. The title screen retains its authored lighting. Room-host sky settings take precedence during online sessions. Choosing a manual sky setting exits Live Earth.

Detroit civil time follows America/Detroit, including daylight saving. The sun and approximate lunar direction use the real date and the island location. The existing sky, light, water and cloud controls render these conditions. The Detroit calendar drives seasonal vegetation.

The game requests the [National Weather Service KDET observation](https://api.weather.gov/stations/KDET/observations/latest) without credentials or player location. Observations apply to the station and can differ from conditions on Belle Isle. The client rejects reports older than 90 minutes, eases cloud changes, and falls back to authored clouds and manual weather when reports are unavailable. Normal polling is ten minutes apart with one retry for an initial timeout.

Full weather can apply wind, fog and precipitation through the original weather controller. Accumulated snow is a session estimate. It does not alter traction or collision geometry. Reduced motion retains the precipitation motion safeguard.

## Verification

Run `npm run test:live-earth` and the original game checks. The capture script in `scripts/live-earth-evidence.mjs` uses a controlled clock and weather for four matched lighting views, then a separate flight session for the real KDET report. Keep controlled observations distinct from a live weather result. A phone viewport cannot establish physical iPad performance.
