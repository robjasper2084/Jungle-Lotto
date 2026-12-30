"""Export Jefferson scene 01 World for Three.js with Blender 4.3.
blender --factory-startup --disable-autoexec -b source/Detroit_Jefferson_Belle_Isle.blend -t 3 --python sameview/export_sky.py -- sameview/Jefferson_Sky.hdr
Optionally pass --pure after the HDR filename for the untouched lower hemisphere.
The upper hemisphere is always the original World. No directional light or
exposure, white balance, or AgX display transform is baked into this file.
"""
import bpy
import math
import sys
import tempfile
import numpy as np
from mathutils import Matrix, Vector
from pathlib import Path

args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
output = Path(args[0] if args else "Jefferson_Sky.hdr").resolve()
output.parent.mkdir(parents=True,exist_ok=True)
source = bpy.context.scene
if not source.name.startswith("01"):
    raise RuntimeError("Expected scene 01, Jefferson | Belle Isle approach.")
source.frame_set(1)
sky = next(n for n in source.world.node_tree.nodes if n.type == 'TEX_SKY')
assert sky.sky_type == 'NISHITA' and not sky.sun_disc
sun, = [o for o in source.objects if o.type=='LIGHT' and o.data.type=='SUN']
sun_z = (sun.matrix_world.to_quaternion() @ Vector((0,0,1))).z
sun_irradiance = np.array(sun.data.color) * sun.data.energy * max(sun_z,0)
scene = bpy.data.scenes.new("World only")
bpy.context.window.scene = scene
scene.world = source.world
scene.frame_set(1)
print("SOURCE",source.world.name,sky.sun_elevation,sky.sun_rotation,
      next(n.inputs['Strength'].default_value for n in scene.world.node_tree.nodes if n.type=='BACKGROUND'))
camera = bpy.data.cameras.new("Three equirectangular")
camera.type = 'PANO'
camera.panorama_type = 'EQUIRECTANGULAR'
obj = bpy.data.objects.new("World camera",camera)
scene.collection.objects.link(obj)
scene.camera = obj
C,S = .874868772,.484360023
# Three uses u=.5+atan2(z,x)/tau and v=.5+asin(y)/pi.
# Center camera ray (-Z local) sees Three +X, local +X sees Three +Z.
# Local +Y points to Blender +Z, so Three -Z is at u=.25, v=.5.
obj.rotation_mode = 'QUATERNION'
obj.rotation_quaternion = Matrix(((-S,0,-C),(-C,0,S),(0,1,0))).to_quaternion()
r = scene.render
r.engine='CYCLES'
r.threads_mode='FIXED'
r.threads=3
r.film_transparent=False
r.resolution_x=w=2048
r.resolution_y=h=w//2
r.resolution_percentage=100
r.image_settings.file_format='OPEN_EXR'
r.image_settings.color_depth='32'
r.image_settings.color_mode='RGB'
scene.cycles.device='CPU'
scene.cycles.samples=1  # no geometry, no lights, no sun disc
scene.cycles.use_denoising=False
scene.cycles.use_adaptive_sampling=False
if hasattr(scene.world, 'cycles'):
    # Sampling the world on primary rays needs no importance cache.
    scene.world.cycles.sampling_method='NONE'
with tempfile.TemporaryDirectory(dir=output.parent) as cache:
    r.filepath=str(Path(cache)/'Sky.exr')
    bpy.ops.render.render(write_still=True,scene=scene.name)
    img=bpy.data.images.load(r.filepath,check_existing=False)
    rgba=np.empty(w*h*4,dtype=np.float32)
    img.pixels.foreach_get(rgba)
    rgba=rgba.reshape((h,w,4))
    assert np.isfinite(rgba).all()
    half=h//2
    # Blender image.pixels starts on the bottom row. The lower hemisphere of
    # Nishita has no streets. Optionally approximate a matte pavement reflection
    # using integrated sky irradiance plus 70% sun visibility. No second sun.
    phi = (np.arange(half,dtype=float)+.5)*(math.pi/h)
    sky_mean = np.average(rgba[half:,:,:3].mean(1),axis=0,weights=np.sin(phi)*np.cos(phi))
    pavement=np.array([.17,.16,.15])
    ground=pavement*(sky_mean+.70*sun_irradiance/math.pi)
    print("SKY_MEAN",sky_mean,"GROUND",ground,"ORIGINAL_NADIR",rgba[0,0,:3])
    if '--pure' not in args:
        mix=np.clip(phi[::-1,None,None]/math.radians(5),0.,1.)
        mix=mix*mix*(3.-2.*mix)
        lower=rgba[:half,:,:3]
        lower[:]=lower*(1.-mix)+ground*mix
    target=bpy.data.images.new('Jefferson sky linear',width=w,height=h,float_buffer=True,alpha=False)
    target.filepath_raw=str(output)
    r.image_settings.file_format='HDR'
    target.pixels.foreach_set(rgba.ravel())
    target.save_render(str(output), scene=scene)
    if output.stat().st_size>4_000_000:
        target.scale(w//2,h//2)
        target.save_render(str(output), scene=scene)
        w,h=w//2,h//2
    assert output.stat().st_size<=4_000_000
    assert output.read_bytes().startswith(b'#?RADIANCE')
    check=bpy.data.images.load(str(output),check_existing=False)
    data=np.empty(w*h*4,'f')
    check.pixels.foreach_get(data)
    loaded=data.reshape(h,w,4)
    assert np.all(np.isfinite(loaded)) and loaded[..., :3].max() > 0
    if rgba.shape[:2]==loaded.shape[:2]:
        peak=rgba[:,:,:3].max(axis=2)
        relative=np.abs(loaded[:,:,:3]-rgba[:,:,:3]).max(axis=2) / np.maximum(peak,1e-6)
        print("RGBE_WORST_ERROR",relative.max())
        assert relative.max()<.008
    for y,x in ((.5,.25),(.75,.5),(.95,.75),(.1,.5)):
        print("LINEAR SAMPLE",x,y,loaded[int(h*y),int(w*x),:3])
    print("SAVED",output,w,h,output.stat().st_size)
