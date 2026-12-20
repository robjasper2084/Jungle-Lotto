import {DRIVE_GEARS} from '../hoverTransmission.ts';
import {isJetson,JETSON_EXIT_DISTANCE,JETSON_RADIUS,JETSON_TOP} from '../vehicles/jetsonFootprint.ts';
import {HoverController,type FlightObstacle} from '../hoverController.ts';
import {hoverProfileForVehicle,previewWeatherWind} from '../hoverThrustProfile.ts';
import type {WeatherSnapshot} from '../weatherState.ts';
import {WingmanLink,type WingmanRider} from '../wingman.ts';
import {CorleoController} from '../vehicles/corleoController.ts';
import {CORLEO_RADIUS} from '../vehicles/corleoFit.ts';
import {roadStart,roadId} from '../carNames.mjs';
import {CAR,CarController,type CarGround,type CarPose} from '../carController.ts';
import type {ParkTerrain} from '../terrain.ts';
import {RideCore} from '../../../runtime/ride-core/src/ridecore.ts';
import type {RidePose} from '../../../runtime/ride-core/src/controller.ts';
import {HUMAN_PROFILE,MASCOT_PROFILE,type RiderProfile} from '../../../runtime/ride-core/src/profiles.ts';
import type {TerrainSampler,Vec3,ObstacleHit,NavigationObstacle} from '../../../runtime/ride-core/src/terrain.ts';
import {setWheelProfile} from '../wheelProfile.ts';
import {findPairSpawns,type PlayerManifest,type InputFrame,type Spawn,type Ground,type Seat} from './coop.ts';

export type CoopTerrainSource=TerrainSampler&{land(x:number,z:number,referenceY?:number):boolean;height(x:number,z:number,referenceY?:number):number;obstructed(x:number,z:number,radius:number):boolean;raycastFlight?:FlightObstacle;bridge?:CarGround['bridge'];map?:{spawn?:Omit<Spawn,'y'>}};
export const COOP_RADIUS=.66;
const STEP=1/120;
const neutral=():InputFrame=>({throttle:0,steer:0,brake:false,hop:false,recover:false,interact:false});
const clamp=(v:number)=>Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0;
export function riderProfile(id:string):RiderProfile{return {...(id.startsWith('DS_Mascot_')?MASCOT_PROFILE:HUMAN_PROFILE),id};}
/** A swept sphere is deliberately conservative around the other player's body.
 * Static world geometry is still queried by the existing terrain implementation. */
export function peerRay(origin:Vec3,direction:Vec3,maxDistance:number,peer:Vec3,radius:number,top=2.15):number|null{
 if(![origin.x,origin.y,origin.z,direction.x,direction.y,direction.z,maxDistance,peer.x,peer.y,peer.z,radius].every(Number.isFinite)||maxDistance<0||radius<=0)return null;
 // Do not collide with a rider on another floor or well above a flying/jumping player.
 if(origin.y<peer.y-.5||origin.y>peer.y+top)return null;
 const x=origin.x-peer.x,z=origin.z-peer.z,a=direction.x*direction.x+direction.z*direction.z;
 if(a<1e-10)return null;
 const b=x*direction.x+z*direction.z,c=x*x+z*z-radius*radius;
 if(c<=0)return b<0?0:null; // Allow escape from a pre-existing contact.
 const d=b*b-a*c;if(d<0)return null;
 const near=(-b-Math.sqrt(d))/a;
 return near>=0&&near<=maxDistance?near:null;
}

/** Preserve bounded simulation progress when rendering stalls, without pause catch-up.
 * The outer island loop caps its presentation dt at 50ms. Co-op uses a separately
 * bounded elapsed interval for its existing fixed-step schedule (at most 250ms).
 */
export function coopFrameSeconds(fallback:number,now:number,previous:number,paused=false){
 if(paused)return 0;
 const first=Number.isFinite(fallback)&&fallback>0?Math.min(.25,fallback):0;
 if(!Number.isFinite(now)||!Number.isFinite(previous)||previous<=0)return first;
 if(now<=previous)return 0;
 return Math.min(.25,(now-previous)/1000);
}

export class PairSimulation{
 readonly actors:readonly RideCore[];
 readonly manifests:readonly PlayerManifest[];
 readonly initial:readonly Spawn[];
 readonly terrain:CoopTerrainSource;
 private snapshots:Vec3[]=[];
 private accumulator=0;
 private pending=[neutral(),neutral()];
 private readonly grounds:TerrainSampler[];
 readonly hovers:(HoverController|undefined)[];
 readonly cars:(CarController|undefined)[];
 readonly mounted:boolean[];
 readonly wingman=new WingmanLink();
 braking(seat:number){return !!this.pending[seat]?.brake;}
 radius(seat:number){
  switch(this.manifests[seat].controller){
   case 'CarController':return Math.hypot(CAR.halfLength,CAR.halfWidth);
   case 'CorleoController':return CORLEO_RADIUS;
   case 'HoverController':return isJetson(this.manifests[seat].vehicleId)?JETSON_RADIUS:1.4;
   default:return COOP_RADIUS;
  }
 }
 private spawnBlocked(x:number,z:number,radius:number,airborne:boolean){
  // Ground footprints omit registered tree trunks and overhead flight solids.
  // Reserve rider height plus the normal takeoff rise for flying vehicles.
  return this.terrain.obstructed(x,z,radius)||this.terrain.raycastObstacle({x,y:this.terrain.height(x,z)+.25,z},{x:0,y:1,z:0},airborne?3.4:2.1,radius)!==null;
 }
 constructor(terrain:CoopTerrainSource,manifests:readonly PlayerManifest[],anchor:Spawn,thrustPreview=false){
  if(manifests.length<2||manifests.length>4||manifests.some((m,i)=>m.seat!==i))throw new Error('Use two to four ordered player manifests.');
  this.terrain=terrain;this.manifests=manifests;
  this.cars=manifests.map((m,i)=>m.controller==='CarController'?new CarController(this.carGround(i),anchor,m.vehicleId):undefined);
  const radius=Math.max(...manifests.map((_,i)=>this.radius(i))),airborne=manifests.some(m=>m.controller==='HoverController');
  const ground:Ground=(x,z)=>({height:terrain.height(x,z),land:terrain.land(x,z),blocked:this.spawnBlocked(x,z,radius,airborne)});
  const radii=manifests.map((_,i)=>this.radius(i));
  const fits=(p:Spawn,i:number)=>this.carFits(i,p);
  const lanes=manifests.map((_,i)=>{const p=roadStart(i);return {...p,y:terrain.height(p.x,p.z)}});
  try{this.initial=manifests.some(m=>roadId(m.vehicleId))&&lanes.every((p,i)=>terrain.bridge?.(p.x,p.z).active&&fits(p,i))?lanes:findPairSpawns(anchor,ground,radii,fits);}
  catch(error){
   // A flight or shore arrival can leave the crew beside water or a narrow path.
   // Use the regular park start with the same footprint and clearance checks.
   const start=terrain.map?.spawn;
   if(!start||!this.cars.some(Boolean))throw error;
   this.initial=findPairSpawns({...start,y:terrain.height(start.x,start.z)},ground,radii,fits);
  }
  this.snapshots=this.initial.map(p=>({x:p.x,y:p.y,z:p.z}));
  this.grounds=manifests.map((_,i)=>this.playerTerrain(i));
  this.pending=manifests.map(()=>neutral());this.mounted=manifests.map(()=>true);
  this.hovers=manifests.map((m,i)=>{
   if(m.controller!=='HoverController'&&m.controller!=='CorleoController')return undefined;
   const obstacle:FlightObstacle=(o,d,max,half)=>this.peerHit(i,o,d,max,half);
   if(m.controller==='CorleoController')return new CorleoController(terrain as ParkTerrain,this.initial[i],obstacle);
   const flight=new HoverController(terrain as ParkTerrain,this.initial[i],obstacle,hoverProfileForVehicle(m.vehicleId,thrustPreview),isJetson(m.vehicleId));
   if(m.vehicleId==='patrol-hover')flight.setPatrolBike(true);
   return flight;
  });
  for(const hover of this.hovers){hover?.setMode('classic');if(hover instanceof CorleoController)hover.beginMount();}
  this.actors=manifests.map((m,i)=>{
   const s=this.initial[i],core=new RideCore(this.grounds[i],{profile:riderProfile(m.riderId),spawn:{position:{x:s.x,y:s.y,z:s.z},headingY:s.heading}});
   this.placeCar(i,s);
   setWheelProfile(core,m.vehicleId);
   // Recreate the balance springs after installing the selected handling coefficients.
   core.reset({position:{x:s.x,y:s.y,z:s.z},headingY:s.heading});return core;
  });
 }
 private carFits(seat:number,p:Spawn){return this.cars[seat]?.valid(p.x,p.z,p.heading,p.y)??true;}
 private placeCar(seat:number,p:Spawn){
  const car=this.cars[seat];if(!car)return;
  if(!car.reset(p.x,p.z,p.heading))throw new Error('Player '+(seat+1)+' needs clear pavement for the Cadillac.');
  car.engine=true;car.selectGear('D');
 }
 private forEachPeer(seat:number,visit:(p:Vec3,radius:number,id:string)=>void){
  this.snapshots.forEach((p,i)=>{
   if(i===seat){
    if(this.hovers?.[i]?.jetsonHull&&!this.mounted[i])visit(this.hovers[i]!.pose,JETSON_RADIUS,'own-parked-jetson');
    return;
   }
   const car=this.cars[i];
   const id='coop-p'+(i+1);
   if(car&&!this.mounted[i]){visit(p,COOP_RADIUS,id);visit(car.pose,this.radius(i),id+'-parked');}
   else if(this.hovers?.[i]?.jetsonHull&&!this.mounted[i]){visit(p,COOP_RADIUS,id);visit(this.hovers[i]!.pose,JETSON_RADIUS,id+'-parked');}
   else visit(p,this.radius(i),id);
  });
 }
 private peerHit(seat:number,o:Vec3,d:Vec3,max:number,width:number,out?:ObstacleHit){
  let nearest:number|null=null;
  this.forEachPeer(seat,(p,radius)=>{
   const top=radius===JETSON_RADIUS?JETSON_TOP:2.15;
   let hit=peerRay(o,d,max,p,radius+width,top);
   // Vertical flight and exit tests also need the peer cylinder's top and base.
   if((this.hovers?.[seat]?.jetsonHull||this.manifests[seat].vehicleId==='patrol-hover')&&d.y!==0&&d.x===0&&d.z===0&&Math.hypot(o.x-p.x,o.z-p.z)<radius+width){
    const a=(p.y-.18-o.y)/d.y,b=(p.y+top-o.y)/d.y;
    if(Math.max(a,b)>=0&&Math.min(a,b)<=max)hit=Math.max(0,Math.min(a,b));
   }
   if(hit!==null&&(nearest===null||hit<nearest)){
    nearest=hit;
    if(out)Object.assign(out,{distance:hit,halfExtentX:radius,halfExtentZ:radius});
   }
  });
  return nearest;
 }
 private carGround(seat:number):CarGround{
  const base=this.terrain;
  return {
   height:(x,z,y)=>base.height(x,z,y),land:(x,z,y)=>base.land(x,z,y),
   obstructed:(x,z,margin)=>base.obstructed(x,z,margin??0),
   bridge:(x,z)=>base.bridge?.(x,z)??{active:false,t:0,side:0},
   raycastObstacle:(o,d,max,half=0)=>{
    const world=base.raycastObstacle(o,d,max,half),peer=this.peerHit(seat,o,d,max,half);
    return world===null?peer:peer===null?world:Math.min(world,peer);
   }
  };
 }
 private syncCar(core:RideCore,p:CarPose){
  for(const pose of [core.current,core.previous,core.renderPose])Object.assign(pose,{x:p.x,y:p.y,z:p.z,headingY:p.heading,speed:p.speed,groundPitch:p.pitch,groundRoll:p.roll,footBlend:0,footMode:0,crashBlend:0});
 }
 private playerTerrain(seat:number):TerrainSampler{
  const base=this.terrain;
  return {
   sampleGround:(x,z,out,referenceY)=>base.sampleGround(x,z,out,referenceY),
   raycast:(origin,direction,max)=>base.raycast(origin,direction,max),
   navigationObstacles:(x,z,radius)=>{
    const items=[...(base.navigationObstacles?.(x,z,radius)??[])];
    this.forEachPeer(seat,(p,bodyRadius,id)=>{if(Math.hypot(x-p.x,z-p.z)<=radius+bodyRadius)items.push({id,...p,radius:bodyRadius,height:2,kind:'coop-rider',vx:0,vz:0,raycastSolid:true} satisfies NavigationObstacle);});
    return items;
   },
   raycastObstacle:(origin,direction,max,width=0,lateral,out)=>{
    const hit=base.raycastObstacle(origin,direction,max,width,lateral,out);
    return this.peerHit(seat,origin,direction,hit??max,COOP_RADIUS+.15+Math.max(0,width),out)??hit;
   }
  };
 }
 private atVehicle(seat:number,b:Vec3,range:number){
  const p=this.actors[seat].current,dx=b.x-p.x,dz=b.z-p.z,d=Math.hypot(dx,dz);
  if(d>range||Math.abs(p.y-b.y)>1)return false;
  return d<.05||this.terrain.raycastObstacle({x:p.x,y:p.y+1,z:p.z},{x:dx/d,y:0,z:dz/d},d,.22)===null;
 }
 clear(){this.accumulator=0;this.wingman.suspend();this.pending=this.actors.map(()=>neutral());for(const hover of this.hovers)hover?.stop();for(const car of this.cars)if(car){car.cancelCruise();car.pose.speed=0;}for(const core of this.actors)core.clearPendingActions();}
 recover(seat:Seat,near?:Spawn){
  this.wingman.reset();
  const core=this.actors[seat],own=core.current;
  const anchor=near??{x:own.x,y:own.y,z:own.z,heading:own.headingY};
  const nearPeer=(x:number,z:number)=>this.actors.some((a,i)=>{
   if(i===seat)return false;
   const clearance=this.radius(seat)+.8;
   const parked=!this.mounted[i]&&this.hovers[i]?.jetsonHull?this.hovers[i]!.pose:undefined;
   return Math.hypot(x-a.current.x,z-a.current.z)<clearance+(parked?COOP_RADIUS:this.radius(i))
    || (!!parked&&Math.hypot(x-parked.x,z-parked.z)<clearance+JETSON_RADIUS);
  });
  const ground:Ground=(x,z)=>({height:this.terrain.height(x,z),land:this.terrain.land(x,z),blocked:this.spawnBlocked(x,z,this.radius(seat),this.manifests[seat].controller==='HoverController')||nearPeer(x,z)});
  let safe:Spawn;
  const fits=(p:Spawn)=>this.carFits(seat,p);
  try{safe=findPairSpawns(anchor,ground,[this.radius(seat)],fits)[0];}
  catch{safe=findPairSpawns(this.initial[seat],ground,[this.radius(seat)],fits)[0];}
  core.reset({position:{x:safe.x,y:safe.y,z:safe.z},headingY:safe.heading});
  this.placeCar(seat,safe);
  this.hovers[seat]?.reset(safe.x,safe.z,safe.heading);this.mounted[seat]=true;
  this.snapshots[seat]={x:safe.x,y:safe.y,z:safe.z};this.pending[seat]=neutral();return safe;
 }
 private sharedBoost(){
  // Wingman is a deliberate two-flight-vehicle mode, never a force tether or an
  // implicit pairing of a larger crew. All geometry comes from real controllers.
  if(this.actors.length!==2||this.manifests.some(m=>m.controller!=='HoverController')){this.wingman.reset();return 0;}
  const riders=this.hovers.map((h,seat):WingmanRider=>{
   const hover=h!,p=hover.pose,input=this.pending[seat];
   return {id:this.manifests[seat].entityId,x:p.x,y:p.y,z:p.z,heading:p.heading,speed:p.speed,airborne:hover.flying&&!hover.landed&&hover.clearance>.3,active:this.mounted[seat]&&!input.hop&&!input.interact&&!input.recover&&hover.drive.gear!==0&&(input.clutch??0)<=.05,connected:true,requestBoost:input.wingman===true,brake:input.brake,throttle:input.throttle,collision:hover.collision};
  });
  return this.wingman.advance(STEP,riders,false,(follower,leader)=>{
   const dx=leader.x-follower.x,dy=leader.y-follower.y,dz=leader.z-follower.z,d=Math.hypot(dx,dy,dz);
   if(d<.001)return false;const origin={x:follower.x,y:follower.y+1,z:follower.z},direction={x:dx/d,y:dy/d,z:dz/d};
   const hit=this.terrain.raycastFlight?this.terrain.raycastFlight(origin,direction,d,.35):this.terrain.raycastObstacle(origin,direction,d,.35);
   return hit===null;
  }).boost;
 }
 /** One fixed schedule updates both actors from the same previous-tick contact data. */
 advance(seconds:number,inputs:readonly InputFrame[],paused=false,weather?:WeatherSnapshot,reducedMotion=false){
  if(!Number.isFinite(seconds)||seconds<0)throw new Error('Invalid co-op frame time.');
  if(inputs.length!==this.actors.length)throw new Error('Each player requires an independent input frame.');
  if(paused){this.clear();return this.actors.map(a=>a.renderPose);}
  for(let seat=0;seat<this.actors.length;seat++){
   const next=inputs[seat];this.pending[seat]={...next,throttle:clamp(next.throttle),steer:clamp(next.steer),hop:!!next.hop||this.pending[seat].hop,recover:!!next.recover||this.pending[seat].recover,interact:!!next.interact||this.pending[seat].interact,brake:!!next.brake,wingman:next.wingman===true,shift:next.shift||this.pending[seat].shift};
  }
  this.accumulator+=Math.min(seconds,.25);
  let steps=0;
  while(this.accumulator+1e-10>=STEP&&steps++<30){
   this.snapshots=this.actors.map(c=>({x:c.current.x,y:c.current.y,z:c.current.z}));
   const wingmanBoost=this.sharedBoost();
   for(let seat=0;seat<this.actors.length;seat++){
    const input=this.pending[seat],core=this.actors[seat];
    if(input.recover){this.recover(seat as Seat);continue;}
    const car=this.cars[seat];
    if(car&&this.mounted[seat]){
     const exit=input.interact?car.exitPoint():null;
     if(exit&&!this.snapshots.some((p,i)=>i!==seat&&Math.hypot(exit.x-p.x,exit.z-p.z)<this.radius(i)+.45)){
      car.selectGear('P');this.mounted[seat]=false;
      core.reset({position:exit,headingY:exit.heading});
      core.advance(STEP,{dismount:true,instantDismount:true});
     }else{
      this.syncCar(core,car.advance(STEP,{gas:Math.max(0,input.throttle),brake:Math.max(0,-input.throttle),steer:input.steer,handbrake:input.brake||input.hop}));
     }
     input.hop=input.recover=input.interact=false;continue;
    }
    if(car&&input.interact&&this.atVehicle(seat,car.pose,4)){
     this.mounted[seat]=true;car.selectGear('D');this.syncCar(core,car.pose);input.interact=false;continue;
    }
    const hover=this.hovers[seat];
    if(hover&&this.mounted[seat]){
     hover.drive.clutch=Math.max(0,Math.min(1,input.clutch??0));
     if(input.shift){const i=DRIVE_GEARS.indexOf(hover.drive.gear);hover.drive.select(DRIVE_GEARS[Math.max(0,Math.min(DRIVE_GEARS.length-1,i+Math.sign(input.shift)))],hover.landed);input.shift=0;}
     if(input.hop){if(hover.flying)hover.land();else hover.launch();}
     if(input.interact){if(hover instanceof CorleoController)hover.beginDismount();else{const exit=hover.exitPoint();if(exit){core.reset({position:{x:exit.x,y:exit.y,z:exit.z},headingY:exit.heading});core.advance(STEP,{dismount:true});this.mounted[seat]=false;}}}
     if(this.mounted[seat]){hover.advance(STEP,{throttle:input.throttle,steer:input.steer,lift:clamp(input.lift??0),brake:input.brake,clutch:input.clutch,boost:hover instanceof CorleoController&&(input.lift??0)>0,wingmanBoost,crawl:(input.lift??0)<0||(input.clutch??0)>.5,wind:weather?previewWeatherWind(hover.activeThrustProfile,weather,hover.pose.x,hover.pose.y,hover.pose.z):undefined,reducedMotion});const p=hover.pose;for(const pose of [core.current,core.previous,core.renderPose])Object.assign(pose,{x:p.x,y:p.y,z:p.z,headingY:p.heading,speed:p.speed,footBlend:0,footMode:0,crashBlend:0});
      if(hover instanceof CorleoController&&hover.dismountReady){const exit=hover.exitPoint();if(exit){core.reset({position:{x:exit.x,y:exit.y,z:exit.z},headingY:exit.heading});core.advance(STEP,{dismount:true});this.mounted[seat]=false;}}
     }
     input.hop=input.recover=input.interact=false;continue;
    }
    input.shift=0; // Never queue an on-foot gear press for the next mount.
    if(hover&&input.interact&&hover.landed&&this.atVehicle(seat,hover.pose,hover.jetsonHull?JETSON_EXIT_DISTANCE+.45:3)){this.mounted[seat]=true;core.reset({position:{x:hover.pose.x,y:hover.pose.y,z:hover.pose.z},headingY:hover.pose.heading});if(hover instanceof CorleoController)hover.beginMount();input.interact=false;continue;}
    const braking=input.brake?(Math.abs(core.current.speed)>.15?-Math.sign(core.current.speed):0):input.throttle;
    core.advance(STEP,{throttle:braking,steer:input.steer,hop:input.hop,hopHeld:input.hop,dismount:hover||car?false:input.interact});
    input.hop=input.recover=input.interact=false;
   }
   this.accumulator=Math.max(0,this.accumulator-STEP);
  }
  return this.actors.map(c=>c.renderPose);
 }
}
