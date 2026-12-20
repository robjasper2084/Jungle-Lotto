import * as T from 'three';

export interface GripPressure {left:number;right:number}
export const PALM_ROLL_FRACTION=.35;

/** The seated model has wrist bones but no phalanges. Build a finger shape
 * key in grip coordinates once. A positive rotation wraps the fingertips
 * under the cylinder while leaving the palm and all sleeve seams fixed. */
export function addFingerCurl(mesh:T.Mesh,name:string,toGrip:T.Matrix4,weight:(i:number)=>number){
 const g=mesh.geometry,position=g.attributes.position,normal=g.attributes.normal;
 const fromGrip=toGrip.clone().invert(),x=new T.Vector3(1,0,0);
 const p=new T.Vector3(),n=new T.Vector3(),delta=position.clone(),normals=normal.clone();
 for(let i=0;i<position.count;i++){
  const amount=weight(i);if(amount<=0)continue;
  p.fromBufferAttribute(position,i).applyMatrix4(toGrip);
  let angle=Math.atan2(p.z,p.y);if(angle<0)angle+=Math.PI*2;
  const curl=amount*T.MathUtils.smoothstep(angle,.35,3.1)*(1-T.MathUtils.smoothstep(angle,3.85,4.9));
  if(!curl)continue;
  // Limit finger pad compression against the 22 mm rubber sleeve.
  const radius=Math.hypot(p.y,p.z),tighten=1-curl*T.MathUtils.clamp((radius-.023)/Math.max(radius,.001),0,.095);
  p.y*=tighten;p.z*=tighten;
  p.applyAxisAngle(x,curl*.36).applyMatrix4(fromGrip);
  n.fromBufferAttribute(normal,i).transformDirection(toGrip).applyAxisAngle(x,curl*.36).transformDirection(fromGrip);
  delta.setXYZ(i,p.x,p.y,p.z);normals.setXYZ(i,n.x,n.y,n.z);
 }
 delta.name=normals.name=name;
 (g.morphAttributes.position??=[]).push(delta);
 (g.morphAttributes.normal??=[]).push(normals);
 mesh.updateMorphTargets();
}
