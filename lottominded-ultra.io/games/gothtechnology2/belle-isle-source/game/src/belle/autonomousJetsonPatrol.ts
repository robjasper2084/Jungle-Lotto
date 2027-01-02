import {cacheIdleVehicleMatrices} from './idleVehicleMatrices.ts';
import {patrolPilotBatches} from './patrolPilotBatches.ts';
import * as T from 'three';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import type {VehicleModel} from './vehicles/models.ts';
import type {HoverPose} from './hoverController.ts';
import {buildCoastlinePatrol,patrolPose} from './coastlinePatrolRoute.mjs';

const patrols=new WeakMap<T.Scene,AutonomousJetsonPatrol>();
const seatViews=new WeakMap<T.Scene,T.WebGLRenderer>();
export function enablePatrolSeatBatches(scene:T.Scene,renderer:T.WebGLRenderer){
 if(T.REVISION==='185'&&renderer instanceof T.WebGLRenderer&&renderer.capabilities.isWebGL2)seatViews.set(scene,renderer);
}
export function preloadBridgePatrol(scene:T.Scene,time:number){
 return patrols.get(scene)?.preloadForShaders(time);
}

export class AutonomousJetsonPatrol{
 private readonly releaseHooks:()=>void;
 private readonly course;
 private aircraft?:VehicleModel;
 private pilot?:ReturnType<typeof patrolPilotBatches>;
 beginPilotView(camera:T.Camera,displaySeats=false){
  if(this.aircraft?.root.visible&&this.aircraft.root.parent===this.scene)this.pilot?.begin(camera,displaySeats);
 }
 endPilotView(){this.pilot?.end();}
 private loading?:Promise<void>;
 private shaderPreload=false;
 private retryAfter=0;
 private clock=0;
 private started=false;
 private lastTime:number|undefined;
 private lastPose?:{x:number;y:number;z:number};
 private destroyed=false;
 private readonly scene:T.Scene;
 private readonly terrain:ParkTerrain;
 constructor(scene:T.Scene,terrain:ParkTerrain,map:ParkMap){
  // Keep constructor field initialization compatible with Node's TypeScript
  // strip-only loader used by the actual PR test runner.
  this.scene=scene;
  this.terrain=terrain;
  // map.shoreline is the mainland riverbank, not the island boundary.
  this.course=buildCoastlinePatrol(map.island);
  patrols.set(scene,this);
  const jetsonPatrol=this;
  // Select the pilot's display batches only after the camera and bones are
  // current. Leave shadow casters, XR, offscreen passes and overrides native.
  const beforePilot=scene.onBeforeRender,afterPilot=scene.onAfterRender;
  scene.onBeforeRender=function(...args){
   jetsonPatrol.endPilotView();
   beforePilot.apply(this,args);
   const [r,,view,target]=args;
   if(!target&&!r.xr.isPresenting&&r.sortObjects&&!scene.overrideMaterial&&
     view instanceof T.PerspectiveCamera&&!(view instanceof T.ArrayCamera)&&!view.reversedDepth)
    jetsonPatrol.beginPilotView(view,seatViews.get(scene)===r&&args[1]===scene&&r.getRenderTarget()===null);
  };
  scene.onAfterRender=function(...args){
   jetsonPatrol.endPilotView();
   afterPilot.apply(this,args);
  };
  this.releaseHooks=()=>{
   if(scene.onBeforeRender===pilotBefore)scene.onBeforeRender=beforePilot;
   if(scene.onAfterRender===pilotAfter)scene.onAfterRender=afterPilot;
  };
  const pilotBefore=scene.onBeforeRender,pilotAfter=scene.onAfterRender;
 }
 async preloadForShaders(now:number){
  if(!this.aircraft&&!this.loading)this.shaderPreload=true;
  await this.prepare(now);
  return this.aircraft?.root;
 }
 private prepare(now:number){
  if(this.aircraft||!this.course||this.destroyed||now<this.retryAfter)return;
  return this.loading??=this.load(now).finally(()=>{this.loading=undefined;});
 }
 private async load(now:number){
  try{
   // The ride selector and the normal visibility trigger share this aircraft.
   const {createVehicleModel}=await import('./vehicles/models.ts');
   const model=await createVehicleModel({vehicle:'jetson',pilot:'professional',livery:'industrial'},
    {preview:true,compactDashboard:true});
   if(this.destroyed){model.dispose();return;}
   this.aircraft=model;model.root.name='Autonomous Jetson ONE · Belle Isle coastline patrol';
   model.firstPerson(false);model.root.visible=false;
   const seats=seatViews.has(this.scene)&&model.choice.vehicle==='jetson'&&model.choice.pilot==='professional'&&model.choice.livery==='industrial';
   this.pilot=patrolPilotBatches(model.rider,model.root,seats);
   this.scene.add(model.root);
   cacheIdleVehicleMatrices(model.root,this.scene);
  }catch(error){
   this.retryAfter=now+45;
   console.warn('Autonomous Jetson patrol unavailable',error);
  }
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
  // Retain the original first-appearance radius even when the model was decoded earlier.
  if(this.shaderPreload&&distance>=680)return;
  this.shaderPreload=false;
  if(!this.aircraft){
   if(distance<680)void this.prepare(time);
   return;
  }
  this.aircraft.root.visible=true;
  this.aircraft.update(pose,dt,running,.62,1,true,false,
   {open:false,throttle:.62,steer:0,reduced:false,floor:(px,pz)=>this.terrain.height(px,pz)});
 }
 get diagnostics(){
  return {enabled:!!this.course,oneAircraft:!!this.aircraft,loading:!!this.loading,
   routeLength:this.course?.length??0,speed:this.course?.speed??0,visible:this.aircraft?.root.visible??false,
   // Read-only position for existing opt-in ?check camera-framing evidence.
   // No physical movement, shaders or authored model content is changed.
   pose:this.lastPose??null};
 }
 dispose(){
  this.releaseHooks();
  if(patrols.get(this.scene)===this)patrols.delete(this.scene);
  this.destroyed=true;this.pilot?.dispose();this.pilot=undefined;this.aircraft?.dispose();this.aircraft=undefined;
 }
}
