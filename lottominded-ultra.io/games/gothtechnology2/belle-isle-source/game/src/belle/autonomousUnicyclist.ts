import * as T from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import {buildUnicycleGraph,createUnicycleExplorer} from './unicycleWayfinding.mjs';
import {stageBridgeWarmupActor} from './bridgeGameplayWarmupPlan.ts';

const EUC_ASSET='./exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb';
const RIDER_ASSET='./exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb';
const clamp=T.MathUtils.clamp;
// The actual world owns the single actor. Do not construct a second warmup model.
const worldUnicyclists=new WeakMap<T.Scene,AutonomousUnicyclist>();
export function preloadBridgeUnicyclist(scene:T.Scene){return worldUnicyclists.get(scene)?.preloadForBridge()??Promise.resolve();}
export function stageBridgeUnicyclist(scene:T.Scene,x:number,z:number,heading:number){return worldUnicyclists.get(scene)?.stageForBridge(x,z,heading);}

// Reuse Swoop Detroit's authored, rigged female avatar wearing the supplied
// I Love Detroit heart/skyline hoodie, sleeve patch and 313. This is the
// identical source mesh/texture rather than a substitute painted garment.
function createFemaleRider(source:T.Group){
 const root=new T.Group();
 root.name='DS_Hoodie_Woman_01 · I Love Detroit · Cycling_Balance';
 root.userData.animationState='Cycling_Balance';
 // The rider's shoes rest on the authored electric unicycle's pedal height.
 root.position.y=.28;
 source.name='Swoop Detroit DS_Hoodie_Woman_01 · original outfit';
 root.add(source);
 let meshCount=0;
 source.traverse(node=>{if(node instanceof T.Mesh){meshCount++;node.castShadow=true;node.receiveShadow=true;}});
 const leftLeg=source.getObjectByName('LeftUpLeg');
 const rightLeg=source.getObjectByName('RightUpLeg');
 const leftArm=source.getObjectByName('LeftArm');
 const rightArm=source.getObjectByName('RightArm');
 const spine=source.getObjectByName('Spine');
 const base={
  leftLeg:leftLeg?.rotation.x??0,rightLeg:rightLeg?.rotation.x??0,
  leftArm:leftArm?.rotation.z??0,rightArm:rightArm?.rotation.z??0,
  spine:spine?.rotation.z??0,
 };
 return {root,leftLeg,rightLeg,leftArm,rightArm,spine,base,meshCount,
  dispose(){
   const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
   source.traverse(node=>{
    if(!(node instanceof T.Mesh))return;
    geometries.add(node.geometry);
    for(const m of Array.isArray(node.material)?node.material:[node.material]){
     materials.add(m);
     const map=m as T.MeshStandardMaterial;
     for(const tex of [map.map,map.emissiveMap,map.normalMap,map.roughnessMap,map.metalnessMap,map.aoMap])
      if(tex)textures.add(tex);
    }
   });
   for(const geometry of geometries)geometry.dispose();
   for(const material of materials)material.dispose();
   for(const texture of textures)texture.dispose();
  },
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
 private preparation?:Promise<void>;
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
  worldUnicyclists.set(scene,this);
 }
 /** Decode the identical authored actor without starting its navigation. */
 async preload(){await this.prepare();return this.isLoaded&&!this.isDisposed?this.group:undefined;}
 // Share the normal deferred asset load with the existing native OneWheel
 // loading overlay. Do not advance the explorer or publish a visible actor.
 preloadForBridge(){return this.explorer.diagnostics.started?Promise.resolve():this.prepare();}
 stageForBridge(x:number,z:number,heading:number){
  if(this.isDisposed||this.explorer.diagnostics.started||!this.isLoaded||!this.wheel||!this.rider)return;
  // Place the render root within the existing camera frustum, ahead and to
  // one side of the staged player. This is not the NPC's navigation pose.
  const px=x+5*Math.sin(heading)+1.5*Math.cos(heading),pz=z+5*Math.cos(heading)-1.5*Math.sin(heading);
  const y=this.terrain.height(px,pz);
  if(!Number.isFinite(y))return;
  return stageBridgeWarmupActor(this.group,[this.wheel,this.rider.root],this.fallback,px,y,pz,heading);
 }
 private prepare(){
  if(this.preparation)return this.preparation;
  if(this.isLoading||this.isLoaded||this.loadError||this.isDisposed)return Promise.resolve();
  this.isLoading=true;
  const task=this.loadAssets();
  this.preparation=task;
  const clear=()=>{if(this.preparation===task)this.preparation=undefined;};
  void task.then(clear,clear);
  return task;
 }
 private async loadAssets(){
  try{
   const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
   const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
   const [asset,hoodie]=await Promise.all([loader.loadAsync(EUC_ASSET),loader.loadAsync(RIDER_ASSET)]);
   if(this.isDisposed)return;
   this.wheel=asset.scene;this.wheel.name='Authored DS_EUC_01_LOD1';
   this.wheel.traverse(object=>{if(object instanceof T.Mesh){object.castShadow=false;object.receiveShadow=true;}});
   this.wheelPivot=asset.scene.getObjectByName('Wheel_Pivot')??undefined;
   this.rider=createFemaleRider(hoodie.scene);
   // The next ordinary proximity update owns visibility, including when
   // these exact assets have already been prepared behind the ride selector.
   this.wheel.visible=false;this.rider.root.visible=false;
   this.group.add(this.wheel,this.rider.root);
   // Compile hidden authored children without publishing a visible actor.
   this.group.userData.warmIslandShaders=true;
   this.wheel.userData.warmIslandShaders=true;this.rider.root.userData.warmIslandShaders=true;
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
   const pedal=Math.sin(time*pose.speed/Math.max(.5,.255))*.025*intensity;
   if(this.rider.leftLeg)this.rider.leftLeg.rotation.x=this.rider.base.leftLeg+pedal;
   if(this.rider.rightLeg)this.rider.rightLeg.rotation.x=this.rider.base.rightLeg-pedal;
   if(this.rider.leftArm)this.rider.leftArm.rotation.z=this.rider.base.leftArm+.09*intensity+pose.lean*.45;
   if(this.rider.rightArm)this.rider.rightArm.rotation.z=this.rider.base.rightArm-.09*intensity+pose.lean*.45;
   if(this.rider.spine)this.rider.spine.rotation.z=this.rider.base.spine+pose.lean*.12;
   if(this.wheelPivot)this.wheelPivot.rotation.x+=Math.min(.25,pose.speed*elapsed/.255);
  }
  this.drawCalls=near&&this.isLoaded?this.rider!.meshCount+37:2;
 }
 get diagnostics(){return {...this.explorer.diagnostics,
  renderLod:this.modelNear?'near':'reduced',drawCallBudget:this.drawCalls,
  assetLoaded:this.isLoaded,loadError:this.loadError??null,
  model:'DS_EUC_01_LOD1.glb',rider:'DS_Hoodie_Woman_01 · original I Love Detroit hoodie',
  collisionLayer:this.actor.layer,activeCarTrigger:this.actor.active};
 }
 dispose(){
  this.isDisposed=true;this.actor.active=false;
  if(worldUnicyclists.get(this.scene)===this)worldUnicyclists.delete(this.scene);
  if(this.scene.userData.unicyclistTrafficActor===this.actor)delete this.scene.userData.unicyclistTrafficActor;
  this.rider?.dispose();
  for(const child of this.fallback.children)if(child instanceof T.Mesh)child.geometry.dispose();
  this.silhouetteMaterial.dispose();
  this.group.removeFromParent();this.rider=undefined;
 }
}
