# Isolated Jefferson photo-informed preview

Parent: exact existing #284 head `c02a61e7f3656b885755d668a03791c16a59c63c`. Do not merge, publish Pages, or deploy. This branch has no release acceptance. Photo materials are disabled unless explicitly built with VITE_JEFFERSON_PHOTO_PREVIEW=ktx2 or png. No automatic fallback from a failed KTX2 preview. Wells original image is still awaiting the separate identity recovery.

The hosted workflow obtains the existing sealed 5-photo artifact (original run 46310923005, artifact 15330428691), verifies its ZIP and original/panel/master hashes, encodes 15 maps with the official pinned KTX 4.4.2 archive, validates the containers, and compares decoded pixels against pre-flipped, correctly filtered mip inputs. This is a lossy visual candidate, not an optimization proven to improve runtime. Numeric preview acceptance: mean absolute channel error <=6, p95 <=20 in 8-bit channel units, normal angle p95 <=8 degrees, ORM metallic channel <=8. The visual and native-device transcode checks remain separate. The existing gallery code, quality modes, deadlines, collision physics and navigation are unchanged. It captures the exact built game only after source tests and texture preparation succeed.

## Local Windows preview using the previously delivered pack
Check out only this branch in a new clone or worktree. In a PowerShell window at repo root, install Python requirements:
```powershell
py -m pip install -r research/geographic/jefferson-pbr-preview/requirements.txt
py research/geographic/jefferson-pbr-preview/pack_preview.py "C:\path\to\Jefferson_PBR_Workshop_v0.3\materials" "lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/public/belle/jefferson-photo-review" --mode png
cd lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/
npm ci
npm run check
npm test
$env:VITE_JEFFERSON_PHOTO_PREVIEW="png"
npm run build
npm run preview
```
The source argument is the extracted folder containing the 5 material directories and original masters. For KTX2, install the official KTX 4.4.2 executable and first npm ci in the game directory; run pack_preview.py at repo root into a fresh preview folder using --mode ktx2 --basis "lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/node_modules/three/examples/jsm/libs/basis". Use the ktx2 build environment instead. Do not overwrite a previously generated directory. Preview-only artifact and source maps are not committed. No GPU compression, source test, production build, actual gallery, or native performance pass claimed before corresponding evidence exists. All four original 90-second native desktop and phone full/diagnostic cases must pass p95 <=50 ms and zero eligible intervals >250 ms before release; the 40 ms target remains aspirational. Native gallery is phone viewport emulation. Share-alike photo assets remain separately attributed and licensed; no calibrated scan or current-condition claim.

All five materials apply only to metre-UV wall planes. Palms courtyard brick, Wells stonework, limestone trim, windows, roof silhouettes and all collisions remain on the original path. Texture repeats are physical tile estimates. KTX rows are intentionally reversed at encode so the direct Three texture loader with flipY=false agrees with TextureLoader PNG flipY=true. This needs a real matched visual check.
