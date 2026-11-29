# East Jefferson Texture Workshop — isolated preview

No runtime imports, game geometry changes, deployment or integration. The procedural material generator proposes eight original material sets and references six existing building IDs from PR #284 at 79a3b0c9023fac24962048e4495fa50a74fbb84e. Material assignments are unapproved; colors and relief are authored estimates, not photographs or measured scans.

Run with Python 3.11+:
```
python -m pip install -r requirements.txt
python workshop.py build materials --size 1024
python workshop.py verify materials
python test_workshop.py
```

PNG baseColor is sRGB, normal is linear with +Y up, and packed ORM is linear with R occlusion, G roughness, B metallic. UV repeat uses manifest tileMeters. Generated PNGs are not compressed runtime assets. The separately delivered ZIP contains the generated outputs and offline preview. No third-party image pixels are present.

Photo rectification accepts only local images with a rights receipt (creator, source, captureDate, rightsEvidence, license, derivativeUseConfirmed=true, sourceSha256). Supply clockwise TL/TR/BR/BL pixel corners after EXIF orientation and measured output aspect ratio:
```
python workshop.py rectify photo.jpg receipt.json rectified --quad 100 100 800 110 810 600 90 590 --width 1400 --height 1000
```
Coordinates are illustrative. This produces a reference image, not de-lit PBR albedo; review scale, shadows, occlusion and licensing before texture conversion. Metadata checks do not prove rights. Google Street View sources are excluded. Older licensed Commons photos by Andrew Jameson (CC BY-SA 3.0) are candidate references only: [Stearns](https://commons.wikimedia.org/wiki/File:Frederick_Stearns_Building_Detroit_MI.jpg), [Garden Court](https://commons.wikimedia.org/wiki/File:Garden_Court_Apartments_Detroit_MI.jpg), [Bagley](https://commons.wikimedia.org/wiki/File:Bagley_House_Detroit_MI.jpg). Direct download failed due to DNS. No photo or Higgsfield processing was completed. See [Google policies](https://developers.google.com/maps/documentation/streetview/policies), [Poly Haven CC0 license](https://polyhaven.com/license), and [mapped Jefferson geometry](https://github.com/robjasper2084/Jungle-Lotto/blob/79a3b0c9023fac24962048e4495fa50a74fbb84e/research/geographic/jefferson-realism/README.md).

Local tests passed on the delivered generator with NumPy 2.3.5 / Pillow 12.3.0: 24 PNG map validations, deterministic repeat, tampered PNG rejection, synthetic photo rectification and negative rights/geometry tests. No native runtime, KTX2, real photo, building visual or game performance acceptance claimed.

Hold until explicit integration approval. Preserve original footprints, collisions, navigation, graphics modes and all native release gates: 90-second desktop and phone full/diagnostic lanes, p95 <= 50 ms, zero eligible intervals >250 ms. Target <=40 ms. Do not merge or deploy from this branch.
