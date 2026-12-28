import {FishingSession,CAST_SECONDS,FISH,type FishingSpot} from './fishingPlan.ts';
import {chooseFishingSpecies,fishingActivity,fishingEnvironment,FISHING_STEP,FISHING_MAX_FRAME,FISHING_MAX_STEPS,FISHING_SPECIES,FishingPhysics,type FishingEnvironment} from './fishingPhysics.ts';
import {DETROIT_RIVER_CURRENT} from './detroitRiverEnvironment.ts';
import type {DisplayedWaterSurface} from './displayedWater.ts';
import type {ParkTerrain} from './terrain.ts';
import type {FlightObstacle} from './hoverController.ts';

export type Launch={name:string;x:number;z:number;heading:number};
export function paddleLaunches(spots:FishingSpot[]):Launch[]{
 // The lagoon launch faces west into open water, clear of the east bank family.
 return [{name:'Blue Heron Lagoon',x:3931,z:-193,heading:-1.72},
  ...spots.map(({name,stand,cast})=>({name,x:cast[0],z:cast[1],heading:Math.atan2(cast[0]-stand[0],cast[1]-stand[1])}))];
}

/** Check the entire retrieve, not just the splash point. Keep the hook outside
 * the bow and shorten the cast near banks, bridge piers and other craft. */
export function paddleCast(p:Pick<Launch,'x'|'z'|'heading'>,water:DisplayedWaterSurface,terrain:ParkTerrain,traffic?:FlightObstacle,limit=15){
 const dx=Math.sin(p.heading),dz=Math.cos(p.heading),level=water.datum(p.x,p.z);
 let range=0;
 for(let d=.25;d<=15;d+=.25){
  const x=p.x+d*dx,z=p.z+d*dz;
  if(water.datum(x,z)!==level||!water.isWater(x,z))break;
  range=d;
 }
 const origin={x:p.x,y:level+1.02,z:p.z};
 for(let r=Math.min(limit,range-.25);r>=5;r-=.5){
  // Three chords approximate a lobbed cast. Also check the low, taut line.
  const tip={x:p.x+dx*r,z:p.z+dz*r,y:water.height(p.x+dx*r,p.z+dz*r)+.05};
  let clear=true;
  for(const [a,b] of [[0,1],[0,.33],[.33,.67],[.67,1]]){
   const rise=(u:number)=>(tip.y-origin.y)*u+4*u*(1-u)*Math.min(2.05,.16*r);
   const start={x:p.x+a*r*dx,y:origin.y+rise(a),z:p.z+a*r*dz};
   const dy=rise(b)-rise(a),length=Math.hypot((b-a)*r,dy);
   const dir={x:(b-a)*r*dx/length,y:dy/length,z:(b-a)*r*dz/length};
   if(terrain.raycastFlight(start,dir,length,.13)!==null||traffic?.(start,dir,length,.13)!=null){clear=false;break;}
  }
  if(clear)return [tip.x,tip.z] as [number,number];
 }
}

export type Bait='worm'|'minnow'|'grub';
// Game tuning in FISH order: yellow perch, smallmouth, bluegill, largemouth.
// Worms keep the island's general-purpose odds. Other baits shift interest
// within the current habitat instead of guaranteeing a particular catch.
const preference={
 worm:[1,1,1,1],
 minnow:[1.55,.95,.27,1.75],
 grub:[.7,1.85,.75,1.15]
} as const;
const typicalKg=[.19,.68,.13,1.05] as const;
const clamp=(n:number,min=0,max=1)=>Math.max(min,Math.min(max,n));

function selectFish(random:number,bait:Bait,environment:FishingEnvironment){
 if(bait==='worm')return chooseFishingSpecies(random,environment);
 const weights=preference[bait].map((weight,i)=>weight*fishingActivity(i,environment));
 let remaining=random*weights.reduce((a,b)=>a+b,0);
 for(let i=0;i<weights.length-1;i++){
  remaining-=weights[i];
  if(remaining<0)return i;
 }
 return weights.length-1;
}

/** The same tackle is usable on the bank and on both anchored hulls. */
export class PaddleFishingSession extends FishingSession{
 readonly tackle=new FishingPhysics();
 readonly environment:FishingEnvironment;
 bait:Bait='worm';
 drag=.55;
 distance=12;
 landingRange=2.65;
 // Enable the active lure and rod controls only after boarding a paddle craft.
 paddlePlay=false;
 twitchCount=0;
 perfectStrike=false;
 counters=0;
 streak=0;
 private lastTwitch=-10;
 private cooldown=0;
 private turn=0;
 private pulled=0;
 private runIndex=0;
 private feedbackUntil=0;
 private feedbackText='';
 get feedback(){return this.elapsed<this.feedbackUntil?this.feedbackText:'';}
 get attackWindow(){
  if(!this.paddlePlay||this.phase!=='waiting'||this.elapsed<this.cooldown)return false;
  const beat=(this.age+.075*this.catchIndex)%1.36;
  return beat>=.48&&beat<1.19;
 }
 get rodDirection(){return this.paddlePlay&&this.running?this.turn:0;}
 get rodSweep(){return this.pulled;}
 get pop(){return this.phase==='waiting'?Math.max(0,1-(this.elapsed-this.lastTwitch)*3.4):0;}
 get points(){
  return Math.round(this.cm*2+100*this.kg+this.counters*40+this.twitchCount*20+(this.perfectStrike?60:0)+(this.streak-1)*25);
 }
 private cue(text:string,duration=.64){
  this.feedbackText=text;this.feedbackUntil=this.elapsed+duration;
 }
 twitch(){
  if(!this.paddlePlay||this.phase!=='waiting'||this.elapsed<this.cooldown)return;
  this.lastTwitch=this.elapsed;
  if(this.attackWindow){
   this.twitchCount++;this.wait=Math.max(this.age+.28,this.wait-1.65);
   this.cue('Good twitch · fish closing in');this.cooldown=this.elapsed+.8;
  }else{
   this.wait=Math.min(6,this.wait+.24);this.cooldown=this.elapsed+.46;
   this.cue('Too soon · wait for the flash',.4);
  }
 }
 override hook(){
  const quick=this.paddlePlay&&this.age<=.58;
  if(!super.hook())return false;
  if(quick){this.perfectStrike=true;this.energy=.89;this.progress=.038;this.cue('Perfect strike · +60');}
  return true;
 }
 counter(side:number){
  if(!this.rodDirection)return;
  const correct=Math.sign(side)===this.turn;
  this.turn=0;this.pulled=Math.sign(side);
  if(correct){
   this.counters++;this.energy=Math.max(0,this.energy-.115);
   this.tension=this.tackle.tension=clamp(this.tension*.71,.18,1);
   this.progress=Math.min(.995,this.progress+.055);
   this.cue('Run turned · +40');
  }else{
   this.progress=Math.max(0,this.progress-.048);
   this.cue('Fish gained line');
  }
 }
 private slackTime=0;
 private energy=1;
 private sizeRatio=1;
 private surge=0;
 get stamina(){return this.energy;}
 get running(){return this.phase==='reeling'&&this.surge>.35;}
 get cm(){return Math.round(FISH[this.catchIndex].cm*this.sizeRatio);}
 get kg(){return Math.round(100*typicalKg[this.catchIndex]*(this.cm/FISH[this.catchIndex].cm)**3)/100;}
 get lineOut(){return this.landingRange+(this.distance-this.landingRange)*(1-this.progress);}

 constructor(environment:Partial<FishingEnvironment>={}){
  super();
  this.environment=fishingEnvironment({...environment,currentSpeed:environment.waterKind==='river'?Math.hypot(...DETROIT_RIVER_CURRENT):0});
 }
 override cast(random=Math.random(),size=Math.random()){
  if(this.phase!=='ready'&&this.phase!=='lost')return;
  const roll=Number.isFinite(random)?clamp(random):.5;
  super.cast(roll);
  this.distance=Number.isFinite(this.distance)?clamp(this.distance,4,15):12;
  this.landingRange=Number.isFinite(this.landingRange)?clamp(this.landingRange,0,this.distance-.5):2.65;
  this.catchIndex=selectFish(roll,this.bait,this.environment);
  const interest=fishingActivity(this.catchIndex,this.environment)*preference[this.bait][this.catchIndex];
  this.wait=this.paddlePlay?clamp(.72*this.wait/interest,2.2,5.7):clamp(this.wait/interest,2.5,9);
  this.perfectStrike=false;this.lastTwitch=-10;
  this.pulled=this.turn=this.counters=this.twitchCount=this.cooldown=this.runIndex=this.feedbackUntil=0;
  this.sizeRatio=.66+.68*(Number.isFinite(size)?clamp(size):.5);
  this.energy=1;
  this.slackTime=this.surge=0;
  this.tackle.reset(this.environment.waterLevel);
 }
 override tick(seconds:number,reel:boolean){
  const dt=Number.isFinite(seconds)?Math.min(FISHING_MAX_FRAME,seconds):0;
  if(dt<=0)return;
  const steps=Math.min(FISHING_MAX_STEPS,Math.ceil(dt/FISHING_STEP)),h=dt/steps;
  for(let i=0;i<steps;i++){
   this.age+=h;this.elapsed+=h;
   this.tackle.step(h,this.elapsed,this.age,this.phase,reel,this.catchIndex,this.environment);
   if(this.phase==='casting'&&this.age>=CAST_SECONDS){this.phase='waiting';this.age=0;}
   else if(this.phase==='waiting'&&this.age>=this.wait){this.phase='bite';this.age=0;}
   else if(this.phase==='bite'&&this.age>=FISHING_SPECIES[this.catchIndex].biteWindow)this.lose('Missed the bite. Cast again.');
   else if(this.phase==='reeling')this.fight(h,reel);
  }
 }
 private fight(h:number,reel:boolean){
  const fish=FISHING_SPECIES[this.catchIndex],t=this.tackle;
  const drag=Number.isFinite(this.drag)?clamp(this.drag,.15,1):.55;
  // The first burst follows hook set. Fish with quicker beats run more often.
  const burst=Math.max(0,Math.sin(this.age*(.9+.12*fish.beat)-.72))**4;
  const wasRunning=this.running;
  this.surge=burst*this.energy;
  if(this.paddlePlay){
   this.pulled*=Math.exp(-h*5);
   if(!wasRunning&&this.running){
    this.turn=Math.sin(this.cm*3.2+this.catchIndex+this.runIndex++*2.43)>0?1:-1;
    this.feedbackUntil=0;
   }
  }
  const pull=this.sizeRatio*(t.pull*(.56+.44*this.energy)+this.surge*(.45+fish.burst));
  // A soft clutch pays line out under load, relieving the rod. The base
  // spring already applied the stock species pull, so add only its change.
  const slip=Math.max(0,pull-(.21+1.2*drag));
  const load=(pull-t.pull)*(reel?.2:.055)+this.surge*.25+(drag-.55)*(reel?.16:.06)-slip*.23;
  this.tension=t.tension=clamp(t.tension+load*h,0,1.01);
  t.slack=clamp((.18-this.tension)/.18);
  t.pull=pull;
  this.energy=Math.max(0,this.energy-h*(.022+.038*this.tension+.052*this.surge)/this.sizeRatio);
  this.slackTime=this.tension<.12?this.slackTime+h:0;

  // Signed metres/second. A run can undo part of a retrieve even with the
  // handle turning. Limit payout to the verified open-water cast corridor.
  const recover=reel?fish.reelRate*14*(1.1-.18*(pull-slip))*(.72+.5*drag):-.07;
  const payout=slip*(.85+this.surge)*(1-.58*drag);
  this.progress=clamp(this.progress+h*(recover-payout)/(this.distance-this.landingRange));
  if(this.tension>=1)this.lose('Line snapped. Ease off before the red zone.');
  else if(this.slackTime>=fish.slackLimit)this.lose('Slack line. Reel sooner to hold the hook.');
  else if(this.progress>=1){this.phase='caught';this.age=0;if(this.paddlePlay)this.streak++;}
 }
 private lose(reason:string){this.streak=0;this.phase='lost';this.reason=reason;this.age=0;}
}
