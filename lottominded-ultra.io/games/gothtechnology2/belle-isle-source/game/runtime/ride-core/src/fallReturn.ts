import type {RidePose} from './controller.ts';
import {getUpPose} from './fallMotion.ts';
import {mountedClearance} from './mountedClearance.ts';
import {footCycleDistance} from './onFootGait.ts';
import {angle,clamp} from './rideDynamics.ts';
import {createGroundSample,type GroundSample,type TerrainSampler} from './terrain.ts';
import {wheelPickupTiming,WHEEL_PICKUP_TOTAL} from './wheelPickupTiming.ts';

const rise=1.05,turn=.32;
const smooth=(x:number)=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
function supported(ground:GroundSample,y:number){
 return !ground.offCourse&&ground.normal.y>=.85&&Math.abs(ground.height-y)<=.30;
}

// A normal supported rise works beside the wheel. Beyond arm's reach,
// retrace the separation on foot before starting the same pickup as F.
// Never start a walk through a barrier or across a drop between two sweeps.
export function planFallReturn(rest:RidePose,terrain:TerrainSampler){
 if(rest.airHeight>.04||rest.crashContact<.99)return;
 const c=Math.cos(rest.headingY),s=Math.sin(rest.headingY);
 const x=rest.x+c*rest.crashLateral+s*rest.crashForward;
 const z=rest.z-s*rest.crashLateral+c*rest.crashForward;
 const parkX=rest.x+c*rest.wheelCrashLateral+s*rest.wheelCrashForward;
 const parkZ=rest.z-s*rest.wheelCrashLateral+c*rest.wheelCrashForward;
 const distance=Math.hypot(parkX-x,parkZ-z);
 if(!Number.isFinite(distance)||distance<1.1||distance>18)return;
 const dx=(parkX-x)/distance,dz=(parkZ-z)/distance;
 const ground=createGroundSample();
 let y=rest.y;
 const count=Math.ceil(distance/.35);
 for(let i=0;i<=count;i++){
  const px=x+(parkX-x)*i/count,pz=z+(parkZ-z)*i/count;
  terrain.sampleGround(px,pz,ground,y);
  if(!supported(ground,y))return;
  y=ground.height;
  if(i<count&&mountedClearance(terrain,{x:px,y,z:pz},{x:dx,y:0,z:dz},distance/count+.28)!==null)return;
 }
 const travel=distance-.30,seconds=Math.max(.55,travel/3.4+.25);
 return {x,z,parkX,parkY:y,parkZ,dx,dz,travel,seconds,heading:Math.atan2(dx,dz)};
}

export function stepFallReturn(plan:NonNullable<ReturnType<typeof planFallReturn>>,rest:RidePose,age:number,
 p:RidePose,terrain:TerrainSampler,ground:GroundSample){
 const {x,z,parkX,parkY,parkZ,dx,dz,travel,seconds,heading}=plan;
 const walking=age-rise-turn,mountTime=Math.max(0,walking-seconds);
 const wheel=wheelPickupTiming(mountTime);
 const t=clamp(walking,0,seconds),ramp=.25,pace=travel/(seconds-ramp);
 const speed=Math.min(3.4,pace)*Math.min(1,t/ramp,(seconds-t)/ramp);
 const walked=t<ramp?pace*t*t/(2*ramp):t>seconds-ramp?travel-pace*(seconds-t)**2/(2*ramp):pace*(t-ramp*.5);
 const nextX=x+dx*(walked+.30*wheel.mount),nextZ=z+dz*(walked+.30*wheel.mount);
 // At the first rise the pose origin is still the crash origin, not the body.
 // Recheck each actual step, including the final transfer onto the pedals.
 const step=walking>0?Math.hypot(nextX-p.x,nextZ-p.z):0;
 terrain.sampleGround(nextX,nextZ,ground,p.y);
 if(!supported(ground,p.y))return 'blocked';
 if((step>0||mountTime>0)&&mountedClearance(terrain,p,{x:dx,y:0,z:dz},step+.28)!==null)return 'blocked';
 if(mountTime>=WHEEL_PICKUP_TOTAL)return 'complete';
 if(age<rise){
  getUpPose(rest,age/rise,p,false);
  p.wheelCrashLateral-=rest.crashLateral;p.wheelCrashForward-=rest.crashForward;
  p.crashLateral=p.crashForward=0;
 }else{
  if(p.crashMotion){
   for(const k of Object.keys(p) as (keyof RidePose)[])if(k.startsWith('crash')||k.startsWith('wheelCrash'))p[k]=0;
  }
  p.bodyPitch=p.bodyTwist=p.bodyChestRoll=p.crouch=p.rollAngle=p.wheelPitch=0;
  p.stopFoot=p.airHeight=p.airBlend=0;
 }
 p.x=nextX;p.z=nextZ;p.y=ground.height;
 p.headingY=rest.headingY+angle(heading-rest.headingY)*smooth((age-rise)/turn)*(1-wheel.mount);
 p.footMode=mountTime>0?3:2;p.footBlend=1-wheel.mount;p.footMountTime=mountTime;
 p.footTime=age;p.footCycle=walked/footCycleDistance(pace);p.footPhase=p.footCycle%1;
 p.speed=speed;p.velocityX=dx*speed;p.velocityZ=dz*speed;
 p.parkX=parkX;p.parkY=parkY;p.parkZ=parkZ;p.parkHeading=rest.headingY;
 p.parkLean=rest.wheelCrashLean*(1-wheel.grip)*(1-smooth(wheel.phase/.34));
 p.parkSpin=rest.wheelCrashSpin*(1-smooth(wheel.phase/.34));
 return 'moving';
}
