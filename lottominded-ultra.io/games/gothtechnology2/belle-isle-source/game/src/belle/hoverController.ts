import {HoverTransmission} from './hoverTransmission.ts';
import {PatrolMoves} from './patrolMoves.ts';
import {JETSON_EXIT_DISTANCE,JETSON_PAD_POSITIONS,JETSON_RADIUS,JETSON_SCALE,JETSON_TOP} from './vehicles/jetsonFootprint.ts';
import {LEGACY_FLIGHT_CEILING,verticalFlight,flightDensity} from './verticalFlightController.ts';
import {THRUST_PROFILES,thrustAcceleration,groundWindScale,levelToward,thrustCameraVibration,type HoverThrustMode,type HoverThrustProfile} from './hoverThrustProfile.ts';
import {inside} from './terrain.ts';
import type {ParkTerrain} from './terrain.ts';
import {HOVER_TOP_SPEED,mphToMps,speedMph} from './speedUnits.ts';
import {WINGMAN} from './wingman.ts';
import type {CorleoAnimationState} from './vehicles/corleoState.ts';
import {advanceSpring,spring,type Spring} from '../../runtime/ride-core/src/rideDynamics.ts';
export interface HoverInput {throttle:number;steer:number;strafe?:number;lift:number;brake:boolean;boost:boolean;clutch?:number;jump?:boolean;crawl?:boolean;reducedMotion?:boolean;/** Authority-derived shared boost, normalized to [0,1]. */wingmanBoost?:number;/** Shared world-space wind acceleration, bounded internally to .8 m/s². */wind?:{x:number;z:number}}
export type FlightObstacle=(o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number,half:number)=>number|null;
export type FlightMode='classic'|'drone';
/** Neutral dead band and exponential response preserve delicate stick movement. */
export function flightAxis(value:number){const n=Number.isFinite(value)?Math.max(-1,Math.min(1,value)):0,a=Math.max(0,(Math.abs(n)-.06)/.94);return Math.sign(n)*(.35*a+.65*a*a*a);}
export interface HoverPose extends CorleoAnimationState {x:number;y:number;z:number;heading:number;speed:number;pitch:number;roll:number;lift:number;rpm:number}
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const approach=(n:number,target:number,d:number)=>n<target?Math.min(target,n+d):Math.max(target,n-d);
const smooth=(v:number)=>{const t=clamp(v,0,1);return t*t*(3-2*t);};
const clearSpring=(s:Spring)=>{s.value=s.velocity=0;};
// Gameplay tuning. Both vehicles retain their own hull, lift and gear limits.
const patrolTune={top:mphToMps(225),thrust:6.5,yaw:.36,grip:.64,brake:8};
const jetsonTune={top:mphToMps(215),thrust:5.5,yaw:.52,grip:.58,brake:6};
const jetsonHighMotor={...THRUST_PROFILES.jetson,acceleration:17,response:4.2,motorRate:12};
/** Exact critical damping, with monotone changes when a moving target reverses. */
function settle(s:Spring,target:number,frequency:number,dt:number,tolerance=.00001){
 const previous=s.value,next=advanceSpring(s,target,frequency,dt);
 s.value=clamp(next,Math.min(previous,target),Math.max(previous,target));
 if(next!==s.value)s.velocity=0;
 if(Math.abs(s.value-target)<tolerance&&Math.abs(s.velocity)<tolerance*frequency){s.value=target;s.velocity=0;}
 return s.value;
}
/** Ease drone speed while retaining the original powered acceleration limit. */
function droneVelocity(s:Spring,target:number,dt:number){
 const previous=s.value;
 settle(s,target,target===0?26:3.5,dt,.003);
 if(target!==0){s.value=approach(previous,s.value,14*dt);s.velocity=clamp(s.velocity,-14,14);}
 return s.value;
}
/** Fixed-step fan flight. World-space momentum survives heading changes. */
export class HoverController {
 mode:FlightMode='classic';readonly drive=new HoverTransmission();
 private takeoffAge=0;private droneForward=0;private droneSide=0;private vx=0;private vz=0;private yawRate=0;
 private windX=0;private windZ=0;
 private readonly steeringInput=spring();private readonly forwardInput=spring();private readonly sideInput=spring();
 private readonly droneForwardMotion=spring();private readonly droneSideMotion=spring();
 boostEnergy=1;boostActive=false;wingmanBoost=0;private boostLocked=false;private rechargeDelay=0;
 cruiseSpeed:number|null=null;
 throttleDemand=0;
 jetsonSportSteering=false;
 private raceThrustLocked=false;private thrustClock=0;
 readonly patrolMoves=new PatrolMoves();
 private patrolBike=false;
 private performanceSelected=false;
 private performanceBlend=0;
 private get performanceAllowed(){return (this.patrolBike||this.jetsonHull)&&this.mode==='classic'&&!this.raceThrustLocked;}
 get highPerformance(){return this.performanceSelected&&this.performanceAllowed;}
 private get tune(){return this.jetsonHull?jetsonTune:patrolTune;}
 private get cruiseLimit(){return this.highPerformance?this.tune.top:HOVER_TOP_SPEED;}
 /** The police loadout is explicit. The civilian bike shares both thrust profiles. */
 setPatrolBike(value:boolean){
  const equipped=value&&!this.jetsonHull&&this.thrustProfile!=='jetson'&&this.constructor===HoverController;
  if(equipped===this.patrolBike)return;
  this.patrolBike=this.performanceSelected=equipped;
  this.performanceBlend=this.highPerformance?1:0;
  if(!equipped){this.patrolMoves.reset();this.cancelCruise();}
 }
 togglePerformance(){
  if(this.performanceAllowed&&!this.patrolMoves.active){
   this.performanceSelected=!this.performanceSelected;
   if(this.landed)this.performanceBlend=this.highPerformance?1:0;
   if(this.cruiseSpeed!==null)this.cruiseSpeed=Math.min(this.cruiseSpeed,this.cruiseLimit);
  }
  return this.highPerformance;
 }
 startTrick(move:'left'|'right'|'front'|'back'){
  return this.jetsonHull&&this.highPerformance&&this.patrolMoves.start(move,this,this.obstacle);
 }
 private verticalExploration=false;private extendedAltitudeEngaged=false;
 get flightCeiling(){return this.verticalExploration&&this.activeThrustProfile!=='legacy'?verticalFlight.ceiling:LEGACY_FLIGHT_CEILING;}
 /** Explicit mode boundaries recover to the existing last safe landing only
  * when needed to prevent a high solo pose entering a restricted mode. */
 setVerticalExploration(enabled:boolean){
  enabled=!!enabled&&this.thrustProfile!=='legacy'&&this.mode==='classic'&&!this.raceThrustLocked;
  if(enabled===this.verticalExploration)return;
  if(!enabled&&(this.clearance>LEGACY_FLIGHT_CEILING||this.pose.y-this.floor(this.pose.x,this.pose.z)>LEGACY_FLIGHT_CEILING))this.reset();
  this.verticalExploration=enabled;this.extendedAltitudeEngaged=false;
 }
 private motorAcceleration=0;private terrainReference?:number;
 get activeThrustProfile():HoverThrustMode{return this.raceThrustLocked||this.mode!=='classic'?'legacy':this.thrustProfile;}
 /** Race rules retain legacy trajectories, irrespective of free-flight preview. */
 setRaceThrustLock(locked:boolean){
  if(this.raceThrustLocked===locked)return;
  if(locked){
   this.setVerticalExploration(false);
   if(this.patrolBike||this.performanceSelected||this.performanceBlend){this.patrolMoves.reset();this.cancelCruise();this.performanceBlend=0;}
  }
  this.raceThrustLocked=locked;this.thrustClock=0;this.motorAcceleration=0;this.terrainReference=undefined;
 }
 get engineVibration(){return !this.flying||this.landed||this.clearance<=.3||this.collision||this.hazard||this.drive.brake>0||this.drive.gear===0?0:thrustCameraVibration(this.activeThrustProfile,Math.min(this.drive.throttle,this.throttleDemand),this.thrustClock);}
 toggleCruise(){
  if(this.cruiseSpeed!==null){this.cancelCruise();return false;}
  const along=this.vx*Math.sin(this.pose.heading)+this.vz*Math.cos(this.pose.heading);
  if(!this.flying||this.clearance<=.3||along<mphToMps(5)||this.collision)return false;
  this.cruiseSpeed=clamp(mphToMps(speedMph(along)),mphToMps(5),this.cruiseLimit);return true;
 }
 adjustCruise(mph:number){if(this.cruiseSpeed!==null&&Number.isFinite(mph))this.cruiseSpeed=clamp(this.cruiseSpeed+mphToMps(mph),mphToMps(5),this.cruiseLimit);}
 cancelCruise(){this.cruiseSpeed=null;}
 setMode(mode:FlightMode){if(mode!=='classic')this.setVerticalExploration(false);this.stop();this.mode=mode;this.performanceBlend=this.highPerformance?1:0;}
  pose:HoverPose;
  clearance=.18;
  flying=false;
  landed=true;
  collision=false;
  impactSpeed=0;hazard=false;private hazardClock=0;
  private verticalSpeed=0;
  private lastSafe:{x:number;z:number;heading:number};
  readonly terrain:ParkTerrain;readonly thrustProfile:HoverThrustMode;private obstacle?:FlightObstacle;
  readonly jetsonHull:boolean;
  constructor(terrain:ParkTerrain,spawn:{x:number;z:number;heading:number},obstacle?:FlightObstacle,thrustProfile:HoverThrustMode='legacy',jetsonHull=thrustProfile==='jetson'){
    this.jetsonHull=jetsonHull;
    this.obstacle=obstacle;this.thrustProfile=thrustProfile;
    this.terrain=terrain;this.lastSafe={...spawn};
    this.pose={...spawn,y:this.floor(spawn.x,spawn.z)+.18,speed:0,pitch:0,roll:0,lift:0,rpm:0};
    if(jetsonHull)this.restOnPads();
  }
  floor(x:number,z:number){const b=this.terrain.bridge?.(x,z),under=b?.active&&!!this.pose&&this.pose.y<this.terrain.height(x,z)-.5;const reference=under?0:undefined;return this.terrain.land(x,z,reference)?this.terrain.height(x,z,reference):this.terrain.map.water.some(w=>inside(x,z,w.points)&&!w.holes.some(h=>inside(x,z,h)))?1.05:0;}
  launch(){if(!this.flying||this.clearance<=.3)this.takeoffAge=0;this.flying=true;this.clearance=Math.max(1.4,this.clearance);this.landed=false;}
 private clearDriveInput(){clearSpring(this.forwardInput);clearSpring(this.sideInput);clearSpring(this.droneForwardMotion);clearSpring(this.droneSideMotion);this.droneForward=this.droneSide=this.motorAcceleration=0;}
 private clearMotionInput(){this.clearDriveInput();clearSpring(this.steeringInput);this.yawRate=0;}
 private clearWind(){if(this.windX!==0||this.windZ!==0){this.vx-=this.windX;this.vz-=this.windZ;this.windX=this.windZ=0;}}
 land(){this.cancelCruise();this.clearMotionInput();this.clearWind();this.clearance=.18;this.boostActive=false;this.wingmanBoost=0;}
 stop(){this.patrolMoves.reset();this.performanceBlend=this.highPerformance?1:0;this.thrustClock=0;this.terrainReference=undefined;this.drive.clear();this.cancelCruise();this.clearMotionInput();this.throttleDemand=0;this.pose.speed=0;this.vx=this.vz=this.windX=this.windZ=0;this.verticalSpeed=0;this.boostActive=false;this.wingmanBoost=0;}
  reset(x=this.lastSafe.x,z=this.lastSafe.z,heading=this.lastSafe.heading){
    this.pose={x,z,heading,y:this.floor(x,z)+.18,speed:0,pitch:0,roll:0,lift:0,rpm:0};
    if(this.jetsonHull)this.restOnPads();
  this.clearance=.18;this.takeoffAge=0;this.flying=false;this.landed=true;this.extendedAltitudeEngaged=false;this.stop();
  }
  /** Start a flight course at its authored height, with no inherited momentum. */
  startFlight(p:{x:number;y:number;z:number;heading:number}){
    if(![p.x,p.y,p.z,p.heading].every(Number.isFinite))return false;
    const clearance=p.y-this.floor(p.x,p.z);
    if(clearance<1.4||clearance>36||Math.abs(p.x)>8000||Math.abs(p.z)>8000)return false;
    this.reset(p.x,p.z,p.heading);
    this.clearance=clearance;this.pose.y=p.y;this.pose.rpm=1;
    // A course starts already airborne; countdown and pause must not replay takeoff easing.
    this.takeoffAge=1;this.flying=true;this.landed=false;this.collision=false;
    return true;
  }
  advance(seconds:number,input:HoverInput){
    const dt=clamp(Number.isFinite(seconds)?seconds:0,0,.12),steps=Math.max(1,Math.ceil(dt*120));
    if(dt===0)return this.pose;
    this.collision=false;this.impactSpeed=0;this.hazardClock-=dt;
    const throttle=this.drive.sample(input.throttle,input.clutch,input.brake);if(this.drive.gear===0||this.drive.clutch>.05)this.cancelCruise();input={...input,throttle,lift:Number.isFinite(input.lift)?clamp(input.lift,-1,1):0,strafe:(input.strafe??0)*(this.drive.gear===0?0:1-this.drive.clutch)};
    for(let i=0;i<steps;i++)this.step(dt/steps,input);
    return this.pose;
  }
  /** Four skid contacts keep the chassis clear without inheriting flight banking. */
  private support(p:Pick<HoverPose,'x'|'z'|'heading'>=this.pose){
    const s=Math.sin(p.heading),c=Math.cos(p.heading);
    const sample=(x:number,z:number)=>this.floor(p.x+c*x+s*z,p.z-s*x+c*z);
    if(this.jetsonHull){
      const w=JETSON_PAD_POSITIONS[1][0]*JETSON_SCALE,f=JETSON_PAD_POSITIONS[0][1]*JETSON_SCALE,r=JETSON_PAD_POSITIONS[2][1]*JETSON_SCALE;
      const fl=sample(-w,f),fr=sample(w,f),rl=sample(-w,r),rr=sample(w,r);
      const pitch=clamp(-Math.atan2((fl+fr-rl-rr)*.5,f-r),-.12,.12);
      const roll=clamp(Math.atan2((fr+rr-fl-rl)*.5,2*w),-.12,.12);
      // Lift the tilted plane only as far as necessary to clear the highest contact.
      const dx=w*Math.sin(roll)*Math.cos(pitch),dz=Math.sin(pitch);
      const height=Math.max(this.floor(p.x,p.z),fl+dx+f*dz,fr-dx+f*dz,rl+dx+r*dz,rr-dx+r*dz);
      return {height,pitch,roll};
    }
    const fl=sample(-.67,.95),fr=sample(.67,.95),rl=sample(-.67,-.95),rr=sample(.67,-.95);
    return {height:Math.max(this.floor(p.x,p.z),fl,fr,rl,rr),pitch:clamp(-Math.atan2((fl+fr-rl-rr)*.5,1.9),-.12,.12),roll:clamp(Math.atan2((fr+rr-fl-rl)*.5,1.34),-.12,.12)};
  }
  private restOnPads(){
    const {height,pitch,roll}=this.support();
    Object.assign(this.pose,{y:height+.18,pitch,roll});
  }
  canPlaceJetson(p:Pick<HoverPose,'x'|'z'|'heading'>){
    const {x,z,heading}=p;
    if(!this.terrain.land(x,z)||this.terrain.obstructed(x,z,JETSON_RADIUS))return false;
    const s=Math.sin(heading),c=Math.cos(heading),y=this.terrain.height(x,z);
    // Avoid placing the wide guards over adjacent slips on a narrow marina pier.
    for(let i=0;i<8;i++){
      const a=heading+i*Math.PI/4;
      if(!this.terrain.land(x+Math.sin(a)*JETSON_RADIUS,z+Math.cos(a)*JETSON_RADIUS))return false;
    }
    for(const [u,v] of JETSON_PAD_POSITIONS){
      const px=x+JETSON_SCALE*(c*u+s*v),pz=z+JETSON_SCALE*(c*v-s*u);
      if(!this.terrain.land(px,pz)||Math.abs(this.terrain.height(px,pz)-y)>.22)return false;
    }
    return this.verticalRay(true,{x,y:y+.12,z},{x:0,y:1,z:0},JETSON_TOP+1.4,JETSON_RADIUS)===null;
  }
  private liftAcceleration(dt:number,input:HoverInput,supportHeight:number,profile?:HoverThrustProfile){
    const p=this.pose;
    const airborne=profile&&this.flying&&this.clearance>.3;
    const groundFollow=airborne?1-smooth((this.clearance-1.4)/4):1;
    const terrainRise=this.flying&&groundFollow>0
      ?clamp((this.floor(p.x+this.vx*.08,p.z+this.vz*.08)-this.floor(p.x,p.z))/.08,-12,12):0;
    if(!airborne){
      this.terrainReference=undefined;
      return (supportHeight+this.clearance-p.y)*15-(this.verticalSpeed-terrainRise)*7.8;
    }

    // Low flight follows the skids' terrain samples. Higher flight rides through
    // terrain changes with inertia, while the support floor and ceiling bound the target.
    this.terrainReference=levelToward(this.terrainReference??supportHeight,supportHeight,profile.terrainFollowRate,dt);
    const reference=supportHeight+(this.terrainReference-supportHeight)*(1-groundFollow);
    this.thrustClock+=dt;
    const heaveGain=!input.reducedMotion&&!input.brake&&!this.collision&&!this.hazard
      ?(1-groundFollow*.85)*(1-Math.abs(input.lift)*.75):0;
    const phase=this.thrustClock*2*Math.PI*profile.heaveHz;
    const heave=profile.heaveAmplitude*heaveGain*(.8*Math.sin(phase)+.2*Math.sin(phase*.57));
    const height=clamp(reference+this.clearance+heave,supportHeight+.18,supportHeight+this.flightCeiling);
    const stiffness=groundFollow*15+(1-groundFollow)*profile.altitudeRate**2;
    const damping=groundFollow*7.8+(1-groundFollow)*2*profile.altitudeRate*profile.altitudeDamping;
    return (height-p.y)*stiffness-(this.verticalSpeed-terrainRise*groundFollow)*damping;
  }
  private verticalRay(includePeers:boolean,o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number,half:number){
    const terrainHit=this.terrain.raycastFlight(o,d,max,half);
    if(!includePeers)return terrainHit;
    const obstacleHit=this.obstacle?.(o,d,max,half)??null;
    return terrainHit===null?obstacleHit:obstacleHit===null?terrainHit:Math.min(terrainHit,obstacleHit);
  }
  private step(dt:number,input:HoverInput){
    const p=this.pose;
    // Blend a live change over one second, so switching to standard at
    // maximum speed sheds excess speed progressively. Races bypass it.
    const blend=this.performanceBlend=this.performanceAllowed?approach(this.performanceBlend,this.highPerformance?1:0,dt):0;
    const tune=this.tune,thrust=10+tune.thrust*blend;
    const limit=(HOVER_TOP_SPEED+(tune.top-HOVER_TOP_SPEED)*blend)*this.drive.ratio;
    // Explicit candidate only. Legacy and drone control paths remain unchanged.
    const selectedProfile=this.activeThrustProfile,profile=selectedProfile==='legacy'?undefined:THRUST_PROFILES[selectedProfile];
    // Detach the previous bounded drift before normal thrust. Drone input must
    // not overwrite a gust or absorb it into its persistent velocity springs.
    const previousWindX=this.windX,previousWindZ=this.windZ;this.clearWind();
    const requestedForward=flightAxis(input.throttle),requestedSide=this.mode==='drone'?flightAxis(input.strafe??0):0,requestedSteering=flightAxis(input.steer);
    let forward=requestedForward,lateral=requestedSide;
    if(input.lift>.01&&!this.flying)this.launch();
    const ceiling=this.flightCeiling,expanded=ceiling>LEGACY_FLIGHT_CEILING;
    if(this.flying){
      const axis=this.mode==='drone'?flightAxis(input.lift):input.lift,rate=profile?(input.lift>=0?profile.climb:profile.descent):5;
      this.clearance=expanded?verticalFlight.command(this.clearance,axis,rate,dt):clamp(this.clearance+axis*rate*dt,.18,36);
    }
    const support=this.support(),agl=p.y-support.height;
    if(expanded&&(this.clearance>LEGACY_FLIGHT_CEILING||agl>LEGACY_FLIGHT_CEILING))this.extendedAltitudeEngaged=true;
    const extended=expanded&&this.extendedAltitudeEngaged;
    const liftAcceleration=this.liftAcceleration(dt,input,support.height,profile);
    this.verticalSpeed=extended?verticalFlight.velocity(this.verticalSpeed,liftAcceleration,dt,agl):this.verticalSpeed+liftAcceleration*dt;
    if(profile&&this.verticalSpeed>0){
      this.verticalSpeed=Math.min(this.verticalSpeed,Math.max(0,support.height+ceiling-p.y)/dt);
    }
    const density=extended?flightDensity(agl):1;
    const dy=this.verticalSpeed*dt;
    const hull=this.jetsonHull,radius=hull?JETSON_RADIUS:1.02,verticalRadius=hull?radius:.85;
    const top=hull?JETSON_TOP:1.95,bottom=hull?.18:0;
    if(dy>0&&this.verticalRay(hull||expanded,{x:p.x,y:p.y+top,z:p.z},{x:0,y:1,z:0},dy+.08,verticalRadius)!==null){
      this.impactSpeed=Math.max(this.impactSpeed,Math.abs(this.verticalSpeed));this.verticalSpeed=0;this.clearance=Math.max(.18,p.y-support.height);this.collision=true;this.cancelCruise();
    }else if(dy<0){
      const range=-dy+.16+bottom;
      const hit=this.verticalRay(hull||expanded,{x:p.x,y:p.y+.16,z:p.z},{x:0,y:-1,z:0},range,verticalRadius);
      if(hit!==null&&hit<range){
        this.impactSpeed=Math.max(this.impactSpeed,Math.abs(this.verticalSpeed));p.y+=.16-hit+bottom+.02;this.verticalSpeed=0;this.clearance=Math.max(.18,p.y-support.height);this.collision=true;this.cancelCruise();
      }else p.y=Math.max(support.height+.15,p.y+dy);
    }else p.y=Math.max(support.height+.15,p.y+dy);
    const moving=this.flying&&this.clearance>.3;
    this.wingmanBoost=moving&&p.speed>=WINGMAN.minimumSpeed&&!input.brake&&!this.collision&&requestedForward>.08&&this.drive.gear!==0&&this.drive.clutch<=.05&&Number.isFinite(input.wingmanBoost)?clamp(input.wingmanBoost!,0,1):0;
    // Safety actions use the immediate command, never a lingering filtered demand.
    if(!moving||input.brake||requestedForward<-.05||input.boost||this.wingmanBoost>0)this.cancelCruise();
    if(!moving||input.brake||this.drive.gear===0||this.drive.clutch>=1){this.clearDriveInput();forward=lateral=0;}
    else{
      const response=(s:Spring,target:number)=>target===0?30:s.value*target<0?24:16;
      forward=settle(this.forwardInput,forward,response(this.forwardInput,forward)+8*blend,dt);
      lateral=settle(this.sideInput,lateral,response(this.sideInput,lateral),dt);
    }
    const cruise=this.cruiseSpeed!==null;
    if(cruise){
      const along=this.vx*Math.sin(p.heading)+this.vz*Math.cos(p.heading);
      const drag=along*(.04+.0007*Math.abs(along))*density;
      // Feed-forward drag compensation plus proportional speed control, in m/s.
      // A positive throttle temporarily overrides the set speed; releasing resumes it.
      forward=Math.max(forward,clamp((drag+(this.cruiseSpeed!-along)*2.2)/thrust,0,1));
    }
    this.throttleDemand=moving&&!input.brake?Math.max(0,forward):0;
    this.rechargeDelay=Math.max(0,this.rechargeDelay-dt);
    if(!input.boost&&this.boostEnergy>=.22)this.boostLocked=false;
    this.boostActive=moving&&!input.brake&&(forward>.08||(this.mode==='drone'&&Math.abs(lateral)>.08))&&input.boost&&!this.boostLocked&&this.boostEnergy>0;
    if(this.boostActive){this.boostEnergy=Math.max(0,this.boostEnergy-dt*.16);this.rechargeDelay=1.2;if(this.boostEnergy===0){this.boostLocked=true;this.boostActive=false;}}
    else if(this.rechargeDelay===0)this.boostEnergy=Math.min(1,this.boostEnergy+dt*.09);
    // Shared and personal boost use the same ceiling; their thrust never stacks.
    const boostAmount=Math.max(this.boostActive?1:0,this.wingmanBoost);
    const gain=(.35+.65*smooth(this.takeoffAge+dt*.5))*(this.mode==='drone'?1-.45*smooth((Math.abs(p.speed)-8)/24):1/(1+Math.pow(Math.abs(p.speed)/(38+16*blend),2)));
    if(moving)this.takeoffAge=Math.min(1,this.takeoffAge+dt);
    if(!moving||input.brake&&requestedSteering===0)clearSpring(this.steeringInput);
    const steerResponse=requestedSteering===0?50:this.steeringInput.value*requestedSteering<0?32:24;
    const steering=moving?settle(this.steeringInput,requestedSteering,steerResponse+blend*15,dt):0;
    const jetson=selectedProfile==='jetson';
    const sportSteering=jetson&&this.jetsonSportSteering;
    // Keep small corrections precise, adding most yaw authority near full stick.
    // Sport is a separate steering preset. Crossfade between modes instead
    // of multiplying the two yaw gains or stacking their grip corrections.
    const baseYaw=sportSteering?1.6:1;
    const yawGain=blend?baseYaw*(1-blend)+blend*(1.12+tune.yaw*smooth(Math.abs(steering)/.68)):baseYaw;
    this.yawRate=steering*1.05*gain*yawGain;
    const heading=p.heading-this.yawRate*dt,sin=Math.sin(heading),cos=Math.cos(heading);
    const oldX=this.vx,oldZ=this.vz,speedAlong=oldX*sin+oldZ*cos,sideAlong=-oldX*cos+oldZ*sin;
    let acceleration=0,sideAcceleration=0;
    if(moving&&!input.brake){
      const norm=Math.max(1,Math.hypot(forward,lateral));
      // Quadratic drag grows with airspeed; released throttle coasts to a stop.
      acceleration=forward/norm*((forward>0?thrust:10)+8*boostAmount)-speedAlong*(.04+.0007*Math.abs(speedAlong))*density;
      if(cruise&&input.throttle<=.06&&speedAlong>this.cruiseSpeed!)acceleration=Math.min(acceleration,(this.cruiseSpeed!-speedAlong)*2.2);
      sideAcceleration=lateral/norm*10-sideAlong*(1.25+1.4*blend+.015*Math.abs(sideAlong))*density;
      if(forward===0&&!cruise)acceleration-=speedAlong*.04*density;
      if(speedAlong<-7)acceleration+=(-7-speedAlong)*3;
      if(jetson&&!cruise&&this.drive.gear!==0&&this.drive.clutch<=.05){
        const motor=THRUST_PROFILES.jetson;
        const demand=requestedForward===0?0:forward/norm;
        let targetAcceleration=thrustAcceleration(motor,demand,speedAlong,limit,boostAmount,dt);
        let motorRate=motor.motorRate;
        if(blend&&demand>0){
          const high=thrustAcceleration(jetsonHighMotor,demand,speedAlong,limit,boostAmount,dt);
          targetAcceleration+=(high-targetAcceleration)*blend;
          motorRate+=(jetsonHighMotor.motorRate-motorRate)*blend;
        }
        if(extended&&demand===0)targetAcceleration*=density;
        this.motorAcceleration=levelToward(this.motorAcceleration,targetAcceleration,motorRate,dt);
        acceleration=this.motorAcceleration;
        if(sportSteering)sideAcceleration*=1+.7*Math.abs(steering)*(1-blend);
      }else this.motorAcceleration=0;
      this.vx+=(sin*acceleration-cos*sideAcceleration)*dt;
      this.vz+=(cos*acceleration+sin*sideAcceleration)*dt;
      // Vector a portion of forward momentum through the turn without adding
      // energy. The remaining slip recovers through the lateral fan damping.
      if(blend&&steering&&speedAlong>0&&this.drive.gear!==0&&this.drive.clutch<=.05){
        const angle=-this.yawRate*dt*tune.grip*blend,c=Math.cos(angle),s=Math.sin(angle),x=this.vx;
        this.vx=c*x+s*this.vz;this.vz=c*this.vz-s*x;
      }
    }else{
      const speed=Math.hypot(oldX,oldZ),next=Math.max(0,speed-(input.brake?18+tune.brake*blend:12)*dt),ratio=speed?next/speed:0;
      this.vx*=ratio;this.vz*=ratio;
      acceleration=dt?(this.vx-oldX)*sin/dt+(this.vz-oldZ)*cos/dt:0;
    }
    if(this.mode==='drone'&&!cruise){
      const max=(21+11*boostAmount)*this.drive.ratio,norm=Math.max(1,Math.hypot(requestedForward,requestedSide));
      // Drone velocity has its own spring: do not cascade input and speed delays.
      this.droneForward=moving&&!input.brake?droneVelocity(this.droneForwardMotion,requestedForward/norm*(requestedForward<0?7:max),dt):0;
      this.droneSide=moving&&!input.brake?droneVelocity(this.droneSideMotion,requestedSide/norm*max,dt):0;
      this.vx=sin*this.droneForward-cos*this.droneSide;this.vz=cos*this.droneForward+sin*this.droneSide;
    }
    if(moving&&!input.brake&&!this.collision&&this.drive.gear!==0&&this.drive.clutch<=.05){
      let ax=0,az=0;
      if(input.wind&&Number.isFinite(input.wind.x)&&Number.isFinite(input.wind.z)){
        ax=input.wind.x;az=input.wind.z;const magnitude=Math.hypot(ax,az);
        if(magnitude>.8){ax*=.8/magnitude;az*=.8/magnitude;}
        if(profile){const scale=groundWindScale(profile,p.y-support.height);ax*=scale;az*=scale;}
      }
      if(ax!==0||az!==0||previousWindX!==0||previousWindZ!==0){
        const blend=-Math.expm1(-1.4*dt);
        let changeX=(ax/1.4-previousWindX)*blend,changeZ=(az/1.4-previousWindZ)*blend;
        const change=Math.hypot(changeX,changeZ),maximum=.8*dt;
        if(change>maximum){changeX*=maximum/change;changeZ*=maximum/change;}
        this.windX=previousWindX+changeX;this.windZ=previousWindZ+changeZ;
        const drift=Math.hypot(this.windX,this.windZ);
        if(drift>.65){this.windX*=.65/drift;this.windZ*=.65/drift;}
        if(ax===0&&az===0&&drift<.00001)this.windX=this.windZ=0;
        this.vx+=this.windX;this.vz+=this.windZ;
      }
    }
    // Apply the same top speed to diagonal input and boost; boost reaches it sooner.
    const airspeed=Math.hypot(this.vx,this.vz);
    if(airspeed>limit){this.vx*=limit/airspeed;this.vz*=limit/airspeed;this.windX*=limit/airspeed;this.windZ*=limit/airspeed;}
    if(this.mode==='drone'&&cruise){
      // Cruise uses world momentum. Keep the dormant drone springs in sync so
      // cancelling a changed set speed cannot restore an old 21 m/s velocity.
      const poweredX=this.windX===0?this.vx:this.vx-this.windX,poweredZ=this.windZ===0?this.vz:this.vz-this.windZ;
      this.droneForward=this.droneForwardMotion.value=poweredX*sin+poweredZ*cos;
      this.droneSide=this.droneSideMotion.value=-poweredX*cos+poweredZ*sin;
      this.droneForwardMotion.velocity=clamp(acceleration,-14,14);
      this.droneSideMotion.velocity=clamp(sideAcceleration,-14,14);
    }
    if(this.windX===0&&this.windZ===0&&Math.hypot(this.vx,this.vz)<.035&&forward===0&&lateral===0)this.vx=this.vz=0;
    const dx=this.vx*dt,dz=this.vz*dt,distance=Math.hypot(dx,dz);
    let blocked=false;
    // Eased launch can move only micrometres; even that motion must be swept.
    if(distance>0){
      const direction={x:dx/distance,y:0,z:dz/distance};
      // Check both chassis and rider height; radius includes all fan guards.
      const reach=distance+1.3;
      for(const h of hull?[-.10,.65,1.35,JETSON_TOP]:[.22,.95,1.85]){
        const origin={x:p.x,y:p.y+h,z:p.z};
        const hit=this.terrain.raycastFlight(origin,direction,reach,radius);
        if(hit!==null||this.obstacle?.(origin,direction,reach,radius)!=null){blocked=true;break;}
      }
    }
    if(blocked){this.impactSpeed=Math.max(this.impactSpeed,Math.hypot(this.vx,this.vz));this.vx=this.vz=this.windX=this.windZ=0;this.clearDriveInput();this.collision=true;this.cancelCruise();this.throttleDemand=this.wingmanBoost=0;}else{p.x+=dx;p.z+=dz;}
    if(this.hazardClock<=0){this.hazardClock=.18;this.hazard=!blocked&&distance>.001&&this.terrain.raycastFlight({x:p.x,y:p.y+.95,z:p.z},{x:dx/distance,y:0,z:dz/distance},Math.min(18,Math.hypot(this.vx,this.vz)*.65+2),radius)!==null;}
    p.heading=heading;p.speed=Math.hypot(this.vx,this.vz)*((this.vx*sin+this.vz*cos)<-.05?-1:1);
    // Keep the complete craft above the support surface at ramps and bridge transitions.
    const contact=this.support();p.y=Math.max(p.y,contact.height+.15);
    this.landed=this.clearance<.3&&Math.abs(p.y-contact.height-.18)<.12&&Math.abs(this.verticalSpeed)<.25&&Math.abs(p.speed)<.1;
    if(this.landed){this.extendedAltitudeEngaged=false;this.flying=false;this.vx=this.vz=this.windX=this.windZ=0;this.clearMotionInput();p.speed=this.wingmanBoost=0;this.lastSafe={x:p.x,z:p.z,heading:p.heading};}
    const air=clamp((p.y-contact.height-.22)/.9,0,1),flightPitch=-clamp(acceleration*.018+speedAlong*.003,-.20,.25),flightRoll=this.mode==='drone'?clamp(this.droneSide/400,-.065,.065):clamp(this.yawRate*Math.abs(p.speed)*.014,-.34,.34);
    if(jetson){
      // Pitch into thrust and ease back through level as the fans arrest a climb.
      const pitchTarget=moving?clamp(acceleration*.011-this.verticalSpeed*.014,-.20,.25):0;
      p.pitch=levelToward(p.pitch,contact.pitch*(1-air)+pitchTarget*air,THRUST_PROFILES.jetson.levelRate,dt);
      p.roll=approach(p.roll,contact.roll*(1-air)+flightRoll*air,dt*((sportSteering?1.4:.9)*(1-blend)+1.55*blend));
    }else{
      p.pitch=approach(p.pitch,contact.pitch*(1-air)+flightPitch*air,dt*.7);
      p.roll=approach(p.roll,contact.roll*(1-air)+flightRoll*air,dt*(.9+.65*blend));
    }
    p.rpm=approach(p.rpm,this.flying?1+boostAmount*.5+Math.abs(forward)*.15+Math.min(.12,Math.abs(this.verticalSpeed)*.025):0,dt*(this.flying?1.4:.7));
    p.lift=this.verticalSpeed;
    // Bounded local map; recover to the last safe ground if external state becomes invalid.
    if(!Number.isFinite(p.x+p.y+p.z)||Math.abs(p.x)>8000||Math.abs(p.z)>8000)this.reset();
    if(this.patrolMoves.active)this.patrolMoves.advance(dt,this,this.obstacle);
  }
  exitPoint(){
    if(!this.landed||Math.abs(this.pose.speed)>.1||!this.terrain.land(this.pose.x,this.pose.z))return null;
    const p=this.pose;
    // The hinged canopy reaches 2.75 m above the origin when fully open.
    if(this.jetsonHull&&this.verticalRay(true,{x:p.x,y:p.y+1.6,z:p.z},{x:0,y:1,z:0},1.3,1.65)!==null)return null;
    for(const side of [1,-1]){
      const distance=this.jetsonHull?JETSON_EXIT_DISTANCE:2;
      const d={x:Math.cos(p.heading)*side,y:0,z:-Math.sin(p.heading)*side};
      const x=p.x+d.x*distance,z=p.z+d.z*distance;
      if(this.jetsonHull){
        const y=this.terrain.height(x,z);
        if(Math.abs(y-(p.y-.18))>.5)continue;
        if(this.verticalRay(true,{x,y:y+.1,z},{x:0,y:1,z:0},1.9,.5)!==null)continue;
        if(this.verticalRay(true,{x:p.x,y:p.y+.75,z:p.z},d,distance,.45)!==null)continue;
      }
      if(this.terrain.land(x,z)&&!this.terrain.obstructed(x,z,.5))return{x,y:this.terrain.height(x,z),z,heading:p.heading};
    }
    return null;
  }
}
