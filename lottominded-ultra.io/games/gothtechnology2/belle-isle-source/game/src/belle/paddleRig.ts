import * as T from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {CanoeMotion} from './canoeMotion.ts';
import {solveLimb} from '../../runtime/ride-core/src/limbIK.ts';
import {FingerPose} from '../../runtime/ride-core/src/fingerPose.ts';
import {castMotion} from './fishingMotion.ts';
import type {FishingSession} from './fishingPlan.ts';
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
 hull.add(paddle);
 applyRealisticMaterials(hull,'boat',prepare);
 applyRealisticMaterials(rider,'actor',prepare);
 rider.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=o.receiveShadow=true;});
 hull.add(rider);
 const bone=(name:string)=>rider.getObjectByName(name)!;
 const hips=bone('Hips'),spine=bone('Spine02'),chest=bone('Spine01');
 const lumbar=spine.quaternion.clone(),thoracic=chest.quaternion.clone();
 hips.position.copy(hips.parent!.worldToLocal(hip.clone()));
 const fingers=new FingerPose(rider,asset.animations);
 fingers.apply('MeleeFist');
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
  return {upper,knee,foot,sign,collar,collarRest:collar.quaternion.clone(),rest:upper.quaternion.clone(),bend:knee.quaternion.clone()};
 });
 const frame=new T.Matrix4(),rotation=new T.Quaternion(),hint=vec(),offset=vec();
 const x=vec(),y=vec(),z=vec(),point=vec(),shoulder=vec(),blade=vec();
 function grip(i:number){
  const a=arms[i];
  rotation.setFromRotationMatrix(frame.makeBasis(x,y,z.crossVectors(x,y)));
  point.sub(offset.set(0,.074,.023).applyQuaternion(rotation));
  hint.set(a.sign*.78,-1,-.24).applyQuaternion(hull.quaternion);
  solveLimb(a,point,hint,rotation,.995);
 }
 const park=new T.Quaternion().setFromEuler(new T.Euler(Math.PI/2,Math.PI/2,0,'YXZ'));
 const dock=new T.Vector3(.45,.347,-.18);
 const savedPoint=vec(),savedRotation=new T.Quaternion();
 let flight=1,lastTime=0,stow=0;
 let priorMotion:ReturnType<typeof castMotion>|undefined;
 function reset(){lastTime=stow=0;priorMotion=undefined;canoe?.reset();}
 // A rigid shaft supplies both hand targets. The upper glove wraps around
 // the transverse T handle, the other curls around the long axis.
 function paddleGrip(i:number){
  point.set(i?-.736:canoe!.shaft,0,0).applyMatrix4(paddle.matrixWorld);
  x.set(i?0:1,i?1:0,0).transformDirection(paddle.matrixWorld);
  y.set(0,0,1).transformDirection(paddle.matrixWorld);
 }
 function reachRod(i:number,weight:number){
  if(weight<1){
   savedPoint.copy(point);
   savedRotation.setFromRotationMatrix(frame.makeBasis(x,y,z.crossVectors(x,y)));
   paddleGrip(i);
   point.lerp(savedPoint,weight);
   rotation.setFromRotationMatrix(frame.makeBasis(x,y,z.crossVectors(x,y))).slerp(savedRotation,weight);
   x.set(1,0,0).applyQuaternion(rotation);y.set(0,1,0).applyQuaternion(rotation);
  }
  grip(i);
 }
 function update(rod:T.Group,knob:T.Object3D,session:FishingSession|undefined,reduced:boolean){
  const p=sim.pose,t=sim.strokePhase,drive=sim.strokeDirection;
  hull.position.set(p.x,p.y,p.z);
  hull.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
  // Keep both grips on a continuous path if the rod is put away during a
  // cast, or the fisherman changes tools partway through the transfer.
  if(canoe){
   const dt=Math.max(0,Math.min(.1,sim.rideTime-lastTime));
   lastTime=sim.rideTime;
   stow=reduced?(session?1:0):T.MathUtils.clamp(stow+(session?1:-1)*dt/.62,0,1);
   canoe.sample(sim,reduced,dt);
  }
  const m=session?castMotion(session,reduced):stow>0?priorMotion:undefined;
  priorMotion=m;
  if(motor){
   motor.column.rotation.y=-.6*sim.motorSteer;
   motor.prop.rotation.z=reduced?0:sim.propellerPhase;
  }
  const power=m?0:sim.effort,s=Math.sin(t),c=Math.cos(t);
  const twist=(reduced?0:power)*c*drive;
  spine.quaternion.copy(lumbar);
  chest.quaternion.copy(thoracic);
  if(canoe){
   const a=canoe,blend=T.MathUtils.smoothstep(stow,0,.73),stroke=1-blend;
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
   fingers.apply('MeleeFist','MeleeFist',.13*(1-a.load)+.19*Math.sin(stow*Math.PI));
   paddle.rotation.set(a.rake,0,-a.drop,'XYZ');paddle.rotateX(a.feather);
   paddle.position.set(.736,0,0).applyQuaternion(paddle.quaternion);
   paddle.position.add(offset.set(a.x,a.y,a.z));
   if(stow){
    const stage=T.MathUtils.smoothstep(stow,.16,1);
    paddle.position.lerp(dock,stage);
    paddle.position.y+=.163*Math.sin(Math.PI*stage);
    paddle.quaternion.slerp(park,stage);
   }
  }else{
   spine.rotateX(.07+(m?m.lean*.58:twist*.07));
   chest.rotateY(m?m.sweep:-twist*.26);
  }
  for(const a of arms){a.upper.quaternion.copy(a.rest);a.knee.quaternion.copy(a.bend);}
  if(m||(kayak&&sim.motor)){
   // Clip the paddle along the gunwale while fishing or using the drive.
   if(kayak){
    paddle.position.set(.416,.252,-.18);
    paddle.rotation.set(Math.PI/2,-Math.PI/2,0,'YXZ');
   }
   hull.updateWorldMatrix(true,true);
   if(!m){
    // Rest the wrists beside the knees, clear of the parked blade.
    for(const [i,a] of arms.entries()){
     point.set(a.sign*.224,.475,.168).applyMatrix4(hull.matrixWorld);
     x.set(0,0,1).applyQuaternion(hull.quaternion);
     y.set(0,-1,0).applyQuaternion(hull.quaternion);
     grip(i);
    }
    return;
   }
   arms[0].upper.getWorldPosition(shoulder);
   shoulder.lerp(arms[1].upper.getWorldPosition(point),.5);
   rod.position.set(.02+m.sweep,-.14+m.lift,m.reach+.05).applyQuaternion(hull.quaternion).add(shoulder);
   rod.rotation.set(m.pitch,Math.PI,0,'YXZ');
   rod.quaternion.premultiply(hull.quaternion);
   rod.updateMatrixWorld(true);
   point.set(0,0,-.1).applyMatrix4(rod.matrixWorld);
   x.set(0,0,1).applyQuaternion(rod.quaternion);y.set(0,-1,0).applyQuaternion(rod.quaternion);
   reachRod(0,kayak?1:T.MathUtils.smoothstep(stow,.18,.77));
   knob.getWorldPosition(point);
   x.set(0,1,0).applyQuaternion(hull.quaternion);y.set(0,0,1).applyQuaternion(hull.quaternion);
   reachRod(1,kayak?1:T.MathUtils.smoothstep(stow,0,.49));
   flight=m.flight;
   blade.set(.755,0,0).applyMatrix4(paddle.matrixWorld);
   return;
  }
  // +X is the port side. Each submerged blade travels aft during a
  // forward power stroke, reversing the sweep for back-paddling.
  if(kayak){
   paddle.rotation.set(0,-.39*c*drive*power,-.89*s*power,'YXZ');
   paddle.position.set(.045*s*power,.705-.036*s*s*power,hip.z+.316);
  }
  hull.updateWorldMatrix(true,false);
  paddle.updateWorldMatrix(false,false);
  for(let i=0;i<2;i++){
   if(canoe){
    paddleGrip(i);
   }else{
    const sign=i?-1:1;
    point.set(sign*.32,0,0).applyMatrix4(paddle.matrixWorld);
    x.set(sign,0,0).transformDirection(paddle.matrixWorld);
    y.set(0,0,1).transformDirection(paddle.matrixWorld);
   }
   grip(i);
  }
  blade.set(kayak?(s<0?-1.14:1.14):.755,0,0).applyMatrix4(paddle.matrixWorld);
 }
 return {hull,rider,blade,update,reset,get flight(){return flight;}};
}
