# Belle Isle Explorer engineering

These instructions apply within this game directory. Repository-wide guardrails still apply.

- Start with RELEASE_QUEUE.md and PROJECT_STATE.md. Verify the active head, base, workflow and owner before picking up work.
- Claim one source file per owner and use an isolated worktree per independent assignment. Keep at most three active agents by default. Share findings with any overlapping scheduled task and serialize tests that use the same GPU.
- Use Sol Medium for routine work, Sol High for complex implementation, Astra High for architecture and final review, and Astra Extra High for demonstrated GPU or recovery complexity. Use Terra Medium for visual review and Luna Low for inventories when available. Record the actual model.
- Read the failing step, relevant functions and changed sections first. Reduce large reports with deterministic scripts. Reuse evidence only when source tree, locked dependencies, environment, test inputs and settings match. Record each new hypothesis or source change before a retry.
- Use targeted checks during development and the original 90-second gameplay tests for release. Preserve High and Ultra geometry, textures, shadows, reflections, vegetation and collisions. Desktop p95 must be at most 50 ms, preferably 40 ms, with zero stalls above 250 ms. Verify on a physical M1 iPad where required. Keep the production package at or below 1,024 MiB. Keep the original assertions and deadlines.
- Record measured results in TEST_RESULTS.md and PERFORMANCE_BASELINE.json. Merge and deploy only verified, authorized releases.

For activity and native ride investigations, extract the workflow's JSON reports and run `node scripts/summarize-ci-evidence.mjs result.json report.json` from the game directory in #400 or its integrated successor. The summary retains each input digest, source identity where the driver supplied it, device, failure and measured phases. Read the underlying report for any unresolved discrepancy.

To trace a SwiftShader startup failure, run `node scripts/trace-rider-shadows.mjs <dist> <report.json> [pass]` from this coordination checkout’s game directory. Supply the built game from the source under investigation. The optional pass number selects the 1-based scratch shadow pass. The report records the browser, renderer, entry HTML digest, terminal game state and before/after GPU markers. The tracer’s exit code reports collection integrity. Use the original acceptance driver for release decisions.

For #400 traffic materials, run `node scripts/check-bridge-traffic-programs.mjs <dist> <report.json>` from this coordination checkout with Chrome and Playwright installed on a hardware D3D11 host. The check launches the real OneWheel selector and inspects linked program handles in both spotlight layouts, including the Chrysler exterior, Jetson rotor blur, and front and back faces of the spin-up blades. Run the unmodified 90-second driver in a separate browser for frame-time acceptance.
