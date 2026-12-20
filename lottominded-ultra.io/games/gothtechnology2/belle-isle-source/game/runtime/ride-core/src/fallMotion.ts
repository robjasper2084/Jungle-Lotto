import {recoverySample,recoveryWheel} from './kimodoRecovery.ts';
import {fallPosture} from './fallPosture.ts';
import {crashKind,crashProgress,crashSample,CRASH_KINDS,type CrashKind} from './kimodoCrash.ts';
import type {RidePose} from './controller.ts';
import {clamp} from './rideDynamics.ts';
type ActorImpact={speed:number;vx:number;vz:number};
const ease=(t:number)=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const ramp=(t:number,a:number,b:number)=>ease((t-a)/(b-a));

// Angular response to an initial velocity impulse. Evaluate the damped joint
// analytically so replay seeks and different display rates give the same pose.
function angularImpulse(time:number,velocity:number,frequency:number,decay:number){
  return time<=0?0:velocity*Math.exp(-decay*time)*Math.sin(frequency*time)/frequency;
}

/** Frame the space between the separated rider and wheel, with a lower landing target. */
export function fallCameraOffset(p:RidePose){
  const lateral=(p.crashLateral+p.wheelCrashLateral)*.5,forward=(p.crashForward+p.wheelCrashForward)*.5;
  return {x:lateral*Math.cos(p.headingY)+forward*Math.sin(p.headingY),y:-.45*p.crashBlend,z:-lateral*Math.sin(p.headingY)+forward*Math.cos(p.headingY)};
}

/** Authored crash phases, sampled at simulation time; existing collision stays authoritative. */
export class FallMotion {
  // The authored curves describe free motion from the original impact point.
  // A later change of posture must not restore travel lost at a contact.
  bodyLimit:number|null=null;
  wheelLimit:number|null=null;
  readonly kind:CrashKind;
  readonly initial:RidePose;readonly side:number;readonly direction:number;readonly severity:number;
  readonly forwardFall:boolean;readonly contactTime:number;age=0;
  readonly tireRadius:number;readonly forwardSpeed:number;readonly lateralSpeed:number;readonly slideSpeed:number;readonly settleTime:number;
  constructor(p:RidePose,reason:string,tireRadius=.255,impact?:ActorImpact){
    this.tireRadius=tireRadius;
    this.initial={...p};
    const s=Math.sin(p.headingY),c=Math.cos(p.headingY);
    const vx=impact?.vx??s*p.speed,vz=impact?.vz??c*p.speed;
    this.forwardSpeed=vx*s+vz*c;this.lateralSpeed=vx*c-vz*s;
    this.direction=this.forwardSpeed<-.1?-1:1;
    this.kind=crashKind(reason,this.forwardSpeed,this.lateralSpeed,p.rollAngle);
    this.side=Math.abs(this.lateralSpeed)>.2?Math.sign(this.lateralSpeed):Math.sign(p.rollAngle)||Math.sign(p.slipAngle)||1;
    this.severity=clamp((impact?.speed??Math.abs(p.speed))/20,0,1);
    // Momentum is no longer capped at jogging speed above 43 km/h.
    this.slideSpeed=Math.min(12,Math.max(.8,Math.hypot(vx,vz)*.60));
    this.forwardFall=this.kind==='front'||this.kind==='landing';
    this.contactTime=.5+Math.min(.35,Math.sqrt(Math.max(0,p.airHeight)/9.81)*.5);
    this.settleTime=Math.max(1.8,this.contactTime+this.slideSpeed/7+.25);
  }
  sample(age:number,p:RidePose){
    this.age=age;const t=Math.max(0,age),i=this.initial,contact=this.contactTime;
    const posture=fallPosture(t,contact);
    p.crashReach=posture.reach;p.crashAbsorb=posture.absorb;p.crashCurl=posture.curl;p.crashHeadTuck=posture.headTuck;p.crashStagger=posture.stagger;p.crashSide=this.side;p.crashDirection=this.direction;
    const release=ramp(t,.10,.38),tip=ramp(t,.10,contact+.08),impact=ramp(t,contact-.07,contact+.06),settle=ramp(t,contact+.12,this.settleTime);
    const brace=ramp(t,0,.13)*(1-.65*ramp(t,contact,contact+.45));
    const recoil=t>contact?Math.sin((t-contact)*13)*Math.exp(-(t-contact)*5)*(1-settle):0;
    const pulse=t<contact?0:Math.sin(Math.min(1,(t-contact)/.19)*Math.PI)*Math.exp(-(t-contact)*9);
    // Carry momentum through separation, then dissipate it under ground friction.
    // The old exponential drift slowed the rider in mid-air and never quite stopped.
    const speed=this.slideSpeed,flight=Math.min(t,contact);
    const airborneDrift=speed*(flight-.06*(1-Math.exp(-flight/.06)));
    const slideTime=Math.min(Math.max(0,t-contact),speed/7);
    const drift=airborneDrift+speed*slideTime-3.5*slideTime*slideTime;
    const dropTime=Math.max(0,Math.min(t,contact)-.07);
    const drop=clamp(dropTime*dropTime/((contact-.07)*(contact-.07)),0,1);
    p.crashContact=impact;p.crashMotion=1;p.crashBlend=ramp(t,0,.7);p.crashBrace=brace;p.crashRelease=release;p.crashSettle=settle;
    // Even a spill immediately after spawning needs animated torso channels.
    p.naturalMotion=1;
    p.crashLegTuck=release*(.5+.40*posture.curl+.10*impact);p.crashImpactPulse=pulse;
    const momentum=Math.hypot(this.forwardSpeed,this.lateralSpeed),forward=momentum>.1?this.forwardSpeed/momentum:this.direction,lateral=momentum>.1?this.lateralSpeed/momentum:0;
    p.crashLateral=this.side*(this.forwardFall?.32:.82)*tip+this.side*.13*settle+lateral*drift;
    p.crashForward=forward*drift*(this.forwardFall?1:.75);
    p.crashDrop=(this.forwardFall?.9:.83)*drop+.2*settle-.018*pulse;
    const pitch=this.forwardFall?.85+.55*this.severity:.28;
    p.crashTumble=this.direction*(pitch*tip-pitch*settle)-this.direction*.08*pulse;
    // Rider roll uses the opposite Euler sign to the controller's bank angle.
    // Roll toward the displaced hip, rather than corkscrewing back toward the wheel.
    // A forward fall first reaches the ground on the braced hands/forearm.
    // Only then roll onto the shoulder; avoid a corkscrew while still airborne.
    const shoulder=ramp(t,contact+.12,Math.min(this.settleTime,contact+.85));
    p.crashRoll=-this.side*(this.forwardFall?.18*tip+1.32*shoulder:1.42*tip+.08*settle)-this.side*.035*pulse;
    // Original Kimodo captures own the articulated body pose; collision and
    // momentum above remain authoritative. Contact retiming avoids floating hands.
    p.crashKind=CRASH_KINDS.indexOf(this.kind)+1;
    p.crashTime=crashProgress(this.kind,t,contact,this.settleTime);
    const captured=crashSample(p.crashKind,p.crashTime),capture=ramp(t,0,.18);
    p.crashTumble+=(captured[0]-p.crashTumble)*capture;
    p.crashRoll+=(captured[1]*this.side-p.crashRoll)*capture*(this.forwardFall?shoulder:1);
    p.crashDrop+=(captured[2]+.20*settle-p.crashDrop)*capture*.75;
    // Stage 1. The hips start falling off axis while at least one boot is
    // still supported. Transfer rotational inertia as the pedals let go.
    const strength=.4+.6*this.severity,offAxis=ramp(t,.01,.22)*(1-ramp(t,contact,contact+.45));
    const bankSpeed=clamp(Math.abs(i.rollVelocity),0,3);
    p.crashLateral+=this.side*(.065+.065*strength)*offAxis;
    p.crashRoll-=this.side*angularImpulse(t,1.6*strength+.25*bankSpeed,7,5)*(1-impact);
    // Stage 2. Load the near shoulder, draw in the limbs and roll about the
    // rider's long axis. Side impacts already land on that shoulder.
    const elapsed=t-contact;
    const fold=ramp(elapsed,-.075,.15)*(1-ramp(elapsed,.26,.79));
    const roll=ramp(elapsed,.018,.42)*(1-ramp(elapsed,.46,1.10));
    const bounce=angularImpulse(elapsed,3.8*strength,12,6)*(1-settle);
    const turn=this.kind==='side'?.42:this.kind==='back'?.74:1.28;
    p.crashAxial=-this.side*this.direction*(turn*(.68+.32*strength)*roll+bounce);
    p.crashTumble+=this.direction*(.16*strength*fold+bounce*.48);
    p.crashAbsorb=clamp(posture.absorb+.46*fold+bounce,0,1);
    p.crashCurl=clamp(posture.curl+.65*fold,0,1);
    p.crashHeadTuck=clamp(posture.headTuck+.54*fold,0,1);
    p.crashLegTuck=clamp(p.crashLegTuck+.36*fold,0,1);
    p.wheelCrashLean=-this.side*1.48*ramp(t,.06,.65);
    p.wheelCrashSpin=this.side*(.25+.3*this.severity)*ramp(t,.12,.9);
    p.wheelCrashForward=forward*drift*.28;
    p.wheelCrashLateral=-this.side*(.18+.14*this.severity)*ramp(t,.12,.8)+lateral*drift*.28;
    p.wheelCrashPop=.035*pulse;
    p.wheelSpin=i.wheelSpin+i.speed/this.tireRadius*(1-Math.exp(-t*4))/4;
    // Keep the entry pose and relax into a compact fall instead of snapping back to bind pose.
    const blend=ramp(t,0,.4),lerp=(a:number,b:number)=>a+(b-a)*blend;
    // The captured pitch already includes the fall. Flex the trunk while
    // bracing, then ease out as the shoulder rolls under the torso.
    p.bodyPitch=lerp(i.bodyPitch,.10+(.22*p.crashCurl+.04*p.crashAbsorb)*(1-settle));p.bodyDrop=lerp(i.bodyDrop,.09);
    p.bodyShift=lerp(i.bodyShift,0);p.bodyLateral=lerp(i.bodyLateral,0);p.bodyHipTilt=lerp(i.bodyHipTilt,0);
    p.bodyTwist=lerp(i.bodyTwist,this.side*(.10*brace+.16*posture.absorb-.08*settle));p.bodyLook=lerp(i.bodyLook,-this.side*(.10*brace+.07*posture.curl));
    p.bodyHipYaw=lerp(i.bodyHipYaw,-this.side*.055*recoil);p.bodyChestRoll=lerp(i.bodyChestRoll,-this.side*.06*brace);p.bodyHeadRoll=lerp(i.bodyHeadRoll,0);
    p.armBank=lerp(i.armBank,0);p.armSwing=lerp(i.armSwing,0);
    p.crouch=lerp(i.crouch,.22);p.tuck=0;p.trickFoot=i.trickFoot*(1-release);
    p.rollAngle=i.rollAngle*(1-tip);p.riderRoll=i.riderRoll*(1-tip);p.wheelPitch=i.wheelPitch*(1-tip);
    p.groundRoll=i.groundRoll*(1-tip);p.landingCompression=0;p.takeoffExtension=0;
    p.bodyBob=0;p.airBlend=i.airBlend*(1-tip);p.velocityX=p.velocityZ=0;
  }
  get phase(){return this.age<.13?'brace':this.age<this.contactTime?'separate':this.age<this.contactTime+.22?'impact':this.age<this.settleTime?'slide':'settled';}
}

/** Side roll -> supported kneel -> rise -> remount. Offsets remain at the resting
 * location for pedestrians; mounted recovery closes the last short step to the pedals. */
export function getUpPose(rest:RidePose,progress:number,out:RidePose,mounted=false){
  Object.assign(out,rest);const t=clamp(progress,0,1),entry=ramp(t,0,.16),kneel=ramp(t,.02,.34),stand=recoverySample(t)[0],mount=ramp(t,.74,1);
  if(t===0){out.crashRecovery=0;return;}
  const side=rest.crashSide||1;
  out.crashAxial=(rest.crashAxial||0)*(1-kneel);
  out.crashRecovery=t;out.crashRoll=rest.crashRoll*(1-kneel);out.crashTumble=rest.crashTumble*(1-kneel)+.32*kneel*(1-stand);
  // Keep the pelvis near its resting height until the support hand is loaded.
  // Raising to a shallow squat here forced the IK fit to drop it a second time.
  out.crashDrop=(rest.crashDrop*(1-kneel)+1.02*kneel)*(1-stand);
  out.crashLegTuck=rest.crashLegTuck*(1-entry)+(1-stand)*.82*entry;out.crashRelease=mounted?1-mount:1;
  out.crashReach=.45*kneel*(1-stand);out.crashAbsorb=0;out.crashCurl=.40*(1-stand);out.crashHeadTuck=.45*(1-stand);
  out.crashSettle=1-stand;out.crashBrace=1-stand;out.crashContact=1-stand;out.crashBlend=1-mount;
  // Hinge over the planted boot/palm before straightening the hips. An upright
  // chest here puts the ground beyond arm reach and looks like a levitating squat.
  const push=ramp(t,.015,.27);
  out.bodyPitch=.10+(1-stand)*1.12*push;
  out.bodyDrop=.08+.09*(1-stand);out.bodyTwist=side*.12*(1-stand);
  out.crashImpactPulse=0;out.wheelCrashPop=0;
  for(const key of ['crashReach','crashAbsorb','crashCurl','crashHeadTuck','crashSettle','crashBrace','crashContact','crashBlend','bodyPitch','bodyDrop','bodyTwist'] as const)out[key]=rest[key]+(out[key]-rest[key])*entry;
  if(mounted){
    // Lean over the planted boot, unload the handle at the second step and
    // damp the small lateral correction as the two pedals take the weight.
    const load=ramp(t,.33,.50)*(1-ramp(t,.68,.87));
    const balance=ramp(t,.72,.84)*(1-ramp(t,.84,1));
    out.bodyPitch+=.13*load+.055*balance;
    out.bodyChestRoll+=side*(.09*load-.065*balance);
    out.bodyLateral+=side*(-.045*load+.055*balance);
    const lift=recoveryWheel(t).lift;out.crashForward=rest.crashForward*(1-mount);out.crashLateral=rest.crashLateral*(1-mount);out.wheelCrashForward=rest.wheelCrashForward*(1-lift);out.wheelCrashLateral=rest.wheelCrashLateral*(1-lift);out.wheelCrashLean=rest.wheelCrashLean*(1-lift);out.wheelCrashSpin=rest.wheelCrashSpin*(1-lift);}
}
