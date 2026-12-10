import * as T from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import {withUnicyclistPreparationPose} from './autonomousUnicyclistWarmup.ts';
import {shareModelPreparation,loadOwnedModelPair,releaseOwnedModel} from './unicyclistAssetPreparation.ts';
import {buildUnicycleGraph,createUnicycleExplorer,UNICYCLE_SPAWN_CLEARANCE} from './unicycleWayfinding.mjs';

const EUC_ASSET='./exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb';
const RIDER_ASSET='./exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb';
const clamp=T.MathUtils.clamp;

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
 return {root,leftLeg,rightLeg,leftArm,rightArm,spine,base,meshCount};
}

// Keep the integrated world source and its historical replay authority unchanged.
const actorsByScene=new WeakMap<T.Scene,AutonomousUnicyclist>();
export async function withPreparedAutonomousUnicyclist(scene:T.Scene,x:number,y:number,z:number,heading:number,prepare:()=>Promise<void>){
 const actor=actorsByScene.get(scene);
 if(actor)await actor.withPreparationView(x,y,z,heading,prepare);
 else await prepare();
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
 private readonly sharedPreparation=shareModelPreparation();
 private readonly releasedResources=new WeakSet<object>();
 private isLoaded=false;
 private isDisposed=false;
 private loadError:string|undefined;
 private lastTime:number|undefined;
 private accumulated=0;
 private spawnRetry=0;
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
  actorsByScene.set(this.scene,this);
 }
 private releaseModel(root:T.Object3D){
  root.removeFromParent();
  releaseOwnedModel(root,this.releasedResources);
 }
 private prepare(){
  if(this.isLoaded||this.loadError||this.isDisposed)return Promise.resolve();
  return this.sharedPreparation(async()=>{
   if(this.isLoaded||this.loadError||this.isDisposed)return;
   let owned:T.Object3D[]=[];
   let mountedRider:T.Object3D|undefined;
   try{
    const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const pair=await loadOwnedModelPair(()=>loader.loadAsync(EUC_ASSET),()=>loader.loadAsync(RIDER_ASSET),
     model=>this.releaseModel(model.scene),()=>this.isDisposed);
    if(!pair)return;
    const [asset,hoodie]=pair;
    owned=[asset.scene,hoodie.scene];
    if(this.isDisposed){for(const root of owned)this.releaseModel(root);return;}
    const wheel=asset.scene;wheel.name='Authored DS_EUC_01_LOD1';
    wheel.traverse(object=>{if(object instanceof T.Mesh){object.castShadow=false;object.receiveShadow=true;}});
    const wheelPivot=asset.scene.getObjectByName('Wheel_Pivot')??undefined;
    const rider=createFemaleRider(hoodie.scene);
    mountedRider=rider.root;
    this.group.add(wheel,rider.root);
    // Startup preparation must not expose an actor at the origin before its
    // normal navigation start. The ordinary update owns gameplay visibility.
    if(!this.explorer.diagnostics.started){wheel.visible=false;rider.root.visible=false;}
    this.wheel=wheel;this.wheelPivot=wheelPivot;this.rider=rider;
    this.isLoaded=true;
    owned=[];
   }catch(error){
    mountedRider?.removeFromParent();
    for(const root of owned)this.releaseModel(root);
    if(!this.isDisposed){this.loadError=String(error);console.warn('Belle Isle unicyclist model not available',error);}
   }
  });
 }
 /** Load the authored assets under the existing startup lock and expose their
  * actual drawables to a preparation camera. Do not start or advance navigation,
  * change collision state, replace materials, or leave a temporary pose behind. */
 async withPreparationView(x:number,y:number,z:number,heading:number,prepare:()=>Promise<void>){
  await this.prepare();
  const wheel=this.wheel,rider=this.rider?.root;
  if(!this.isLoaded||this.isDisposed||!wheel||!rider){await prepare();return;}
  const aheadX=x+8*Math.sin(heading),aheadZ=z+8*Math.cos(heading);
  await withUnicyclistPreparationPose(this.group,this.fallback,wheel,rider,
   {x:aheadX,y:this.terrain.height(aheadX,aheadZ,y),z:aheadZ,heading},prepare);
 }
 update(time:number,x:number,z:number,running:boolean,vehicles:readonly {pose:{x:number;z:number};kind?:string}[]=[]){
  if(this.isDisposed)return;
  const elapsed=this.lastTime===undefined?0:clamp(time-this.lastTime,0,.4);
  this.lastTime=time;
  if(!this.explorer.diagnostics.started&&running){
   this.spawnRetry=Math.max(0,this.spawnRetry-elapsed);
   if(this.spawnRetry===0&&!this.explorer.start(x,z,{minimumClearance:UNICYCLE_SPAWN_CLEARANCE,terrain:this.terrain}))
    this.spawnRetry=1; // Avoid rescanning the whole map every frame if no safe node exists.
  }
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
  if(this.isDisposed)return;
  this.isDisposed=true;this.actor.active=false;
  if(actorsByScene.get(this.scene)===this)actorsByScene.delete(this.scene);
  if(this.scene.userData.unicyclistTrafficActor===this.actor)delete this.scene.userData.unicyclistTrafficActor;
  this.releaseModel(this.group);
  this.group.clear();this.rider=undefined;this.wheel=undefined;this.wheelPivot=undefined;this.isLoaded=false;
 }
}
