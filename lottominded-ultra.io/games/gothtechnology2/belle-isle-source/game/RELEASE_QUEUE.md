# Belle Isle release queue

The shared queue and verification records live on `coordination/belle-isle-release`. GitHub snapshot on 2026-12-10. All listed PRs were open drafts. Recheck refs before integrating. Rows give the release order, with #383 feeding #382.

| PR | Head | Target | Work |
| --- | --- | --- | --- |
| [#398](https://github.com/robjasper2084/Jungle-Lotto/pull/398) | `e0a6694139c5b92a1afe67bbe2928756dabe7b6e` | `main` | Pages, media and activity checks passed. Desktop Metal timed out before the ride. Windows High reached 33.4 ms p95 with 9 stalls over 250 ms. |
| [#400](https://github.com/robjasper2084/Jungle-Lotto/pull/400) | `e79340379d9ace966f79a54cfbd5656edf7ddfbf` | `main` | Windows High 33.4 ms p95, 216.7 ms maximum, 0 frames over 250 ms. GPS follow had 15 stalls on the initial run and 0 on the uninstrumented repeat. Repeat ride recorded 0 stalls. Draft. [Hosted profile](https://github.com/robjasper2084/Jungle-Lotto/actions/runs/48653755155). |
| [#382](https://github.com/robjasper2084/Jungle-Lotto/pull/382) | `4cb5453269532a8eed288165d36e79fa01210200` | `main` | Graphics recovery integration |
| [#383](https://github.com/robjasper2084/Jungle-Lotto/pull/383) | `c84826a7c8f1e3c7d403682297aa6fcc41a5a11a` | `candidate/graphics-recovery-core-rebase-20261207` | Integrate into #382 before release |
| [#390](https://github.com/robjasper2084/Jungle-Lotto/pull/390) | `e1c9213134636c5068c3f4a3841e8b9d249be541` | `main` | Lossless parking batches |
| [#393](https://github.com/robjasper2084/Jungle-Lotto/pull/393) | `2ac85b1b3d2a1be897c3b4fea445f93fbb4d26f9` | `main` | Unicyclist resource ownership |
| [#367](https://github.com/robjasper2084/Jungle-Lotto/pull/367) | `c8ae995af0f3f003bcf65e1e3d39f2a6935fd724` | `feature/belle-autonomous-cadillac-traffic-jetson` | Port remaining traffic changes after #390 and #393 |
| [#368](https://github.com/robjasper2084/Jungle-Lotto/pull/368) | `e49f8277f6da131f33d2964f671675278c11afa6` | `upgrade-redesign` | Detroit Live Earth, reconcile with production |
| [#399](https://github.com/robjasper2084/Jungle-Lotto/pull/399) | `d90238bc52b53de5bdcf09c5fdf168c227aca774` | `main` | Ultra Cinematic after stability verification |

The scheduled ordered-release, traffic-verification and Detroit Live Earth tasks now honor this queue. Traffic verification owns #367 test evidence. Ordered release owns #367 release verification and deployment. Detroit Live Earth owns #368 when its predecessors qualify. The original scheduled intervals and active states were verified after coordination.

## Consolidation evidence

At #398 commit `e0a6694139c5b92a1afe67bbe2928756dabe7b6e`, all 7 changed files from #392 and all 6 from #396 match their source blobs. For #391 and #397, respectively 2 of 3 and 8 of 9 match. In each case the remaining file is the integrated Pages builder. Keep the historical evidence and perform Pages acceptance on #398.

At #400 commit `baac3b7a00f0f7849e6cfd604b4d65624ba99631`, 2 of 5 changed files from #394 match exactly. Its landmark shader code, scene warmup and warmup test differ. Reconcile those differences on #400. The rider-shadow warmup source itself was identical on both candidates.
At #398 `e0a66941` and #400's source baseline `13e6c57d`, the complete gameplay entry source has the same Git blob `c5f04948f2c4387539eb1b2127473888cd8aea95`. Both use the original full ride driver `c722b5810a7693e5ece72ed00b4401e7cde7267a`. Their shadow and scene-warmup sources differ. Keep the shared investigation on #400 and require a separate acceptance result for any integration onto #398.
