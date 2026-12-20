import type {CompanionSurface} from './companionSurface.ts';
import {DOG_WATER_LIMITS as limits,dogEntryPoint,inDogSwimLane,type DogSwimEntry} from './dogSwimming.ts';

type Point={x:number;z:number};
type Route={entry:DogSwimEntry;beach:Point;water:Point;inLane:boolean};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);

// Look only at mapped, graded beaches. Pick an entry close to the dog
// even on long edges, leaving a margin at each corner of the shoreline.
function candidates(surface:CompanionSurface,dog:Point,anchor:Point){
 const entries:DogSwimEntry[]=[];
 for(const beach of surface.terrain.beaches){
  const reach=limits.entryReach;
  if(dog.x<beach.minX-reach||dog.x>beach.maxX+reach||dog.z<beach.minZ-reach||dog.z>beach.maxZ+reach)continue;
  for(const {a,b} of beach.waterside){
   const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
   if(length<5)continue;
   const u=((dog.x-a[0])*dx+(dog.z-a[1])*dz)/length;
   for(const shift of [0,-4,4]){
    const t=Math.max(2,Math.min(length-2,u+shift))/length;
    const x=a[0]+dx*t,z=a[1]+dz*t;
    if(distance(dog,{x,z})>reach||distance(anchor,{x,z})>reach)continue;
    entries.push({x,z,id:beach.id,nx:dz/length,nz:-dx/length,distance:limits.swimDistance});
   }
  }
 }
 return entries.sort((a,b)=>distance(dog,a)-distance(dog,b)).slice(0,4);
}

// This is a command-time check only. The live follower still runs its
// normal terrain sweeps on every step, including the return to dry land.
function clear(surface:CompanionSurface,a:Point,b:Point,land:boolean){
 const d=distance(a,b),dx=b.x-a.x,dz=b.z-a.z;
 let y=surface.floor(a.x,a.z);
 if(!Number.isFinite(y)||surface.depth>0||surface.rock)return false;
 if(d<.01)return true;
 const origin={x:a.x,y:y+.48,z:a.z},dir={x:dx/d,y:0,z:dz/d};
 if(surface.raycastObstacle(origin,dir,d,limits.radius)!=null)return false;
 const steps=Math.ceil(d/.5);
 let wet=false;
 for(let i=1;i<=steps;i++){
  const floor=surface.floor(a.x+dx*i/steps,a.z+dz*i/steps);
  if(!Number.isFinite(floor)||surface.rock||Math.abs(y-floor)>.48)return false;
  if(surface.depth>0){
   if(land||!wet&&surface.depth>.32)return false;
   wet=true;
  }else if(wet)return false;
  y=floor;
 }
 return land||surface.depth>=.6;
}

function plan(surface:CompanionSurface,dog:Point,anchor:Point):Route|undefined{
 if(!Number.isFinite(dog.x+dog.z+anchor.x+anchor.z))return;
 for(const entry of candidates(surface,dog,anchor)){
  const probe=dogEntryPoint(entry,1);
  surface.floor(probe.x,probe.z);
  if(!surface.depth){entry.nx*=-1;entry.nz*=-1;}
  const beach=dogEntryPoint(entry,-limits.entryInset),water=dogEntryPoint(entry,entry.distance);
  if(!clear(surface,beach,water,false))continue;
  // A follower already wading on this exact checked segment can continue
  // straight out instead of walking backwards onto sand first.
  const across=(dog.x-entry.x)*entry.nz-(dog.z-entry.z)*entry.nx;
  const inLane=Math.abs(across)<.1&&inDogSwimLane(entry,dog.x,dog.z);
  if(inLane||clear(surface,dog,beach,true))return{entry,beach,water,inLane};
 }
}

/** Waypoints only. ElmwoodCompanion owns movement, CompanionSurface owns
 * buoyancy and the existing live swim rig owns paddling and coat wetness. */
export class GoSwim{
 private route?:Route;
 private phase:'approach'|'outbound'|'treading'|'returning'='approach';
 private remaining=0;
 private nearest=Infinity;
 private stalled=0;
 private notice='';
 private readonly surface:CompanionSurface;
 constructor(surface:CompanionSurface){this.surface=surface;}
 get active(){return !!this.route;}
 get goal(){return this.phase==='approach'||this.phase==='returning'?this.route?.beach:this.route?.water;}
 get label(){
  if(!this.route)return this.notice;
  if(this.phase==='approach')return 'Heading to the beach';
  if(this.phase==='returning')return 'Returning to shore';
  if(this.phase==='treading')return 'Paddling in place · Come to recall';
  return 'Going for a swim';
 }
 start(dog:Point,anchor:Point){
  if(this.active)return false;
  const {rock,depth}=this.surface;
  try{this.route=plan(this.surface,dog,anchor);}
  finally{this.surface.rock=rock;this.surface.depth=depth;}
  this.notice=this.route?'':'Move closer to a clear, shallow beach to swim.';
  this.remaining=35;this.setPhase(this.route?.inLane?'outbound':'approach');
  return this.active;
 }
 cancel(){this.route=undefined;this.notice='';}
 returnToShore(){
  if(!this.route||this.phase==='approach')this.cancel();
  else if(this.phase!=='returning')this.setPhase('returning');
 }
 private setPhase(phase:GoSwim['phase']){
  this.phase=phase;this.stalled=0;this.nearest=Infinity;
 }
 advance(dog:Point,anchor:Point,seconds:number){
  const route=this.route,goal=this.goal;
  if(!route||!goal||!Number.isFinite(seconds)||seconds<=0)return;
  this.remaining-=seconds;
  if(this.phase!=='returning'&&(this.remaining<=0||distance(anchor,route.entry)>limits.entryReach)){
   this.returnToShore();return;
  }
  const d=distance(dog,goal);
  if(d<.24){
   if(this.phase==='approach')this.setPhase('outbound');
   else if(this.phase==='outbound')this.setPhase('treading');
   else if(this.phase==='returning')this.cancel();
   return;
  }
  if(d<this.nearest-.06){this.nearest=d;this.stalled=0;}
  else this.stalled+=seconds;
  // A newly obstructed lane must not leave the dog trying forever.
  if(this.stalled>2||!Number.isFinite(d)||this.phase!=='approach'&&!inDogSwimLane(route.entry,dog.x,dog.z)){
   if(this.phase==='returning')this.cancel();else this.returnToShore();
  }
 }
}
