# Jefferson Avenue and Belle Isle native ecology preview

This feature is enabled with `VITE_JEFFERSON_ECOLOGY_PREVIEW=1`. Its source starts from main commit `cf47a5e04e8951dcab4fd6d33de8517922234bb2`. The authorized release candidate enables it in the Pages build together with the existing district-asset and Poly Haven rock flags. Local builds without the ecology flag retain the original scene. The isolated native verification and PR release-evidence builds use the same three flags as production; performance and visual acceptance require the exact candidate's retained evidence before its main merge.

The same candidate now includes the [maritime and weather integration](maritime-weather.md), with ordinary weather controls, deterministic vessel wear, shared water contact and additional native performance windows. Its merge remains held while the expanded candidate is verified.

## What is being represented

The native planting uses original authored, species-informed geometry. These are game assets, not photogrammetric scans, a purchased asset pack, a contemporary plant census, or a restoration prescription. The source map establishes roads, water polygons, and structures; the chosen plants, sizes, ages, colonies, animals, and shallow sediment depths are an artistic reconstruction. No photographs or published illustrations were copied into these geometry models.

| Group | Species | Identifying model features |
| --- | --- | --- |
| Trees | Eastern cottonwood (*Populus deltoides*) | Spreading branch structure, triangular leaves, furrowed gray bark |
| Trees | American sycamore (*Platanus occidentalis*) | Irregular broad crown, lobed leaves, mottled pale bark |
| Shrubs | Gray dogwood (*Cornus racemosa*) | Multiple stems, opposite pointed leaves, colony form |
| Shrubs | Common ninebark (*Physocarpus opulifolius*) | Arching stems, lobed green leaves, clustered pale flowers |
| Sunny verges | Wild bergamot (*Monarda fistulosa*) | Opposite leaves and lavender tubular flower heads |
| Sunny verges | Black-eyed Susan (*Rudbeckia hirta*) | Yellow rays around raised dark centers; treated as a short-lived perennial/biennial |
| Canal floating leaves | Fragrant water lily (*Nymphaea odorata*) | Split circular pads and layered white flowers |
| Canal floating leaves | Yellow pond lily (*Nuphar variegata*) | Notched oval pads and a yellow cup with petal-like sepals |
| Canal emergents | Pickerelweed (*Pontederia cordata*) | Heart-shaped leaves and violet-blue flower spikes |
| Canal emergents | Broadleaf arrowhead (*Sagittaria latifolia*) | Arrow-shaped leaves and white three-petalled flowers in whorls |
| Shore birds | Great blue heron, red-winged blackbird | Long legs and curved heron neck; red/yellow shoulder patches on the male blackbird |
| Sheltered river water | Largemouth bass, yellow perch | Bass lateral stripe and large jaw; perch bars and separate dorsal fins |

The model dimensions are authored examples, not species maximum heights. Species traits inform the forms; the July display is a summer art state, not a forecast of local flowering dates. Existing month and reduced-motion controls remain the user controls for the preview.

## Existing assets and placement policy

The base scene already contains detailed instanced trees, meadow flowers, wetland vegetation, canal roots, fallen limbs, waterfowl, and generic lake pads. The preview adds native identity to selected locations and preserves these established systems. Its six terrestrial species are a separate bounded layer. Replaced tree identities are omitted from the original visual pool only; their original collision records are retained.

The terrestrial placement builder measures the complete maximum near/far model footprint, adds a 2 cm allowance, and tests the scaled envelope against mapped land, water boundaries and holes, roads, buildings, rendered sidewalk polygons, and the full walking-corridor inventory. Independent paths and painted/unpainted crossings are included. Junction sightlines, facade Guide views, new ecology Guide arrivals, and mapped recreation areas receive additional exclusions. Deterministic generated JSON avoids running the placement search during a ride.

The canal extension is confined to selected Loop, Nashua, and Sylvan canal margins. Existing generic Okonoka/Heron lake pads remain separate. Full plant footprints must remain on the water side of the bank, away from bridges, paths, markers, and a reserved open channel. Canal coordinates use their local 1.05 m water datum; river fish use the river's 0 m datum. No canal bank collider or navigation marker is moved. Foliage footprints also clear the actual rendered bank triangles at each species’ measured lowest leaf height; submerged roots may enter the substrate. The mapped water boundary begins at the dry lip, while the visible slope extends into it, so polygon checks alone are insufficient. Each close Guide view includes four serialized plant sight targets tested against bank triangles, dry ground and existing reeds using the normal 0.68 m camera shoulder offset. This correction was prompted by actual in-game photo review.

## Current generated planting map

The deterministic terrestrial map has **1,830 instances**: 380 native trees, 818 shrubs and 632 wildflowers. Of the 380 trees, 157 replace individual generic source identities and 223 are additional stems. The aquatic map adds 320 plant clumps; the fauna plan has 15 anchors across two riverbank habitats.

| Belle Isle habitat | Native trees | Replacements | Additional stems |
| --- | ---: | ---: | ---: |
| Sunset riverbank | 18 | 5 | 13 |
| Loop Canal banks | 28 | 9 | 19 |
| Lake Tacoma banks | 24 | 14 | 10 |
| Southern flatwoods | 36 | 21 | 15 |
| Northern flatwoods | 36 | 21 | 15 |
| Eastern flatwoods | 34 | 20 | 14 |
| Lake Muskoday fringe | 20 | 12 | 8 |
| Lake Okonoka shores | 30 | 18 | 12 |
| Blue Heron Lagoon banks | 24 | 14 | 10 |
| **Island total** | **250** | **134** | **116** |

The separate Jefferson pass has 130 trees, with 23 source replacements and 107 additions. Existing tree species, protected/surveyed trees, the Sunset source canopy, Conservatory cherry, formal gardens and open recreation spaces remain outside replacement selection. Native island groves derive from the mapped woodland, shore and canal features; additions extend existing tree groups. These counts are authored instance counts, not field observations.

The three canal zones contain 140 clumps at Loop Canal, 163 at Nashua Canal and 17 at Sylvan Canal. Totals by species are 84 fragrant water lilies, 63 yellow pond lilies, 87 pickerelweed clumps and 86 broadleaf arrowhead clumps. The narrower Sylvan margin retains fewer plants so its bank geometry and navigation channel remain clear. Generated geometry envelopes and exact source IDs are retained in the two placement JSON files and the machine-readable placement summary.

## Rendering and water

Every native plant source is opaque vertex-colored geometry with one material. Near/far source meshes share leaf and flower locations. Instancing, view selection and conservative bounds contain the draw cost; the original scene's quality tiers, resolution settings, and tree distances are not reduced by this preview. Tree selection retains distant crowns rather than displaying only a few high-detail trunks. The project’s existing per-camera tree visibility helper also preserves live directional-shadow coverage and selected sources across camera rotation.

The river is normally opaque. Two small validated river shoals therefore use a matching local surface and an authored sediment bed to make actual submerged fish visible. The underlying river shader, wave and lighting uniforms remain in use. Outside the viewing range, the cutout and its local surface are disabled together. Fish swimming envelopes include the complete body and shader deformation allowance.

The canal material addition estimates local depth from distance to the selected bank segments. It attenuates light with this analytical depth, deflects an authored sediment pattern using the existing water normal, and adds a small empirical backscatter term. This is an approximate local water treatment. It is not scene-depth-buffer refraction, surveyed bathymetry, or a physical subsurface transport simulation. Existing water quality tiers, reflection behavior and animation remain in use; the canal treatment adds no render target or extra water draw.

The maximum new pooled color draws are 12 for terrestrial plants, 8 for canal plants, 4 for fauna, and 2 for river shallow surfaces/beds. These are bounds on the new layer, not measured whole-scene draw counts. Actual visible draw and triangle counts are recorded in the gameplay review. Near-tree shadow passes are additional renderer work and are included in whole-scene measurements.

## Build and inspect

From `lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game`:

```sh
npm ci
node scripts/build-jefferson-ecology.mjs
node scripts/build-canal-ecology.mjs
npm run check:ecology
npm run check:canal-ecology
npm run check
npm test
BELLE_PAGES_DISTRICT_ASSETS=1 VITE_POLYHAVEN_ROCK_PREVIEW=1 VITE_JEFFERSON_ECOLOGY_PREVIEW=1 npm run build
node scripts/jefferson-gallery.mjs --write-build-receipt
```

The new ecology workflow seals source and built-asset hashes for an exact isolated revision. It retains the original desktop/phone gallery and full/diagnostic ride lanes. The supplemental ecology reviewer reaches locations with ordinary Guide buttons, looks around using trusted pointer input, and uses the existing RideProfile UI. Its read-only ecology observer is available only with `?gds-capture`; it does not inject actor positions or camera state.

The Pages release manifest requires the emitted ecology implementation as well as the established startup and co-op signatures. After the main-push deployment, public verification compares the served bundle hashes with that manifest and the browser smoke visits the native ecology destinations through the Guide. A source merge, successful build, or available feature flag alone does not establish that the ecology is live.

The canal camera-sweep mode observes at least 90 active seconds at each designated canal bank arrival, with a fixed 120-second wall deadline per window. It retains all recorded intervals, fails incomplete/error windows, and enforces p95 <= 50 ms and zero eligible intervals > 250 ms. January and July visual checks run outside the timed windows. Ordinary supplemental still/sweep pictures and six-/twelve-second workload observations do not replace these sustained tests.

Phone results are Chrome viewport emulation unless explicitly identified as physical-device measurements. Local software-rendered pictures establish appearance and shader behavior only; they do not establish native GPU performance. A still-versus-sweep difference compares camera workloads in one candidate and is not an old/new asset cost measurement.

## Acceptance history

The earlier six-material workflow `46340073562`, at `8377c7407071e3ff7dd467489f778cd35b473a0c`, failed overall. Its full desktop and full phone lanes passed, but desktop diagnostic recorded one 283.3 ms eligible interval. That failure remains part of the record. It was a different source revision and cannot certify or establish a performance delta for this ecology candidate. The new candidate remains unaccepted until its own visual review and original sustained gates are complete.

## Botanical and ecological references

These sources inform habitat and identifying forms. They do not prove current presence at any authored game coordinate.

- [University of Windsor, Blue Heron Lagoon west shoreline restoration](https://www.uwindsor.ca/glier/463/blue-heron-lagoon-west-shoreline-restoration-site-3): documents cottonwood and gray dogwood retained in the 2000 Belle Isle project and emergent/wet-meadow planting; explicitly reports no post-project effectiveness monitoring.
- [Michigan DNR, eastern cottonwood](https://www.michigan.gov/dnr/education/michigan-species/plants-trees/cottonwood): triangular leaves, furrowed gray bark and moist floodplain preference.
- [University of Alabama Arboretum, American sycamore](https://arboretum.ua.edu/whats-growing-on/american-sycamore-platanus-occidentalis/): lobed leaves, broad branching and mottled pale bark.
- [Michigan State University, native dogwoods](https://msu-prod-2.dotcms.cloud/news/bark-to-bloom-michigan-s-native-dogwoods): distinguishes gray dogwood from red-osier dogwood.
- [NC State Extension, common ninebark](https://plants.ces.ncsu.edu/plants/physocarpus-opulifolius/): native shrub form and leaf/flower characters. The preview uses green wild-species foliage, not a purple ornamental cultivar.
- [Michigan State University, wild bergamot](https://msu-prod.dotcmscloud.com/news/drive-by-botany-yellow-coneflower-and-wild-bergamot): open-site habitat and identifying flower form.
- [NC State Extension, black-eyed Susan](https://plants.ces.ncsu.edu/plants/rudbeckia-hirta/): raised dark centers, yellow rays and short-lived perennial/biennial life history.
- [Michigan Natural Features Inventory, submergent marsh](https://mnfi.anr.msu.edu/communities/description/10651): identifies fragrant water lily and yellow pond lily among Michigan rooted floating-leaved plants, and describes slow-water margin communities.
- [Michigan EGLE, Common Aquatic Plants of Michigan](https://www.michigan.gov/-/media/Project/Websites/egle/Documents/Programs/WRD/ANC/common-aquatic-plants-michigan.pdf): differentiates floating, emergent and submerged forms, including pickerelweed and arrowhead identification.
- [NC State Extension, broadleaf arrowhead](https://plants.ces.ncsu.edu/plants/sagittaria-latifolia/): arrow-shaped leaves and white three-petalled flowers.
- [Cornell Lab, great blue heron](https://www.allaboutbirds.org/guide/Great_blue_heron/id) and [red-winged blackbird](https://www.allaboutbirds.org/guide/red-winged_blackbird/id/): visual identification and body form.
- [Michigan DNR, largemouth bass](https://www.michigan.gov/dnr/education/michigan-species/fish-species/largemouth) and [yellow perch](https://www.michigan.gov/dnr/education/michigan-species/fish-species/yellow-perch): identification and shallow-cover habitat. DNR currently labels largemouth bass *Micropterus nigricans*.
