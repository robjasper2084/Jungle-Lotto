"""Export the additional original scene 01 geometry and motion for Three.js.
blender -b --factory-startup --disable-autoexec --python-exit-code 1 SCENE.blend -P film.py -- src/belle/jeffersonDistrict.json WORK
"""
import bpy, json, math, sys
import numpy as np
from mathutils import Matrix, Vector, Euler, Quaternion
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from film_images import IMAGES

index,work=sys.argv[sys.argv.index('--')+1:]
dest=Path(work); dest.mkdir(parents=True,exist_ok=True)
district=json.loads(Path(index).read_text())
skip={rec['id'] for rec in district['records']}
props={name for name,_ in district['props']}
s=bpy.context.scene
assert s.name.startswith('01 ') and s.frame_end==864 and s.render.fps==24
s.frame_set(1)
dg=bpy.context.evaluated_depsgraph_get()
meshes=[];nodes=[];materials=[];lights=[];cameras=[]
seen={};motion={};mids={};stats={}
out=(dest/'mesh.bin').open('wb')
def rounded(x):
 n=round(float(x),7)
 return int(n) if n==int(n) else n
def vec(v):return [rounded(x) for x in v]
def field(items,key,width,dt='f'):
 a=np.empty(len(items)*width,dtype=dt)
 items.foreach_get(key,a)
 return a.reshape(-1,width)
def curves(o):
 return o.animation_data.action.fcurves if o.animation_data and o.animation_data.action else []
def times(fc):
 return sorted({int(p.co.x) for c in fc for p in c.keyframe_points})
def mid(m):
 if m in mids:return mids[m]
 i=len(materials);mids[m]=i
 assert i<256
 shader=m.node_tree if m and m.use_nodes else None
 ns=shader.nodes if shader else []
 p=next((n for n in ns if n.type=='BSDF_PRINCIPLED'),None)
 info=dict(name=m.name if m else 'Unpainted',rgb=vec(m.diffuse_color[:3]) if m else [1,1,1],rough=.65,metal=0,alpha=1,emission=[0,0,0])
 if p:
  v=p.inputs;base=v['Base Color']
  info.update(rough=rounded(v['Roughness'].default_value),metal=rounded(v['Metallic'].default_value),alpha=rounded(v['Alpha'].default_value))
  if not base.is_linked:info['rgb']=vec(base.default_value[:3])
  elif base.links[0].from_node.type in ('TEX_IMAGE','VERTEX_COLOR','MIX'):info['rgb']=[1,1,1]
  emit=v['Emission Color']
  rgb=[1,1,1] if emit.is_linked else emit.default_value[:3]
  strength=v['Emission Strength'].default_value
  f=next((c for c in curves(shader) if 'Principled BSDF' in c.data_path),None)
  if f:
   info['pulse']=[vec(a.co) for a in f.keyframe_points]
   if f.keyframe_points[0].interpolation=='CONSTANT':info['step']=True
   strength=1
  info['emission']=vec(q*strength for q in rgb)
 for t in ns:
  if t.type!='TEX_IMAGE' or not t.image:continue
  name=IMAGES.get(t.image.name)
  if not name or name=='barkNormal':continue
  info['map']=name
  if t.projection=='BOX':
   scale=next(a for a in ns if a.type=='VECT_MATH' and a.operation=='SCALE')
   info['box']=rounded(scale.inputs['Scale'].default_value)
  break
 materials.append(info)
 return i

def key(t,m):
 pos,quat,scale=m.decompose()
 return [int(t),*vec(pos),*vec((quat.x,quat.y,quat.z,quat.w)),*vec(scale)]
def track(o):
 if o in motion:return motion[o]
 fc=curves(o)
 data=dict(keys=[key(1,o.matrix_local)])
 motion[o]=data
 if not fc:return data
 if o.name.startswith('Spin'):
  f=next(c for c in fc if c.data_path=='rotation_euler' and c.array_index==0)
  data['spin']=[vec(p.co)for p in f.keyframe_points]
  return data
 ts=times(fc)
 if any(any(m.type=='CYCLES'for m in c.modifiers) for c in fc):
  data['cycle']=ts[-1]-ts[0]
 if any(c.keyframe_points[0].interpolation=='BEZIER'for c in fc):
  ts=sorted(set(ts)|set(range(ts[0],ts[-1],3 if o.name.startswith(('Ring-billed','Gull')) else 6)))
 if o.type=='CAMERA':ts=list(range(ts[0],ts[-1]+1))
 vals=dict(location=o.location.copy(),rotation_quaternion=o.rotation_quaternion.copy(),rotation_euler=o.rotation_euler.copy(),scale=o.scale.copy())
 keys=[]
 for frame in ts:
  for c in fc:vals[c.data_path][c.array_index]=c.evaluate(frame)
  rot=vals['rotation_quaternion'].normalized() if o.rotation_mode=='QUATERNION' else vals['rotation_euler']
  mat=Matrix.LocRotScale(vals['location'],rot,vals['scale'])
  if o.parent:mat=o.matrix_parent_inverse@mat
  keys.append(key(frame,mat))
 data['keys']=keys
 return data

def weld(v,ix):
 # Weld only identical records, including UVs and corner normals.
 records=v.view('V'+str(v.dtype.itemsize)).ravel()
 _,first,inv=np.unique(records,return_index=True,return_inverse=True)
 if len(first)*10>=len(v)*9:return v,ix
 order=np.argsort(first)
 remap=np.empty(len(order),dtype='i')
 remap[order]=np.arange(len(order))
 compact=v[first[order]]
 translated=remap[inv.ravel()][ix]
 assert np.array_equal(compact[translated].view('u1'),v[ix].view('u1'))
 return compact,translated

def write_mesh(v,idx,g):
 if g in (5,8,10,11,13,15,16):v,idx=weld(v,idx)
 n=len(v)
 assert n and len(idx) and idx.max()<n
 idx=idx.astype('<u4' if n>65535 else '<u2')
 out.write(v.tobytes());out.write(idx.tobytes())
 i=len(meshes)
 meshes.append(dict(n=n,ni=idx.size,stride=v.dtype.itemsize))
 stats[g]=stats.get(g,0)+len(idx)
 return i

def door_parts(m,loops,v,ix):
 # Four rigid entrance leaves have eight shape samples each. Fit a rigid
 # transform per sample, retaining the shared hinge spacing and normals.
 k=m.shape_keys
 coords=[field(b.data,'co',3)[loops].astype('d') for b in k.key_blocks]
 p=coords[0]
 moving=np.linalg.norm(coords[-1]-p,axis=1)>.000001
 labels=np.where(moving[ix].any(axis=1),np.searchsorted([-1.1,0,1.1],coords[-1][ix,0].mean(axis=1))+1,0)
 group=np.zeros(len(p),dtype='i')
 group[ix]=labels[:,None]
 assert (group[ix]==group[ix[:,0],None]).all()
 fc=curves(k);frames=times(fc);parts=[]
 for code in range(5):
  mask=group==code
  tri=(np.cumsum(mask)-1)[ix[group[ix[:,0]]==code]]
  mesh=write_mesh(v[mask],tri,5)
  if not code:
   static=mesh
   continue
  a=p[mask];ctr=a.mean(0);keys=[]
  for t in frames:
   b=a+sum((c[mask]-a)*f.evaluate(t) for c,f in zip(coords[1:],fc))
   center=b.mean(0)
   u,sv,vt=np.linalg.svd((a-ctr).T@(b-center))
   rot=vt.T@u.T
   assert np.linalg.det(rot)>.9999
   delta=center-rot@ctr
   error=np.abs(a@rot.T+delta-b).max()
   assert error<.00002,error
   mat=Matrix(rot.tolist()).to_4x4();mat.translation=Vector(delta)
   keys.append(key(t,mat))
  parts.append(dict(mesh=mesh,keys=keys))
 return static,parts

def geometry(o,g):
 mat=tuple(slot.material for slot in o.material_slots)
 token=(o.data,mat)
 if token in seen:return seen[token]
 # Read authored corner normals for smoothing groups. Reuse source data
 # when there are no modifiers. Evaluate Blender text and bevel modifiers.
 use_eval=o.type!='MESH' or bool(o.modifiers)
 obj=o.evaluated_get(dg) if use_eval else o
 m=obj.to_mesh() if use_eval else o.data
 try:
  if not m.polygons:return None,[]
  if not mat:mat=tuple(m.materials) or (None,)
  ids=np.array([mid(mt)for mt in mat],dtype='u1')
  loops=field(m.loops,'vertex_index',1,'i').ravel()
  sizes=field(m.polygons,'loop_total',1,'i').ravel()
  attr=m.color_attributes.active_color
  fmt=[('pos','<f4',3),('normal','i1',3),('mat','u1'),('uv','<i2',2)]
  if attr:fmt.append(('color','u1',4))
  v=np.zeros(len(loops),dtype=fmt)
  xyz=field(m.vertices,'co',3)
  precision=16384 if g in (5,10,11,13,15) or o.type=='FONT' else 4096
  ix=field(m.loop_triangles,'loops',3,'i')
  tri=loops[ix]
  quant=np.rint(xyz*precision)/precision
  def face(v):
   a,b,c=tri.T
   return np.cross(v[b]-v[a],v[c]-v[a])
  raw=face(xyz)
  degenerate=np.sum(raw*raw,axis=1)==0
  # Keep full source precision on thin bevels if snapping reverses or
  # collapses a triangle. Propagate to neighbours sharing that vertex.
  for _ in range(6):
   broken=(~degenerate)&(np.sum(raw*face(quant),axis=1)<=0)
   if not broken.any():break
   ids_to_keep=tri[broken].ravel()
   quant[ids_to_keep]=xyz[ids_to_keep]
  if broken.any():quant=xyz
  v['pos']=quant[loops]
  if m.normals_domain=='FACE':
   normals=np.repeat(field(m.polygons,'normal',3),sizes,axis=0)
  elif m.normals_domain=='POINT':
   normals=field(m.vertices,'normal',3)[loops]
  else:normals=field(m.corner_normals,'vector',3)
  zero=np.linalg.norm(normals,axis=1)<.01
  if zero.any():
   # Degenerate source corners have no defined normal. Prefer the
   # adjacent triangle when it has a direction and a safe unit axis otherwise.
   lengths=np.linalg.norm(raw,axis=1)
   safe=raw/np.maximum(lengths[:,None],1.e-30)
   safe[lengths==0]=[0,0,1]
   fallback=np.zeros_like(normals)
   fallback[ix]=safe[:,None,:]
   normals[zero]=fallback[zero]
  v['normal']=np.rint(normals*127)
  v['mat']=np.repeat(ids[field(m.polygons,'material_index',1,'i').ravel()],sizes)
  if m.uv_layers.active and any('map' in materials[c] and 'box' not in materials[c] for c in ids):
   uv=field(m.uv_layers.active.data,'uv',2)
   if np.max(np.abs(uv))>=16:
    # Repeat a texture over large coordinates without rounding its
    # fractional part. Only non-box UV maps use this attribute.
    bounds=np.cumsum(sizes)-sizes
    midpoints=(np.minimum.reduceat(uv,bounds,axis=0)+np.maximum.reduceat(uv,bounds,axis=0))*.5
    uv-=np.repeat(np.rint(midpoints),sizes,axis=0)
   assert np.max(np.abs(uv))<16,o.name
   v['uv']=np.clip(np.rint(uv*2048),-32768,32767)
  if attr:
   col=field(attr.data,'color',4)
   if attr.domain=='POINT':col=col[loops]
   v['color']=np.rint(np.clip(col,0,1)*255)
  if m.shape_keys and g==5:result=door_parts(m,loops,v,ix)
  else:result=write_mesh(v,ix,g),[]
  seen[token]=result
  return result
 finally:
  if use_eval:obj.to_mesh_clear()

def light(o,idx):
 d=o.data;fc=curves(d)
 info=dict(node=idx,type=d.type,color=vec(d.color),energy=rounded(d.energy))
 if fc:
  vals=[d.energy,*d.color];keys=[]
  for t in times(fc):
   for c in fc:vals[0 if c.data_path=='energy' else c.array_index+1]=c.evaluate(t)
   keys.append([t,*vec(vals)])
  info['keys']=keys
 lights.append(info)

def branch(objects,root=None,group=None):
 local={};candidates=set(objects)
 def emit(o):
  if o in local:return local[o]
  g=group or int(o.users_collection[0].name[:2])
  parent=emit(o.parent) if o.parent and o.parent in candidates else root
  node=dict(group=g,**track(o))
  if parent is not None:node['parent']=parent
  idx=len(nodes);nodes.append(node);local[o]=idx
  if o.type in ('MESH','FONT','CURVE'):
   mesh,parts=geometry(o,g)
   if mesh is not None:node['mesh']=mesh
   for part in parts:nodes.append(dict(group=g,parent=idx,**part))
  elif o.type=='LIGHT':light(o,idx)
  elif o.type=='CAMERA':
   cut=next(m for m in s.timeline_markers if m.camera==o)
   fov=math.degrees(2*math.atan(.5*o.data.sensor_width/o.data.lens*s.render.resolution_y/s.render.resolution_x))
   cameras.append(dict(frame=cut.frame,node=idx,fov=rounded(fov)))
  elif o.instance_collection:
   c=o.instance_collection
   assert c.instance_offset.length<1e-7
   if g==12:node['walker']='woman' if 'Woman' in c.name else 'man'
   else:branch(list(c.objects),idx,g)
  return idx
 last=0
 for o in objects:
  if root is None:
   if o.get('map_id') in skip or o.name in props:continue
   g=int(o.users_collection[0].name[:2])
   if last!=g:
    print('collection',g,'nodes',len(nodes),'material count',len(materials),'triangles',sum(stats.values()),flush=True)
    last=g
  emit(o)
branch(list(s.objects))
out.close()
header=dict(fps=s.render.fps,frames=s.frame_end,meshes=meshes,nodes=nodes,materials=materials,lights=lights,cameras=sorted(cameras,key=lambda v:v['frame']))
(dest/'film.json').write_text(json.dumps(header,separators=(',',':'),ensure_ascii=False,allow_nan=False))
print('RESULT',len(meshes),len(nodes),len(materials),len(lights),len(cameras),sum(stats.values()),stats)
