# Sky Circuit endurance and Wingman integration

## Player experience

The Sky Circuit board offers one, two or three laps. Each lap requires the ordered gates followed by a forward crossing of the canonical start/finish gate. Repeated geometry joins without adding an extra seam, and multi-lap courses have distinct record and replay identifiers. The existing ground Grand Prix catalog remains available in the same board.

For online flight, create a private invitation room or choose a public room in Friends. Public discovery lists only rooms whose owner explicitly chose public visibility. The room host chooses one wingman and a course; the other pilot accepts the invitation. Both vehicles and their actual starting-line frame must be ready before the shared countdown begins. A room supports four explorers, with two pilots participating in a Wingman race.

Draft 5–28 metres behind a teammate, within 2.5 metres vertically and approximately 26 degrees of heading alignment. Clear scenery between riders is required. Drafting fills one shared reserve. Both pilots make a fresh Wingman request within 450 ms to spend it: hold T online; use T and Numpad 0 for the two local keyboard bindings, or the assigned controller's right trigger. Touch panes have a dedicated hold button. Local Shift remains the existing brake.

The cooperative link supplies bounded thrust, without pulling or teleporting either vehicle. Braking, unsafe flight, collision, pause and disconnection cancel shared boost. A pause keeps the reserve but requires release and a fresh request to resume boost. Local controller disconnection resets the reserve. The optional team camera frames nearby partners with damped transitions and normal scenery clearance; reduced motion suppresses the team transition.

Online race results are separate from solo PBs and recorded ghosts. Either pilot can pause the shared race. Leaving a completed results screen does not revoke the other pilot's finish.

## Environment and atmosphere

Endurance and online Sky Circuit races use deterministic wind-shear and cloud events derived from the course, environment seed and host race clock. Warnings arrive five seconds before an event. Wind ramps smoothly, with acceleration capped at 0.8 m/s² and drift capped at 0.65 m/s. Braking, neutral, clutch, landing, collision and reset clear the added drift. The original vehicle speed limits and collision sweeps remain in force.

Room hosts publish versioned sky settings, a shared cloud clock, storm density and the two maritime hull appearance states. Network fields are bounded and validated. Cloud and sun presentation interpolate between snapshots; pause and reduced motion freeze presentation. Hull wear, salt and livery use cloned paint/carbon materials, retaining authored geometry, textures and custom shaders. Leaving the room restores original materials and solo sky presentation.

Start-line holograms, local cheering, engine wash, wake debris, beacons and fictional circuit advertisements respond to actual racers. The atmosphere has an upper budget of eight visible meshes, 984 triangles, eight geometries, seven materials and one 512 × 256 RGBA atlas (0.5 MiB), with no shadow casters. It reuses buffers and disposes owned resources. Cheering uses the existing opt-in race audio context; it never creates or unlocks audio on its own. Reduced motion retains static markers and suppresses moving debris.

## Authority and transport

The elected room host owns elapsed time, gate order, finish results and the shared energy pool. Client progress and energy fields never change host scoring. This is a host-coordinated social race, not server-authoritative ranked anti-cheat.

The existing Supabase room connection carries offers, readiness, authoritative state, final acknowledgments, departures and shared weather. An application-only WebRTC channel carries bounded pose packets after both pilots explicitly accept the race. It requests no microphone or camera. Session and sender checks bind traffic to the accepted pair. If direct networking is unavailable, backed up or silent, the current pose goes through the room relay. A stalled-open direct channel falls back after one second without fresh accepted inbound poses. Restricted networks may need relay for the entire race; no TURN credentials or new server infrastructure are added.

Both host-scored paths use a 200 ms observation window, at most 250 ms arrival correction, and 64 queued samples per rider. Scheduling uses host receipt time and measured travel at the existing course speed ceiling. It does not extrapolate positions or award future crossings. Camera and peer-proximity presentation interpolate actual received positions 130 ms behind arrival, hold the last sample, and disappear when it is 500 ms old. Local peer contact uses the ordinary swept controller response, without remote transform or impulse reconciliation.

Public discovery uses a dedicated presence channel with a 45-second expiry and a 32-room display bound. Passive browsers do not advertise. Private invitation codes are never advertised by this client. Counts derive from sanitized rosters; discovery is not an authenticated identity service or ranked matchmaking.

## Verification

Run `npm run check`, `npm test` and `npm run build` from the game directory. The protected `run-tests.mjs` stays unchanged; the new test files are appended to the existing package test chain.

Coverage includes real-controller endurance and gust flights, ordered start-line returns, energy accounting across frame rates, brake/collision preservation, malformed and replayed packets, latency/reordering/loss, paused/finished lifecycle, weather continuity, resource disposal, input rearm and camera pose isolation. The three-lap Bridge Skyline controller run clears 54 gates in 291.92 seconds. The gust-affected Coastline run finishes in 650.88 seconds under its original 660-second guide, with 13.30 seconds inside active gusts.

`scripts/sky-circuit-component-smoke.mjs` exercises actual race/lobby DOM, the route renderer, HoverController and two independent coordinators in Chromium. It checks explicit acceptance, native movement, shared pause, hold/release, camera selection, disconnects and 44-pixel controls at desktop, narrow-phone and short-landscape sizes. Its room relay uses BroadcastChannel; a separate lobby case simulates a backend outage. The default expectation requires real direct RTC data delivery. The added CI workflow runs that strict mode.

For a sandbox that cannot enumerate network interfaces, `BELLE_CIRCUIT_EXPECT_TRANSPORT=relay-fallback` explicitly selects the fallback component case. The development sandbox reached shared racing and passed that case but could not gather any ICE candidates, including with two plain native peer connections and no STUN server. Direct WebRTC and a live Supabase session therefore require verification outside that sandbox. Component evidence does not certify full-island playability, physical devices or FPS. Existing full-game browser and release checks remain separate and unchanged.
