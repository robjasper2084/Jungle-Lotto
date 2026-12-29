import {AcrobaticRiverHydro} from './acrobaticRiverHydro.mjs';

const unit=x=>Math.max(0,Math.min(1,x));
const follow=(a,b,dt,tau)=>a+(b-a)*(-Math.expm1(-dt/tau));

/** Open river only. Retain one swept pose and the existing powered breach,
 * emergency ascent and manual stunt integrator. Rates use metres and seconds. */
export class RiverHullMotion extends AcrobaticRiverHydro{
 constructor(x,z,heading,current){
  super(x,z,heading,{surfaceSpeedLimit:8});
  this.current=current;
 }
 stopMotion(){
  super.stopMotion();
  this.slip=this.lift=this.trim=this.liftVelocity=this.loading=0;
  this.resurfacing=false;
 }
 snapshot(){return {...super.snapshot(),recovery:this.recovery};}
 surfaceLaunch(raw){
  this.alt=.001;
  // A surface skip clears the water briefly. A driven dive or raw stunt
  // retains the full jump, with the same swept clearance checks.
  this.up=raw?Math.min(10.5,Math.max(8.1,5.8+this.speed*.35)):2.7+.28*this.speed;
 }
 freeMotion(dt,input,env){
  const airborne=this.alt>0,previousPitch=this.pitch,entryVelocity=this.verticalSpeed;
  const motion=super.freeMotion(dt,input,env);
  const free=airborne||this.alt||this.stunt||this.recovery||input.poweredBreach;
  if(free){
   this.loading=0;
   this.slip=0;
   if(this.alt&&airborne&&!input.acrobatic){
    this.pitch=follow(previousPitch,this.pitch,dt,.095);
   }
   if(airborne&&this.recovery){
    this.liftVelocity=-1.65*this.impactIntensity;
    this.resurfacing=!input.acrobatic;
   }
  }else{
   const h=motion.heading,s=Math.sin(h),c=Math.cos(h);
   const ahead=this.speed-this.current.x*s-this.current.y*c;
   const across=this.current.x*c-this.current.y*s;
   // The stern slides outward under lateral load. Reduce authority off
   // plane and rotate velocity so the slide cannot add propulsive power.
   const contact=this.planing*unit(1-this.pose.depth/.72);
   const demand=contact*(.55*across-.21*ahead*this.yawRate);
   this.slip=follow(this.slip,demand,dt,.20);
   if(contact>0&&Math.abs(this.speed)>1.4){
    const side=Math.max(-1.25,Math.min(1.25,this.slip));
    const forward=Math.sign(this.speed)*Math.sqrt(this.speed*this.speed-side*side);
    motion.velocityX=s*forward+c*(side+this.sideSpeed);
    motion.velocityZ=c*forward-s*(side+this.sideSpeed);
   }
   this.loading=contact*unit(ahead/this.surfaceSpeedLimit)**2;
  }
  // Allow the initial dunk. Unassisted neutral-depth hold would leave a
  // surface jump submerged indefinitely. Yield to manual control immediately.
  if(this.resurfacing&&!airborne){
   const depth=this.pose.depth;
   if(input.acrobatic||input.heave||input.dive||input.pitch||input.poweredBreach||!depth)this.resurfacing=false;
   else{
    const rise=follow(entryVelocity,-Math.min(.8,.14+depth*2.5),dt,.14);
    this.verticalSpeed=Math.max(-depth/dt,Math.min((this.depthLimit-depth)/dt,rise));
    this.targetDepth=Math.max(0,depth+dt*this.verticalSpeed);
   }
  }
  // Dynamic pressure lifts the bow and unloads the stern. A damped
  // suspension takes the landing impulse and settles back onto the swell.
  this.trim=follow(this.trim,.105*this.loading,dt,.19);
  this.liftVelocity+=dt*(105*(.11*this.loading-this.lift)-11*this.liftVelocity);
  this.lift+=dt*this.liftVelocity;
  return motion;
 }
 contact(s){
  if(s.alt||s.attitude)return s;
  const weight=unit(1-s.pose.depth/.72);
  s.heave+=weight*this.lift;
  s.pitch+=weight*this.trim;
  s.verticalSpeed-=weight*this.liftVelocity;
  s.sprayIntensity=unit(weight*(s.sprayIntensity+.48*this.loading+.32*s.slamLevel));
  return s;
 }
}
