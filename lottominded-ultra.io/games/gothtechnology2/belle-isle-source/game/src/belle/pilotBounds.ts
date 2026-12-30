import * as T from 'three';

export type PackedSphere=(vertices:Float32Array,indices:Uint8Array,weights:Float32Array,
 matrices:readonly T.Matrix4[],bones:number,bind:T.Matrix4,inverse:T.Matrix4,sphere:T.Sphere)=>boolean;

/** Bind only to private actor clones. Let r185 choose the first pose it needs,
 * including when a covered staging view clears its temporary bounds. */
export function installPatrolBounds(aircraft:T.Object3D,packed?:PackedSphere){
 const owned:T.SkinnedMesh[]=[];
 const native=T.SkinnedMesh.prototype;
 const matrices:T.Matrix4[]=[];
 const point=new T.Vector3();
 function compute(this:T.SkinnedMesh){
  const {geometry,skeleton}=this;
  const {position,skinIndex,skinWeight}=geometry.attributes;
  // The pinned GLBs use plain, non-normalized, tightly packed attributes.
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
  const sphere=new T.Sphere(),center=sphere.center;
  if(packed?.(vertices,indices,weights,matrices,bones.length,this.bindMatrix,this.bindMatrixInverse,sphere)){
   this.boundingSphere=sphere;return;
  }
  const b=this.bindMatrix.elements,u=this.bindMatrixInverse.elements;
  // Keep r185's operation order, including the homogeneous bind coordinate
  // and perspective divide. Inline the xyz components that contribute to
  // addScaledVector for each of the ~316k walker weights.
  for(let v=0,k=0;v<vertices.length;v+=3,k+=4){
   const x=vertices[v],y=vertices[v+1],z=vertices[v+2];
   const bx=b[0]*x+b[4]*y+b[8]*z+b[12],by=b[1]*x+b[5]*y+b[9]*z+b[13];
   const bz=b[2]*x+b[6]*y+b[10]*z+b[14],bw=b[3]*x+b[7]*y+b[11]*z+b[15];
   let sx=0,sy=0,sz=0;
   for(let j=k;j<k+4;j++){
    const weight=weights[j];
    if(weight===0)continue;
    const index=indices[j];
    if(index>=bones.length)return native.computeBoundingSphere.call(this);
    const m=matrices[index].elements;
    sx+=(m[0]*bx+m[4]*by+m[8]*bz+m[12]*bw)*weight;
    sy+=(m[1]*bx+m[5]*by+m[9]*bz+m[13]*bw)*weight;
    sz+=(m[2]*bx+m[6]*by+m[10]*bz+m[14]*bw)*weight;
   }
   const w=1/(u[3]*sx+u[7]*sy+u[11]*sz+u[15]);
   const px=(u[0]*sx+u[4]*sy+u[8]*sz+u[12])*w;
   const py=(u[1]*sx+u[5]*sy+u[9]*sz+u[13])*w;
   const pz=(u[2]*sx+u[6]*sy+u[10]*sz+u[14])*w;
   // r185 ignores enclosed points. Delegate every actual expansion to
   // Three so the center and radius evolve identically, vertex for vertex.
   const dx=px-center.x,dy=py-center.y,dz=pz-center.z;
   if(v===0||dx*dx+dy*dy+dz*dz>sphere.radius*sphere.radius)
    sphere.expandByPoint(point.set(px,py,pz));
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
