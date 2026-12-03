# Maritime and weather integration

This extends PR #318's native ecology candidate. The existing `VITE_JEFFERSON_ECOLOGY_PREVIEW=1` switch enables the optional weather controller, its ordinary Settings controls and the weather-dependent vessel presentation. Production, PR release evidence and isolated native verification use the same district-asset, Poly Haven rock and ecology flags. The merge remains held until the expanded candidate passes its retained visual and performance checks.

## Player controls and scope

Settings now includes **Weather & air**: Clear, Rain, Thunderstorm and Fog & mist, with weather strength, wind speed, wind direction, airborne particles and optional thunder. Wind direction is labelled as the direction the air moves toward. These controls apply across the island, Jefferson, canals and river, rather than only to a showcase camera.

The weather is a deterministic local game system, not a live meteorological feed. Rain has a citywide base plus four fixed intensity cells; moving the camera does not move those cells. Humidity drives wetting and gradual drying. The atmospheric treatment combines low rolling mist, distance haze, sky and surface lighting, airborne leaf/mist particles and a bounded three-dimensional lightning mesh. These are game rendering approximations, not a volumetric fluid or physical light-transport simulation.

Thunder is off by default and also requires the existing Nature sounds permission and unlocked audio context. It uses that context with at most two active voices. No new autoplay or separate audio-unlock path is introduced. Reduced motion stops decorative drift, rain/air particle submissions and lightning flashes. Pause, open menus, hidden tabs and focus loss stop the weather clock and audio. Clear weather restores visibility while previously wet surfaces dry gradually.

This integration does not add a new canal boat population or new fish habitats. The ecology plan remains 1,830 terrestrial instances, 320 canal plant clumps and 15 animal anchors at the two Jefferson riverbank habitats. The new fauna are one heron, two blackbirds, two bass and ten perch; they are not newly placed at the main fountain pond. Existing map content remains separate.

## Rendering and water contact

The main loop advances one scene weather state, then locks the displayed water frame before ordinary vessel physics and rendering. Quality selection occurs before that lock. Co-op and race views prepare their own actual camera centre immediately before contact and world updates, using the same weather time; moored boats refresh their contact-only presentation without advancing their controls or clocks. A scene registry lets existing materials and boats find the controller without importing the optional renderer into builds that omit it.

The river contact sampler follows the actual 3.125 m triangulated water grid and its camera-distance wave fade. Inland and canal water use their 1.05 m datum; Smooth river water is flat at 0 m. The original river shader and wave amplitude remain unchanged. Boat contact, moored hulls, ambient traffic, wakes and hull spray share this displayed surface. Contact samples five hull positions and preserves the established damped suspension and planing lift; a driven hull's centre is not required to have zero instantaneous suspension error.

Player Photo mode settles only height, pitch and roll while the water is moving. It does not advance the boat's horizontal position, heading or speed. Ambient vessel collision bounds follow the complete posed geometry, including superstructure and masts. Static map collision geometry, routes and boat control forces remain in place.

Rain and wetness compose with existing material hooks. Water ripples retain the existing quality and reflection paths. The weather layer has three bounded effect draws: rain, airborne particles and lightning. Maximum particle capacities are 720 rain elements and 64 air elements; Smooth reduces active budgets to 180 and 18. The lightning mesh contains at most 96 triangles. These are bounds for the added effects, not whole-scene performance measurements. No additional reflection target or shadow-light pool is allocated.

## Vessel presentation

The existing river fleet contains two freighters, one tanker, one excursion vessel and eight fishing vessels. Each keeps a single hull draw with per-vertex painted hull, superstructure, glass, deck, metal and cloth roles, plus its navigation fixture draw. Optional weather adds directional wetness, restrained salt staining, attached pennants and fixed-end rigging stays.

Static skin variation uses deterministic vessel identity and initial placement or berth exposure. Each marina owner has its own restrained paint/wear field. The pattern stays attached to the hull when the vessel moves, while current rain adds an independent wet layer. Material roles bound roughness and metallic response; industrial/ferrous surfaces can show rust, while fiberglass, canvas and glazing are protected. Player livery colors remain authored. This is an analytic art treatment, not a Higgs-field or physical corrosion simulation, and does not allocate another texture or render batch.

The two player boats retain their geometry, livery, cockpit anchors and controls. Their optional weather presentation preserves authored optical surfaces and excludes the rider's materials. The Coast Guard response models use the same displayed-water pose rather than an independent bobbing clock.

The Yacht Club's 32 craft retain eight material batches. All 83,200 original boat vertices have exactly one deterministic owner, and no triangle crosses owners. Shared uniform poses provide each boat's water heave and rotation. Ten small sailboat pennants are appended to the existing canvas batch. Exact material classification repairs distinguish the navy painted hull from marine canvas without changing unrelated classifications. The existing four-light pool retains its capacity and behavior.

Navigation fixtures distinguish underway, anchored and moored states. With the authored +Z bow convention, port red is on +X and starboard green on -X. Restricted daytime visibility enables navigation output; weather reduces deck glare instead of dimming navigation lamps. Sector choices are informed by the [US Coast Guard navigation rules](https://www.navcen.uscg.gov/navigation-rules-amalgamated) and [arcs of visibility](https://www.navcen.uscg.gov/navigation-rules-arcs-of-visibility). These fixtures support game fidelity, not navigation use.

## Verification contract

The original full and diagnostic desktop/phone ride checks, gallery and canal sweep remain separate and unchanged. The added native maritime/weather reviewer uses ordinary Guide travel, Settings, boat boarding, chase-view selection and trusted keyboard/pointer input. Read-only `__belleWeather` and `__belleMaritime` observers are available only with `?gds-capture`; they expose copies of state and diagnostics, with no actor or camera setters.

Five new native windows cover harbor fog, a Jefferson storm, a canal storm, offshore rain and a hydroplane storm. Each must collect at least **90 eligible seconds within 120 wall seconds**, with **p95 frame time no greater than 50 ms** and **zero eligible intervals over 250 ms**. The original raw sample history, graphics settings, movement evidence, effect submissions, screenshots and independent browser cadence are retained. A window cannot pass merely because its scene observer exists or its camera moves. Actual native renderer identity and the sealed source/build inventory bind results to the candidate.

The full and diagnostic original ride lanes continue to use their established workload. Phone means native Chrome with an emulated phone viewport unless an artifact explicitly identifies a physical device. Local software-rendered game pictures establish appearance and shader behavior only; they never substitute for native performance acceptance.

After an authorized main merge, Pages must build and deploy that revision. Public verification then checks the served manifest and asset hashes, and uses the actual game controls to inspect ecology and weather. A source change, flag, PR merge or local build alone does not establish a live deployment.
