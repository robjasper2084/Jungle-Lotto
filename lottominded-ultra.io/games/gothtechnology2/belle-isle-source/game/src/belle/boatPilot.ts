import * as T from 'three';
import {solveLimb} from '../../runtime/ride-core/src/limbIK.ts';
import {FingerPose} from '../../runtime/ride-core/src/fingerPose.ts';

/** Fit the two open exploration helms. The race pilot and the articulated
 * ski rider use their own rigs. All cold fitting happens before scene.add. */
export function fitBoatPilot(rider:T.Object3D,hip:T.Object3D,wheel:T.Object3D,clips:T.AnimationClip[]){
 const hips=rider.getObjectByName('Hips');
 if(!hips?.parent)return;
 const offshore=Math.abs(hip.position.x)>.1;
 const origin=hip.getWorldPosition(new T.Vector3());
 origin.z+=offshore?.115:.055;origin.y+=offshore?.134:.098;
 hips.position.copy(hips.parent.worldToLocal(origin.clone()));
 rider.updateMatrixWorld(true);
 // Bring the helm within the pilot's reach instead of stretching his arms.
 wheel.position.y=origin.y+.212;
 wheel.position.z=origin.z+.348;
 const spokes=wheel.getObjectByName('Helm_spokes')??wheel.getObjectByName('Wheel_spoke');
 if(!(spokes instanceof T.Mesh))throw Error('Missing helm spokes');
 const material=spokes.material;
 // A raked pedestal reaches the cockpit floor between the two boots.
 const shaft=new T.Vector3(0,.36-wheel.position.y,.258),length=shaft.length();
 const column=new T.Mesh(new T.CylinderGeometry(.036,.052,length,12),material);
 column.name='Helm pedestal';
 column.position.copy(wheel.position).addScaledVector(shaft,.5);
 column.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),shaft.normalize());
 wheel.parent!.add(column);
 new FingerPose(rider,clips).apply('WeaponGrip');
 const arms=(['Left','Right'] as const).map((side,i)=>{
  const sign=i?-1:1,bone=(name:string)=>rider.getObjectByName(side+name)!;
  const leg={upper:bone('UpLeg'),knee:bone('Leg'),foot:bone('Foot')};
  const boot=origin.clone().add(new T.Vector3(sign*.115,offshore?-.325:-.247,.37));
  solveLimb(leg,boot,new T.Vector3(.05*sign,1,.36),leg.foot.getWorldQuaternion(new T.Quaternion()),.98);
  const upper=bone('Arm'),knee=bone('ForeArm'),foot=bone('Hand');
  const palm=bone('HandMiddle1').position.clone().multiplyScalar(.75*rider.scale.x);
  const y=new T.Vector3(0,.28,.96),z=new T.Vector3(-sign,0,0),x=y.clone().cross(z);
  const frame=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
  return {upper,knee,foot,sign,palm,frame,rest:upper.quaternion.clone(),bend:knee.quaternion.clone()};
 });
 const target=new T.Vector3(),hint=new T.Vector3(),offset=new T.Vector3();
 const axis=new T.Vector3(0,0,1),rotation=new T.Quaternion(),basis=new T.Quaternion(),spin=new T.Quaternion();
 const grip=()=>{
  // The rim can turn through 49 degrees. Let the gloves slide to a fresh
  // grip before the low hand reaches full extension, without losing contact.
  wheel.getWorldQuaternion(basis).multiply(spin.setFromAxisAngle(axis,-wheel.rotation.z*.55));
  for(const arm of arms){
   arm.upper.quaternion.copy(arm.rest);arm.knee.quaternion.copy(arm.bend);
   rotation.copy(basis).multiply(arm.frame);
   target.set(arm.sign*(offshore?.18:.165),0,0).applyQuaternion(basis).add(wheel.getWorldPosition(offset));
   target.sub(offset.copy(arm.palm).applyQuaternion(rotation));
   hint.set(arm.sign*.49,-1,-.25).transformDirection(wheel.parent!.matrixWorld);
   solveLimb(arm,target,hint,rotation,.98);
  }
 };
 grip();
 return {grip,dispose(){column.removeFromParent();column.geometry.dispose();}};
}
