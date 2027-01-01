# Serengeti Galleries at 6470 E Jefferson

Use Detroit guide and search for Serengeti. Choose Visit Jefferson storefront. Walk straight toward either pair of arched doors. Both pairs swing open automatically. Continue forward to enter the gallery. After using Return to Jefferson, step back a few paces before approaching again. Watch film loads a separate H.264 walk. Select Menu or press F inside. Each menu order is a local simulation with proposed prices in USD. It has no payment or external order service.

The six municipal building footprints and the road alignment come from Belle Isle Explorer's Detroit district layer. The historical photo and elevation inform the principal facade. The program, rear and roof details, decorative finishes, works on display, adjacent uses and pedestrian court are design interpretations. The interior, studio layouts and cellar are proposals. The other five buildings have exterior models only.

## Files and maintenance

Approaching on foot starts loading the walk near the doors. The film loads only when selected. The unpacked HTML contains editable JavaScript and CSS, mesh data, inline skins, and embedded library and font notices. Its audio starts muted. The film has native playback controls. Both downloads are pinned to an immutable repository commit in serengetiVenue.ts and verified by length and SHA-256 before use. Keep these files out of the Pages build.

Use Node 24 in this folder. Run `node catalog.mjs` to validate menu.json against the compressed walk and print asset sizes and hashes. Edit menu.json to change the three sections, in order, for kitchen, bar and zero-proof drinks. Each course contains its label and a list of name, whole-dollar price, description and optional vegan flag. Run `node catalog.mjs --preview` to write a local Serengeti-Preview.html for review. Exclude that preview from commits. Run `node catalog.mjs --write` to repack approved changes. For changes to the artwork or controls use `gzip -dc Serengeti.pack > gallery.html` and `gzip -n -9 -c gallery.html > Serengeti.pack` after editing. Preserve the two menu markers.

Commit changed media first. Then update the media revision, lengths and hashes in the game loader in a following commit. Recheck both options, canceled downloads, retry, Escape and Return to Jefferson, desktop and touch controls, and both graphics modes before release.
