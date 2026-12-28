import {HydroZ} from './zHydro.mjs';
import {SEABREACHER_Z_GAME_CONFIG as limits} from './seabreacherZController.mjs';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,Number.isFinite(x)?x:0));
const axis=x=>clamp(x,-1,1);
const follow=(a,b,dt,tau)=>a+(b-a)*(-Math.expm1(-dt/tau));
/** Shared HydroZ pressure, drag, planing and powered breach. Additional
 * low-speed heave, lateral thrust and bank demand are game controls only.
 * The original controller still commits the sole swept pose. */
export class UnifiedRiverHydro extends HydroZ{
 stopMotion(){super.stopMotion();this.sideSpeed=0;this.bank=0;}
 snapshot(){const s=super.snapshot();return{...s,roll:clamp(s.roll+this.bank,-.7,.7),sideSpeed:this.sideSpeed,bank:this.bank};}
 freeMotion(dt,input,env){
  const depth=this.pose.depth,powered=!!input.poweredBreach;
  const pitch=Number.isFinite(input.pitch)?axis(input.pitch):axis(input.dive);
  const motion=super.freeMotion(dt,{...input,dive:powered?-1:pitch},env);
  if(this.alt||this.recovery||powered){this.sideSpeed=0;this.bank=follow(this.bank,0,dt,.15);return motion;}
  const submerged=clamp(depth/.55,0,1);
  this.sideSpeed=follow(this.sideSpeed,axis(input.side)*1.1*submerged,dt,.28);
  this.bank=follow(this.bank,axis(input.roll)*.48*submerged,dt,.24);
  // Independent pitch is available even while nearly stationary underwater.
  if(submerged&&Number.isFinite(input.pitch)&&Math.abs(this.speed)<.9)
   this.pitch=follow(this.pitch,-.32*pitch,dt,.18);
  const heave=axis(input.heave??input.dive);
  if(Number.isFinite(input.holdDepth)){
   const target=clamp(input.holdDepth,0,this.depthLimit);
   const wanted=clamp((target-depth)*1.8,-limits.maxVerticalSpeed,limits.maxVerticalSpeed);
   this.verticalSpeed=clamp(follow(this.verticalSpeed,wanted,dt,.11),-depth/dt,(this.depthLimit-depth)/dt);
   this.targetDepth=target;
  }else if(heave){
   const v=follow(this.verticalSpeed,heave*limits.maxVerticalSpeed,dt,.18);
   this.verticalSpeed=clamp(v,Math.max(-limits.maxVerticalSpeed,-depth/dt),Math.min(limits.maxVerticalSpeed,(this.depthLimit-depth)/dt));
   this.targetDepth=clamp(depth+this.verticalSpeed*dt,0,this.depthLimit);
  }
  // Differential ballast is additive to normal trim. No change to unassisted
  // flight, stunts or the original neutral response when the control is centred.
  if(input.ballastTrim&&submerged){
   const trim=axis(input.ballastTrim)*submerged;
   this.foreBallast=follow(this.foreBallast,.5+.3*trim,dt,.12);
   this.aftBallast=follow(this.aftBallast,.5-.3*trim,dt,.12);
   this.pitch=follow(this.pitch,(this.aftBallast-this.foreBallast)*.5,dt,.12);
  }
  const yaw=axis(input.steer)*submerged*clamp(1-Math.abs(this.speed)/.9,0,1)*.55*dt;
  return{heading:Math.atan2(Math.sin(motion.heading+yaw),Math.cos(motion.heading+yaw)),sideSpeed:this.sideSpeed};
 }
}
export class RiverLeapInput{
 constructor(){this.reset();}
 reset(){this.held=false;this.armed=false;this.reason='';}
 apply(input,s,held){
  if(!held||s.emergency||input.emergency||input.deadMan){this.reset();return{input,surfaceLeap:false};}
  let surfaceLeap=false;
  if(!this.held){
   this.armed=s.pose.depth>=2.6&&!s.alt&&!s.recovery;
   surfaceLeap=s.pose.depth<=.05&&!s.alt&&!s.recovery;
   this.reason=!this.armed&&!surfaceLeap?'Dive to 2.6 m or deeper, release, then hold Leap.':'';
  }
  this.held=true;
  if(s.alt||s.recovery){this.armed=false;this.reason='';}
  return{input:this.armed?{...input,throttle:1,dive:-1,heave:-1,pitch:-1,trim:-.86,poweredBreach:true}:input,surfaceLeap};
 }
}
