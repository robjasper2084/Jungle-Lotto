# PR #226 full-scene native control on current main (December 1, 2026)

**Diagnostic only. Do not merge.**

This Markdown file is the **only** change from deployed commit `3502dcb64c27f5377f55cfcc77e691a946c26171`. It triggers the repository's *unchanged* `.github/workflows/belle-sustained-profile.yml` on a draft PR, creating a matched 90-second native Apple/Metal reference for the live game without the unmerged beach geometry.

Compare the four job result types and their complete raw artifacts against independent current-main + PR #226 beach candidate [draft PR #324](https://github.com/robjasper2084/Jungle-Lotto/pull/324), source commit `7fdf9f0f5b70b6fdb7a897d8e0ab697b4f44cfa1`, base 3502dcb64c27f5377f55cfcc77e691a946c26171.

Both must preserve the original High desktop 1440×900 DPR1/scale1, Smooth phone-viewport 390×844 DPR1/scale1, real trusted W key held over at least 90 eligible seconds, native ANGLE Metal, original routes and all frame samples. Desktop acceptance requires p95 <= 50 ms **and** zero eligible frame intervals >250 ms; no changes to thresholds/deadlines, geometry quality, vegetation, water, sunlight, shadows, reflection, collision, or controls are permitted.

The earlier PR #226 synthetic merge run 46557886350 (head 2d094f7) failed full desktop at 66.8 ms p95 and one 266.4 ms MacArthur Bridge interval (reported render-submit CPU 49.5 ms). Diagnostic desktop passed at 33.8 ms p95. This does not prove the beach assets caused the full-scene regression.

This branch is read-only with respect to runtime behavior; CI evidence is not a release certification.
