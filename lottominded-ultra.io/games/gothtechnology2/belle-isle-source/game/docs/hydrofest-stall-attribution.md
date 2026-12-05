# Hydrofest native stall attribution

This separate diagnostic investigates frame-gap pauses in the Hydrofest
preview. It preserves the game, graphics, dependency versions, original browser
review and its acceptance limits. The first retained failure was a 315.8 ms
interval on candidate `3681f0ab5b2a99ec54c1b9e150d727ae1db3b176`; the existing
frame-gap safeguard paused that race at 16.575 seconds. Its archive identifies
the pause but does not identify the operation that caused the delay.

## December 5, 2026 evidence and the remaining question

The [normal native review](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47168987162)
of candidate `2da1f72fb0ead50435063ca45eef404cbd33286d` has completed. Both
viewport lanes finished their original 90-second RAF measurement within its
frame-time limits:

| Normal lane | Samples / wall time | p95 | Largest measured interval | Intervals over 250 ms | Subsequent outcome |
| --- | --- | --- | --- | --- | --- |
| [Desktop](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47168987162/job/144476813520) | 5,387 / 90,000 ms | 18.0 ms | 46.3 ms | 0 | All six boats finished at simulation time 111.375 s; original review passed |
| [iPad viewport](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/47168987162/job/144476814080) | 5,388 / 90,016.5 ms | 17.9 ms | 104.2 ms | 0 | Race later paused for a frame gap at simulation time 90.400 s; original review failed |

The iPad failure snapshot is after the measured window. The normal report
does not contain the duration or trace of that later gap. The original harness
takes its `after-90-seconds` screenshot and then awaits race classification;
their position in the sequence is a reason to observe these boundaries, not
evidence that either operation caused the pause. The successful 90-second
measurement does not turn the failed original iPad review into a pass.

The recorder therefore continues RAF timestamps, CPU profiling and the
browser-wide trace after the original 90-second measurement, through the
unchanged post-window work, until the browser-close hook begins final export.
The candidate remains separate from this diagnostic branch.

## Isolated native workflow

`.github/workflows/belle-hydrofest-stall-attribution.yml` runs only on a push to
`diagnostic/hydrofest-stall-attribution-20261203`. It has no pull-request or
manual-dispatch trigger. Its single macOS 15 job uses the original native Chrome
iPad viewport lane: 1194 by 834 CSS pixels, DPR 2, touch/mobile input and the
original Metal launch arguments. This is desktop Chrome emulation, not a
physical iPad.

Checkout and `HYDROFEST_SOURCE_SHA` both use that push's `github.sha`. Before
installing dependencies, the workflow fetches immutable candidate
`2da1f72fb0ead50435063ca45eef404cbd33286d`, verifies its tree
`f9ea1b4dde334f46b8a115051c871be23ed6d9a2`, and compares the entire committed
repository, including files outside the sparse checkout. Only the seven named
diagnostic modules/tests, this document and the new workflow may be added.
Any other addition, modification, deletion, rename or nonregular diagnostic
file fails the job before capture.

`equivalence-receipt.json` retains both head/tree identities, the complete
categorized diff, errors and matching Git object IDs for application source,
assets, dependency manifests/locks, the original harness/workflow and all
reused trace modules. The diagnostic tree is different because it contains
the recorder; the receipt proves the protected application content is unchanged.
Both existing dependency trees are installed with their original `npm ci`
commands. All three focused test files must pass before the wrapper runs.

The workflow retains the raw diagnostic directory and the original report and
screenshots for 14 days with an unconditional artifact-upload step, including
when the original harness or collection fails. A diagnostic failure is not
converted into a successful workflow to publish evidence.

## Running the diagnostic

Use a clean checkout of the diagnostic branch, Node 24, the repository's pinned
dependencies, Playwright test tooling from `gothtechnology2`, and installed
Chrome. Run from `belle-isle-source/game` on a host with a native GPU:

```sh
HYDROFEST_DEVICE=ipad node scripts/hydrofest-stall-trace.mjs
```

On Windows PowerShell:

```powershell
$env:HYDROFEST_DEVICE = 'ipad'
node scripts/hydrofest-stall-trace.mjs
```

Local `desktop` and `phone` choices also retain the original viewport, device
pixel ratio and input options. Software rendering and alternate review ZIPs
are rejected by this diagnostic. The normal harness keeps its original choices.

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
| `equivalence-receipt.json` | Workflow-level candidate comparison, complete categorized diff and unchanged application/dependency/harness object identities |
| `contract-tests.tap` | Workflow result of all focused trace, source-binding and observer tests |
| `sources/`, `sampled-scripts/` | Exact browser-served and debugger-retrieved JavaScript, with separate SHA-256 receipts |
| `maps/`, `map-sources/`, `original-sources/` | Unchanged source maps, their embedded content and committed application sources |
| `script-parsed.json` | Raw script IDs, execution contexts and declared source-map addresses |
| `trace-evidence.json` | Continuous capture status, frame/trace clock mapping, screenshot/classification boundaries, source bindings, validation errors and explicit limitations |
| `process-exit.json` | Original process failure preservation and diagnostic collection status |

The browser-close hook exports CPU, trace and sampled source while Chrome and
Vite still exist. The original harness writes its report after closing Chrome;
the launcher waits for the harness to return, then accepts exactly one newly
created report. A preexisting or ambiguous report is rejected.

## Exact timing and source binding

A separate RAF observer records timestamps without replacing RAF or changing
the original callback. Every original interval must match one unique contiguous
sequence. No samples are removed, rounded or interpolated. The required native
UserTiming marks are `measurement-before`, `measurement-after` and
`capture-after`. They bind the original measurement and the extended capture
to the trace clock; the before mark is never substituted for the original
first RAF timestamp. Every original interval over 250 ms remains in the
original report and timestamped outlier list. Later passive RAF gaps are
retained separately and never folded into the original p95, FPS or stall count.

`fullCapture` describes complete observed RAF intervals, ending at the last
passive RAF timestamp. Its `unobservedTailMs` records the time from that RAF
to `capture-after`; this is a lower bound on an unfinished interval, not a
measured frame duration. A tail over 250 ms blocks complete collection because
it could hide a further gap. Separately, `captureEnvelope` extends from the
original first RAF through the `capture-after` marker. CPU and native process
coverage are checked across that entire envelope, including operation brackets
that finish after the last RAF. An acceptable RAF tail cannot excuse missing
CPU or trace evidence for a later screenshot or classification operation.

The observer records the post-90-second screenshot and classification call
boundaries without changing their arguments, result or rejection. These
operation receipts include page-clock marks, host promise start/end times and
before/after diagnostic state when available. Host and page clocks remain
distinct; only matching page/trace markers establish trace timestamps. Missing
optional boundary observations are explicit and do not create a synthetic
successful operation. These observations can locate a pause relative to the
automation, but causation still requires supporting trace events.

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
CPU and process-activity coverage must extend through the entire
`captureEnvelope`, ending at `capture-after`, rather than stopping at the last
complete RAF interval. Original 90-second coverage alone cannot certify that
later evidence was collected.
Process-name metadata alone is insufficient. Missing source maps, unknown
sampled external code, dropped timestamps, lost trace data, malformed streams,
source changes and incomplete exports remain explicit failures.

Trace flushing, complete stream export, source-response reads, source draining
and sampled-script export all have bounded deadlines. Partial raw evidence is
retained when an export fails.

Diagnostic page reads for probe installation, measurement-end marking,
operation boundaries and final probe export each have a 15-second deadline.
A failed observation is retained as a collection error while the original
call's result or rejection is preserved. A stuck page read must not prevent
raw CPU/trace recovery or indefinitely withhold the original harness failure.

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
