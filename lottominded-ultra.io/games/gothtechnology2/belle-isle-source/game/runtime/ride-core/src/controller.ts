import {planFallReturn,stepFallReturn} from './fallReturn.ts';
import {mountedClearance} from './mountedClearance.ts';
import {interpolateFoot,footFields,footState,stepOnFoot,knockOffOnFoot} from './onFoot.ts';
import {FallMotion,getUpPose} from './fallMotion.ts';
import {RideFeedback} from './rideFeedback.ts';
import {SpecialMoves} from './specialMoves.ts';
import {BalanceEngine} from './balanceEngine.ts';
import {NaturalMotionEngine} from './naturalMotion.ts';
import {createGroundSample} from './terrain.ts';
import type {TerrainSampler,Vec3} from './terrain.ts';
import {RIDE_TUNING as tune,clamp,damp,angle,spring,advanceSpring,advanceDrive} from './rideDynamics.ts';
import type {RideTuning} from './rideDynamics.ts';

export const NEUTRAL_ACTIONS={throttle:0,steer:0,crouch:false,hop:false,hopHeld:false,reset:false,trick:0};
export type RideActions=typeof NEUTRAL_ACTIONS & {eyeControl?:boolean;facingYaw?:number;dismount?:boolean;instantDismount?:boolean;recover?:boolean;run?:boolean;prone?:boolean;lean?:number;mountBlocked?:boolean;interruptMount?:boolean;evade?:number;evadeSpeed?:number;evadeProgress?:number;vault?:boolean;quickMount?:boolean;stableAI?:boolean};
export function createPose(){return {
  ...footFields(),
  stopFoot:0,stopFootX:0,stopFootY:0,stopFootZ:0,warningLevel:0,beepPulse:0,scrape:0,scrapeSide:0,scrapeX:0,scrapeY:0,scrapeZ:0,scrapeHard:0,
  trickFoot:0,x:0,y:0,z:0,headingY:0,speed:0,wheelSpin:0,groundPitch:0,groundRoll:0,
  rollAngle:0,riderRoll:0,riderPitch:0,wheelPitch:0,suspensionOffset:0,
  crouch:0,tuck:0,attack:0,carveStance:0,technicalTurn:0,riderTurnTwist:0,riderLookYaw:0,
  reverseBlend:0,restFactor:0,airBlend:0,airHeight:0,wobble:0,wobbleSway:0,wobbleFight:0,wobbleYaw:0,wobbleRoll:0,
  crashKind:0,crashTime:0,crashContact:0,crashReach:0,crashAbsorb:0,crashCurl:0,crashHeadTuck:0,crashStagger:0,crashSide:0,crashDirection:0,crashRecovery:0,crashMotion:0,crashBrace:0,crashRelease:0,crashSettle:0,crashLegTuck:0,crashImpactPulse:0,wheelCrashForward:0,wheelCrashLateral:0,crashBlend:0,crashLateral:0,crashDrop:0,crashForward:0,crashTumble:0,crashRoll:0,crashAxial:0,
  wheelCrashPop:0,wheelCrashSpin:0,wheelCrashLean:0,
  velocityX:0,velocityZ:0,yawRate:0,turnIntent:0,brakeAmount:0,landingCompression:0,
  takeoffExtension:0,landingAnticipation:0,bodyBob:0,motorLoad:0,tiltback:0,slipAngle:0,rollVelocity:0,
  weightShift:0,lateralAcceleration:0,tractionUsage:0,driveIntent:0,hipSway:0,balanceReach:0,
  naturalMotion:0,terrainBend:0,hopPreload:0,bodyDrop:.08,bodyShift:0,bodyPitch:.10,bodyLateral:0,bodyHipTilt:0,
  bodyChestRoll:0,bodyHeadRoll:0,bodyTwist:0,bodyLook:0,
  bodyHipYaw:0,armBank:0,armSwing:0,shoulderL:0,shoulderR:0,
  handLX:0,handLY:0,handLZ:0,handRX:0,handRY:0,handRZ:0,wristL:0,wristR:0,
};}
export type RidePose=ReturnType<typeof createPose>;
/** Host-owned, already swept on-foot displacement. Never deserialize this from
 * a player command; external locomotion must retain its own collision authority. */
export type OnFootLocomotion={x:number;y:number;z:number;headingY:number;speed:number;velocityX:number;velocityZ:number;seconds:number;grounded:boolean};
export function copyPose(from:RidePose,to:RidePose){Object.assign(to,from);}
export function lerpPose(a:RidePose,b:RidePose,t:number,out:RidePose){const f=clamp(t,0,1);for(const key of Object.keys(a) as (keyof RidePose)[])out[key]=a[key]+(b[key]-a[key])*f;interpolateFoot(a,b,f,out);out.crashKind=b.crashKind;}
type Spawn={position:Vec3;headingY:number};

/** Original Motion 4: jerk-limited motor, bank-led steering and articulated body at 120 Hz. */
export class RideController {
  private walking=footState();
  /** Selected-profile governor, opt-in for combat. Normal modes keep existing motor drag. */
  regulatedSpeed=false;
  combatOnFoot=false;
  private tuning:RideTuning=tune;
  terrain:TerrainSampler;
  wheelScale=.86;
  private pose=createPose();private ground=createGroundSample();private ahead=createGroundSample();
  private spawn:Spawn={position:{x:0,y:0,z:0},headingY:Math.PI};private safe:Spawn=this.spawn;
  private velocityY=0;private vx=0;private vz=0;private acceleration=0;
  private motor=0;private driveResponse=spring();private charge=0;private brakeLatch=false;private reverseReady=false;
  private balance=new BalanceEngine();private pitch=spring();private suspension=spring();private hip=spring();private arms=spring();
  private naturalMotion=new NaturalMotionEngine();
  private feedback=new RideFeedback();
  private stoppedFor=0;
  readonly tricks=new SpecialMoves();
  private grounded=true;private groundAge=0;private hopQueue=0;private hopDown=false;
  private hopWindup=0;private pendingCharge=0;
  private returnPlan:ReturnType<typeof planFallReturn>;
  private combatFallAge=-1;private recoveryAge=-1;private recoveryRest:RidePose|undefined;private crashAge=0;private fallMotion:FallMotion|undefined;private flightYaw=0;private distance=0;private idlePhase=0;
  private counts={hops:0,landings:0,crashes:0,spins:0};
  crashed=false;crashCause='';groundClearance=0;touchedDown=false;
  lastLandingImpact=0;lastLandingQuality='clean';lastHopCharge=0;
  constructor(terrain:TerrainSampler,options?:{spawn?:Spawn;tuning?:Partial<RideTuning>}){this.terrain=terrain;this.tuning={...tune,...options?.tuning};this.reset(options?.spawn);}
  setHandling(profile:Partial<RideTuning>){Object.assign(this.tuning,profile);}
  private clearDrive(){this.motor=0;this.driveResponse.value=this.driveResponse.velocity=0;}
  /** Forget held commands on pause/focus loss; physical momentum settles normally. */
  clearControlResponse(){this.clearDrive();this.balance.clearInput();}
  /** Full deterministic state, including nested spring, motor, fall and trick state.
   * Transport this only from an authority; it is never accepted as player input. */
  captureState(){
    const copy=(v:any):any=>v===undefined?{__undefined:true}:v instanceof Map?{__map:[...v.entries()].map(([k,x])=>[k,copy(x)])}:Array.isArray(v)?v.map(copy):typeof v==='object'&&v!==null?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,copy(x)])):v;
    return {version:1,fields:Object.fromEntries(Object.entries(this).filter(([k])=>k!=='terrain').map(([k,v])=>[k,copy(v)]))};
  }
  restoreState(state:ReturnType<RideController['captureState']>){
    if(state.version!==1)throw new Error('Incompatible controller state');
    const fields=state.fields as Record<string,any>;
    if(fields.fallMotion?.initial)this.fallMotion=new FallMotion(fields.fallMotion.initial,fields.crashCause);
    const decode=(v:any):any=>v&&typeof v==='object'?v.__undefined===true?undefined:v.__map?new Map(v.__map.map(([k,x]:[string,unknown])=>[k,decode(x)])):Array.isArray(v)?v.map(decode):Object.fromEntries(Object.entries(v).map(([k,x])=>[k,decode(x)])):v;
    const restore=(target:any,source:any)=>{for(const [k,v] of Object.entries(source)){const current=target[k];if(v&&typeof v==='object'&&!(v as any).__undefined&&!(v as any).__map&&current&&typeof current==='object'&&Object.getPrototypeOf(current)!==Object.prototype){restore(current,v);}else target[k]=decode(v);}};
    restore(this,fields);
    if(!Object.hasOwn(fields,'returnPlan'))this.returnPlan=undefined;
    this.pose.crashAxial??=0;this.pose.parkLean??=0;this.pose.parkSpin??=0;
    // Older authoritative snapshots have motor acceleration but no response spring.
    if(!fields.driveResponse)this.driveResponse={value:this.motor,velocity:0};
    // Keep prediction compatible with a still-running pre-MSJ authority. This
    // is derived only from trusted snapshots, never from player commands.
    if(fields.walking)this.walking.legacyLocomotion=fields.walking.legacyLocomotion??!Object.hasOwn(fields.walking,'msjVelocityX');
  }
  reset(spawn:Spawn=this.spawn,onFoot=false){
    this.walking=footState();
    this.spawn={position:{...spawn.position},headingY:spawn.headingY};this.safe=this.spawn;
    this.pose=createPose();Object.assign(this.pose,this.spawn.position,{headingY:spawn.headingY});
    this.pose.y=this.terrain.sampleGround(this.pose.x,this.pose.z,this.ground,this.pose.y).height;
    if(onFoot){
      this.walking.mode=2;
      const p=this.pose;
      Object.assign(p,{footMode:2,footBlend:1,parkX:p.x,parkY:p.y,parkZ:p.z,parkHeading:p.headingY});
    }
    this.velocityY=this.vx=this.vz=this.acceleration=this.charge=this.motor=this.crashAge=this.distance=this.idlePhase=0;
    this.driveResponse=spring();
    this.balance=new BalanceEngine(this.tuning);this.pitch=spring();this.suspension=spring();this.hip=spring();this.arms=spring();
    this.naturalMotion=new NaturalMotionEngine();this.feedback=new RideFeedback();this.tricks.reset();
    this.stoppedFor=0;
    this.hopWindup=this.pendingCharge=0;this.returnPlan=undefined;this.fallMotion=undefined;this.combatFallAge=-1;this.recoveryAge=-1;this.recoveryRest=undefined;
    this.counts={hops:0,landings:0,crashes:0,spins:0};this.grounded=true;this.crashed=false;this.crashCause='';
    this.groundClearance=0;this.touchedDown=false;this.groundAge=0;this.hopQueue=0;this.hopDown=false;
    this.brakeLatch=false;this.reverseReady=false;this.lastLandingImpact=0;this.lastHopCharge=0;this.lastLandingQuality='clean';
  }
  private fall(reason:string,impact?:{speed:number;vx:number;vz:number}){if(this.crashed||this.combatFallAge>=0)return;this.clearControlResponse();if(this.combatOnFoot){this.fallMotion=new FallMotion(this.pose,reason,.255,impact);this.combatFallAge=0;knockOffOnFoot(this.walking,this.pose);this.walking.carryX=this.walking.carryZ=0;this.crashCause=reason;this.counts.crashes++;this.charge=this.hopQueue=0;return;}this.crashed=true;this.crashCause=reason;this.counts.crashes++;this.crashAge=0;this.fallMotion=new FallMotion(this.pose,reason,.255,impact);this.charge=this.hopQueue=0;}
  /** Host-selected contact; clients never submit a victim, pose or knock-off. */
  knockOff(reason='dog power-up',impact?:{speed:number;vx:number;vz:number}){if(this.combatFallAge>=0)return false;if(this.combatOnFoot&&this.pose.footMode){knockOffOnFoot(this.walking,this.pose);return true;}if(!this.pose.footMode&&!this.crashed){this.fall(reason,impact);return true;}return false;}
  /** Combat knock-offs share the full fall, then recover beside the parked wheel.
   * The authoritative actor follows the swept body, rather than standing at the wheel. */
  private stepCombatFall(dt:number,input:RideActions){
    const p=this.pose,f=this.fallMotion!,i=f.initial;this.combatFallAge+=dt;
    const down=f.settleTime/1.65,age=this.combatFallAge;
    if(age<=down){
      f.sample(age*1.65,p);
      const distance=Math.hypot(p.crashLateral,p.crashForward),scale=distance>1.05?1.05/distance:1;
      const dx=(p.crashLateral*Math.cos(i.headingY)+p.crashForward*Math.sin(i.headingY))*scale,dz=(-p.crashLateral*Math.sin(i.headingY)+p.crashForward*Math.cos(i.headingY))*scale,length=Math.hypot(dx,dz);
      const hit=length>.001?this.terrain.raycastObstacle({x:i.x,y:i.y+.55,z:i.z},{x:dx/length,y:0,z:dz/length},length+.3,.27):null;
      const clear=hit===null?1:clamp((hit-.3)/Math.max(.001,length),0,1);p.x=i.x+dx*clear;p.z=i.z+dz*clear;
      p.crashLateral=p.crashForward=0;this.recoveryRest={...p};
    }else getUpPose(this.recoveryRest!,clamp((age-down)/.9,0,1),p,false);
    p.footMode=2;p.footBlend=1;p.footStagger=1;this.walking.stagger=.8;
    p.y=this.terrain.sampleGround(p.x,p.z,this.ground,p.y).height;p.airHeight=p.airBlend=p.speed=p.velocityX=p.velocityZ=0;
    p.headingY=i.headingY;p.parkX=i.x;p.parkY=i.y-i.airHeight;p.parkZ=i.z;p.parkHeading=i.headingY;
    const dx=p.parkX-p.x,dz=p.parkZ-p.z;p.wheelCrashLateral=dx*Math.cos(p.headingY)-dz*Math.sin(p.headingY);p.wheelCrashForward=dx*Math.sin(p.headingY)+dz*Math.cos(p.headingY);
    if(input.recover)this.walking.recoverFor=2;
    this.vx=this.vz=this.velocityY=this.acceleration=0;this.clearControlResponse();this.grounded=true;this.tricks.cancel();
    if(age>=down+.9){for(const key of Object.keys(p) as (keyof RidePose)[])if(key.startsWith('crash')||key.startsWith('wheelCrash'))p[key]=0;this.walking.stagger=p.footStagger=0;this.combatFallAge=-1;this.fallMotion=undefined;this.recoveryRest=undefined;}
  }
  /** Host-validated clear ground for the next recovery; ordinary reset keeps its original spawn. */
  placeWheel(spawn:Spawn){
    const p=this.pose,{x,y,z}=spawn.position;
    if(this.walking.mode!==2||this.crashed||p.airHeight>.04||![x,y,z,spawn.headingY].every(Number.isFinite)
      ||Math.hypot(p.x-x,p.z-z)>1.3||Math.abs(p.y-y)>.3)return false;
    Object.assign(p,{parkX:x,parkY:y,parkZ:z,parkHeading:spawn.headingY,parkLean:0,parkSpin:0});
    return true;
  }
  setRecoveryPoint(spawn:Spawn){this.safe={position:{...spawn.position},headingY:spawn.headingY};}
  /** Additive water/terrain locomotion handoff. The parked wheel, saved recovery
   * point, progression counters and mounted controller remain authoritative. */
  acceptOnFootLocomotion(next:OnFootLocomotion){
    const p=this.pose;
    if(this.walking.mode!==2||p.footMode!==2||p.footBlend<.99||this.crashed||this.combatFallAge>=0||this.recoveryAge>=0)return false;
    if(![next.x,next.y,next.z,next.headingY,next.speed,next.velocityX,next.velocityZ,next.seconds].every(Number.isFinite)||typeof next.grounded!=='boolean'||next.seconds<=0||next.seconds>.1)return false;
    if(Math.max(Math.abs(next.x),Math.abs(next.z))>100000||Math.abs(next.y)>2000||Math.abs(next.headingY)>Math.PI*1e4||Math.abs(next.speed)>8||Math.hypot(next.velocityX,next.velocityZ)>8)return false;
    if(Math.hypot(next.x-p.x,next.z-p.z)>8*next.seconds+.002||Math.abs(next.y-p.y)>5*next.seconds+.002)return false;
    const distance=Math.hypot(next.x-p.x,next.z-p.z);
    Object.assign(p,{x:next.x,y:next.y,z:next.z,headingY:angle(next.headingY),speed:next.speed,velocityX:next.velocityX,velocityZ:next.velocityZ,airHeight:0,airBlend:0,footJump:0,footCrouch:0,footProne:0,footVault:0,footLean:0,rollAngle:0,groundPitch:0,groundRoll:0,stopFoot:0});
    Object.assign(this.walking,{mode:2,vy:0,carryX:0,carryZ:0,turn:0,vaultAge:-1,msjInputX:next.velocityX,msjInputZ:next.velocityZ,msjVelocityX:next.velocityX,msjVelocityZ:next.velocityZ});
    this.walking.time+=next.seconds;this.walking.phase+=distance/1.8;p.footTime=this.walking.time;p.footCycle=this.walking.phase;p.footPhase=this.walking.phase%1;
    this.vx=next.velocityX;this.vz=next.velocityZ;this.velocityY=this.acceleration=0;this.grounded=next.grounded;this.touchedDown=false;this.clearControlResponse();
    return true;
  }
  private finishRecovery(){
    const counts={...this.counts},distance=this.distance,origin=this.spawn;
    let destination=this.safe;
    if(this.returnPlan&&this.recoveryRest){
      const {parkX:x,parkY:y,parkZ:z}=this.returnPlan,rest=this.recoveryRest;
      const headingY=rest.headingY,position={x,y,z};
      const ground=this.terrain.sampleGround(x,z,this.ground,y);
      // Respect an explicit rescue relocation. On clear land stay with the
      // wheel instead of snapping back to the start of the slide.
      const local=Math.hypot(this.safe.position.x-rest.x,this.safe.position.z-rest.z)<.1;
      if(local&&!ground.offCourse&&ground.normal.y>=.88&&Math.abs(ground.height-y)<.1&&
         mountedClearance(this.terrain,position,{x:Math.sin(headingY),y:0,z:Math.cos(headingY)},3,.35)===null&&
         [0,Math.PI/2,Math.PI,-Math.PI/2].every(a=>this.terrain.raycastObstacle({x,y:y+1,z},{x:Math.sin(a),y:0,z:Math.cos(a)},.7,.28)===null))
        destination={position,headingY};
    }
    this.reset(destination);this.spawn=origin;this.counts=counts;this.distance=distance;
  }
  private recover(){if(this.recoveryAge>=0)return;if(this.crashed){this.recoveryRest={...this.pose};this.returnPlan=planFallReturn(this.recoveryRest,this.terrain);this.recoveryAge=0;}else this.finishRecovery();}
  step(dt:number,input:RideActions){
    const tune=this.tuning;
    if(!Number.isFinite(dt)||dt<=0)return;dt=Math.min(dt,1/30);this.touchedDown=false;
    if(this.combatFallAge>=0){this.stepCombatFall(dt,input);return;}
    if(input.reset&&this.recoveryAge<0&&!(this.combatOnFoot&&this.pose.footMode)){this.walking=footState();this.pose.footMode=this.pose.footBlend=0;this.recover();return;}const p=this.pose;
    if(stepOnFoot(this.walking,p,this.terrain,dt,{...input,movingDismount:this.combatOnFoot},this.crashed)){
      this.vx=this.vz=this.velocityY=this.acceleration=0;this.clearControlResponse();this.tricks.cancel();this.grounded=p.airHeight<.01;return;
    }
    if(this.recoveryAge>=0){
      this.recoveryAge+=dt;
      if(this.returnPlan){
        const result=stepFallReturn(this.returnPlan,this.recoveryRest!,this.recoveryAge,p,this.terrain,this.ground);
        if(result==='blocked')this.returnPlan=undefined;
        if(result!=='moving')this.finishRecovery();
      }else{
        const rest=this.recoveryRest!;
        // With no clear route to a distant wheel, rise in place for rescue.
        const nearby=Math.hypot(rest.crashForward-rest.wheelCrashForward,rest.crashLateral-rest.wheelCrashLateral)<1.1;
        getUpPose(rest,this.recoveryAge/1.8,p,nearby);p.speed=0;
        if(this.recoveryAge>=1.8)this.finishRecovery();
      }
      return;
    }
    const special=this.tricks.beginStep(input.trick||0,this.grounded,this.crashed,p.speed,p.rollAngle,input.steer,dt);
    input={...input,crouch:input.crouch||special.crouch,hop:this.tricks.active?special.hop:input.hop,hopHeld:this.tricks.active?false:input.hopHeld};
    if(this.tricks.active&&this.tricks.phase!=='glide'&&this.tricks.phase!=='settle')input={...input,steer:0};
    if(this.tricks.targetSpeed!==null){
      const target=this.tricks.targetSpeed;
      // Release the normal brake latch before reversing in the pendulum; no position teleport.
      if(Math.abs(p.speed)<.08){this.reverseReady=true;this.brakeLatch=false;}
      input={...input,throttle:clamp((target-p.speed)*1.8,-.5,.5),steer:0};
    }
    if(this.crashed){
      this.clearControlResponse();
      p.stopFoot=p.scrape=p.beepPulse=p.warningLevel=0;
      this.crashAge+=dt;this.fallMotion!.sample(this.crashAge,p);p.speed=damp(p.speed,0,5,dt);
      const floor=this.terrain.sampleGround(p.x,p.z,this.ground,p.y).height;
      if(p.y>floor){this.velocityY-=tune.gravity*dt;p.y=Math.max(floor,p.y+this.velocityY*dt);}else p.y=floor;
      this.grounded=p.y<=floor+.001;this.groundClearance=p.airHeight=Math.max(0,p.y-floor);
      // Sweep the body and wheel drift independently; a fall must not teleport through a wall.
      const sweep=(lateral:number,forward:number,body:boolean)=>{
        const x=lateral*Math.cos(p.headingY)+forward*Math.sin(p.headingY),z=-lateral*Math.sin(p.headingY)+forward*Math.cos(p.headingY),length=Math.hypot(x,z);
        if(length<.001)return 1;
        // Terrain returns metres along a unit ray. Overlap the upright and
        // tucked volumes so a rail cannot slip between the two postures.
        const direction={x:x/length,y:0,z:z/length};
        const radius=body?.32+.13*p.crashRelease:.25;
        const fall=this.fallMotion!,key=body?'bodyLimit':'wheelLimit';
        let clear=Math.min(length,fall[key]??length);
        const check=(height:number)=>{
          const hit=this.terrain.raycastObstacle({x:p.x,y:p.y+height,z:p.z},direction,clear+radius,radius);
          if(hit!==null&&hit-radius<clear)fall[key]=clear=clamp(hit-radius,0,clear);
        };
        if(body){
          const rise=1-p.crashContact;
          check(.48+.13*rise);
          if(rise>.05&&clear>0)check(.48+.62*rise);
          if(rise>.05&&clear>0)check(.48+1.13*rise);
        }else check(.55);
        return clear/length;
      };
      const bodySweep=sweep(p.crashLateral,p.crashForward,true),wheelSweep=sweep(p.wheelCrashLateral,p.wheelCrashForward,false);
      p.crashLateral*=bodySweep;p.crashForward*=bodySweep;p.wheelCrashLateral*=wheelSweep;p.wheelCrashForward*=wheelSweep;
      return;
    }
    const throttle=Number.isFinite(input.throttle)?clamp(input.throttle,-1,1):0,steer=Number.isFinite(input.steer)?clamp(input.steer,-1,1):0;
    this.terrain.sampleGround(p.x,p.z,this.ground,p.y);
    const rough=['grass','gravel','sand','dirt'].includes(this.ground.surface),ice=this.ground.surface==='ice';
    const groundedBefore=this.grounded,oldX=p.x,oldY=p.y,oldZ=p.z,speedBefore=p.speed,absSpeed=Math.abs(p.speed);
    const resting=this.grounded&&absSpeed<.12&&Math.abs(steer)<.12&&!input.crouch&&!input.hop&&!input.hopHeld&&!this.tricks.active&&(Math.abs(throttle)<.05||(throttle<0&&this.brakeLatch));
    this.stoppedFor=resting?this.stoppedFor+dt:0;
    const plantX=p.x+Math.cos(p.headingY)*.39+Math.sin(p.headingY)*.035,plantZ=p.z-Math.sin(p.headingY)*.39+Math.cos(p.headingY)*.035;
    this.terrain.sampleGround(plantX,plantZ,this.ahead,p.y);
    const safePlant=Math.abs(this.ahead.height-this.ground.height)<.08&&!this.ahead.offCourse;
    // Progress in step time, then ease both contacts. An exponential
    // release lifted the hip by a third of the step in the first 60 Hz frame.
    const planting=this.stoppedFor>.45&&safePlant;
    const phase=.5-Math.sin(Math.asin(clamp(1-2*p.stopFoot,-1,1))/3);
    const step=clamp(phase+(planting?dt/.38:-dt/.245),0,1);
    p.stopFoot=step*step*(3-2*step);
    p.stopFootX=plantX;p.stopFootY=this.ahead.height;p.stopFootZ=plantZ;
    if(absSpeed<.08&&throttle>=-.05){this.reverseReady=true;this.brakeLatch=false;}
    let requested=0;
    if(throttle<-.05){
      if(p.speed>.04){requested=throttle*tune.brakeAcceleration;this.brakeLatch=true;this.reverseReady=false;}
      else if(this.reverseReady&&!this.brakeLatch)requested=throttle*3.4;
    }else if(throttle>.05){requested=throttle*(p.speed<0?tune.brakeAcceleration:tune.driveAcceleration);this.brakeLatch=false;}
    const braking=(requested*p.speed<-.02)||this.brakeLatch;
    this.motor=advanceDrive(this.driveResponse,requested,braking,dt,tune);p.brakeAmount=damp(p.brakeAmount,braking?Math.abs(throttle):0,12,dt);
    // Hold a stationary wheel against the hill while both boots stay on the pedals.
    if(resting)this.clearDrive();
    p.tiltback=damp(p.tiltback,clamp((absSpeed-18.5)/3,0,1),4,dt);
    const powerTaper=clamp((tune.maxSpeed-absSpeed)/6.5,0,1),force=this.motor*(braking||p.speed<0?1:powerTaper);
    const drag=p.speed*(rough?.5:.055)+p.speed*absSpeed*(input.crouch?.004:.006);
    // Compensate level-road rolling/aero loss under positive demand. Slopes and
    // rough terrain still limit speed; throttle release and braking never add force.
    const regulation=this.regulatedSpeed&&!braking&&p.speed>=0&&!rough?drag*clamp(this.motor/tune.driveAcceleration,0,1):0;
    const hill=tune.gravity*(this.ground.normal.x*Math.sin(p.headingY)+this.ground.normal.z*Math.cos(p.headingY));
    if(this.grounded){
      let speed=p.speed+(force+regulation-drag+hill)*dt;
      if(this.brakeLatch&&speed<.04){speed=0;this.clearDrive();}
      if(!throttle&&Math.abs(speed)<.025){speed=0;this.clearDrive();}
      if(resting)speed=0;
      p.speed=clamp(speed,-tune.reverseSpeed,tune.maxSpeed);
    }
    this.acceleration=damp(this.acceleration,(p.speed-speedBefore)/dt,10,dt);
    const balance=this.balance.step(dt,{steer,speed:p.speed,grounded:this.grounded,crouch:input.crouch,eyeControl:input.eyeControl,grip:ice?.14:rough?.60:.9});
    const intent=balance.intent,moving=clamp(absSpeed/.8,0,1),technical=1-clamp((absSpeed-1.5)/3.8,0,1);
    p.yawRate=balance.yawRate;p.headingY+=p.yawRate*dt+this.tricks.airStep(dt)+this.tricks.groundYaw;
    const s=Math.sin(p.headingY),c=Math.cos(p.headingY);
    p.rollAngle=balance.bank;p.rollVelocity=balance.bankVelocity;p.weightShift=balance.weightShift;
    p.lateralAcceleration=balance.lateralAcceleration;p.tractionUsage=balance.tractionUsage;
    p.riderRoll=damp(p.riderRoll,p.rollAngle*(.78-.15*technical)+p.weightShift*2-intent*.025*moving,10,dt);
    p.turnIntent=intent;p.technicalTurn=balance.technical;
    p.driveIntent=damp(p.driveIntent,throttle,12,dt);
    // A small pelvis translation creates unequal knee flex; the arms settle later.
    // These are body reactions, never additional forces on the wheel trajectory.
    p.hipSway=advanceSpring(this.hip,this.grounded?clamp(p.rollAngle*.055+p.rollVelocity*.016,-.065,.065):0,10,dt);
    p.balanceReach=advanceSpring(this.arms,clamp(Math.abs(p.rollVelocity)*.13+Math.abs(this.acceleration)*.018+p.landingCompression*.2,0,.42),8,dt);
    if(this.grounded){
      const grip=ice?1.5:rough?9:24,a=1-Math.exp(-grip*dt);
      this.vx+=(s*p.speed-this.vx)*a;this.vz+=(c*p.speed-this.vz)*a;
      if(!p.speed){this.vx=this.vz=0;}
    }
    // Air steering changes body orientation but never redirects the flight trajectory.
    p.velocityX=this.vx;p.velocityZ=this.vz;p.slipAngle=absSpeed>.2?angle(Math.atan2(this.vx,this.vz)-p.headingY-(p.speed<0?Math.PI:0)):0;
    this.groundAge=this.grounded?0:this.groundAge+dt;
    // Track the launch request independently of the held charge button. A release
    // request must still launch after touch/gamepad/XR has held hopHeld for a charge.
    const hopPressed=input.hop&&!this.hopDown;this.hopDown=input.hop;
    this.hopQueue=hopPressed?tune.hopBuffer:Math.max(0,this.hopQueue-dt);
    this.charge=input.crouch?clamp(this.charge+dt*1.25,0,1):Math.max(0,this.charge-dt*2.8);
    let launch=false;
    if(this.hopQueue>0&&!this.hopWindup&&(this.grounded||this.groundAge<tune.coyoteTime)){
      this.pendingCharge=this.charge;this.hopQueue=0;
      if(this.grounded)this.hopWindup=.083;else launch=true;
    }
    if(this.hopWindup>0){this.hopWindup=Math.max(0,this.hopWindup-dt);p.hopPreload=Math.sin(Math.PI*(1-this.hopWindup/.083));if(!this.hopWindup)launch=true;}
    else p.hopPreload=0;
    if(launch){
      p.stopFoot=0;
      this.lastHopCharge=this.pendingCharge;this.velocityY=tune.hopSpeed+this.pendingCharge*tune.chargedHopSpeed+Math.max(0,this.velocityY)*.35;
      this.grounded=false;this.groundAge=1;this.flightYaw=p.headingY;this.charge=this.hopQueue=0;this.counts.hops++;p.takeoffExtension=1;this.tricks.launch(this.velocityY);
    }
    const dx=this.vx*dt,dz=this.vz*dt,travel=Math.hypot(dx,dz);
    // Keep an ordinary curb plus this tick's downhill grade in ground contact.
    // Cap the slope allowance so a curb's steep edge cannot conceal a real ledge.
    const curbDropAllowance=.28+clamp((this.ground.normal.x*dx+this.ground.normal.z*dz)/Math.max(.5,this.ground.normal.y),0,Math.min(.12,travel*.5));
    if(travel>1e-8){
      const hit=mountedClearance(this.terrain,p,{x:dx,y:0,z:dz},travel+.32,.28,p.crouch);
      if(hit!==null){this.tricks.cancel();const clear=clamp(hit-.33,0,travel);p.x+=dx*clear/travel;p.z+=dz*clear/travel;
        // Small knocks stop the wheel. A free tangential axis lets a glancing
        // contact scrub speed along the obstacle instead of throwing the rider.
        const remaining=1-clear/travel,ox=dx*remaining,oz=dz*remaining;
        const freeX=Math.abs(ox)>1e-5&&mountedClearance(this.terrain,p,{x:ox,y:0,z:0},Math.abs(ox)+.34,.28,p.crouch)===null;
        const freeZ=Math.abs(oz)>1e-5&&mountedClearance(this.terrain,p,{x:0,y:0,z:oz},Math.abs(oz)+.34,.28,p.crouch)===null;
        const slideX=freeX&&(!freeZ||Math.abs(ox)>Math.abs(oz)),slideZ=freeZ&&!slideX;
        const normalSpeed=slideX?Math.abs(this.vz):slideZ?Math.abs(this.vx):Math.hypot(this.vx,this.vz);
        // AI stops/slides at scenery. Only host-confirmed combat or player
        // contact knocks it off; the player's normal crash rules are unchanged.
        if(!input.stableAI&&normalSpeed>4.2)this.fall('collision');
        else if(slideX||slideZ){if(slideX){p.x+=ox*.75;this.vx*=.75;this.vz=0;}else{p.z+=oz*.75;this.vz*=.75;this.vx=0;}p.speed=this.vx*Math.sin(p.headingY)+this.vz*Math.cos(p.headingY);this.clearDrive();}
        else{
          // A downhill creep into a wall can be smaller than one motor-ramp
          // step. Keep opposing torque so reverse can overcome that grade;
          // force into the wall still stops, and contact never moves the body.
          if(this.motor*p.speed>=0)this.clearDrive();
          p.speed=this.vx=this.vz=0;
        }}
      else{p.x+=dx;p.z+=dz;}
    }
    this.terrain.sampleGround(p.x,p.z,this.ground,p.y);const floor=this.ground.height;
    if(this.grounded){
      // Hops have already released contact. Only substantial drops start a fall.
      if(oldY-floor>curbDropAllowance&&Math.abs(p.speed)>2){this.grounded=false;this.groundAge=0;this.flightYaw=p.headingY;this.velocityY=Math.max(0,this.velocityY);}
      else{
        p.y=floor;
        // Step height / dt turns a small curb into a huge launch impulse.
        // Ground normals retain ramp momentum without that artificial kick.
        const gradeVelocity=-(this.ground.normal.x*this.vx+this.ground.normal.z*this.vz)/Math.max(.5,this.ground.normal.y);
        this.velocityY=damp(this.velocityY,clamp(gradeVelocity,-Math.abs(p.speed),Math.abs(p.speed)),18,dt);
      }
    }
    if(!this.grounded){
      this.velocityY-=tune.gravity*dt;p.y+=this.velocityY*dt;
      if(p.y<=floor&&this.velocityY<=0){
        this.lastLandingImpact=Math.abs(this.velocityY);p.y=floor;this.grounded=true;this.velocityY=0;this.touchedDown=true;this.counts.landings++;
        this.counts.spins+=Math.floor((Math.abs(p.headingY-this.flightYaw)+.15)/(Math.PI*2));
        const momentum=Math.hypot(this.vx,this.vz),alignment=momentum>.1?Math.cos(Math.atan2(this.vx,this.vz)-p.headingY):1;
        p.speed=momentum*(alignment<0?-1:1)*(.9+.1*Math.abs(alignment));p.landingCompression=clamp(this.lastLandingImpact/6,0,1);this.suspension.velocity-=this.lastLandingImpact*.26;
        this.lastLandingQuality=this.lastLandingImpact>tune.crashImpact?'crash':this.lastLandingImpact>6.5?'heavy':this.lastHopCharge>.45?'charged':'clean';
        if(!input.stableAI&&this.lastLandingImpact>tune.crashImpact)this.fall('hard landing');
        else if(!input.stableAI&&momentum*Math.sqrt(Math.max(0,1-alignment*alignment))>5.5){this.lastLandingQuality='crash';this.fall('sideways landing');}
        this.tricks.land(this.lastLandingQuality);
      }
    }
    this.groundClearance=Math.max(0,p.y-floor);p.airHeight=this.groundClearance;p.airBlend=damp(p.airBlend,this.grounded?0:1,14,dt);
    const timeToLand=this.velocityY<-.1?this.groundClearance/-this.velocityY:1;
    p.landingAnticipation=damp(p.landingAnticipation,!this.grounded?clamp(1-timeToLand/.22,0,1):0,16,dt);
    p.takeoffExtension=damp(p.takeoffExtension,0,9,dt);p.landingCompression=damp(p.landingCompression,0,5.5,dt);
    const crouchTarget=input.crouch?1:p.hopPreload*.5;p.crouch=damp(p.crouch,crouchTarget,12,dt);p.tuck=damp(p.tuck,this.grounded?crouchTarget:Math.max(crouchTarget*.65,.32)*(1-p.landingAnticipation),10,dt);
    const bump=rough&&this.grounded?Math.sin(this.distance*5.5)*Math.min(.014,absSpeed*.0014):0;
    this.idlePhase+=dt;
    const breath=this.grounded?Math.sin(this.idlePhase*1.85)*.005*p.restFactor*(1-p.crouch):0;
    // Pedal chassis loads before takeoff and extends as the tyre leaves the floor.
    // The same travel feeds the rider and pedal IK, keeping the boots attached.
    const suspensionTarget=-p.crouch*.018-p.hopPreload*.014-p.landingCompression*.04+p.takeoffExtension*.012+bump;
    p.suspensionOffset=clamp(advanceSpring(this.suspension,suspensionTarget,19,dt),-.10,.025);p.bodyBob=damp(p.bodyBob,bump*.65+breath,8,dt);
    const pitchTarget=clamp(this.acceleration*.065+clamp(p.speed/22,0,1)*.09-p.tiltback*.14,-.54,.44);
    p.riderPitch=advanceSpring(this.pitch,this.grounded?pitchTarget:clamp(this.velocityY*.025,-.14,.14),12,dt);p.wheelPitch=damp(p.wheelPitch,this.acceleration*.006-p.tiltback*.095,14,dt);
    const contact=this.terrain.sampleGround(p.x+s*.24,p.z+c*.24,this.ahead,p.y),terrainPitch=Math.atan2(this.ground.normal.x*s+this.ground.normal.z*c,this.ground.normal.y);
    p.groundPitch=damp(p.groundPitch,this.grounded?terrainPitch:0,16,dt);p.groundRoll=damp(p.groundRoll,this.grounded?-Math.atan2(this.ground.normal.x*c-this.ground.normal.z*s,this.ground.normal.y):0,16,dt);
    if(groundedBefore&&this.grounded)this.suspension.velocity+=clamp((floor-contact.height)*.12,-.01,.01);
    // Anticipate a raised seam relative to the current grade, rather than crouching on every hill.
    const lookDistance=.65*(p.speed<0?-1:1);
    const aheadHeight=this.terrain.sampleGround(p.x+s*lookDistance,p.z+c*lookDistance,this.ahead,p.y).height;
    const expectedRise=-(this.ground.normal.x*s+this.ground.normal.z*c)/Math.max(.1,this.ground.normal.y)*lookDistance;
    p.terrainBend=damp(p.terrainBend,this.grounded?clamp((aheadHeight-floor-expectedRise)*1.2,0,.055)*moving+Math.abs(bump)*1.8:0,14,dt);
    const travelled=Math.hypot(p.x-oldX,p.z-oldZ);this.distance+=travelled;p.wheelSpin+=(this.grounded?travelled*Math.sign(p.speed):p.speed*dt)/tune.wheelRadius;
    p.attack=clamp(this.acceleration/6,0,1);p.carveStance=clamp(Math.abs(p.rollAngle)/.65,0,1);
    p.riderTurnTwist=damp(p.riderTurnTwist,-intent*(.16+.20*technical)*moving,9,dt);p.riderLookYaw=damp(p.riderLookYaw,-intent*(.36+.22*technical)*moving,12,dt);
    p.reverseBlend=damp(p.reverseBlend,p.speed<-.1?1:0,5,dt);p.restFactor=damp(p.restFactor,1-clamp(absSpeed/.8,0,1),4,dt);
    // Terrain excites the suspension; clean riding never adds an artificial steering wobble.
    p.wobble=p.wobbleSway=p.wobbleFight=p.wobbleYaw=p.wobbleRoll=0;p.motorLoad=clamp(Math.abs(this.motor)/tune.driveAcceleration,0,1);
    this.naturalMotion.step(dt,p,this.acceleration);
    if(this.crashed){this.tricks.cancel();this.tricks.award=0;}
    p.trickFoot=damp(p.trickFoot,this.tricks.foot,20,dt);p.bodyLateral-=p.trickFoot*.05;
    p.bodyTwist+=this.tricks.twist;p.bodyLook+=this.tricks.twist*.6;
    p.bodyDrop+=this.tricks.tuck;p.handLY+=this.tricks.reach;p.handRY+=this.tricks.reach;
    p.handLX+=this.tricks.reach*.5;p.handRX-=this.tricks.reach*.5;
    this.feedback.update(dt,p,this.terrain,this.grounded,this.crashed,this.wheelScale);
    if(p.scrape>0){
      const before=Math.abs(p.speed),after=Math.max(0,before-p.scrape*(p.scrapeHard?4.5:1.8)*dt),ratio=before?after/before:0;
      p.speed*=ratio;this.vx*=ratio;this.vz*=ratio;
    }
    if(this.ground.offCourse){
      if(input.stableAI){
        // Keep navigation errors inside the arena without inventing a knock-off.
        p.x=oldX;p.y=oldY;p.z=oldZ;p.speed=p.velocityX=p.velocityZ=0;this.vx=this.vz=0;this.clearDrive();
        this.terrain.sampleGround(p.x,p.z,this.ground,p.y);
      }else this.fall('trail boundary');
    }
    if(this.grounded&&!this.crashed&&Math.abs(p.rollAngle)<.12&&mountedClearance(this.terrain,p,{x:s,y:0,z:c},3,.35,p.crouch)===null)this.safe={position:{x:p.x,y:floor,z:p.z},headingY:p.headingY};
  }
  get poseValue():Readonly<RidePose>{return this.pose;}
  writePose(out:RidePose){copyPose(this.pose,out);}
  snapshot(){const p=this.pose;return {
    speed:p.speed,speedKph:p.speed*3.6,position:{x:p.x,y:p.y,z:p.z},headingY:p.headingY,riderPitch:p.riderPitch,rollAngle:p.rollAngle,grounded:this.grounded,crashed:this.crashed,
    fallPhase:this.recoveryAge>=0?'recovering':this.fallMotion?.phase??'none',crashCause:this.crashCause,powerStage:p.tiltback>.2?'tiltback':Math.abs(p.speed)>17?'speed warning':'normal',crouchCharge:this.charge,distanceTravelled:this.distance,...this.counts,
    trick:this.tricks.snapshot(),oneFootStop:p.stopFoot,pedalScrape:p.scrape,warningLevel:p.warningLevel,
    velocity:{x:this.vx,y:this.velocityY,z:this.vz},yawRate:p.yawRate,
    engine:tune.version,tractionUsage:p.tractionUsage,lateralAcceleration:p.lateralAcceleration,
    state:this.recoveryAge>=0?'recovering':this.crashed?'fallen':!this.grounded?'airborne':p.landingCompression>.15?'landing':p.brakeAmount>.15?'braking':Math.abs(p.speed)<.12?'balancing':Math.abs(p.turnIntent)>.1?'carving':p.speed<0?'reversing':'riding',
  };}
}

