import * as T from 'three';

export interface GripPressure {left:number;right:number}
export const PALM_ROLL_FRACTION=.35;
export const FITTED_WRIST=[0,.021,-.164] as const;


/** Shared by the local cockpit, split screen and remote rider. The GLB's
 * original markers are 24 cm forward of the chrome handlebar ends. */
export function fitHoverGrips(root:T.Object3D){
 const left=root.getObjectByName('Grip_L'),right=root.getObjectByName('Grip_R');
 if(!left||!right||!root.getObjectByName('Hero_Arms'))return false;
 left.position.set(-.49,.18,-.263);left.rotation.y=-.35;
 right.position.set(.49,.18,-.263);right.rotation.y=.35;
 return true;
}

/** Leave 16 mm of the 162 mm grip on each side of the knuckles. The fitted
 * palm keeps its depth and pressure response as the cuff follows the wrist. */
export function fitGloveVolume(mesh:T.SkinnedMesh,toGrip:T.Matrix4,weight:(i:number)=>number,centreOffset:T.Vector3){
 const g=mesh.geometry,{position,normal}=g.attributes;
 const fromGrip=toGrip.clone().invert(),p=new T.Vector3(),n=new T.Vector3();
 let lo=Infinity,hi=-Infinity;
 for(let i=0;i<position.count;i++){
  if(weight(i)<.999)continue;
  p.fromBufferAttribute(position,i).applyMatrix4(toGrip);
  lo=Math.min(lo,p.x);hi=Math.max(hi,p.x);
 }
 if(hi<=lo)return;
 const centre=(hi+lo)*.5,span=.13/.75;
 for(let i=0;i<position.count;i++){
  const w=weight(i);if(!w)continue;
  p.fromBufferAttribute(position,i).applyMatrix4(toGrip);
  // Centre the fitted palm over the rubber as the sleeve tapers into the cuff.
  p.y+=centreOffset.y*w;p.z+=centreOffset.z*w;
  const volume=w*T.MathUtils.smoothstep(Math.hypot(p.y,p.z),.023,.045);
  const sx=T.MathUtils.lerp(1,span/(hi-lo),w),sy=1+.065*volume,sz=1+.165*volume;
  p.x=(p.x-centre*w)*sx;p.y*=sy;p.z*=sz;
  // Close the lower fingers around the bar without moving the knuckles.
  const wrap=w*T.MathUtils.smoothstep(-p.y,.012,.067);
  p.y*=1-.21*wrap;p.z+=.012*wrap;
  p.applyMatrix4(fromGrip);position.setXYZ(i,p.x,p.y,p.z);
  n.fromBufferAttribute(normal,i).transformDirection(toGrip);
  n.set(n.x/sx,n.y/sy,n.z/sz).transformDirection(fromGrip);
  normal.setXYZ(i,n.x,n.y,n.z);
 }
}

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
