import * as T from 'three';
import {boerboelRun} from './boerboelRun.ts';
import {boerboelTrot} from './boerboelTrot.ts';
import {strideTravel} from './dog-motion.ts';

const tau=2*Math.PI;
const {smoothstep,clamp}=T.MathUtils;
const ears=new WeakMap<T.BufferGeometry,T.BufferGeometry>();

/** The shipped folded ears share the head skin. Rotate their tips around
 * the two cartilage roots in bind space, leaving the cheek and skull fixed.
 * The two relative shapes share immutable mesh data across companion views. */
function fitEars(model:T.Object3D){
 const body=model.getObjectByName('Boerboel_Body');
 if(!(body instanceof T.SkinnedMesh))return;
 const src:T.BufferGeometry=body.geometry;
 if(src.morphAttributes.position||!src.attributes.normal)return;
 let g=ears.get(src);
 if(!g){
  const {position,normal}=src.attributes;
  const p=new T.Vector3(),n=new T.Vector3(),pivot=new T.Vector3(),q=new T.Quaternion(),angles=new T.Euler();
  g=new T.BufferGeometry();
  for(const [name,attr] of Object.entries(src.attributes))g.setAttribute(name,attr);
  g.setIndex(src.index);
  g.groups=src.groups.slice();
  g.morphTargetsRelative=true;
  g.morphAttributes.position=[];g.morphAttributes.normal=[];
  for(const side of [-1,1]){
   const delta=new T.BufferAttribute(new Float32Array(position.count*3),3);
   const normals=new T.BufferAttribute(new Float32Array(normal.count*3),3);
   delta.name=normals.name=side<0?'ear_L':'ear_R';
   pivot.set(side*.107,.872,.395);
   for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i);
    const w=smoothstep(p.x*side,.103,.126)*smoothstep(p.z,.35,.38)*(1-smoothstep(p.z,.475,.505))
     *smoothstep(p.y,.735,.765)*(1-smoothstep(p.y,.802,.89));
    if(!w)continue;
    q.setFromEuler(angles.set(.19*w,0,side*.108*w));
    n.copy(p).sub(pivot).applyQuaternion(q).add(pivot).sub(p);
    delta.setXYZ(i,n.x,n.y,n.z);
    p.fromBufferAttribute(normal,i);n.copy(p).applyQuaternion(q).sub(p);
    normals.setXYZ(i,n.x,n.y,n.z);
   }
   g.morphAttributes.position.push(delta);g.morphAttributes.normal.push(normals);
  }
  ears.set(src,g);
 }
 body.geometry=g;body.updateMorphTargets();
 return body.morphTargetInfluences;
}

// Transform the existing limb sockets from their mixer frame into the
// animated torso frame. Grounded legs retain the baked pad and toe paths.
class TorsoFrame {
 private before=new T.Matrix4();
 private parentInverse=new T.Quaternion();
 private pitch=new T.Quaternion();
 private x=new T.Vector3(1,0,0);
 private socket=new T.Vector3();
 private glide=new T.Vector3();
 private offset=new T.Matrix4();
 private correction=new T.Quaternion();
 private readonly chain:T.Object3D[];
 constructor(chain:T.Object3D[]){this.chain=chain;}
 private read(m:T.Matrix4){
  m.identity();
  for(const bone of this.chain){bone.updateMatrix();m.multiply(bone.matrix);}
  return m;
 }
 capture(){
  this.read(this.before);
  this.parentInverse.setFromRotationMatrix(this.before).invert().normalize();
 }
 // The diagonal trot and staggered gallop do not plant at the same
 // instant. Blending their rotations directly can sweep a planted foot
 // through the air. Solve to a single distance-matched pad in the YZ plane.
 plant(leg:Step,run:number,phase:number,rootY:number,mix:number){
  const {upper,lower,paw,front}=leg;
  const duration=T.MathUtils.lerp(boerboelTrot.planted,boerboelRun.planted,run);
  const landing=T.MathUtils.lerp(leg.trot,leg.landing,run);
  let time=(phase+1-landing)%1;
  if(time>.82)time--;
  const contact=mix*smoothstep(time,-.14,0)*(1-smoothstep(time,duration,duration+.14));
  if(contact<=0)return 0;
  const mid=front?T.MathUtils.lerp(.3122,.3292,run):T.MathUtils.lerp(-.4098,-.3988,run);
  const travel=strideTravel(run);
  const z=mid+travel*(duration*.5-clamp(time,-.022,duration+.022));
  const y=(front?.072:.152)-rootY;
  const hip=this.socket.copy(upper.position).applyMatrix4(this.before);
  const dz=z-hip.z,dy=y-hip.y;
  const a=lower.position.length(),b=paw.position.length(),d=Math.hypot(dy,dz);
  // Slide the scapula or hip in the skin when the pad would be beyond
  // reach. Keep both rigid segments and a small residual bend at extension.
  const span=clamp(d,Math.abs(a-b)+.001,a+b-.002);
  if(d>span){
   this.glide.set(0,dy,dz).multiplyScalar((d-span)/d).applyQuaternion(this.parentInverse);
   upper.position.addScaledVector(this.glide,contact);
  }
  const theta=Math.atan2(dz,dy);
  const bend=(front?-1:1)*Math.acos(clamp((span*span-a*a-b*b)/(2*a*b),-1,1));
  const angle=theta-Math.atan2(b*Math.sin(bend),a+b*Math.cos(bend));
  upper.quaternion.slerp(this.pitch.setFromAxisAngle(this.x,angle).premultiply(this.parentInverse),contact);
  lower.quaternion.slerp(this.pitch.setFromAxisAngle(this.x,bend),contact);
  paw.quaternion.slerp(this.pitch.setFromAxisAngle(this.x,(front?2.08319:3.22833)-angle-bend),contact);
  return contact;
 }
 solve(){
  this.read(this.offset).invert().multiply(this.before);
  this.correction.setFromRotationMatrix(this.offset);
 }
 maintain(bone:T.Object3D){
  bone.position.applyMatrix4(this.offset);
  bone.quaternion.premultiply(this.correction);
 }
}

type Step={upper:T.Object3D;lower:T.Object3D;paw:T.Object3D;side:number;front:boolean;landing:number;trot:number};

/** Land-only motion layered over the four-beat Blender action. All phases
 * use the same distance clock as pawInStance and the terrain solver. */
export class BoerboelGallop {
 private stride:Step[]=[];
 private bones:{bone:T.Object3D;position:T.Vector3;rotation:T.Quaternion}[]=[];
 private applied=false;
 private heading=NaN;
 private bank=0;
 private hipFrame:TorsoFrame;
 private chestFrame:TorsoFrame;
 private earWeights?:number[];
 static create(model:T.Object3D){
  const get=(name:string)=>model.getObjectByName(name);
  const pelvis=get('pelvis'),spine=get('spine'),chest=get('chest'),neck=get('neck'),head=get('head');
  if(!pelvis||!spine||!chest||!neck||!head)return;
  const limbs:Step[]=[];
  for(const [name,landing] of Object.entries(boerboelRun.landings)){
   const [end,side]=name.split('_');
   const upper=get(end+'_upper_'+side),lower=get(end+'_lower_'+side),paw=get(end+'_paw_'+side);
   if(!upper||!lower||!paw||lower.parent!==upper||paw.parent!==lower)return;
   const trot=boerboelTrot.landings[name as keyof typeof boerboelTrot.landings];
   limbs.push({upper,lower,paw,side:side==='L'?-1:1,front:end==='front',landing,trot});
  }
  return new BoerboelGallop(model,limbs,pelvis,spine,chest,neck,head,get('jaw'),get('tail'));
 }
 private readonly pelvis:T.Object3D;
 private readonly spine:T.Object3D;
 private readonly chest:T.Object3D;
 private readonly neck:T.Object3D;
 private readonly head:T.Object3D;
 private readonly jaw?:T.Object3D;
 private readonly tail?:T.Object3D;
 private constructor(model:T.Object3D,limbs:Step[],pelvis:T.Object3D,spine:T.Object3D,
  chest:T.Object3D,neck:T.Object3D,head:T.Object3D,jaw?:T.Object3D,tail?:T.Object3D){
  this.pelvis=pelvis;this.spine=spine;this.chest=chest;this.neck=neck;this.head=head;
  this.jaw=jaw;this.tail=tail;
  this.stride=limbs;
  this.earWeights=fitEars(model);
  this.hipFrame=new TorsoFrame([pelvis]);
  this.chestFrame=new TorsoFrame([pelvis,spine,chest]);
  const nodes=[pelvis,spine,chest,neck,head,jaw,tail,...limbs.flatMap(l=>[l.upper,l.lower,l.paw])];
  for(const bone of nodes)if(bone)this.bones.push({bone,position:new T.Vector3(),rotation:new T.Quaternion()});
 }
 restore(){
  if(!this.applied)return;
  for(const b of this.bones){b.bone.position.copy(b.position);b.bone.quaternion.copy(b.rotation);}
  this.earWeights?.fill(0);this.applied=false;
 }
 reset(){this.heading=NaN;this.bank=0;}
 apply(phase:number,weight:number,run:number,heading:number,speed:number,dt:number,reduced:boolean,barking:boolean){
  if(dt>0){
   const change=heading-this.heading;
   const yaw=Number.isFinite(change)?Math.atan2(Math.sin(change),Math.cos(change)):0;
   const turn=clamp(yaw/Math.max(dt,1/120)*speed/10,-1,1);
   this.bank+=(turn-this.bank)*(1-Math.exp(-10*dt));
   this.heading=heading;
  }
  if(weight<.001)return;
  this.applied=true;
  for(const b of this.bones){b.position.copy(b.bone.position);b.rotation.copy(b.bone.quaternion);}
  this.hipFrame.capture();this.chestFrame.capture();
  const drive=weight*(.72+.28*smoothstep(speed,3.2,6.6));
  const accent=reduced?0:drive;
  const turn=this.bank*accent;
  const angle=phase*tau;
  // Back rounds as the hind feet gather, then lengthens for the reach.
  // Opposed rolls carry the weight across the two staggered contacts.
  const gather=Math.cos(angle-.30*tau),load=Math.cos(angle-.05*tau);
  const sway=Math.sin(angle-.04*tau),compression=Math.cos(2*(angle-.062*tau));
  this.pelvis.rotateX(-.136*gather*drive);
  this.pelvis.rotateY(.056*sway*accent-.085*turn);
  this.pelvis.rotateZ(.049*load*accent+.04*turn);
  this.spine.rotateX(.096*gather*drive);
  this.spine.rotateY(-.043*sway*accent);
  this.spine.rotateZ(-.06*load*accent-.058*turn);
  this.chest.rotateX((.115*gather+.052*load+.029*compression)*drive);
  this.chest.rotateY(-.067*sway*accent-.056*turn);
  this.chest.rotateZ(.036*sway*accent-.075*turn);
  this.hipFrame.solve();this.chestFrame.solve();
  const mix=smoothstep(run,0,.014)*(1-smoothstep(run,.972,1))*(1-smoothstep(Math.abs(weight-run),.045,.25));
  const rootY=this.pelvis.parent!.position.y;
  for(const leg of this.stride){
   const {upper,lower,paw,side,front,landing}=leg;
   const frame=front?this.chestFrame:this.hipFrame;
   const free=mix>0?1-frame.plant(leg,run,phase,rootY,mix):1;
   frame.maintain(upper);
   // Clear the ground before folding the carpus or drawing the hock
   // under the belly. Return to the authored approach before touchdown.
   const t=(phase-landing+1)%1;
   const fold=smoothstep(t,.255,.455)*(1-smoothstep(t,.47,.7))*drive*free;
   const reach=smoothstep(t,.50,.68)*(1-smoothstep(t,.69,.885))*drive*free;
   upper.position.x+=side*(.023*fold+.009*reach);
   upper.position.z+=(front?-.021:.019)*fold;
   upper.rotateX((front?-.095:.105)*fold+(front?-.076:.05)*reach);
   lower.rotateX((front?-.13:.14)*fold);
   paw.rotateX((front?-.094:.072)*fold);
  }
  // Drop the neck on the catch and look into turns. Counter-rotate the
  // skull so the eyes stay level as the withers rise under the head.
  this.neck.rotateX((.23-.063*gather+.048*Math.sin(angle+.48))*drive);
  this.neck.rotateZ(-.12*turn);
  this.head.rotateX((-.116-.028*load-.026*compression)*drive);
  this.head.rotateY(.045*sway*accent+.087*turn);
  this.head.rotateZ(-.085*turn);
  if(!barking)this.jaw?.rotateX((.022+.014*Math.sin(angle-.42))*accent);
  this.tail?.rotateX((-.18+.13*Math.cos(angle-1.08))*accent);
  this.tail?.rotateZ(.255*accent*Math.sin(angle-.94)-.32*turn);
  if(this.earWeights){
   this.earWeights[0]=accent*(.55+.36*Math.cos(2*angle-.87)+.09*sway);
   this.earWeights[1]=accent*(.55+.36*Math.cos(2*angle-.39)-.09*sway);
  }
 }
}
