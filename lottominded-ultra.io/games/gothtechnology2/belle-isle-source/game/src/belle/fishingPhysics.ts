/** Small authored fishing approximation. Loads are normalized gameplay values,
 * not calibrated tackle strength or predictions of real fish activity. */
export type FishingEnvironment={hour:number;cloud:number;rain:number;windSpeed:number;currentSpeed:number;waterLevel:number;waterKind:'lake'|'river'};
export type FishingPhysicsPhase='ready'|'casting'|'waiting'|'bite'|'reeling'|'caught'|'lost';
export const FISHING_STEP=1/120;
export const FISHING_MAX_FRAME=.05;
export const FISHING_MAX_STEPS=6;
const clamp=(n:number,low:number,high:number)=>Math.max(low,Math.min(high,n));
const finite=(n:number|undefined,fallback:number)=>typeof n==='number'&&Number.isFinite(n)?n:fallback;
export function fishingEnvironment(value:Partial<FishingEnvironment>={}):FishingEnvironment{
 return {hour:((finite(value.hour,12)%24)+24)%24,cloud:clamp(finite(value.cloud,0),0,1),rain:clamp(finite(value.rain,0),0,1),
  windSpeed:clamp(finite(value.windSpeed,0),0,20),currentSpeed:clamp(finite(value.currentSpeed,0),0,3),
  waterLevel:clamp(finite(value.waterLevel,0),-10,1000),waterKind:value.waterKind==='river'?'river':'lake'};
}
// Same order as the four established FISH entries and catch journal names.
export const FISHING_SPECIES=Object.freeze([
 Object.freeze({pull:.65,beat:2.6,burst:.20,reelRate:.118,biteWindow:4.5,slackLimit:5,day:.25,twilight:.25,river:.90}),
 Object.freeze({pull:1.00,beat:2.0,burst:.38,reelRate:.106,biteWindow:4.0,slackLimit:4,day:.10,twilight:.40,river:1.30}),
 Object.freeze({pull:.46,beat:3.6,burst:.12,reelRate:.130,biteWindow:5.0,slackLimit:6,day:.65,twilight:.10,river:.72}),
 Object.freeze({pull:1.12,beat:1.55,burst:.48,reelRate:.099,biteWindow:4.2,slackLimit:4.5,day:-.10,twilight:.65,river:.90})
]);
export function fishingActivity(index:number,environment:Partial<FishingEnvironment>={}){
 const e=fishingEnvironment(environment),p=FISHING_SPECIES[clamp(Math.floor(finite(index,0)),0,3)];
 const daylight=Math.max(0,Math.sin((e.hour-6)*Math.PI/12));
 const twilight=Math.exp(-(((e.hour-6.5)/2.1)**2))+Math.exp(-(((e.hour-18.5)/2.1)**2));
 const shade=1-.35*e.cloud,habitat=e.waterKind==='river'?p.river:1;
 return clamp((.65+p.day*daylight*shade+p.twilight*twilight+.12*e.cloud+.08*e.rain-.012*e.windSpeed)*habitat,.35,1.65);
}
export function chooseFishingSpecies(random:number,environment:Partial<FishingEnvironment>={}){
 const weights=FISHING_SPECIES.map((_,i)=>fishingActivity(i,environment));
 let value=clamp(finite(random,.5),0,1-Number.EPSILON)*weights.reduce((a,b)=>a+b,0);
 for(let i=0;i<weights.length;i++){value-=weights[i];if(value<0)return i;}
 return weights.length-1;
}
export function fishingPull(index:number,time:number,environment:FishingEnvironment){
 const p=FISHING_SPECIES[clamp(Math.floor(finite(index,0)),0,3)],t=finite(time,0);
 const beat=.5+.5*Math.sin(t*p.beat+index*.7),burst=Math.max(0,Math.sin(t*.71+index*1.17))**6;
 return clamp(p.pull*(.35+.5*beat+p.burst*burst)+environment.currentSpeed*.10,0,1.7);
}

/** A damped buoyancy spring integrated only with the session's fixed step. */
export class FishingBobber{
 height=.055;velocity=0;
 reset(waterLevel=0){this.height=finite(waterLevel,0)+.055;this.velocity=0;}
 step(seconds:number,restHeight:number){
  if(!Number.isFinite(seconds)||seconds<=0||!Number.isFinite(restHeight))return;
  const dt=Math.min(FISHING_STEP,seconds),omega=12;
  this.velocity+=(omega*omega*(restHeight-this.height)-2*.92*omega*this.velocity)*dt;
  this.velocity=clamp(this.velocity,-3,3);this.height+=this.velocity*dt;
  // A changed water datum cannot leave the float indefinitely detached.
  this.height=clamp(this.height,restHeight-.45,restHeight+.45);
 }
}

export class FishingPhysics{
 readonly bobber=new FishingBobber();
 tension=.25;loadVelocity=0;pull=0;slack=0;drift=0;
 reset(waterLevel=0){this.tension=.25;this.loadVelocity=this.pull=this.slack=this.drift=0;this.bobber.reset(waterLevel);}
 get lineSag(){return .035+.43*(1-Math.min(1,this.tension))**2+.12*this.slack;}
 step(dt:number,time:number,fishTime:number,phase:FishingPhysicsPhase,reel:boolean,species:number,environment:FishingEnvironment){
  if(!Number.isFinite(dt)||dt<=0)return;
  dt=Math.min(FISHING_STEP,dt);
  this.pull=phase==='reeling'?fishingPull(species,fishTime,environment):0;
  if(phase==='reeling'){
   // Reeling takes up elastic slack; easing pays out line. Fish bursts and
   // surface drag change the load, with damped response instead of a hard jump.
   const surfaceDrag=Math.min(.035,Math.abs(this.bobber.velocity)*.025);
   const rate=reel?.13+this.pull*.20+surfaceDrag:-.43+this.pull*.055;
   this.loadVelocity+=(rate-this.loadVelocity)*(1-Math.exp(-dt*12));
   this.tension=clamp(this.tension+this.loadVelocity*dt,0,1.01);
  }
  this.slack=clamp((.18-this.tension)/.18,0,1);
  const dip=phase==='bite'?.10+.035*(.5+.5*Math.sin(fishTime*15)):phase==='reeling'?.025*this.pull:0;
  const wave=(.012+environment.windSpeed*.001+environment.rain*.004)*Math.sin(time*3);
  this.bobber.step(dt,environment.waterLevel+.055+wave-dip);
  // Drift is toward the bank along the already checked cast corridor only.
  const driftTarget=Math.min(.32,environment.currentSpeed*.10+environment.windSpeed*.007)*(.7+.3*Math.sin(time*.6));
  this.drift+=(driftTarget-this.drift)*(1-Math.exp(-dt*1.8));
 }
}
