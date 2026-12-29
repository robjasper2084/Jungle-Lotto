# East Jefferson and the Belle Isle approach

Choose **Open Blender scene** on the Meldrum or East Grand Boulevard card to view the original set. The camera selector includes Detroit Coffee, River Flight and all eight source cuts. Use the timeline or play the 36-second tour. Drag to look around and use the stick or WASD to move. The camera can pass through architecture. Choose Gallery for the separate 996-frame interior tour, or Game for street travel with collisions.

The Guide has four **Walk this block** stops. Search for Meldrum storefronts, East Grand Boulevard shops, Detroit Naval Armory or Jeffersonian Apartments. Search for Serengeti to enter the gallery from the sidewalk. Its automatic doors and three levels come from the parent draft.

## What the conversion covers

The supplied Blender project identifies 230 building records. Its neighbourhood collection includes 223 unique map IDs.

| Blender group | Converted exteriors |
| --- | ---: |
| West Jefferson and Meldrum | 21 |
| Grand Boulevard | 53 |
| Armory, Jeffersonian and Sheridan | 33 |
| Surrounding blocks | 112 |
| Total | 219 |

The Stearns building, Elmwood chapel and gatehouse, and boat house use the game's dedicated models. Their IDs are recorded in the manifest. Six additional records use the existing Serengeti block. The last record is the filling station. Its original map footprint described the canopy as a closed volume. A raised roof and four separate pump islands now leave room for cars and pedestrians.

The new exteriors include shop lettering, roof fixtures, balconies, masonry, two mural panels, wind-driven pennants, layered glass and lit windows. The streets use 27 animated walkers fitted to the current road and sidewalk geometry. The original vehicle, water, tree, bridge and signal systems remain in charge of those parts of the world. This avoids duplicate roads, traffic and bridge decks. The original set, including its illustrative skyline, camera cuts and fitted interior, loads on demand in the Blender view. The walking world keeps its existing traffic and collision map. These are interpreted exteriors. The Blender file does not provide measured interiors or usable hinges for the other storefronts.

## Rebuild from the source project

The private source is Detroit_Jefferson_Belle_Isle.blend. Its SHA-256 is 0939737915d537ac318d6a7e4cbfc9838135d67a16251e096ccf5de99e013a99. Use Blender 4.3.2 with embedded scripts disabled, Node 24, the game and parent locked dependencies, meshoptimizer 1.1.1 and sharp 0.35.4. Run from the game directory with BLEND set to the absolute source path.

```sh
work=$(mktemp -d)
blender -b --factory-startup --disable-autoexec "$BLEND" -P scripts/jefferson/source.py -- "$work"
node scripts/jefferson/sites.mjs "$work"
blender -b --factory-startup --disable-autoexec "$BLEND" -P scripts/jefferson/export.py -- "$work/sites.json" "$work/result"
blender -b --factory-startup --disable-autoexec --python-exit-code 1 "$BLEND" -P scripts/jefferson/bake.py -- "$work/result"
blender -b --factory-startup --disable-autoexec --python-exit-code 1 "$BLEND" -P scripts/jefferson/export_sky.py -- public/belle/approach/Jefferson_Sky.hdr
node scripts/jefferson/pack.mjs "$work"
node scripts/jefferson/build-walkers.mjs "$BLEND" --check
npm run test:jefferson-blocks
```

Omit --check only to regenerate the walking clips. The exporter uses the game map inverse of the Blender bridge rotation. Each parcel uses its original collision base. Positions use a local signed 16-bit grid in 88 independently culled architecture groups plus 30 individual signs on a 1/4096 m grid. Each index buffer is checked for identical directed triangles during export. Mesh compression and WebP conversion retain the geometry counts and source texture dimensions. The packed brick, limestone and mural imagery comes from the Higgsfield images embedded in the project. There is no external texture service at runtime.

Map outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, with additional City of Detroit data from the game. Architectural heights, tenants, façade details and placements are a game reconstruction. They do not establish present-day occupancy or construction dimensions.

The additional corner byte is visibility from 16 cosine-weighted rays out to 1.6 m within each architecture group. Only indirect diffuse and specular light use it. The façade shader uses the source roughness, metalness, texture repeat distances and bump strengths. The BOX projection uses its dominant axis. The walking world uses its dynamic lights and sky. The 23 striped banners are fitted to existing same-street lamp posts. The original scene includes all 58 on its own lamp assemblies.

The optional WebGL view uses an equirectangular export of the scene sky above the horizon with an approximate diffuse lower hemisphere. The sun follows the source keys. Four point lights approximate the nearest local area lights. The sky intensity fades into evening. Wind, glass, wakes and waves use real-time approximations. The interior tour reuses the game’s checked gallery geometry and baked lighting, matches the 12 camera cuts and drives 57 doors and windows from the original two animation cycles. The two camera tours are separate from player physics. Rendering and timing can differ from Blender Cycles.

## Original Blender sequence

The optional sequence follows scene 01 of the supplied Detroit_Jefferson_Belle_Isle.blend. It lasts 864 frames at 24 fps. All eight camera cuts use the authored 16:9 framing. The separately authored studio tour in scene 02 is outside this sequence. The fitted interior includes the gallery, bar, kitchen, recording areas and cellar. It uses the proportions of the game parcel. The cellar and nearby building details are interpreted.

Run from the game root with the same tools and source used for the district. Generate the district first. Set BLEND to the absolute source path. Both scripts open Blender with embedded scripts disabled.

```sh
work=$(mktemp -d)
dest=public/belle/approach
blender -b --factory-startup --disable-autoexec --python-exit-code 1 "$BLEND" -P scripts/jefferson/film_images.py -- "$work"
node scripts/jefferson/film-textures.mjs "$work" "$dest"
blender -b --factory-startup --disable-autoexec --python-exit-code 1 "$BLEND" -P scripts/jefferson/film.py -- src/belle/jeffersonDistrict.json "$work"
node scripts/jefferson/film-pack.mjs "$work" "$dest"
```

The scene reuses the 219 game district exteriors, 35 props and the two game pedestrian rigs. It adds the four original landmark meshes, the gallery block, fitted interior, city horizon, streets, terrain, bridge, trees, river, vehicles and wildlife from the source. The entrance animation fits four moving door leaves to the original shape samples. Lighting and materials use the game's real-time renderer. Authored motion includes wheel rotation, wing beats, traffic signals, tree movement and the keyed windows and doors.

### Credits

- Map outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Additional outlines from the City of Detroit through the game's district map.
- [1980s Cadillac](https://blendswap.com/blend/17174) by scorpion81, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The Fleetwood adaptation includes game paint, wheels and rigging, scene traffic animation and runtime mesh conversion.
- Trees use Sapling Tree Gen with Poly Haven foliage and bark from Rico Cilliers and other contributors (CC0). Lettering uses DejaVu Sans Condensed Bold.
- The original game supplied the gallery block, dressed pedestrian rigs, speedboat and vehicle adaptations. Their existing in-game credits and licence terms continue to apply.
- The supplied project includes Higgsfield brick, stone, enamel and mural artwork. Texture dimensions are preserved in the WebP package.
