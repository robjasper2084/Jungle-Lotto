"""Copy only the source image bytes and plot keys needed by this exporter."""
import bpy, json, sys
from pathlib import Path
work = Path(sys.argv[sys.argv.index('--') + 1])
work.mkdir(exist_ok=True,parents=True)
plots = [o['map_id'] for o in bpy.context.scene.objects if o.get('map_id')]
assert len(set(plots)) == len(plots) == 223
(work/'ids.json').write_text(json.dumps(plots))
for name in ('Higgsfield_Brick.png','Higgsfield_Limestone.png','Higgsfield_Mural.png',
             'brick-color.webp','concrete-color.webp'):
    (work/name).write_bytes(bpy.data.images[name].packed_file.data)
