# Hydrofest native stall attribution

This is a separate diagnostic for the unresolved frame gap in the Hydrofest
preview. It does not change the game, its graphics, or the existing browser
review. The first retained failure was a 315.8 ms interval on candidate
`3681f0ab5b2a99ec54c1b9e150d727ae1db3b176`; the existing frame-gap safeguard
paused that race at 16.575 seconds. Its archive identifies the pause but does
not identify the operation that caused the delay.

Candidate `2da1f72fb0ead50435063ca45eef404cbd33286d` has its own normal native
review queued. This diagnostic is kept on an isolated branch so preparing it
does not replace that candidate or cancel its pending review.

## Running the diagnostic

Use a clean checkout of the diagnostic branch, Node 24, the repository's pinned
dependencies, Playwright test tooling from `gothtechnology2`, and installed
Chrome. Run from `belle-isle-source/game` on a host with a native GPU:

```sh
HYDROFEST_DEVICE=desktop node scripts/hydrofest-stall-trace.mjs
```

On Windows PowerShell:

```powershell
$env:HYDROFEST_DEVICE = 'desktop'
node scripts/hydrofest-stall-trace.mjs
```

The optional `ipad` and `phone` lanes retain the original viewport, device pixel
ratio and input options. They are desktop browser emulations, not physical
iPad or phone certification. Software rendering and alternate review ZIPs are
rejected by this diagnostic. The normal harness keeps its original choices.

The launcher verifies the unchanged original harness's Git blob
`19c638180f2e9159f44a8d0688bc4d7ad03d90c2`, all executed diagnostic modules, and
the clean source head/tree. It imports the original harness without replacing
its evaluation callback, input sequence, scene, frame-gap safeguard or limits.
The source is checked again after capture.

## Retained evidence

The normal report and screenshots remain under `output/hydrofest-browser/`.
Additional evidence goes under `output/hydrofest-stall-trace/`:

| Artifact | Purpose |
| --- | --- |
| `browser-trace.json` | Complete browser-wide raw trace stream, including emitted nested, asynchronous and cross-thread events |
| `renderer.cpuprofile` | Renderer call stacks and original signed sample time deltas |
| `original-report.json` | Byte-identical copy of the newly written original harness report |
| `source-receipt.json` | Clean source head/tree, original harness identity, executed observer modules and dependency inputs |
| `sources/`, `sampled-scripts/` | Exact browser-served and debugger-retrieved JavaScript, with separate SHA-256 receipts |
| `maps/`, `map-sources/`, `original-sources/` | Unchanged source maps, their embedded content and committed application sources |
| `script-parsed.json` | Raw script IDs, execution contexts and declared source-map addresses |
| `trace-evidence.json` | Capture status, frame/trace clock mapping, source bindings, validation errors and explicit limitations |
| `process-exit.json` | Original process failure preservation and diagnostic collection status |

The browser-close hook exports CPU, trace and sampled source while Chrome and
Vite still exist. The original harness writes its report after closing Chrome;
the launcher waits for the harness to return, then accepts exactly one newly
created report. A preexisting or ambiguous report is rejected.

## Exact timing and source binding

A separate RAF observer records timestamps without replacing RAF or changing
the original callback. Every original interval must match one unique contiguous
sequence. No samples are removed, rounded or interpolated. Two native
UserTiming marks map the page clock to the trace clock; the before mark is
never substituted for the original first RAF timestamp. Every interval over
250 ms remains in the original report and timestamped outlier list.

Vite serves transformed development modules. Application source-map contents
must match the committed source, either directly or after reversing only
validated import-specifier replacements and a strictly checked data-only Vite
environment prefix. The exact maps stay unchanged; transformation spans and
distinct original/transformed hashes are retained. Dependency and Vite tooling
receipts are labeled separately and do not claim Git application binding.

## What constitutes usable collection

Collection requires the unchanged 90-second measurement, a native renderer,
complete loss-free trace export through EOF, two matching full-file hash/parse
passes, valid original CPU samples, unique frame/clock alignment, bound
application sources, and meaningful renderer/browser/GPU process activity.
Process-name metadata alone is insufficient. Missing source maps, unknown
sampled external code, dropped timestamps, lost trace data, malformed streams,
source changes and incomplete exports remain explicit failures.

Trace flushing, complete stream export, source-response reads, source draining
and sampled-script export all have bounded deadlines. Partial raw evidence is
retained when an export fails.

`collectionComplete` and `attributionReady` describe evidence availability,
not the cause of a stall. GPU process activity does not establish hardware GPU
execution or presentation timing. A named operation still needs supporting
cross-thread events and source evidence before an application repair is chosen.

Profiling, debugger observation and the extra RAF observer add overhead. Every
result remains `diagnosticOnly: true` and `releaseAcceptance: false`, even when
collection succeeds. The original harness's failure status is retained. This
diagnostic cannot clear the normal p95 limit, zero-stall requirement, full-game
visual/collision gates or the physical iPad High-quality test.

## Focused verification

```sh
node --test scripts/hydrofest-trace-contract.test.mjs scripts/hydrofest-trace-sources.test.mjs scripts/hydrofest-trace-observer.test.mjs
```

These fixture and Vite-serving checks validate the recorder's contracts. They
do not constitute a native Chrome run or a new performance result.
