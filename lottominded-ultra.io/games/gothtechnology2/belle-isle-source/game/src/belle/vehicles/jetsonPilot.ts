import {pilotGrip} from './pilotGloves.ts';
import * as T from 'three';

// Seat the palms on the molded grips and retain their authored orientation. Solve
// from the shoulder each frame after the seated animation and seat travel.
export function trackJetsonHands(model:T.Object3D,rider:T.Object3D){
 const arms=['L','R'].map(side=>{
  const upper=rider.getObjectByName('UpperArm_'+side)!,lower=rider.getObjectByName('LowerArm_'+side)!,hand=rider.getObjectByName('Hand_'+side)!;
  const grip=model.getObjectByName(side==='L'?'CTRL_Throttle':'CTRL_Stick_Yaw')!;
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),target=a.clone(),axis=a.clone(),elbow=a.clone(),from=a.clone(),to=a.clone();
  const q=new T.Quaternion(),parent=q.clone(),bend=q.clone();
  const handle=model.getObjectByName(side==='L'?'Control_Grip_L':'Joystick_Handle')!;
  const wrist=pilotGrip(rider,hand,handle,side,true).add(handle.position);
  const palm=grip.getWorldQuaternion(q).invert().multiply(hand.getWorldQuaternion(parent)).clone();
  const rest=[upper,lower,hand].map(node=>node.quaternion.clone());
  const scratchPosition=new T.Vector3(),scratchScale=new T.Vector3();
  function worldRotation(node:T.Object3D,result:T.Quaternion){
   node.matrixWorld.decompose(scratchPosition,result,scratchScale);
   return result;
  }
  function aim(node:T.Object3D,origin:T.Vector3,end:T.Vector3,goal:T.Vector3){
   bend.setFromUnitVectors(from.subVectors(end,origin).normalize(),to.subVectors(goal,origin).normalize());
   worldRotation(node,q).premultiply(bend);
   node.quaternion.copy(worldRotation(node.parent!,parent).invert()).multiply(q);
  }
  return ()=>{
   upper.quaternion.copy(rest[0]);lower.quaternion.copy(rest[1]);hand.quaternion.copy(rest[2]);
   // Updating the wrist includes both arm bones and their ancestors. Read
   // those matrices before the shoulder rotation changes the chain.
   hand.getWorldPosition(c);
   a.setFromMatrixPosition(upper.matrixWorld);b.setFromMatrixPosition(lower.matrixWorld);
   grip.localToWorld(target.copy(wrist));
   const u=a.distanceTo(b),l=b.distanceTo(c);
   const d=T.MathUtils.clamp(axis.subVectors(target,a).length(),Math.abs(u-l)+1e-6,u+l-1e-6);
   axis.normalize();
   const along=(u*u-l*l+d*d)/(2*d);
   // Track rotation with the elbow as well as the wrist. Project the
   // control's forward vector into the bend plane while keeping the
   // elbow below the shoulder on a full diagonal stick deflection.
   const forward=from.set(0,0,1).applyQuaternion(worldRotation(grip,q));
   elbow.subVectors(b,a).addScaledVector(forward,side==='L'?-.036:-.090);
   elbow.addScaledVector(axis,-elbow.dot(axis)).normalize()
    .multiplyScalar(Math.sqrt(Math.max(0,u*u-along*along))).addScaledVector(axis,along).add(a);
   aim(upper,a,b,elbow);
   hand.getWorldPosition(c);b.setFromMatrixPosition(lower.matrixWorld);
   aim(lower,b,c,target);
   // The stick and throttle are on the aircraft, outside the arm hierarchy.
   worldRotation(grip,q).multiply(palm);
   lower.updateWorldMatrix(false,false);
   hand.quaternion.copy(worldRotation(lower,parent).invert()).multiply(q);
  };
 });
 const update=()=>{arms[0]();arms[1]();};
 update();
 return update;
}
