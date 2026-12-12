import {normalizeSky,cloudShape,wrapHour,CLOUD_TYPES,type SkySettings,type CloudShape} from './skyModel.ts';
import {StarCalendar,validStarDate,matchesStarInstant,detroitCivilToUtc} from './starCalendar.ts';
import {maritimeSeed,maritimeUnit,parseMaritimeAppearance,type MaritimeAppearance} from './maritimeAppearance.ts';
import type {TrialCourse,TrialPoint} from './trialRules.ts';

export type SkyEnvironment={version:1;seed:number;storm:number;cloudClock:number;settings:SkySettings;hulls:{hydroplane:MaritimeAppearance;offshore:MaritimeAppearance}};
const finiteRange=(v:unknown,low:number,high:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=low&&v<=high;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const clamp=(v:number,low=0,high=1)=>Math.max(low,Math.min(high,v));
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t);};

export function createSkyEnvironment(seed:number,settings:SkySettings):SkyEnvironment{
 const normalized=Number.isFinite(seed)?Math.trunc(seed)>>>0:0;
 const hull=(salt:number):MaritimeAppearance=>({seed:(normalized^salt)>>>0,wear:.16+.34*maritimeUnit(normalized,salt),salt:.08+.25*maritimeUnit(normalized,salt^0x713a),livery:'lottomind-2084'});
 return{version:1,seed:normalized,storm:.45+.35*maritimeUnit(normalized,0x51ab),cloudClock:maritimeUnit(normalized,0x328f)*3600,
  settings:normalizeSky(settings),hulls:{hydroplane:hull(0x42d9),offshore:hull(0x89f3)}};
}

/** Network boundary: copy only bounded known fields; never retain packet objects. */
export function parseSkyEnvironment(value:unknown):SkyEnvironment|null{
 if(!object(value)||value.version!==1||!maritimeSeed(value.seed)||!finiteRange(value.storm,0,1)||!finiteRange(value.cloudClock,0,86400)
   ||!object(value.settings)||!object(value.hulls))return null;
 const hydroplane=parseMaritimeAppearance(value.hulls.hydroplane),offshore=parseMaritimeAppearance(value.hulls.offshore);
 if(!hydroplane||!offshore)return null;
 const sky=value.settings;
 if(!finiteRange(sky.hour,0,24)||sky.hour===24||typeof sky.cycle!=='boolean'||![10,20,60].includes(sky.dayMinutes as number)
  ||!CLOUD_TYPES.includes(sky.clouds as SkySettings['clouds'])
  ||(sky.date!==undefined&&!validStarDate(sky.date))
  ||(sky.utcMs!==undefined&&(!validStarDate(sky.date)||!matchesStarInstant(sky.utcMs,sky.date,sky.hour as number))))return null;
 return{version:1,seed:value.seed,storm:value.storm,cloudClock:value.cloudClock,
  settings:normalizeSky({hour:sky.hour as number,cycle:sky.cycle as boolean,dayMinutes:sky.dayMinutes as number,clouds:sky.clouds as SkySettings['clouds'],date:sky.date as string|undefined,utcMs:sky.utcMs as number|undefined}),
  hulls:{hydroplane,offshore}};
}

/** Same authored cloud shader and lighting pipeline, with a bounded shared weather mix. */
export function sharedCloudShape(environment:SkyEnvironment,hour=environment.settings.hour):CloudShape{
 const base=cloudShape(environment.settings.clouds,hour),storm=clamp(environment.storm);
 return{...base,coverage:base.coverage+(1-base.coverage)*storm*.36,density:Math.min(1.25,base.density+storm*.16),overcast:base.overcast+(1-base.overcast)*storm*.22};
}
export function sharedCloudClock(environment:SkyEnvironment):number{
 return environment.cloudClock+maritimeUnit(environment.seed,0x297b)*2048;
}

/** Presentation override only. Solo preferences/clocks continue to belong to the sky. */
export class SharedSkyEnvironment{
 private environment:SkyEnvironment|null=null;
 get active(){return this.environment!==null;}
 get date(){return this.calendar?.date;}
 private clock=0;
 private targetClock=0;
 private displayHour=0;
 private targetHour=0;
 private calendar:StarCalendar|null=null;
 private targetUtcMs=0;
 private circuitDensity=0;
 setCircuitCloudDensity(density:number){this.circuitDensity=Number.isFinite(density)?clamp(density):0;}
 get circuitCloudDensity(){return this.circuitDensity;}
 synchronize(value:SkyEnvironment|null){
  const next=parseSkyEnvironment(value);
  if(next){
   this.targetClock=sharedCloudClock(next);this.targetHour=next.settings.hour;
   if(!this.environment){this.clock=this.targetClock;this.displayHour=this.targetHour;}
   if(next.settings.date){
    this.targetUtcMs=next.settings.utcMs??detroitCivilToUtc(next.settings.date,next.settings.hour);
    if(!this.calendar||Math.abs(this.targetUtcMs-this.calendar.utcMs)>12*3600000){
     this.calendar=new StarCalendar(next.settings.date,next.settings.hour,next.settings.utcMs);this.displayHour=this.calendar.hour;
    }
   }else this.calendar=null;
  }
  if(!next)this.calendar=null;
  this.environment=next;
 }
 tick(seconds:number,running:boolean,reduced:boolean){
  if(!this.environment||!running||reduced)return;
  const dt=Number.isFinite(seconds)?clamp(seconds,0,.1):0;if(dt===0)return;
  const hourRate=this.environment.settings.cycle?24/(this.environment.settings.dayMinutes*60):0,blend=-Math.expm1(-4*dt);
  // Extrapolate between one-second host updates. Reconcile their arrival jitter
  // gradually, so cloud drift and the sun never freeze then jump on each packet.
  this.targetClock+=dt;this.targetHour=wrapHour(this.targetHour+hourRate*dt);
  const nextClock=this.clock+dt,nextHour=wrapHour(this.displayHour+hourRate*dt);
  this.clock=nextClock+clamp((this.targetClock-nextClock)*blend,-.5*dt,.5*dt);
  const hourError=((this.targetHour-nextHour+12)%24+24)%24-12;
  if(this.calendar){
   const advance=hourRate*dt*3600000;this.targetUtcMs+=advance;
   this.calendar.advance(advance+clamp((this.targetUtcMs-this.calendar.utcMs-advance)*blend,-.2*dt*3600000,.2*dt*3600000));this.displayHour=this.calendar.hour;
  }else this.displayHour=wrapHour(nextHour+clamp(hourError*blend,-.2*dt,.2*dt));
 }
 hour(localHour:number){return this.environment?this.displayHour:localHour;}
 frame(localHour:number,localCloudClock:number,localClouds:SkySettings['clouds']){
  const hour=this.hour(localHour);
  const shape=this.environment?sharedCloudShape(this.environment,hour):cloudShape(localClouds,hour),density=this.circuitDensity;
  if(density>0){shape.coverage+=(1-shape.coverage)*density*.42;shape.density=Math.min(1.25,shape.density+density*.3);shape.overcast+=(1-shape.overcast)*density*.5;}
  return{hour,cloudClock:this.environment?this.clock:localCloudClock,shape,...(this.calendar?{date:this.calendar.date,utcMs:this.calendar.utcMs}:{})};
 }
}

export const SKY_WIND_MAX_ACCELERATION=.8;
export const SKY_HAZARD_WARNING_SECONDS=5;
export type SkyHazardPhase='clear'|'warning'|'ramp'|'hold'|'release';
export type SkyCircuitHazard={warning:string;active:boolean;strength:number;wind:{x:number;z:number};cloudDensity:number;zone:{center:TrialPoint;radius:number}|null;phase:SkyHazardPhase;lap:number};
type Zone={center:TrialPoint;radius:number;onset:number;direction:{x:number;z:number}};
type Schedule={seed:number;lapSeconds:number;laps:number;zones:Zone[]};
const schedules=new WeakMap<TrialCourse,Schedule>();
const clear=(lap=0):SkyCircuitHazard=>({warning:'',active:false,strength:0,wind:{x:0,z:0},cloudDensity:0,zone:null,phase:'clear',lap});
const finitePoint=(p:TrialPoint)=>[p.x,p.y,p.z].every(Number.isFinite);

function schedule(course:TrialCourse,seed:number):Schedule|null{
 const previous=schedules.get(course);if(previous?.seed===seed)return previous;
 const laps=course.laps??1,perLap=course.gatesPerLap??course.gates.length,segments=(course.path.length-1)/laps;
 const lapSeconds=(course.targetSeconds??course.distance/16)/laps;
 if(course.vehicle!=='hoverbike'||!course.finishAtStart||!Number.isInteger(laps)||laps<1||laps>3||perLap*laps!==course.gates.length
  ||!Number.isInteger(segments)||segments<3||course.path.length>20000||!finiteRange(lapSeconds,30,7200))return null;
 const path=course.path.slice(0,segments+1),stations=[0];
 for(let i=0;i<path.length;i++){
  if(!finitePoint(path[i]))return null;
  if(i)stations.push(stations[i-1]+Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y,path[i].z-path[i-1].z));
 }
 const length=stations.at(-1)!;if(!Number.isFinite(length)||length<=0)return null;
 const pointAt=(fraction:number)=>{
  const meters=length*fraction;let i=1;while(i<stations.length-1&&stations[i]<meters)i++;
  const a=path[i-1],b=path[i],span=stations[i]-stations[i-1],t=span>0?(meters-stations[i-1])/span:0;
  return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
 };
 let courseSeed=seed;for(const character of course.id)courseSeed=Math.imul(courseSeed^character.charCodeAt(0),16777619)>>>0;
 // Short practice laps get one event so every zone retains its complete warning window.
 const zones=(lapSeconds>=150?[.65,.81]:[.76]).map((base,index):Zone=>{
  const fraction=base+maritimeUnit(courseSeed,index+0x279b)*.035,center=pointAt(fraction),after=pointAt(fraction+.001);
  const angle=Math.atan2(after.x-center.x,after.z-center.z)+Math.PI/2+(maritimeUnit(courseSeed,index+0x83f1)>.5?Math.PI:0);
  return{center,radius:clamp(length/perLap*.8,45,115),onset:lapSeconds*fraction-5.5,direction:{x:Math.sin(angle),z:Math.cos(angle)}};
 });
 const result={seed,lapSeconds,laps,zones};schedules.set(course,result);return result;
}

/** Host elapsed time selects the same schedule for both racers, regardless of their lap progress.
 * The caller passes null while paused/counting down; no local clock, random state or pose edits.
 */
export function skyCircuitHazard(course:TrialCourse|null,elapsed:number,actor:TrialPoint|null,environment:SkyEnvironment|null):SkyCircuitHazard{
 if(!course||!actor||!finitePoint(actor)||!environment||!maritimeSeed(environment.seed)||!finiteRange(environment.storm,0,1)
  ||environment.storm===0||!finiteRange(elapsed,0,21600))return clear();
 const plan=schedule(course,environment.seed);if(!plan||elapsed>=plan.lapSeconds*plan.laps)return clear(plan?.laps??0);
 const lap=Math.floor(elapsed/plan.lapSeconds)+1,time=elapsed-(lap-1)*plan.lapSeconds;
 for(const zone of plan.zones){
  const age=time-zone.onset;if(age< -SKY_HAZARD_WARNING_SECONDS||age>=11)continue;
  const phase:SkyHazardPhase=age<0?'warning':age<3?'ramp':age<8?'hold':'release';
  const envelope=age<0?0:age<3?smooth(age/3):age<8?1:1-smooth((age-8)/3);
  const distance=Math.hypot(actor.x-zone.center.x,actor.y-zone.center.y,actor.z-zone.center.z),spatial=1-smooth((distance/zone.radius-.45)/.55);
  const intensity=plan.laps===1?1:.55+.45*(lap-1)/(plan.laps-1),strength=envelope*spatial*environment.storm*intensity;
  const cloudEnvelope=age<0?smooth((age+SKY_HAZARD_WARNING_SECONDS)/SKY_HAZARD_WARNING_SECONDS)*.2:age<3?.2+.8*envelope:envelope;
  return{warning:phase==='warning'?'Wind shear approaching · cloud bank':lap===plan.laps?'Final-lap wind shear · cloud bank':'Wind shear · cloud bank',
   active:strength>0,strength,wind:strength>0?{x:zone.direction.x*SKY_WIND_MAX_ACCELERATION*strength,z:zone.direction.z*SKY_WIND_MAX_ACCELERATION*strength}:{x:0,z:0},
   cloudDensity:clamp(cloudEnvelope*spatial*environment.storm*intensity*.72),zone:{center:{...zone.center},radius:zone.radius},phase,lap};
 }
 return clear(lap);
}
