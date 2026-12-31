"""Extract the scene's original full-resolution colour maps. Use with --disable-autoexec."""
import bpy, sys
from pathlib import Path
IMAGES={
 'brick-color.webp':'honey','concrete-color.webp':'concrete',
 'Higgsfield_Brick.png':'brick','Higgsfield_Limestone.png':'ashlar','Higgsfield_Mural.png':'mural',
 'asphalt-color.webp':'asphalt','grass-color.webp':'grass',
 'bark-diffuse':'bark','bark-normal':'barkNormal','Supplied frontal wheel reference':'wheel',
 'Buff brick | Higgsfield 2048':'buff','Ohio sandstone | Higgsfield 2048':'sandstone',
 'Enamel | Higgsfield 2048':'enamel',
 **{k+'-foliage':k for k in ('birch','maple','pine','willow')},
 **{'Image_'+str(k):'shop'+str(k) for k in range(6)}
}
IMAGES[next(i.name for i in bpy.data.images if tuple(i.size)==(1254,1254))]='prints'
if __name__=='__main__':
 dest=Path(sys.argv[sys.argv.index('--')+1])/'maps'
 dest.mkdir(exist_ok=True,parents=True)
 for label,code in IMAGES.items():
  if code not in {'brick','honey','mural','ashlar','concrete'}:
   (dest/code).write_bytes(bpy.data.images[label].packed_file.data)
