# East Jefferson and the Belle Isle approach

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

The new exteriors include shop lettering, roof fixtures, balconies, masonry, two mural panels, wind-driven pennants, layered glass and lit windows. The streets use 27 animated walkers fitted to the current road and sidewalk geometry. The original vehicle, water, tree, bridge and signal systems remain in charge of those parts of the world. This avoids duplicate roads, traffic and bridge decks. The film's illustrative distant skyline, camera cuts and interior scene are excluded from the exterior import. These are interpreted exteriors. The Blender file does not provide measured interiors or usable hinges for the other storefronts.

## Rebuild from the source project

The private source is Detroit_Jefferson_Belle_Isle.blend. Its SHA-256 is 0939737915d537ac318d6a7e4cbfc9838135d67a16251e096ccf5de99e013a99. Use Blender 4.3.2 with embedded scripts disabled, Node 24, the game and parent locked dependencies, meshoptimizer 1.1.1 and sharp 0.35.4. Run from the game directory with BLEND set to the absolute source path.

```sh
work=$(mktemp -d)
blender -b --factory-startup --disable-autoexec "$BLEND" -P scripts/jefferson/source.py -- "$work"
node scripts/jefferson/sites.mjs "$work"
blender -b --factory-startup --disable-autoexec "$BLEND" -P scripts/jefferson/export.py -- "$work/sites.json" "$work/result"
node scripts/jefferson/pack.mjs "$work"
node scripts/jefferson/build-walkers.mjs "$BLEND" --check
npm run test:jefferson-blocks
```

Omit --check only to regenerate the walking clips. The exporter uses the game map inverse of the Blender bridge rotation. Each parcel uses its original collision base. Positions use a local signed 16-bit grid in 89 independently culled groups. Each index buffer is checked for identical directed triangles during export. Mesh compression and WebP conversion retain the geometry counts and source texture dimensions. The packed brick, limestone and mural imagery comes from the Higgsfield images embedded in the project. There is no external texture service at runtime.

Map outlines © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, with additional City of Detroit data from the game. Architectural heights, tenants, façade details and placements are a game reconstruction. They do not establish present-day occupancy or construction dimensions.
