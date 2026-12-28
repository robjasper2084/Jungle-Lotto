import * as T from 'three';
import {shareWristRoll} from './handGrip.ts';
import {solveLimb,solveAnatomicalLimb,calibrateLimb} from '../../runtime/ride-core/src/limbIK.ts';
import {FingerPose} from '../../runtime/ride-core/src/fingerPose.ts';

/** Fit the armored rider at the open helm or on the jet ski. The racing
 * hydroplane retains its own pilot. All cold fitting happens before scene.add. */
export function fitBoatPilot(rider:T.Object3D,hip:T.Object3D,wheel:T.Object3D,clips:T.AnimationClip[],ski=false){
 const hips=rider.getObjectByName('Hips');
 if(!hips?.parent)return;
 const offshore=Math.abs(hip.position.x)>.1;
 const seat=hip.getWorldPosition(new T.Vector3()),origin=seat.clone();
 // Move just the seated hips 12 mm forward on the saddle for full-lock
 // reach, leaving the existing footrests in their authored positions.
 if(ski)origin.z+=.012;
 else{origin.z+=offshore?.115:.055;origin.y+=offshore?.134:.098;}
 hips.position.copy(hips.parent.worldToLocal(origin.clone()));
 rider.updateMatrixWorld(true);
 let column:T.Mesh|undefined;
 if(!ski){
  // Bring the helm within the pilot's reach instead of stretching his arms.
  wheel.position.y=origin.y+.212;
  wheel.position.z=origin.z+.348;
  const spokes=wheel.getObjectByName('Helm_spokes')??wheel.getObjectByName('Wheel_spoke');
  if(!(spokes instanceof T.Mesh))throw Error('Missing helm spokes');
  // A raked pedestal reaches the cockpit floor between the two boots.
  const shaft=new T.Vector3(0,.36-wheel.position.y,.258),length=shaft.length();
  column=new T.Mesh(new T.CylinderGeometry(.036,.052,length,12),spokes.material);
  column.name='Helm pedestal';
  column.position.copy(wheel.position).addScaledVector(shaft,.5);
  column.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),shaft.normalize());
  wheel.parent!.add(column);
 }
 // The 36 mm wheel rim and 50 mm swept grips are wider than a closed fist.
 // Retain the opposed thumbs and curl each phalanx around its handle.
 new FingerPose(rider,clips).apply('MeleeFist');
 const curl=ski?[.38,.94,.86]:[.45,1.02,.88];
 const arms=(['Left','Right'] as const).map((side,i)=>{
  const sign=i?-1:1,bone=(name:string)=>rider.getObjectByName(side+name)!;
  // The outer knuckles sit closer to the wrist on the shipped rig.
  for(const [digit,bias] of [['Index',.19],['Middle',.19],['Ring',.026],['Pinky',-.17]] as const){
   for(let j=0;j<3;j++){
    const joint=bone('Hand'+digit+(j+1));
    if(joint)joint.rotation.x=curl[j]+(j===0?bias:0);
   }
  }
  const leg={upper:bone('UpLeg'),knee:bone('Leg'),foot:bone('Foot')};
  const boot=ski?seat.clone().add(new T.Vector3(sign*.355,-.319,.055)):
   origin.clone().add(new T.Vector3(sign*.115,offshore?-.325:-.247,.37));
  solveLimb(leg,boot,new T.Vector3((ski?.28:.05)*sign,ski?.25:1,ski?1:.36),ski?undefined:leg.foot.getWorldQuaternion(new T.Quaternion()),.98);
  const upper=bone('Arm'),knee=bone('ForeArm'),foot=bone('Hand');
  // Solve from the curled palm centre. Both the glove fitting and the
  // seated rider scale affect the distance from wrist to grip.
  const palm=new T.Vector3(0,ski?.076:.075,ski?.034:.032).multiply(foot.getWorldScale(new T.Vector3()));
  // Local X runs along the knuckles. Match it to the swept rubber bar or
  // the rim tangent. The thumb sits above the steering-wheel fingers.
  const contact=ski?new T.Vector3(sign*.297,.0325,-.0295):new T.Vector3(sign*(offshore?.18:.165),0,0);
  const x=ski?new T.Vector3(1,sign*.006,-sign*.303).normalize():new T.Vector3(0,-sign,0);
  const y=ski?new T.Vector3(0,.12,1):new T.Vector3(-sign*.24,0,1);
  const z=new T.Vector3().crossVectors(x,y).normalize();
  y.crossVectors(z,x);
  const frame=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
  return {anatomy:calibrateLimb({upper,knee,foot},new T.Vector3(1,0,0)),upper,knee,foot,sign,palm,contact,frame,rest:upper.quaternion.clone(),bend:knee.quaternion.clone()};
 });
 const target=new T.Vector3(),hint=new T.Vector3(),offset=new T.Vector3();
 const axis=new T.Vector3(0,0,1),rotation=new T.Quaternion(),basis=new T.Quaternion(),spin=new T.Quaternion();
 const knuckles=new T.Vector3(1,0,0),rollAxis=new T.Vector3();
 const grip=()=>{
  // Let the gloves slide around the rim at hard lock. The ski bars turn
  // about the column and the hands stay on the same grip throughout.
  wheel.getWorldQuaternion(basis);
  if(!ski)basis.multiply(spin.setFromAxisAngle(axis,-wheel.rotation.z*.55));
  for(const arm of arms){
   arm.upper.quaternion.copy(arm.rest);arm.knee.quaternion.copy(arm.bend);
   rotation.copy(basis).multiply(arm.frame);
   // On the inside of a turn the elbow tucks and the glove rolls
   // around the grip, keeping the wrist in line with the forearm.
   const turn=ski?arm.sign*wheel.rotation.y:0;
   if(ski)rotation.multiply(spin.setFromAxisAngle(knuckles,-turn*.64));
   target.copy(arm.contact).applyQuaternion(basis).add(wheel.getWorldPosition(offset));
   target.sub(offset.copy(arm.palm).applyQuaternion(rotation));
   hint.set(arm.sign*(ski?.26-.32*turn:.49),-1,-.25).transformDirection(wheel.parent!.matrixWorld);
   solveAnatomicalLimb(arm,target,hint,arm.anatomy,rotation,.995);
   shareWristRoll(arm,spin,rollAxis);
  }
 };
 grip();
 return {grip,dispose(){column?.removeFromParent();column?.geometry.dispose();}};
}
