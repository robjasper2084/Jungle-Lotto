// Reduced-order game model, SI units. The base controller alone commits swept poses.
import {SeabreacherZController, SEABREACHER_Z_GAME_CONFIG as limits} from './seabreacherZController.mjs';
const rho=1000, mass=900, gravity=9.81, cdArea=.176, friction=184;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
const axis=v=>clamp(v,-1,1);
const follow=(v,goal,dt,tau)=>v+(goal-v)*(-Math.expm1(-dt/tau));
const pressure=v=>.5*rho*v*v;
const drag=v=>friction*v+pressure(v)*cdArea*Math.sign(v);
export function tourFlight(t){
 return {throttle:t<3.3||t>=34?0:t>=16&&t<20?.62:.86,
   dive:t>=4&&t<16?1:t>=20?-1:0,steer:t>=3.3?-.81+.046*Math.sin(2*t):0,trim:0};
}
function clearLanding(env,p,dist){
 if(!env)return false;
 const q={...p,depth:0};
 for(let i=0;i<=8;i++){
  q.x=p.x+Math.sin(p.heading)*dist*i/8;
  q.z=p.z+Math.cos(p.heading)*dist*i/8;
  const column=env.sample(q.x,q.z);
  if(!column?.wet||!column.surfaceClear||!(column.bottomDepth>=limits.bedClearance))return false;
 }
 return env.sweep(p,q)===true;
}
export class HydroZ extends SeabreacherZController {
 stopMotion(){
  this.float?.reset(); this.alt=this.up=this.recovery=this.runup=0;
  this.roll=this.yawRate=this.plane=this.helm=this.cavTimer=this.cavitation=this.drive=0;
 }
 snapshot(){
  const {roll,yawRate,plane,helm,cavTimer,cavitation,drive}=this;
  const s=super.snapshot();
  if(this.alt>0)s.mode=this.up>0&&this.alt<.72?'breaching':'airborne';
  else if(this.recovery>0)s.mode='impact';
  return {...s,alt:this.alt,up:this.up,roll,yawRate,plane,helm,cavTimer,cavitation,drive};
 }
 freeMotion(dt,input,env){
  const {depth,heading}=this.pose;
  if(this.alt>0){
   this.alt+=this.up*dt-.5*gravity*dt*dt;
   this.up-=gravity*dt;
   this.pitch=Math.atan2(this.up,Math.max(1,this.speed))-.04;
   this.verticalSpeed=0;
   if(this.alt<=0){
    const steep=Math.abs(Math.sin(this.pitch));
    this.speed*=1-.36*steep**2;
    this.verticalSpeed=Math.min(this.depthLimit/dt, -this.up*(1-.76*steep));
    this.alt=this.up=0;this.recovery=.5;
   }
   return {heading};
  }
  this.recovery=Math.max(0,this.recovery-dt);
  const wet=clamp(depth/.72,0,1), inertia=mass+340*wet;
  const v=Math.abs(this.speed), q=pressure(v);
  this.drive=follow(this.drive,axis(input.throttle)*(1-this.recovery),dt,.09);
  this.helm=follow(this.helm,axis(input.steer),dt,.105);
  // High jet load can stall the foils briefly. Cooldown prevents chatter.
  this.cavTimer=Math.max(0,this.cavTimer-dt);
  if(!this.cavTimer&&wet>.8&&this.drive>.88&&v>3&&Math.abs(this.helm)>.73)this.cavTimer=2;
  this.cavitation=this.cavTimer>1.52?Math.sin(Math.PI*(2-this.cavTimer)/.48):0;
  const grip=1-.37*this.cavitation;
  // Small station-keeping authority. Dynamic pressure adds lift, then
  // a lateral acceleration limit widens the high-speed turning circle.
  const turnMax=Math.min(.065+.72*q/(q+820),1.35/Math.max(1,v));
  this.yawRate=this.helm*turnMax*grip;
  this.roll=follow(this.roll,-Math.atan(this.speed*this.yawRate/gravity)*.82,dt,.33);
  // Contact with water adds mass. Induced drag rises with control deflection.
  const pitchDemand=axis(axis(input.dive)+.25*axis(input.trim));
  const resistance=drag(this.speed)+Math.sign(this.speed)*q*
      (.074*this.helm**2+.022*pitchDemand**2+.07*this.cavitation);
  const force=drag(this.drive*limits.maxSpeed)*(1-.22*this.cavitation);
  this.speed=clamp(this.speed+dt*(force-resistance)/inertia,-limits.maxSpeed,limits.maxSpeed);
  if(Math.abs(this.drive)<.001&&Math.abs(this.speed)<.028)this.speed=0;

  // Effective displacement after ballast trim. Neutral near station depth,
  // slightly positive elsewhere, with a shallow equilibrium below the surface.
  const bias=clamp((Math.abs(depth-8)-.36)/4,0,1)*clamp((depth-.55)/.7,0,1);
  const displacedM3=mass/rho+.014*bias;
  const upForce=(rho*displacedM3-mass)*gravity;
  const flow=Math.max(0,this.speed), lift=pressure(flow)*.42*grip;
  const autoPlane=Math.min(.65,upForce/Math.max(1,lift));
  this.plane=follow(this.plane,axis(autoPlane+.8*pitchDemand),dt,.13);
  const authority=flow*flow/(flow*flow+.78);
  this.pitch=follow(this.pitch,-.219*pitchDemand*authority*grip,dt,.29);
  // Pitch redirects forward flow. Unpowered glide retains inertia, but
  // only a driven, bow-up approach can cross the final meniscus.
  const stroke=-flow*Math.sin(this.pitch);
  const sink=(stroke*1.85+(lift*this.plane-upForce)/inertia);
  const damping=2.0+.74*Math.abs(this.verticalSpeed);
  const ceiling=(depth>0&&!(axis(input.throttle)>0&&this.drive>.04&&this.pitch>.012&&flow>.25))?
    Math.min(depth,.18):0;
  // Predict crossing of the flat basin surface in downward-positive coordinates.
  // Full power plus sustained rise arms the arcade assist. Partial power stays precise.
  const rising=depth>0&&pitchDemand<-.85&&this.drive>.94&&flow>3&&!this.recovery;
  this.runup=rising?Math.max(depth,this.runup):0;
  if(this.runup>=2.5 && depth<=2.5){
   const v=Math.min(8.25,Math.max(.8,-this.verticalSpeed)+15*dt);
   this.verticalSpeed=-v;
   this.pitch=Math.atan2(v,flow);
   this.targetDepth=Math.max(0,depth-v*dt);
   if(v>=8 && depth<=v*dt && clearLanding(env,this.pose,flow*2*v/gravity+.4)){
    this.alt=Math.max(.0001,v*dt-depth);this.up=v;this.runup=0;
   }
   return {heading};
  }
  const maxV=limits.maxVerticalSpeed+this.recovery*4;
  this.verticalSpeed=clamp(this.verticalSpeed+dt*(sink-damping*this.verticalSpeed),
    Math.max(-maxV,(ceiling-depth)/dt),Math.min(maxV,(this.depthLimit-depth)/dt));
  this.targetDepth=clamp(depth+this.verticalSpeed*dt,0,this.depthLimit);
  this.foreBallast=follow(this.foreBallast,.5-.62*this.pitch,dt,.34);
  this.aftBallast=follow(this.aftBallast,.5+.62*this.pitch,dt,.34);
  const angle=heading+dt*this.yawRate;
  return {heading:Math.atan2(Math.sin(angle),Math.cos(angle))};
 }
}
