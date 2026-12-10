# Belle Isle project state

## Current release hold

#398 remains first in the release queue. Draft #400 at `e79340379d9ace966f79a54cfbd5656edf7ddfbf` completed the original Windows High ride with 33.4 ms p95, 216.7 ms maximum, 0 frames over 250 ms. The measured mesh was the Midnight Chrysler 300C far exterior. GPS passed. The separate GPS-follow sample had 15 stalls over 250 ms and a 1172.2 ms maximum. Investigate GPS-follow timing and collect hosted native and required M1 iPad evidence before integrating with #398. [Hosted profile](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48653755155). The last verified public bridge-landing entry was `index-D8FN9QCp.js`.

The fresh uninstrumented control on the same commit measured 0 ride stalls (p95 16.8 ms, maximum 150 ms). In three separate 30-second synthetic GPS windows, off, marker and follow recorded 0, 0, 0 stalls over 250 ms, respectively. Follow p95 was 24.5 ms and maximum was 43.9 ms. The intermittent stalls remain under investigation. [Hosted native profile](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48653755155).

## #398 activity check

The completed Pages investigation covered the desktop Beach frame evidence check. The owner is the #398 activity worktree on branch `repair/pr398-activity-visual`. Update the shared evidence helper and its regression coverage here. The #400 worktree owns the general shader and warmup investigation.

The [Pages build](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48521660002/job/149065664949) tested merge commit `80d283757a5420d33a1f0678e8aaf51c25abe3e3`. Its tree `e4d80ce4617c3afaea6838d9cbd8c12df6ffa559` equals the PR head tree. The desktop route reached Belle Isle Beach in first person on foot. The external 50-second frame-evidence deadline fired before the screenshot. The failure capture shows sand and open water. The historical capture contains no timestamp for fence submission, signal or either paint callback.

The game build from the sibling art-direction workflow uses different graphics flags. Use the Pages flags and source tree for comparison. Mobile emulation and reduced-motion CI passed their own activity routes. Only the desktop case exercises the Beach check.

The original native desktop and phone checks also failed. That first Pages run ended before measuring the package.

Commit `e0a6694139c5b92a1afe67bbe2928756dabe7b6e` updates the existing #398 draft. It resolves the canvas and inserts the GPU fence in a single browser evaluation. The driver records the host request, observer entry, flush, signal and both paints. Both original deadlines and all route assertions still apply. [Hosted Pages validation](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48605622113)

The complete hosted Pages build succeeded on the candidate tree. All three activity cases passed, the original and audited media selection matched, and 3,120 files totaled 1,007.40 MiB. This pull-request build did not deploy. The remaining release work includes native performance and required physical hardware evidence.

## Shared native warmup

The #400 worktree owns `src/belle/rideShadowWarmup.ts`. Commit `13e6c57d9033d94180b9f813ba39cc17801afbc1` polls the existing GPU fence independently of compositor callbacks and rejects completion first observed at or beyond 3,000 ms. Timeout stacks include view coordinates, draw mode, poll count and elapsed time. The reusable evidence reader and the original sustained workflow archive the resulting summary alongside each native report. Apply the shared runtime change to #398 only after checking the matching native results. [Native Metal run](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48609065703)

Hosted Pages reproduced the timeout at x=0, z=0 in all three activity cases. A Windows SwiftShader trace of the hosted build found that the GPU was still processing the scratch shadow and scissored color submissions after the deadline. Deferring color-only leaf meshes during the scratch pass moved uploads into the following color pass and still failed. That experiment remains confined to the diagnostic harness. Compare the native renderer's failed view with these traces before changing production rendering. [Hosted Pages failure](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48609065422/job/149376066530)

The hosted Metal desktop failed at x209.87/z369.58 in a scissored bridge preparation view. D3D11 reached gameplay on both PRs but failed the zero-stall requirement. The five-spotlight shader experiment reduced the worst Windows interval on one #400 trial from 41,984 to 1,800 ms. Three stalls remain. That lighting trial used `13e6c57d` as its base.

The production two-layer terrain reported at MacArthur Bridge was reproduced from the user's URL. #395 already repairs the dry-land overlap and exposed bank on main. The real-scene matched images, mapped prop heights, three low inbound hover trajectories and 49 regression checks are recorded in TEST_RESULTS.md. The production site still serves the older deployment.

The native full phone job reached the same fence gate on a full launch view at x413.25/z736.93. Two Windows source experiments were rejected. The shader trace identifies first-use Jetson, Cadillac and unicyclist materials during input. See TEST_RESULTS.md for the paired run measurements, asset details and hosted job.

Draft #400 added the compact reader and a material-group correction at `6fc366bd2ffdb5a2121d3a0a0cfe6c3da0a97fd8`. The diagnostic located delayed completion within the skinned rider shadow pass. On different captures the first delayed marker followed different rider draws. The shared trace can replay these boundaries on the original build, without changing the game fence.
