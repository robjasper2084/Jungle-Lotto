import * as T from 'three';
import type {RidePose} from '../../runtime/ride-core/src/controller.ts';
import type {FingerPose} from '../../runtime/ride-core/src/fingerPose.ts';
import {fishingGrip,shareWristRoll} from './handGrip.ts';
import {solveLimb,type LimbChain} from '../../runtime/ride-core/src/limbIK.ts';
import {CAST_SECONDS,type FishingSpot,type FishingSession} from './fishingPlan.ts';

const ramp=T.MathUtils.smoothstep;
export const CAST_RELEASE=.46;

/** Use the existing SOMA-RP paired lean and duck captures through the
 * on-foot solver. The beat timing and rod path are authored for the cast. */
export function castMotion(s:Pick<FishingSession,'phase'|'age'|'elapsed'|'tension'|'progress'>,reduced=false){
 const casting=s.phase==='casting',t=casting?T.MathUtils.clamp(s.age/CAST_SECONDS,0,1):0;
 const load=ramp(t,0,.30)*(1-ramp(t,.30,.56));
 const send=ramp(t,.31,.57)*(1-ramp(t,.57,1));
 const strike=s.phase==='reeling'?ramp(s.age,0,.18)*(1-ramp(s.age,.18,.70)):0;
 const pull=s.phase==='reeling'?ramp(s.age,0,.30)*T.MathUtils.clamp(s.tension,0,1)*(1-ramp(s.progress,.94,1)):
  s.phase==='lost'&&s.tension>=1?1-ramp(s.age,0,.24):0;
 if(reduced)return {lean:0,crouch:0,pitch:.45,reach:.225,lift:0,sweep:0,flight:casting?t:1};
 const idle=casting?0:.009*Math.sin(s.elapsed*2.1);
 return {
  lean:(-.27*load+.19*send-.34*pull-.23*strike),
  crouch:(.49*load+.27*send+.65*pull+.24*strike),
  pitch:.45+(1.34*load-.31*send+.57*strike+.48*pull+idle),
  reach:.225+(-.04*load+.045*send-.028*pull),
  lift:(.23*load+.065*send+.095*strike+.054*pull+idle),
  sweep:(.10*load-.042*send),
  flight:casting?T.MathUtils.clamp((t-CAST_RELEASE)/(1-CAST_RELEASE),0,1):1,
 };
}

const vec=()=>new T.Vector3();
type AnglerRig={root:T.Object3D;arms:LimbChain[];fingers:FingerPose};
/** Only the presentation pose changes. Simulation contacts, the parked wheel
 * and the original camera heading must survive the return to walking. */
export class BankAngler {
 private hero:AnglerRig;
 private motion=castMotion({phase:'ready',age:0,elapsed:0,tension:0,progress:0});
 private enabled=false;
 private frame=new T.Quaternion();
 private rotation=new T.Quaternion();
 private basis=new T.Matrix4();
 private origin=vec();private target=vec();private hint=vec();
 private along=vec();private down=vec();private across=vec();private palm=vec();
 get flight(){return this.motion.flight;}
 constructor(hero:AnglerRig){this.hero=hero;}

 pose(p:RidePose,spot:FishingSpot,s:FishingSession,reduced:boolean):RidePose{
  this.enabled=spot.id==='fish-here'&&p.footMode===2&&!p.footJump&&this.hero.arms.length===2;
  if(!this.enabled)return p;
  const headingY=Math.atan2(spot.cast[0]-spot.stand[0],spot.cast[1]-spot.stand[1]);
  this.motion=castMotion(s,reduced);
  return {...p,headingY,speed:0,velocityX:0,velocityZ:0,footProne:0,
   footTime:p.footTime+(reduced?0:s.elapsed),footLean:this.motion.lean,footCrouch:this.motion.crouch};
 }

 // Called after the base rig has solved stance and boot contact, before
 // computing the line endpoint. Both wrists follow actual prop transforms.
 grip(rod:T.Group,knob:T.Object3D){
  if(!this.enabled)return false;
  const h=this.hero,m=this.motion,[left,right]=h.arms;
  h.root.getWorldQuaternion(this.frame);
  left.upper.getWorldPosition(this.origin);
  this.origin.lerp(right.upper.getWorldPosition(this.target),.5);
  // Keep the reel and wrist outside the visor on the overhead backswing.
  const backswing=ramp(m.pitch,1.05,1.79);
  const low=1-ramp(m.pitch,.45,1.05);
  rod.position.set(.02+m.sweep,-.21+m.lift+.045*low,m.reach+.105*backswing-.04*low).applyQuaternion(this.frame).add(this.origin);
  rod.rotation.set(m.pitch,Math.PI,0,'YXZ');
  rod.quaternion.premultiply(this.frame);
  rod.updateMatrixWorld(true);
  for(let side=0;side<2;side++){
   const arm=side?right:left;
   fishingGrip(side,rod,knob,this.frame,this.target,this.along,this.down);
   // Standing with the rod lower than the seat calls for more forearm
   // rotation around the cork, especially as the tip comes overhead.
   if(!side)this.down.applyAxisAngle(this.along,.55);
   this.across.crossVectors(this.along,this.down);
   this.rotation.setFromRotationMatrix(this.basis.makeBasis(this.along,this.down,this.across));
   this.target.sub(this.palm.set(0,.074,.023).multiply(arm.foot.scale).applyQuaternion(this.rotation));
   this.hint.set(side?-.94:.94,side?-.62:-.10,side?.2:.1).applyQuaternion(this.frame);
   solveLimb(arm,this.target,this.hint,this.rotation,.995);
   shareWristRoll(arm,this.rotation,this.across);
  }
  h.fingers.holdShaft(true);h.fingers.holdShaft(false);
  return true;
 }
}
