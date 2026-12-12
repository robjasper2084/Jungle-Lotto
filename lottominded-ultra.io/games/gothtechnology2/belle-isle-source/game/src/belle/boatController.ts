import type {ParkTerrain} from './terrain.ts';
import type {FlightObstacle} from './hoverController.ts';
import {BOAT_PROFILES,JET_SKI_PROFILE,boatClamp,type BoatKind} from './boatProfiles.ts';
import {DisplayedWaterSurface,newWaterPose,sampleWaterPose} from './displayedWater.ts';
import {impact,friction,type Impact} from './waveContact.mjs';
export class BoatController {
 private patches:(Impact&{height:number})[]=[];
 waveState={slamLevel:0,wetFraction:1,dragScale:1,airborne:false,slamImpulse:0};
 pose={x:0,y:0,z:0,heading:0,speed:0,pitch:0,roll:0};collision=false;
 telemetry={rpm:600,torqueNm:0,powerPercent:0,throttle:0,steer:0,acceleration:0,verticalAcceleration:0,gForce:1,planing:0,yawRate:0};
 private engine=0;private time=0;private verticalSpeed=0;private trimVelocity=0;private bankVelocity=0;
 readonly terrain:ParkTerrain;private traffic?:FlightObstacle;readonly kind:BoatKind|'jetski';readonly water:DisplayedWaterSurface;
 private sharedWater:boolean;private contact=newWaterPose();
 constructor(terrain:ParkTerrain,traffic?:FlightObstacle,kind:BoatKind|'jetski'='offshore',water?:DisplayedWaterSurface){this.terrain=terrain;this.traffic=traffic;this.kind=kind;this.sharedWater=!!water;this.water=water??new DisplayedWaterSurface(terrain.map??{water:[],island:[],mainland:[]},terrain);}
 get profile(){return this.kind==='jetski'?JET_SKI_PROFILE:BOAT_PROFILES[this.kind];}
 reset(x:number,z:number,heading:number){const contact=sampleWaterPose(this.water,x,z,heading,this.profile.length,this.profile.beam,this.contact);this.pose={x,y:contact.height,z,heading,speed:0,pitch:contact.pitch,roll:contact.roll};this.stop();this.patches=[];Object.assign(this.waveState,{slamLevel:0,wetFraction:1,dragScale:1,airborne:false,slamImpulse:0});this.time=0;this.verticalSpeed=0;this.trimVelocity=0;this.bankVelocity=0;this.collision=false;}
 stop(){this.pose.speed=0;this.engine=0;Object.assign(this.telemetry,{rpm:this.profile.idleRpm,torqueNm:0,powerPercent:0,throttle:0,steer:0,acceleration:0,verticalAcceleration:0,gForce:1,planing:0,yawRate:0});}
 advance(dt:number,throttle:number,steer:number,brake:boolean,waterTime?:number){
  const duration=boatClamp(dt,0,.1);if(!duration)return this.pose;
  if(!this.sharedWater)this.water.forView(waterTime??this.time+duration,this.pose.x,this.pose.z);
  throttle=boatClamp(throttle,-1,1);steer=boatClamp(steer,-1,1);this.collision=false;
  const steps=Math.ceil(duration*60),t=duration/steps,c=this.profile,p=this.pose,info=this.telemetry;
  for(let n=0;n<steps;n++){
   this.time+=t;const speedBefore=p.speed;
   this.engine+=(Math.abs(brake?0:throttle)-this.engine)*(1-Math.exp(-t*2.5));
   info.planing=boatClamp((Math.abs(p.speed)-c.planeStart)/(c.planeEnd-c.planeStart),0,1);
   const watts=c.powerWatts*this.engine,force=Math.min(c.maxThrust,watts*.62/Math.max(6,Math.abs(p.speed)))*Math.sign(throttle)*(throttle<0?.18:1);
   const resistance=p.speed*(40+c.drag*(1-.72*info.planing)*Math.abs(p.speed));
   p.speed+=(force*(.08+.92*this.waveState.wetFraction)-resistance*this.waveState.dragScale)/c.mass*t;if(brake)p.speed*=Math.exp(-3*t);
   p.speed=boatClamp(p.speed,-3,c.maxSpeed);if(Math.abs(p.speed)<.015&&Math.abs(throttle)<.01)p.speed=0;
   info.yawRate=-steer*Math.min(c.turnRate,Math.abs(p.speed)*.10)*Math.sign(p.speed)/(1+Math.abs(p.speed)/65);
   const heading=p.heading+info.yawRate*t,forward={x:Math.sin(heading),z:Math.cos(heading)},right={x:forward.z,z:-forward.x};
   const distance=Math.abs(p.speed*t),sign=Math.sign(p.speed),d={x:forward.x*sign,y:0,z:forward.z*sign},x=p.x+d.x*distance,z=p.z+d.z*distance;
   const halfLength=c.length/2-.3,halfBeam=c.beam/2-.15;
   const land=[-halfLength,0,halfLength].some(a=>[-halfBeam,0,halfBeam].some(b=>this.terrain.land(x+forward.x*a+right.x*b,z+forward.z*a+right.z*b,0)));
   const hit=[.35,1.0,c.height].some(y=>[-halfBeam,0,halfBeam].some(side=>{
    const o={x:p.x+right.x*side,y:p.y+y,z:p.z+right.z*side};return this.terrain.raycastFlight(o,d,distance+halfLength,.35)!==null||this.traffic?.(o,d,distance+halfLength,.35)!=null;
   }));
   if(land||hit||Math.abs(x)>7500||Math.abs(z)>7500){this.collision ||= Math.abs(p.speed)>.2;p.speed=0;}else{p.x=x;p.z=z;p.heading=heading;}
   info.acceleration=(p.speed-speedBefore)/t;
   this.advanceContact(t,info.acceleration,info.yawRate,true);
   info.acceleration=(p.speed-speedBefore)/t;
   info.rpm=c.idleRpm+(c.maxRpm-c.idleRpm)*this.engine;info.torqueNm=info.rpm>1?watts/(info.rpm*Math.PI/30):0;
   info.powerPercent=this.engine*100;info.throttle=brake?0:throttle;info.steer=steer;
  }
  return p;
 }
 /** Photo can stop propulsion while the active weather/water still animates.
  * This changes only contact axes, never navigation, input or engine state. */
 settleWater(dt:number){const duration=boatClamp(dt,0,.1);if(!duration)return;const count=Math.ceil(duration*60);for(let i=0;i<count;i++)this.advanceContact(duration/count,0,0);}
 private advanceContact(t:number,acceleration:number,yawRate:number,navigating=false){
  const p=this.pose,c=this.profile,info=this.telemetry,contact=sampleWaterPose(this.water,p.x,p.z,p.heading,c.length,c.beam,this.contact);
  if(!this.patches.length&&!p.speed&&!info.planing&&p.y===contact.height&&p.pitch===contact.pitch&&p.roll===contact.roll)return;
  // +Y up. In this controller a negative pitch raises the bow.
  const L=c.length*.4,B=c.beam*.4,trim=.035*info.planing+boatClamp(acceleration,-5,8)*.003;
  const bank=boatClamp(yawRate*p.speed/9.81,-.6,.6)*(this.kind==='jetski'?-.54:.09);
  const rays=[
   [L,0,contact.bow,.27],[-L,0,contact.stern,.27],[0,0,contact.height,.10],
   [0,B,contact.positiveSide,.18],[0,-B,contact.negativeSide,.18]];
  let sum=0,bow=0,roll=0,alongForce=0,wet=0,slam=0,compression=0;
  for(let i=0;i<5;i++){
   const [a,b,height,share]=rays[i],prev=this.patches[i],mass=share*c.mass;
   const gx=boatClamp(a?(height-contact.height)/a:-Math.tan(contact.pitch),-.25,.25);
   const gz=boatClamp(b?(height-contact.height)/b:Math.tan(contact.roll),-.25,.25);
   const localY=p.y-a*Math.sin(p.pitch+trim)+b*Math.sin(p.roll-bank)-.07*info.planing;
   const localV=this.verticalSpeed-a*this.trimVelocity+b*this.bankVelocity;
   const entry=(prev?(height-prev.height)/t:0)-localV;
   const q=impact(height+.17-localY,entry,gx,gz,mass*9.81/.17,mass*9.2,mass,t,prev);
   this.patches[i]={...q,height};
   sum+=q.load;bow+=a*q.load;roll+=b*q.load-.21*q.side;
   alongForce+=q.forward;slam+=q.impulse;wet+=share*q.patch;compression+=share*Math.max(0,q.depth);
  }
  const wave=this.waveState;
  wave.wetFraction=wet;wave.slamImpulse=slam;wave.airborne=wet===0;wave.dragScale=friction(compression,wet);
  wave.slamLevel=Math.max(wave.slamLevel*Math.exp(-4*t),Math.min(1,slam/130));
  if(navigating&&Math.abs(p.speed)>.02&&!this.collision)
   p.speed=boatClamp(p.speed+(alongForce*t-.24*slam*Math.sign(p.speed))/c.mass,-3,c.maxSpeed);
  this.trimVelocity+=(-bow/(c.mass*L*L*.55)-1.15*this.trimVelocity)*t;
  this.bankVelocity+=(roll/(c.mass*B*B*.46)-1.35*this.bankVelocity)*t;
  p.pitch+=this.trimVelocity*t;p.roll+=this.bankVelocity*t;
  const verticalAcceleration=sum/c.mass-9.81;
  info.verticalAcceleration=verticalAcceleration;this.verticalSpeed+=verticalAcceleration*t;p.y+=this.verticalSpeed*t;info.gForce=Math.hypot(1+verticalAcceleration/9.81,yawRate*p.speed/9.81);
 }
 diagnostics(){
  const p=this.pose,c=this.profile,s=Math.sin(p.heading),co=Math.cos(p.heading),fore=c.length*.4,side=c.beam*.4;
  const contact=sampleWaterPose(this.water,p.x,p.z,p.heading,c.length,c.beam);
  const points=[['centre',p.x,p.z],['bow',p.x+s*fore,p.z+co*fore],['stern',p.x-s*fore,p.z-co*fore],['positive-side',p.x+co*side,p.z-s*side],['negative-side',p.x-co*side,p.z+s*side]] as const;
  const targetHeight=contact.height+.07*this.telemetry.planing;
  return{kind:this.kind,pose:{...p},velocity:{x:s*p.speed,y:this.verticalSpeed,z:co*p.speed},telemetry:{...this.telemetry,...this.waveState},collision:this.collision,profile:{length:c.length,beam:c.beam,height:c.height},contact:{...contact,targetHeight,suspensionError:p.y-targetHeight,heaveError:p.y-contact.height,points:points.map(([name,x,z])=>({name,x,z,...this.water.sample(x,z),wet:this.water.isWater(x,z)}))},water:this.water.snapshot()};
 }
}
