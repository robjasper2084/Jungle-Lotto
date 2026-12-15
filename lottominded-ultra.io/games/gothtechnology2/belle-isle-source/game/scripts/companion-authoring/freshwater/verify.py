import bpy
scene=bpy.context.scene
items=[o for o in scene.objects if o.type=='MESH']
packed=[i.name for i in bpy.data.images if i.packed_file]
assert len(items)==8 and len(packed)==2
print('Textures',packed)
for obj in items:
    action=obj.data.shape_keys.animation_data.action
    start,end=action.frame_range
    def pose(frame):
        scene.frame_set(int(frame),subframe=frame%1)
        evaluated=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        return [v.co.copy() for v in evaluated.data.vertices]
    a,b,c=pose(start),pose(start+(end-start)*.25),pose(end)
    motion=max((x-y).length for x,y in zip(a,b))
    gap=max((x-y).length for x,y in zip(a,c))
    assert gap<.0001 and motion>.01 and len(obj.data.shape_keys.key_blocks)==5,(obj.name,motion,gap)
    print(obj.name,round(end-start,3),round(motion,4),round(gap,6))
