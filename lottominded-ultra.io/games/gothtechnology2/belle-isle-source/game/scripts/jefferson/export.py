"""Extract the mapped exterior collection in Blender. Never run file scripts.
blender -b --factory-startup --disable-autoexec PATH.blend -P scripts/jefferson/export.py -- sites.json output
"""
import bpy, numpy as np, json, math, os, sys, gzip, struct, hashlib
from collections import defaultdict
from pathlib import Path
args=sys.argv[sys.argv.index('--')+1:]
sites=json.load(open(args[0]))
dest=Path(args[1]);dest.mkdir(exist_ok=True,parents=True)
scene=bpy.context.scene
C=612.26/math.hypot(338.97,612.26)
S=338.97/math.hypot(338.97,612.26)
R=np.array([[C,-S,0],[0,0,1],[-S,-C,0]])
origin=np.array([94.62-S*190,0,161.41-C*190])
keep={'detroit-89989','313128810','313128826','107192915'}
materials=[];entries=[];groups=defaultdict(list);extra=[]
def mat_id(m):
 if m.name not in materials:materials.append(m.name)
 return materials.index(m.name)
def field(items,key,width,dt):
 a=np.empty(len(items)*width,dtype=dt)
 items.foreach_get(key,a)
 return a.reshape(-1,width)
# Extra meshes on the same frontage are fitted to the same ground plane.
def nearest(p):
 def dist(site):
  path=site['points'];d=math.inf
  for (ax,az),(bx,bz) in zip(path,path[1:]+path[:1]):
   u,v=bx-ax,bz-az;dx,dz=p[0]-ax,p[2]-az
   t=max(0,min(1,(dx*u+dz*v)/max(.00001,u*u+v*v)))
   d=min(d,math.hypot(dx-u*t,dz-v*t))
  return d
 site=min(sites.values(),key=dist)
 return site,dist(site)
for o in scene.objects:
 parcel=o.get('map_id')
 sign=o.users_collection and o.users_collection[0].name.startswith('08') and ((o.type=='FONT' and o.location.z<5 and not o.name.startswith(('BELLE ISLE','FREDERICK'))) or o.name.startswith(('River Flight','Armory • wind pennant')))
 station=o.name.startswith('Jefferson filling station')
 if not parcel and not sign and not station:continue
 if parcel in keep:continue
 obj=o.evaluated_get(bpy.context.evaluated_depsgraph_get())
 m=obj.to_mesh()
 try:
  if len(m.polygons)==0:continue
  pos=field(m.vertices,'co',3,'f')
  w=np.asarray(obj.matrix_world)
  world=pos@w[:3,:3].T+w[:3,3]
  points=world@R.T+origin
  centre=(points.max(0)+points.min(0))/2
  if parcel:
   site=sites[parcel]
   assert site['collider']
  else:
   site,dist=nearest(centre)
   if not station and site['id'] in keep:continue
   print('prop',o.name,site['id'],round(dist,2),[round(float(x),2) for x in centre],flush=True)
   extra.append([o.name,site['id']])
  base=site['base'] if not station else 2.
  points[:,1]+=base
  # Drop only the bottom edge of the foundation into the terrain.
  if parcel:
   low=points[:,1].min()
   points[:,1][points[:,1]<low+.001]-=.14
  category=np.array([mat_id(a) for a in m.materials],dtype=np.uint8)
  if len(category)==0:
   if 'Sign text' not in materials:materials.append('Sign text')
   category=np.array([materials.index('Sign text')],dtype=np.uint8)
  ids=category[field(m.polygons,'material_index',1,'i').ravel()]
  if o.name.startswith(('River Flight','Armory • wind pennant')):
   name='Flag cloth' if o.name.startswith('Armory') else 'Painted mural'
   if name not in materials:materials.append(name)
   ids[:]=materials.index(name)
  # Keep every polygon and its outward face normal, including the roof equipment.
  vertex=field(m.loops,'vertex_index',1,'i').ravel()
  sizes=field(m.polygons,'loop_total',1,'i').ravel()
  norm=field(m.polygons,'normal',3,'f') @ np.linalg.inv(w[:3,:3]) @ R.T
  norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-7)
  normals=np.rint(norm*127).astype('b')
  index=field(m.loop_triangles,'loops',3,'i')
  loc=points[vertex];cols=np.repeat(ids,sizes)
  key=tuple(np.floor(centre[[0,2]]/96).astype(int))
  # Give the high-rise and broad-footprint parcels independent culling bounds.
  if max(np.ptp(points,axis=0))>87 or len(vertex)>60000:key=(o.name,)
  groups[key].append((loc,np.repeat(normals,sizes,axis=0),cols,index,o.type=='FONT'))
  if parcel:
   entries.append(dict(id=parcel,source=o.users_collection[0].name[:2],top=round(float(points[:,1].max()-base),3),faces=len(m.polygons),triangles=len(index)))
 finally:obj.to_mesh_clear()
assert len(entries)==len(sites)-len(keep)==219
data=[];tiles=[];total=0;nv=0
# Preserve the original parcel anchors and scales, even when a letter on
# the roofline sets the group bounds. Give each shop's bevelled lettering
# its own tight culling bounds and a 16x finer grid in the same vertex format.
draws=[];lettering=[]
for group in groups.values():
 low=np.min([v[0].min(0) for v in group],axis=0)
 high=np.max([v[0].max(0) for v in group],axis=0)
 anchor=np.round((high+low)/2,3)
 shift=np.maximum(high-anchor,anchor-low).max()
 scale=max(1/256,math.ceil(shift/32765*1000000)/1000000)
 shell=[v for v in group if not v[4]]
 if shell:draws.append((shell,anchor,scale))
 for mesh in group:
  if not mesh[4]:continue
  p=mesh[0]
  centre=np.round((p.max(0)+p.min(0))/2,3)
  # A change in grid origin only changes the rounding phase. Try nearby
  # millimetre origins until even the thinnest bevels span a triangle.
  a,b,c=mesh[3].T
  def collapsed(origin):
   q=np.rint((p-origin)*4096)
   return np.count_nonzero(~np.cross(q[b]-q[a],q[c]-q[a]).any(axis=1))
  best=centre;loss=collapsed(best)
  for step in range(1,32):
   if not loss:break
   trial=np.round(centre+np.array([1,3,7])*step*.001,3)
   count=collapsed(trial)
   if count<loss:best,loss=trial,count
  assert loss==0,'A sign has collapsed bevels'
  lettering.append(([mesh],best,1/4096))
for group,anchor,scale in draws+lettering:
 pos=[];norm=[];cols=[];tri=[];n=0
 for a,b,c,d,_ in group:pos.append(a);norm.append(b);cols.append(c);tri.append(d+n);n+=len(a)
 p=np.concatenate(pos);i=np.concatenate(tri)
 q=np.rint((p-anchor)/scale)
 assert np.max(np.abs(q))<32768
 # pad attribute counts so each array view is aligned to four bytes
 pad=(-n)%4
 def packed(a,dtype):return np.pad(a,[(0,pad)]+[(0,0)]*(a.ndim-1)).astype(dtype).tobytes()
 data.extend([packed(q,'<i2'),packed(np.concatenate(norm),'i1'),packed(np.concatenate(cols),'u1')])
 indices=i.astype('<u4' if n>65535 else '<u2').tobytes()
 data.append(indices+bytes(-len(indices)%4))
 tiles.append([*[round(float(v),3) for v in anchor],scale,n,int(i.size)])
 total+=len(i);nv+=n
payload=b''.join(data)
(dest/'blocks.bin').write_bytes(gzip.compress(payload,compresslevel=7,mtime=0))
mats=[]
for k in materials:
 m=bpy.data.materials.get(k)
 color=list(m.diffuse_color)[:3] if m else [1,.75,.37]
 mats.append([k,*[round(float(c),4) for c in color]])
meta=dict(source=hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest(),records=entries,props=extra,materials=mats,retained=sorted(keep),tiles=tiles,bytes=len(payload),faces=total,vertices=nv,sha256=hashlib.sha256((dest/'blocks.bin').read_bytes()).hexdigest())
(dest/'index.json').write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':'))+'\n')
print('RESULT',len(tiles),len(entries),len(extra),len(materials),total,nv,len(payload),(dest/'blocks.bin').stat().st_size)
