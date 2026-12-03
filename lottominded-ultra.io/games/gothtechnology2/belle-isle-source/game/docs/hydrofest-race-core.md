# Detroit Hydrofest — isolated race policy foundation

Status: prototype logic, not a playable mode. Do not deploy this as a finished Hydrofest experience.

## Research and game decisions
- H1 scoring and qualifying reference: https://h1unlimited.com/hydro-101/
- 2018 Detroit course distance and final: https://hydroplanehistory.com/races/2018_apba_gold_cup_like_father_like_son-_andrew_tate_grabs_gold_cup_win.html
- Historical start penalty and heat reference: https://www.nbcrightnow.com/archives/breaking-down-what-happens-at-a-hydroplane-race-qualifying-time-trials-heats-and-finals/article_188fe3af-b1ee-52a8-ae14-8b19cb53afcd.html
- Default game policy: 2.72 mi, 130 mph qualifying threshold, four preliminary rounds of three laps, five-lap final, two to six boats. These are configurable simulation choices, not a certified 2018 rulebook. One qualifying attempt per boat; one additional lap for early start; advisory yellow flag only; red flags abort without points. No real-world team assets or licensing implied.
- Qualifying and heat points determine final seeds, but the first classified final finisher wins. The snapshot's finalSeeds is a live points-based projection, not a historical starting-grid record after the final.

## Integration contract
HydrofestSession accepts only authoritative ordered gate crossings with integer elapsed milliseconds; no client claims should be forwarded directly. Gate 0 is start/finish and the remaining gate indices must follow the course in order. The eventual course adapter must prove wet-water geometry, correct crossing direction, swept segments at maximum speed, allowed lanes and boundary clearance; the policy does not validate positions, real elapsed lap distance, client identity or collision. Explicit close gives officials a review interval before awarding results. Aborted sessions can be rerun without points. No persistent storage, scene imports or networking yet.

## Next phase / release hold
1. Establish surveyed or historical course coordinates and date, transform into the existing world projection, validate shoreline and bridge clearance, and place buoys without affecting free-ride navigation.
2. Add a direction-checked swept gate adapter and deterministic adversarial tests; wire an opt-in solo event lifecycle without altering the existing BoatRide controller or PR #342's material path.
3. Add hydroplane-specific sponson contact, aerodynamic lift, wake response and temperature telemetry; validate current/water, high-speed swept collision and stability.
4. Integrate HUD, competitors, fleet appearance, radio, spectator audio and replay; only introduce multiplayer after authoritative server timing and results are verified.
5. Complete type check, build, original full tests, native 90-second desktop and phone checks (p95 <= 50 ms, zero >250 ms), physical iPad target, all four existing graphics modes, full water/boat/audio regression and visual acceptance. Do not merge/deploy before release authorization and existing gates pass.

Run the focused tests from the game directory: `npm run test:hydrofest`.
