import type {HoverController,FlightObstacle} from './hoverController.ts';

export type PatrolTrick='left'|'right'|'front'|'back';
export type TrickPose={move:PatrolTrick;progress:number};
const jetsonHeights=[-.8,.65,2.3,4.2];
export const jetsonStuntHeight=8;
export const trickDuration=(move:PatrolTrick)=>move==='left'||move==='right'?1.18:1.38;

/** The flight controller owns translation, collision response and normal attitude.
 * Track a single complete rotation separately so the stabilizer never fights it. */
export class PatrolMoves{
 private current?:TrickPose;
 private nextCheck=0;
 get active(){return !!this.current;}
 get pose():TrickPose|undefined{return this.current;}
 reset(){this.current=undefined;this.nextCheck=0;}
 private clear(sim:HoverController,obstacle:FlightObstacle|undefined,time:number){
  const p=sim.pose,dir={x:Math.sin(p.heading),y:0,z:Math.cos(p.heading)};
  if(p.speed<0){dir.x*=-1;dir.z*=-1;}
  const radius=3.7;
  const distance=3.8+Math.abs(p.speed)*time;
  const ray=(origin:{x:number;y:number;z:number},direction:typeof dir,length:number,radius:number)=>
   sim.terrain.raycastFlight(origin,direction,length,radius)==null&&obstacle?.(origin,direction,length,radius)==null;
  // Probe the full rotating rider, including the outside of the rolling arc.
  if(!ray({x:p.x,y:p.y+.4,z:p.z},{x:0,y:1,z:0},4.8,radius))return false;
  if(!ray({x:p.x,y:p.y+.15,z:p.z},{x:0,y:-1,z:0},2.1,radius))return false;
  for(const h of jetsonHeights)if(!ray({x:p.x,y:p.y+h,z:p.z},dir,distance,radius))return false;
  return true;
 }
 start(move:PatrolTrick,sim:HoverController,obstacle?:FlightObstacle){
  if(!sim.jetsonHull||!sim.highPerformance)return false;
  const p=sim.pose,altitude=p.y-sim.floor(p.x,p.z),minimum=jetsonStuntHeight;
  if(this.active||!sim.flying||sim.landed||sim.collision||sim.hazard||sim.clearance<minimum||
    !Number.isFinite(altitude+p.speed+p.lift)||altitude<minimum||altitude>sim.flightCeiling-3||
    p.lift< -2||!this.clear(sim,obstacle,trickDuration(move)))return false;
  this.current={move,progress:0};this.nextCheck=.075;return true;
 }
 advance(dt:number,sim:HoverController,obstacle?:FlightObstacle){
  const pose=this.current;if(!pose||dt<=0||!Number.isFinite(dt))return;
  const p=sim.pose,floorLimit=4;
  pose.progress=Math.min(1,pose.progress+dt/trickDuration(pose.move));
  if(pose.progress>=1-1e-9||!sim.flying||sim.landed||sim.collision||sim.clearance<floorLimit||
    p.y-sim.floor(p.x,p.z)<floorLimit||!sim.highPerformance){this.reset();return;}
  this.nextCheck-=dt;
  if(this.nextCheck<=0){
   this.nextCheck=.075;
   if(!this.clear(sim,obstacle,.16))this.reset();
  }
 }
}
