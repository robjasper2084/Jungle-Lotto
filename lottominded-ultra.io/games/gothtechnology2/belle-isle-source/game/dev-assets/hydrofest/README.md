# Hydrofest visual review assets

These assets support `hydrofest-preview.html` in Vite development mode. This directory is outside `public/`; it is not copied into the production game. The preview and its module import also retain their development-only gates.

## Lossless High/Ultra asset transport

All 13 active source files are stored in one byte-exact ZIP, split into two transport parts: `scene-assets.zip.001` and `scene-assets.zip.002`. The loader verifies each part and the assembled archive, decompresses off the main thread, then verifies every original source hash before use. It releases its source buffers after the corresponding model, image or map is loaded.

| Measure | Bytes |
| --- | ---: |
| Original asset payload | 30,485,166 |
| Packed payload, including container overhead | 14,084,660 |
| Saved | 16,400,506 (53.7983%) |

Texture resolution, encoded images, decoded pixels, geometry, materials, vegetation, animation, collision data and existing LOD behavior are preserved. No quality setting is lowered. The complete supplied fleet archive, including its license and authoring/review files, is retained inside the scene bundle. Splitting only accommodates upload-message limits; joining the parts restores the same ZIP bytes.

The three detailed fleet LODs also share identical immutable image Sources before GPU upload. This reduces eight Sources to three while preserving every Texture object, material binding, sampler and UV transform. It does not merge independently mutable materials or change image pixels. Actual GPU memory savings depend on the active team and maps.

`scene-assets-manifest.json` records all original hashes, sizes and compression results. Rebuild the two parts from `game/` with `npm run pack:hydrofest-assets`; the builder recovers the original fleet archive from the existing verified parts when no separate source ZIP is supplied. Tests regenerate the archive and require byte identity.

## Detailed fleet

The packed `dev-assets/hydrofest/review-fleet.zip` member is the exact supplied `Hydrofest_Racing_Asset_Review(1).zip`, SHA-256 `1b4d276e09a93a7aeb62976c554d0d78b2f693e1fb02f180e66981297f1228a2` (5,169,454 bytes). The original license, manifest, textures and three visual LODs remain inside the archive. Its manifest explicitly records `productionReady: false`.

The preview validates the existing manifest, per-file hashes and mesh budgets before loading this fleet. Player geometry retains LOD0; rival boats select LODs by distance. The production hydroplane, collision proxy, race rules and water-contact physics are unchanged. `?fleet=original` selects the original comparison fleet.

## MacArthur Bridge

The packed `dev-assets/hydrofest/macarthur-bridge.glb` member is a lossless subset of the existing `public/belle/landmarks.glb`, extracted by `tools/extract-hydrofest-bridge.mjs` in the Belle Isle source project. To regenerate a separate review copy from `game/`:

```sh
node ../tools/extract-hydrofest-bridge.mjs
```

The manifest records source and result hashes. Extraction retains the five authored bridge meshes, their world transforms, indices, attributes, materials and embedded imagery. Runtime applies the original game's concrete/railing finishes and spandrel assembly. The test compares the packed subset against the original bytes; CI regenerates the entire scene bundle and requires no diff.

## Other scenery

Shore outlines, waterfront footprints and tree sites come from the existing game map and original nature placements. The preview uses the existing tree atlases and river normal texture. It does not move the bridge, skyline or tree sites to imitate a generated reference image's perspective. The water reflects the procedural daylight sky; it does not render planar reflections of boats or buildings.

## Review

`npm run test:hydrofest` checks race behavior, source assets, tree placement, camera availability and startup readiness. `npm run review:hydrofest-browser` records the bundled fleet by default, captures all five cameras and compact layouts, and measures every RAF interval for 90 seconds before awaiting all six finishes. `HYDROFEST_FLEET=original` selects the original comparison lane; `HYDROFEST_REVIEW_ZIP` optionally supplies another exact approved archive.

Native browser screenshots and performance are separate from source/shader checks. An iPad viewport emulation is not a physical iPad result. Production release and physical-device acceptance remain separate review steps.
