import {UnifiedRiverHydro} from './unifiedRiverHydro.mjs';
import {AquaticAttitude,attitudeTelemetry,attitudeFromHeading,hullVerticalExtent} from './aquaticAttitude.mjs';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
const axis=v=>clamp(v,-1,1),follow=(a,b,dt,tau)=>a+(b-a)*(-Math.expm1(-dt/tau));
export class AcrobaticRiverHydro extends UnifiedRiverHydro{
 constructor(x,z,heading,options={}){super(x,z,heading,options);this.attitude=new AquaticAttitude();this.attitude.reset(this.pose.heading);this.stunt=false;this.vx=0;this.vz=0;this.sweepExtent=0;this.lastExtent=0;}
 stopMotion(){super.stopMotion();this.vx=this.vz=0;this.stunt=false;this.sweepExtent=this.lastExtent=0;this.attitude?.reset(this.pose?.heading??0);}
 snapshot(){
  const s=super.snapshot();if(!this.stunt||!this.attitude)return s;
  const t=attitudeTelemetry(this.attitude.q,s.pose.heading);
  return {...s,pitch:t.pitch,roll:t.roll,attitude:this.attitude.q.slice(),angularVelocity:this.attitude.rates.slice(),inverted:t.inverted,driftVelocity:{x:this.vx,z:this.vz},stunt:true};
 }
 landingSeverity(){if(!this.stunt)return undefined;const t=attitudeTelemetry(this.attitude.q,this.pose.heading);return clamp(Math.max(Math.abs(t.forward[1]),(1-t.up[1])*.5),0,1);}
 step(dt,input,env){
  if(!this.attitude)return super.step(dt,input,env);
  const prior=this.attitude.snapshot(),hadStunt=this.stunt,alt=this.alt,up=this.up;
  this.lastExtent=hadStunt?hullVerticalExtent(prior.q):0;this.sweepExtent=this.lastExtent;
  super.step(dt,input,env);
  if(this.collision&&(hadStunt||alt>0&&input.acrobatic)){
   this.attitude.restore(prior);this.attitude.rates.fill(0);this.stunt=hadStunt;
   this.vx=this.vz=0;this.sweepExtent=this.lastExtent=hadStunt?hullVerticalExtent(prior.q):0;
   if(alt>0){this.alt=alt;this.up=Math.min(0,up);}
  }
 }
 freeMotion(dt,input,env){
  const depth=this.pose.depth,air=this.alt>0,enabled=input.acrobatic===true,heading=this.pose.heading,oldExtent=this.lastExtent;
  const eligible=enabled&&(air||depth>=1.25)&&!this.recovery&&!input.poweredBreach;
  if(!this.stunt&&eligible){
   this.stunt=true;this.attitude.reset(heading,this.pitch,this.roll+this.bank);
   this.vx=Math.sin(heading)*this.speed;this.vz=Math.cos(heading)*this.speed;
   if(air&&input.levelOnBreach)this.attitude.level(heading);
  }
  if(this.stunt&&eligible){
   this.attitude.step(dt,[axis(input.pitch),axis(input.steer),axis(input.roll)],air,input.rawStunts===true);
   const t=attitudeTelemetry(this.attitude.q,heading);
   this.sweepExtent=Math.max(oldExtent,hullVerticalExtent(this.attitude.q))+1.7*this.attitude.delta;
   const motion=super.freeMotion(dt,{...input,steer:0,pitch:0,roll:0,side:0,dive:0,heave:0,trim:0},env);
   if(!air){
    const side=axis(input.side)*1.1,heave=axis(input.heave??input.dive)*.8;
    this.vx=follow(this.vx,t.forward[0]*this.speed+t.right[0]*side,dt,.37);
    this.vz=follow(this.vz,t.forward[2]*this.speed+t.right[2]*side,dt,.37);
    const target=clamp(heave-t.forward[1]*this.speed*.62-t.right[1]*side,-.8,.8);
    this.verticalSpeed=clamp(follow(this.verticalSpeed,target,dt,.31),-depth/dt,Math.max(0,(this.depthLimit-depth)/dt));
    this.targetDepth=clamp(depth+this.verticalSpeed*dt,0,this.depthLimit);
   }else if(!this.alt){
    const speed=Math.hypot(this.vx,this.vz),factor=speed>.001?Math.min(1,Math.abs(this.speed)/speed):0;this.vx*=factor;this.vz*=factor;
   }
   return {...motion,heading:t.heading,velocityX:this.vx,velocityZ:this.vz,sideSpeed:0};
  }
  const motion=super.freeMotion(dt,input,env);
  if(enabled&&!air&&this.alt>0){
   const priorStunt=this.stunt;this.stunt=true;
   if(!priorStunt)this.attitude.reset(motion.heading,this.pitch,this.roll+this.bank);
   if(input.levelOnBreach)this.attitude.level(motion.heading);
   this.vx=Math.sin(motion.heading)*this.speed;this.vz=Math.cos(motion.heading)*this.speed;
   this.sweepExtent=Math.max(oldExtent,hullVerticalExtent(this.attitude.q));
  }else if(this.stunt){
   this.attitude.settle(dt,motion.heading,this.pitch,this.roll+this.bank);
   this.sweepExtent=Math.max(oldExtent,hullVerticalExtent(this.attitude.q))+1.7*this.attitude.delta;
   const q=attitudeFromHeading(motion.heading,this.pitch,this.roll+this.bank),dot=Math.abs(q.reduce((a,v,i)=>a+v*this.attitude.q[i],0));
   if(dot>.9999){this.stunt=false;this.sweepExtent=oldExtent;this.attitude.reset(motion.heading,this.pitch,this.roll+this.bank);}
  }
  return motion;
 }
}
