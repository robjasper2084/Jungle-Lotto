# Repaired matched-source roof comparison

This follow-on binds a new, explicitly defined source pair to the unchanged #262 native comparison implementation. It does not replace the historical before source, overwrite its failed evidence, or claim that the historical comparison passed.

| Role | Commit | Tree |
|---|---|---|
| Final combined candidate C4 | `f2bbbe6945b0a3cdb8f6d68d7cf490cc1bc45576` | `a5cfdf89e7f061b18b7f457f61f58e3896e9f81b` |
| Synthetic combined control B4 | `768e09e0db168ad6f58c9fd6ce13e4224b302dea` | `abf26d31d2c07a8c1eb9a7e5e4eb9f5d4bcdbf8f` |
| Historical #262 diagnostic | `c97508d87d9c3ba49c44f6441a1ef978a491a93d` | `6425cc94cb1bacc8614457e3fc2f386f64090517` |

These published commit identities have exactly the same trees as local validation candidate `afa9c7a1c71376fc41c5296da6ff2b9781306c16` and local control `77ba25846664ed5fcd9e0401d9e3ed550f5e505e`, respectively. Publication changed commit metadata/ancestry, not source or asset bytes. The successful C2 matched-pair diagnostic `cf402300d584d06d70aa30a5b5e1470d2f36832f`, PR #286, and native run `46161036781` remain unchanged. Its original artifact `15270037363` (SHA256 `9f7251677a2ef62b58f950400e704cb7c3720615b6cc28411e008d6cb451c04c`) remains separate evidence. The earlier prepared diagnostic `ed7eca5a4e2b3b296769bc3e0f76978e901e8cee` and its receipts also remain retained. This new branch is a separate direct child of the historical #262 diagnostic and explicitly selects the final combined C4/B4 source pair; it does not rewrite either earlier result.

The successful C3 matched-pair diagnostic `eaef08bd84a3ae0a8ceb215137359c5d8a51a23d`, PR #287, native run `46169013082`, and original artifact `15272734068` (SHA256 `4a85d46d783733ba1ccbfb60c1f9b580033db5031bf93cc5af70b0e131931613`) remain unchanged and separate. The C4/B4 pair requires its own exact-source result. The C3 application route and performance failures also remain retained.

B is a direct child of C. Its entire Git tree differs from C in exactly four files: the three Aquarium GLBs restored byte for byte from historical before `bf2fa1eaef4c529e8428f2ac1d0ac5a897a1e112`, and the three matching hash literals in `stagedLandmarkStudies.ts`. All repaired runtime and test source is otherwise shared. B is a diagnostic control, not a production proposal. The original canonical source and model receipts remain unchanged; the control is verified through the comparison's original model pins and explicit three-hash restoration, not by claiming it is the original commit.

## Unchanged original comparison

The original `.github/diagnostics/pr248-roof-compare` directory retains every implementation, fixture, observer, assertion and test byte. Its only changed file is `pins.json`, where only the two selected source head/tree pairs change. The historical #262 branch and its workflow remain untouched. **The workflow copy on this new diagnostic branch has explicit source/input-binding and additive provenance changes.** It is not described as byte-identical to the historical workflow.

The actual workflow keeps the original path `.github/workflows/belle-pr248-roof-comparison.yml`. Its existing two diagnostic-head selectors remain and the isolated head branch `upgrade-redesign-pr262-final-phone-comparison-20261128` is added, targeting the original roof branch `upgrade-redesign-aquarium-roof-ends-20261126`. There is no free-form application ref input or competing workflow. All three original checkout steps and their `persist-credentials: false` settings remain.

`workflow.mjs` constructs the selected workflow copy from the exact historical workflow using only declared source, trigger, supplemental-source checkout and provenance operations. The provenance wrapper requires the executed YAML to match that transformation exactly. The original platform, Chrome setup, locked dependencies, compile commands, complete original contract-suite command, native driver command, four-view/sixteen-image fixture, shadow cadence, geometry/material/camera/order/ownership/mutation checks, pixel outputs, immutable input artifact and limits remain unchanged. Limits remain 15 seconds per transfer, 13 minutes per native variant, 30 minutes per capture step and 45 minutes per job.

All original tests run unmodified against the **actual selected diagnostic and executed workflow context**. The original workflow contract still checks the selected B/C refs, all three credential settings and its original head selector. No test is skipped, filtered, removed or redirected into a different historical context. An earlier uncommitted design retaining unchanged old YAML with new source pins correctly failed this workflow test; that failed local receipt remains separate and was not treated as a pass.

## Explicit additional provenance

The unchanged original provenance implementation now binds the actually executed workflow at its original path. This wrapper additionally:

1. Requires this diagnostic revision to be a direct child of the pinned historical diagnostic `c97508d...`. The diagnostic checkout uses depth two; the two changed historical blobs (old pins and workflow) are also included as supplemental snapshots, so sparse authenticated checkout fetches them. Every other historical core blob is identical to the selected core. Missing or changed historical Git objects fail closed.
2. Reads the exact historical tree/blob/commit objects, verifies the supplemental snapshots against them, and archives the complete historical diagnostic source/workflow/commit under `historical-diagnostic/`. It preserves the selected comparison bundle, its new source pins and the actual selected workflow through the original provenance implementation.
3. Verifies all original comparison/test files against the historical checkout and permits only the declared `pins.json:sources` change.
4. Archives the actually executed selected workflow as `follow-on-workflow.yml` (also retained by original provenance as `workflow.yml`), all supplemental source, and their exact Git/source manifests in `follow-on-source.json`. Metadata explicitly records that this workflow copy's input binding changed.
5. Verifies both full application trees, direct B-from-C parentage, exact four-file delta, all six original model pins, and exactly three source hash substitutions. The restored complete loader must match the historical loader byte/hash/blob receipt.
6. Rechecks all diagnostic, workflow and application bindings after capture, in addition to the unchanged original input checks.

`paired-application-source.json` records the full-tree comparison and model/source bytes. Both successful and failed outputs are retained. The historical failed artifact remains identified explicitly in `binding.json`: artifact `15185057851`, run `45967212924`, SHA256 `a3594c0e6e9de7d9e5a7ed6441e4cdbe6e577917b2892de27c65d56a648a90a3`. The new experiment does not relabel or accept it.

## Scope of any successful result

Passing this experiment would demonstrate the original roof closure delta on the repaired matched codebase. It would not, by itself, prove that changes shared by B/C preserve every historical `bf2fa1...` behavior. In particular, a passing repaired pair is not an original-before-versus-final proof of the loader change. Original historical receipts and the independently reproduced original failure remain separate evidence.

The unchanged comparator still reports `releaseAcceptance: false`, requires manual appearance review, and does not assert before/after pixel equivalence. It retains repeated-frame equality and full/cropped pixel differences. Original sustained performance, native public-input walking, full exterior visibility, collision/fit and other application acceptance gates remain separate and must be run on final C.
