/** Dog-only navigation and buoyancy. The authored beach shelf is not survey
 * bathymetry and never grants the player or a vessel water-travel permission. */
import type {RockContact,RockVector} from './rockContacts.ts';
export type DogWaterPoint={x:number;z:number;y?:number;stopRadius?:number};
export type DogWaterSample={floor:number;surface:number;wet:boolean;dx:number;dz:number;tag?:'Ground'|'Water-Surface'|'Rock-Surface';normal?:RockVector;support?:RockContact;traction?:number};
export type DogSwimEntry={id:string;x:number;z:number;nx:number;nz:number;distance:number};
export type DogClamberPlan={start:RockVector;landing:RockVector;normal:RockVector;supportId:string;traction:number;clear:(from:RockVector,to:RockVector)=>boolean;settle:(x:number,z:number,y:number)=>number|null};
export type DogWaterEnvironment={
 sample:(x:number,z:number,referenceY?:number)=>DogWaterSample|null;
 clear:(from:{x:number;y:number;z:number},to:{x:number;y:number;z:number},radius:number)=>boolean;
 clamber?:(from:SwimmingDog,towards:DogWaterPoint)=>DogClamberPlan|null;
 rockAhead?:(from:DogWaterPoint,towards:DogWaterPoint)=>boolean;
};
export type SwimmingDog={x:number;y:number;z:number;heading:number;speed:number;groundPitch:number;groundRoll:number;sit:number;lie:number;swimBlend?:number;wetness?:number;paddlePhase?:number;reducedMotion?:boolean;waterMode?:DogSwimmingMode;clamberBlend?:number;clamberPhase?:number;rockSupport?:string|null;rockTraction?:number;rockNormal?:RockVector|null};
export type DogSwimmingMode='land'|'wading'|'swimming';
export type DogSwimTrip='idle'|'approach'|'outbound'|'treading'|'returning'|'tracking';
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const smooth=(a:number,b:number,n:number)=>{const t=clamp((n-a)/(b-a),0,1);return t*t*(3-2*t);};
const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
export const DOG_WATER_LIMITS=Object.freeze({radius:.28,entryReach:28,entryInset:3,swimDistance:11,laneHalfWidth:2.4,floatDraft:.48,maxSwimSpeed:1.45});

export function dogEntryPoint(entry:DogSwimEntry,distance:number):DogWaterPoint{return{x:entry.x+entry.nx*distance,z:entry.z+entry.nz*distance};}
export function inDogSwimLane(entry:DogSwimEntry,x:number,z:number){
 const dx=x-entry.x,dz=z-entry.z,along=dx*entry.nx+dz*entry.nz,across=dx*entry.nz-dz*entry.nx;
 return along>=-DOG_WATER_LIMITS.entryInset-.4&&along<=entry.distance+.4&&Math.abs(across)<=DOG_WATER_LIMITS.laneHalfWidth;
}

/** Capsule sweep: physical solids plus regularly sampled center/shoulder
 * tracks prevent a long frame from jumping a bank, dry gap, or narrow wall. */
export function dogWaterPathClear(env:DogWaterEnvironment,a:DogWaterPoint,b:DogWaterPoint,landOnly=false,entry?:DogSwimEntry){
 const length=Math.hypot(b.x-a.x,b.z-a.z),steps=Math.max(1,Math.ceil(length/.20));
 const sx=length?(b.z-a.z)/length:1,sz=length?-(b.x-a.x)/length:0;
 let before=env.sample(a.x,a.z,a.y);if(!before||!Number.isFinite(before.floor+before.surface)||landOnly&&before.wet)return false;
 let from={x:a.x,y:before.wet?Math.max(before.floor,before.surface-DOG_WATER_LIMITS.floatDraft):before.floor,z:a.z},previous=from;
 for(let i=1;i<=steps;i++){
  const t=i/steps,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
  const sample=env.sample(x,z,before.floor);if(!sample||!Number.isFinite(sample.floor+sample.surface)||landOnly&&sample.wet)return false;
  if(entry&&!inDogSwimLane(entry,x,z))return false;
  if(!sample.wet&&!before.wet&&Math.abs(sample.floor-before.floor)>.22)return false;
  for(const side of [-1,1]){
   const shoulder=env.sample(x+sx*side*DOG_WATER_LIMITS.radius,z+sz*side*DOG_WATER_LIMITS.radius,sample.floor);
   if(!shoulder||landOnly&&shoulder.wet||!Number.isFinite(shoulder.floor+shoulder.surface))return false;
  }
  const next={x,y:sample.wet?Math.max(sample.floor,sample.surface-DOG_WATER_LIMITS.floatDraft):sample.floor,z};
  // Follow a rock's sampled contour rather than sweeping a chord through its
  // crown. Clear land/water stretches retain the original single long sweep.
  if(sample.tag==='Rock-Surface'||before.tag==='Rock-Surface'){
   if(!env.clear(from,previous,DOG_WATER_LIMITS.radius)||!env.clear(previous,next,DOG_WATER_LIMITS.radius))return false;
   from=next;
  }
  previous=next;before=sample;
 }
 return env.clear(from,previous,DOG_WATER_LIMITS.radius);
}

export function nearestDogSwimEntry(entries:readonly DogSwimEntry[],env:DogWaterEnvironment,point:DogWaterPoint){
 return entries.filter(e=>Math.hypot(e.x-point.x,e.z-point.z)<=DOG_WATER_LIMITS.entryReach)
  .sort((a,b)=>Math.hypot(a.x-point.x,a.z-point.z)-Math.hypot(b.x-point.x,b.z-point.z))
  .slice(0,8).find(e=>dogWaterPathClear(env,point,dogEntryPoint(e,-DOG_WATER_LIMITS.entryInset),true));
}

/** Fixed substeps, an analytic critically damped heave spring, and a maximum
 * excursion make the result stable across 30/60/120 Hz and stalled frames. */
export class DogSwimming {
 mode:DogSwimmingMode='land';trip:DogSwimTrip='idle';blocked=false;wetness=0;
 private env:DogWaterEnvironment;private entry?:DogSwimEntry;private verticalSpeed=0;
 private phase=0;private blend=0;private outboundTime=0;
 private held=false;private wetContact=false;private dryStart=0;private drySeconds=30;
 private exposureScale=1;
 constructor(env:DogWaterEnvironment){this.env=env;}
 get active(){return this.trip!=='idle';}
 get controlsHorizontal(){return this.active&&this.trip!=='tracking';}
 get destination(){return this.entry;}
 start(entry:DogSwimEntry,dog:SwimmingDog){
  if(this.active||!dogWaterPathClear(this.env,dog,dogEntryPoint(entry,-DOG_WATER_LIMITS.entryInset),true)||
   !dogWaterPathClear(this.env,dogEntryPoint(entry,-DOG_WATER_LIMITS.entryInset),dogEntryPoint(entry,entry.distance),false,entry))return false;
  this.entry=entry;this.trip='approach';this.held=false;this.blocked=false;this.verticalSpeed=0;this.outboundTime=0;dog.speed=0;dog.sit=dog.lie=0;return true;
 }
 returnToShore(){this.held=false;if(this.active&&this.trip!=='tracking'){this.trip=this.trip==='approach'?'idle':'returning';this.blocked=false;}}
 hold(){if(this.active){this.held=true;if(this.mode==='land')this.trip='idle';else if(this.trip!=='tracking')this.trip='treading';}}
 releaseToNavigation(){this.held=false;if(this.active)this.trip='tracking';this.entry=undefined;}
 /** Called only for an explicit game relocate/reset or a passenger transfer. */
 reset(){this.entry=undefined;this.trip='idle';this.mode='land';this.blocked=this.held=false;this.verticalSpeed=this.blend=0;}
 /** Tracking leaves horizontal movement with the navigation controller while
  * automatically enabling float/paddle on a validated Water-Surface nav tag. */
 update(dog:SwimmingDog,seconds:number,reducedMotion=false,automaticWater=false,exposureSeconds=seconds){
  const dt=Number.isFinite(seconds)?clamp(seconds,0,.25):0;
  const exposure=Number.isFinite(exposureSeconds)?Math.max(0,exposureSeconds):dt;this.exposureScale=dt?exposure/dt:0;
  dog.reducedMotion=reducedMotion;
  if(!dt){this.present(dog);return;}
  // The ordinary land follower already owns ground collision. Avoid repeating
  // terrain/solid queries at swim-substep frequency while no trip is active.
  if(!this.active&&automaticWater){const contact=this.env.sample(dog.x,dog.z,dog.y);if(contact?.tag==='Water-Surface'&&contact.wet){this.trip='tracking';this.entry=undefined;this.held=false;}}
  if(!this.active){this.mode='land';this.blend*=Math.exp(-dt*8);this.updateCoat(false,0,exposure);this.present(dog);return;}
  const n=Math.max(1,Math.ceil(dt*120)),h=dt/n;
  for(let i=0;i<n;i++)this.step(dog,h,reducedMotion);
  this.present(dog);
 }
 private step(dog:SwimmingDog,dt:number,reduced:boolean){
  let sample=this.env.sample(dog.x,dog.z,dog.y);
  if(!sample){dog.speed=0;this.blocked=this.active;return;}
  if(this.controlsHorizontal&&this.entry){
   // Return automatically after a short excursion, even if the rider departs.
   this.outboundTime+=dt*this.exposureScale;if(!this.held&&this.outboundTime>35&&this.trip!=='returning')this.returnToShore();
   const target=dogEntryPoint(this.entry,this.trip==='approach'||this.trip==='returning'?-DOG_WATER_LIMITS.entryInset:this.entry.distance);
   const dx=target.x-dog.x,dz=target.z-dog.z,distance=Math.hypot(dx,dz);
   const desired=this.held||this.trip==='treading'?0:Math.min(sample.wet?DOG_WATER_LIMITS.maxSwimSpeed:2.1,Math.max(0,distance-.06)*2.6);
   dog.speed+=(desired-dog.speed)*(1-Math.exp(-dt*5));
   if(distance<.16){
    if(this.trip==='approach')this.trip='outbound';
    else if(this.trip==='outbound')this.trip='treading';
    else if(this.trip==='returning'&&!sample.wet){this.trip='idle';dog.speed=0;}
   }
   if(this.active&&!this.held&&this.trip!=='treading'&&distance>.06){
    const step=Math.min(distance,dog.speed*dt),to={x:dog.x+dx/distance*step,z:dog.z+dz/distance*step};
    const lane=this.trip==='approach'?undefined:this.entry;
    if(dogWaterPathClear(this.env,dog,to,this.trip==='approach',lane)){
     dog.x=to.x;dog.z=to.z;dog.heading+=angle(Math.atan2(dx,dz)-dog.heading)*(1-Math.exp(-dt*7));
     sample=this.env.sample(dog.x,dog.z,dog.y)!;this.blocked=false;
    }else{dog.speed=0;this.blocked=true;}
   }
  }
  const depth=sample.wet?Math.max(0,sample.surface-sample.floor):0;
  this.mode=!sample.wet?'land':depth>(this.mode==='swimming'?.40:.50)?'swimming':'wading';
  const targetWet=sample.wet?smooth(.01,.40,depth):0;
  this.updateCoat(sample.wet,targetWet,dt*this.exposureScale);
  this.blend+=(smooth(.28,.56,depth)-this.blend)*(1-Math.exp(-dt*8));
  if(this.active||sample.wet){
   // Never blend Sit/Down into a submerged breathing pose.
   dog.sit=dog.lie=0;
   const target=Math.max(sample.floor,sample.surface-DOG_WATER_LIMITS.floatDraft);
   if(!sample.wet){dog.y=sample.floor;this.verticalSpeed=0;}
   else{
    const omega=9,offset=dog.y-target,c=this.verticalSpeed+omega*offset,decay=Math.exp(-omega*dt);
    dog.y=target+(offset+c*dt)*decay;this.verticalSpeed=(this.verticalSpeed-omega*c*dt)*decay;
    dog.y=Math.max(sample.floor,sample.surface-.56,dog.y);
   }
   const sine=Math.sin(dog.heading),cosine=Math.cos(dog.heading);
   dog.groundPitch=sample.wet?-Math.atan(sample.dx*sine+sample.dz*cosine)*this.blend:0;
   dog.groundRoll=sample.wet?Math.atan(sample.dx*cosine-sample.dz*sine)*this.blend:0;
  }
  if(!reduced)this.phase=(this.phase+dt*(1.05+Math.min(1.5,dog.speed)*.34))%1;
  if(this.trip==='tracking'&&!sample.wet)this.trip='idle';
 }
 private updateCoat(wet:boolean,target:number,dt:number){
  if(wet){this.wetContact=true;this.drySeconds=0;this.wetness+=(Math.max(target,this.wetness)-this.wetness)*(1-Math.exp(-dt*3));return;}
  if(this.wetContact){this.wetContact=false;this.dryStart=this.wetness;this.drySeconds=0;}
  this.drySeconds=Math.min(30,this.drySeconds+dt);if(this.drySeconds>30-1e-8)this.drySeconds=30;this.wetness=this.dryStart*Math.max(0,1-this.drySeconds/30);
 }
 private present(dog:SwimmingDog){dog.swimBlend=this.blend;dog.wetness=this.wetness;dog.paddlePhase=this.phase;dog.waterMode=this.mode;}
}
