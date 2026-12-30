import {Box3,MathUtils,Matrix4,Object3D,Quaternion,SkinnedMesh,Vector3,type Mesh} from 'three';
import type {RidePose} from './controller.ts';
import type {TerrainSampler} from './terrain.ts';
import {createGroundSample} from './terrain.ts';
import {ContactVertices} from './contactVertices.ts';
import {calibrateLimb,solveAnatomicalLimb,type AnatomicalLimb,type LimbChain} from './limbIK.ts';
import {recoveryHand,recoveryFoot,recoveryWheel} from './kimodoRecovery.ts';

type Probe={mesh:Mesh;indices:number[]};
type SupportedLimb=LimbChain&{rotation:Quaternion};
type Rig={rider:Object3D;vehicle:Object3D;root:Object3D;legs:SupportedLimb[];arms:SupportedLimb[];motionScale:number;footTarget(index:number,p:RidePose):Vector3};

/** Keep the impact clearance, then relax it for a small mascot's settled side
 * pose. Full-size clearance otherwise lifts its already supported torso. */
export function settledContactMargin(p:RidePose,scale:number){
 return .045-(scale<.75&&p.crashKind===2?.01*MathUtils.smoothstep(p.crashSettle,.25,.65)*(1-MathUtils.smoothstep(p.crashRecovery,0,.2)):0);
}

/** Retarget the resting contact, after the captured impact. Ground the torso first:
 * a global correction after floor-targeted IK otherwise lifts every hand/boot. */
export class FallenSupport {
 private body:Probe[]=[];
 private limbs=new Map<Object3D,Probe[]>();
 private shins=new Map<Object3D,Probe[]>();
 private palms=new Map<Object3D,Quaternion>();
 private legAnatomy=new Map<Object3D,AnatomicalLimb>();
 private armAnatomy=new Map<Object3D,AnatomicalLimb>();
 private handle:Vector3;
 // Numeric cell keys avoid allocating a coordinate string for every probe.
 private groundCache=new Map<number|string,ReturnType<typeof createGroundSample>>();
 private contactVertices=new ContactVertices();
 private point=new Vector3();
 constructor(probes:Probe[],rig:Rig){
  const bendNormal=new Vector3(1,0,0).applyQuaternion(rig.root.getWorldQuaternion(new Quaternion()));
  for(const l of rig.legs)this.legAnatomy.set(l.upper,calibrateLimb(l,bendNormal));
  for(const l of rig.arms)this.armAnatomy.set(l.upper,calibrateLimb(l,bendNormal));
  const grip=rig.vehicle.getObjectByName('CarryHandle_Grip'),bounds=new Box3().setFromObject(grip??rig.vehicle,true);
  this.handle=bounds.isEmpty()?new Vector3(0,.55,0):rig.vehicle.worldToLocal(grip?bounds.getCenter(new Vector3()):bounds.getCenter(new Vector3()).setY(bounds.max.y-.035));
  const classify=(mesh:Mesh,index:number)=>{
   const skin=mesh as SkinnedMesh,indices=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;
   if(!skin.isSkinnedMesh||!indices||!weights)return undefined;
   let joint=0,weight=-1;for(let k=0;k<4;k++){const w=weights.getComponent(index,k);if(w>weight){weight=w;joint=indices.getComponent(index,k);}}
   return skin.skeleton.bones[joint];
  };
  for(const {mesh,indices} of probes){
   const body=indices.filter(i=>/^(Hips|Spine\d*|Chest|[Nn]eck|Head)$/.test(classify(mesh,i)?.name??''));
   if(body.length)this.body.push({mesh,indices:body});
  }
  for(const limb of [...rig.legs,...rig.arms]){
   const bones=new Set<Object3D>();limb.foot.traverse(o=>bones.add(o));
   this.limbs.set(limb.foot,probes.map(({mesh,indices})=>({mesh,indices:indices.filter(i=>bones.has(classify(mesh,i)!))})).filter(p=>p.indices.length));
  }
  for(const limb of rig.legs){const bones=new Set<Object3D>();limb.knee.traverse(o=>bones.add(o));
   this.shins.set(limb.foot,probes.map(({mesh,indices})=>({mesh,indices:indices.filter(i=>bones.has(classify(mesh,i)!))})).filter(p=>p.indices.length));
  }
  for(const limb of rig.arms){
   const hand=limb.foot,prefix=hand.name.replace(/Hand$/,''),middle=hand.getObjectByName(prefix+'HandMiddle1'),index=hand.getObjectByName(prefix+'HandIndex1'),pinky=hand.getObjectByName(prefix+'HandPinky1');
   if(!middle||!index||!pinky)continue;
   const local=(o:Object3D)=>hand.worldToLocal(o.getWorldPosition(new Vector3()));
   // For a palm-down hand the index knuckle is on the thumb (inward)
   // side. Using the opposite sign would request a 180° wrist rotation.
   const z=local(middle).normalize(),x=local(index).sub(local(pinky)).multiplyScalar(prefix==='Left'?-1:1);x.addScaledVector(z,-x.dot(z)).normalize();
   const y=z.clone().cross(x).normalize();
   this.palms.set(hand,new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z)).invert());
  }
 }
 /** Carry the elbow bend from a relaxed arm into the catch. Transporting a
  * pole from down avoids the elbow flip when a fixed hint and wrist align.
  * Use the same plane for the impact, planted palm and handle pickup. */
 private fitArm(rig:Rig,limb:SupportedLimb,target:Vector3,rotation?:Quaternion,plant=0){
  const side=limb===rig.arms[0]?1:-1;
  const axis=target.clone().sub(limb.upper.getWorldPosition(new Vector3())).normalize();
  const pole=new Vector3(side*.95,0,-.66).applyQuaternion(rig.root.getWorldQuaternion(new Quaternion()));
  pole.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,-1,0),axis));
  solveAnatomicalLimb(limb,target,pole,this.armAnatomy.get(limb.upper)!,undefined,.975,MathUtils.degToRad(132));
  if(rotation&&plant>0){
   const local=limb.foot.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(rotation);
   const wrist=limb.foot.quaternion;
   // A palm target beyond wrist mobility should not twist the whole glove.
   const angle=wrist.angleTo(local);
   wrist.slerp(local,plant*Math.min(1,.94/Math.max(.001,angle))*(1-MathUtils.smoothstep(angle,2.3,Math.PI)));
   limb.foot.updateWorldMatrix(false,true);
  }
 }
 solveCrashArm(rig:Rig,p:RidePose,limb:SupportedLimb,target:Vector3){
  let palm:Quaternion|undefined,open=0;
  if(p.crashKind===1||p.crashKind===4){
   // Catch the fall on staggered forearms before pulling them in to roll.
   // A ground-relative reach keeps the glove clear of the helmet on impact.
   const side=limb===rig.arms[0]?1:-1,near=side===p.crashSide;
   const weight=p.crashRelease*(1-MathUtils.smoothstep(p.crashRecovery,0,.26));
   const fold=MathUtils.smoothstep(p.crashContact*p.crashCurl,.3,1)*(1-p.crashSettle);
   const brace=limb.upper.getWorldPosition(new Vector3()).add(new Vector3(
    side*(.10-.04*fold+.04*p.crashSettle),near?-.54:-.47,.19-.08*fold+.05*p.crashSettle
   ).multiplyScalar(rig.motionScale).applyQuaternion(rig.root.getWorldQuaternion(new Quaternion())));
   brace.y=Math.max(brace.y,p.y-p.airHeight+.11*rig.motionScale);
   target.lerp(brace,weight*(near?.90:.77));
   const basis=this.palms.get(limb.foot);
   if(basis){
    open=MathUtils.smoothstep(weight,.4,1)*(1-p.crashContact*.58)*(1-MathUtils.smoothstep(p.crashSettle,0,.1));
    palm=rig.root.getWorldQuaternion(new Quaternion()).multiply(basis);
   }
  }
  this.fitArm(rig,limb,target,palm,open);
 }
 /** Transport the bend plane with the pelvis, even through the shoulder roll.
  * Projecting world up onto the hip-ankle line flips a knee when that line
  * passes vertical. The shortest swing from anatomical down preserves twist. */
 solveLeg(rig:Rig,limb:SupportedLimb,target:Vector3,rotation?:Quaternion,plant=0){
  const anatomy=this.legAnatomy.get(limb.upper)!;
  const frame=rig.rider.getWorldQuaternion(new Quaternion());
  const down=new Vector3(0,-1,0).applyQuaternion(frame);
  const axis=target.clone().sub(limb.upper.getWorldPosition(new Vector3())).normalize();
  const pole=new Vector3(0,0,1).applyQuaternion(frame).applyQuaternion(new Quaternion().setFromUnitVectors(down,axis));
  solveAnatomicalLimb(limb,target,pole,anatomy,undefined,.989,MathUtils.degToRad(132));

  // Calibrate the pedal pose against a vertical shin. A released boot follows
  // the shin with a relaxed toe. Ground/pedal support can flex the ankle,
  // but must never demand a half-turn to keep the sole facing the sky.
  const shin=anatomy.kneeBasisInverse.clone().invert().multiply(new Quaternion(1,0,0,0));
  const local=shin.clone().multiply(limb.rotation);
  if(rotation&&plant>0){
   const requested=limb.foot.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(rotation);
   const offset=shin.clone().invert().multiply(requested).multiply(limb.rotation.clone().invert()).normalize();
   const angle=2*Math.acos(Math.min(1,Math.abs(offset.w)));
   // Fade unreachable directions out near the quaternion branch cut.
   const scale=Math.sign(offset.w)*MathUtils.smoothstep(Math.abs(offset.w),0,.5)*angle/Math.max(1e-6,Math.sin(angle*.5));
   const x=MathUtils.clamp(offset.x*scale,-.56,.70),y=MathUtils.clamp(offset.y*scale,-.21,.21),z=MathUtils.clamp(offset.z*scale,-.16,.16);
   const flex=new Vector3(x,y,z),radians=flex.length();
   local.copy(shin).multiply(new Quaternion().setFromAxisAngle(flex.normalize(),radians)).multiply(limb.rotation);
  }
  const loose=shin.multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),.24)).multiply(limb.rotation);
  limb.foot.quaternion.copy(loose.slerp(local,plant));
  limb.foot.updateWorldMatrix(false,true);
 }
 /** Pose crossfades may preserve endpoints but reintroduce axial knee rotation.
  * Refit the current triangle after the on-foot blend without moving its joints. */
 alignLegs(rig:Rig,weight=1){
  if(weight<=0)return;
  for(const limb of rig.legs){const hip=limb.upper.getWorldPosition(new Vector3()),target=limb.foot.getWorldPosition(new Vector3());
   const pole=limb.knee.getWorldPosition(new Vector3()).sub(hip),rotation=limb.foot.getWorldQuaternion(new Quaternion());
   const bones=[limb.upper,limb.knee,limb.foot],original=weight<1?bones.map(b=>b.quaternion.clone()):undefined;
   solveAnatomicalLimb(limb,target,pole,this.legAnatomy.get(limb.upper)!,rotation,1,MathUtils.degToRad(132));
   // Restore the authored walk's segment frames gradually, rather than dropping
   // this correction in a single frame when the recovery state clears.
   if(original){bones.forEach((bone,i)=>bone.quaternion.slerpQuaternions(original[i],bone.quaternion,weight));limb.upper.updateWorldMatrix(false,true);}
  }
 }
 private lift(probes:Probe[],floor:number,terrain:TerrainSampler|undefined,margin:number){
  const p=this.point;let lift=-Infinity;
  for(const {mesh,indices} of probes){
   this.contactVertices.setMesh(mesh);
   for(const i of indices){this.contactVertices.point(i,p);
    let height=floor;
    if(terrain){const iCell=Math.round(p.x/.35),jCell=Math.round(p.z/.35),x=iCell*.35,z=jCell*.35;
     // Inside the park both signed cell indices fit 16 bits. Outliers
     // retain the original, untruncated world coordinate key.
     const key=iCell>=-32768&&iCell<=32767&&jCell>=-32768&&jCell<=32767
      ?(iCell<<16)|(jCell&65535):x+','+z;
     let ground=this.groundCache.get(key);
     if(!ground){
      ground=terrain.sampleGround(x,z,createGroundSample(),floor);
      this.groundCache.set(key,ground);
     }
     height=ground.height;if(ground.normal.y>.2)height-=(ground.normal.x*(p.x-x)+ground.normal.z*(p.z-z))/ground.normal.y;
    }
    lift=Math.max(lift,height+margin-p.y);
   }
  }
  return Number.isFinite(lift)?lift:0;
 }
 apply(rig:Rig,p:RidePose,terrain?:TerrainSampler){
  if(!p.crashMotion||!p.crashKind)return;
  // Settling starts after impact; this reaches full support over about .35 s.
  const weight=MathUtils.smoothstep(p.crashSettle,0,.25)*(1-MathUtils.smoothstep(p.crashRecovery,0,.20));
  if(weight<=0)return;
  this.groundCache.clear();
  const floor=p.y-p.airHeight,scale=rig.motionScale;
  rig.rider.updateWorldMatrix(true,false);rig.rider.updateMatrixWorld(true);
  // Large mascot faces need the same protective sideways head turn a human
  // naturally makes when lying face down; otherwise the nose supports the rig.
  if(scale<.75&&(p.crashKind===1||p.crashKind===4)){
   const head=rig.rider.getObjectByName('Head');
   if(head?.parent){const axis=new Vector3(0,1,0).transformDirection(rig.rider.matrixWorld),world=head.getWorldQuaternion(new Quaternion()).premultiply(new Quaternion().setFromAxisAngle(axis,(p.crashSide||1)*1.2*weight));
    head.quaternion.copy(head.parent.getWorldQuaternion(new Quaternion()).invert().multiply(world));rig.rider.updateMatrixWorld(true);
   }
  }
  const position=rig.rider.getWorldPosition(new Vector3());position.y+=this.lift(this.body,floor,terrain,.035)*weight;
  rig.rider.position.copy(rig.rider.parent?rig.rider.parent.worldToLocal(position):position);rig.rider.updateMatrixWorld(true);
  for(const [isLeg,limbs] of [[true,rig.legs],[false,rig.arms]] as const)for(const limb of limbs){
   const current=limb.foot.getWorldPosition(new Vector3()),target=current.clone();
   target.y=terrain?terrain.sampleGround(target.x,target.z,createGroundSample(),floor).height:floor;
   target.y+=(isLeg?.085:.075)*scale+.025;
   target.lerpVectors(current,target,weight);
   if(isLeg)this.solveLeg(rig,limb,target);else this.fitArm(rig,limb,target);
   // The torso and other limbs are current after the pelvis lift. Only this
   // chain moved, including the fingers or toes sampled by the contact probes.
   limb.upper.updateMatrixWorld(true);
   // Fit the actual boot/glove thickness, not just its ankle/wrist joint.
   const correction=this.lift((isLeg?this.shins:this.limbs).get(limb.foot)??[],floor,terrain,.03);
   if(correction>0){
    target.copy(limb.foot.getWorldPosition(new Vector3()));target.y+=correction*weight;
    if(isLeg)this.solveLeg(rig,limb,target);else this.fitArm(rig,limb,target);
    limb.upper.updateMatrixWorld(true);
   }
  }
 }
 /** Fit the support after silhouette clearance, so a boot cannot lift a planted
  * palm. Targets use the ground heading, never the rolling torso's axes. */
 recover(rig:Rig,p:RidePose,terrain?:TerrainSampler){
  const t=p.crashRecovery;if(!p.crashMotion||t<=0||t>=1)return;
  this.groundCache.clear();const scale=rig.motionScale,floor=p.y-p.airHeight;
  const heading=rig.root.getWorldQuaternion(new Quaternion());
  const forward=new Vector3(0,0,1).applyQuaternion(heading),right=new Vector3(1,0,0).applyQuaternion(heading);
  const point=(x:number,z:number,anchored=false)=>{
   const mount=anchored&&p.footMode===0?Math.max(.001,p.crashRelease):1;
   const at=new Vector3(p.x,floor,p.z).addScaledVector(right,p.crashLateral/mount+x*scale).addScaledVector(forward,p.crashForward/mount+z*scale);
   at.y=terrain?terrain.sampleGround(at.x,at.z,createGroundSample(),floor).height:floor;return at;
  };
  const back=p.crashKind===3,sit=back?MathUtils.smoothstep(t,.02,.17):0;
  const contacts=[...rig.legs.map((limb,i)=>{const step=recoveryFoot(t,i,p.crashSide||1),side=i===0?1:-1;
   // When sitting up from the back, both heels are already ahead of the
   // pelvis. Keep them there until they can take weight under the hips.
   const trailing=side===(p.crashSide||1);
   const forwardStep=back&&trailing ? .20-.32*MathUtils.smoothstep(t,.18,.43) : step.forward;
   const target=point(side*.18,forwardStep,true);
   const heelLift=step.heelLift*scale;
   target.y+=heelLift;
   return {limb,weight:Math.max(step.plant,sit),target,rotation:heading.clone().multiply(limb.rotation),leg:true,ground:true,heelLift};
  }),...rig.arms.map((limb,i)=>{const hand=recoveryHand(t,i,p.crashSide||1),side=i===0?1:-1;
   const support=back?hand.plant*(1-MathUtils.smoothstep(t,.10,.22)):hand.plant;
   return {limb,weight:support,target:point(side*.32,back?-.18:.44),rotation:this.palms.has(limb.foot)?heading.clone().multiply(this.palms.get(limb.foot)!):undefined,leg:false,ground:true,heelLift:0};
  })];
  if(p.footMode===0){const i=(p.crashSide||1)>0?1:0,limb=rig.arms[i];
   if(limb){const target=rig.vehicle.localToWorld(this.handle.clone());contacts[2+i]={limb,target,weight:recoveryWheel(t).grip,rotation:undefined,leg:false,ground:false,heelLift:0};}
  }
  const grip=contacts.find(c=>!c.ground&&c.weight>0);
  if(grip){
   const shoulder=grip.limb.upper.getWorldPosition(new Vector3()),elbow=grip.limb.knee.getWorldPosition(new Vector3()),wrist=grip.limb.foot.getWorldPosition(new Vector3());
   const reach=shoulder.distanceTo(elbow)+elbow.distanceTo(wrist),toward=grip.target.clone().sub(shoulder).setY(0);
   const distance=Math.min(.10*scale,Math.max(0,toward.length()-reach*.7))*grip.weight;
   if(distance>0){const at=rig.rider.getWorldPosition(new Vector3()).add(toward.normalize().multiplyScalar(distance));rig.rider.position.copy(rig.rider.parent?rig.rider.parent.worldToLocal(at):at);rig.rider.updateMatrixWorld(true);}
  }
  // Measure shoe/glove thickness in the proposed support orientation. Imported
  // boots are not ankle points and differ substantially between the five rigs.
  for(const c of contacts){
   if(c.weight<=0||!c.ground)continue;
   const end=c.limb.foot,current=end.getWorldPosition(new Vector3()),saved=end.quaternion.clone();
   if(c.rotation){end.quaternion.copy(end.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(c.rotation));rig.rider.updateMatrixWorld(true);}
   const correction=this.lift(this.limbs.get(end)??[],floor,undefined,.025);
   c.target.y+=Math.max(.035*scale,current.y-floor+correction);
   end.quaternion.copy(saved);rig.rider.updateMatrixWorld(true);
  }
  if(p.footMode===0)for(let i=0;i<rig.legs.length;i++){
   const step=recoveryFoot(t,i,p.crashSide||1),c=contacts[i];
   c.target.lerp(rig.footTarget(i,p),step.pedal);c.target.y+=step.clearance*scale;c.ground=step.pedal===0;
  }
  let lower=0;
  for(const c of contacts){
   if(c.weight<=0)continue;
   const a=c.limb.upper.getWorldPosition(new Vector3()),b=c.limb.knee.getWorldPosition(new Vector3()),end=c.limb.foot.getWorldPosition(new Vector3());
   const reach=(a.distanceTo(b)+b.distanceTo(end))*.965,dx=a.x-c.target.x,dz=a.z-c.target.z;
   const limit=c.target.y+Math.sqrt(Math.max(.001,reach*reach-dx*dx-dz*dz));
   lower=Math.min(lower,(limit-a.y)*c.weight);
  }
  if(lower<0){
   // Once weight transfers to the pedals, release the ground crouch gradually.
   // A distant foot target crossing full extension must not snap the pelvis up.
   if(p.footMode===0)lower*=1-MathUtils.smoothstep(t,.80,.98);
   lower=Math.max(lower,this.lift(this.body,floor,terrain,.025));
   const at=rig.rider.getWorldPosition(new Vector3());at.y+=Math.min(0,lower);
   rig.rider.position.copy(rig.rider.parent?rig.rider.parent.worldToLocal(at):at);rig.rider.updateMatrixWorld(true);
  }
  // The support reach must not fold the pelvis below the ankles. Settle into
  // a crouch above the boots; short mascot rigs retain their own scale.
  const hips=rig.rider.getObjectByName('Hips');
  if(hips){const at=hips.getWorldPosition(new Vector3()),weight=MathUtils.smoothstep(t,.02,.16);
   // Stay low enough to reach the ground with the supporting hand. Raise
   // the pelvis as the lead foot takes weight and the rear heel steps in.
   const minimum=floor+scale*(.27+.40*MathUtils.smoothstep(t,.02,.215)+.09*MathUtils.smoothstep(t,.255,.48));
   const lift=Math.max(0,minimum-at.y)*weight;
   if(lift>0){const root=rig.rider.getWorldPosition(new Vector3());root.y+=lift;rig.rider.position.copy(rig.rider.parent?rig.rider.parent.worldToLocal(root):root);rig.rider.updateMatrixWorld(true);}
  }
  // Reach with the torso rather than dragging the hips across planted feet.
  // This keeps the grasp while the raised crouch protects the knees.
  if(grip){const spine=rig.rider.getObjectByName('Spine02')??rig.rider.getObjectByName('Spine');
   if(spine?.parent){const toward=grip.target.clone().sub(spine.getWorldPosition(new Vector3())).setY(0);
    if(toward.lengthSq()>1e-6){const axis=new Vector3(0,1,0).cross(toward.normalize()),world=spine.getWorldQuaternion(new Quaternion()).premultiply(new Quaternion().setFromAxisAngle(axis,.85*grip.weight));
     spine.quaternion.copy(spine.parent.getWorldQuaternion(new Quaternion()).invert().multiply(world));rig.rider.updateMatrixWorld(true);
    }
   }
  }
  for(const c of contacts){
   if(c.weight<=0)continue;
   const current=c.limb.foot.getWorldPosition(new Vector3());
   c.target.lerpVectors(current,c.target,c.weight);
   if(c.leg)this.solveLeg(rig,c.limb,c.target,c.rotation,c.weight);else this.fitArm(rig,c.limb,c.target,c.rotation,c.weight);rig.rider.updateMatrixWorld(true);
   // Correct the actual sole/palm once more after IK rotates it.
   if(c.ground){const clearance=this.lift(this.limbs.get(c.limb.foot)??[],floor,terrain,.025);
    c.target.y+=(clearance+c.heelLift)*(clearance>0?1:c.weight);
    if(c.leg)this.solveLeg(rig,c.limb,c.target,c.rotation,c.weight);else this.fitArm(rig,c.limb,c.target);}
   rig.rider.updateMatrixWorld(true);
  }
  // A still-folded trailing knee/boot must also clear the ground while the
  // support lowers the pelvis. Fit the limb, never lift all contacts again.
  for(const c of contacts){
   const clearance=this.lift((c.leg?this.shins:this.limbs).get(c.limb.foot)??[],floor,terrain,.025);
   if(clearance<=0)continue;
   const target=c.limb.foot.getWorldPosition(new Vector3());target.y+=clearance;
   if(c.leg)this.solveLeg(rig,c.limb,target,c.rotation,c.weight);else this.fitArm(rig,c.limb,target);rig.rider.updateMatrixWorld(true);
  }
 }
}
