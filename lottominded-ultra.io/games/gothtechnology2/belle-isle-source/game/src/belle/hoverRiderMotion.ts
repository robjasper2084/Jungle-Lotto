import * as T from 'three';
import {RiderPresence,articulationStrength} from './riderPresence.ts';
import type {HoverPose} from './hoverController.ts';
import {fitHoverHands} from './hoverHands.ts';
import {fitHoverGrips,FITTED_WRIST,type GripPressure} from './hoverGrip.ts';

const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const damp=(value:number,target:number,rate:number,dt:number)=>target+(value-target)*Math.exp(-rate*dt);
const pulse=(age:number,rate:number)=>Number.isFinite(age)?age*rate*Math.exp(1-age*rate):0;
const finitePose=(p:HoverPose)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)&&Number.isFinite(p.heading)&&Number.isFinite(p.speed)&&Number.isFinite(p.lift)&&Number.isFinite(p.pitch)&&Number.isFinite(p.roll);

export interface HoverRiderPose {lean:number;pitch:number;compression:number;headPitch:number;headRoll:number;look:number}

/** Secondary body reactions follow simulation time and measured vehicle motion, not a looping clip. */
export class HoverRiderMotion {
 readonly pose:HoverRiderPose={lean:0,pitch:0,compression:0,headPitch:0,headRoll:0,look:0};
 private ready=false;private sync=true;
 private x=0;private z=0;private heading=0;private lift=0;private landed=true;
 private vx=0;private vz=0;private forwardAcceleration=0;private lateralAcceleration=0;private verticalAcceleration=0;private yawRate=0;
 private takeoffAge=Infinity;private landingAge=Infinity;private descent=0;private landingStrength=0;
 private seed(p:HoverPose,landed:boolean){this.x=p.x;this.z=p.z;this.heading=p.heading;this.lift=p.lift;this.landed=landed;this.vx=this.vz=0;this.ready=true;}
 private zero(){const p=this.pose;p.lean=p.pitch=p.compression=p.headPitch=p.headRoll=p.look=0;this.forwardAcceleration=this.lateralAcceleration=this.verticalAcceleration=this.yawRate=0;this.takeoffAge=this.landingAge=Infinity;this.descent=this.landingStrength=0;}
 reset(p:HoverPose,landed:boolean){this.zero();this.ready=false;if(finitePose(p))this.seed(p,landed);this.sync=!this.ready;return this.pose;}
 /** Input clearing can pause a ride; it must not turn a pause into a braking or landing impulse. */
 suspend(){this.sync=true;this.descent=0;}
 update(seconds:number,p:HoverPose,landed:boolean,steer:number,running:boolean,reducedMotion:boolean){
  if(!finitePose(p)){this.zero();this.ready=false;this.sync=true;return this.pose;}
  if(reducedMotion){this.zero();this.seed(p,landed);this.sync=true;return this.pose;}
  if(!running){this.sync=true;return this.pose;}
  const dt=clamp(Number.isFinite(seconds)?seconds:0,0,.12);if(dt===0)return this.pose;
  if(!this.ready||Math.hypot(p.x-this.x,p.z-this.z)>8){this.reset(p,landed);}
  let forward=0;
  if(this.sync){const vx=(p.x-this.x)/dt,vz=(p.z-this.z)/dt;this.seed(p,landed);this.vx=vx;this.vz=vz;forward=vx*Math.sin(p.heading)+vz*Math.cos(p.heading);this.forwardAcceleration=this.lateralAcceleration=this.verticalAcceleration=this.yawRate=0;this.sync=false;}
  else{
   const vx=(p.x-this.x)/dt,vz=(p.z-this.z)/dt,sin=Math.sin(p.heading),cos=Math.cos(p.heading),ax=(vx-this.vx)/dt,az=(vz-this.vz)/dt;
   forward=vx*sin+vz*cos;
   // Filter the impulse before bounding the pose: an immediate drone stop must
   // produce the same body response at 30, 60 or 120 Hz.
   this.forwardAcceleration=damp(this.forwardAcceleration,ax*sin+az*cos,9,dt);
   this.lateralAcceleration=damp(this.lateralAcceleration,-ax*cos+az*sin,9,dt);
   this.verticalAcceleration=damp(this.verticalAcceleration,(p.lift-this.lift)/dt,9,dt);
   this.yawRate=damp(this.yawRate,Math.atan2(Math.sin(p.heading-this.heading),Math.cos(p.heading-this.heading))/dt,9,dt);
   this.vx=vx;this.vz=vz;
   // Retain only a recent descent impulse (125 ms decay time), not the fastest
   // dive since takeoff. A settled hover followed by a gentle landing is gentle.
   this.descent=Math.max(this.descent*Math.exp(-8*dt),Math.max(0,-p.lift));
   if(this.landed&&!landed){this.takeoffAge=0;this.descent=0;}
   if(!this.landed&&landed){this.landingAge=0;this.landingStrength=clamp(this.descent/5,.3,1);this.descent=0;}
  }
  this.x=p.x;this.z=p.z;this.heading=p.heading;this.lift=p.lift;this.landed=landed;
  this.takeoffAge+=dt;this.landingAge+=dt;
  const takeoff=pulse(this.takeoffAge,7),landing=pulse(this.landingAge,8)*this.landingStrength,speed=clamp(Math.abs(forward)/24,0,1);
  const turnAcceleration=-this.yawRate*forward,sideAcceleration=this.lateralAcceleration-turnAcceleration,fall=clamp(-p.lift/5,0,1);
  const lean=clamp(Math.atan2(turnAcceleration,9.81)*.34-sideAcceleration*.0045,-.24,.24);
  const pitch=clamp(speed*speed*.065-this.forwardAcceleration*.005+fall*.02-takeoff*.045+landing*.06,-.10,.20);
  const compression=clamp(Math.max(0,this.verticalAcceleration)*.0025+fall*.012+takeoff*.018+landing*.055,0,.085);
  const state=this.pose;
  state.lean=damp(state.lean,lean,8,dt);state.pitch=damp(state.pitch,pitch,8,dt);state.compression=damp(state.compression,compression,12,dt);
  state.headPitch=damp(state.headPitch,-state.pitch*.65-p.pitch*.45,9,dt);
  state.headRoll=damp(state.headRoll,-state.lean*.65-p.roll*.5,9,dt);
  state.look=damp(state.look,-clamp(Number.isFinite(steer)?steer:0,-1,1)*(.035+.09*speed),9,dt);
  return state;
 }
}

interface BoneRest {bone:T.Bone;position:T.Vector3;quaternion:T.Quaternion;scale:T.Vector3}
interface Limb {upper:T.Bone;lower:T.Bone;end:T.Bone;anchor:T.Object3D;clavicle?:T.Bone;wristBind?:T.Quaternion;contact:T.Vector3;orientation:T.Quaternion}
type RigParts={seat:T.Object3D;hips:T.Bone;spine:T.Bone;chest:T.Bone;head:T.Bone;arms:[Limb,Limb];legs:[Limb,Limb];bones:T.Bone[]};
export interface HoverRiderDiagnostics extends HoverRiderPose {handError:number;footError:number;contacts:number}

function boneName(b:T.Object3D){return b.name.replace(/_\d+$/,'');}
function matchAnchors(a:T.Bone,b:T.Bone,first:T.Object3D,second:T.Object3D):[T.Object3D,T.Object3D]{
 const pa=a.getWorldPosition(new T.Vector3()),pb=b.getWorldPosition(new T.Vector3()),p1=first.getWorldPosition(new T.Vector3()),p2=second.getWorldPosition(new T.Vector3());
 // The authored sockets and skeleton use opposite L/R conventions. Spatial
 // assignment avoids crossed hands and remains valid if exporter names change.
 return pa.distanceToSquared(p1)+pb.distanceToSquared(p2)<pa.distanceToSquared(p2)+pb.distanceToSquared(p1)?[first,second]:[second,first];
}

/** Refits the existing rider skin and sockets without adding model nodes or materials. */
export class HoverRiderRig {
 readonly motion=new HoverRiderMotion();
 private presence=new RiderPresence();
 readonly diagnostics:HoverRiderDiagnostics={lean:0,pitch:0,compression:0,headPitch:0,headRoll:0,look:0,handError:0,footError:0,contacts:0};
 private rests:BoneRest[];
 private model:T.Object3D;private parts:RigParts;
 private gloves?:T.SkinnedMesh;
 private readonly fittedGeometry:T.BufferGeometry[]=[];
 dispose(){for(const g of this.fittedGeometry)g.dispose();this.fittedGeometry.length=0;}
 private bank=0;
 private brace=0;
 private turn=0;
 private hipsRest:T.Vector3;
 private hipsScale=1;
 private v0=new T.Vector3();private v1=new T.Vector3();private v2=new T.Vector3();private v3=new T.Vector3();private v4=new T.Vector3();private v5=new T.Vector3();private v6=new T.Vector3();private v7=new T.Vector3();
 private target=new T.Vector3();private anchorPosition=new T.Vector3();private endScale=new T.Vector3();
 private q0=new T.Quaternion();private q1=new T.Quaternion();private q2=new T.Quaternion();private desiredOrientation=new T.Quaternion();private identity=new T.Quaternion();private rotation=new T.Euler(0,0,0,'YXZ');
 private constructor(model:T.Object3D,parts:RigParts){
  this.model=model;this.parts=parts;
  this.rests=parts.bones.map(bone=>({bone,position:bone.position.clone(),quaternion:bone.quaternion.clone(),scale:bone.scale.clone()}));
  // The export marker is above the nose of the saddle. On the fitted
  // bike, centre the pelvis over the flat cushion behind the tank.
  const saddle=parts.seat.getWorldPosition(this.v0);
  if(fitHoverGrips(model)){
   parts.seat.localToWorld(saddle.set(0,-.030,-.160));
  }else{
   saddle.add(this.v1.set(0,.045,.075).applyQuaternion(model.getWorldQuaternion(this.q0)));
  }
  this.hipsRest=parts.hips.parent!.worldToLocal(saddle).clone();
  this.hipsScale=parts.hips.parent!.getWorldScale(this.v0).y;
  for(const chain of [...parts.arms,...parts.legs]){
   chain.orientation.copy(chain.anchor.getWorldQuaternion(this.q0)).invert().multiply(chain.end.getWorldQuaternion(this.q1));
   if(this.calibrateContact(chain,parts.legs.includes(chain)))this.diagnostics.contacts++;
  }
  const grips=this.fitGloves();
  if(this.gloves&&grips){
   // Pitch each boot around the calibrated contact, so the toe follows
   // the slight slope of the board while retaining the heel pivot.
   const slope=this.q0.setFromAxisAngle(this.v0.set(1,0,0),.060);
   for(const leg of parts.legs)leg.orientation.premultiply(slope);
   this.apply(this.motion.pose);
   fitHoverHands(this.gloves,grips);
   this.fitSeatedClothing();
  }
 }
 /** Fit the inner trouser panels to the measured saddle crown and side
  * fairings once, in the seated rest pose. Transfer the adjustment back
  * to the bind mesh so the folds move with the thigh and shin bones. */
 private fitSeatedClothing(){
  const mesh=this.model.getObjectByName('Hero_Body') as T.SkinnedMesh;
  if(!mesh?.isSkinnedMesh)return;
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
  const local=new T.Matrix4().copy(this.model.matrixWorld).invert().multiply(mesh.matrixWorld);
  const root=local.clone().multiply(mesh.bindMatrixInverse);
  mesh.skeleton.update();
  const palette=mesh.skeleton.boneMatrices;
  if(!palette)return;
  const axes=mesh.skeleton.bones.map((_,i)=>{
   const pose=new T.Matrix4().fromArray(palette,i*16);
   return new T.Matrix3().setFromMatrix4(pose.premultiply(root).multiply(mesh.bindMatrix));
  });
  const leg=mesh.skeleton.bones.map(b=>boneName(b).startsWith('Thigh_')?1:boneName(b).startsWith('Shin_')?2:0);
  const delta=new T.Vector3(),point=new T.Vector3(),blend=new T.Matrix3();
  const smooth=T.MathUtils.smoothstep;
  for(let i=0;i<position.count;i++){
   const bone=leg[skinIndex.getX(i)];
   if(!bone)continue;
   mesh.getVertexPosition(i,point).applyMatrix4(local);
   const x=Math.abs(point.x),y=point.y,z=point.z;
   delta.set(0,0,0);
   if(bone===1&&x<.21&&z<-.19&&y<.86){
    const crown=.786-1.95*x*x+.019*smooth(z,-.33,-.22);
    const influence=(1-smooth(x,.135,.21))*(1-smooth(z,-.25,-.19));
    delta.y=Math.max(0,crown-y+.18*(y-.69))*influence;
   }else if(bone===2&&x<.37&&y>.35&&y<.68){
    const fairing=.339+.26*(x-.295);
    const influence=smooth(y,.35,.44)*(1-smooth(y,.575,.68));
    delta.x=Math.sign(point.x)*Math.max(0,fairing-x)*influence;
   }
   if(delta.lengthSq()<1e-10)continue;
   blend.elements.fill(0);
   for(let j=0;j<4;j++){
    const weight=skinWeight.getComponent(i,j);
    if(!weight)continue;
    const transform=axes[skinIndex.getComponent(i,j)].elements;
    for(let k=0;k<9;k++)blend.elements[k]+=transform[k]*weight;
   }
   delta.applyMatrix3(blend.invert());
   point.fromBufferAttribute(position,i).add(delta);
   position.setXYZ(i,point.x,point.y,point.z);
  }
  mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();
 }
 /** Exporter L/R is reversed. Use the matched handle, including in cockpit view. */
 elbow(side:number){
  const [a,b]=this.parts.arms;
  return (a.anchor.position.x*side>0?a:b).lower;
 }
 /** Align the measured jacket cap and elbow crease to the socket and hinge.
  * The export scaled the bone offsets but left the suit in model units.
  * Adjust each instance's bind transforms once instead of compressing a
  * strip of fabric above the elbow on every sleeve. */
 private fitJacket(mesh:T.SkinnedMesh){
  const {arms,chest}=this.parts;
  const panels=['Hero_Head','Hero_Body','Hero_UpperArms','Hero_Arms'].map(n=>this.model.getObjectByName(n) as T.SkinnedMesh);
  const skin=mesh.skeleton;
  if(!panels.every(p=>p?.isSkinnedMesh&&p.geometry.attributes.skinIndex&&p.geometry.attributes.skinWeight))return false;
  const bind=(b:T.Bone)=>skin.boneInverses[skin.bones.indexOf(b)].clone().invert();
  const relative=(b:T.Bone)=>new T.Quaternion().setFromRotationMatrix(
   new T.Matrix4().extractRotation(bind(b.parent as T.Bone).invert().multiply(bind(b))));
  const rest=(b:T.Bone)=>this.rests.find(r=>r.bone===b)!;
  for(const arm of arms){
   if(!arm.clavicle)continue;
   // The socket belongs inside the deltoid. Keep its distance to the
   // sternum fixed so protraction moves the whole shoulder together.
   rest(arm.clavicle).position.add(new T.Vector3(0,.124,.011));
   rest(arm.upper).position.multiplyScalar(1.095);
   rest(arm.upper).quaternion.copy(relative(arm.upper));
   rest(arm.lower).quaternion.copy(relative(arm.lower));
   arm.wristBind=relative(arm.end);
  }
  const indices=(side:number)=>{
   const arm=arms.find(a=>a.anchor.position.x*side>0)!;
   return [chest,arm.upper,arm.lower,arm.end].map(j=>skin.bones.indexOf(j));
  };
  const sides=[indices(-1),indices(1)];
  const smooth=T.MathUtils.smoothstep;
  for(const panel of panels){
   panel.geometry=panel.geometry.clone();this.fittedGeometry.push(panel.geometry);
   const {position,skinIndex,skinWeight}=panel.geometry.attributes;
   const sleeve=panel===panels[2]||panel===mesh;
   const tint=panel===mesh?new T.BufferAttribute(new Float32Array(position.count*3),3):undefined;
   for(let i=0;i<position.count;i++){
    const signed=position.getX(i),x=Math.abs(signed),y=position.getY(i),z=position.getZ(i);
    const [torso,shoulder,elbow,wrist]=sides[signed>0?1:0];
    // All four primitives share this field, including the vest's yoke.
    // Keep neck motion out of the coat and blend the arm into the chest.
    const amount=sleeve?1:smooth(x,.086,.157)*smooth(y,1.23,1.36)*(1-smooth(y,1.645,1.724));
    if(!amount)continue;
    const along=.716*(x-.445)-.698*(y-1.32);
    const lower=smooth(along,-.113,.105);
    const arm=smooth(x,.172,.364);
    const cuff=.6*x-y+.45*z+.820;
    const hand=sleeve?smooth(cuff,-.035,.037):0;
    // Only the officer's glove material enables these colors. Keep the
    // same cloth weave and shading on both sides of the split elbow.
    if(tint){
     const glove=smooth(cuff,-.033,-.009);
     tint.setXYZ(i,1-.98*glove,1-.92*glove,1-.80*glove);
    }
    if(amount<1){
     // Preserve the existing skin along the collar and sides.
     let best=0;
     for(let j=0;j<4;j++){
      if(skinIndex.getComponent(i,j)===torso){best=j;break;}
      if(skinWeight.getComponent(i,j)<skinWeight.getComponent(i,best))best=j;
     }
     skinIndex.setComponent(i,best,torso);
     let sum=0;
     for(let j=0;j<4;j++)if(j!==best){
      const w=skinWeight.getComponent(i,j)*(1-amount);skinWeight.setComponent(i,j,w);sum+=w;
     }
     skinWeight.setComponent(i,best,1-sum);
    }else{
     skinIndex.setXYZW(i,torso,shoulder,elbow,wrist);
     skinWeight.setXYZW(i,1-arm,arm*(1-lower),arm*lower*(1-hand),arm*lower*hand);
    }
    const cap=smooth(x,.16,.323)*smooth(y,1.427,1.599)*(1-smooth(y,1.628,1.72));
    if(cap)position.setY(i,y-.029*cap);
    if(sleeve){
     // Follow the forearm centreline as the jacket narrows to the glove.
     const taper=smooth(along,.012,.248)*(1-hand);
     position.setXYZ(i,signed-Math.sign(signed)*.014*taper,position.getY(i)+.013*taper,z-.074*taper);
    }
   }
   if(tint)panel.geometry.setAttribute('color',tint);
   panel.geometry.computeBoundingSphere();panel.geometry.computeBoundingBox();
  }
  for(const skeleton of new Set(panels.map(p=>p.skeleton))){
   skeleton.boneInverses=skeleton.boneInverses.slice();
   for(const side of [-1,1]){
    const [,upper,lower]=sides[side>0?1:0];
    for(const [joint,x,y,z] of [[upper,.231,1.523,-.19],[lower,.438,1.32,-.19]]){
     const origin=skeleton.boneInverses[joint].clone().invert();
     skeleton.boneInverses[joint]=origin.setPosition(side*x,y,z).invert();
    }
   }
  }
  return true;
 }
 private fitGloves(){
  const mesh=this.model.getObjectByName('Hero_Arms') as T.SkinnedMesh|undefined;
  if(!mesh?.isSkinnedMesh||mesh.geometry.morphAttributes.position)return;
  if(!mesh.geometry.attributes.skinIndex||!mesh.geometry.attributes.skinWeight||!mesh.geometry.attributes.normal||!mesh.geometry.attributes.uv)return;
  if(!this.parts.arms.every(arm=>mesh.skeleton.bones.includes(arm.end)))return;
  if(!this.fitJacket(mesh))return;
  const {skinIndex,skinWeight}=mesh.geometry.attributes;
  const gloves=this.parts.arms.map(arm=>{
   const index=mesh.skeleton.bones.indexOf(arm.end),side=Math.sign(arm.anchor.position.x);
   const toWrist=mesh.skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
   // Knuckle row runs down bind-space Z in this asset. Align it to the
   // fitted bar's local axle before solving the wrist behind the grip.
   const row=new T.Vector3(0,0,1).transformDirection(toWrist).applyQuaternion(arm.orientation);
   const axle=new T.Vector3(1,0,0);
   arm.orientation.premultiply(new T.Quaternion().setFromUnitVectors(row,new T.Vector3(-side,0,0)));
   arm.orientation.premultiply(new T.Quaternion().setFromAxisAngle(axle,-.234));
   const scale=arm.end.getWorldScale(new T.Vector3()).divide(arm.anchor.getWorldScale(new T.Vector3()));
   // Use the same cuff centre in both views. In this export the hand's
   // weighted bounds include the jacket and pull the wrist below the grip.
   const wrist=new T.Vector3(...FITTED_WRIST);
   arm.contact.copy(wrist).negate().applyQuaternion(arm.orientation.clone().invert()).divide(scale);
   const toGrip=new T.Matrix4().compose(wrist,arm.orientation,scale).multiply(toWrist);
   const weight=(i:number)=>{
    for(let j=0;j<4;j++)if(skinIndex.getComponent(i,j)===index)return skinWeight.getComponent(i,j);
    return 0;
   };
   return {side,index,toGrip,weight,elbow:arm.lower,wrist:arm.end};
  });
  // Fit the sleeve once in the rest pose. Cancel the scale at the wrist
  // so the hand keeps its fitted volume and both contacts remain invariant.
  const sleeveFit=0.94;
  for(const arm of this.parts.arms){
   this.rests.find(r=>r.bone===arm.upper)!.scale.multiplyScalar(sleeveFit);
   this.rests.find(r=>r.bone===arm.end)!.scale.multiplyScalar(1/sleeveFit);
  }
  this.gloves=mesh;
  return gloves;
 }
 static create(model:T.Object3D){
  const bones:T.Bone[]=[],objects:T.Object3D[]=[];model.updateMatrixWorld(true);
  model.traverse(o=>{if((o as T.Bone).isBone)bones.push(o as T.Bone);else objects.push(o);});
  const bone=(name:string)=>bones.find(b=>boneName(b)===name),anchor=(name:string)=>objects.find(o=>boneName(o)===name);
  const hips=bone('Hips'),spine=bone('Spine'),chest=bone('Chest'),head=bone('Head');
  const leftHand=bone('Hand_L'),rightHand=bone('Hand_R'),leftFoot=bone('Foot_L'),rightFoot=bone('Foot_R');
  const seat=anchor('SeatAnchor'),gripA=anchor('Grip_L'),gripB=anchor('Grip_R'),footA=anchor('Foot_L'),footB=anchor('Foot_R');
  if(!seat||!hips||!spine||!chest||!head||!leftHand||!rightHand||!leftFoot||!rightFoot||!gripA||!gripB||!footA||!footB)return;
  const grips=matchAnchors(leftHand,rightHand,gripA,gripB),feet=matchAnchors(leftFoot,rightFoot,footA,footB);
  const limb=(side:'L'|'R',leg:boolean,target:T.Object3D):Limb|undefined=>{
   const upper=bone((leg?'Thigh_':'UpperArm_')+side),lower=bone((leg?'Shin_':'ForeArm_')+side),end=bone((leg?'Foot_':'Hand_')+side);
   if(!upper||!lower||!end||lower.parent!==upper||end.parent!==lower)return;
   return{upper,lower,end,anchor:target,clavicle:leg?undefined:bone('Shoulder_'+side),contact:new T.Vector3(),orientation:new T.Quaternion()};
  };
  const al=limb('L',false,grips[0]),ar=limb('R',false,grips[1]),ll=limb('L',true,feet[0]),lr=limb('R',true,feet[1]);
  if(!al||!ar||!ll||!lr)return;
  return new HoverRiderRig(model,{seat,hips,spine,chest,head,arms:[al,ar],legs:[ll,lr],bones});
 }
 private calibrateContact(chain:Limb,foot:boolean){
  const bounds=new T.Box3(),point=new T.Vector3();
  this.model.traverse(object=>{
   const mesh=object as T.SkinnedMesh;if(!mesh.isSkinnedMesh||object.name==='Hero_FPVArms')return;
   const index=mesh.skeleton.bones.indexOf(chain.end);if(index<0)return;
   const positions=mesh.geometry.attributes.position,joints=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;if(!positions||!joints||!weights)return;
   mesh.skeleton.update();
   for(let i=0;i<positions.count;i++){
    let belongs=false;for(let j=0;j<4;j++)if(joints.getComponent(i,j)===index&&weights.getComponent(i,j)>.5){belongs=true;break;}
    if(belongs){mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);bounds.expandByPoint(point);}
   }
  });
  if(bounds.isEmpty())return false;
  bounds.getCenter(point);
  // Glove volume centres sit on the grips; the boot sole sits on its support.
  // Calibrate once from the authored skin, rather than pinning a wrist/ankle
  // origin inside the bar/platform or stretching a limb to compensate.
  if(foot)point.y=bounds.min.y+(bounds.max.y-bounds.min.y)*.05;
  chain.contact.copy(chain.end.worldToLocal(point));return true;
 }
 reset(p:HoverPose,landed:boolean){this.bank=this.brace=this.turn=0;this.gloves?.morphTargetInfluences?.fill(0);this.motion.reset(p,landed);this.presence.reset();this.apply(this.motion.pose,0);}
 suspend(){this.motion.suspend();}
 update(dt:number,p:HoverPose,landed:boolean,steer:number,running:boolean,reducedMotion:boolean,pressure?:GripPressure){
  const base=this.motion.update(dt,p,landed,steer,running,reducedMotion);
  this.presence.update(dt,base,p,running,reducedMotion);
  if(reducedMotion||!finitePose(p))this.bank=this.brace=this.turn=0;
  else if(running&&Number.isFinite(dt)){
   const elapsed=clamp(dt,0,.12);
   this.bank=damp(this.bank,landed?0:clamp(p.roll/.34,-1,1),11,elapsed);
   this.turn=damp(this.turn,Number.isFinite(steer)?clamp(steer,-1,1):0,13,elapsed);
   // Brace on deceleration or landing. Release more slowly than the fork settles.
   const load=clamp(base.compression*12+Math.max(0,base.pitch-.055)*5,0,1);
   this.brace=damp(this.brace,load,load>this.brace?14:6,elapsed);
  }
  const values=this.gloves?.morphTargetInfluences,indices=this.gloves?.morphTargetDictionary;
  if(running&&values&&indices){values[indices.left]=pressure?.left??0;values[indices.right]=pressure?.right??0;}
  this.apply(base,1);
  // Never stretch a limb to obtain a stronger pose. Keep the original IK as the fallback.
  for(let attempt=0;attempt<2;attempt++){
   const strength=articulationStrength(this.diagnostics.handError,this.diagnostics.footError,attempt);
   if(strength===1)break;this.apply(base,strength);
  }
 }
 private rotate(bone:T.Bone,pitch:number,yaw:number,roll:number){bone.quaternion.multiply(this.q0.setFromEuler(this.rotation.set(pitch,yaw,roll,'YXZ')));}
 private apply(base:HoverRiderPose,strength=0){
  const a=this.presence.pose;
  const pitch=T.MathUtils.lerp(base.pitch,a.pitch,strength),compression=T.MathUtils.lerp(base.compression,a.compression,strength);
  const hipLean=T.MathUtils.lerp(base.lean,a.hipLean,strength),chestLean=T.MathUtils.lerp(base.lean,a.chestLean,strength);
  const headPitch=T.MathUtils.lerp(base.headPitch,a.headPitch,strength),headRoll=T.MathUtils.lerp(base.headRoll,a.headRoll,strength),look=T.MathUtils.lerp(base.look,a.look,strength);
  for(let i=0;i<this.rests.length;i++){const r=this.rests[i];r.bone.position.copy(r.position);r.bone.quaternion.copy(r.quaternion);r.bone.scale.copy(r.scale);}
  const {hips,spine,chest,head,arms,legs}=this.parts;
  const fitted=this.gloves?strength:0;
  const shift=this.bank*fitted,brace=this.brace*fitted,turn=this.turn*fitted;
  hips.position.x=this.hipsRest.x-(hipLean*(.025+.02*strength)+shift*.015)/this.hipsScale;
  hips.position.y=this.hipsRest.y-Math.min(compression,this.gloves?.005:.012)/this.hipsScale;
  hips.position.z=this.hipsRest.z+pitch*.03/this.hipsScale;
  this.rotate(hips,0,a.hipYaw*strength-.023*turn,hipLean*.08+.016*shift);
  this.rotate(spine,.10+pitch*.55+.05*brace,0,chestLean*.52+this.bank*.055*strength);
  this.rotate(chest,pitch*.45+a.breath*(strength+fitted)+.022*brace,(a.chestYaw-a.hipYaw)*strength-.045*turn,chestLean*.40+.016*shift);
  this.rotate(head,headPitch-.055*brace-a.breath*fitted,look-.075*turn,headRoll-.043*shift);
  this.model.updateMatrixWorld(true);
  let handError=0,footError=0;
  this.elbowStrength=fitted;
  for(let i=0;i<2;i++)handError=Math.max(handError,this.solve(arms[i]));
  for(let i=0;i<2;i++)footError=Math.max(footError,this.solve(legs[i]));
  const d=this.diagnostics;d.lean=hipLean*.08+chestLean*.92;d.pitch=pitch+a.breath*strength;d.compression=compression;d.headPitch=headPitch;d.headRoll=headRoll;d.look=look;d.handError=handError;d.footError=footError;
 }
 private setWorldQuaternion(bone:T.Bone,world:T.Quaternion){bone.parent!.getWorldQuaternion(this.q2).invert();bone.quaternion.copy(this.q2.multiply(world));bone.updateMatrixWorld(true);}
 private elbowStrength=0;
 private solve(chain:Limb){
  const {upper,lower,end,anchor}=chain;
  anchor.getWorldPosition(this.anchorPosition);anchor.getWorldQuaternion(this.desiredOrientation).multiply(chain.orientation);
  end.getWorldScale(this.endScale);
  this.target.copy(chain.contact).multiply(this.endScale).applyQuaternion(this.desiredOrientation);
  this.target.negate().add(this.anchorPosition);
  if(chain.clavicle)this.protract(chain);
  upper.getWorldPosition(this.v0);lower.getWorldPosition(this.v1);end.getWorldPosition(this.v2);
  const l1=this.v0.distanceTo(this.v1),l2=this.v1.distanceTo(this.v2),distance=this.v0.distanceTo(this.target);
  if(l1<1e-6||l2<1e-6||distance<1e-6)return distance;
  const reach=clamp(distance,Math.abs(l1-l2)+1e-5,l1+l2-1e-5);
  this.v3.copy(this.target).sub(this.v0).normalize();
  // Project down and back in bike space. This keeps the elbows near the
  // ribs even while the handlebar and the shoulder line turn independently.
  if(chain.clavicle&&this.gloves){
   const side=Math.sign(anchor.position.x);
   // Let the inside elbow tuck while the opposite arm supports
   // the turn. Under braking both elbows open against the bar.
   const load=this.elbowStrength*this.brace,turn=this.elbowStrength*this.turn*side;
   this.v4.set(side*(.22+.10*load+.045*turn),-.65-.05*load,-1).applyQuaternion(this.model.getWorldQuaternion(this.q0));
  }else if(this.gloves){
   // Guide the knees around the cowling. The inside knee opens into
   // the turn and the outside leg loads the board without foot slip.
   const side=Math.sign(anchor.position.x);
   const flare=1.16-side*(this.bank*.16+this.turn*.04)+this.brace*.095;
   this.v4.set(side*flare,-.055*this.brace,1).applyQuaternion(this.model.getWorldQuaternion(this.q0));
  }else this.v4.copy(this.v1).sub(this.v0);
  this.v4.addScaledVector(this.v3,-this.v4.dot(this.v3));
  if(this.v4.lengthSq()<1e-10){this.v4.set(0,0,1).applyQuaternion(upper.getWorldQuaternion(this.q0));this.v4.addScaledVector(this.v3,-this.v4.dot(this.v3));}
  this.v4.normalize();
  if(chain.clavicle)this.v4.applyAxisAngle(this.v3,this.bank*(this.gloves?.08:.21));
  const along=(l1*l1-l2*l2+reach*reach)/(2*reach),height=Math.sqrt(Math.max(0,l1*l1-along*along));
  this.v5.copy(this.v0).addScaledVector(this.v3,along).addScaledVector(this.v4,height);
  this.v6.copy(this.v1).sub(this.v0).normalize();this.v7.copy(this.v5).sub(this.v0).normalize();
  this.q0.setFromUnitVectors(this.v6,this.v7);upper.getWorldQuaternion(this.q1);this.q0.multiply(this.q1);
  if(chain.wristBind){
   // A small outward roll opens the inside of the elbow. Combine it with
   // the shoulder swing before updating the child bones.
   this.q0.premultiply(this.q1.setFromAxisAngle(this.v7,Math.sign(anchor.position.x)*.174));
  }
  this.setWorldQuaternion(upper,this.q0);
  lower.getWorldPosition(this.v1);end.getWorldPosition(this.v2);
  this.v6.copy(this.v2).sub(this.v1).normalize();this.v7.copy(this.v0).addScaledVector(this.v3,reach).sub(this.v1).normalize();
  this.q0.setFromUnitVectors(this.v6,this.v7);lower.getWorldQuaternion(this.q1);this.q0.multiply(this.q1);
  if(chain.wristBind){
   // The hand stays aligned to the grip. Project only relative palm roll
   // onto the forearm axis, keeping bend and sideways motion at the wrist.
   this.q1.copy(this.q0);
   this.q0.copy(this.q1).multiply(chain.wristBind).invert().premultiply(this.desiredOrientation);
   const dot=this.q0.x*this.v7.x+this.q0.y*this.v7.y+this.q0.z*this.v7.z;
   const roll=2*Math.atan2(this.q0.w<0?-dot:dot,Math.abs(this.q0.w));
   this.q0.setFromAxisAngle(this.v7,clamp(.429*roll,-.62,.62)).multiply(this.q1);
  }
  this.setWorldQuaternion(lower,this.q0);
  this.setWorldQuaternion(end,this.desiredOrientation);
  this.v0.copy(chain.contact);end.localToWorld(this.v0);
  return this.v0.distanceTo(this.anchorPosition);
 }
 private protract(chain:Limb){
  const clavicle=chain.clavicle!;
  clavicle.getWorldPosition(this.v0);chain.upper.getWorldPosition(this.v1);chain.lower.getWorldPosition(this.v2);chain.end.getWorldPosition(this.v3);
  const shoulderLength=this.v0.distanceTo(this.v1),armReach=(this.v1.distanceTo(this.v2)+this.v2.distanceTo(this.v3))*.985,distance=this.v0.distanceTo(this.target);
  if(shoulderLength<1e-6||distance<1e-6||this.v1.distanceTo(this.target)<=armReach)return;
  this.v4.copy(this.v1).sub(this.v0).normalize();this.v5.copy(this.target).sub(this.v0).normalize();
  const angle=Math.acos(clamp(this.v4.dot(this.v5),-1,1));if(angle<1e-6)return;
  const reachableAngle=Math.acos(clamp((distance*distance+shoulderLength*shoulderLength-armReach*armReach)/(2*distance*shoulderLength),-1,1));
  const correction=clamp(angle-reachableAngle,0,.60);
  this.q0.setFromUnitVectors(this.v4,this.v5).slerp(this.identity,1-correction/angle);
  clavicle.getWorldQuaternion(this.q1);this.q0.multiply(this.q1);this.setWorldQuaternion(clavicle,this.q0);
 }
}
