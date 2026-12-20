import * as T from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {fitBoerboelClip} from '../detroit/dog-motion.ts';
import {invalidateAnimatedShadow} from '../../runtime/ride-core/src/shadowBudget.ts';
import type {BoatKind} from './boatProfiles.ts';
import type {BoatController} from './boatController.ts';

type Hull=BoatKind|'race';
type Motion=Pick<BoatController,'pose'|'telemetry'|'collision'>;
const {clamp}=T.MathUtils;

// Hull space, Y is the top of the removable pad. The offshore passenger
// cushion is at .69. Both single-seat hydroplanes need a separate cradle
// on the flat port sponson, clear of the canopy, bow lamp and helm.
const fits={
 offshore:[.4,.737,-1.005],
 hydroplane:[1.53,.62,.855],
 race:[1.645,.63,1.305],
} as const;

function marineSeat(deck:boolean){
 const parts:T.BufferGeometry[]=[];
 function pad(x:number,y:number,z:number,w:number,h:number,d:number,color:number,angle=0){
  const g=new RoundedBoxGeometry(w,h,d,2,.018);
  g.rotateX(angle).translate(x,y,z);
  const count=g.attributes.position.count,tint=new T.Color(color),colors=new Float32Array(3*count);
  for(let i=0;i<count;i++)tint.toArray(colors,3*i);
  g.setAttribute('color',new T.BufferAttribute(colors,3));
  parts.push(g);
 }
 const navy=0x16232f,trim=0xff932b,slate=0x374b5a;
 pad(0,-.025,-.13,.47,.05,.67,slate);
 if(deck){
  pad(0,-.059,-.14,.516,.067,.746,navy);
  pad(0,.15,-.516,.49,.36,.07,navy,-.16);
  pad(0,.30,-.539,.494,.024,.073,trim,-.16);
  // Rounded forward spray guard and raised side bolsters.
  pad(0,.11,.25,.50,.285,.072,navy,-.19);
  pad(0,.24,.225,.5,.02,.073,trim,-.19);
  for(const side of [-1,1]){
   pad(side*.23,.044,-.128,.059,.173,.733,navy);
   pad(side*.23,.116,-.128,.06,.024,.734,trim);
  }
 }else{
  for(const side of [-1,1])pad(side*.218,.009,-.13,.03,.023,.65,trim);
 }
 const geometry=mergeGeometries(parts);
 for(const part of parts)part.dispose();
 const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.72}));
 mesh.name=deck?'Boerboel marine cradle':'Boerboel passenger cushion';
 mesh.castShadow=mesh.receiveShadow=true;
 return mesh;
}

function seatedBoerboel(asset:GLTF){
 const sit=asset.animations.find(c=>c.name==='Dog_Sit');
 if(!sit)throw Error('Missing Dog_Sit on Boerboel');
 const dog=clone(asset.scene),neck=dog.getObjectByName('neck'),head=dog.getObjectByName('head');
 if(!neck?.parent||!head)throw Error('Missing seated dog neck or head');
 const jaw=dog.getObjectByName('jaw'),tail=dog.getObjectByName('tail');
 dog.name='Boat_Boerboel';dog.scale.setScalar(.82);dog.position.set(0,.004,0);
 const skins=new Set<T.Skeleton>();
 dog.traverse(node=>{
  if(node instanceof T.SkinnedMesh){
   skins.add(node.skeleton);node.frustumCulled=false;node.castShadow=node.receiveShadow=true;
  }
 });
 const mixer=new T.AnimationMixer(dog);
 mixer.clipAction(fitBoerboelClip(sit)).play();mixer.setTime(0);
 const bones=[neck,head,jaw,tail].flatMap(bone=>bone?[{bone,base:bone.quaternion.clone()}]:[]);
 // Transform the boat's up axis into the seated neck parent once. No
 // world-space look-at solve or inverse hull update on each render frame.
 const up=new T.Vector3(0,1,0).applyQuaternion(neck.parent.getWorldQuaternion(new T.Quaternion()).invert());
 const turn=new T.Quaternion(),root=new T.Group(),pad=marineSeat(false),cradle=marineSeat(true);
 root.name='Boerboel boat passenger';
 root.add(dog,pad,cradle);
 let elapsed=0,yaw=0,brace=0,bank=0;
 return {
  root,
  mount(hull:T.Object3D,kind:Hull){
   elapsed=yaw=brace=bank=0;
   root.position.fromArray(fits[kind]);
   pad.visible=kind==='offshore';cradle.visible=!pad.visible;
   hull.add(root);
   invalidateAnimatedShadow(root);
  },
  animate(sim:Motion,dt:number,reduced:boolean){
   const step=Number.isFinite(dt)?clamp(dt,0,.1):0;
   for(const {bone,base} of bones)bone.quaternion.copy(base);
   if(reduced){elapsed=yaw=brace=bank=0;mixer.setTime(0);}
   else{elapsed+=step;mixer.update(step);}
   for(const {bone,base} of bones)base.copy(bone.quaternion);
   if(reduced)return;
   const t=sim.telemetry,p=sim.pose,load=1-Math.exp(-step*9);
   const target=clamp(t.yawRate*1.05-.16*(1-t.planing)*(1+Math.sin(elapsed*1.38)),-.56,.56);
   yaw+=(target-yaw)*load;
   const pitch=sim.collision?.22:clamp(-t.acceleration*.012+t.verticalAcceleration*.005-p.pitch*.4,-.13,.17);
   brace+=(pitch-brace)*load;
   bank+=(clamp(-p.roll*.7-t.yawRate*p.speed*.006,-.18,.18)-bank)*load;
   // Only the neck and head turn. The four pads and haunches stay seated.
   neck.quaternion.premultiply(turn.setFromAxisAngle(up,yaw));
   neck.rotateX(brace+.023*Math.sin(elapsed*2.6));
   neck.rotateZ(bank);
   head.rotateX(-.38*brace+.019*Math.sin(elapsed*2.6-.65));
   jaw?.rotateX(.018*(1+Math.sin(elapsed*5.7)));
   tail?.rotateZ(.13*Math.sin(elapsed*4.3));
   if(step)invalidateAnimatedShadow(root);
  },
  dispose(){
   mixer.stopAllAction();mixer.uncacheRoot(dog);
   for(const skeleton of skins)skeleton.dispose();
   for(const seat of [pad,cradle]){seat.geometry.dispose();seat.material.dispose();}
  }
 };
}

/** One private skeleton across all passenger seats. A late load can fill
 * the cache but cannot attach an animal to an abandoned or parked boat. */
export class BoatPassenger {
 private rig?:ReturnType<typeof seatedBoerboel>;
 private pending=false;
 private failed=false;
 private disposed=false;
 private readonly load:()=>Promise<GLTF>;
 constructor(load:()=>Promise<GLTF>){this.load=load;}
 get aboard(){return !!this.rig?.root.parent;}
 update(hull:T.Object3D,kind:Hull,sim:Motion,dt:number,reduced:boolean){
  if(this.disposed||this.failed)return;
  if(!this.rig){
   if(!this.pending){
    this.pending=true;
    void this.load().then(asset=>{
     if(!this.disposed)this.rig=seatedBoerboel(asset);
    }).catch(error=>{this.failed=true;console.warn('Boerboel boat passenger unavailable',error);})
     .finally(()=>{this.pending=false;});
   }
   return;
  }
  if(this.rig.root.parent!==hull)this.rig.mount(hull,kind);
  this.rig.animate(sim,dt,reduced);
 }
 dismount(){
  this.failed=false;
  if(!this.rig?.root.parent)return;
  invalidateAnimatedShadow(this.rig.root);this.rig.root.removeFromParent();
 }
 dispose(){this.disposed=true;this.dismount();this.rig?.dispose();this.rig=undefined;}
}
