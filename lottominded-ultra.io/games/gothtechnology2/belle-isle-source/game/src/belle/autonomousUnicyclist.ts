import * as T from 'three';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import {buildUnicycleGraph,createUnicycleExplorer} from './unicycleWayfinding.mjs';

const EUC_ASSET='./exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb';
const clamp=T.MathUtils.clamp;

// Authored unicycle wheel (GLB) plus an inexpensive, intentionally distinct
// woman rider proxy. Replace only the rider meshes when a verified female rig
// is supplied; never substitute or alter the source EUC wheel/axle hierarchy.
function createFemaleRider(){
 const root=new T.Group();root.name='Female unicyclist · Cycling_Balance';
 root.userData.animationState='Cycling_Balance';
 const gear=new T.MeshStandardMaterial({color:0x3f6477,roughness:.88,metalness:.02});
 const trousers=new T.MeshStandardMaterial({color:0x1c2932,roughness:.93});
 const skin=new T.MeshStandardMaterial({color:0x98644b,roughness:.93});
 const helmet=new T.MeshStandardMaterial({color:0xe1b95d,roughness:.52,metalness:.07});
 const hair=new T.MeshStandardMaterial({color:0x221614,roughness:.96});
 const boot=new T.MeshStandardMaterial({color:0x22282d,roughness:.9});
 const parts=[];
 const segment=(name,radius,length,material,x,y,z)=>{
  const mesh=new T.Mesh(new T.CapsuleGeometry(radius,Math.max(.01,length-radius*2),4,8),material);
  mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=false;root.add(mesh);parts.push(mesh);
  return mesh;
 };
 const torso=segment('Cyclist jacket',.21,.70,gear,0,1.18,0);
 torso.scale.set(.82,1,.68);
 segment('Cyclist pelvis',.20,.27,trousers,0,.86,0).scale.set(.9,.65,.8);
 const leftLeg=segment('Cycling_Balance left leg',.098,.58,trousers,-.15,.62,.01);
 const rightLeg=segment('Cycling_Balance right leg',.098,.58,trousers,.15,.62,.01);
 segment('Cyclist left shoe',.09,.20,boot,-.15,.35,.16).rotation.x=Math.PI/2;
 segment('Cyclist right shoe',.09,.20,boot,.15,.35,.16).rotation.x=Math.PI/2;
 const leftArm=segment('Cycling_Balance left arm',.075,.56,gear,-.26,1.21,.05);
 const rightArm=segment('Cycling_Balance right arm',.075,.56,gear,.26,1.21,.05);
 segment('Cyclist neck',.08,.13,skin,0,1.61,0);
 segment('Cyclist face',.14,.26,skin,0,1.77,.02);
 segment('Bike helmet',.155,.15,helmet,0,1.92,0);
 segment('Low-profile helmet strap',.026,.22,helmet,.12,1.77,.025);
 segment('Ponytail hair',.078,.36,hair,0,1.66,-.16).rotation.x=.38;
 const uniform=new T.Group();uniform.name='Female rider IK anchor';
 uniform.add(...parts);root.add(uniform);
 return {root,leftLeg,rightLeg,leftArm,rightArm,materials:[gear,trousers,skin,helmet,hair,boot],
  dispose(){root.traverse(child=>{if(child instanceof T.Mesh)child.geometry.dispose();});for(const material of [gear,trousers,skin,helmet,hair,boot])material.dispose();}
 };
}

export class AutonomousUnicyclist{
 private readonly graph;
 private readonly explorer;
 private readonly group=new T.Group();
 private readonly fallback=new T.Group();
 private readonly actor={x:0,y:0,z:0,active:false,layer:'micro-mobility'};
 private rider?:ReturnType<typeof createFemaleRider>;
 private wheel?:T.Object3D;
 private wheelPivot?:T.Object3D;
 private isLoading=false;
 private isLoaded=false;
 private isDisposed=false;
 private loadError:string|undefined;
 private lastTime:number|undefined;
 private accumulated=0;
 private modelNear=false;
 private drawCalls=0;
 private readonly silhouetteMaterial=new T.MeshStandardMaterial({color:0x41596a,roughness:.88});
 private readonly silhouetteWheel:T.Mesh;
 constructor(private readonly scene:T.Scene,private readonly terrain:ParkTerrain,map:ParkMap){
  this.graph=buildUnicycleGraph(map);
  this.explorer=createUnicycleExplorer(this.graph,{seed:0x2084a11});
  this.group.name='Belle Isle · female electric unicyclist · Wayfinding Explorer';
  this.group.userData.collisionLayer='micro-mobility';
  // Remote LOD uses one draw submission instead of evaluating rider balance.
  this.silhouetteWheel=new T.Mesh(new T.TorusGeometry(.25,.045,6,12),this.silhouetteMaterial);
  this.silhouetteWheel.rotation.y=Math.PI/2;
  this.silhouetteWheel.position.y=.3;
  this.fallback.add(this.silhouetteWheel);
  const body=new T.Mesh(new T.CapsuleGeometry(.18,1.0,3,6),this.silhouetteMaterial);
  body.position.y=1.1;this.fallback.add(body);
  this.fallback.visible=false;this.group.add(this.fallback);
  this.scene.add(this.group);
  this.scene.userData.unicyclistTrafficActor=this.actor;
 }
 private async prepare(){
  if(this.isLoading||this.isLoaded||this.loadError||this.isDisposed)return;
  this.isLoading=true;
  try{
   const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
   const asset=await new GLTFLoader().loadAsync(EUC_ASSET);
   if(this.isDisposed)return;
   this.wheel=asset.scene;this.wheel.name='Authored DS_EUC_01_LOD1';
   this.wheel.traverse(object=>{if(object instanceof T.Mesh){object.castShadow=false;object.receiveShadow=true;}});
   this.wheelPivot=asset.scene.getObjectByName('Wheel_Pivot')??undefined;
   this.rider=createFemaleRider();
   this.group.add(this.wheel,this.rider.root);
   this.isLoaded=true;
  }catch(error){
   this.loadError=String(error);console.warn('Belle Isle unicyclist model not available',error);
  }finally{this.isLoading=false;}
 }
 update(time:number,x:number,z:number,running:boolean,vehicles:readonly {pose:{x:number;z:number};kind?:string}[]=[]){
  if(this.isDisposed)return;
  const elapsed=this.lastTime===undefined?0:clamp(time-this.lastTime,0,.4);
  this.lastTime=time;
  if(!this.explorer.diagnostics.started&&running)this.explorer.start(x,z);
  if(!this.explorer.diagnostics.started){this.group.visible=false;this.actor.active=false;return;}
  const distance=Math.hypot(this.explorer.pose.x-x,this.explorer.pose.z-z);
  const near=distance<180,mid=distance<540;
  this.modelNear=near;
  // Navigation remains live off-screen. Update at a quarter-second cadence
  // using the same bounded steps; suppress expensive visual blend physics.
  this.accumulated+=running?elapsed:0;
  if((near||this.accumulated>=.36)&&this.accumulated>0){
   let count=0;
   while(this.accumulated>1e-5&&count++<4){
    const step=Math.min(this.accumulated,.1);
    this.explorer.step(step,vehicles as {pose:{x:number;z:number}}[],this.terrain);
    this.accumulated-=step;
   }
  }
  const pose=this.explorer.pose;
  this.actor.x=pose.x;this.actor.z=pose.z;this.actor.y=pose.y;
  this.actor.active=running&&pose.mode==='road';
  this.group.visible=mid;
  if(!mid)return;
  this.group.position.set(pose.x,pose.y,pose.z);
  this.group.rotation.set(0,pose.heading,0);
  if(!this.isLoaded&&near)void this.prepare();
  this.fallback.visible=!near||!this.isLoaded;
  if(this.wheel)this.wheel.visible=near&&this.isLoaded;
  if(this.rider)this.rider.root.visible=near&&this.isLoaded;
  if(near&&this.isLoaded&&this.rider){
   const intensity=clamp(pose.speed/5,0,1);
   this.rider.root.rotation.z=pose.lean;
   this.rider.root.rotation.x=-.045*intensity;
   this.rider.leftLeg.rotation.x=Math.sin(time*pose.speed/Math.max(.5,.255))*.025*intensity;
   this.rider.rightLeg.rotation.x=-this.rider.leftLeg.rotation.x;
   this.rider.leftArm.rotation.z=.09*intensity+pose.lean*.45;
   this.rider.rightArm.rotation.z=-.09*intensity+pose.lean*.45;
   if(this.wheelPivot)this.wheelPivot.rotation.x+=Math.min(.25,pose.speed*elapsed/.255);
  }
  this.drawCalls=near&&this.isLoaded?55:2;
 }
 get diagnostics(){return {...this.explorer.diagnostics,
  renderLod:this.modelNear?'near':'reduced',drawCallBudget:this.drawCalls,
  assetLoaded:this.isLoaded,loadError:this.loadError??null,
  model:'DS_EUC_01_LOD1.glb',rider:'Cycling_Balance procedural female rider proxy',
  collisionLayer:this.actor.layer,activeCarTrigger:this.actor.active};
 }
 dispose(){
  this.isDisposed=true;this.actor.active=false;
  if(this.scene.userData.unicyclistTrafficActor===this.actor)delete this.scene.userData.unicyclistTrafficActor;
  this.rider?.dispose();this.silhouetteWheel.geometry.dispose();
  for(const child of this.fallback.children)if(child instanceof T.Mesh)child.geometry.dispose();
  this.silhouetteMaterial.dispose();
  this.group.removeFromParent();this.rider=undefined;
 }
}
