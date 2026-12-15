# River exploration authoring tools

These scripts reproduce the three canyon/valley height grids, the rigged fictional river creature, their Blender source scene, and exported assets. Use **Blender 4.3.2** for the authored export configuration. Grid generation and verification use standard Python; no additional packages are required.

The separate editable source archive supplies these original Higgsfield images under `materials/`:

| Source image | Use |
| --- | --- |
| `hf_20261213_025328_adb323ae-c20d-4ef8-a73d-662302361077.png` | Limestone/dolomite and settled silt |
| `hf_20261213_025059_81f9ac5a-9f11-493f-90df-7d6b4b461228.png` | Creature skin |

Both originals are **2880 × 2880 pixels**. Blender creates 2048 × 2048 runtime JPEG derivatives and packs the maps into the source `.blend` and relevant GLBs.

## Reproduce from the repository root

Set the two absolute paths to your extracted source archive and desired export directory, then run:

```bash
RIVER_TOOLS="lottominded-ultra.io/games/gothtechnology2/belle-isle-source/tools/river-exploration"
RIVER_SOURCES="/absolute/path/to/unpacked/editable-source/materials"
RIVER_OUT="/absolute/path/to/river-exploration-export"

python "$RIVER_TOOLS/sculpt_river_canyons.py" --out "$RIVER_OUT"

blender --background --threads 6 --python "$RIVER_TOOLS/build_detroit_river_assets.py" -- \
  --out "$RIVER_OUT" \
  --terrain-json "$RIVER_OUT/detroit-river-canyons.json" \
  --terrain-texture "$RIVER_SOURCES/hf_20261213_025328_adb323ae-c20d-4ef8-a73d-662302361077.png" \
  --skin-texture "$RIVER_SOURCES/hf_20261213_025059_81f9ac5a-9f11-493f-90df-7d6b4b461228.png"

python "$RIVER_TOOLS/verify_river_assets.py" \
  --assets-dir "$RIVER_OUT" \
  --report "$RIVER_OUT/asset-geometry-verification.json"
```

Add `--skip-render` after Blender’s `--` separator to export without the two presentation renders. The scripts create the selected output directory. All inputs and outputs are selected through CLI paths; the scripts do not depend on the original workspace.

## Outputs and verification

The output directory contains the canonical `detroit-river-canyons.json`, `detroit-river-monster.glb`, `river-canyon-limestone-basecolor.jpg`, editable `Detroit_River_Exploration_Assets.blend`, `detroit-river-canyons-authoring.glb`, material derivatives, manifest and optional Blender previews.

Terrain uses metres, +Y up, a 2 m grid and upward triangles `(a,d,b)` / `(b,d,c)` with the b–d diagonal. The creature faces +Z and carries the four-second `Deep_Channel_Swim` loop. The verifier checks exact agreement between exported terrain heights and the canonical samples, upward triangle winding, the flat outer 8 m band and animation loop continuity.

The `.blend`, authoring GLB and preview images support editing and inspection. Gameplay uses the canonical height samples as the common rendering/collision authority. Runtime validation and the existing release gates remain separate from these asset export checks.
