import {patrolSeatGroups} from './patrolSeatGroups.ts';
import * as T from 'three';
import {installPatrolBounds} from './pilotBounds.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

type Part=T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
const sameSkin=(a:Part,b:Part)=>a.bindMode===b.bindMode&&a.bindMatrix.equals(b.bindMatrix)&&
 a.skeleton.bones.length===b.skeleton.bones.length&&a.skeleton.bones.every((bone,i)=>
  bone===b.skeleton.bones[i]&&a.skeleton.boneInverses[i].equals(b.skeleton.boneInverses[i]));

/** Only the private, hash-pinned professional patrol pilot. The selectable pilot,
 * remote models and first-person rigs retain their original meshes. */
function makeGroup(parts:Part[]){
 const first=parts[0],parent=first.parent,material=first.material;
 if(!parent||parts.length<2||!parts.every(p=>p.parent===parent&&sameSkin(first,p)&&p.matrix.equals(first.matrix)&&
   !p.children.length&&!p.geometry.groups.length&&p.geometry.index&&p.geometry.drawRange.start===0&&
   p.geometry.drawRange.count===Infinity&&!p.morphTargetInfluences&&!p.castShadow&&p.receiveShadow===first.receiveShadow&&
   p.renderOrder===first.renderOrder&&p.layers.mask===first.layers.mask&&p.onBeforeRender===T.Object3D.prototype.onBeforeRender&&
   p.onAfterRender===T.Object3D.prototype.onAfterRender))return;
 // Some untextured panels omit TEXCOORD_0. Match WebGL's default (0,0)
 // in the temporary view without modifying any source attribute.
 const hasUV=parts.some(p=>p.geometry.hasAttribute('uv'));
 const inputs=parts.map(({geometry:g})=>{
  if(!hasUV||g.hasAttribute('uv'))return g;
  const view=new T.BufferGeometry();
  for(const [name,attribute] of Object.entries(g.attributes))view.setAttribute(name,attribute);
  view.setIndex(g.index);
  return view.setAttribute('uv',new T.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
 });
 const geometry=mergeGeometries(inputs,false);
 if(!geometry?.index)return;
 const batch=new T.SkinnedMesh(geometry,material);
 batch.name='Patrol pilot · '+material.name;
 batch.bindMode=first.bindMode;batch.bind(first.skeleton,first.bindMatrix);
 batch.matrixAutoUpdate=false;batch.matrix.copy(first.matrix);
 batch.renderOrder=first.renderOrder;batch.layers.mask=first.layers.mask;batch.receiveShadow=first.receiveShadow;
 batch.frustumCulled=false;batch.visible=false;batch.raycast=()=>{};
 // The native source spheres are tested before batching. Never derive a new
 // skinned bound from another animation time just for the render-list sort.
 batch.boundingSphere=new T.Sphere(new T.Vector3(),1);
 parent.add(batch);
 const index=geometry.index,original=index.array.slice();
 index.setUsage(T.DynamicDrawUsage);
 let start=0,active=false;
 const rows=parts.map(part=>{
  const end=start+part.geometry.index!.count,indices=original.subarray(start,end);start=end;
  return {part,offset:end-indices.length,source:part.geometry,indices,z:0};
 });
 const visible=rows.slice();
 const previous=rows.slice();
 const point=new T.Vector4();
 const end=()=>{
  if(!active)return;
  active=false;batch.visible=false;
  for(const p of parts)p.visible=true;
 };
 return {batch,parts,end,dispose(){end();batch.removeFromParent();geometry.dispose();},
  begin(camera:T.Camera,frustum:T.Frustum,projection:T.Matrix4){
   end();
   if(!material.visible||material.transparent||material.wireframe||material.opacity!==1||
    !batch.layers.test(camera.layers)||batch.parent!==parent||batch.material!==material)return;
   // Preserve native handling of independent edits, even outside the
   // frustum. A partial view needs only the original visible index ranges.
   let count=0;
   for(const row of rows){
    const p=row.part;
    if(!p.visible||p.parent!==parent||p.material!==material||p.geometry!==row.source||
     p.layers.mask!==batch.layers.mask||p.castShadow||p.receiveShadow!==batch.receiveShadow||
     p.renderOrder!==batch.renderOrder||!p.matrixWorld.equals(batch.matrixWorld)||
     !p.bindMatrixInverse.equals(batch.bindMatrixInverse)||p.geometry.drawRange.count!==Infinity||p.geometry.drawRange.start!==0)return;
    if(p.frustumCulled&&!frustum.intersectsObject(p))continue;
    visible[count++]=row;
    if(!p.boundingSphere)p.computeBoundingSphere();
    row.z=point.set(p.boundingSphere!.center.x,p.boundingSphere!.center.y,p.boundingSphere!.center.z,1).applyMatrix4(p.matrixWorld).applyMatrix4(projection).z;
   }
   if(!count)return;
   visible.length=count;
   // Match r185's opaque sort down to the object id tie-breaker. Change only
   // the index order, never the vertex attributes or skin weights.
   visible.sort((a,b)=>a.z-b.z||a.part.id-b.part.id);
   let offset=0,first=index.count,limit=0;
   for(let i=0;i<count;i++){
    const r=visible[i],end=offset+r.indices.length;
    // After a swap, later rows often return to their original offset.
    // A matching row number alone is insufficient for unequal part sizes.
    if(previous[i]!==r||r.offset!==offset){
     index.array.set(r.indices,offset);previous[i]=r;r.offset=offset;
     first=Math.min(first,offset);limit=end;
    }
    offset=end;
   }
   if(limit){
    previous.length=count;
    // Multiple views can rewrite indices before Three next uploads them.
    // Keep a single contiguous span covering all outstanding changes.
    for(const range of index.updateRanges){
     first=Math.min(first,range.start);limit=Math.max(limit,range.start+range.count);
    }
    index.clearUpdateRanges();index.addUpdateRange(first,limit-first);index.needsUpdate=true;
   }
   geometry.setDrawRange(0,count===rows.length?Infinity:offset);
   for(const p of parts)p.visible=false;
   active=true;batch.visible=true;
  }};
}

/** SkeletonUtils clones a Skeleton per mesh, including the patrol's seat
 * panels. Three updates the palette once per Skeleton per render frame.
 * Only share the private patrol's fresh clones with the exact same ordered
 * bones and inverse array. Mesh bind matrices and animation stay independent.
 * Restore ownership before the vehicle and variant disposers run. */
export function sharePatrolPalettes(root:T.Object3D){
 const palettes=new Map<T.Matrix4[],T.Skeleton[]>();
 const changes:{mesh:T.SkinnedMesh;original:T.Skeleton;shared:T.Skeleton}[]=[];
 root.traverse(mesh=>{
  if(!(mesh instanceof T.SkinnedMesh))return;
  const original=mesh.skeleton;
  if(!(original instanceof T.Skeleton)||original.constructor!==T.Skeleton||original.boneTexture||
     !original.bones.length||original.bones.length!==original.boneInverses.length||
     original.update!==T.Skeleton.prototype.update)return;
  const key=original.boneInverses;
  let matches=palettes.get(key);
  if(!matches){matches=[];palettes.set(key,matches);}
  const shared=matches.find(s=>s.bones.every((bone,i)=>bone===original.bones[i]));
  if(!shared){matches.push(original);return;}
  if(shared!==original)changes.push({mesh,original,shared});
 });
 for(const {mesh,shared} of changes)mesh.skeleton=shared;
 return ()=>{
  for(const {mesh,original,shared} of changes)if(mesh.skeleton===shared)mesh.skeleton=original;
  changes.length=0;
 };
}

export function patrolPilotBatches(root:T.Object3D,aircraft:T.Object3D=root,ownedSeats=false){
 const restorePalettes=sharePatrolPalettes(aircraft);
 const restoreBounds=installPatrolBounds(aircraft);
 const byMaterial=new Map<T.MeshStandardMaterial,Part[]>();
 root.traverse(node=>{
  if(!(node instanceof T.SkinnedMesh)||!(node.material instanceof T.MeshStandardMaterial)||
    !node.material.name.startsWith('Pilot_')||!node.userData.pilot_part)return;
  const list=byMaterial.get(node.material)??[];list.push(node as Part);byMaterial.set(node.material,list);
 });
 const groups=Array.from(byMaterial.values(),makeGroup).filter(g=>g!==undefined);
 const cohort=ownedSeats?patrolSeatGroups(root,aircraft):undefined;
 const seats:typeof groups=[];
 if(cohort){
  for(const parts of cohort.groups){
   const packet=makeGroup(parts);
   if(!packet){for(const g of seats)g.dispose();seats.length=0;break;}
   packet.batch.name='Patrol seat · '+parts[0].material.name;seats.push(packet);
  }
 }
 let disposed=false;
 const projection=new T.Matrix4(),frustum=new T.Frustum();
 function end(){for(const g of groups)g.end();for(const g of seats)g.end();}
 return {groups,seats,end,dispose(){if(disposed)return;disposed=true;end();try{for(const g of seats)g.dispose();for(const g of groups)g.dispose();}finally{restoreBounds();restorePalettes();}},
  begin(camera:T.Camera,displaySeats=false){
   if(disposed)return;
   for(const g of seats)g.end();
   projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   frustum.setFromProjectionMatrix(projection,T.WebGLCoordinateSystem,camera.reversedDepth);
   try{
    for(const g of groups)g.begin(camera,frustum,projection);
    if(displaySeats&&seats.length&&cohort?.valid())for(const g of seats)g.begin(camera,frustum,projection);
   }catch(error){end();throw error;}
  }};
}
