// Authored game motion for the isolated training basin. This module grants no
// geographical navigation authority and makes no real-vessel performance claim.
export const SEABREACHER_PORPOISING_CONFIG=Object.freeze({minimumExitSpeed:8,ascentAcceleration:8,maxAscentSpeed:11.5,gravity:9.81,recoverySeconds:.5,maxStep:1/120,minimumStartDepth:.5,maxDepth:12,bedClearance:1.5});
const C=SEABREACHER_PORPOISING_CONFIG;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(v)?v:0));
const approach=(v,target,amount)=>v+clamp(target-v,-amount,amount);
const smooth=v=>{const t=clamp(v,0,1);return t*t*(3-2*t);};
const usable=s=>s?.wet===true&&Number.isFinite(s.bottomDepth)&&s.bottomDepth>=C.bedClearance&&typeof s.surfaceClear==='boolean';
function surface(env,x,z,time){
 const s=env?.surface?.(x,z,time),n=s?.normal;
 return ['authored-flat-training-water','authored-training-wave-mesh'].includes(s?.kind)&&Number.isFinite(s.height)&&n&&[n.x,n.y,n.z].every(Number.isFinite)&&Math.abs(Math.hypot(n.x,n.y,n.z)-1)<1e-6&&n.y>.5?s:null;
}
const normalSpeed=(v,n)=>v.x*n.x+v.y*n.y+v.z*n.z;
function clearWater(env,a,b,time){
 const sample=env?.sample?.(b.x,b.z,time),limit=usable(sample)?Math.min(C.maxDepth,sample.bottomDepth-C.bedClearance):-1;
 return limit>=0&&b.depth>=0&&b.depth<=limit+1e-7&&(b.depth>=a.depth||sample.surfaceClear)&&env?.sweep?.(a,b)===true;
}
function predictedFlight(env,exit,velocity,datum,time){
 if(typeof env?.aerialSweep!=='function'||velocity.y<C.minimumExitSpeed||normalSpeed(velocity,datum.normal)<C.minimumExitSpeed)return false;
 const apex=datum.height+velocity.y*velocity.y/(2*C.gravity);let previous={...exit};
 for(let i=1;i<=480;i++){
  const t=i*C.maxStep,x=exit.x+velocity.x*t,z=exit.z+velocity.z*t,y=datum.height+velocity.y*t-.5*C.gravity*t*t,s=surface(env,x,z,time+t),wet=env?.sample?.(x,z,time+t);
  if(!s||!usable(wet)||!wet.surfaceClear)return false;
  const landing=y<=s.height&&velocity.y-C.gravity*t<0,p={x,z,altitude:Math.max(0,y-s.height),y:Math.max(y,s.height),heading:exit.heading};
  if(env.aerialSweep(previous,p)!==true)return false;
  // Verify emergency gravity recovery at every predicted horizontal position.
  // This static authored airspace is independent of visual culling or LOD.
  if(env.aerialSweep({...p,y:s.height,altitude:0},{...p,y:apex,altitude:Math.max(0,apex-s.height)})!==true)return false;
  if(landing)return true;previous=p;
 }
 return false;
}
export function impactResponse(horizontalSpeed,downwardSpeed){
 const horizontal=Math.max(0,horizontalSpeed),vertical=Math.max(0,downwardSpeed),angle=Math.atan2(vertical,horizontal),steep=angle>=Math.PI*.3;
 return Object.freeze({angle,steep,horizontalSpeed:horizontal*(steep?.42:.76),downwardSpeed:vertical*(steep?.22:.10)});
}
export class SeabreacherPorpoising {
 constructor(){this.reset();}
 reset(){
  this.state='Surface';this.altitude=0;this.worldHeight=0;this.surfaceHeight=0;this.velocity={x:0,y:0,z:0};this.recovery=0;this.appliedControlBlend=1;this.breaches=0;this.impacts=0;this.clock=0;this.event=null;this.sequence=0;this.blockedReason='';this.datum=null;this.lastImpact=null;this.exitSpeed=0;this.exitVerticalSpeed=0;this.launchNormal=null;
 }
 get aerial(){return this.state==='Airborne';}
 hold(c,dt){
  // Environment-denied and docked poses stay fixed, but finite recovery and
  // presentation events must still expire while the simulation clock runs.
  this.clock+=dt;this.appliedControlBlend=0;this.velocity={x:0,y:0,z:0};this.altitude=0;
  if(this.state==='Impact')this.recovery=Math.max(0,this.recovery-dt);
  if(this.state!=='Impact'||this.recovery<=1e-8){this.recovery=0;this.state=c.pose.depth>.008?'Submerged':'Surface';}
  this.worldHeight=this.surfaceHeight-c.pose.depth;
 }
 snapshot(){return {state:this.state,altitude:this.altitude,worldHeight:this.worldHeight,surfaceHeight:this.surfaceHeight,velocity:{...this.velocity},recovery:this.recovery,controlBlend:this.appliedControlBlend,recoveryProgress:this.state==='Impact'?smooth(1-this.recovery/C.recoverySeconds):1,breaches:this.breaches,impacts:this.impacts,clock:this.clock,event:this.event?{...this.event}:null,blockedReason:this.blockedReason,lastImpact:this.lastImpact?{...this.lastImpact}:null,exitSpeed:this.exitSpeed,exitVerticalSpeed:this.exitVerticalSpeed,launchNormal:this.launchNormal?{...this.launchNormal}:null,surfaceDatum:this.datum?.kind??'authored-flat-training-water',surfaceNormal:this.datum?{...this.datum.normal}:null};}
 signal(kind,p,speed){this.event={sequence:++this.sequence,kind,x:p.x,z:p.z,y:this.surfaceHeight,time:this.clock,speed,heading:p.heading};}
 sync(c,env){
  if(this.state==='Airborne'||this.state==='Breaching'||this.state==='Impact')return;
  this.state=c.pose.depth>.008?'Submerged':'Surface';const s=surface(env,c.pose.x,c.pose.z,this.clock);
  if(s){this.datum=s;this.surfaceHeight=s.height;}this.worldHeight=this.surfaceHeight-c.pose.depth;
  this.velocity={x:Math.sin(c.pose.heading)*c.speed,y:-c.verticalSpeed,z:Math.cos(c.pose.heading)*c.speed};
 }
 reject(c,reason){this.blockedReason=reason;this.state=c.pose.depth>.008?'Submerged':'Surface';this.altitude=0;this.velocity={x:0,y:0,z:0};c.verticalSpeed=clamp(c.verticalSpeed,-.8,.8);c.targetDepth=c.pose.depth;this.worldHeight=this.surfaceHeight-c.pose.depth;}
 /** Called after ordinary environment/fault/resource/dock checks. Returns true
  * only while this opt-in controller owns the movement for the current step. */
 step(c,dt,input,env){
  const startTime=this.clock;this.clock+=dt;this.appliedControlBlend=c.emergency||c.docked?0:1;
  if(this.aerial){this.stepAir(c,dt,env,input);return true;}
  if(this.state==='Impact'){this.stepImpact(c,dt,env,input);return true;}
  this.sync(c,env);
  if(c.emergency||c.docked){if(this.state==='Breaching')this.reject(c,c.emergency??'docked');return false;}
  if(this.state!=='Breaching'){
   if(input.breach!==true)return false;
   if(c.pose.depth<C.minimumStartDepth){this.blockedReason='Dive deeper before breach';return false;}
   if(!surface(env,c.pose.x,c.pose.z,this.clock)||typeof env?.aerialSweep!=='function'){this.blockedReason='Training aerial clearance unavailable';return false;}
   this.state='Breaching';this.blockedReason='';
  }
  if(input.breach!==true){this.reject(c,'Breach released');return false;}
  const p=c.pose,s=env.sample(p.x,p.z,startTime),fromSurface=surface(env,p.x,p.z,startTime);
  if(!usable(s)||!s.surfaceClear||!fromSurface){this.reject(c,'Surface exit obstructed');c.collision=true;c.speed=0;c.verticalSpeed=0;return true;}
  c.targetDepth=0;c.foreBallast=approach(c.foreBallast,0,dt*2);c.aftBallast=approach(c.aftBallast,0,dt*2);
  c.speed=approach(c.speed,4,dt*3);const heading=p.heading+clamp(input.steer,-1,1)*dt*.65;
  const vy0=-c.verticalSpeed,vy1=approach(vy0,C.maxAscentSpeed,C.ascentAcceleration*dt),a=(vy1-vy0)/dt,startY=fromSurface.height-p.depth;
  const velocity={x:Math.sin(heading)*c.speed,y:vy1,z:Math.cos(heading)*c.speed};
  const at=t=>{const x=p.x+velocity.x*t,z=p.z+velocity.z*t,y=startY+vy0*t+.5*a*t*t;return {x,z,y,s:surface(env,x,z,startTime+t)};};
  const end=at(dt),q={x:end.x,z:end.z,depth:Math.max(0,(end.s?.height??0)-end.y),heading};
  if(!end.s||!clearWater(env,p,q,this.clock)){this.reject(c,'Submerged hull path obstructed');c.collision=true;c.speed=0;c.verticalSpeed=0;return true;}
  c.verticalSpeed=-vy1;c.pitch=approach(c.pitch,Math.atan2(vy1,Math.max(1.2,c.speed)),dt*3);this.velocity=velocity;this.worldHeight=end.y;this.surfaceHeight=end.s.height;this.datum=end.s;
  if(end.y>=end.s.height&&vy1>0){
   // Bisection resolves a moving, triangulated wave boundary within the step.
   let low=0,high=dt;for(let i=0;i<24;i++){const t=(low+high)/2,p=at(t);if(!p.s||p.y>=p.s.height)high=t;else low=t;}
   const crossing=(low+high)/2,e=at(crossing),datum=e.s,v={...velocity,y:vy0+a*crossing},exit={x:e.x,z:e.z,altitude:0,y:datum.height,heading};
   if(v.y<C.minimumExitSpeed||normalSpeed(v,datum.normal)<C.minimumExitSpeed){Object.assign(p,q);this.reject(c,'Upward exit speed below 8 m/s');c.verticalSpeed=0;c.mode='surface';return true;}
   if(!predictedFlight(env,exit,v,datum,startTime+crossing)){this.reject(c,'Predicted aerial path obstructed');c.collision=true;c.speed=0;c.verticalSpeed=0;return true;}
   Object.assign(p,{x:exit.x,z:exit.z,depth:0,heading});this.datum=datum;this.surfaceHeight=datum.height;this.worldHeight=datum.height;this.velocity=v;this.altitude=0;this.state='Airborne';this.appliedControlBlend=0;this.breaches++;this.exitSpeed=normalSpeed(v,datum.normal);this.exitVerticalSpeed=v.y;this.launchNormal={...datum.normal};c.mode='airborne';this.signal('exit',p,this.exitSpeed);
   const remaining=Math.max(0,dt-crossing);if(remaining>1e-9)this.stepAir(c,remaining,env,input);return true;
  }
  Object.assign(p,q);c.mode='breaching';return true;
 }
 stepAir(c,dt,env,input={}){
  this.appliedControlBlend=0;
  const p=c.pose,v=this.velocity,oldY=this.worldHeight,oldVy=v.y,startTime=this.clock-dt;
  const point=t=>{const x=p.x+v.x*t,z=p.z+v.z*t,y=oldY+oldVy*t-.5*C.gravity*t*t,s=surface(env,x,z,startTime+t);return {x,z,y,s};};
  const full=point(dt),from={x:p.x,z:p.z,altitude:this.altitude,y:oldY,heading:p.heading};
  const known=usable(env?.sample?.(full.x,full.z,this.clock))&&full.s;
  const clear=known&&env?.aerialSweep?.(from,{x:full.x,z:full.z,altitude:Math.max(0,full.y-full.s.height),y:Math.max(full.y,full.s.height),heading:p.heading})===true;
  if(!clear){
   // Unverified space cancels horizontal momentum. Gravity continues in the
   // launch-certified column; emergency input cannot freeze a flying hull.
   c.collision=true;c.distress=true;c.emergency??='aerial-clearance';v.x=v.z=0;this.blockedReason='Aerial path interrupted · vertical recovery';
  }
  // Resolve water contact at the accepted horizontal position. A stopped hull
  // must not use the height or normal from the rejected destination cell.
  let duration=dt,end=point(dt),landing=false;
  if(end.s&&end.y<=end.s.height&&oldVy-C.gravity*dt<0){
   let low=0,high=dt;for(let i=0;i<24;i++){const t=(low+high)/2,q=point(t);if(!q.s||q.y<=q.s.height)high=t;else low=t;}duration=(low+high)/2;end=point(duration);landing=true;
  }else if(!end.s&&end.y<=this.surfaceHeight&&oldVy<0){duration=clamp((oldVy+Math.sqrt(oldVy*oldVy+2*C.gravity*Math.max(0,oldY-this.surfaceHeight)))/C.gravity,0,dt);end=point(duration);landing=true;}
  const datum=end.s??this.datum,height=datum?.height??this.surfaceHeight;
  p.x=end.x;p.z=end.z;p.depth=0;this.worldHeight=end.y;this.surfaceHeight=height;this.datum=datum;this.altitude=Math.max(0,this.worldHeight-height);v.y=oldVy-C.gravity*duration;
  c.speed=Math.hypot(v.x,v.z);c.verticalSpeed=-v.y;c.pitch=Math.atan2(v.y-C.gravity*.06,Math.max(1.2,c.speed));c.mode='airborne';
  if(c.emergency){c.distress=true;c.light='off';c.targetDepth=0;c.foreBallast=c.aftBallast=0;}
  if(landing){
   const entrySpeed=Math.max(0,-normalSpeed(v,datum?.normal??{x:0,y:1,z:0})),response=impactResponse(c.speed,entrySpeed),scale=c.speed>1e-8?response.horizontalSpeed/c.speed:0;
   v.x*=scale;v.z*=scale;v.y=-response.downwardSpeed;c.speed=response.horizontalSpeed;c.verticalSpeed=response.downwardSpeed;c.targetDepth=0;this.altitude=0;this.worldHeight=height;this.state='Impact';this.appliedControlBlend=0;this.recovery=C.recoverySeconds;this.impacts++;this.lastImpact={...response};c.mode='impact';this.signal('impact',p,entrySpeed);
   if(dt-duration>1e-9)this.stepImpact(c,dt-duration,env,input);
  }
 }
 stepImpact(c,dt,env,input={}){
  const p=c.pose,oldV=c.verticalSpeed,blend=c.emergency?0:smooth(1-(this.recovery-dt)/C.recoverySeconds);this.appliedControlBlend=blend;
  // Smoothly restore pilot authority over the half-second recovery. Impact
  // momentum and buoyancy continue throughout; emergency never gains thrust.
  c.targetDepth=c.emergency?0:clamp(c.targetDepth+clamp(input.dive,-1,1)*.8*dt*blend,0,c.depthLimit);
  c.verticalSpeed=approach(oldV,clamp((c.targetDepth-p.depth)*2,-.8,.8),dt*7);
  c.speed=approach(c.speed,clamp(input.throttle,-1,1)*4*blend,dt*(.7+.8*blend));
  const heading=p.heading+clamp(input.steer,-1,1)*.65*dt*blend;
  const q={x:p.x+Math.sin(heading)*c.speed*dt,z:p.z+Math.cos(heading)*c.speed*dt,depth:Math.max(0,p.depth+(oldV+c.verticalSpeed)*dt*.5),heading};
  if(clearWater(env,p,q,this.clock)){Object.assign(p,q);}else{c.collision=true;c.speed=0;c.verticalSpeed=0;c.emergency??='impact-clearance';c.distress=true;}
  const datum=surface(env,p.x,p.z,this.clock);if(datum){this.datum=datum;this.surfaceHeight=datum.height;}this.worldHeight=this.surfaceHeight-p.depth;
  this.velocity={x:Math.sin(p.heading)*c.speed,y:-c.verticalSpeed,z:Math.cos(p.heading)*c.speed};c.pitch=approach(c.pitch,0,dt*3.5);c.mode='impact';this.recovery=Math.max(0,this.recovery-dt);
  if(this.recovery<=1e-8){this.recovery=0;this.state=p.depth>.008?'Submerged':'Surface';c.verticalSpeed=clamp(c.verticalSpeed,-.8,.8);}
 }
}
