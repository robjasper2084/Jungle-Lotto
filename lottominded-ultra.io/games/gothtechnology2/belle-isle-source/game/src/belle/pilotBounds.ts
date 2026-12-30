import * as T from 'three';

/** Bind only to the private patrol. Let r185 choose the first pose it needs,
 * including when a covered staging view clears its temporary bounds. */
export function installPatrolBounds(aircraft:T.Object3D){
 const owned:T.SkinnedMesh[]=[];
 const native=T.SkinnedMesh.prototype;
 const matrices:T.Matrix4[]=[];
 const point=new T.Vector3(),base=new T.Vector4(),weighted=new T.Vector4();
 function compute(this:T.SkinnedMesh){
  const {geometry,skeleton}=this;
  const {position,skinIndex,skinWeight}=geometry.attributes;
  // The two pinned GLBs use plain, non-normalized, tightly packed attributes.
  // Keep Three's own behavior for edits, explicit recomputes and custom rigs.
  if(this.boundingSphere!==null||this.getVertexPosition!==native.getVertexPosition||
     this.applyBoneTransform!==native.applyBoneTransform||geometry.morphAttributes.position||
     !skeleton||skeleton.bones.length!==skeleton.boneInverses.length||
     !(position instanceof T.BufferAttribute)||position.itemSize!==3||position.normalized||
     !(skinIndex instanceof T.BufferAttribute)||skinIndex.itemSize!==4||skinIndex.normalized||
     !(skinWeight instanceof T.BufferAttribute)||skinWeight.itemSize!==4||skinWeight.normalized||
     position.count!==skinIndex.count||position.count!==skinWeight.count||
     !(position.array instanceof Float32Array)||!(skinIndex.array instanceof Uint8Array)||
     !(skinWeight.array instanceof Float32Array)){
   return native.computeBoundingSphere.call(this);
  }
  // Never use skeleton.boneMatrices here. Its Float32 palette rounds the
  // inputs before the CPU skin calculation and can change a frustum decision.
  const {bones,boneInverses}=skeleton;
  for(let i=0;i<bones.length;i++){
   if(!bones[i]||!boneInverses[i])return native.computeBoundingSphere.call(this);
   (matrices[i]??=new T.Matrix4()).multiplyMatrices(bones[i].matrixWorld,boneInverses[i]);
  }
  const vertices=position.array,indices=skinIndex.array,weights=skinWeight.array;
  const sphere=new T.Sphere();
  for(let v=0,k=0;v<vertices.length;v+=3,k+=4){
   base.set(vertices[v],vertices[v+1],vertices[v+2],1).applyMatrix4(this.bindMatrix);
   point.set(0,0,0);
   for(let j=k;j<k+4;j++){
    const weight=weights[j];
    if(weight===0)continue;
    const index=indices[j];
    if(index>=bones.length)return native.computeBoundingSphere.call(this);
    point.addScaledVector(weighted.copy(base).applyMatrix4(matrices[index]),weight);
   }
   sphere.expandByPoint(point.applyMatrix4(this.bindMatrixInverse));
  }
  this.boundingSphere=sphere;
 }
 if(T.REVISION==='185')aircraft.traverse(o=>{
  if(o instanceof T.SkinnedMesh&&o.constructor===T.SkinnedMesh&&Object.isExtensible(o)&&
     o.computeBoundingSphere===native.computeBoundingSphere&&!Object.hasOwn(o,'computeBoundingSphere')){
   owned.push(o);o.computeBoundingSphere=compute;
  }
 });
 return ()=>{
  for(const o of owned)if(o.computeBoundingSphere===compute)Reflect.deleteProperty(o,'computeBoundingSphere');
  owned.length=matrices.length=0;
 };
}
