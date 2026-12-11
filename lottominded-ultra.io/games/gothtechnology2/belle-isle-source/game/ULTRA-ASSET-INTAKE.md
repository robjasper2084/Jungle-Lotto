# Ultra Cinematic — Higgsfield asset intake and integration checklist

Status: planning and source verification only. No candidate is approved for runtime use. Baseline source 6d289666719d48168ea02b8f7b3daf32054ffba5. Existing world-refresh inventory: 29 source families including water, 57 runtime files, 14,334,856 bytes; original source dimensions 2048², delivered color 1024²/detail 512². Dedicated shoreline files already exist. These are enhancement candidates, not proof of missing files.

## Candidate source receipts

All three jobs completed on 2026-12-10, using Higgsfield GPT Image 2.6, requested 4K square. Downloaded and decoded in Higgsfield media sandbox: actual 2880×2880, NOT 4096×4096. Each cost 3.25 credits. Opposite edge mean absolute RGB difference measured on decoded RGB (0–255), not a sufficient visual seam test.

| Material | Job | Bytes | SHA-256 | Horizontal / vertical edge difference |
|---|---|---:|---|---|
| Concrete | 3670c3e0-4be6-4e14-af76-014f5562c2f5 | 11947884 | 709508db358d0f00e8726860ba60844eda1278972f14c6ec61c840e26219352d | 14.403 / 18.629 |
| Limestone | a8ec39fe-1ada-4162-92b0-f5cafa4b41f9 | 11103344 | 7b5949d67ed7f64664faecb556ee4bfdf01e381e58d05c3c3913639ec2fda4f4 | 10.926 / 12.540 |
| Brick | 8bb40955-7699-4303-8063-8193d0ddb097 | 11476906 | 174e7bf0edc12ca66756b6d75b4b2ac724183811b886364860d8ab2bc96da639 | 9.207 / 10.006 |

Raw candidate total 34,528,134 bytes. Do not ship raw images or mislabel as native 4K. Edge processing, lighting neutralization, color comparison and optional 4096² upscale are required; record native versus upscaled dimensions. If new sources alter historical appearance, prefer upscale of the existing source. No claim of visual inspection or release-quality material approval.

## Intake list

Proposed optional assets under public/belle/ultra-skins/ (not present or wired yet). For every row retain the original corresponding High texture or dedicated shoreline material as fallback. Target 4096² only where visible improvement is measured; use 2048² or existing assets elsewhere. Derived detail maps must be described as derived, not scanned PBR. Preserve authored optics, alpha, signs and UVs.

| Priority | Material | Proposed file | Method | Scope |
|---|---|---|---|---|
| P0 | concrete | concrete-color.webp | Higgsfield candidate | MacArthur bridge and structural surfaces |
| P0 | limestone | limestone-color.webp | Higgsfield candidate | Historic architecture and stone |
| P0 | brick | brick-color.webp | Higgsfield candidate | Detroit masonry |
| P0 | shore wet | waterline.webp | Upscale original if appearance matches | Wet shoreline |
| P0 | shore gravel | scree.webp | Upscale original | Riverbank |
| P1 | asphalt | asphalt-color.webp | Upscale original | Roads |
| P1 | wood | wood-color.webp | Upscale or regenerate after comparison | Boardwalks |
| P1 | bark | bark-color.webp | Upscale original | Trees |
| P1 | paint | paint-color.webp | Selective upscale | Vehicle finishes |
| P1 | metal | metal-color.webp | Selective upscale | Vehicle panels |
| P2 | bronze | bronze-color.webp | Upscale original | Monuments |
| P2 | copper | copper-color.webp | Upscale original | Roofs |
| P2 | marble | marble-color.webp | Upscale original | Monuments |
| P2 | ceramic | ceramic-color.webp | Upscale original | Architectural tiles |
| P2 | leather | leather-color.webp | Selective upscale | Interiors |

## Acceptance checklist

- [ ] Decode and hash every source, record provider, job ID, license/use rights, actual dimensions, processing recipe and encoded runtime bytes.
- [ ] Inspect 2×2 repeats and mip transitions, correct seams without creating borders; compare original and replacement under matched neutral daylight and night.
- [ ] Preserve material identity, UVs, authored color/roughness/alpha, geometry and collisions; use compatible derived detail only when necessary.
- [ ] Produce optional compressed KTX2/Basis variants if supported by the pinned Three.js loader; verify actual GPU format and fallback. Never assume WebP file compression equals GPU memory compression.
- [ ] Use lazy bounded loading, deduplicated requests, shared references, mipmaps, cancellation and disposal. No Ultra assets fetched in High, Smooth or Automatic. Restore original bindings on switch or failure; test context loss and deferred assets.
- [ ] Measure GPU memory on desktop and physical M1 iPad; 4096² RGBA8 is 64 MiB before mipmaps (~85.33 MiB with full mip chain), so do not load all fifteen at once.
- [ ] Check actual publication media inventory and package <1024 MiB; retain original assets and all existing checks.
- [ ] Exact source typecheck/test/build; High matched-view pixel parity; Ultra real gameplay bridge/shore/building/vehicle screenshots; 90-second native desktop High p95 <=50 ms (preferred <=40 ms) and zero stalls >250 ms; verify phone and physical iPad. Ultra targets 60 FPS desktop/30 FPS iPad remain targets, not results.
- [ ] Missing mesh assets: identify actual named absent or placeholder geometry through gameplay and inventory before generating any models; no speculative wholesale replacement.
- [ ] Keep PR draft and unmerged pending evidence.

## Third increment — processed architectural color maps and candidate loading path
The three 2880² sources were upscaled to 4096² using Lanczos resampling, broad-lighting correction, smoothly blended periodic edges and WebP quality 70. Total runtime bytes 5,607,190; all three confirmed media copies were downloaded again and compared byte-for-byte and by SHA-256. Raw candidates are not shipped. Encoded opposite-edge mean RGB differences (0–255) are concrete 2.9425/3.1557, limestone 2.5691/2.519, brick 2.5125/2.5655; before encoding, opposite edges matched exactly. Real gameplay visual review remains mandatory.
- Exact source receipts in scripts/ultra-texture-receipts.json. Vite explicitly verifies size, digest and decoded header dimensions and adds same-origin files to the build asset manifest. Build-time acquisition from confirmed Higgsfield storage is required when verified local binaries are absent; no external requests during production gameplay. The binary files are not committed in this candidate. An unavailable source fails the build rather than silently substituting.
- Optional shared existing skinColor uniforms; no new shader sampler, normal/detail-map replacement, material program invalidation, geometry, collision or High source file changes. Desktop native only, maximum three resident 4K color textures, prepared sequentially on explicit selection/startup, restored and disposed on leaving Ultra or context loss. Coarse pointer/iPad and software keep original architectural colors until GPU-native compression and actual memory validation. Never describe WebP as GPU-native compression.
- Source-level regression tests cover unchanged bindings, deduplication, successful publication, disposal and failed/cancelled work. Full build, manifest, actual render, High pixel parity, native performance and physical iPad validation remain outstanding; 5.35 MiB is additive until packaging proof. No release authorization.

## Fourth increment — Basis KTX2 and capability-gated tablet support
- All three processed color maps encoded with Basis Universal 1.16.3 ETC1S q255, comp_level 1, sRGB mipmaps, Y flip, no alpha. All headers: 4096², 13 levels, BasisLZ, sRGB. Encoder -validate succeeded for all three; confirmed ZIP downloaded and compared byte-for-byte. Runtime total 9,883,020 bytes (9.43 MiB), replacing optional WebP delivery rather than adding both sets. UASTC concrete alone was 18,535,247 bytes; ETC1S concrete 3,417,327 bytes. ETC1S is lossy, not asserted pixel-identical to its WebP source. Visual validation required.
- Source manifest now pins the archive and every KTX2 hash, size, and layout; the Vite build verifies before publishing same-origin files, and reuses the original Jefferson Basis transcoder. No gameplay CDN requests, no extra sampler, no High source replacement. Build-time availability of the confirmed archive remains a dependency; original WebP receipts retained as provenance, not shipped as fallback copies.
- Native Ultra supports a GPU compression-capable tablet (including eligible M1 iPad), not a blanket desktop-only policy. Reject uncompressed RGBA fallback, require 4096² complete mip chain, cap actual staged compressed color bytes at 48 MiB on coarse-pointer devices (96 MiB desktop), one transcoder worker, one serial preparation lane, optional batch deadline 25 s, and atomic binding publication. On unsupported hardware/failure/cancel/context loss, restore original colors. No physical iPad success or performance improvement claimed.
- Existing High/Automatic/Smooth and native performance gates unchanged. Real matched gameplay captures, asset package under 1024 MiB, and freeze remediation remain mandatory. Asphalt, shoreline rock, and bark enhancement not yet shipped.

## Asset validation and matched-quality evidence setup
- Standalone actual Three.js 0.185.1 KTX2Loader + Chromium SwiftShader: all three 4096² textures returned CompressedTexture, 13 complete mips, format 36492 (BC7), 22,369,648 bytes each, no WebGL errors on initTexture. This is NOT a native desktop/physical tablet or full-game result. The selected format determines memory; the 48 MiB touch cap rejects this three-texture BC7 footprint. ETC2 RGB example fits; no device capability override to force a possibly emulated format.
- Original Higgsfield native 2048² asphalt and bark color sources were recovered with exact historical SHA-256, mean pigment matched and periodic edges blended. Three dedicated shoreline sources are only 1024²; their candidate output is a 2048² Lanczos upscale of the actual game skin, not new detail. All five 2048² ETC1S KTX2 candidates passed -validate, 12 mips, 4,662,338 combined bytes. Verified source receipts saved in scripts/ultra-environment-candidate-receipts.json; these are not published or loaded until package and actual visual review justify them.
- New native Metal matched-quality gallery requests High, Ultra, and restored High from the same real Guide bridge viewpoint, fixed noon/clear/authentic sky, records original camera, actual KTX2 requests, resident GPU format/bytes, hashes, completed fence and real screenshot PNGs. Separate desktop and tablet viewport jobs. It does not replace the original 90-second drivers, actual cross-build High parity, physical M1 iPad evidence or freeze diagnosis. No actual game captures or performance pass claimed yet.
