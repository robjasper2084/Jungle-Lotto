import * as T from 'three';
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
 const rows=parts.map((part,id)=>{
  const end=start+part.geometry.index!.count,indices=original.subarray(start,end);start=end;
  return {part,id,source:part.geometry,indices,z:0};
 });
 const previous=rows.map(r=>r.id);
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
   // A clipped, edited, independently hidden, or shadow-casting group stays
   // native. The remaining siblings share one opaque material and bone pose.
   for(const row of rows){
    const p=row.part;
    if(!p.visible||p.parent!==parent||p.material!==material||p.geometry!==row.source||
     p.layers.mask!==batch.layers.mask||p.castShadow||p.receiveShadow!==batch.receiveShadow||
     p.renderOrder!==batch.renderOrder||!p.matrixWorld.equals(batch.matrixWorld)||
     !p.bindMatrixInverse.equals(batch.bindMatrixInverse)||p.geometry.drawRange.count!==Infinity||
     (p.frustumCulled&&!frustum.intersectsObject(p)))return;
    if(!p.boundingSphere)p.computeBoundingSphere();
    row.z=point.set(p.boundingSphere!.center.x,p.boundingSphere!.center.y,p.boundingSphere!.center.z,1).applyMatrix4(p.matrixWorld).applyMatrix4(projection).z;
   }
   // Match r185's opaque sort down to the object id tie-breaker. Change only
   // the index order, never the vertex attributes or skin weights.
   rows.sort((a,b)=>a.z-b.z||a.part.id-b.part.id);
   if(rows.some((r,i)=>previous[i]!==r.id)){
    let offset=0;
    for(let i=0;i<rows.length;i++){
     const r=rows[i];previous[i]=r.id;
     index.array.set(r.indices,offset);offset+=r.indices.length;
    }
    index.needsUpdate=true;
   }
   for(const p of parts)p.visible=false;
   active=true;batch.visible=true;
  }};
}

export function patrolPilotBatches(root:T.Object3D){
 const byMaterial=new Map<T.MeshStandardMaterial,Part[]>();
 root.traverse(node=>{
  if(!(node instanceof T.SkinnedMesh)||!(node.material instanceof T.MeshStandardMaterial)||
    !node.material.name.startsWith('Pilot_')||!node.userData.pilot_part)return;
  const list=byMaterial.get(node.material)??[];list.push(node as Part);byMaterial.set(node.material,list);
 });
 const groups=Array.from(byMaterial.values(),makeGroup).filter(g=>g!==undefined);
 const projection=new T.Matrix4(),frustum=new T.Frustum();
 function end(){for(const g of groups)g.end();}
 return {groups,end,dispose(){for(const g of groups)g.dispose();},
  begin(camera:T.Camera){
   projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   frustum.setFromProjectionMatrix(projection,T.WebGLCoordinateSystem,camera.reversedDepth);
   try{for(const g of groups)g.begin(camera,frustum,projection);}catch(error){end();throw error;}
  }};
}

