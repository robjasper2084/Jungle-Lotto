export type HeroWaterPoint={x:number;y:number;z:number};
export type HeroWaterPose=HeroWaterPoint&{headingY:number;speed:number;footMode:number;footBlend:number};
export type HeroWaterSample={floor:number;surface:number;wet:boolean;dx:number;dz:number;tag:'Ground'|'Water-Surface'|'Rock';normalY:number};
export type HeroSwimEntry={id:string;x:number;z:number;nx:number;nz:number;distance:number};
export type HeroSwimInput={throttle:number;steer:number;run?:boolean};
export type HeroSwimMode='land'|'wading'|'swimming'|'treading'|'diving'|'surfacing';
export type HeroSwimAction='swim'|'tread'|'dive'|'surface'|'exit';
export type HeroWaterEnvironment={
 sample(x:number,z:number,referenceY:number):HeroWaterSample|null;
 clear(from:HeroWaterPoint,to:HeroWaterPoint,radius:number):boolean;
 /** Real downward ray plus terrain/water/normal/capsule validation. */
 exitGround(x:number,z:number,originY:number,maxDrop:number):HeroWaterPoint|null;
};
export const HERO_WATER_LIMITS=Object.freeze({radius:.28,height:1.72,eye:1.55,step:.34,minimumNormalY:.65,swimDepth:1.32,diveDepth:2.05,surfaceDraft:1.28,movingDraft:1.06,swimSpeed:1.65,wadeSpeed:1.6,walkSpeed:2.35,verticalSpeed:2.6,entryReach:18,entryInset:2.5,shoreInset:2.5,maxSeconds:.1,stepSeconds:1/120,maxPathMetres:50});
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const angle=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v));
const finitePoint=(p:HeroWaterPoint)=>[p.x,p.y,p.z].every(Number.isFinite);
export function heroEntryPoint(entry:HeroSwimEntry,metres:number){return{x:entry.x+entry.nx*metres,z:entry.z+entry.nz*metres};}
/** This check authorizes an approach, never future movement. Every subsequent
 * fixed step still samples the current floor and sweeps all physical solids. */
export function heroWaterPathClear(env:HeroWaterEnvironment,from:HeroWaterPoint,to:{x:number;z:number},dryOnly=false){
 const length=Math.hypot(to.x-from.x,to.z-from.z);if(!finitePoint(from)||!Number.isFinite(length)||length>HERO_WATER_LIMITS.maxPathMetres)return false;
 const n=Math.max(1,Math.ceil(length/.2));let prior={...from},last=env.sample(from.x,from.z,from.y);
 if(!last||dryOnly&&last.wet)return false;
 for(let i=1;i<=n;i++){
  const x=from.x+(to.x-from.x)*i/n,z=from.z+(to.z-from.z)*i/n,s=env.sample(x,z,prior.y);
  if(!s||s.normalY<HERO_WATER_LIMITS.minimumNormalY||dryOnly&&s.wet||Math.abs(s.floor-last.floor)>HERO_WATER_LIMITS.step)return false;
  const y=s.wet?Math.max(s.floor,s.surface-HERO_WATER_LIMITS.surfaceDraft):s.floor,at={x,y,z};
  if(!env.clear(prior,at,HERO_WATER_LIMITS.radius))return false;
  prior=at;last=s;
 }
 return true;
}
export type HeroWaterMovement=HeroWaterPoint&{headingY:number;speed:number;velocityX:number;velocityZ:number;grounded:boolean;seconds:number};

/** Local player locomotion only. Inputs contain intent, never coordinates.
 * Body contact chooses buoyancy; camera positions never enter this controller. */
export class HeroSwimmingController{
 readonly environment:HeroWaterEnvironment;readonly entries:readonly HeroSwimEntry[];
 active=false;mode:HeroSwimMode='land';blocked=false;reason='';wetness=0;phase=0;blend=0;splash=0;
 entry:HeroSwimEntry|null=null;surface=0;floor=0;depth=0;eyeHeight:number=HERO_WATER_LIMITS.eye;
 private at:HeroWaterMovement={x:0,y:0,z:0,headingY:0,speed:0,velocityX:0,velocityZ:0,grounded:true,seconds:1/120};
 private accumulator=0;private vy=0;private dive=false;private returning=false;private goals:{x:number;z:number}[]=[];
 private strokeTime=0;private sampledWet=false;private lastWet=false;private hasEnteredWater=false;private counts={steps:0,sweeps:0,blockedMoves:0,entries:0,exits:0,exitRays:0};
 constructor(environment:HeroWaterEnvironment,entries:readonly HeroSwimEntry[]){this.environment=environment;this.entries=entries;}
 get position(){return{x:this.at.x,y:this.at.y,z:this.at.z,headingY:this.at.headingY};}
 get travelling(){return this.goals.length>0;}
 private canUse(p:HeroWaterPose){return finitePoint(p)&&Number.isFinite(p.headingY)&&p.footMode===2&&p.footBlend>.99;}
 private adopt(p:HeroWaterPose){this.at={x:p.x,y:p.y,z:p.z,headingY:p.headingY,speed:0,velocityX:0,velocityZ:0,grounded:true,seconds:1/120};this.vy=0;this.accumulator=0;this.hasEnteredWater=this.sampledWet=this.lastWet=false;this.blocked=false;this.reason='';}
 nearestEntry(p:HeroWaterPose){
  if(!this.canUse(p))return null;
  const candidates=this.entries.filter(e=>Math.hypot(e.x-p.x,e.z-p.z)<=HERO_WATER_LIMITS.entryReach).sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z));
  for(const e of candidates){const dry=heroEntryPoint(e,-HERO_WATER_LIMITS.entryInset);if(heroWaterPathClear(this.environment,p,dry,true))return e;}
  return null;
 }
 canEnter(p:HeroWaterPose){return !this.active&&!!this.nearestEntry(p);}
 command(action:HeroSwimAction,p:HeroWaterPose){
  if(!this.canUse(p)){this.reason='Step off the wheel on a clear beach first.';return false;}
  if(action==='swim'&&!this.active){
   const e=this.nearestEntry(p);if(!e){this.reason='Walk closer to a graded beach entry.';return false;}
   const dry=heroEntryPoint(e,-HERO_WATER_LIMITS.entryInset),out=heroEntryPoint(e,e.distance),s=this.environment.sample(dry.x,dry.z,p.y);
   if(!s||!heroWaterPathClear(this.environment,{...dry,y:s.floor},out)){this.reason='The beach approach is obstructed.';return false;}
   this.adopt(p);this.entry=e;this.active=true;this.returning=this.dive=false;this.goals=[dry,out];this.reason='Walking into the water.';this.counts.entries++;return true;
  }
  if(!this.active){this.reason='Enter the water from a graded beach first.';return false;}
  if(action==='dive'){
   if(this.surface-this.floor<HERO_WATER_LIMITS.diveDepth){this.reason='Swim into deeper graded water to dive.';return false;}
   this.dive=true;this.returning=false;this.goals=[];this.reason='Diving. Space returns to the surface.';return true;
  }
  if(action==='surface'){this.dive=false;this.goals=[];this.returning=false;this.reason='Returning to the surface.';return true;}
  if(action==='tread'||action==='swim'){this.dive=false;this.returning=false;this.goals=[];this.at.speed=0;this.reason='Treading water.';return true;}
  if(action==='exit'){
   this.dive=false;const choices=this.entry?[this.entry,...this.entries.filter(e=>e!==this.entry)]:[...this.entries];
   choices.sort((a,b)=>Math.hypot(a.x-this.at.x,a.z-this.at.z)-Math.hypot(b.x-this.at.x,b.z-this.at.z));
   for(const e of choices){
    const shore=heroEntryPoint(e,-HERO_WATER_LIMITS.shoreInset);if(Math.hypot(shore.x-this.at.x,shore.z-this.at.z)>HERO_WATER_LIMITS.maxPathMetres)continue;
    this.counts.exitRays++;const ground=this.environment.exitGround(shore.x,shore.z,Math.max(this.at.y+2.5,this.surface+3),8);
    if(!ground||!heroWaterPathClear(this.environment,this.at,ground))continue;
    this.goals=[ground];this.entry=e;this.returning=true;this.reason='Swimming toward clear, supported shore.';return true;
   }
   this.reason='No clear shore exit. Swim back toward the beach.';return false;
  }
  return false;
 }
 /** Focus loss stops locomotion and discards queued automated approaches. */
 clear(){this.goals=[];this.returning=false;this.at.speed=this.at.velocityX=this.at.velocityZ=0;this.accumulator=0;}
 reset(){this.clear();this.active=false;this.mode='land';this.entry=null;this.dive=false;this.blend=0;this.vy=0;this.sampledWet=this.lastWet=this.hasEnteredWater=false;this.reason='';}
 private autoEnter(p:HeroWaterPose,input:HeroSwimInput){
  if(!this.canUse(p))return false;
  const here=this.environment.sample(p.x,p.z,p.y),drive=clamp(Number.isFinite(input.throttle)?input.throttle:0,-1,1);
  if(!here)return false;
  const probe={x:p.x+Math.sin(p.headingY)*Math.sign(drive)*.8,z:p.z+Math.cos(p.headingY)*Math.sign(drive)*.8},next=this.environment.sample(probe.x,probe.z,p.y);
  if(!here.wet&&(!drive||!next?.wet||Math.abs(next.floor-here.floor)>HERO_WATER_LIMITS.step))return false;
  if(here.wet&&p.y>here.surface+.1)return false;
  const nearest=this.entries.slice().sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
  if(!nearest||Math.hypot(nearest.x-p.x,nearest.z-p.z)>HERO_WATER_LIMITS.entryReach)return false;
  this.adopt(p);this.active=true;this.entry=nearest;this.counts.entries++;return true;
 }
 update(p:HeroWaterPose,seconds:number,input:HeroSwimInput,running=true,reduced=false):HeroWaterMovement|null{
  if(!Number.isFinite(seconds)||seconds<0)return null;
  if(!this.active&&running)this.autoEnter(p,input);
  if(!this.active){this.wetness=Math.max(0,this.wetness-seconds*.018);return null;}
  if(!this.canUse(p)){this.reset();return null;}
  if(Math.hypot(p.x-this.at.x,p.y-this.at.y,p.z-this.at.z)>.5){this.reset();this.reason='Swimming stopped after game travel.';return null;}
  if(!running||seconds===0)return null;
  const elapsed=Math.min(seconds,HERO_WATER_LIMITS.maxSeconds);this.accumulator+=elapsed;
  const start={...this.at};let advanced=0;
  while(this.accumulator+1e-10>=HERO_WATER_LIMITS.stepSeconds){this.step(HERO_WATER_LIMITS.stepSeconds,input,reduced);this.accumulator-=HERO_WATER_LIMITS.stepSeconds;advanced+=HERO_WATER_LIMITS.stepSeconds;if(!this.active){this.accumulator=0;break;}}
  if(!advanced)return null;
  this.at.velocityX=(this.at.x-start.x)/advanced;this.at.velocityZ=(this.at.z-start.z)/advanced;this.at.seconds=advanced;
  return{...this.at};
 }
 private step(dt:number,input:HeroSwimInput,reduced:boolean){
  this.counts.steps++;const p=this.at,env=this.environment,here=env.sample(p.x,p.z,p.y);
  if(!here){this.blocked=true;this.reason='The validated swimming area ends here.';this.clear();return;}
  let drive=clamp(Number.isFinite(input.throttle)?input.throttle:0,-1,1),steer=clamp(Number.isFinite(input.steer)?input.steer:0,-1,1);
  if(Math.abs(drive)+Math.abs(steer)>.05){this.goals=[];this.returning=false;}
  while(this.goals.length&&Math.hypot(this.goals[0].x-p.x,this.goals[0].z-p.z)<.16)this.goals.shift();
  const goal=this.goals[0];let directionX=Math.sin(p.headingY),directionZ=Math.cos(p.headingY);
  if(goal){const d=Math.hypot(goal.x-p.x,goal.z-p.z);directionX=(goal.x-p.x)/d;directionZ=(goal.z-p.z)/d;const heading=Math.atan2(directionX,directionZ);p.headingY=angle(p.headingY+clamp(angle(heading-p.headingY),-2.5*dt,2.5*dt));drive=1;}
  else{p.headingY=angle(p.headingY-steer*2.1*dt);directionX=Math.sin(p.headingY);directionZ=Math.cos(p.headingY);}
  const bodyWet=here.wet&&p.y<here.surface+.08,available=here.surface-here.floor,deep=bodyWet&&available>=HERO_WATER_LIMITS.swimDepth;
  if(!deep)this.dive=false;
  const limit=deep?HERO_WATER_LIMITS.swimSpeed:bodyWet?HERO_WATER_LIMITS.wadeSpeed:HERO_WATER_LIMITS.walkSpeed;
  const requested=drive*limit;p.speed+=(requested-p.speed)*(1-Math.exp(-dt*(drive?6:10)));
  if(Math.abs(p.speed)<.003)p.speed=0;
  const travel=Math.min(Math.abs(p.speed)*dt,goal?Math.hypot(goal.x-p.x,goal.z-p.z):Infinity)*Math.sign(p.speed),candidate={x:p.x+directionX*travel,y:p.y,z:p.z+directionZ*travel};
  let sample=env.sample(candidate.x,candidate.z,p.y);this.blocked=false;
  if(!sample||sample.normalY<HERO_WATER_LIMITS.minimumNormalY||sample.floor>p.y+HERO_WATER_LIMITS.step||Math.abs(sample.floor-here.floor)>HERO_WATER_LIMITS.step){sample=here;candidate.x=p.x;candidate.z=p.z;this.blocked=true;}
  // Lift a permitted shoreline/rock step over several swept updates before
  // crossing it. A .24 m waterline lip must never become a one-frame teleport.
  let stepLift:number|undefined;
  if(!this.blocked&&sample.floor>p.y+HERO_WATER_LIMITS.verticalSpeed*dt){stepLift=sample.floor;candidate.x=p.x;candidate.z=p.z;sample=here;}
  const moving=Math.abs(p.speed)>.16,wet=sample.wet&&p.y<sample.surface+.08,swimming=wet&&sample.surface-sample.floor>=HERO_WATER_LIMITS.swimDepth;
  const draft=moving?HERO_WATER_LIMITS.movingDraft:HERO_WATER_LIMITS.surfaceDraft;
  const submerged=this.dive?1.35:0,target=stepLift??(swimming?Math.max(sample.floor+.035,sample.surface-draft-submerged):sample.floor);
  this.vy=clamp(this.vy+(target-p.y)*65*dt-this.vy*15*dt,-HERO_WATER_LIMITS.verticalSpeed,HERO_WATER_LIMITS.verticalSpeed);
  candidate.y=Math.max(sample.floor,p.y+this.vy*dt);if(candidate.y===sample.floor)this.vy=Math.max(0,this.vy);
  // A rejected height step never converts into an instantaneous floor snap.
  if(Math.abs(candidate.y-p.y)>HERO_WATER_LIMITS.verticalSpeed*dt+.0001){candidate.x=p.x;candidate.z=p.z;candidate.y=p.y;sample=here;this.blocked=true;this.vy=0;}
  this.counts.sweeps++;if(!env.clear(p,candidate,HERO_WATER_LIMITS.radius)){candidate.x=p.x;candidate.z=p.z;candidate.y=p.y;sample=here;this.blocked=true;this.vy=0;}
  if(this.blocked){p.speed=0;this.counts.blockedMoves++;this.reason='Contact ahead. Turn toward clear water or shore.';}
  Object.assign(p,candidate);this.surface=sample.surface;this.floor=sample.floor;this.depth=Math.max(0,sample.surface-p.y);p.grounded=p.y<=sample.floor+.025;
  this.sampledWet=sample.wet&&p.y<sample.surface+.08;const isDeep=this.sampledWet&&sample.surface-sample.floor>=HERO_WATER_LIMITS.swimDepth;
  this.mode=!this.sampledWet?'land':!isDeep?'wading':this.dive?'diving':p.y<sample.surface-draft-.12?'surfacing':moving?'swimming':'treading';
  const forwardPose=isDeep&&(moving||this.mode==='diving'||this.mode==='surfacing');this.eyeHeight+=((forwardPose?1.25:HERO_WATER_LIMITS.eye)-this.eyeHeight)*(1-Math.exp(-dt*7));
  this.blend+=(Number(isDeep)-this.blend)*(1-Math.exp(-dt*7));this.wetness=clamp(this.wetness+dt*(this.sampledWet?.8:-.018),0,1);
  if(this.sampledWet&&!this.lastWet)this.splash=Math.max(this.splash,.5);this.lastWet=this.sampledWet;this.hasEnteredWater||=this.sampledWet;this.splash=Math.max(0,this.splash-dt*1.7);
  if(!reduced&&isDeep){this.strokeTime+=dt*(moving?.6:.37);this.phase=this.strokeTime%1;}
  if(!sample.wet&&!this.goals.length&&(this.hasEnteredWater||this.entry&&Math.hypot(p.x-this.entry.x,p.z-this.entry.z)>1.5)){
   this.counts.exitRays++;const ground=env.exitGround(p.x,p.z,p.y+2,4);
   if(ground&&Math.abs(ground.y-p.y)<.08){this.active=false;this.mode='land';this.blend=0;this.dive=this.returning=false;this.counts.exits++;this.reason='Back on supported shore.';}
  }
 }
 snapshot(){return Object.freeze({active:this.active,mode:this.mode,position:{...this.position},speed:this.at.speed,surface:this.surface,floor:this.floor,depth:this.depth,eyeHeight:this.eyeHeight,wetness:this.wetness,swimBlend:this.blend,phase:this.phase,blocked:this.blocked,returning:this.returning,approaching:this.goals.length>0,entryId:this.entry?.id??null,reason:this.reason,...this.counts});}
}
