"""Author the Detroit River exploration assets in Blender 4.3+.

Usage: blender --background --python build_detroit_river_assets.py -- --out DIR
       --terrain-texture PATH --skin-texture PATH [--terrain-json PATH]
       [--skip-render]

Original fictional river creature and exploration terrain; no claim of surveyed bathymetry.
Blender units metres, +Z up, -Y forward. glTF exports +Y up, +Z forward.
"""
import argparse
import bpy
import json
import math
import os
import random
import sys
from pathlib import Path
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
p = argparse.ArgumentParser()
p.add_argument('--out', required=True)
p.add_argument('--terrain-texture', required=True)
p.add_argument('--skin-texture', required=True)
p.add_argument('--skip-render', action='store_true')
p.add_argument('--terrain-json')
args = p.parse_args(argv)
OUT = Path(args.out).expanduser().resolve()
args.terrain_texture = str(Path(args.terrain_texture).expanduser().resolve())
args.skin_texture = str(Path(args.skin_texture).expanduser().resolve())
args.terrain_json = str(Path(args.terrain_json).expanduser().resolve()) if args.terrain_json else str(OUT/'detroit-river-canyons.json')
for label, source in [('terrain texture', args.terrain_texture),
                      ('skin texture', args.skin_texture),
                      ('terrain grid', args.terrain_json)]:
    if not Path(source).is_file():
        p.error('Missing '+label+': '+source)
OUT.mkdir(parents=True, exist_ok=True)
random.seed(34319)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for block in list(bpy.data.materials):
    bpy.data.materials.remove(block)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 40
scene.cycles.use_denoising = False
scene.render.resolution_x = 1600
scene.render.resolution_y = 1000
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.render.fps = 24
scene.frame_start = 1
scene.frame_end = 97

def runtime_image(path, name):
    img = bpy.data.images.load(path, check_existing=False)
    source_size = tuple(img.size)
    img.scale(2048, 2048)
    img.file_format = 'JPEG'
    img.filepath_raw = str(OUT / (name + '-basecolor.jpg'))
    img.save()
    img.name = name + '_Higgsfield_BaseColor_2048'
    img.pack()
    return img, source_size

terrain_image, terrain_source_size = runtime_image(args.terrain_texture, 'river-canyon-limestone')
skin_image, skin_source_size = runtime_image(args.skin_texture, 'detroit-river-monster')

def mat(name, color, roughness=.7, metallic=0., image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*color, 1)
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Roughness'].default_value = roughness
    bs.inputs['Metallic'].default_value = metallic
    if image:
        tx = m.node_tree.nodes.new('ShaderNodeTexImage')
        tx.image = image
        tx.name = 'Higgsfield_BaseColor'
        tx.label = 'Higgsfield generated base color; physical shading in Blender'
        m.node_tree.links.new(tx.outputs['Color'], bs.inputs['Base Color'])
    return m

terrain_material = mat('River_Canyon_Limestone_Higgsfield', (.22, .25, .19), .94, 0, terrain_image)
skin = mat('River_Monster_Skin_Higgsfield', (.11, .14, .08), .55, 0, skin_image)
belly = mat('River_Monster_Ventral_Skin', (.15, .18, .105), .69)
scute_mat = mat('River_Monster_Dorsal_Scutes', (.105, .13, .066), .68)
fin_mat = mat('River_Monster_Fin_Membranes', (.055, .075, .039), .65)
eye_mat = mat('River_Monster_Dark_Eyes', (.012, .016, .010), .19)
mouth_mat = mat('River_Monster_Mouth_Gills', (.016, .024, .016), .8)

def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

terrain_col = collection('River_Canyons_Valleys_Asset')
monster_col = collection('Monster_Asset')
presentation_col = collection('Presentation_Only')

def move_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)

def empty(name, col):
    o = bpy.data.objects.new(name, None)
    col.objects.link(o)
    return o

terrain_root = empty('Detroit_River_Canyons_Valleys_Root', terrain_col)
monster_root = empty('Detroit_River_Monster_Root', monster_col)
terrain_root['units'] = 'metres'
terrain_root['asset_role'] = 'fictional_canyons_and_valleys_not_surveyed_bathymetry'
monster_root['units'] = 'metres'
monster_root['asset_role'] = 'original_fictional_cryptid'

def mesh_obj(name, verts, faces, material, col, parent=None, smooth=True, uv_coords=None):
    me = bpy.data.meshes.new(name + '_Mesh')
    me.from_pydata(verts, [], faces)
    me.materials.append(material)
    me.update()
    obj = bpy.data.objects.new(name, me)
    col.objects.link(obj)
    if parent:
        obj.parent = parent
    for poly in me.polygons:
        poly.use_smooth = smooth
    if uv_coords:
        uv = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices:
                uv.data[li].uv = uv_coords[me.loops[li].vertex_index]
    else:
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(island_margin=.015)
        bpy.ops.object.mode_set(mode='OBJECT')
    return obj

def uv_primitive(obj, name, material, col, parent=None, smooth=True):
    obj.name = name
    obj.data.materials.append(material)
    move_collection(obj, col)
    if parent:
        obj.parent = parent
    for poly in obj.data.polygons:
        poly.use_smooth = smooth
    return obj

def sphere(name, pos, scale, material, col, parent=None, segments=20, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=pos)
    o = bpy.context.object
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return uv_primitive(o, name, material, col, parent)

def cube(name, pos, scale, material, col, parent=None, bevel=.025, rotation=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos, rotation=rotation)
    o = bpy.context.object
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    uv_primitive(o, name, material, col, parent, False)
    if bevel:
        mod = o.modifiers.new('Worn_edges', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)
        mod = o.modifiers.new('Weighted_normals', 'WEIGHTED_NORMAL')
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return o

def cylinder(name, pos, radius, depth, material, col, parent=None, rot=(0,0,0), vertices=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=pos, rotation=rot)
    return uv_primitive(bpy.context.object, name, material, col, parent)

terrain_data = json.loads(Path(args.terrain_json or (OUT/'detroit-river-canyons.json')).read_text())
for tile in terrain_data['tiles']:
    verts, faces, uvs = [], [], []
    nc,nr=tile['cols'],tile['rows']
    for j in range(nr):
        for i in range(nc):
            x=tile['originX']+i*terrain_data['step']
            z=tile['originZ']+j*terrain_data['step']
            y=tile['heights'][j*nc+i]
            verts.append((x,-z,y))
            uvs.append((x/8,z/8))
    for j in range(nr-1):
        for i in range(nc-1):
            a=j*nc+i;b=a+1;d=a+nc;c=d+1
            faces.extend([(a,d,b),(b,d,c)])
    ob=mesh_obj(tile['id'],verts,faces,terrain_material,terrain_col,terrain_root,uv_coords=uvs)
    ob['heightfield_id']=tile['id']
    ob['runtime_authority']='detroit-river-canyons.json'
    ob['collision']='exact render triangles: a,d,b and b,d,c'
    ob['not_surveyed_bathymetry']=True

# Creature body: an original deep-channel sturgeon/eel cryptid, not a species claim.
body_profile = [(-4.10,.018,.022,.03),(-3.98,.10,.07,.025),(-3.78,.19,.12,.01),
 (-3.50,.29,.21,0),(-3.16,.43,.34,0),(-2.75,.55,.44,.02),(-2.20,.65,.52,.035),
 (-1.55,.69,.56,.025),(-.90,.66,.54,0),(-.15,.57,.49,-.015),(.65,.45,.40,-.01),
 (1.45,.34,.31,0),(2.2,.25,.235,.015),(2.95,.18,.18,.02),(3.6,.12,.13,.035),
 (4.10,.07,.085,.065),(4.55,.025,.045,.10),(4.8,.004,.012,.14)]

def interp_body(y):
    for j in range(len(body_profile)-1):
        a,b=body_profile[j],body_profile[j+1]
        if a[0]<=y<=b[0]:
            t=(y-a[0])/(b[0]-a[0])
            return tuple(a[k]*(1-t)+b[k]*t for k in [1,2,3])
    return body_profile[-1][1:]

verts,faces,uvs=[],[],[]
nr,ns=68,40
for j in range(nr+1):
    y=-4.1+8.9*j/nr
    rx,rz,zc=interp_body(y)
    for i in range(ns+1):
        a=i*math.tau/ns
        # Ventral flatter than dorsal, subtle biological asymmetry.
        zz=math.sin(a)*rz
        if zz<0: zz*=.83
        verts.append((math.cos(a)*rx,y,zz+zc))
        uvs.append((i/ns*2,j/nr*4))
for j in range(nr):
    for i in range(ns):
        a=j*(ns+1)+i
        faces.append((a,a+ns+1,a+ns+2,a+1))
body=mesh_obj('Monster_Body',verts,faces,skin,monster_col,monster_root,uv_coords=uvs)
body.data.materials.append(belly)
for poly in body.data.polygons:
    center=sum((Vector(verts[v]) for v in poly.vertices),Vector())/len(poly.vertices)
    if center.z < -.18 and -3.35<center.y<2.1:
        poly.material_index=1

def fin(name,outline,thickness=.023,material=fin_mat):
    # A closed low-profile membrane, no alpha sorting, double-sided shell.
    n=len(outline)
    vertical=max(v[0] for v in outline)-min(v[0] for v in outline)<.001
    if vertical:
        vv=[(x+thickness,y,z) for x,y,z in outline]+[(x-thickness,y,z) for x,y,z in outline]
    else:
        vv=[(x,y,z+thickness) for x,y,z in outline]+[(x,y,z-thickness) for x,y,z in outline]
    ff=[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]
    for i in range(n):
        k=(i+1)%n
        ff.append((i,k,k+n,i+n))
    return mesh_obj(name,vv,ff,material,monster_col,monster_root,False)

for side in [-1,1]:
    fin('Pectoral_Fin_'+str(side),[(side*.43,-2.7,-.14),(side*.67,-2.55,-.12),
         (side*1.58,-1.3,-.22),(side*1.38,-.93,-.27),(side*.69,-1.72,-.24),(side*.46,-1.88,-.16)])
    fin('Pelvic_Fin_'+str(side),[(side*.32,.95,-.12),(side*.42,1.2,-.12),
         (side*.84,2.02,-.25),(side*.65,2.16,-.27),(side*.26,1.61,-.12)])
    # Paired small barbel appendages, charcoal shaded, not luminous.
    for j in range(2):
        sphere('Sensory_barbel',(side*(.11+j*.055),-3.67+j*.13,-.13),(.022,.115,.025),
              fin_mat,monster_col,monster_root,12,8)
    eye=sphere('Eye_'+str(side),(side*.31,-3.39,.095),(.046,.063,.044),eye_mat,monster_col,monster_root,20,12)
    for j in range(3):
        y=-2.92+j*.11
        rx,rz,zc=interp_body(y)
        sphere('Gill_fold_'+str(side)+'_'+str(j),(side*(rx-.012),y,-.01),(.029,.028,.18),
               mouth_mat,monster_col,monster_root,12,10)
sphere('Ventral_mouth',(0,-3.53,-.16),(.175,.15,.027),mouth_mat,monster_col,monster_root,24,10)
# Dorsal sail and asymmetrical tail, restrained and plausible at distance.
fin('Dorsal_Fin',[(0,-.7,.50),(0,.0,.94),(0,.38,1.04),(0,1.12,.46),(0,1.44,.28)],.035)
fin('Tail_Upper',[(0,3.58,.08),(0,4.31,1.16),(0,4.93,1.35),(0,4.58,.34),(0,4.81,.14)],.032)
fin('Tail_Lower',[(0,3.6,0),(0,4.42,-.73),(0,4.72,-.79),(0,4.53,-.05),(0,4.81,.14)],.027)
# Bony dorsal and flank scutes. Small geometry catches light without a new shader.
for j,y in enumerate([-3.0,-2.62,-2.22,-1.8,-1.37,-.92,-.46,.02,.5,1.,1.5,2.,2.5,3.]):
    rx,rz,zc=interp_body(y)
    length=.22 if y<1 else .16
    width=min(.12,rx*.5)
    height=.075 if y<1 else .045
    v=[(-width,y-length,rz+zc-.025),(width,y-length,rz+zc-.025),
       (width*.65,y+length,rz+zc-.025),(-width*.65,y+length,rz+zc-.025),
       (0,y-.03,rz+zc+height)]
    mesh_obj('Dorsal_scute_%02d'%j,v,[(0,1,4),(1,2,4),(2,3,4),(3,0,4),(3,2,1,0)],
             scute_mat,monster_col,monster_root,False)
    if y<2.6:
        for side in [-1,1]:
            sphere('Flank_scute_%s_%s'%(side,j),(side*rx*.91,y,rz*.30+zc),
                   (.033,length,.072),scute_mat,monster_col,monster_root,10,6)

# Join animal geometry into one skinned mesh, retaining material groups.
bpy.ops.object.select_all(action='DESELECT')
monster_meshes=[o for o in monster_col.objects if o.type=='MESH']
for o in monster_meshes: o.select_set(True)
bpy.context.view_layer.objects.active=body
bpy.ops.object.join()
body.name='Detroit_River_Monster_Skinned'
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)

arm_data=bpy.data.armatures.new('River_Monster_Spine')
arm=bpy.data.objects.new('River_Monster_Rig',arm_data)
monster_col.objects.link(arm)
arm.parent=monster_root
bpy.context.view_layer.objects.active=arm
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
joint_y=[-4.15,-3.05,-1.75,-.25,1.25,2.6,3.7,5.02]
bone_names=['Head','Forebody','Midbody','Hindbody','TailBase','TailMid','TailTip']
prev=None
for j,name in enumerate(bone_names):
    b=arm_data.edit_bones.new(name)
    b.head=(0,joint_y[j],0)
    b.tail=(0,joint_y[j+1],0)
    if prev:
        b.parent=prev
        b.use_connect=True
    prev=b
bpy.ops.object.mode_set(mode='OBJECT')
body.parent=arm
groups=[body.vertex_groups.new(name=n) for n in bone_names]
centers=[(joint_y[i]+joint_y[i+1])*.5 for i in range(len(bone_names))]
for v in body.data.vertices:
    y=v.co.y
    if y<=centers[0]: weights=[(0,1.)]
    elif y>=centers[-1]: weights=[(len(groups)-1,1.)]
    else:
        for j in range(len(centers)-1):
            if centers[j]<=y<=centers[j+1]:
                t=(y-centers[j])/(centers[j+1]-centers[j])
                weights=[(j,1-t),(j+1,t)]
                break
    for j,w in weights:
        if w>0: groups[j].add([v.index],w,'REPLACE')
mod=body.modifiers.new('Spine_deformation','ARMATURE')
mod.object=arm
for j,name in enumerate(bone_names):
    pb=arm.pose.bones[name]
    pb.rotation_mode='XYZ'
    amplitude=[.012,.022,.037,.06,.10,.15,.21][j]
    for frame in [1,13,25,37,49,61,73,85,97]:
        phase=(frame-1)/96*math.tau-j*.52
        pb.rotation_euler.z=amplitude*math.sin(phase)
        pb.rotation_euler.x=.012*math.sin(phase*.0+j*.7) if j<3 else .018*math.sin(phase)
        pb.keyframe_insert(data_path='rotation_euler',frame=frame,group=name)
if arm.animation_data and arm.animation_data.action:
    arm.animation_data.action.name='Deep_Channel_Swim'
    for fc in arm.animation_data.action.fcurves:
        for k in fc.keyframe_points: k.interpolation='BEZIER'
        cyc=fc.modifiers.new('CYCLES')
scene.frame_set(1)

def export_asset(col, filename):
    bpy.ops.object.select_all(action='DESELECT')
    for o in col.objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active=next(o for o in col.objects if o.type=='MESH')
    bpy.ops.export_scene.gltf(filepath=str(OUT/filename),export_format='GLB',use_selection=True,
        export_yup=True,export_texcoords=True,export_normals=True,
        export_materials='EXPORT',export_animations=True,export_frame_range=True,
        export_force_sampling=True,export_animation_mode='ACTIONS',export_skins=True,export_anim_slide_to_zero=True,
        export_apply=False,export_cameras=False,export_lights=False,
        export_extras=True,export_image_format='AUTO')

def stats(col):
    tris=verts=0
    bounds=[]
    for o in col.objects:
        if o.type!='MESH':continue
        tris+=sum(len(p.vertices)-2 for p in o.data.polygons)
        verts+=len(o.data.vertices)
        bounds.extend([o.matrix_world@Vector(c) for c in o.bound_box])
    return {'triangles':tris,'vertices':verts,'bounds_blender_metres':{
        'min':[round(min(v[i] for v in bounds),4) for i in range(3)],
        'max':[round(max(v[i] for v in bounds),4) for i in range(3)]}}

scene.frame_set(1)
bpy.context.view_layer.update()
monster_stats=stats(monster_col)
export_asset(monster_col,'detroit-river-monster.glb')
terrain_stats=stats(terrain_col)
export_asset(terrain_col,'detroit-river-canyons-authoring.glb')

manifest={
 'generator':'Blender 4.3.2', 'script':'build_detroit_river_assets.py',
 'fictional_design':True,'asset_units':'metres','gltf_up':'+Y','gltf_forward':'+Z',
 'blender_up':'+Z','blender_forward':'-Y',
 'terrain':{**terrain_stats,'file':'detroit-river-canyons-authoring.glb',
   'runtime_heightfield':'detroit-river-canyons.json',
   'tile_count':len(terrain_data['tiles']),'upward_triangles':[['a','d','b'],['b','d','c']],
   'grid_spacing_metres':2,'outer_flat_band_metres':8,
   'base_color_source':'Higgsfield job adb323ae-c20d-4ef8-a73d-662302361077',
   'source_texture_dimensions':terrain_source_size,'runtime_texture_dimensions':[2048,2048],
   'runtime_uv':'u=worldX/8, v=worldZ/8',
   'pbr':{'metallic':0,'roughness':.94},
   'note':'Authoring GLB preserves exact heightfield triangles. Runtime consumes the JSON once and replaces the original floor in these footprints.'},
 'monster':{**monster_stats,'file':'detroit-river-monster.glb','root':'Detroit_River_Monster_Root',
   'rig':'River_Monster_Rig','bones':bone_names,'animations':[{'name':'Deep_Channel_Swim','duration_seconds':4,'loop':True}],
   'base_color_source':'Higgsfield job 81f9ac5a-9f11-493f-90df-7d6b4b461228',
   'source_texture_dimensions':skin_source_size,'runtime_texture_dimensions':[2048,2048],
   'pbr':{'metallic':0,'roughness':.55}},
 'integration':{
   'turbidity':'Use existing scene fog / depth-dependent water extinction. No creature-specific glow or fog exemption.',
   'lights':'No dynamic lights exported. Runtime site markers should use a fixed small light pool.',
   'draws':'One shared limestone material across three terrain tiles. One skinned creature instance with six physical material groups.',
   'terrain':'Canyons and valleys use a sampled height grid, with the same mesh triangles as the runtime collision surface.',
   'preview':'Blender asset staging render only; not an in-game screenshot.'}
}
for key in ['monster','terrain']:
    manifest[key]['bytes']=(OUT/manifest[key]['file']).stat().st_size
(OUT/'asset-manifest.json').write_text(json.dumps(manifest,indent=2))

# A separate presentation scene uses the exported asset geometry and materials.
# It does not alter the runtime GLBs. Arrange for useful shape/detail inspection.
monster_root.location=(1200,-1672,-9.8)
monster_root.rotation_euler.z=math.radians(85)
scene.frame_set(25)
silt=mat('Presentation_River_Silt',(.19,.19,.12),.98)
nodes=silt.node_tree.nodes
links=silt.node_tree.links
noise=nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=5.;noise.inputs['Detail'].default_value=4.
ramp=nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color=(.045,.057,.034,1)
ramp.color_ramp.elements[1].color=(.30,.31,.20,1)
links.new(noise.outputs['Fac'],ramp.inputs['Fac'])
links.new(ramp.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.3;bump.inputs['Distance'].default_value=.05
links.new(noise.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs['Normal'],nodes.get('Principled BSDF').inputs['Normal'])
# Presentation uses the actual canonical South channel terrain. There is no
# decorative overlapping plane or second collision surface.
rock_mat=mat('Presentation_Limestone',(.25,.28,.20),.94)

# Sparse suspended sediment catches light without hiding the model silhouette.
particle_mat=mat('Presentation_Suspended_Silt',(.21,.28,.18),.9)
for j in range(100):
    x=1200+random.uniform(-14,14);y=-1672+random.uniform(-18,18);z=random.uniform(-13,-3)
    sphere('Presentation_Particle_%03d'%j,(x,y,z),(.008,.008,.008),particle_mat,presentation_col,segments=6,rings=4)

world=bpy.data.worlds.new('Deep_River_World') if not bpy.data.worlds else bpy.data.worlds[0]
scene.world=world;world.use_nodes=True
world.node_tree.nodes['Background'].inputs['Color'].default_value=(.055,.095,.07,1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value=.38

def area(name,pos,target,energy,color,size):
    data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.color=color;data.shape='DISK';data.size=size
    o=bpy.data.objects.new(name,data);presentation_col.objects.link(o);o.location=pos
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    return o

area('Surface_Filtered_Key',(1190,-1680,3),(1200,-1672,-11),13000,(.53,.73,.61),22)
area('Creature_Soft_Rim',(1200,-1662,-1),(1200,-1672,-10),5000,(.52,.73,.65),10)
area('Submersible_Exploration_Lamp',(1209,-1682,-6),(1200,-1672,-10),1800,(.84,.77,.48),3)
area('Camera_Fill',(1208,-1686,-3),(1200,-1672,-10),3000,(.48,.63,.50),12)

# Green-brown water extinction is for this Blender preview only. Runtime uses
# the existing game's shared underwater shader and does not load this volume.
fog=bpy.data.materials.new('Presentation_River_Turbidity');fog.use_nodes=True
fog.node_tree.nodes.clear()
fog_out=fog.node_tree.nodes.new('ShaderNodeOutputMaterial')
fog_scatter=fog.node_tree.nodes.new('ShaderNodeVolumePrincipled')
fog_scatter.inputs['Color'].default_value=(.25,.36,.21,1)
fog_scatter.inputs['Density'].default_value=.009
fog_scatter.inputs['Anisotropy'].default_value=.22
fog.node_tree.links.new(fog_scatter.outputs['Volume'],fog_out.inputs['Volume'])
bpy.ops.mesh.primitive_cube_add(size=1,location=(1200,-1670,-10))
fog_box=bpy.context.object;fog_box.name='Presentation_Water_Column'
fog_box.scale=(150,130,24)
fog_box.data.materials.append(fog)
move_collection(fog_box,presentation_col)

cam_data=bpy.data.cameras.new('Asset_Review_Camera')
cam=bpy.data.objects.new('Asset_Review_Camera',cam_data);presentation_col.objects.link(cam)
cam.location=(1212,-1691,-3.8)
target=Vector((1200,-1672,-10.5))
cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
cam_data.lens=49
scene.camera=cam
scene.render.film_transparent=False
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'Detroit_River_Exploration_Assets.blend'))

if not args.skip_render:
    scene.render.filepath=str(OUT/'detroit-river-assets-preview.png')
    bpy.ops.render.render(write_still=True)
    # Elevated inspection of the actual valley surface, same authoritative grid.
    cam.location=(1110,-1691,4)
    target=Vector((1225,-1668,-9))
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=32
    fog_box.hide_render=True
    scene.render.filepath=str(OUT/'detroit-river-canyon-terrain-preview.png')
    for ob in presentation_col.objects:
        if ob.type=='LIGHT': ob.hide_render=True
    sun_data=bpy.data.lights.new('Terrain_Review_Raking_Light','SUN')
    sun_data.energy=2.8;sun_data.angle=.08;sun_data.color=(.80,.88,.79)
    sun=bpy.data.objects.new('Terrain_Review_Raking_Light',sun_data)
    presentation_col.objects.link(sun)
    sun.rotation_euler=Vector((.1,.8,-.20)).to_track_quat('-Z','Y').to_euler()
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.20
    bpy.ops.render.render(write_still=True)

print('DETROIT_RIVER_ASSETS_COMPLETE',json.dumps(manifest,sort_keys=True))
