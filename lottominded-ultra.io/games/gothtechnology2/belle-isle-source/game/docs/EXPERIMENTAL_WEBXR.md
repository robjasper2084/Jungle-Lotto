# Experimental Belle Isle VR

On a trusted HTTPS build, add `?vr=experimental` to the game URL. Start a solo electric-wheel or walking session. Open **Menu → Settings & controls → Experimental VR** to choose a preset, tracking origin, turn mode, hand, sensitivity, walking pace and seated eye height. Choose **Enter VR**. A compatible browser must grant an immersive session.

The island guide opens on entry. Point and select a destination to travel using the existing Detroit Guide or choose **Resume exploring**. A tracked ray can operate the guide and exit with a compatible hand pinch or controller select. Stick movement requires two neutral, tracked XR-standard controllers. Tracking interruptions pause movement and reopen the guide. Driving, flight, boating and multiplayer are outside this experimental build's acceptance scope.

## Independent VR presets

| Preset | Target | Framebuffer scale per axis | Requested fixed foveation | Shadow policy |
| --- | --- | --- | --- | --- |
| Comfort | 72 Hz | 0.8 | 1.0 | Contact shadows |
| High | 90 Hz | 0.9 | 0.65 | Mapped shadows |
| Ultra | 90 Hz | 1.0 | 0.35 | Mapped shadows |
| Extreme, locked | 120 Hz | 1.0 | 0.5 | Mapped shadows |

Framebuffer scaling and foveation can reduce visible detail. The runtime controls foveation support and display cadence. High and Ultra use the existing High island assets. Ultra uses the full recommended framebuffer with lighter foveation. Dedicated 4K assets, additional reflections and headset-specific visual acceptance remain pending. The initial recommendation is Comfort. Refresh increases require matching physical trial evidence, and Extreme remains unavailable in the selector.

## Session measurements

After exiting, choose **Save last VR session measurements** in Settings. The JSON records the entry module, application cadence, rendered stereo view count, runtime rate where available, application CPU work through render submission, frame interval distribution, long gaps, interruptions, and Three.js resource counts. The missed-refresh estimate uses intervals with a known and stable runtime rate. The report reserves separate fields for unavailable GPU, compositor, thermal and heap measurements. Pose and location data are excluded.

Final acceptance requires the requested five-minute landmark trials and a 30-minute physical run at the tested quality. Record browser, headset, build and settings alongside the JSON. Use headset performance tools and the headset capture function for compositor measurements and genuine recordings. Device refresh rate alone cannot establish delivered gameplay FPS.

The standard desktop/mobile path and production deployment stay outside the experimental flag. The shared GPU freeze investigation continues in [the rendering repair](https://github.com/robjasper2084/Jungle-Lotto/pull/400).
