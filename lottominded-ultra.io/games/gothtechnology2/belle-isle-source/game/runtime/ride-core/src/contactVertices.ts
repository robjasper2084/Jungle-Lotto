import {BufferAttribute,Matrix4,Mesh,SkinnedMesh,Vector4,type Vector3} from 'three';

/** Sample the actual world-space support points using Three's skinning math.
 * Consecutive probes often share a joint. Keep its matrix only for this pose
 * and keep it at CPU precision, including on meshes with a GPU bone palette. */
export class ContactVertices {
 private mesh!:Mesh;
 private skin?:SkinnedMesh;
 private boneTransforms:Matrix4[]=[];
 private transformPose:number[]=[];
 private pose=0;
 private bound=new Vector4();
 private packed=false;

 setMesh(mesh:Mesh){
  this.mesh=mesh;
  this.skin=undefined;
  if(!(mesh instanceof SkinnedMesh))return;
  if(mesh.getVertexPosition===SkinnedMesh.prototype.getVertexPosition&&
     mesh.applyBoneTransform===SkinnedMesh.prototype.applyBoneTransform){
   // Native probes read world matrices. Leave the rotating GPU palette for
   // the renderer so a contact pass can't recycle a texture still being read.
   this.skin=mesh;
   this.pose++;
   const {position:p,skinWeight:w,skinIndex:i}=mesh.geometry.attributes;
   // Only the native, non-morphed packed layout has direct component reads.
   // Keep the live buffers on the geometry. The palette and pose still refresh
   // on every setMesh, even if a second probe pass uses the same skeleton.
   const native=BufferAttribute.prototype;
   this.packed=!mesh.geometry.morphAttributes.position&&p instanceof BufferAttribute&&
    w instanceof BufferAttribute&&i instanceof BufferAttribute&&p.itemSize===3&&w.itemSize===4&&i.itemSize===4&&
    !p.normalized&&!w.normalized&&!i.normalized&&p.array instanceof Float32Array&&
    w.array instanceof Float32Array&&i.array instanceof Uint8Array&&
    p.getX===native.getX&&p.getY===native.getY&&p.getZ===native.getZ&&
    w.getComponent===native.getComponent&&i.getComponent===native.getComponent;
  }else mesh.skeleton.update();
 }

 point(index:number,out:Vector3){
  const skin=this.skin;
  if(!skin)return this.mesh.getVertexPosition(index,out).applyMatrix4(this.mesh.matrixWorld);

  const {position,skinIndex,skinWeight}=skin.geometry.attributes;
  const packed=this.packed;
  if(packed){
   const a=position.array,k=index*3;
   this.bound.set(a[k],a[k+1],a[k+2],1);
  }else{
   Mesh.prototype.getVertexPosition.call(skin,index,out);
   this.bound.set(out.x,out.y,out.z,1);
  }
  const {x,y,z,w}=this.bound.applyMatrix4(skin.bindMatrix);
  out.set(0,0,0);
  const {bones,boneInverses}=skin.skeleton;
  for(let influence=0;influence<4;influence++){
   const weight=packed?skinWeight.array[4*index+influence]:skinWeight.getComponent(index,influence);
   if(weight===0)continue;
   const bone=packed?skinIndex.array[4*index+influence]:skinIndex.getComponent(index,influence);
   const transform=this.boneTransforms[bone]??=new Matrix4();
   if(this.transformPose[bone]!==this.pose){
    transform.multiplyMatrices(bones[bone].matrixWorld,boneInverses[bone]);
    this.transformPose[bone]=this.pose;
   }
   // Same operation order as Vector4.applyMatrix4. Skinning consumes xyz
   // only, so no intermediate vector or unused homogeneous result is needed.
   const e=transform.elements;
   out.x+=(e[0]*x+e[4]*y+e[8]*z+e[12]*w)*weight;
   out.y+=(e[1]*x+e[5]*y+e[9]*z+e[13]*w)*weight;
   out.z+=(e[2]*x+e[6]*y+e[10]*z+e[14]*w)*weight;
  }
  return out.applyMatrix4(skin.bindMatrixInverse).applyMatrix4(skin.matrixWorld);
 }
}
