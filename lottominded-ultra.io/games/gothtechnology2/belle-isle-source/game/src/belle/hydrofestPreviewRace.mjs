import {HydrofestSession} from './hydrofestRace.mjs';
import {HydrofestGateTracker} from './hydrofestCourse.mjs';
import {HydroplaneDynamics,HYDROPLANE_SPEC} from './hydroplaneDynamics.mjs';
import {TRAINING_COURSE,DETROIT_CANDIDATE,auditDetroitCourse} from './hydrofestDetroitCourse.mjs';
import {HydrofestWakeField} from './hydrofestWake.mjs';
// Synthetic closed-water test course. Not a Detroit River survey or a live map.
const TAU=2*Math.PI, R=440, LENGTH=2.72*1609.344, STRAIGHT=(LENGTH-TAU*R)/2, HALF=STRAIGHT/2, ARC=Math.PI*R;
const WIDTH=140,HULL=Math.hypot(HYDROPLANE_SPEC.lengthM,HYDROPLANE_SPEC.beamM)/2;
const limit=(x,a,b)=>Math.min(b,Math.max(a,x));
const mod=(x,n)=>(x%n+n)%n;
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
const valid=(b,m)=>{if(!b)throw new RangeError(m);};
export const PREVIEW_COURSE=Object.freeze({lengthM:LENGTH,radiusM:R,straightM:STRAIGHT,widthM:WIDTH,hullRadiusM:HULL,synthetic:true});
export function coursePoint(distance,lane=0){
 const s=mod(distance,LENGTH),r=R+lane;
 if(s<STRAIGHT)return{x:r,z:-HALF+s,heading:0,curvature:0};
 if(s<STRAIGHT+ARC){const a=(s-STRAIGHT)/R;return{x:r*Math.cos(a),z:HALF+r*Math.sin(a),heading:-a,curvature:-1/r};}
 if(s<2*STRAIGHT+ARC)return{x:-r,z:HALF-(s-STRAIGHT-ARC),heading:Math.PI,curvature:0};
 const a=Math.PI+(s-2*STRAIGHT-ARC)/R;return{x:r*Math.cos(a),z:-HALF+r*Math.sin(a),heading:angle(-a),curvature:-1/r};
}
export function courseDistance(p){
 if(p.z>=-HALF&&p.z<=HALF)return p.x>=0?p.z+HALF:STRAIGHT+ARC+HALF-p.z;
 if(p.z>HALF)return STRAIGHT+R*Math.atan2(p.z-HALF,p.x);
 return 2*STRAIGHT+ARC+R*(mod(Math.atan2(p.z+HALF,p.x),TAU)-Math.PI);
}
export function previewSweepAllowed(a,b){
 const x=(a.x+b.x)/2,z=(a.z+b.z)/2,dist=Math.hypot(x,z-limit(z,-HALF,HALF));
 // Distance to a segment is 1-Lipschitz. This bound covers the entire
 // swept circumdisk of the hull, independent of heading and frame endpoints.
 return [a.x,a.z,b.x,b.z].every(Number.isFinite)&&Math.abs(dist-R)+Math.hypot(b.x-a.x,b.z-a.z)/2+HULL<=WIDTH/2;
}
export const PREVIEW_GATES=Object.freeze(Array.from({length:8},(_,i)=>{
 const p=coursePoint(i*LENGTH/8),right={x:Math.cos(p.heading),z:-Math.sin(p.heading)};
 return Object.freeze({a:Object.freeze({x:p.x-right.x*WIDTH/2,z:p.z-right.z*WIDTH/2}),b:Object.freeze({x:p.x+right.x*WIDTH/2,z:p.z+right.z*WIDTH/2}),forward:Object.freeze({x:Math.sin(p.heading),z:Math.cos(p.heading)})});
}));
export function pilotControl(p,lane=0,topSpeed=82,course=TRAINING_COURSE){
 const STRAIGHT=course.straightM,ARC=Math.PI*course.radiusM;
 const s=course.courseDistance(p),target=course.coursePoint(s,lane),rightX=Math.cos(target.heading),rightZ=-Math.sin(target.heading);
 const lateral=(target.x-p.x)*rightX+(target.z-p.z)*rightZ;
 const headingError=angle(target.heading+Math.atan2(lateral,45)-p.heading);
 const v=p.speedMps,ff=target.curvature*v,cap=Math.min(.32,11/Math.max(12,v));
 let remaining=0;
 if(s<STRAIGHT)remaining=STRAIGHT-s;
 else if(s>=STRAIGHT+ARC&&s<2*STRAIGHT+ARC)remaining=2*STRAIGHT+ARC-s;
 const turnSpeed=course.synthetic?54+lane*.035:Math.sqrt(7.5*(course.radiusM+lane)),desired=Math.min(topSpeed,Math.sqrt(turnSpeed**2+2*(course.synthetic?1.9:1.3)*remaining));
 const drag=55*v+(5.4-4.25*Math.min(1,p.planing))*v*v;
 const feed=drag*Math.max(6,v)/(HYDROPLANE_SPEC.powerWatts*.65);
 return{throttle:limit(feed+(desired-v)*.10,0,1),steer:limit((ff+1.8*headingError)/cap,-1,1),trim:0};
}
function separated(a,b,c,d){
 const dx=a.x-c.x,dz=a.z-c.z,ex=(b.x-a.x)-(d.x-c.x),ez=(b.z-a.z)-(d.z-c.z),den=ex*ex+ez*ez;
 const t=den?limit(-(dx*ex+dz*ez)/den,0,1):0;
 return Math.hypot(dx+ex*t,dz+ez*t)>=2*HULL;
}
const water=Object.freeze({sampleWater:()=>({height:0})});
export class HydrofestPreviewRace{
 #session;#tracker;#boats;#course;#wake=null;#playerIndex=0;#tick=0;#paused=true;#acc=0;#events=[];#reason=null;#lapTarget;#lastSnapshot=null;
 constructor({mode='sport',laps=3,opponents=3,courseId='training',map,wake=false,wakeDrill=false,session=null}={}){
  valid(['training','detroit-map-candidate'].includes(courseId),'Unknown course');
  this.#course=courseId==='training'?TRAINING_COURSE:DETROIT_CANDIDATE;
  if(!this.#course.synthetic)valid(auditDetroitCourse(map).passed,'Detroit map corridor audit failed');
  valid(Number.isInteger(laps)&&[1,3,5].includes(laps),'Invalid lap count');
  valid(Number.isInteger(opponents)&&opponents>=1&&opponents<=5,'Invalid rival count');
  this.#lapTarget=laps;
  const ids=['player',...Array.from({length:opponents},(_,i)=>'rival-'+(i+1))];
  this.#session=session??new HydrofestSession(ids,'heat',{gateCount:this.#course.gates.length,heatLaps:laps,greenAtMs:10000,timeLimitMs:900000});
  const initial=this.#session.snapshot(),roster=initial.boats.map(b=>b.id);
  valid(initial.state==='open'&&initial.clockMs===0&&initial.gateCount===this.#course.gates.length&&roster.length>=2&&roster.length<=6&&roster.includes('player')&&initial.boats.every(b=>b.status==='waiting'),'Invalid fresh player session');
  this.#playerIndex=roster.indexOf('player');
  if(wake)this.#wake=new HydrofestWakeField();
  this.#boats=roster.map((id,i)=>{const lane=(i-(roster.length-1)/2)*17,start=this.#course.coursePoint((this.#course.synthetic?-420:-500)-(wakeDrill&&i%2===0?270:0),lane),sim=new HydroplaneDynamics({...start,mode:id==='player'?mode:'sport'});return{id,lane,sim,pose:sim.snapshot(),retired:false};});
  this.#tracker=new HydrofestGateTracker({session:this.#session,gates:this.#course.gates,initial:this.#samples(),sweepAllowed:(_id,a,b)=>this.#course.sweepAllowed(a,b),clearanceM:HULL,maxFrameMs:16,maxSpeedMps:150});
  this.#refresh();
 }
 #samples(){return this.#boats.map(b=>({id:b.id,x:b.pose.x,z:b.pose.z}));}
 get course(){return this.#course;}
 get wakes(){return this.#wake?.crests()??[];}
 get paused(){return this.#paused;}
 setPaused(p){this.#paused=!!p;this.#acc=0;if(!this.#paused&&this.#reason==='Frame gap: resume to continue')this.#reason=null;}
 #refresh(){
 const s=this.#session.snapshot(),player=s.boats.find(b=>b.id==='player'),boat=this.#boats[this.#playerIndex];
 const ranked=s.boats.map(b=>{const p=this.#boats.find(x=>x.id===b.id).pose;let progress=this.#course.courseDistance(p);if(b.status==='waiting')progress=progress-this.#course.lengthM;else if(b.nextGate===1)progress=Math.min(progress,this.#course.lengthM/8);else if(b.nextGate===0)progress=Math.max(progress,this.#course.lengthM*7/8);else progress=limit(progress,(b.nextGate-1)*this.#course.lengthM/8,b.nextGate*this.#course.lengthM/8);return{id:b.id,status:b.status,score:b.laps*this.#course.lengthM+progress,finish:b.finishMs};}).sort((a,b)=>Number(b.status==='finished')-Number(a.status==='finished')||(a.finish??Infinity)-(b.finish??Infinity)||Number(['dnf','dns','dsq'].includes(a.status))-Number(['dnf','dns','dsq'].includes(b.status))||b.score-a.score||a.id.localeCompare(b.id));
 this.#lastSnapshot={courseId:this.#course.id,playerIndex:this.#playerIndex,wake:this.#wake?.diagnostics()??null,session:s,player:{...player,position:ranked.findIndex(x=>x.id==='player')+1,fieldSize:ranked.length,liveLapMs:player.lapStart===null||player.status!=='active'?null:s.clockMs-player.lapStart,telemetry:boat.pose},boats:this.#boats.map(b=>({id:b.id,lane:b.lane,pose:b.pose,retired:b.retired})),results:s.state==='closed'?this.#session.results():null,reason:this.#reason,events:this.#events.slice(-12),paused:this.#paused};
 }
 snapshot(){return this.#lastSnapshot;}
 abort(){if(this.#session.snapshot().state==='open'){this.#session.flag('red',this.#session.snapshot().clockMs);this.#reason='Preview aborted';}this.setPaused(true);this.#refresh();return this.snapshot();}
 #step(input,autopilot){
 const s=this.#session.snapshot(),now=s.clockMs;
 if(s.state!=='open')return;
 this.#wake?.advance(this.#tick,this.#boats.map((b,i)=>({id:b.id,pose:b.pose,active:!b.retired&&['waiting','active'].includes(s.boats[i].status)})));
 const next=this.#boats.map((b,i)=>{
  const status=s.boats[i].status;
  if(b.retired||status==='finished'||status==='dnf'||status==='dns'||status==='dsq')return b.pose;
  const c=b.id!=='player'||autopilot?pilotControl(b.pose,b.lane,82-(b.id==='player'?0:Number(b.id.replace('rival-',''))||i)*2.5,this.#course):input;
  return b.sim.step(c,this.#wake?{sampleWater:(x,z)=>this.#wake.sample(b.id,x,z)}:water);
 });
 const bad=new Map();
 for(let i=0;i<next.length;i++){const b=this.#boats[i];if(b.retired||!['waiting','active'].includes(s.boats[i].status))continue;if(next[i].incident)bad.set(i,next[i].incident);else if(!this.#course.sweepAllowed(b.pose,next[i]))bad.set(i,'course boundary');}
 for(let i=0;i<next.length;i++)for(let j=i+1;j<next.length;j++){
  const a=this.#boats[i],b=this.#boats[j];if(a.retired||b.retired||!['waiting','active'].includes(s.boats[i].status)||!['waiting','active'].includes(s.boats[j].status))continue;
  const ai=bad.has(i)?a.pose:next[i],bj=bad.has(j)?b.pose:next[j];if(!separated(a.pose,ai,b.pose,bj)){bad.set(i,'boat contact');bad.set(j,'boat contact');}
 }
 for(let i=0;i<next.length;i++){const b=this.#boats[i];if(bad.has(i)){b.retired=true;this.#session.retire(b.id,'dnf',now);this.#events.push({id:b.id,message:bad.get(i)});if(i===this.#playerIndex)this.#reason=bad.get(i);}else b.pose=next[i];}
 this.#tick++;
 const at=Math.floor(this.#tick*1000/120);
 try{const frame=this.#tracker.advanceFrame(at,this.#samples());for(const e of frame.events)this.#events.push({id:e.id,message:e.direction==='reverse'?'Wrong way':e.accepted?'Gate '+(e.gate+1)+' cleared':'Gate out of order'});}catch(e){this.#session.flag('red',this.#session.snapshot().clockMs);this.#reason='Timing integrity: '+String(e);this.setPaused(true);return;}
 const status=this.#session.snapshot();
 if(status.boats.every(b=>!['waiting','active'].includes(b.status))||at>=910000){if(at>=10000){this.#session.close(at);this.setPaused(true);}}
 }
 advance(seconds,input={throttle:0,steer:0,trim:0},autopilot=false){
  valid(Number.isFinite(seconds)&&seconds>=0,'Invalid frame delta');
  valid(Number.isFinite(input.throttle)&&input.throttle>=0&&input.throttle<=1&&Number.isFinite(input.steer)&&Math.abs(input.steer)<=1&&Number.isFinite(input.trim??0)&&Math.abs(input.trim??0)<=1,'Invalid controls');
  if(this.#paused){this.#refresh();return this.snapshot();}
  // Explicit stall policy: do not silently skip or accelerate simulated time.
  if(seconds>.25){this.setPaused(true);this.#reason='Frame gap: resume to continue';this.#refresh();return this.snapshot();}
  this.#acc+=seconds;const dt=HYDROPLANE_SPEC.stepSeconds;
  while(this.#acc+1e-10>=dt&&!this.#paused){this.#acc-=dt;this.#step(input,!!autopilot);}
  if(this.#events.length>64)this.#events=this.#events.slice(-64);this.#refresh();return this.snapshot();
 }
}
