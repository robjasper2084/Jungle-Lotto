import {Matrix4,Mesh,SkinnedMesh,Vector4,type Vector3} from 'three';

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
 private transformed=new Vector4();

 setMesh(mesh:Mesh,refreshCustomSkeleton=true){
  this.mesh=mesh;
  this.skin=undefined;
  if(!(mesh instanceof SkinnedMesh))return;
  if(mesh.getVertexPosition===SkinnedMesh.prototype.getVertexPosition&&
     mesh.applyBoneTransform===SkinnedMesh.prototype.applyBoneTransform){
   // Native probes read world matrices. Leave the rotating GPU palette for
   // the renderer so a contact pass can't recycle a texture still being read.
   this.skin=mesh;
   this.pose++;
  }else if(refreshCustomSkeleton)mesh.skeleton.update();
 }

 point(index:number,out:Vector3){
  const skin=this.skin;
  if(!skin)return this.mesh.getVertexPosition(index,out).applyMatrix4(this.mesh.matrixWorld);

  // The base class includes active morph targets before applying skin weights.
  Mesh.prototype.getVertexPosition.call(skin,index,out);
  this.bound.set(out.x,out.y,out.z,1).applyMatrix4(skin.bindMatrix);
  out.set(0,0,0);
  const {skinIndex,skinWeight}=skin.geometry.attributes;
  const {bones,boneInverses}=skin.skeleton;
  for(let influence=0;influence<4;influence++){
   const weight=skinWeight.getComponent(index,influence);
   if(weight===0)continue;
   const bone=skinIndex.getComponent(index,influence);
   const transform=this.boneTransforms[bone]??=new Matrix4();
   if(this.transformPose[bone]!==this.pose){
    transform.multiplyMatrices(bones[bone].matrixWorld,boneInverses[bone]);
    this.transformPose[bone]=this.pose;
   }
   this.transformed.copy(this.bound).applyMatrix4(transform);
   out.x+=this.transformed.x*weight;
   out.y+=this.transformed.y*weight;
   out.z+=this.transformed.z*weight;
  }
  return out.applyMatrix4(skin.bindMatrixInverse).applyMatrix4(skin.matrixWorld);
 }
}
