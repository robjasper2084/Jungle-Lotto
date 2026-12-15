"""Run: blender --background --factory-startup --python build_fish.py -- /path/to/game/src/belle/freshwater /path/to/new-output-dir
Generates an editable Blender scene and a compact vertex animation cache. Both
WebP skins are packed into the scene. Existing Blender scenes are never opened.
"""
import bpy, sys, json
from pathlib import Path
from math import sin,cos,pi,sqrt,exp
import numpy as np
sys.path.insert(0,str(Path(__file__).parent))
from species import fish
src,out=map(Path,sys.argv[sys.argv.index('--')+1:])
out.mkdir(exist_ok=True,parents=True)
if bpy.data.filepath: raise RuntimeError('Run in a new Blender process with --factory-startup')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name='Belle Isle | Freshwater swim cycles'
scene.render.fps=30
scene.frame_start=1
scene.frame_end=240
bpy.context.preferences.filepaths.save_version=0
tau=2*pi
def clamp(x):return max(0,min(1,x))
def fade(a,b,x):
    t=clamp((x-a)/(b-a));return t*t*(3-2*t)
def material(sheet):
    m=bpy.data.materials.new('Great Lakes • '+sheet)
    if not m.use_nodes:m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    image=bpy.data.images.load(str((src/(sheet+'.webp')).resolve()))
    image.pack()
    tex=m.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image;tex.location=(-460,320)
    # Project clean scales beneath the independently moving pectoral fins.
    nodes=m.node_tree.nodes;link=m.node_tree.links.new
    coord=nodes.new('ShaderNodeAttribute');coord.attribute_name='UnderFin'
    second=nodes.new('ShaderNodeTexImage');second.image=image
    split=nodes.new('ShaderNodeSeparateXYZ')
    mix=nodes.new('ShaderNodeMixRGB')
    coord.location=(-990,-160);second.location=(-650,-160);split.location=(-650,-450);mix.location=(-240,310)
    link(coord.outputs['Vector'],second.inputs['Vector']);link(coord.outputs['Vector'],split.inputs[0])
    link(split.outputs['Z'],mix.inputs[0]);link(tex.outputs['Color'],mix.inputs[1])
    link(second.outputs['Color'],mix.inputs[2]);link(mix.outputs[0],p.inputs['Base Color'])
    p.inputs['Roughness'].default_value=.37
    p.inputs['Metallic'].default_value=.10
    return m
mats=[material(s) for s in ['lake','river']]
def sculpt(f,index):
    pts=[];uv=[];faces=[];info=[];groups={}
    x0=f.sections[0][0];size=max(p[0] for p in f.tail)-x0
    cy=sum(f.sections[-2][1:])/2
    def vert(x,y,z,tag='Flank',flex=0,source=None):
        i=len(pts);pts.append((.5-(x-x0)/size,z,(cy-y)/size))
        a,b=source if source else (x,y)
        uv.append((a/1280,1-b/720));info.append((x,y,z,tag,flex))
        groups.setdefault(tag,[]).append(i)
        return i
    def section(x):
        a,b=next(((a,b) for a,b in zip(f.sections,f.sections[1:]) if a[0]<=x<=b[0]),f.sections[-2:])
        t=clamp((x-a[0])/(b[0]-a[0]))
        return a[1]*(1-t)+b[1]*t,a[2]*(1-t)+b[2]*t
    def width(x):
        u=(x-x0)/size
        a,b=section(x)
        return f.width*(.14+.86*max(0,sin(pi*min(.983,u*1.09)))**.66)*(.94+.06*cos(u*5))
    def flank(x,y):
        a,b=section(x);return width(x)*sqrt(max(0,1-((2*y-b-a)/(b-a))**2))
    # Cross-sections round the flanks into a continuous volume. Add extra
    # stations through the orbit, operculum, jaw hinge and peduncle.
    ex,ey,er=f.eye
    rings=sorted(set([x for x,a,b in f.sections]+[ex+er*t for t in (-1,-.5,0,.5,1)]+[f.cheek-9,f.cheek,f.cheek+7]+[(a[0]+b[0])*.5 for a,b in zip(f.sections,f.sections[1:])]))
    sides=16
    for i,x in enumerate(rings):
        a,b=section(x)
        for j in range(sides):
            theta=j*tau/sides
            y=.5*(a+b)-.5*(b-a)*cos(theta)
            z=width(x)*sin(theta)
            if i==0:z*=.35
            z*=1+.065*exp(-((x-f.cheek)/7)**2)
            v=vert(x,y,z)
            if i:
                v1=i*sides+(j+1)%sides
                faces.append([v-sides,v1-sides,v1,v])
    top=(len(rings)-1)*sides
    faces.extend([list(reversed(range(sides))),[top+j for j in range(sides)]])
    # Corneal caps follow each local cheek surface and use the original iris.
    for sign in [-1,1]:
        center=vert(ex,ey,sign*(flank(ex,ey)+.010),'Eye')
        for n in range(1,4):
            r=n/3
            for j in range(12):
                x=ex+er*r*cos(j*tau/12);y=ey+er*r*sin(j*tau/12)
                vert(x,y,sign*(flank(x,y)+.012*(1-r*r)-.001),'Eye')
            for j in range(12):
                v=center+1+(n-1)*12+j;w=center+1+(n-1)*12+(j+1)%12
                tri=[center,v,w] if n==1 else [v-12,v,w,w-12]
                faces.append(tri if sign<0 else tri[::-1])
    def fan(poly,tag,side=0):
        x1,y1=poly[0];x2,y2=poly[-1]
        # A ray can flex along its length and independently of each neighbour.
        for i,(x,y) in enumerate(poly):
            t=i/(len(poly)-1)
            root=t if tag=='Dorsal' else .5+(t-.5)*.54
            bx=x1+(x2-x1)*root;by=y1+(y2-y1)*root
            if tag=='Dorsal':
                bx=min(x,max(q[0] for q in poly)-10)
                by=section(bx)[0]+10
            if tag=='Caudal':bx=x1-6
            for k in range(4):
                s=k/3;u=bx+(x-bx)*s;v=by+(y-by)*s
                z=.0025*sin(i*2.1)*s
                if side:
                    base=flank(bx,by)*.93
                    z=side*(base+s*(.09 if tag=='Pectoral' else .045)+.012*sin(s*pi))
                q=vert(u,v,z,tag,s)
                if i and k:faces.append([q-5,q-1,q,q-4])
    fan(f.tail,'Caudal')
    for fin in f.dorsals:fan(fin,'Dorsal')
    fan(f.anal,'Anal')
    for side in (-1,1):
        fan(f.pectoral,'Pectoral',side);fan(f.pelvic,'Pelvic',side)
    # Sturgeon have five rows of scutes. Break the dorsal silhouette and
    # carry a pair of projecting rows down the sides.
    if index==6:
        for x in range(156,453,24):
            a,b=section(x)
            for side in (-1,0,1):
                y=(a+b)*.5 if side else a
                z=side*width(x)
                ids=[vert(x-7,y+3,z*.94,'Scutes'),vert(x+8,y+4,z*.94,'Scutes'),
                     vert(x,y-8 if not side else y,z+side*.009,'Scutes',source=(x,y+1)),
                     vert(x,y+5 if not side else y-6,z*.96+.007,'Scutes')]
                for face in [[0,1,2],[2,1,3],[0,2,3]]:faces.append([ids[j] for j in face])
    if index in (6,7):
        for n in range(4):
            x=(46+n*10) if index==6 else (666+(n%2)*14)
            y=section(x)[1]-5;z=(n-1.5)*.007
            for k in range(6):
                t=k/5
                for s in (-1,1):
                    q=vert(x+t*6+s*(1.4-t),y+t*(38 if index==6 else 26),z*(1+t),'Barbels',t,source=(x,y-2))
                if k:faces.append([q-3,q-2,q,q-1])
    mesh=bpy.data.meshes.new(f.name+' | skin')
    mesh.from_pydata(pts,[],faces);mesh.update()
    uvs=mesh.uv_layers.new(name='Higgsfield')
    for loop in mesh.loops:uvs.data[loop.index].uv=uv[loop.vertex_index]
    under=mesh.attributes.new('UnderFin','FLOAT_VECTOR','POINT')
    xs,ys=zip(*f.pectoral)
    for j,(x,y,z,part,t) in enumerate(info):
        # Mirror a patch of the adjacent flank. Only the two bass, perch,
        # bluegill and walleye have large pectorals lying against the body.
        mask=0
        if part=='Flank' and index in (0,1,2,3,5):
            dx=min(x-min(xs),max(xs)-x);dy=min(y-min(ys),max(ys)-y)
            mask=fade(-12,3,dx)*fade(-15,0,dy)
        u=2*max(xs)+9-x
        under.data[j].vector=(max(0,min(1,u/1280)),1-(y-9)/720,mask)
    for p in mesh.polygons:p.use_smooth=True
    obj=bpy.data.objects.new(f.name,mesh);scene.collection.objects.link(obj)
    mesh.materials.append(mats[f.sheet])
    obj.location=((index%2-.5)*1.18,0,(1.5-index//2)*.64)
    for name,ids in groups.items():obj.vertex_groups.new(name=name).add(ids,1.,'REPLACE')
    obj['adult_length_m']=f.length;obj['swim_hz']=f.hz
    # Articulated centreline. Integrate tangent angles from the shoulder to
    # shorten the projected tail on a beat while preserving real arc length.
    def wave(u,phase):
        return (.04+.56*fade(.20,1.,u))*sin(phase-5.4*u)
    def pose(phase):
        path={}
        for x in sorted(set(p[0] for p in info)):
            u=(x-x0)/size;dx=dz=0
            for j in range(18):
                s=.25+(u-.25)*(j+.5)/18;theta=wave(s,phase)
                dz+=sin(theta)*(u-.25)/18;dx+=(1-cos(theta))*(u-.25)/18
            path[x]=(dx,dz,wave(u,phase))
        result=[]
        for (px,py,pz),(x,y,z,part,t) in zip(pts,info):
            u=(x-x0)/size
            dx,dz,theta=path[x]
            side=1 if z>0 else -1
            a,b=section(x)
            jaw=fade(.18,.015,u)*fade(.42,.80,(y-a)/(b-a)) if part=='Flank' else 0
            gill=exp(-((x-f.cheek)/19)**2)*fade(.015,.045,abs(z))
            breath=.5+.5*cos(phase+.55)
            pz-=.013*jaw*breath
            py+=side*gill*.0065*breath
            if part=='Pectoral':
                py+=side*t*.047*sin(2*phase+.52*side)
                pz+=t*.027*cos(2*phase+.52*side)
                px+=t*.015*sin(2*phase-.48)
            if part=='Pelvic':py+=side*t*.017*cos(phase-1.2)
            if part in ('Anal','Dorsal'):
                py+=t*.014*sin(phase-5*u+.7);pz+=t*.005*cos(phase-1.5)
            if part=='Caudal':py+=t*t*.020*sin(phase-5.9)
            if part=='Barbels':py+=.007*t*sin(2*phase+t);px-=.009*t*cos(phase+t)
            result.append((px+dx+py*sin(theta),py*cos(theta)+dz,pz+.003*sin(phase-3*u)))
        return np.array(result)
    # Four additive shape keys carry the first two harmonics of the whole
    # performance. A 24-sample least-squares projection avoids loop drift.
    phases=np.arange(24)*tau/24
    poses=np.array([pose(t) for t in phases])
    avg=poses.mean(axis=0)
    obj.shape_key_add(name='Basis').data.foreach_set('co',avg.astype('f').ravel())
    for j,name in enumerate(['Spine sweep','Tail recoil','Fin stroke','Fin recovery']):
        key=obj.shape_key_add(name=name,from_mix=False);key.slider_min=-1
        phase=phases*(1+j//2)
        delta=np.einsum('i,ijk->jk',np.sin(phase) if j%2==0 else np.cos(phase),poses)/12
        key.data.foreach_set('co',(avg+delta).astype('f').ravel())
        for k,t in enumerate(phase):
            key.value=sin(t) if j%2==0 else cos(t)
            key.keyframe_insert('value',frame=k+1)
        key.value=0 if j%2==0 else 1
        key.keyframe_insert('value',frame=25)
    action=mesh.shape_keys.animation_data.action
    action.name=f.name+' | swim, breathe and steer'
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    curve.modifiers.new('CYCLES')
                    for point in curve.keyframe_points:point.interpolation='LINEAR'
    return obj
objects=[sculpt(f,i) for i,f in enumerate(fish)]
# Sample the evaluated Blender actions, including curved surface normals.
def evaluate(obj):
    mesh=obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    arrays=[]
    for field in ('co','normal'):
        a=np.empty(len(mesh.vertices)*3,'f');mesh.vertices.foreach_get(field,a)
        a=a.reshape(-1,3);arrays.append(a[:,[0,2,1]]*[1,1,-1])
    return np.hstack(arrays)
samples=[]
for frame in range(1,26):
    scene.frame_set(frame);bpy.context.view_layer.update()
    samples.append([evaluate(obj) for obj in objects])
data=bytearray();meta=[]
for i,obj in enumerate(objects):
    frames=np.array([p[i] for p in samples])
    assert np.max(np.abs(frames[0]-frames[-1]))<1e-5
    frames=frames[:-1]
    base=frames.mean(axis=0);mesh=obj.data
    uv=np.zeros((len(base),2))
    for loop in mesh.loops:uv[loop.vertex_index]=mesh.uv_layers.active.data[loop.index].uv[:]
    attrs=[base,uv]
    for harmonic in (1,2):
        phases=np.arange(24)*tau*harmonic/24
        for weight in (np.sin(phases),np.cos(phases)):
            attrs.append(np.einsum('i,ijk->jk',weight,frames)/12)
    blob=np.hstack(attrs).astype('<f4')
    # The second normal harmonic is omitted to fit the attribute budget.
    for j,sample in enumerate(mesh.attributes['UnderFin'].data):
        blob[j,29:32]=sample.vector[:]
    mesh.calc_loop_triangles()
    indices=np.array([t.vertices[:] for t in mesh.loop_triangles],dtype='<u2')
    assert np.isfinite(blob).all() and len(base)<65536
    tail=np.ptp(frames[:,base[:,0]<-.45,2],axis=0).max()
    assert tail>.06
    meta.append(dict(name=obj.name,sheet=fish[i].sheet,hz=fish[i].hz,vertices=len(base),indices=indices.size,offset=len(data),tailTravel=round(float(tail),4)))
    data.extend(blob.tobytes());data.extend(indices.tobytes())
    while len(data)%4:data.append(0)
    print('Swim cache',meta[-1])
    # Convert the one-second authoring loop to each species' actual cadence.
    action=mesh.shape_keys.animation_data.action
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for point in curve.keyframe_points:
                        point.co.x=1+(point.co.x-1)*scene.render.fps/(24*fish[i].hz)
                    curve.update()
(out/'swim.bin').write_bytes(data)
(out/'swim.json').write_text(json.dumps(meta,indent=2)+'\n')
scene.frame_set(1)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active;space.shading.type='SOLID';space.shading.color_type='TEXTURE'
        space.overlay.show_overlays=False
        space.region_3d.view_rotation=(.707107,.707107,0,0)
        space.region_3d.view_distance=3.1;space.region_3d.view_perspective='ORTHO'
bpy.ops.wm.save_as_mainfile(filepath=str((out/'Belle-Isle-Fish.blend').resolve()),compress=True)
