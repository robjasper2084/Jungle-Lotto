import {Matrix4,SkinnedMesh,Vector4,type Mesh,type Vector3} from 'three';

/** A contact pass samples many vertices at one pose. Compute each bone's
 * transform on demand, then reuse it across vertices until the pose changes. */
export class WorldVertexProbe {
 private mesh:Mesh;
 private matrices:Matrix4[]=[];
 private computed=new Set<number>();
 private base=new Vector4();
 private weighted=new Vector4();
 private skin?:SkinnedMesh;

 constructor(mesh:Mesh){this.mesh=mesh;}

 begin(){
  this.computed.clear();
  const mesh=this.mesh;
  if(!(mesh instanceof SkinnedMesh))return;
  mesh.skeleton.update();
  this.skin=mesh.geometry.morphAttributes.position?.length?undefined:mesh;
 }

 read(index:number,target:Vector3):Vector3{
  const mesh=this.skin;
  if(!mesh)return this.mesh.getVertexPosition(index,target).applyMatrix4(this.mesh.matrixWorld);
  const {attributes}=mesh.geometry;
  const {bones,boneInverses}=mesh.skeleton;
  const position=attributes.position;
  this.base.set(position.getX(index),position.getY(index),position.getZ(index),1).applyMatrix4(mesh.bindMatrix);
  target.set(0,0,0);
  for(let component=0;component<4;component++){
   const weight=attributes.skinWeight.getComponent(index,component);
   if(weight===0)continue;
   const joint=attributes.skinIndex.getComponent(index,component);
   const matrix=this.matrices[joint]??=new Matrix4();
   if(!this.computed.has(joint)){
    matrix.multiplyMatrices(bones[joint].matrixWorld,boneInverses[joint]);
    this.computed.add(joint);
   }
   this.weighted.copy(this.base).applyMatrix4(matrix);
   target.x+=this.weighted.x*weight;
   target.y+=this.weighted.y*weight;
   target.z+=this.weighted.z*weight;
  }
  return target.applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrixWorld);
 }
}
