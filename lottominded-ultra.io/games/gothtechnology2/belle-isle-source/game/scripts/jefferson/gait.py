"""Run via build-walkers.mjs with Blender 4.3 and autoexecution disabled."""
import bpy
import json
import sys
from pathlib import Path

output = Path(sys.argv[sys.argv.index('--') + 1])
scene = bpy.context.scene
people = next(c for c in bpy.data.collections
              if c.name.startswith('12 ') and 'Pedestrians' in c.name)
walk = []
for visitor in people.objects:
    curves = visitor.animation_data.action.fcurves
    x, y = (curves.find('location', index=i) for i in (0, 1))
    if not x or not y or len(x.keyframe_points) != len(y.keyframe_points):
        raise ValueError('Expected paired route keys on ' + visitor.name)
    track = []
    for a, b in zip(x.keyframe_points, y.keyframe_points):
        if a.co.x != b.co.x:
            raise ValueError('Route timing mismatch on ' + visitor.name)
        track.append([a.co.y, b.co.y])
    walk.append(dict(instance=visitor.instance_collection.name,
                     scale=visitor.scale[0], track=track))

# Keep pose-space deltas. The destination skin supplies its own bind matrices.
gait = {}
for label in sorted({v['instance'] for v in walk}):
    rig = next(obj for obj in bpy.data.collections[label].objects if obj.type == 'ARMATURE')
    action = rig.animation_data.action
    names = sorted({f.data_path.split('"')[1] for f in action.fcurves
                    if f.data_path.startswith('pose.bones[')})
    tracks = {name: [] for name in names}
    for frame in range(1, 26, 2):
        scene.frame_set(frame)
        for name, keys in tracks.items():
            keys.append([list(row) for row in rig.pose.bones[name].matrix_basis])
    gait[label] = tracks

output.write_text(json.dumps(dict(walk=walk, gait=gait)), encoding='utf-8')
