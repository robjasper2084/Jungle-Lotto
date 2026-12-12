"""Blender 5.2. Run from the game folder using
blender --background --factory-startup --python-exit-code 1 --python scripts/companion-authoring/bake-boerboel.py -- output.blend
Append --trot after the output filename for the diagonal trot instead of the gallop.
The editable action stays in Blender. Only local transform curves ship.
"""
import bpy
import json
import sys
from pathlib import Path
from math import acos, atan2, sin, cos, pi, hypot
from mathutils import Vector, Quaternion, Matrix

GAME = Path(__file__).resolve().parents[2]
SOURCE = GAME / 'public/exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb'
TROT = '--trot' in sys.argv[sys.argv.index('--')+2:]
CURVE = 'boerboelTrot' if TROT else 'boerboelRun'
TARGET = GAME / 'src/detroit' / (CURVE+'.ts')
OUTPUT = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
SAMPLES = 120
if TROT:
    TRAVEL = .38/.55
    LAND = {'front_L': 0, 'front_R': .5, 'hind_R': 0, 'hind_L': .5}
    PLANT, RELEASE = .425, .55
else:
    TRAVEL = 2.12
    LAND = {'front_L': 0, 'front_R': .85, 'hind_R': .35, 'hind_L': .50}
    PLANT, RELEASE = .15, .22

if OUTPUT.suffix.lower() != '.blend':
    raise ValueError('Choose a .blend output for the editable action')
if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError('Run in a fresh background Blender process')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE), bone_heuristic='BLENDER')
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
body = bpy.data.objects['Boerboel_Body']
scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start, scene.frame_end = 1, SAMPLES
rig.animation_data_clear()
rig.animation_data_create()
action = bpy.data.actions.new('Boerboel_Trot_PushOff' if TROT else 'Boerboel_Gallop_PushOff')
rig.animation_data.action = action
bones = rig.pose.bones
rest = {}
for b in bones:
    b.matrix_basis = Matrix.Identity(4)
    b.rotation_mode = 'QUATERNION'
    rest[b.name] = (b.parent.bone.matrix_local.inverted() @ b.bone.matrix_local
                    if b.parent else b.bone.matrix_local.copy())

# Imported Blender armature is Z-up. Below the root, local +Y runs down
# each bone. Work in glTF's height / forward plane for the cycle targets.
def rotate(angle):
    return Quaternion((1, 0, 0), angle)

def smooth(a, b, t):
    u = max(0, min(1, (t-a)/(b-a)))
    return u*u*(3-2*u)

def toe_angle(t, fore):
    # Push through the toes, briefly trail the leg in extension and only
    # then gather under the body. Forefeet flex later on the return.
    if TROT:
        peak = .63 if fore else .51
        return (peak*smooth(PLANT, .626, t)
                - (peak+.07)*smooth(.626, .85, t)
                + .07*smooth(.85, .97, t))
    peak = 1.05 if fore else .84
    return (peak*smooth(PLANT, .296, t)
            - (peak-(.69 if fore else .34))*smooth(.296, .51, t)
            - (.76 if fore else .44)*smooth(.51, .776, t)
            + (.07 if fore else .10)*smooth(.776, .95, t))

# Calibrate the toe pivot on the actual pad vertices in the imported rig.
# For every roll angle use the lowest point, including the tips of the toes.
pads = {}
for name in LAND:
    paw = name.replace('_', '_paw_')
    origin = rig.data.bones[paw].head_local
    group = body.vertex_groups[paw].index
    points = []
    for vertex in body.data.vertices:
        if any(g.group == group and g.weight > .95 for g in vertex.groups):
            p = body.matrix_world @ vertex.co - origin
            if p.z < -.035:
                points.append((p.z, -p.y))
    assert len(points) > 100
    pads[name] = points

def key(name, angle=None, position=None):
    bone = bones[name]
    matrix = rest[name].copy()
    if angle is not None:
        matrix = Matrix.LocRotScale(matrix.translation, rotate(angle), (1, 1, 1))
    if position is not None:
        matrix.translation = position
    bone.matrix_basis = rest[name].inverted() @ matrix
    if angle is not None:
        bone.keyframe_insert('rotation_quaternion', frame=frame, group=name)
    if position is not None:
        bone.keyframe_insert('location', frame=frame, group=name)

for step in range(SAMPLES+1):
    frame = step+1
    phase = (step % SAMPLES)/SAMPLES
    t = 2*pi*phase
    heave = -.056-.017*cos(2*t-.85)+.017*cos(t-.50)
    pitch, flex = .017*cos(t-.65), .025*sin(t-.2)
    if TROT:
        heave = -.034+.009*cos(2*t)
        pitch, flex = .008*sin(2*t), .006*cos(2*t)
    pelvis = 1.359703 + pitch
    spine = pelvis + .091665 + flex
    chest = spine - .077967
    key('root', position=Vector((0, 0, heave)))
    key('pelvis', pelvis)
    key('spine', spine-pelvis)
    key('neck', -.465-.58*(pitch+flex))
    key('head', .455-.32*(pitch+flex))
    base = rest['pelvis'].translation + Vector((0, heave, 0))
    shoulders = (base + rotate(pelvis) @ rest['spine'].translation
                 + rotate(spine) @ rest['chest'].translation)
    for name, landing in LAND.items():
        fore = name.startswith('front')
        upper, lower, paw = [name.replace('_', '_'+joint+'_') for joint in ('upper','lower','paw')]
        parent_pitch = chest if fore else pelvis
        anchor = (shoulders if fore else base) + rotate(parent_pitch) @ rest[upper].translation
        u = (phase-landing) % 1
        swing = max(0, (u-RELEASE)/(1-RELEASE))
        arc = sin(pi*swing)
        travel = (TRAVEL*(RELEASE*.5-u) if u < RELEASE else
                  -TRAVEL*(RELEASE*.5*cos(pi*swing)+(1-RELEASE)/(2*pi)*sin(2*pi*swing)/(1+2.5*arc)))
        roll = toe_angle(u, fore)
        # The rear leg trails behind the pelvis after the toes leave.
        # Carry the push into flight before bringing the hock back under.
        trail = smooth(RELEASE, .356, u)*(1-smooth(.356, .612, u)) if not (fore or TROT) else 0
        # The toes stay over their footprint during load transfer. Solve for
        # the wrist/hock above that point, not a rotation around the ankle.
        depth = max(z*sin(roll)-y*cos(roll) for y, z in pads[name])
        advance = (.078 if fore else .155)*sin(roll)+(.03 if fore else .016)*(1-cos(roll))
        contact_z = (.255+.032*arc*arc if fore else -.473) + travel - .065*trail
        rise = .018+.014*cos(2*pi*(u-.075)) if fore else 0
        lift = (.122 if fore else .132)*arc**1.38 + .048*trail
        if TROT:
            # The diagonal pair bears weight together. Bring the foot back
            # under the chest with less flight and shoulder travel.
            contact_z = (.269 if fore else -.453) + travel
            rise = .009*cos(2*pi*(u-.10)) if fore else 0
            lift = (.07 if fore else .078)*arc**1.6
        dz = contact_z + advance - anchor.z
        drop = anchor.y + rise - (depth-.008+lift)
        a, b = rest[lower].translation.length, rest[paw].translation.length
        length = hypot(dz, drop)
        # Approach extension smoothly. The shoulder blade travels over the
        # rib cage rather than snapping the elbow through a straight line.
        end = max(0, length-(a+b-.016))
        glide = end*end/(end+.016)
        reach = length-glide
        if fore:
            shift = Vector((0, rise-drop*glide/length, dz*glide/length))
            key(upper, position=rest[upper].translation + rotate(-chest) @ shift)
        bend = (-1 if fore else 1)*acos(max(-1, min(1, (reach*reach-a*a-b*b)/(2*a*b))))
        thigh = pi-atan2(dz, drop)-atan2(b*sin(bend), a+b*cos(bend))
        key(upper, thigh-parent_pitch)
        key(lower, bend)
        # This rig has no separate toe bones. Keep the long metatarsal
        # in line with the shin at full extension. During flight the wrist
        # follows the forearm rather than folding through the limb.
        angle = (2.083186 if fore else 3.22833)+roll-thigh-bend
        limit = -.26 if fore else .042
        excess = max(0, angle-limit+.15)
        angle -= smooth(RELEASE, RELEASE+.06, u)*(1-smooth(.92, 1, u))*excess**2/(excess+.15)
        key(paw, angle)

for name, landing in LAND.items():
    for label, offset in [('load',0), ('roll',PLANT), ('release',RELEASE)]:
        scene.timeline_markers.new(name+' '+label, frame=round((landing+offset)%1*SAMPLES)+1)
# Export evaluated local deltas, so Blender edits and runtime use the same action.
tracks = {}
for frame in range(1,SAMPLES+2):
    scene.frame_set(frame)
    for bone in bones:
        name = bone.name
        m = rest[name] @ bone.matrix_basis
        if name == 'root' or name.startswith('front_upper'):
            v = m.translation
            values = (v.x,v.z,-v.y) if name == 'root' else tuple(v)
            tracks.setdefault(name+'.position',[]).extend(round(x*100000) for x in values)
        if name in ('pelvis','spine','neck','head') or name.startswith(('front_', 'hind_')):
            # This sagittal action uses a single X-axis angle per joint.
            angle = atan2(m[2][1],m[1][1])
            tracks.setdefault(name+'.quaternion',[]).append(round(angle*100000))
assert all(row[:len(row)//(SAMPLES+1)] == row[-(len(row)//(SAMPLES+1)):] for row in tracks.values())
# Match DogView's root clearance. This offset is outside the action.
for obj in scene.objects:
    if obj.parent is None:
        obj.location.z += .018
scene.frame_set(1)
# Open in a clean side view. The rig is selected for the Action Editor.
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        space = area.spaces.active
        space.overlay.show_overlays = False
        space.shading.color_type = 'TEXTURE'
        view = space.region_3d
        view.view_perspective = 'ORTHO'
        view.view_rotation = Vector((1, -.12, -.09)).to_track_quat('-Z', 'Y')
        view.view_distance = 2
        view.view_location = (0, .04, .48)
bpy.ops.file.pack_all()
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT),compress=True)
data = dict(samples=SAMPLES,travel=TRAVEL,planted=PLANT,release=RELEASE,landings=LAND,tracks=tracks)
text = '// Generated by scripts/companion-authoring/bake-boerboel.py from the Blender action. Values in 1e-5 m or rad.\n'
text += 'export const '+CURVE+' = '+json.dumps(data,separators=(',',':')).replace('],"','],\n"')+';\n'
TARGET.write_text(text,encoding='utf8',newline='\n')
print('Baked',len(tracks),'channels with', SAMPLES+1, 'poses. Sole points:', {k:len(v) for k,v in pads.items()})
