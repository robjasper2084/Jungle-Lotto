import {Sphere,Vector3,type Object3D,type SkinnedMesh} from 'three';
import {checkStartupAbort,yieldStartupTask} from './startupWork.ts';

/** Even with culling off, Three sorts by the skinned sphere on the first draw.
 * Use the same vertex order and expansion as SkinnedMesh.computeBoundingSphere.
 * The caller owns the staged pose until its covered render. Never expose a
 * partial result, reuse a sphere between rigs, or replace an authored bound. */
export async function prepareActorBounds(root:Object3D,pause=yieldStartupTask,signal?:AbortSignal){
 checkStartupAbort(signal);
 const cold:SkinnedMesh[]=[];
 const collect=(object:Object3D)=>{
  const mesh=object as SkinnedMesh;
  if(mesh.isSkinnedMesh&&mesh.boundingSphere===null)cold.push(mesh);
 };
 // The covered pass will show this root, even on the vehicle selection screen.
 // Leave its hidden descendants alone.
 collect(root);
 for(const child of root.children)child.traverseVisible(collect);
 if(!cold.length)return 0;
 root.parent?.updateWorldMatrix(true,false);
 root.updateMatrixWorld(true);
 const point=new Vector3();
 let count=0,slice=0,started=performance.now();
 for(const mesh of cold){
  if(mesh.boundingSphere!==null)continue;
  const {geometry,skeleton}=mesh,positions=geometry.getAttribute('position');
  const transforms=[mesh.bindMatrix,mesh.bindMatrixInverse,...skeleton.bones.map(b=>b.matrixWorld),...skeleton.boneInverses];
  const pose=transforms.map(m=>m.clone()),morphs=mesh.morphTargetInfluences?.slice();
  const sphere=new Sphere().makeEmpty();
  let current=true;
  for(let i=0;i<positions.count;i++){
   mesh.getVertexPosition(i,point);
   sphere.expandByPoint(point);
   if(++slice%256===0&&(slice>=4096||performance.now()-started>=6)){
    await pause();
    checkStartupAbort(signal);
    // A renderer or a changed rig during a yield owns its own first draw.
    // Leave Three's normal fallback untouched in that case.
    current=mesh.boundingSphere===null&&geometry===mesh.geometry&&skeleton===mesh.skeleton&&
     transforms.every((m,j)=>m.equals(pose[j]))&&
     !morphs?.some((v,j)=>mesh.morphTargetInfluences?.[j]!==v);
    slice=0;started=performance.now();
    if(!current)break;
   }
  }
  if(current){mesh.boundingSphere=sphere;count+=positions.count;}
 }
 return count;
}
