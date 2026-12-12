"""Blender 5.2, background, --factory-startup --disable-autoexec.
Run with --python-exit-code 1 --python scripts/refine-vehicle-panels.py -- originals/
Originals contains silver-cadillac.glb, hydraulics-cadillac.glb, chrysler.json
and cadillacAccessParts.json from the unmodified Detroit Live Earth checkout.
"""
import base64, gzip, hashlib, json, struct, sys
from pathlib import Path
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

game = Path(__file__).resolve().parents[1]
source = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
out = game / 'public/belle/vehicles'
src = game / 'src/belle'
report = {}
# Cross sections in metres (height, half-width), measured on the outer skins.
# One continuous guide per side preserves the crown through each shut line.
sections = {
    'Fleetwood': [(.26,.892),(.34,.924),(.42,.950),(.53,.975),(.645,.984),
                  (.725,.981),(.79,.972),(.84,.957),(.905,.924),(.96,.889),(1.02,.872)],
    '300C': [(.25,.833),(.32,.854),(.42,.877),(.50,.891),(.60,.900),(.69,.902),
             (.81,.899),(.932,.893),(.956,.892),(.989,.889),(1.036,.855),(1.09,.798)]
}

def guide(name):
    rows=sections[name]
    stations=[-2.6,-1.65,-1,0,1,1.65,2.6]
    n=len(rows)
    verts=[(x,y,z) for z in stations for y,x in rows]
    faces=[(i,i+1,i+n+1,i+n) for i in range(len(verts)-n) if i%n<n-1]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    if bm.faces[0].normal.x<0: bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
    layer=bm.edges.layers.float.new('crease_edge')
    for edge in bm.edges:
        a,b=edge.verts
        if edge.is_boundary:edge[layer]=1
        elif abs(a.co.y-b.co.y)<1e-5 and abs(a.co.y-(.956 if name=='300C' else .79))<.001:
            edge[layer]=.32
        assert len(edge.link_faces)<=2
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:p.use_smooth=True
    ob=bpy.data.objects.new(name+' continuous reflection guide',mesh)
    bpy.context.collection.objects.link(ob)
    sub=ob.modifiers.new('Shoulder and sill control','SUBSURF')
    sub.levels=sub.render_levels=3
    mod=ob.modifiers.new('Area and angle','WEIGHTED_NORMAL')
    mod.mode='FACE_AREA_WITH_ANGLE'
    mod.keep_sharp=True
    mod.weight=25
    bpy.context.view_layer.update()
    obj=ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me=obj.to_mesh()
    me.calc_loop_triangles()
    pts=[v.co.copy() for v in me.vertices]
    triangles=[tuple(t.vertices) for t in me.loop_triangles]
    normals=[tuple(me.corner_normals[i].vector.copy() for i in t.loops) for t in me.loop_triangles]
    tree=BVHTree.FromPolygons(pts,triangles,all_triangles=True)
    obj.to_mesh_clear()
    def fit(y,z):
        pt,_,i,_=tree.ray_cast(Vector((1.4,y,z)),Vector((-1,0,0)))
        if i is None:return None
        return pt.x,barycentric_transform(pt,*(pts[j] for j in triangles[i]),*normals[i]).normalized()
    return fit

def smooth(lo,hi,x):
    f=min(1.,max(0.,(x-lo)/(hi-lo)))
    return f*f*(3-2*f)

def polish(P,N,F,label,kind,shift=(0,0,0)):
    # On decimated meshes, small return lips can dominate an averaged vertex
    # normal. Classify by the broadest incident face, never across a cut.
    xyz=P.astype('float64')+shift
    face=np.cross(xyz[F[:,1]]-xyz[F[:,0]],xyz[F[:,2]]-xyz[F[:,0]])
    size=np.linalg.norm(face,axis=1)
    biggest=np.zeros(len(P))
    support=np.zeros((len(P),3))
    for tri,vec,area in zip(F,face,size):
        if area<1e-10:continue
        for i in tri:
            if area>biggest[i]:
                biggest[i]=area
                support[i]=vec/area
    before=N.copy()
    is300=kind=='300C'
    fit=guides[kind]
    changed=0
    for i,(x,y,z) in enumerate(xyz):
        x,y,z=float(x),float(y),float(z)
        if 'hydraulics' in label:
            z+=.252
            y-=.015
        sx=1 if x>=0 else -1
        a=abs(x)
        nx,ny,nz=N[i].tolist()
        fx,fy,fz=support[i]
        # Keep wheel-arch rollovers, end caps, glass, and panel returns.
        if a>.795 and .30<y<(1.036 if is300 else .96) and abs(z)<2.56:
            res=fit(y,z)
            if res:
                w,nn=res
                front=1.015 if is300 else 1.14
                rear=1.015 if is300 else .83
                outside=max(0,z-front,-z-rear)
                strength=1-smooth(.01,.42,outside)*.87
                if is300 and z<-.78 and y<.79:strength*=1-smooth(.87,1.13,-z)
                # Preserve the original winding convention on double-sided surfaces.
                if nx*sx>.38 and abs(fx)>.54 and abs(fz)<.70 and abs(a-w)<.035:
                    t=strength*(1-smooth(.018,.035,abs(a-w)))
                    q=Vector((sx*nn.x,nn.y,nn.z))
                    N[i]=Vector(N[i]).lerp(q,t).normalized()
                    if t>.8 and .39<y<.92 and abs(a-w)<.008 and abs(fz)<.1:
                        # Do not move fitted seam loops, handles or aperture edges.
                        if abs(z)>.11 and ((is300 and -.81<z<.86 and abs(z+.23)>.09) or (not is300 and -.7<z<.97)):
                            P[i,0]+=sx*max(-.0015,min(.0015,w-a))*.55
                    changed+=1
        # Restrict the broad hood crown to the flats inside the raised edge.
        if 1.09<z<(2.27 if is300 else 2.65) and y>.79 and ny>.91 and abs(fy)>.90:
            t=(1-smooth(.48,.72,a))*smooth(1.09,1.28,z)*(1-smooth(2.03 if is300 else 2.43,2.27 if is300 else 2.65,z))
            if t>0:
                q=Vector((x*(.14 if is300 else .065),1,(.105+.095*(z-1.45)) if is300 else .035)).normalized()
                N[i]=Vector(N[i]).lerp(q,.82*t).normalized()
    assert np.all(np.isfinite(N))
    report[label]=dict(changed=int(np.sum(np.linalg.norm(N-before,axis=1)>.001)),side=changed,
                       triangles=len(F),degenerate=int(sum(size<1e-10)),
                       max_shift_mm=round(float(np.max(np.linalg.norm(P+np.array(shift)-xyz,axis=1))*1000),4))

guides={n:guide(n) for n in sections}

def reveals(pieces,model):
    # Project narrow dark reveals onto the outer skin, sampling both lips of
    # each gap so that a ray entering a door jamb cannot reach the opposite skin.
    points,faces=[],[]
    for p,f in pieces:
        faces.extend((f.astype(int)+len(points)).tolist())
        points.extend(p.tolist())
    skin=BVHTree.FromPolygons(points,faces,all_triangles=True)
    crest=model=='300C'
    dz,dy=(-.252,.015) if model=='hydraulics' else (0.,0.)
    outp,outn,outf=[],[],[]
    def strip(samples,axis,side):
        last=None
        for a,b in samples:
            if axis==0:
                p=Vector((side*1.2,a+dy,b+dz))
                n=Vector((side,0,0))
                tangent=Vector((0,0,1))
            else:
                p=Vector((side*b,1.48,a+dz))
                n=Vector((0,1,0))
                tangent=Vector((1,0,0))
            hits=[]
            for delta in (0,-.009,.009,-.016,.016):
                hit=skin.ray_cast(p+delta*tangent,-n)[0]
                if hit is not None:hits.append(hit.dot(n))
            if not hits or max(hits)<.78:
                last=None
                continue
            center=p+(max(hits)+.0024-p.dot(n))*n
            idx=len(outp)
            for t in (-1,1):
                outp.append(tuple(center+t*.0033*tangent))
                outn.append(tuple(n))
            if last is not None:outf.extend([(last,last+1,idx),(idx,idx+1,last+1)])
            last=idx
    for side in (-1,1):
        if crest:
            front=[(.32,.976),(.435,.992),(.6,1.),(.74,.998),(.85,.991),(.95,.964),(1.035,.89)]
            post=[(.32,-.232),(.62,-.228),(.90,-.232),(1.05,-.255)]
            rear=[(.32,-1.02),(.48,-1.036),(.59,-1.073),(.71,-1.138),(.774,-1.206),(.82,-1.287),(.86,-1.339),(1.07,-1.343)]
            hood=[(1.07,.751),(1.65,.751),(2.12,.747),(2.25,.74)]
        else:
            front=[(.36,1.093),(.49,1.119),(.60,1.129),(.74,1.117),(.87,1.078),(.958,1.018)]
            post=[(.36,-.047),(.59,-.032),(.76,-.036),(.88,-.046),(.97,-.092)]
            rear=[(.36,-.83),(.495,-.88),(.57,-.934),(.616,-1.015),(.628,-1.105),(.655,-1.13),(.8,-1.118),(.95,-1.102)]
            hood=[(1.23,.827),(1.54,.768),(1.88,.705),(2.24,.632),(2.57,.534),(2.711,.49)]
        for line in (front,post,rear,hood):
            heights,offsets=zip(*line)
            samples=np.linspace(heights[0],heights[-1],20)
            strip(zip(samples,np.interp(samples,heights,offsets)),int(line is hood),side)
    return np.array(outp,'<f4'),np.array(outn,'<f4'),np.array(outf,'<u2')

def add_reveals(doc,binary,pieces,model):
    p,n,f=reveals(pieces,model)
    def store(data,position=False):
        binary.extend(b'\0'*(-len(binary)%4))
        view=dict(buffer=0,byteOffset=len(binary),byteLength=data.nbytes)
        binary.extend(data.tobytes())
        i=len(doc['bufferViews'])
        doc['bufferViews'].append(view)
        integer=data.dtype.kind=='u'
        entry=dict(bufferView=i,componentType=5123 if integer else 5126,
                   type='SCALAR' if integer else 'VEC3',count=data.size if integer else len(data))
        if position:entry.update(min=data.min(axis=0).tolist(),max=data.max(axis=0).tolist())
        doc['accessors'].append(entry)
        return len(doc['accessors'])-1
    primitive=dict(attributes=dict(POSITION=store(p,True),NORMAL=store(n)),indices=store(f),material=len(doc['materials']))
    doc['materials'].append(dict(name='Panel reveal',doubleSided=True,pbrMetallicRoughness=dict(
        baseColorFactor=[.014,.013,.013,1.],metallicFactor=0,roughnessFactor=.85)))
    parent=next(node for node in doc['nodes'] if node['name']==('SprungBody' if model=='silver' else 'ChassisGeometry'))
    parent.setdefault('children',[]).append(len(doc['nodes']))
    doc['nodes'].append(dict(name='PanelReveals',mesh=len(doc['meshes'])))
    doc['meshes'].append(dict(name='PanelReveals',primitives=[primitive]))
    doc['buffers'][0]['byteLength']=len(binary)
    binary.extend(b'\0'*(-len(binary)%4))
    report[model+' reveals']=len(f)

def restore_fender_paint(doc,binary,view):
    # The red source assigned several pieces of the quarter panels to chrome.
    # Transfer only faces with all three corners already in the paint mesh.
    body=next(n for n in doc['nodes'] if n['name']=='Cadillac_Body')
    parts={doc['materials'][p['material']]['name']:p for p in doc['meshes'][body['mesh']]['primitives']}
    paint,chrome=parts['Cadillac_WinePaint'],parts['Cadillac_Chrome']
    positions=view(paint['attributes']['POSITION'])
    trim=view(chrome['attributes']['POSITION'])
    vertices={tuple(p):i for i,p in enumerate(positions)}
    remap=np.array([vertices.get(tuple(p),-1) for p in trim])
    x,y,z=trim.T
    fender=(np.abs(x)>.94)&(y>.65)&(y<.72)&(((z>.87)&(z<1.2))|((z< -1.82)&(z> -2.81)))
    faces=view(chrome['indices'])
    mask=np.all((fender&(remap>=0))[faces],axis=1)
    restored=remap[faces[mask]]
    report['hydraulics fender paint faces']=len(restored)
    assert len(restored)==32, 'Unexpected Fleetwood quarter panel topology'
    painted=view(paint['indices'])
    result=np.concatenate((painted,restored.astype(painted.dtype)))
    kept=faces[~mask]
    faces[:len(kept)]=kept
    doc['accessors'][chrome['indices']]['count']=kept.size
    # Append to a copy so existing accessor views remain valid.
    packed=bytearray(binary)
    packed.extend(b'\0'*(-len(packed)%4))
    doc['accessors'][paint['indices']].update(count=result.size,bufferView=len(doc['bufferViews']))
    doc['bufferViews'].append(dict(buffer=0,byteOffset=len(packed),byteLength=result.nbytes))
    packed.extend(result.tobytes())
    return packed

for name,slot in [('silver',0),('hydraulics',8)]:
    file=name+'-cadillac.glb'
    glb=(source/file).read_bytes()
    length=struct.unpack_from('<I',glb,12)[0]
    doc=json.loads(glb[20:20+length])
    binary=bytearray(glb[28+length:])
    def view(i):
        a=doc['accessors'][i]
        b=doc['bufferViews'][a['bufferView']]
        assert 'byteStride' not in b
        return np.frombuffer(binary,{5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']],
                             a['count']*(3 if a['type']=='VEC3' else 1),b.get('byteOffset',0)+a.get('byteOffset',0)).reshape((-1,3))
    if name=='hydraulics':
        binary=restore_fender_paint(doc,binary,view)
    pieces=[]
    for node in doc['nodes']:
        if 'mesh' not in node:continue
        for p in doc['meshes'][node['mesh']]['primitives']:
            if p.get('material')!=slot:continue
            pos=view(p['attributes']['POSITION'])
            polish(pos,view(p['attributes']['NORMAL']),view(p['indices']),name+' '+node['name'],'Fleetwood',node.get('translation',[0]*3))
            a=doc['accessors'][p['attributes']['POSITION']]
            a.update(min=pos.min(axis=0).tolist(),max=pos.max(axis=0).tolist())
            pieces.append((pos+node.get('translation',[0]*3),view(p['indices']).copy()))
    # Accessors above point into the source buffer. Append to a fresh copy.
    binary=bytearray(binary)
    add_reveals(doc,binary,pieces,name)
    mat=doc['materials'][slot]
    mat['pbrMetallicRoughness']['roughnessFactor']=.31 if name=='silver' else .285
    mat.setdefault('extensions',{})['KHR_materials_clearcoat']={'clearcoatFactor':.44,'clearcoatRoughnessFactor':.205}
    if 'KHR_materials_clearcoat' not in doc.setdefault('extensionsUsed',[]):doc['extensionsUsed'].append('KHR_materials_clearcoat')
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    blob=struct.pack('<4sIII4s',b'glTF',2,len(header)+len(binary)+28,len(header),b'JSON')+header+struct.pack('<I4s',len(binary),b'BIN\0')+binary
    (out/file).write_bytes(blob)
    if name=='silver':
        raw=(source/'cadillacAccessParts.json').read_text()
        old=hashlib.sha256(glb).hexdigest()
        assert old in raw
        (src/'cadillacAccessParts.json').write_bytes(raw.replace(old,hashlib.sha256(blob).hexdigest()).encode())
def unpack(data,dtype):return np.frombuffer(gzip.decompress(base64.b64decode(data)),dtype=dtype).copy()
def pack(a):return base64.b64encode(gzip.compress(a.tobytes(),mtime=0)).decode()
def brightwork(a,f):
    # One rounded mesh-grille insert inside the existing surround. The grille
    # pattern is filtered in the paint shader, without hundreds of thin bars.
    import math
    rows=[]
    faces=[]
    def ring(width,height,depth,role):
        first=len(rows)
        for j in range(48):
            angle=j*math.tau/48
            def curve(t):return math.copysign(abs(t)**.34,t)
            y=height*curve(math.sin(angle))
            x=width*curve(math.cos(angle))*(1+.24*y)
            rows.append((x,.679+y,depth,0,0,1,role,0,0))
        return first
    inner=ring(.390,.169,2.534,14)
    rows.append((0,.679,2.534,0,0,1,14,0,0))
    for i in range(48):faces.append((48,i,(i+1)%48))
    inner=ring(.390,.169,2.535,15)
    outer=ring(.416,.194,2.531,15)
    for i in range(48):
        j=(i+1)%48
        faces.extend(((inner+i,inner+j,outer+i),(inner+j,outer+j,outer+i)))
    # Machined center caps and lug recesses turn with the existing spokes.
    for s in (-1,1):
        for axle in (1.655,-1.528):
            for j in range(6):
                theta=math.tau*j/5
                y=.389+(.044*math.sin(theta) if j else 0.)
                z=axle+(.044*math.cos(theta) if j else 0.)
                x=s*(.965 if j else .963)
                radius=.008 if j else .064
                base=len(rows)
                role=16 if j else 8
                rows.append((x,y,z,s,0,0,role,0,0))
                n=8 if j else 24
                for i in range(n):
                    angle=math.tau*i/n
                    rows.append((x,y+radius*math.cos(angle),z+radius*math.sin(angle),s,0,0,role,0,0))
                    faces.append((base,base+1+i,base+1+(i+1)%n))
    return np.vstack((a,np.array(rows,'<f4'))),np.vstack((f,np.array(faces,'<u4')+len(a)))

def player_parts(a,faces):
    # Find connected components before splitting. A rectangular shader mask
    # used to take a bite out of the windshield, rear window and A pillar.
    neighbor=[set() for _ in a]
    for tri in faces:
        for i in tri:neighbor[i].update(tri)
    seen=set()
    part=np.zeros(len(a),dtype=np.uint8)
    for i in range(len(a)):
        if i in seen:continue
        todo=[i]
        ids=[]
        while todo:
            j=todo.pop()
            if j in seen:continue
            seen.add(j)
            ids.append(j)
            todo.extend(neighbor[j]-seen)
        xyz=a[ids,:3]
        x,y,z=xyz.min(axis=0)
        end=xyz[:,2].max()
        door=x>.5 and y>.28 and z>-.37 and -.18<end<1.02
        glass=a[i,6]==2 and y>1.
        part[ids]=int(door)+2*int(glass)
    labels=part[faces[:,0]]
    assert np.all(part[faces]==labels[:,None])
    def ranges(i):
        changes=np.flatnonzero(np.diff(np.r_[False,labels==i,False])).reshape((-1,2))
        return [[int(3*j),int(3*(k-j))] for j,k in changes]
    return [ranges(i) for i in range(4)]
data=json.loads((source/'chrysler.json').read_text())
for lod,(v,f) in enumerate(data['levels']):
    A=unpack(v,'<f4').reshape((-1,9))
    F=unpack(f,'<u4').reshape((-1,3))
    mask=A[:,6]==1
    indices=np.flatnonzero(mask)
    remap=np.full(len(A),-1)
    remap[indices]=np.arange(len(indices))
    paint=A[mask]
    polish(paint[:,:3],paint[:,3:6],remap[F[np.all(mask[F],axis=1)]],'Chrysler LOD '+str(lod),'300C')
    A[mask]=paint
    if lod==0:
        pts,normals,tri=reveals([(A[:,:3],F[np.all(mask[F],axis=1)])],'300C')
        extra=np.zeros((len(pts),9),dtype='<f4')
        extra[:,:3]=pts
        extra[:,3:6]=normals
        # New role 13 is dark trim, independent of the wheel and lamps.
        extra[:,6]=13
        F=np.vstack((F,tri.astype('<u4')+len(A)))
        A=np.vstack((A,extra))
        A,F=brightwork(A,F)
        data['levels'][lod][1]=pack(F)
        data['playerParts']=player_parts(A,F)
        report['300C reveals']=len(tri)
    data['levels'][lod][0]=pack(A)
(src/'loadingShots/chrysler.json').write_text(json.dumps(data,separators=(',',':')))
print(json.dumps(report,indent=2))
(source.parent/'review/panels.json').write_text(json.dumps(report,indent=2))
