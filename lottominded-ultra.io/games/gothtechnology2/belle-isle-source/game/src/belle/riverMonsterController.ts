/** An original fictional creature. Timing uses simulation seconds, never frames.
 * Author/reviewer model: GPT-6 Astra Pro. */
export type RiverMonsterPoint={x:number;y:number;z:number};
export type RiverMonsterNode=RiverMonsterPoint&{neighbors:readonly number[]};
export type RiverMonsterState='dormant'|'lurking'|'sighting'|'retreat'|'cooldown';
export type RiverMonsterObserver={position:RiverMonsterPoint;forward:RiverMonsterPoint;underwater:boolean;onWater:boolean;running:boolean;reducedMotion:boolean;hidden?:boolean};
export type RiverMonsterEnvironment={
 nodes:readonly RiverMonsterNode[];
 /** True only when the caller has certified the complete static graph. The
  * selected path and each live motion step still recheck dynamic obstacles. */
 certifiedGraph?:boolean;
 /** Clearance is horizontal, with the caller also certifying at least 1.25 m
  * beneath the creature's center. A surface glimpse may straddle the water. */
 safePoint:(p:RiverMonsterPoint,clearance:number)=>boolean;
 clearSegment:(a:RiverMonsterPoint,b:RiverMonsterPoint,clearance:number)=>boolean;
 surfaceHeight?:(x:number,z:number)=>number;
};
export const RIVER_MONSTER_POLICY=Object.freeze({initialDelay:90,rollInterval:30,probability:.025,cooldown:300,minSighting:6,maxSighting:9,clearance:5,minObserverDistance:10,maxGraphVisits:128,maxFrameStep:.25});
type Route={points:RiverMonsterPoint[];cumulative:number[];length:number;distance:number;entry:number;exit:number;duration:number;surface:boolean;node:number};
type Pose={state:RiverMonsterState;position:RiverMonsterPoint;heading:number;opacity:number;visible:boolean;surface:boolean;signal:number;serial:number};
const finitePoint=(p:RiverMonsterPoint)=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const distance=(a:RiverMonsterPoint,b:RiverMonsterPoint)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const smooth=(v:number)=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};

/** Bounded breadth-first search. Every point AND swept graph edge is certified.
 * This helper deliberately avoids a straight-line fallback through terrain. */
export function riverMonsterPath(env:RiverMonsterEnvironment,start:number,end:number,excluded:ReadonlySet<number>=new Set(),budget?:{remaining:number}):number[]|null{
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||!env.nodes[start]||!env.nodes[end]||!env.safePoint(env.nodes[start],RIVER_MONSTER_POLICY.clearance)||!env.safePoint(env.nodes[end],RIVER_MONSTER_POLICY.clearance))return null;
 const queue=[start],previous=new Map<number,number>([[start,-1]]);let cursor=0;
 while(cursor<queue.length&&cursor<RIVER_MONSTER_POLICY.maxGraphVisits&&(!budget||budget.remaining>0)){
  if(budget)budget.remaining--;
  const index=queue[cursor++];
  if(index===end){const path:number[]=[];for(let p=end;p!==-1;p=previous.get(p)!)path.push(p);return path.reverse();}
  const node=env.nodes[index];
  for(const next of node.neighbors){
   const n=env.nodes[next];
   if(!n||previous.has(next)||excluded.has(next)||!finitePoint(n)||(!env.certifiedGraph&&(!env.safePoint(n,RIVER_MONSTER_POLICY.clearance)||!env.clearSegment(node,n,RIVER_MONSTER_POLICY.clearance))))continue;
   previous.set(next,index);queue.push(next);
  }
 }
 return null;
}

export class RiverMonsterController{
 readonly pose:Pose={state:'dormant',position:{x:0,y:-8,z:0},heading:0,opacity:0,visible:false,surface:false,signal:0,serial:0};
 private elapsed=0;private lastTime:number|undefined;private nextRoll=RIVER_MONSTER_POLICY.initialDelay+RIVER_MONSTER_POLICY.rollInterval;
 private cooldownUntil=0;private nextIdle:number=RIVER_MONSTER_POLICY.initialDelay;private route:Route|undefined;private idle:Route|undefined;
 private idleNode=-1;private rolls=0;private sightings=0;private pathFailures=0;private random:()=>number;private suspended=false;
 private nextEscape=0;
 private candidate={x:0,y:0,z:0};
 private environment:RiverMonsterEnvironment;
 constructor(environment:RiverMonsterEnvironment,options:{random?:()=>number}={}){this.environment=environment;this.random=options.random??Math.random;}
 private unit(){const n=this.random();return Number.isFinite(n)?Math.max(0,Math.min(.999999999,n)):.999999999;}
 private facing(point:RiverMonsterPoint,o:RiverMonsterObserver){
  const dx=point.x-o.position.x,dy=point.y-o.position.y,dz=point.z-o.position.z,den=Math.hypot(dx,dy,dz)*Math.hypot(o.forward.x,o.forward.y,o.forward.z);
  return den>1e-6?(dx*o.forward.x+dy*o.forward.y+dz*o.forward.z)/den:0;
 }
 /** These authored ranges place transitions behind sediment or outside view.
  * Visible close encounters never disappear merely because their timer ended. */
 private concealed(point:RiverMonsterPoint,o:RiverMonsterObserver){
  const d=distance(point,o.position);
  return d>=65||(d>=24&&this.facing(point,o)<-.15)||(d>=35&&point.y<=-6);
 }
 private eligible(o:RiverMonsterObserver){return (o.underwater||o.onWater)&&finitePoint(o.position)&&finitePoint(o.forward);}
 private makeRoute(indices:readonly number[],surface=false,target=-1,duration=7):Route{
  const points=indices.map(i=>{const p=this.environment.nodes[i];return{x:p.x,y:p.y,z:p.z};});
  if(surface&&target>=0){
   const center=points[target],height=(this.environment.surfaceHeight?.(center.x,center.z)??0)-.45;
   for(let i=0;i<points.length;i++){
    const reach=Math.hypot(points[i].x-center.x,points[i].z-center.z),weight=smooth(1-reach/28);
    points[i].y+=(height-points[i].y)*weight;
   }
  }
  const cumulative=[0];for(let i=1;i<points.length;i++)cumulative.push(cumulative[i-1]+distance(points[i-1],points[i]));
  const length=cumulative.at(-1)??0,at=target>=0?cumulative[target]:0;
  return {points,cumulative,length,distance:0,entry:Math.max(0,at-10),exit:Math.min(length,at+10),duration,surface,node:indices.at(-1)??-1};
 }
 private certifyRoute(route:Route){
  return route.points.every((p,i)=>this.environment.safePoint(p,RIVER_MONSTER_POLICY.clearance)&&(i===0||this.environment.clearSegment(route.points[i-1],p,RIVER_MONSTER_POLICY.clearance)));
 }
 private idleRoute(o:RiverMonsterObserver){
  this.nextIdle=this.elapsed+20;
  const candidates=this.environment.nodes.map((p,i)=>({p,i})).filter(({p})=>finitePoint(p)&&p.y<=-5&&distance(p,o.position)<125&&this.concealed(p,o)&&this.environment.safePoint(p,RIVER_MONSTER_POLICY.clearance));
  if(!candidates.length)return;
  if(this.idleNode<0||!this.environment.nodes[this.idleNode]||!this.concealed(this.pose.position,o)){
   // The idle creature has not been exposed: a fresh hidden channel is safe.
   this.idleNode=candidates[Math.floor(this.unit()*candidates.length)].i;
   const p=this.environment.nodes[this.idleNode];this.pose.position.x=p.x;this.pose.position.y=p.y;this.pose.position.z=p.z;
  }
  const starts=this.environment.nodes[this.idleNode];
  const targets=candidates.filter(c=>c.i!==this.idleNode&&distance(c.p,starts)<=55);
  if(!targets.length)return;
  const target=targets[Math.floor(this.unit()*targets.length)].i;
  const path=riverMonsterPath(this.environment,this.idleNode,target);
  if(path&&path.every(i=>this.concealed(this.environment.nodes[i],o)))this.idle=this.makeRoute(path);
 }
 private encounter(o:RiverMonsterObserver){
  const indexed=this.environment.nodes.map((p,i)=>({p,i,d:distance(p,o.position)}));
  const targets=indexed.filter(c=>c.d>=RIVER_MONSTER_POLICY.minObserverDistance+3&&c.d<=45&&this.facing(c.p,o)>.20&&this.environment.safePoint(c.p,RIVER_MONSTER_POLICY.clearance));
  const hidden=indexed.filter(c=>c.d>=24&&c.d<=125&&this.concealed(c.p,o)&&this.environment.safePoint(c.p,RIVER_MONSTER_POLICY.clearance));
  if(!targets.length||hidden.length<2)return false;
  const ti=Math.floor(this.unit()*targets.length),si=Math.floor(this.unit()*hidden.length),budget={remaining:RIVER_MONSTER_POLICY.maxGraphVisits*3};
  for(let attempt=0;attempt<Math.min(6,targets.length);attempt++){
   const target=targets[(ti+attempt)%targets.length].i,start=hidden[(si+attempt)%hidden.length].i;
   const approach=riverMonsterPath(this.environment,start,target,new Set(),budget);if(!approach||approach.length<3)continue;
   const forbidden=new Set(approach.slice(0,-1));
   for(let k=0;k<Math.min(8,hidden.length);k++){
    const end=hidden[(si+k+1)%hidden.length].i;if(forbidden.has(end)||end===target)continue;
    const away=riverMonsterPath(this.environment,target,end,forbidden,budget);if(!away||away.length<3)continue;
    const indices=[...approach,...away.slice(1)],surface=!o.underwater||this.unit()<.25;
    let route=this.makeRoute(indices,surface,approach.length-1,RIVER_MONSTER_POLICY.minSighting+this.unit()*(RIVER_MONSTER_POLICY.maxSighting-RIVER_MONSTER_POLICY.minSighting));
    if(route.entry<12||route.length-route.exit<12)continue;
    if(!this.certifyRoute(route)){if(!surface)continue;route=this.makeRoute(indices,false,approach.length-1,route.duration);if(!this.certifyRoute(route))continue;}
    if(!this.concealed(route.points[0],o)||route.points.some(p=>distance(p,o.position)<RIVER_MONSTER_POLICY.minObserverDistance))continue;
    this.route=route;this.idle=undefined;this.idleNode=-1;this.pose.opacity=0;this.pose.visible=true;this.pose.surface=route.surface;this.pose.serial++;this.sightings++;
    Object.assign(this.pose.position,route.points[0]);return true;
   }
  }
  this.pathFailures++;return false;
 }
 private interpolate(route:Route,d:number,out:RiverMonsterPoint){
  let i=1;while(i<route.cumulative.length-1&&route.cumulative[i]<d)i++;
  const a=route.points[i-1],b=route.points[i],length=route.cumulative[i]-route.cumulative[i-1],t=length?Math.max(0,Math.min(1,(d-route.cumulative[i-1])/length)):1;
  out.x=a.x+(b.x-a.x)*t;out.y=a.y+(b.y-a.y)*t;out.z=a.z+(b.z-a.z)*t;
 }
 private extendRetreat(o:RiverMonsterObserver){
  this.nextEscape=this.elapsed+10;
  const route=this.route!,start=route.node,budget={remaining:RIVER_MONSTER_POLICY.maxGraphVisits*3};
  const candidates=this.environment.nodes.map((p,i)=>({p,i,d:distance(p,o.position)}))
   .filter(c=>c.i!==start&&c.d>=35&&distance(c.p,this.pose.position)<=100&&this.concealed(c.p,o))
   .sort((a,b)=>b.d-a.d);
  for(const candidate of candidates.slice(0,4)){
   const path=riverMonsterPath(this.environment,start,candidate.i,new Set(),budget);if(!path||path.length<2)continue;
   const escape=this.makeRoute(path);escape.entry=escape.exit=-1;
   if(!this.certifyRoute(escape)||escape.points.some(p=>distance(p,o.position)<RIVER_MONSTER_POLICY.minObserverDistance))continue;
   this.route=escape;return;
  }
  // A pursuer or blocked channel may remove every safe escape. Stay physical
  // and visible until cover becomes available, rather than teleporting away.
 }
 private advanceRoute(dt:number,o:RiverMonsterObserver){
  const route=this.route!;
  const visible=route.distance>=route.entry&&route.distance<=route.exit;
  const speed=visible?(route.exit-route.entry)/route.duration:route.distance<route.entry?2.8:3.2;
  const next=Math.min(route.length,route.distance+speed*dt);this.interpolate(route,next,this.candidate);
  // Recheck dynamic obstruction and moving vessel/player before every step.
  if(distance(this.candidate,o.position)<RIVER_MONSTER_POLICY.minObserverDistance||!this.environment.safePoint(this.candidate,RIVER_MONSTER_POLICY.clearance)||!this.environment.clearSegment(this.pose.position,this.candidate,RIVER_MONSTER_POLICY.clearance)){
   this.pose.state='retreat';this.pose.signal=.12;
   if(this.concealed(this.pose.position,o)){this.pose.opacity=Math.max(0,this.pose.opacity-dt/1.5);if(this.pose.opacity===0)this.finish();}
   return;
  }
  const dx=this.candidate.x-this.pose.position.x,dz=this.candidate.z-this.pose.position.z;
  if(Math.hypot(dx,dz)>1e-8){const target=Math.atan2(dx,dz),delta=Math.atan2(Math.sin(target-this.pose.heading),Math.cos(target-this.pose.heading));this.pose.heading+=delta*(1-Math.exp(-dt*5));}
  Object.assign(this.pose.position,this.candidate);route.distance=next;
  this.pose.state=next<route.entry?'lurking':next<=route.exit?'sighting':'retreat';
  if(this.pose.state==='retreat'&&route.length-next<8&&this.concealed(this.pose.position,o))this.pose.opacity=Math.min(this.pose.opacity,smooth((route.length-next)/8));
  else this.pose.opacity=Math.min(1,this.pose.opacity+dt/1.5);
  this.pose.signal=(this.pose.state==='sighting'?.65:this.pose.state==='lurking'?.22:.16)*this.pose.opacity;
  if(next>=route.length){
   if(this.concealed(this.pose.position,o))this.finish();
   else if(this.elapsed>=this.nextEscape)this.extendRetreat(o);
  }
 }
 private finish(){
  this.route=undefined;this.pose.state='cooldown';this.pose.opacity=this.pose.signal=0;this.pose.visible=this.pose.surface=false;
  this.cooldownUntil=this.elapsed+RIVER_MONSTER_POLICY.cooldown;this.nextRoll=this.cooldownUntil+RIVER_MONSTER_POLICY.rollInterval;this.nextIdle=this.cooldownUntil;
 }
 update(time:number,o:RiverMonsterObserver):Readonly<Pose>{
  if(!Number.isFinite(time))return this.pose;
  const previous=this.lastTime;
  if(previous!==undefined&&time<previous)return this.pose;
  this.lastTime=time;
  if(!o.running||o.reducedMotion||o.hidden||!finitePoint(o.position)||!finitePoint(o.forward)){this.suspended=true;this.pose.signal=0;return this.pose;}
  const dt=previous===undefined?0:time-previous;
  // Discontinuities never catch up rarity rolls, motion or audio. Repeated
  // reflection/capture views at one time are exactly zero simulation work.
  if(dt<=0||dt>RIVER_MONSTER_POLICY.maxFrameStep)return this.pose;
  this.suspended=false;this.elapsed+=dt;
  if(this.route){this.advanceRoute(dt,o);return this.pose;}
  if(this.pose.state==='cooldown'){
   if(this.elapsed+1e-8<this.cooldownUntil)return this.pose;
   this.pose.state='lurking';
  }
  if(this.elapsed+1e-8<RIVER_MONSTER_POLICY.initialDelay)return this.pose;
  this.pose.state='lurking';
  if(!this.eligible(o)){this.pose.signal=0;if(this.elapsed>=this.nextRoll)this.nextRoll+=RIVER_MONSTER_POLICY.rollInterval;return this.pose;}
  if(this.idle){
   const next=Math.min(this.idle.length,this.idle.distance+dt*.65);this.interpolate(this.idle,next,this.candidate);
   if(this.concealed(this.candidate,o)&&this.environment.safePoint(this.candidate,RIVER_MONSTER_POLICY.clearance)&&this.environment.clearSegment(this.pose.position,this.candidate,RIVER_MONSTER_POLICY.clearance)){
    Object.assign(this.pose.position,this.candidate);this.idle.distance=next;
   }else this.idle=undefined;
   if(this.idle&&next>=this.idle.length){this.idleNode=this.idle.node;this.idle=undefined;}
  }
  if(!this.idle&&this.elapsed+1e-8>=this.nextIdle)this.idleRoute(o);
  if(this.elapsed+1e-8>=this.nextRoll){
   this.nextRoll+=RIVER_MONSTER_POLICY.rollInterval;this.rolls++;
   if(this.unit()<RIVER_MONSTER_POLICY.probability)this.encounter(o);
  }
  return this.pose;
 }
 snapshot(){return{...this.pose,position:{...this.pose.position},elapsed:this.elapsed,rolls:this.rolls,sightings:this.sightings,pathFailures:this.pathFailures,cooldownRemaining:Math.max(0,this.cooldownUntil-this.elapsed),routeDistance:this.route?.distance??null,idleMoving:!!this.idle,suspended:this.suspended};}
}
