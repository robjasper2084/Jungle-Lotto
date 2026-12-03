# Retained interim findings

These measurements describe the initial, uncommitted implementation observed during development. They are not the final candidate. Both were reported to the implementation owner and root reviewer before refinement.

## Wheel release and braking

At 120 simulation steps/second, after one second of full throttle on clear, flat pavement:

| Measurement | Baseline | Initial candidate |
| --- | ---: | ---: |
| First-frame launch acceleration | 0.183333 m/s² | 0.022596 m/s² |
| Motor release time below 0.001 m/s² | 0.241667 s | 0.758333 s |
| Integrated positive motor acceleration during one second after release | 0.871111 m/s | 1.072136 m/s |
| Peak added speed after release | 0.731539 m/s | 0.854953 m/s |
| Motor acceleration 250 ms after release | 0 m/s² | 1.052236 m/s² |

After three seconds of full throttle, the first 100 ms of deliberate negative-throttle braking added 0.076401 m/s in the baseline and 0.103079 m/s in the initial candidate while motor torque reversed. These trials began at slightly different speeds because launch had changed, so subsequent verification used an identical trusted starting snapshot to isolate the brake response.

The owner restored the original deliberate-braking torque sequence exactly and shortened ordinary-release settling. See the final comparison JSON for the matched-initial-state measurements.

## Drone cruise handoff

Both baseline and initial candidate had stale local drone speed when cruise control was active. A drone accelerated to 21 m/s, locked cruise, raised cruise by 40 mph, and held neutral for 7.5 seconds. It reached approximately 38.89247 m/s. Cancelling cruise and requesting half throttle then produced a one-tick speed drop to 20.88333 m/s in baseline and 20.96500 m/s in the initial candidate.

This existing abrupt handoff was reported for a narrow repair to keep the new drone velocity spring synchronized with actual cruise velocity. Final outcome appears in the final report.
