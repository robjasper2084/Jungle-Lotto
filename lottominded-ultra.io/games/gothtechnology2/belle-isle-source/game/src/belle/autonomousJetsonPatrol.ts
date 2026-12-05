import type * as T from 'three';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import type {VehicleModel} from './vehicles/models.ts';
import type {HoverPose} from './hoverController.ts';
import {buildCoastlinePatrol,patrolPose} from './coastlinePatrolRoute.mjs';

export class AutonomousJetsonPatrol{
 private readonly course;
 private aircraft?:VehicleModel;
 private loading=false;
 private retryAfter=0;
 private clock=0;
 private lastTime:number|undefined;
 private destroyed=false;
 constructor(private readonly scene:T.Scene,private readonly terrain:ParkTerrain,map:ParkMap){
  this.course=buildCoastlinePatrol(map.shoreline);
 }
 private async prepare(now:number){
  if(this.loading||this.aircraft||!this.course||this.destroyed||now<this.retryAfter)return;
  this.loading=true;
  try{
   // Dynamically import the verified, high-detail Jetson and pilot only when
   // the coastline patrol gets close enough to be visible to the player.
   const {createVehicleModel}=await import('./vehicles/models.ts');
   const model=await createVehicleModel({vehicle:'jetson',pilot:'professional',livery:'industrial'},
    {preview:true,compactDashboard:true});
   if(this.destroyed){model.dispose();return;}
   this.aircraft=model;model.root.name='Autonomous Jetson ONE · Belle Isle coastline patrol';
   model.firstPerson(false);model.root.visible=false;this.scene.add(model.root);
  }catch(error){
   this.retryAfter=now+45;
   console.warn('Autonomous Jetson patrol unavailable',error);
  }finally{this.loading=false;}
 }
 update(time:number,x:number,z:number,running:boolean){
  if(!this.course||this.destroyed)return;
  if(this.lastTime===undefined)this.lastTime=time;
  const dt=Math.max(0,Math.min(.12,time-this.lastTime));
  this.lastTime=time;
  if(running)this.clock+=dt;
  const pose=patrolPose(this.course,this.clock,this.terrain) as HoverPose;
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
   routeLength:this.course?.length??0,speed:this.course?.speed??0,visible:this.aircraft?.root.visible??false};
 }
 dispose(){
  this.destroyed=true;this.aircraft?.dispose();this.aircraft=undefined;
 }
}
