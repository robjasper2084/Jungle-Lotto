import type * as T from 'three';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import type {VehicleModel} from './vehicles/models.ts';
import type {HoverPose} from './hoverController.ts';
import {buildCoastlinePatrol,patrolPose} from './coastlinePatrolRoute.mjs';
import {waitForRideModel} from './rideModelWait.ts';

type PatrolLoader=()=>Promise<VehicleModel>;
const loadPatrolModel:PatrolLoader=async()=>{
 const {createVehicleModel}=await import('./vehicles/models.ts');
 return createVehicleModel({vehicle:'jetson',pilot:'professional',livery:'industrial'},
  {preview:true,compactDashboard:true});
};
const patrolsByScene=new WeakMap<T.Scene,AutonomousJetsonPatrol>();
/** Reuse the original scene-owned patrol under the loading lock. */
export async function withPreparedAutonomousJetson(scene:T.Scene,x:number,y:number,z:number,heading:number,prepare:()=>Promise<void>){
 const patrol=patrolsByScene.get(scene);
 if(patrol)await patrol.withPreparationView(x,y,z,heading,prepare);
 else await prepare();
}

export class AutonomousJetsonPatrol{
 private readonly course;
 private aircraft?:VehicleModel;
 private loading=false;
 private loadingTask?:Promise<void>;
 private preparationTail:Promise<void>=Promise.resolve();
 private readonly loadModel:PatrolLoader;
 private retryAfter=0;
 private clock=0;
 private started=false;
 private lastTime:number|undefined;
 private lastPose?:{x:number;y:number;z:number};
 private destroyed=false;
 private readonly scene:T.Scene;
 private readonly terrain:ParkTerrain;
 constructor(scene:T.Scene,terrain:ParkTerrain,map:ParkMap,loadModel:PatrolLoader=loadPatrolModel){
  // Keep constructor field initialization compatible with Node's TypeScript
  // strip-only loader used by the actual PR test runner.
  this.scene=scene;
  this.terrain=terrain;
  this.loadModel=loadModel;
  patrolsByScene.set(scene,this);
  // map.shoreline is the mainland riverbank, not the island boundary.
  this.course=buildCoastlinePatrol(map.island);
 }
 private prepare(now:number,explicit=false):Promise<void>{
  if(this.loadingTask)return this.loadingTask;
  if(this.aircraft||!this.course||this.destroyed||(!explicit&&now<this.retryAfter))return Promise.resolve();
  this.loading=true;
  const task=(async()=>{
   try{
    const model=await this.loadModel();
    if(this.destroyed){model.dispose();return;}
    this.aircraft=model;model.root.name='Autonomous Jetson ONE · Belle Isle coastline patrol';
    model.firstPerson(false);model.root.visible=false;this.scene.add(model.root);
   }catch(error){
    this.retryAfter=now+45;
    console.warn('Autonomous Jetson patrol unavailable',error);
   }finally{this.loading=false;}
  })();
  this.loadingTask=task;
  const release=()=>{if(this.loadingTask===task)this.loadingTask=undefined;};
  void task.then(release,release);
  return task;
 }
 /** Actual third-person aircraft and pilot drawables, without advancing the
  * route or publishing a gameplay teleport. Serialize temporary poses. */
 withPreparationView(x:number,y:number,z:number,heading:number,prepare:()=>Promise<void>):Promise<void>{
  const task=this.preparationTail.then(async()=>{
   if(!this.course||this.destroyed){await prepare();return;}
   await waitForRideModel(this.prepare(this.lastTime??0,true),20000);
   const root=this.aircraft?.root;
   if(!root||this.destroyed)throw Error('Autonomous Jetson shader preparation requires the authored patrol');
   const position=root.position.clone(),rotation=root.rotation.clone(),visible=root.visible;
   try{
    root.position.set(x+15*Math.sin(heading),y+2.5,z+15*Math.cos(heading));
    root.rotation.set(0,heading,0,'YXZ');root.visible=true;root.updateMatrixWorld(true);
    await prepare();
   }finally{
    root.position.copy(position);root.rotation.copy(rotation);root.visible=visible;root.updateMatrixWorld(true);
   }
  });
  this.preparationTail=task.catch(()=>{});
  return task;
 }
 update(time:number,x:number,z:number,running:boolean){
  if(!this.course||this.destroyed)return;
  if(!this.started&&running){
   // Start the ambient circuit near the first active player instead of
   // silently patrolling the opposite shore for the entire first lap.
   let index=0,best=Infinity;
   for(let i=0;i<this.course.nodes.length;i++){
    const p=this.course.nodes[i],distance=(p.x-x)**2+(p.z-z)**2;
    if(distance<best){best=distance;index=i;}
   }
   this.clock=this.course.lengths[index]/this.course.speed;
   this.started=true;
  }
  if(this.lastTime===undefined)this.lastTime=time;
  const dt=Math.max(0,Math.min(.12,time-this.lastTime));
  this.lastTime=time;
  if(running)this.clock+=dt;
  const pose=patrolPose(this.course,this.clock,this.terrain) as HoverPose;
  this.lastPose={x:pose.x,y:pose.y,z:pose.z};
  const distance=Math.hypot(pose.x-x,pose.z-z);
  if(!running||distance>850){
   if(this.aircraft)this.aircraft.root.visible=false;
   return;
  }
  if(!this.aircraft){
   if(distance<680)void this.prepare(time);
   return;
  }
  this.aircraft.root.visible=true;
  this.aircraft.update(pose,dt,running,.62,1,true,false,
   {open:false,throttle:.62,steer:0,reduced:false,floor:(px,pz)=>this.terrain.height(px,pz)});
 }
 get diagnostics(){
  return {enabled:!!this.course,oneAircraft:!!this.aircraft,loading:this.loading,
   routeLength:this.course?.length??0,speed:this.course?.speed??0,visible:this.aircraft?.root.visible??false,
   // Read-only position for existing opt-in ?check camera-framing evidence.
   // No physical movement, shaders or authored model content is changed.
   pose:this.lastPose??null};
 }
 dispose(){
  this.destroyed=true;if(patrolsByScene.get(this.scene)===this)patrolsByScene.delete(this.scene);
  this.aircraft?.dispose();this.aircraft=undefined;
 }
}
