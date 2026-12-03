/** Original unit-based tuning shared by the live ride and movement studio. */
export const RIDE_TUNING=Object.freeze({version:'Digital Static Motion 4.1',maxSpeed:21.8,reverseSpeed:5.2,driveAcceleration:7.6,brakeAcceleration:9.2,launchJerk:22,brakeJerk:75,releaseJerk:32,gravity:9.81,lowSpeedYaw:2.55,highSpeedYaw:.62,maxLean:.94,hopSpeed:2.55,chargedHopSpeed:2.5,coyoteTime:.085,hopBuffer:.12,wheelRadius:.255,crashImpact:8.5});
export const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
/** Bound change in motor acceleration (m/s³), retaining faster deliberate braking. */
export type RideTuning={ [K in keyof typeof RIDE_TUNING]: K extends 'version'?string:number };
/** Ease motor acceleration in and out without overshoot or a surge on release.
 * The spring supplies a rounded launch; existing jerk limits still bound each step.
 * Deliberate braking retains its original stopping envelope; release settles faster
 * than launch without filtering the brake latch. */
export function advanceDrive(response:Spring,requested:number,braking:boolean,dt:number,tuning:RideTuning=RIDE_TUNING){
  const force=response.value;
  if(!Number.isFinite(dt)||dt<=0)return force;
  if(!Number.isFinite(requested))requested=0;
  const error=requested-force;
  if(!error){response.velocity=0;return force;}
  if(braking){response.value=force+clamp(error,-tuning.brakeJerk*dt,tuning.brakeJerk*dt);response.velocity=0;return response.value;}
  const releasing=Math.abs(requested)<Math.abs(force),rate=releasing?tuning.releaseJerk:tuning.launchJerk;
  // A released or reversed command must never keep increasing the old force.
  if(response.velocity*error<0)response.velocity=0;
  advanceSpring(response,requested,releasing?44:9.5,dt);
  const eased=clamp(response.value,Math.min(force,requested),Math.max(force,requested));
  const next=force+clamp(eased-force,-rate*dt,rate*dt);
  response.velocity=clamp(response.velocity,-rate,rate);
  if(next!==eased)response.velocity=(next-force)/dt;
  response.value=next;
  if(Math.abs(requested-next)<1e-6){response.value=requested;response.velocity=0;}
  return response.value;
}
export const damp=(v:number,target:number,rate:number,dt:number)=>target+(v-target)*Math.exp(-rate*dt);
export const angle=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v));
export type Spring={value:number;velocity:number};
export const spring=():Spring=>({value:0,velocity:0});
/** Closed-form critically damped spring, retaining velocity through reversals. */
export function advanceSpring(s:Spring,target:number,frequency:number,dt:number){const error=s.value-target,b=s.velocity+frequency*error,e=Math.exp(-frequency*dt);s.value=target+(error+b*dt)*e;s.velocity=(s.velocity-frequency*b*dt)*e;return s.value;}
