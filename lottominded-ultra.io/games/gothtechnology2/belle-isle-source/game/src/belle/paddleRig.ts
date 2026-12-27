import * as T from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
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
 new FingerPose(rider,asset.animations).apply('MeleeFist');
 hull.updateMatrixWorld(true);
 const arms=(['Left','Right'] as const).map((side,i)=>{
  const sign=i?-1:1;
  const leg={upper:bone(side+'UpLeg'),knee:bone(side+'Leg'),foot:bone(side+'Foot')};
  const ankle=kayak?new T.Vector3(sign*.145,.205,.43):new T.Vector3(sign*.135,.15,.25);
  solveLimb(leg,ankle,new T.Vector3(.16*sign,1,.36),leg.foot.getWorldQuaternion(new T.Quaternion()),.985);
  const upper=bone(side+'Arm'),knee=bone(side+'ForeArm'),foot=bone(side+'Hand');
  return {upper,knee,foot,sign,rest:upper.quaternion.clone(),bend:knee.quaternion.clone()};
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
 let flight=1;
 function update(rod:T.Group,knob:T.Object3D,session:FishingSession|undefined,reduced:boolean){
  const p=sim.pose,t=sim.strokePhase,drive=sim.strokeDirection;
  hull.position.set(p.x,p.y,p.z);
  hull.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
  const m=session&&castMotion(session,reduced);
  if(motor){
   motor.column.rotation.y=-.6*sim.motorSteer;
   motor.prop.rotation.z=reduced?0:sim.propellerPhase;
  }
  const power=m?0:sim.effort,s=Math.sin(t),c=Math.cos(t);
  const twist=(reduced?0:power)*c*drive;
  spine.quaternion.copy(lumbar);
  chest.quaternion.copy(thoracic);
  spine.rotateX(.07+(m?m.lean*.58:twist*.07));
  chest.rotateY(m?m.sweep:-twist*.26);
  for(const a of arms){a.upper.quaternion.copy(a.rest);a.knee.quaternion.copy(a.bend);}
  if(m||kayak&&sim.motor){
   // Clip the paddle along the gunwale while fishing or using the drive.
   paddle.position.set(kayak?.416:.45,kayak?.252:.339,-.18);
   paddle.rotation.set(Math.PI/2,-Math.PI/2,0,'YXZ');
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
   grip(0);
   knob.getWorldPosition(point);
   x.set(0,1,0).applyQuaternion(hull.quaternion);y.set(0,0,1).applyQuaternion(hull.quaternion);
   grip(1);
   flight=m.flight;
   return;
  }
  // +X is the port side. Each submerged blade travels aft during a
  // forward power stroke, reversing the sweep for back-paddling.
  if(kayak){
   paddle.rotation.set(0,-.39*c*drive*power,-.89*s*power,'YXZ');
   paddle.position.set(.045*s*power,.705-.036*s*s*power,hip.z+.316);
  }else{
   // Upper hand controls the T grip, keeping the recovery outside the rail.
   paddle.rotation.set(-.42*c*drive*power,0,-.18-(.70+.12*s)*power,'XYZ');
   paddle.position.set(.736,0,0).applyQuaternion(paddle.quaternion);
   paddle.position.add(offset.set(-.32+.235*power,.85+.33*power,.112-.065*c*drive*power));
  }
  hull.updateWorldMatrix(true,false);
  paddle.updateWorldMatrix(false,false);
  for(let i=0;i<2;i++){
   const sign=i?-1:1;
   point.set(kayak?sign*.32:i?-.736:-.09,0,0).applyMatrix4(paddle.matrixWorld);
   x.set(sign,0,0).transformDirection(paddle.matrixWorld);
   y.set(0,0,1).transformDirection(paddle.matrixWorld);
   grip(i);
  }
  blade.set(kayak?(s<0?-1.14:1.14):.755,0,0).applyMatrix4(paddle.matrixWorld);
 }
 return {hull,rider,blade,update,get flight(){return flight;}};
}
