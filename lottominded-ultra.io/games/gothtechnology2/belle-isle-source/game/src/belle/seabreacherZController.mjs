// Fictional game simulation only. No real submarine engineering or safety claims.
// Environment adapters must supply verified bathymetry and a swept-hull clearance query.
import {SeabreacherPorpoising} from './seabreacherZPorpoising.mjs';
const CONFIG=Object.freeze({"maxDepth":12,"bedClearance":1.5,"maxSpeed":4,"maxVerticalSpeed":0.8,"lowBattery":0.15,"lowOxygen":0.2,"highCO2":0.8});
function clamp(v,lo,hi){return Math.max(lo,Math.min(hi,Number.isFinite(v)?v:0));}

function approach(v,target,step){return v+clamp(target-v,-step,step);}

function wrapAngle(v){return Math.atan2(Math.sin(v),Math.cos(v));}

function usable(s){return s?.wet===true&&Number.isFinite(s.bottomDepth)&&s.bottomDepth>=CONFIG.bedClearance&&typeof s.surfaceClear==='boolean';}

class SeabreacherZController{
 constructor(x=0,z=0,heading=0,options={}){this.porpoising=options?.porpoising===true?new SeabreacherPorpoising():null;this.reset(x,z,heading);}
 reset(x=0,z=0,heading=0){
  this.stopMotion?.();
  this.pose={x:Number.isFinite(x)?x:0,z:Number.isFinite(z)?z:0,depth:0,heading:wrapAngle(Number.isFinite(heading)?heading:0)};
  this.speed=0;this.verticalSpeed=0;this.pitch=0;this.targetDepth=0;this.foreBallast=0;this.aftBallast=0;
  this.battery=1;this.oxygen=1;this.co2=0;this.hullIntegrity=1;this.emergency=null;this.docked=null;
  this.distress=false;this.collision=false;this.depthLimit=0;this.light='off';this.fishDetected=false;this.mode='surface';this.porpoising?.reset();
 }
 snapshot(){return {pose:{...this.pose},speed:this.speed,verticalSpeed:this.verticalSpeed,pitch:this.pitch,targetDepth:this.targetDepth,foreBallast:this.foreBallast,aftBallast:this.aftBallast,battery:this.battery,oxygen:this.oxygen,co2:this.co2,hullIntegrity:this.hullIntegrity,emergency:this.emergency,docked:this.docked,distress:this.distress,collision:this.collision,depthLimit:this.depthLimit,light:this.light,fishDetected:this.fishDetected,mode:this.mode,...(this.porpoising?{porpoising:this.porpoising.snapshot()}: {})};}
 advance(dt,input={},env){
  const duration=clamp(dt,0,.1);this.collision=false;if(!duration)return this.snapshot();
  const count=Math.ceil(duration*(this.porpoising?120:60)),step=duration/count;
  for(let i=0;i<count;i++)this.step(step,input??{},env);
  return this.snapshot();
 }
 step(dt,input,env){
  const p=this.pose,s=env?.sample?.(p.x,p.z);
  this.fishDetected=s?.fishNear===true;
  this.light=input.observe===true?(this.fishDetected?'dim':'survey'):'off';
  if(input.emergency===true)this.emergency??='manual';
  if(input.deadMan===true)this.emergency??='dead-man';
  if(!usable(s)||typeof env?.sweep!=='function'){
   if(this.porpoising?.aerial){this.emergency??='environment-unverified';this.distress=true;this.depthLimit=0;this.light='off';this.porpoising.step(this,dt,input,env);return;}
   this.porpoising?.hold(this,dt);
   this.stopMotion?.();this.emergency??='environment-unverified';this.distress=true;this.mode='emergency-hold';this.speed=0;this.verticalSpeed=0;this.targetDepth=p.depth;this.depthLimit=0;this.light='off';return;
  }
  this.depthLimit=Math.min(CONFIG.maxDepth,Math.max(0,s.bottomDepth-CONFIG.bedClearance));
  if(p.depth>this.depthLimit+1e-6)this.emergency??='depth-limit';
  if(s.pressureFault===true)this.emergency??='pressure';
  if(s.oxygenFault===true)this.emergency??='oxygen';
  if(s.hullFault===true){this.hullIntegrity=0;this.emergency??='hull';}
  if(p.depth>.05){
   this.battery=clamp(this.battery-dt*(.00035+.00085*Math.abs(this.speed)/CONFIG.maxSpeed),0,1);
   this.oxygen=clamp(this.oxygen-dt*.00045,0,1);
   this.co2=clamp(this.co2+dt*(s.scrubberFault===true?.003:.00025),0,1);
  }
  if(this.battery<=CONFIG.lowBattery)this.emergency??='battery';
  if(this.oxygen<=CONFIG.lowOxygen)this.emergency??='oxygen';
  if(this.co2>=CONFIG.highCO2)this.emergency??='co2';
  if(this.emergency||input.releaseDock===true)this.docked=null;
  if(this.docked){this.porpoising?.hold(this,dt);this.speed=0;this.verticalSpeed=0;this.mode='docked';return;}
  if(this.porpoising?.step(this,dt,input,env))return;
  let motion;
  if(this.emergency){
   this.stopMotion?.();this.targetDepth=0;this.speed=0;this.distress=true;this.foreBallast=0;this.aftBallast=0;this.light='off';
   if(!s.surfaceClear){this.mode='emergency-hold';this.verticalSpeed=0;return;}
  }else if(this.freeMotion){
   this.distress=false;motion=this.freeMotion(dt,input,env);
  }else{
   this.distress=false;
   const dive=clamp(input.dive,-1,1);
   this.targetDepth=clamp(this.targetDepth+dive*CONFIG.maxVerticalSpeed*dt,0,this.depthLimit);
   const throttle=clamp(input.throttle,-1,1);
   this.speed=approach(this.speed,throttle*CONFIG.maxSpeed,dt*1.5);
   const ballast=clamp(.5+(this.targetDepth-p.depth)*.35,0,1);
   const trim=clamp(input.trim,-1,1)*.2;
   this.foreBallast=approach(this.foreBallast,clamp(ballast+trim,0,1),dt*.7);
   this.aftBallast=approach(this.aftBallast,clamp(ballast-trim,0,1),dt*.7);
  }
  if(!motion)this.pitch=approach(this.pitch,(this.aftBallast-this.foreBallast)*.5,dt*.35);
  const wantedV=clamp((this.targetDepth-p.depth)*2,-CONFIG.maxVerticalSpeed,CONFIG.maxVerticalSpeed);
  if(!motion)this.verticalSpeed=approach(this.verticalSpeed,wantedV,dt*2);
  const heading=motion?.heading??wrapAngle(p.heading+(this.emergency?0:clamp(input.steer,-1,1)*dt*.65));
  let q={x:p.x+Math.sin(heading)*this.speed*dt,z:p.z+Math.cos(heading)*this.speed*dt,depth:Math.max(0,p.depth+this.verticalSpeed*dt),heading};
  // Optional independent lateral thrust. Existing HydroZ and survey drivers
  // return no sideSpeed and retain their original exact position calculation.
  if(Number.isFinite(motion?.sideSpeed)&&motion.sideSpeed!==0){q.x+=Math.cos(heading)*motion.sideSpeed*dt;q.z-=Math.sin(heading)*motion.sideSpeed*dt;}
  if(Number.isFinite(motion?.velocityX)&&Number.isFinite(motion?.velocityZ)){q.x=p.x+motion.velocityX*dt;q.z=p.z+motion.velocityZ*dt;}
  if(!motion&&Math.abs(this.targetDepth-q.depth)<.008&&Math.abs(wantedV)<.025){q.depth=this.targetDepth;this.verticalSpeed=0;}
  const dest=env.sample(q.x,q.z);
  const limit=usable(dest)?Math.min(CONFIG.maxDepth,Math.max(0,dest.bottomDepth-CONFIG.bedClearance)):-1;
  const shallowing=q.depth<=p.depth&&this.emergency&&q.x===p.x&&q.z===p.z;
  const depthAllowed=limit>=0&&(q.depth<=limit+1e-6||shallowing);
  const surfaceAllowed=q.depth>=p.depth||s.surfaceClear===true;
  if(!depthAllowed||!surfaceAllowed||env.sweep({...p},{...q})!==true){
   this.stopMotion?.();this.collision=true;this.speed=0;this.verticalSpeed=0;
   if(this.emergency){this.mode='emergency-hold';return;}
   this.targetDepth=p.depth;q={...p};
  }
  Object.assign(p,q);
  if(!this.emergency&&input.dock===true&&this.speed<.15&&this.speed>-.15&&Math.abs(this.verticalSpeed)<.12){
   const d=env.dock?.({...p});
   if(d&&typeof d.id==='string'&&d.id.length>0&&Number.isFinite(d.x)&&Number.isFinite(d.z)&&Number.isFinite(d.depth)&&Number.isFinite(d.heading)&&Math.hypot(d.x-p.x,d.z-p.z,d.depth-p.depth)<=.6&&Math.abs(wrapAngle(d.heading-p.heading))<=.2){
    const to={x:d.x,z:d.z,depth:d.depth,heading:wrapAngle(d.heading)},ds=env.sample(d.x,d.z);
    if(usable(ds)&&to.depth>=0&&to.depth<=Math.min(CONFIG.maxDepth,ds.bottomDepth-CONFIG.bedClearance)&&env.sweep({...p},{...to})===true){
     this.stopMotion?.();if(!this.porpoising)this.pitch=0;Object.assign(p,to);this.docked=d.id;this.targetDepth=p.depth;this.speed=0;this.verticalSpeed=0;this.mode='docked';return;
    }
   }
  }
  this.mode=this.emergency?(p.depth<=.008?'emergency-surface':'emergency-ascent'):(p.depth<=.008?'surface':Math.abs(this.verticalSpeed)<.025?'hover':this.verticalSpeed>0?'dive':'ascent');
  this.porpoising?.sync(this,env);
 }
}
export {CONFIG as SEABREACHER_Z_GAME_CONFIG,SeabreacherZController};
