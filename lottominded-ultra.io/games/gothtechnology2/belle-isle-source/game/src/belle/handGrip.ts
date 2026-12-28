import * as T from 'three';
import type {LimbChain} from '../../runtime/ride-core/src/limbIK.ts';

/** The glove's local +X crosses the knuckles, +Y points to the fingers.
 * The left hand holds the cork from above. The right hand cups the moving
 * knob without spinning its wrist around the crank. */
export function fishingGrip(i:number,rod:T.Group,knob:T.Object3D,frame:T.Quaternion,
 point:T.Vector3,x:T.Vector3,y:T.Vector3){
 if(i===0){
  point.set(0,0,-.1).applyMatrix4(rod.matrixWorld);
  x.set(0,0,-1).applyQuaternion(rod.quaternion);
  y.set(1,.36,0).normalize().applyQuaternion(rod.quaternion);
 }else{
  knob.getWorldPosition(point);
  x.set(0,1,-.48).normalize().applyQuaternion(frame);
  y.set(.76,.48,1).normalize().applyQuaternion(frame);
 }
}

/** Share pronation and supination with the forearm. Rotate around the
 * elbow-to-wrist bone itself and counter-rotate the glove by exactly the
 * same amount. This preserves both wrist position and world-space grip.
 * Call once after a fresh arm solve. The two scratch values are reused. */
export function shareWristRoll(arm:LimbChain,roll:T.Quaternion,axis:T.Vector3,weight=.64){
 axis.copy(arm.foot.position).normalize();
 if(!axis.lengthSq())return;
 const q=arm.foot.quaternion;
 const projection=q.x*axis.x+q.y*axis.y+q.z*axis.z;
 const twist=T.MathUtils.euclideanModulo(2*Math.atan2(projection,q.w)+Math.PI,Math.PI*2)-Math.PI;
 roll.setFromAxisAngle(axis,twist*weight);
 arm.knee.quaternion.multiply(roll);
 q.premultiply(roll.invert());
 arm.knee.updateWorldMatrix(false,true);
}
