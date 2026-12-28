import {fitArmoredGloves} from '../../runtime/ride-core/src/armoredGloves.ts';
import * as T from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {CanoeMotion} from './canoeMotion.ts';
import {solveLimb,solveAnatomicalLimb,calibrateLimb} from '../../runtime/ride-core/src/limbIK.ts';
import {FingerPose} from '../../runtime/ride-core/src/fingerPose.ts';
import {fishingGrip,shareWristRoll} from './handGrip.ts';
import {castMotion} from './fishingMotion.ts';
import type {FishingSession} from './fishingPlan.ts';
import type {PaddleFishingSession} from './paddleFishing.ts';
import {makeKayakDrive} from './paddleDrive.ts';
import {createPaddleModel} from './paddleModels.ts';
import type {PaddlePhysics} from './paddlePhysics.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';

const vec=()=>new T.Vector3();
export type PaddlerAsset={scene:T.Object3D;animations:T.AnimationClip[]};

/** Use an independent skeleton from the original asset. Cloning the current
 * on-foot view would bake an arbitrary walking or recovery pose into the seat. */
export function fitPaddler(sim:PaddlePhysics,asset:PaddlerAsset,prepare?:Parameters<typeof applyRealisticMaterials>[2]){
 const {hull,paddle,hip}=createPaddleModel(sim.kind),kayak=sim.kind==='kayak';
 const motor=kayak?makeKayakDrive(hull):undefined;
 const rider=clone(asset.scene);
 fitArmoredGloves(rider);
 hull.add(paddle);
 applyRealisticMaterials(hull,'boat',prepare);
 applyRealisticMaterials(rider,'actor',prepare);
 rider.traverse(o=>{
  if(o instanceof T.Mesh)o.castShadow=o.receiveShadow=true;
  if(o instanceof T.SkinnedMesh)o.frustumCulled=false;
 });
 hull.add(rider);
 const bone=(name:string)=>rider.getObjectByName(name)!;
 const hips=bone('Hips'),spine=bone('Spine02'),chest=bone('Spine01');
 const lumbar=spine.quaternion.clone(),thoracic=chest.quaternion.clone();
 hips.position.copy(hips.parent!.worldToLocal(hip.clone()));
 const fingers=new FingerPose(rider,asset.animations);
 const upperBack=bone('Spine'),neck=bone('neck'),head=bone('Head');
 const backRest=upperBack.quaternion.clone(),neckRest=neck.quaternion.clone(),headRest=head.quaternion.clone();
 const canoe=kayak?undefined:new CanoeMotion();
 hull.updateMatrixWorld(true);
 const arms=(['Left','Right'] as const).map((side,i)=>{
  const sign=i?-1:1;
  const leg={upper:bone(side+'UpLeg'),knee:bone(side+'Leg'),foot:bone(side+'Foot')};
  const ankle=kayak?new T.Vector3(sign*.145,.205,.43):new T.Vector3(sign*.135,.15,.25);
  solveLimb(leg,ankle,new T.Vector3(.16*sign,1,.36),leg.foot.getWorldQuaternion(new T.Quaternion()),.985);
  const upper=bone(side+'Arm'),knee=bone(side+'ForeArm'),foot=bone(side+'Hand');
  const collar=bone(side+'Shoulder');
  const basis=calibrateLimb({upper,knee,foot},vec().set(1,0,0));
  return {upper,knee,foot,sign,collar,basis,collarRest:collar.quaternion.clone()};
 });
 const roll=new T.Quaternion(),axis=vec(),frame=new T.Matrix4(),rotation=new T.Quaternion(),hint=vec(),offset=vec();
 const x=vec(),y=vec(),z=vec(),point=vec(),shoulder=vec(),blade=vec();
 const park=new T.Quaternion().setFromEuler(new T.Euler(Math.PI/2,Math.PI/2,0,'YXZ'));
 const dock=kayak?new T.Vector3(.416,.252,-.18):new T.Vector3(.45,.347,-.18);
 const savedPoint=vec(),savedRotation=new T.Quaternion();
 let flight=1,lastTime=0,stow=0,rest=0,power=-1;
 let priorMotion:ReturnType<typeof castMotion>|undefined;
 function reset(){lastTime=stow=rest=0;power=-1;priorMotion=undefined;canoe?.reset();}

 // Orthogonalize the knuckles against the actual handle and roll the
 // palm around it, independent of the blade's feather angle.
 function orient(){
  z.crossVectors(x,y).normalize();
  y.crossVectors(z,x);
  rotation.setFromRotationMatrix(frame.makeBasis(x,y,z));
 }
 function transfer(weight:number){
  if(weight<1){savedPoint.copy(point);savedRotation.copy(rotation);}
 }
 function blend(weight:number){
  if(weight<1){point.lerpVectors(savedPoint,point,weight);rotation.slerp(savedRotation,1-weight);}
 }
 function update(rod:T.Group,knob:T.Object3D,session:FishingSession|undefined,reduced:boolean){
  const p=sim.pose,t=sim.strokePhase,drive=sim.strokeReach;
  hull.position.set(p.x,p.y,p.z);
  hull.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
  // Keep both grips on a continuous path if the rod is put away during a
  // cast, or the fisherman changes tools partway through the transfer.
  const dt=T.MathUtils.clamp(sim.rideTime-lastTime,0,.1);
  lastTime=sim.rideTime;
  const direct=reduced||power<0;
  stow=direct?(session?1:0):T.MathUtils.clamp(stow+(session?1:-1)*dt/.62,0,1);
  rest=direct?(sim.motor?1:0):T.MathUtils.clamp(rest+(sim.motor?1:-1)*dt/.62,0,1);
  canoe?.sample(sim,reduced,dt);
  const rise=canoe?T.MathUtils.clamp((canoe.drop-.135)/.56,0,1):0;
  const m=session?castMotion(session,reduced):stow>0?priorMotion:undefined;
  if(m&&session&&!reduced){
   const active=session as Partial<PaddleFishingSession>;
   m.sweep-=.103*(active.rodSweep??0);
   m.pitch+=.22*(active.pop??0);
  }
  priorMotion=m;
  if(motor){
   motor.column.rotation.y=-.6*sim.motorSteer;
   motor.prop.rotation.z=reduced?0:sim.propellerPhase;
  }
  power=direct?sim.effort:power+T.MathUtils.clamp(sim.effort-power,-dt*3.4,dt*3.4);
  const s=Math.sin(t),c=Math.cos(t),twist=(reduced?0:power)*c*drive;
  const blendRod=T.MathUtils.smoothstep(stow,0,.73),stroke=1-blendRod;
  spine.quaternion.copy(lumbar);
  chest.quaternion.copy(thoracic);
  if(canoe){
   const a=canoe,blend=blendRod;
   const lean=a.lean*stroke+(.07+(m?.lean??0)*.58)*blend;
   const yaw=a.twist*stroke+(m?.sweep??0)*blend;
   const bend=a.bank*stroke;
   // Spread the load between lumbar, thoracic and upper back joints. The
   // seat and both soles remain fixed to the canoe as the hull rolls.
   spine.rotateX(lean*.68);spine.rotateY(yaw*.29);spine.rotateZ(bend*.65);
   chest.rotateX(lean*.32);chest.rotateY(yaw*.48);chest.rotateZ(bend*.35);
   upperBack.quaternion.copy(backRest);upperBack.rotateY(yaw*.23);
   neck.quaternion.copy(neckRest);
   neck.rotateY(a.look*stroke-yaw*.86);
   neck.rotateX(-lean*.68+a.nod*stroke+(m&&!reduced ? .105*blend : 0));
   neck.rotateZ(-bend*.68);
   head.quaternion.copy(headRest);head.rotateX(-lean*.18);
   for(const arm of arms){
    const collar=arm.collar;
    collar.quaternion.copy(arm.collarRest);
    collar.rotateX(a.reach*stroke);
    collar.rotateZ(-arm.sign*a.lift*stroke);
   }
   // Keep the transverse handle canted toward the raised elbow even on
   // recovery. Roll about the shaft leaves the blade tip on its stroke.
   paddle.rotation.set(a.rake,0,-a.drop,'XYZ');
   paddle.rotateX(a.feather*.39-.47*rise-a.rake*Math.cos(a.drop));
   paddle.position.set(.736,0,0).applyQuaternion(paddle.quaternion);
   paddle.position.add(offset.set(a.x,a.y,a.z));
  }else{
   spine.rotateX(.07+power*.105*stroke+twist*.045*stroke+(m?.lean??0)*.58*blendRod);
   chest.rotateY(-twist*.26*stroke+(m?.sweep??0)*blendRod);
   paddle.rotation.set(0,-(reduced?.24:.30)*c*drive*power,-.89*s*power,'YXZ');
   paddle.position.set(.102*s*power,.705-.036*s*s*power,hip.z+.329+.062*s*s*power);
  }
  // Feather the blade and brace both hands at the knees in low passages.
  const tuck=sim.overhead;
  if(kayak)upperBack.quaternion.copy(backRest);
  if(tuck){
   upperBack.rotateX(.89*tuck);chest.rotateX(.24*tuck);spine.rotateX(.18*tuck);
  }
  const parked=Math.max(stow,rest,tuck);
  if(parked){
   const stage=T.MathUtils.smoothstep(parked,kayak?.32:.16,1);
   paddle.position.lerp(dock,stage);
   paddle.position.y+=(kayak?.27:.163)*Math.sin(Math.PI*stage);
   paddle.quaternion.slerp(park,stage);
  }
  hull.updateWorldMatrix(true,false);
  paddle.updateWorldMatrix(false,false);
  if(m){
   arms[0].upper.getWorldPosition(shoulder);
   shoulder.lerp(arms[1].upper.getWorldPosition(point),.5);
   rod.position.set(.02+m.sweep,-.14+m.lift,m.reach+.05).applyQuaternion(hull.quaternion).add(shoulder);
   rod.rotation.set(m.pitch,Math.PI,0,'YXZ');
   rod.quaternion.premultiply(hull.quaternion);
   rod.updateMatrixWorld(true);
   flight=m.flight;
  }
  for(let i=0;i<2;i++){
   const a=arms[i];
   // The upper glove releases first. On a kayak both palms face down
   // and the thumbs face inward, even when reversing a loaded stroke.
   const rodWeight=T.MathUtils.smoothstep(stow,i?0:.18,i?.49:.77);
   const motorWeight=T.MathUtils.smoothstep(Math.max(rest,tuck),.08,.65);
   if(rodWeight<1){
    if(motorWeight<1){
     if(canoe){
      point.set(i?-.736:canoe.shaft,0,0).applyMatrix4(paddle.matrixWorld);
      x.set(i?0:1,i?1:0,0).transformDirection(paddle.matrixWorld);
      y.set(i?.84*rise:0,i?.1:.35*Math.max(0,-s)*sim.effort,1);
     }else{
      point.set(a.sign*.32,0,0).applyMatrix4(paddle.matrixWorld);
      x.set(1,0,0).transformDirection(paddle.matrixWorld);
      y.set(0,.16-a.sign*.92*s*power,1);
     }
     y.applyQuaternion(hull.quaternion);
     orient();
    }
    if(motorWeight){
     transfer(motorWeight);
     point.set(a.sign*.267,.484,.195).applyMatrix4(hull.matrixWorld);
     x.set(1,0,0).applyQuaternion(hull.quaternion);
     y.set(0,-.7,1).applyQuaternion(hull.quaternion);
     orient();
     blend(motorWeight);
    }
   }
   if(rodWeight){
    transfer(rodWeight);
    fishingGrip(i,rod,knob,hull.quaternion,point,x,y);
    if(!i)y.applyAxisAngle(x,.35);
    orient();
    blend(rodWeight);
   }
   // Ease the pinky around the thicker T-handle. Open both gloves as
   // the paddle is released and soften fingers beside the knees.
   const open=Math.max(4*rodWeight*(1-rodWeight),motorWeight*(1-rodWeight));
   const wide=!!canoe&&i===1?1-rodWeight:0;
   fingers.holdShaft(!i,wide,.62*open);
   // The T-handle radius is 24 mm vs 15 mm for the shaft.
   // Account for the glove's local scale when seating the palm.
   point.sub(offset.set(0,.074,.023+.0075*wide).multiply(a.foot.scale).applyQuaternion(rotation));
   const high=canoe&&i?T.MathUtils.clamp((canoe.drop-.14)/.71,0,1)*(1-rodWeight):0;
   const angle=.66+1.75*high;
   hint.set(a.sign*(Math.sin(angle)+rodWeight*.33),-Math.cos(angle)+rodWeight*(i?.17:.61),.14*high+rodWeight*(i?.2:.28)).applyQuaternion(hull.quaternion);
   solveAnatomicalLimb(a,point,hint,a.basis,rotation,.995);
   shareWristRoll(a,roll,axis);
  }
  blade.set(kayak?(s<0?-1.14:1.14):.755,0,0).applyMatrix4(paddle.matrixWorld);
 }
 return {hull,rider,blade,update,reset,get flight(){return flight;}};
}
