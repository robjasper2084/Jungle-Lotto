# Precision camera V1 — draft acceptance

Opt-in browser motion input and seven solo free-roam views. No new render passes, assets, shader variants or graphics settings are intended. X/Y sensitivities are 25–400%; the default is 100%. Stabilization uses an adaptive rate filter (off, standard, high, extra-high). Permission is explicit each session; tuning is persisted locally. The gyroscope changes camera yaw/pitch only, not steering, flight, targeting or simulation. There is no firearm or recoil system in Belle Isle Explorer.

Supported: existing ground/OneWheel, Cadillac, boats/hydroplane and hover/Jetson camera paths. Expanded presets use existing camera obstruction queries. Indoor, swimming, slide, photo, golf, fishing, location, VR, race, co-op, online and trials retain their established framing or camera ownership; full gyro and preset adapters for separate camera systems are follow-up work. Existing FPP/TPP startup selection remains intact. No competitive wide-angle advantage is introduced.

## Mandatory before merge
- Run npm run check, npm run test:precision-camera, full npm test and production build.
- Use physical iPad M1 Safari/Chrome and Android Chrome: permission granted, denied, absent sensor; portrait, both landscape orientations; 25/100/400% independent axis tuning, both inversions, all stabilization levels; pause, blur, background, page cache, menu, mode switching and recovery. Verify signs and absence of drift or jumps, and responsive turns with Extra High.
- Verify seven views using ground, OneWheel, Cadillac, boat/hydroplane, Hoverbike, Jetson, CORLEO; matched default FPP/TPP captures; no camera clipping at bridge, trees, indoors, shoreline or in flight. Exercise protected VR, photography, racing, multiplayer, Seabreacher and golf/fishing paths unchanged.
- Preserve High/Ultra assets, original lighting, geometry, shadows, reflections and collision. Use original uninstrumented 90-second desktop and phone lanes with desktop p95 <= 50 ms (preferred <= 40 ms), zero >250 ms intervals; physical iPad evidence. No thresholds changed.
- Do not merge or deploy from this unverified draft. Expanded camera angles can reveal different scene content; measure instead of claiming no performance cost.

## Compatibility correction (December 10)
Keep the original single V key or View-button FPP/TPP toggle; Shift+V cycles expanded views and Settings offers a direct accessible preset selector while supported. The original boat-browser cockpit assertion is unchanged. A prior desktop run failed because V from chase selected the next external view rather than cockpit; this correction requires fresh full native verification.
