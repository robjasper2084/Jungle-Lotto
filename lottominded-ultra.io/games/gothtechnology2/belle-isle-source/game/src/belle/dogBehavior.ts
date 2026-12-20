import {dogWaterPathClear,type DogWaterEnvironment,type DogWaterPoint,type SwimmingDog} from './dogSwimming.ts';
import {advanceDogClamber,beginDogClamber,cancelDogClamber,dogIsClambering} from './dogRockLocomotion.ts';

export type PetCommand='fetch'|'follow'|'sit'|'stay'|'lay'|'come'|'chase'|'swim'|'shore'|'bark';
export type DogBehaviorMode='follow'|'sit'|'stay'|'lay'|'come'|'chase'|'swim';
export type PetCoordinate=DogWaterPoint&{headingY:number;speed:number;y:number};
export const DOG_BEHAVIOR_HZ=15,DOG_CHASE_INTERVAL=.2;
const commands=new Set<PetCommand>(['fetch','follow','sit','stay','lay','come','chase','swim','shore','bark']);
/** Commands carry intent only. Coordinates, targets and code cannot be supplied
 * by a DOM event; those always come from the authoritative game simulation. */
export function readPetCommand(detail:unknown):PetCommand|null{
 if(!detail||typeof detail!=='object'||Array.isArray(detail))return null;
 const object=detail as Record<string,unknown>,prototype=Object.getPrototypeOf(object);
 if(prototype!==Object.prototype&&prototype!==null)return null;
 const descriptor=Object.getOwnPropertyDescriptor(object,'command');if(!descriptor||!('value'in descriptor)||typeof descriptor.value!=='string'||descriptor.value.length>16)return null;
 const raw=descriptor.value.toLowerCase().trim(),command=raw==='down'||raw==='lie'?'lay':raw;
 return commands.has(command as PetCommand)?command as PetCommand:null;
}

export class DogBehavior {
 mode:DogBehaviorMode='follow';generation=0;targetId:string|null=null;behaviorTicks=0;chaseRequests=0;blocked=false;
 private anchor:{x:number;z:number;heading:number}|null=null;
 private player:PetCoordinate={x:0,y:0,z:0,headingY:0,speed:0};private elapsed=0;private nextTick=1/DOG_BEHAVIOR_HZ;private nextChase=0;
 private path:DogWaterPoint[]=[];private index=0;
 get locked(){return this.anchor!==null;}
 get chasing(){return this.mode==='chase'&&this.targetId!==null&&!this.locked;}
 get recallCoordinate(){return Object.freeze({x:this.player.x,y:this.player.y,z:this.player.z});}
 get lock(){return this.anchor?Object.freeze({...this.anchor}):null;}
 get waypoint(){return this.path[this.index]??null;}
 observePlayer(player:PetCoordinate){if([player.x,player.y,player.z,player.headingY,player.speed].every(Number.isFinite))this.player={...player};}
 issue(command:PetCommand,dog:SwimmingDog){
  if(command==='bark')return true;
  // Hold commands can replace the posture but never move an existing anchor.
  if(command==='sit'||command==='stay'||command==='lay'){
   cancelDogClamber(dog);
   this.anchor??={x:dog.x,z:dog.z,heading:dog.heading};this.mode=command;this.invalidate();this.enforce(dog,0);return true;
  }
  const release=command==='come'||command==='chase';
  if(this.locked&&!release)return false;
  if(release)this.anchor=null;
  cancelDogClamber(dog);
  this.mode=command==='shore'?'come':command==='fetch'?'follow':command;this.invalidate();return true;
 }
 private invalidate(){this.generation++;this.targetId=null;this.path=[];this.index=0;this.blocked=false;this.nextChase=this.elapsed;}
 interruptPlanning(){this.invalidate();}
 reset(){this.anchor=null;this.mode='follow';this.invalidate();this.nextTick=this.elapsed+1/DOG_BEHAVIOR_HZ;}
 tick(seconds:number){
  this.elapsed+=Number.isFinite(seconds)?Math.max(0,Math.min(.25,seconds)):0;
  if(this.elapsed+1e-9<this.nextTick)return false;
  // One decision only after a long frame; never an unbounded catch-up loop.
  this.nextTick=this.elapsed+1/DOG_BEHAVIOR_HZ;this.behaviorTicks++;return true;
 }
 chaseDue(){if(this.mode!=='chase'||this.locked||this.elapsed+1e-9<this.nextChase)return false;this.nextChase=this.elapsed+DOG_CHASE_INTERVAL;this.chaseRequests++;return true;}
 acceptRoute(generation:number,targetId:string|null,path:readonly DogWaterPoint[],blocked=false){
  if(generation!==this.generation||this.mode!=='chase'||this.locked)return false;
  if(path.some(p=>![p.x,p.z].every(Number.isFinite)))return false;
  this.targetId=targetId;this.path=path.map(p=>({x:p.x,z:p.z}));this.index=0;this.blocked=blocked;return true;
 }
 advanceWaypoint(dog:DogWaterPoint){while(this.index<this.path.length&&Math.hypot(this.path[this.index].x-dog.x,this.path[this.index].z-dog.z)<.32)this.index++;}
 desired(anchor:DogWaterPoint):DogWaterPoint|null{
  if(this.locked||this.mode==='swim')return null;
  if(this.mode==='chase')return this.waypoint;
  if(this.mode==='come')return{x:this.player.x,z:this.player.z};
  return{x:anchor.x+Math.cos(this.player.headingY)*1.35,z:anchor.z-Math.sin(this.player.headingY)*1.35};
 }
 enforce(dog:SwimmingDog,dt:number){
  const blend=1-Math.exp(-Math.max(0,dt)*8);
  if(this.anchor){dog.x=this.anchor.x;dog.z=this.anchor.z;dog.heading=this.anchor.heading;dog.speed=0;}
  const lay=this.mode==='lay'?1:0,sit=this.mode==='sit'||this.mode==='stay'?1:0;
  dog.lie+=(lay-dog.lie)*blend;dog.sit+=(sit-dog.sit)*blend;
 }
}

/** Local avoidance chooses a collision-checked steering segment at 15 Hz.
 * Chase itself uses the worker path; this helper never searches a route. */
export function dogDirectSteering(env:DogWaterEnvironment,from:DogWaterPoint,goal:DogWaterPoint){
 const dx=goal.x-from.x,dz=goal.z-from.z,distance=Math.hypot(dx,dz);if(distance<.9)return null;
 const direction=Math.atan2(dx,dz),reach=Math.min(3.5,distance);
 if(env.rockAhead?.(from,goal)||'rockSupport'in from&&from.rockSupport){
  const straight={x:from.x+Math.sin(direction)*reach,z:from.z+Math.cos(direction)*reach};if(dogWaterPathClear(env,from,straight))return straight;
  if('heading'in from){const climb=env.clamber?.(from as SwimmingDog,goal);if(climb){beginDogClamber(from as SwimmingDog,climb);return{x:climb.landing.x,z:climb.landing.z};}}
  for(const length of [1.2,.65,.30]){
   if(length>distance)continue;const p={x:from.x+Math.sin(direction)*length,z:from.z+Math.cos(direction)*length};
   if(dogWaterPathClear(env,from,p))return p;
  }
  if(!('rockSupport'in from&&from.rockSupport)){
   let low=0,high=Math.min(.30,distance);
   for(let i=0;i<8;i++){
    const length=(low+high)*.5,p={x:from.x+Math.sin(direction)*length,z:from.z+Math.cos(direction)*length};
    if(dogWaterPathClear(env,from,p))low=length;else high=length;
   }
   if(low>.0002)return{x:from.x+Math.sin(direction)*low,z:from.z+Math.cos(direction)*low,stopRadius:.0001};
  }
 }
 for(const turn of [0,.55,-.55,1,-1,1.4,-1.4]){
  const p={x:from.x+Math.sin(direction+turn)*reach,z:from.z+Math.cos(direction+turn)*reach};
  if(dogWaterPathClear(env,from,p))return p;
 }
 if('rockSupport'in from&&from.rockSupport&&'heading'in from)for(const turn of [.28,-.28,.55,-.55,1,-1]){
  const p={x:from.x+Math.sin(direction+turn)*reach,z:from.z+Math.cos(direction+turn)*reach},climb=env.clamber?.(from as SwimmingDog,p);
  if(climb){beginDogClamber(from as SwimmingDog,climb);return{x:climb.landing.x,z:climb.landing.z};}
 }
 return null;
}

/** Frame-rate movement remains separate from the 15 Hz decision loop. Every
 * increment is swept against real solids; worker replies grant no collision
 * exemption and never directly assign the dog's position. */
export function moveDogNavigation(dog:SwimmingDog,goal:DogWaterPoint|null,seconds:number,env:DogWaterEnvironment,maxSpeed=4.2,stop=.12){
 const dt=Number.isFinite(seconds)?Math.max(0,Math.min(.1,seconds)):0;if(!dt)return false;
 if(!goal){cancelDogClamber(dog);dog.speed=0;return false;}
 if(dogIsClambering(dog))return advanceDogClamber(dog,goal,dt,env);
 if(goal.stopRadius!==undefined)stop=Math.max(0,Math.min(stop,goal.stopRadius));
 const dx=goal.x-dog.x,dz=goal.z-dog.z,distance=Math.hypot(dx,dz),sample=env.sample(dog.x,dog.z,dog.y);if(!sample){dog.speed=0;return false;}
 // High-friction contacts keep the body supported on a valid slope. A
 // measured rock normal also reduces speed before the next exact sweep.
 const slopeSpeed=sample.tag==='Rock-Surface'?maxSpeed*Math.max(.35,(sample.normal?.y??1)*.65):maxSpeed;
 const desired=Math.min(sample.wet?1.45:slopeSpeed,Math.max(0,distance-stop)*3.5);dog.speed+=(desired-dog.speed)*(1-Math.exp(-dt*8*(sample.traction??1)));
 const amount=Math.min(Math.max(0,distance-stop),dog.speed*dt);if(amount<1e-6){dog.speed=0;return false;}
 let to={x:dog.x+dx/distance*amount,z:dog.z+dz/distance*amount};
 if(!dogWaterPathClear(env,dog,to)){
  if(advanceDogClamber(dog,goal,dt,env))return true;
  // A longer frame must not stop centimetres before the same reachable ledge
  // a shorter frame can approach. Find only the already-clear prefix; every
  // trial retains center/shoulder support and the complete physical sweep.
  if(!env.rockAhead?.(dog,goal)&&!dog.rockSupport){dog.speed=0;return false;}
  let low=0,high=amount;
  for(let i=0;i<8;i++){
   const length=(low+high)*.5,p={x:dog.x+dx/distance*length,z:dog.z+dz/distance*length};
   if(dogWaterPathClear(env,dog,p))low=length;else high=length;
  }
  if(low<.0001){dog.speed=0;return false;}
  to={x:dog.x+dx/distance*low,z:dog.z+dz/distance*low};dog.speed=0;
 }
 dog.x=to.x;dog.z=to.z;const heading=Math.atan2(dx,dz),turn=Math.atan2(Math.sin(heading-dog.heading),Math.cos(heading-dog.heading));dog.heading+=turn*(1-Math.exp(-dt*10));
 const next=env.sample(to.x,to.z,dog.y)!;if(!next.wet){
  dog.y=next.floor;const sine=Math.sin(dog.heading),cosine=Math.cos(dog.heading);
  dog.groundPitch=-Math.atan(next.dx*sine+next.dz*cosine);dog.groundRoll=Math.atan(next.dx*cosine-next.dz*sine);
 }dog.rockSupport=next.tag==='Rock-Surface'?next.support?.id??null:null;dog.rockTraction=next.traction??1;dog.rockNormal=next.normal??null;dog.clamberBlend=0;return true;
}
