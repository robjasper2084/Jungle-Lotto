# Meadow deer appearance

The December 12, 2026 candidate replaces the most visibly assembled features of the released Nature Center herd with a continuous, articulated white-tailed deer surface. The change is owned by PR #406 on `upgrade-redesign`. Actual model: **GPT-6 Astra Pro**. The comparison baseline is `0ef188353b52c080739012dc07c5c340f0c6743d`.

## Appearance and behavior

The torso, chest, neck, head and limbs now form one closed surface. The existing eleven-bone skeleton bends that surface continuously; its cervical hinge and grazing angles are adjusted while preserving the neutral skull position. The model has a tapered muzzle, smaller almond-shaped eyes and muted eye rims, split flat-soled hooves, white throat/belly/tail markings, matte short-fur detail and separate glossy eye/nose responses. The albino buck and fawn retain ivory coats and muted pink features.

Fawn markings are fixed to the coat in bind space. Their shader uses a surface-role attribute and derivative filtering rather than raised spot spheres. The far silhouettes retain ears, tails, noses and the buck's antlers within the original aggregate triangle budget. The actual normal-gameplay `deerHerd.mjs` path is changed; the separate opt-in instanced wildlife preview remains a distinct implementation.

The six animals retain their original identities, scales, starting locations, preserve behavior, flee/settle decisions and navigation bounds. The near-detail gate remains 48 m, display range 130 m and approach preparation radius 235 m. Six skinned draws and eleven bones per deer remain. The photographic fur binding reuses existing prepared texture assets, preserves authored palettes, and excludes hard surfaces from fur grain/relief.

## Construction and rendering cost

| Measured CPU geometry inventory | Before | Candidate |
| --- | ---: | ---: |
| Six near deer triangles | 53,708 | 40,764 |
| Six near deer vertices | 39,354 | 25,266 |
| Six far deer triangles | 1,512 | 1,512 |
| Near deer mesh submissions | 6 | 6 |
| Whole meadow submissions, near / far | 14 / 8 | 14 / 8 |
| Bones | 66 | 66 |
| Near deer buffer bytes | 2,683,488 | 2,063,736 |
| Far deer buffer bytes | 61,992 | 103,824 |
| Whole meadow geometry buffer bytes | 3,836,964 | 3,259,044 |
| Resident materials | 8 | 9 |

Near triangle count falls 24.1%. The new `deerSurface` stream costs 326,880 bytes across both LODs; it is included above. One additional material separates the deer coat from the unchanged fence binding. The decoded body retains a separate 120,096-byte CPU cache. Even including that cache, the measured geometry arrays decrease by 457,824 bytes. These are resource counts, not measured native frame-time savings.

The reproducible authoring command is `node ../tools/build-deer-body.mjs --check` from the game directory. The signed-distance construction and skin-weight-aware simplification run offline. Runtime decoding uses a 48,024-byte packed surface (2,002 vertices / 4,000 triangles), then copies it into each existing merged skin. The offline simplifier explicitly preserves the joint-weight gradients; ignoring those gradients produced creases during deep grazing. Position quantization is 1/16,000 m; packed body SHA-256 is `28d8facbb979ab2bbc1190a0a4c67e30dda06a1f2f025d1ae25bd30c16a9c03c`.

The coat wrapper retains its predecessor's shader, uniforms, cache identity, atmosphere owner and known shared-geometry provenance. An unknown predecessor remains excluded. This is covered by a regression that fails on the wrapper without the provenance registrations. Temporary body-part geometry/materials are disposed after merging; live resources remain intact.

## Preservation and startup

The fence, grass attribute/index bytes, all 137 collider records and preserve bounds hash identically to the original. The 104 historical random draws used by removed fawn spot spheres are retained so the later meadow grass remains unchanged. No quality setting, terrain collision, texture asset, reflection or shadow policy changes.

The herd is staged once and hidden while its textures and actual lighting-dependent color programs pass through the existing shared GPU preparation queue. A failed preparation retains that exact candidate, avoiding duplicate fence colliders and geometry on retry. The retry remains 10 seconds. The camera and scene come from the normal world update. Existing readiness helpers, absolute deadlines and native drivers are unchanged.

A separate whole-file-pinned test receipt reverses exactly four reviewed `world.ts` spans before the older historical test chain. The original receipts and rejection controls remain intact. Thirty-five mutations of the actual new world source are rejected. Four executed staging-flow tests cover success, texture failure, program failure and preview bypass, including ordering, hidden state, reuse, boundaries and retry.

## Evidence and limits

The twelve appearance tests cover shader composition, provenance, resource cleanup, bone influences, closed body topology, finite normalized weights, original resource ceilings and exact scenery hashes. A 23-second CPU pose sweep samples 116 poses per deer. Maximum local radius is 1.575790 m within the retained 1.75 m sphere; minimum sampled world Y is 0.00072599 m above flat terrain. Grazing muzzle minima are 0.0080–0.0147 m. Minimum sampled preserve-boundary clearance is 0.390510 m. These sampled checks do not prove every arbitrary terrain or future pose.

Matched 1200 × 900 before/after model renders cover doe, albino buck, spotted fawn, whole herd, grazing and alert posture. Chromium 158.0.8127.0 reports ANGLE/Vulkan SwiftShader. There are no console, page or GL errors. Near/far paths compile and render after context restoration. Actual High/Ultra `WorldAtmosphere` composition and hidden `warmLandmarkPrograms` calls also pass in the model fixture with deterministic 1-pixel cloud noise. These are controlled component images and shader checks, not full-island pixel parity or native performance acceptance.

Final full-application, build and package results are recorded in `TEST_RESULTS.md` and `PERFORMANCE_BASELINE.json`. Retain the original native 90-second High/Ultra routes, p95 below 50 ms (preferred 40 ms), zero intervals above 250 ms, physical M1 iPad checks and 1,024 MiB package limit. No merge, deployment or native stall repair is claimed by this appearance work.
