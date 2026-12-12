"""From game/ run blender --background --factory-startup --python-exit-code 1
--python scripts/companion-authoring/bake-deer.py -- output.blend
Node uses the game dependencies to supply the mesh and solve the same IK.
"""
import bpy
import json
import sys
import subprocess
from pathlib import Path
from mathutils import Vector, Quaternion

HERE = Path(__file__).resolve().parent
GAME = HERE.parents[1]
OUTPUT = Path(sys.argv[sys.argv.index('--')+1]).resolve()
if not bpy.app.background or bpy.data.filepath or OUTPUT.suffix.lower() != '.blend':
    raise RuntimeError('Use a fresh background Blender process and a .blend output')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start, scene.frame_end = 1, 120

# Each stride has its own contact duration. Author the control curves on
# a common clock, 0..30 stance and 30..120 recovery. Positive X is forward.
# Keys: frame, fore lift, hind lift, fore pitch, hind pitch, fore reach
# adjustment, hind reach adjustment. Pitch transfers load onto the toe.
walk = [
 (0,0,0,0,0,0,0), (20,0,0,0,0,0,0),
 (25,0,0,-.07,-.10,0,0), (30,0,0,-.36,-.43,0,0),
 (39,.016,.023,-.65,-.69,-.042,-.046),
 (53,.076,.088,-.99,-.52,-.059,-.068),
 (69,.114,.105,-.92,-.23,-.018,-.022),
 (86,.089,.076,-.39,.025,.042,.047),
 (104,.038,.031,.05,.07,.05,.052),
 (114,.007,.006,.025,.022,.022,.024), (120,0,0,0,0,0,0)]
bound = [
 (0,0,0,0,0,0,0), (16,0,0,0,0,0,0),
 (23,0,0,-.14,-.19,0,0), (30,0,0,-.53,-.62,0,0),
 (37,.083,.067,-.96,-.86,-.107,-.104),
 (46,.205,.139,-1.38,-.91,-.151,-.186),
 (59,.287,.216,-1.56,-.63,-.106,-.156),
 (73,.266,.26,-1.29,-.29,.021,-.027),
 (88,.197,.253,-.54,-.05,.144,.091),
 (102,.115,.155,.08,.11,.151,.114),
 (114,.022,.022,.06,.062,.078,.08), (120,0,0,0,0,0,0)]

def sample(label, keys, body):
    control = bpy.data.objects.new(label+' stride controls', None)
    scene.collection.objects.link(control)
    control.empty_display_size = .015
    channels = ['foreLift','hindLift','forePitch','hindPitch','foreSweep','hindSweep']
    for frame, *values in keys:
        for key, value in zip(channels,values):
            control[key] = float(value)
            control.keyframe_insert(data_path='["'+key+'"]',frame=frame+1,group='Feet')
    for frame, height in body:
        control['height'] = float(height)
        control.keyframe_insert(data_path='["height"]',frame=frame+1,group='Body')
    # Sample actual Blender F-curves. Clamp any Bezier overshoot in the
    # stationary portion, keeping both planted pads exactly on the plane.
    channels.append('height')
    result = {k:[] for k in channels}
    for i in range(121):
        scene.frame_set(i+1)
        for k in channels:
            v = control[k]
            if i <= 30 and ('Lift' in k or 'Sweep' in k):
                v = 0
            result[k].append(round(v,6))
    assert all(v[0] == v[-1] for v in result.values())
    assert max(result["foreLift"]) > .1 and min(result["hindPitch"]) < -.6
    return result

motion = {
 'walk': sample('Walk',walk,[(0,.004),(15,-.011),(30,.004),(45,-.011),(60,.004),
                             (75,-.011),(90,.004),(105,-.011),(120,.004)]),
 'bound': sample('Bound',bound,[(0,.012),(12,-.038),(37,.042),(49,.001),(63,-.045),
                                (80,.003),(102,.085),(120,.012)])}
target = GAME/'src/belle/deerMotion.mjs'
text = '// Baked Blender curves in metres and radians. Regenerate with scripts/companion-authoring/bake-deer.py.\n'
text += 'export const deerMotion='+json.dumps(motion,separators=(',',':')).replace('],"','],\n"')+';\n'
target.write_text(text,encoding='utf8',newline='\n')
data = json.loads(subprocess.check_output(['node',str(HERE/'deer-rig.mjs')],cwd=GAME))

def vector(p):
    return Vector((p[0],-p[2],p[1]))

def triples(row):
    return [row[i:i+3] for i in range(0,len(row),3)]

mesh = bpy.data.meshes.new('Nature Center doe')
mesh.from_pydata([vector(p) for p in triples(data['positions'])],[],triples(data['triangles']))
mesh.update()
doe = bpy.data.objects.new('Meadow doe',mesh)
scene.collection.objects.link(doe)
colors = mesh.color_attributes.new(name='Coat',type='FLOAT_COLOR',domain='POINT')
for c,rgb in zip(colors.data,triples(data['colors'])):
    c.color = (*rgb,1)
for face in mesh.polygons:
    face.use_smooth = True
mat = bpy.data.materials.new('Doe coat')
if not mat.node_tree:
    mat.use_nodes = True
attr = mat.node_tree.nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Coat'
mat.node_tree.links.new(attr.outputs['Color'], mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
mesh.materials.append(mat)
arm = bpy.data.armatures.new('Deer')
rig = bpy.data.objects.new('Deer motion',arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bones = []
for i,joint in enumerate(data['joints']):
    name,parent,point,*end = joint
    b = arm.edit_bones.new(name)
    b.head = vector(point)
    if end:
        b.tail = vector(end[0])
    elif i == 0:
        b.tail = (0,0,.84)
    elif i == 2:
        b.tail = b.head+Vector((.24,0,-.04))
    else:
        child = i+1 if i%2 else 11+(i-4)//2
        b.tail = vector(data['joints'][child][2])
    if parent >= 0:
        b.parent = bones[parent]
    bones.append(b)
bpy.ops.object.mode_set(mode='OBJECT')
groups = [doe.vertex_groups.new(name=j[0]) for j in data['joints']]
for i,influences in enumerate(data['weights']):
    for index,w in influences:
        if w>0:
            groups[index].add([i],w,'REPLACE')
doe.modifiers.new('Hoof articulation','ARMATURE').object = rig
pose = [rig.pose.bones[j[0]] for j in data['joints']]
axes = [b.bone.matrix_local.to_3x3().inverted() for b in pose]

def key(i,angle,translation=None):
    bone = pose[i]
    bone.rotation_mode = 'QUATERNION'
    bone.rotation_quaternion = Quaternion(axes[i] @ Vector((0,-1,0)),angle)
    bone.keyframe_insert('rotation_quaternion',frame=f,group=bone.name)
    if translation is not None:
        bone.location = axes[i] @ translation
        bone.keyframe_insert('location',frame=f,group=bone.name)

rig.animation_data_create()
for name,frames in data['clips'].items():
    action = bpy.data.actions.new('Doe '+name)
    action.use_fake_user = True
    rig.animation_data.action = action
    for f,(bob,*legs) in enumerate(frames,1):
        key(0,0,Vector((0,0,bob)))
        for i,(x,y,upper,lower,hoof) in enumerate(legs):
            key(3+2*i,upper,Vector((x,0,y)))
            key(4+2*i,lower)
            key(11+i,hoof)
scene.frame_set(1)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active
        space.overlay.show_overlays=False
        space.shading.color_type='VERTEX'
        view=space.region_3d
        view.view_perspective='ORTHO'
        view.view_location=(.04,0,.84)
        view.view_rotation=Vector((-.15,1,-.06)).to_track_quat('-Z','Y')
        view.view_distance=2.8
bpy.context.preferences.filepaths.file_preview_type='NONE'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT),compress=True)
print('Baked',len(pose),'joints,',len(mesh.vertices),'vertices, actions',list(data['clips']))
