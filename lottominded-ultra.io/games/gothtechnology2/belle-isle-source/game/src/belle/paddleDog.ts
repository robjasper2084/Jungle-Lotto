import * as T from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {BoerboelExpression} from '../detroit/boerboelExpression.ts';
import {fitBoerboelBelly,fitBoerboelClip} from '../detroit/dog-motion.ts';
import type {PaddleFishingSession} from './paddleFishing.ts';
import {Finish} from './paddleModels.ts';
import type {PaddleKind,PaddlePhysics} from './paddlePhysics.ts';

// Local metres. Bridge the aft bungees on the kayak and the dry bag on
// the canoe. Both mats sit behind the stroke envelope and the casting hand.
const station={
 kayak:{top:.306,z:-.98,width:.54},
 canoe:{top:.402,z:-1.04,width:.56}
};
function platform(kind:PaddleKind){
 const {top:y,z,width:w}=station[kind],center=z-.155;
 const mount=new T.Group(),pad=new Finish();
 mount.name='Boerboel stern platform';
 pad.box(0x192427,[0,y-.021,center],[w,.026,.84],.012);
 pad.box(0x405353,[0,y-.007,center],[w-.016,.014,.826],.006);
 for(const sign of [-1,1]){
  const x=sign*(w*.5-.019);
  pad.box(0xd88739,[x,y-.001,center],[.013,.006,.79],.002);
  // Place feet on the deck ribs between the pairs of bungees.
  const foot=kind==='kayak'?.1185:.0575,post=sign*(kind==='kayak'?.178:.145);
  for(const offset of kind==='kayak'?[-.2775,.2285]:[-.268,.268]){
   const h=y-.03-foot;
   pad.box(0x293637,[post,foot+h/2,center+offset],[.036,h,.052],.006);
   pad.box(0x151e20,[post,foot+.006,center+offset],[.069,.017,.079],.006);
  }
  for(const offset of [-.36,.36])pad.tube(0xbbc1af,[x,y,center+offset],[x,y+.003,center+offset],.006);
 }
 for(let i=-14;i<=14;i++)pad.box(0x526260,[0,y,center+i*.026],[w-.091,.002,.005]);
 pad.finish(mount,'Boerboel non-slip deck and supports',.79);
 return mount;
}
const clamp=T.MathUtils.clamp;
const ease=(a:number,b:number,rate:number,dt:number)=>a+(b-a)*(1-Math.exp(-rate*dt));

/** One independent skeleton, shared across trips on either hull. The shore
 * companion still owns its orders, locomotion, wet coat and navigation. */
export class PaddleDog{
 readonly root=new T.Group();
 private readonly model:T.Object3D;
 private readonly mixer:T.AnimationMixer;
 private readonly sitting:T.AnimationAction;
 private readonly lying?:T.AnimationAction;
 private readonly expression:BoerboelExpression;
 private readonly decks=new Map<PaddleKind,T.Group>();
 private readonly chest:T.Object3D;
 private readonly head:T.Object3D;
 private readonly jaw:T.Object3D;
 private readonly neutral=new T.Quaternion();
 private readonly chestInverse=new T.Matrix4();
 private readonly legs:{upper:T.Object3D;planted:T.Matrix4;down:T.Matrix4}[]=[];
 private readonly attitude={speed:0,sit:1,excitement:.15,lookYaw:0};
 private t=0;private roll=0;private nod=0;private lean=0;private interest=0;
 private speed=0;private heading=0;private tracking=false;
 constructor(asset:GLTF){
  const sit=asset.animations.find(a=>a.name==='Dog_Sit');
  if(!sit)throw new Error('Missing seated Boerboel animation');
  this.root.name='Boerboel passenger';
  this.model=clone(asset.scene);
  fitBoerboelBelly(this.model);
  this.model.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;}});
  this.root.add(this.model);
  this.mixer=new T.AnimationMixer(this.model);
  this.sitting=this.mixer.clipAction(fitBoerboelClip(sit)).play();
  const down=asset.animations.find(a=>a.name==='Dog_Down');
  if(down)this.lying=this.mixer.clipAction(fitBoerboelClip(down)).setEffectiveWeight(0).play();
  this.mixer.update(0);
  this.model.updateMatrixWorld(true);
  this.expression=new BoerboelExpression(this.model);
  this.chest=this.model.getObjectByName('chest')!;
  this.head=this.model.getObjectByName('head')!;
  this.jaw=this.model.getObjectByName('jaw')!;
  this.neutral.copy(this.chest.quaternion);
  // Capture shoulder frames relative to the spine. Cancel the small
  // additive ribcage motion at each shoulder so the paw pads stay planted.
  for(const side of ['L','R']){
   const upper=this.model.getObjectByName('front_upper_'+side)!;
   const planted=new T.Matrix4().multiplyMatrices(this.chest.matrix,upper.matrix);
   upper.matrixAutoUpdate=false;
   this.legs.push({upper,planted,down:new T.Matrix4()});
  }
 }
 board(hull:T.Group,kind:PaddleKind){
  this.leave();
  let deck=this.decks.get(kind);
  if(!deck){deck=platform(kind);this.decks.set(kind,deck);}
  const {top,z}=station[kind];
  this.model.position.set(0,top+.0015,z);
  this.root.add(deck);
  hull.add(this.root);
  this.t=this.roll=this.nod=this.lean=this.interest=0;
  this.tracking=false;
  this.expression.restore();
  this.sitting.setEffectiveWeight(1);this.lying?.setEffectiveWeight(0);
  this.mixer.setTime(0);
  this.pose(0,false);
 }
 leave(){
  this.root.removeFromParent();
  for(const deck of this.decks.values())deck.removeFromParent();
 }
 update(dt:number,sim:PaddlePhysics,session:PaddleFishingSession|undefined,reduced:boolean){
  if(!this.root.parent||!Number.isFinite(dt)||dt<=0)return;
  dt=Math.min(dt,.1);
  const p=sim.pose,delta=p.heading-this.heading;
  const turn=this.tracking?clamp(Math.atan2(Math.sin(delta),Math.cos(delta))/dt,-1,1):0;
  const accel=this.tracking?clamp((p.speed-this.speed)/dt,-3,3):0;
  this.tracking=true;this.heading=p.heading;this.speed=p.speed;
  if(!reduced)this.t+=dt;
  const phase=session?.phase;
  const alert=phase==='bite'||phase==='caught',fight=phase==='reeling',cast=phase==='casting';
  const steering=turn*.42;
  const watching=phase==='waiting'||fight||alert;
  const scan=.57*Math.sin(this.t*1.21)+.19*Math.sin(this.t*2.48);
  const gaze=watching ? .24+.14*Math.sin(this.t*2):cast ? -.38 : scan+steering;
  this.interest=ease(this.interest,alert?1:fight?.76:cast?.62:.16,alert?10:3,dt);
  this.attitude.lookYaw=clamp(gaze,-.8,.8);
  this.attitude.excitement=this.interest;
  this.roll=ease(this.roll,clamp(-p.roll*.68+turn*.055,-.09,.09),8,dt);
  this.lean=ease(this.lean,clamp(-p.pitch*.52-.026*accel+(watching?.039:0),-.085,.085),6,dt);
  this.nod=ease(this.nod,alert?-.19:cast?-.13:watching?.14:.023*Math.sin(this.t*2.4),8,dt);
  const cover=this.lying?sim.overhead:0;
  this.sitting.setEffectiveWeight(1-cover);this.lying?.setEffectiveWeight(cover);
  this.pose(dt,reduced,cover);
 }
 private pose(dt:number,reduced:boolean,cover=0){
  this.expression.restore();
  this.chest.quaternion.copy(this.neutral);
  this.mixer.update(reduced?0:dt);
  if(cover>0){
   // The down clip moves the forelegs too. Keep those animated shoulder
   // frames, then cancel only the additive balance motion below.
   this.chest.updateMatrix();
   for(const {upper,down} of this.legs){
    upper.updateMatrix();down.multiplyMatrices(this.chest.matrix,upper.matrix);
   }
  }
  if(!reduced){
   this.chest.rotateX(this.lean);
   this.chest.rotateZ(this.roll);
  }
  this.chest.updateMatrix();
  this.chestInverse.copy(this.chest.matrix).invert();
  for(const {upper,planted,down} of this.legs){
   upper.matrix.multiplyMatrices(this.chestInverse,cover?down:planted);
   upper.matrixWorldNeedsUpdate=true;
  }
  this.expression.apply(this.attitude,reduced?0:dt,0,0,reduced);
  if(!reduced){
   this.head.rotateX(this.nod);
   this.head.rotateY(-this.roll*.52);
   this.jaw.rotateX((.05+.073*this.interest)*(.78+.22*Math.sin(this.t*11)));
  }
 }
}
