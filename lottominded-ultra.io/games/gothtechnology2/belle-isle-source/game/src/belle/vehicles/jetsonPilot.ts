import * as T from 'three';

// Preserve the authored wrist-to-grip offset and palm orientation. Solve
// from the shoulder each frame after the seated animation and seat travel.
export function trackJetsonHands(model:T.Object3D,rider:T.Object3D){
 const arms=['L','R'].map(side=>{
  const upper=rider.getObjectByName('UpperArm_'+side)!,lower=rider.getObjectByName('LowerArm_'+side)!,hand=rider.getObjectByName('Hand_'+side)!;
  const grip=model.getObjectByName(side==='L'?'CTRL_Throttle':'CTRL_Stick_Yaw')!;
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),target=a.clone(),axis=a.clone(),elbow=a.clone(),from=a.clone(),to=a.clone();
  const q=new T.Quaternion(),parent=q.clone(),bend=q.clone();
  const wrist=grip.worldToLocal(hand.getWorldPosition(c)).clone();
  const palm=grip.getWorldQuaternion(q).invert().multiply(hand.getWorldQuaternion(parent)).clone();
  const rest=[upper,lower,hand].map(node=>node.quaternion.clone());
  function aim(node:T.Object3D,origin:T.Vector3,end:T.Vector3,goal:T.Vector3){
   bend.setFromUnitVectors(from.subVectors(end,origin).normalize(),to.subVectors(goal,origin).normalize());
   node.getWorldQuaternion(q).premultiply(bend);
   node.quaternion.copy(node.parent!.getWorldQuaternion(parent).invert()).multiply(q);
  }
  return ()=>{
   upper.quaternion.copy(rest[0]);lower.quaternion.copy(rest[1]);hand.quaternion.copy(rest[2]);
   upper.getWorldPosition(a);lower.getWorldPosition(b);hand.getWorldPosition(c);
   grip.localToWorld(target.copy(wrist));
   const u=a.distanceTo(b),l=b.distanceTo(c);
   const d=T.MathUtils.clamp(axis.subVectors(target,a).length(),Math.abs(u-l)+1e-6,u+l-1e-6);
   axis.normalize();
   const along=(u*u-l*l+d*d)/(2*d);
   elbow.subVectors(b,a).addScaledVector(axis,-elbow.dot(axis)).normalize()
    .multiplyScalar(Math.sqrt(Math.max(0,u*u-along*along))).addScaledVector(axis,along).add(a);
   aim(upper,a,b,elbow);
   lower.getWorldPosition(b);hand.getWorldPosition(c);
   aim(lower,b,c,target);
   grip.getWorldQuaternion(q).multiply(palm);
   hand.quaternion.copy(lower.getWorldQuaternion(parent).invert()).multiply(q);
  };
 });
 return ()=>{arms[0]();arms[1]();};
}
