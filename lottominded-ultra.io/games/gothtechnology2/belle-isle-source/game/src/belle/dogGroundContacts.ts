import type {ParkTerrain} from './terrain.ts';
import {getRockContactSurface,type RockContact,type RockVector} from './rockContacts.ts';
import type {DogWaterSample,DogWaterPoint,SwimmingDog,DogClamberPlan} from './dogSwimming.ts';

export const DOG_ROCK_LIMITS=Object.freeze({step:.28,minNormalY:Math.cos(55*Math.PI/180),traction:1.45,pawReach:.52,clamberRise:.46,clamberDrop:.70,clamberReach:.66});
export type DogPawContact=Readonly<{x:number;y:number;z:number;normal:RockVector;traction:number;id:string}>;
export type DogPawSurface=((x:number,z:number,originY:number,maxDrop:number)=>DogPawContact|null)&{footprintClearance?:(points:readonly RockVector[],originY:number,maxDrop:number)=>{lift:number;contact:DogPawContact}|null};
const up=Object.freeze({x:0,y:1,z:0});

/** Optional actor support is derived from the visible rock triangles. The
 * ordinary terrain height and collision volumes remain authoritative for all
 * existing callers. Only a reachable upward triangle can replace its own
 * conservative cylinder for this dog's next capsule sweep. */
export function createDogGroundContacts(terrain:ParkTerrain,radius=.28){
 function sample(x:number,z:number,referenceY?:number):DogWaterSample|null{
  if(!Number.isFinite(x+z))return null;
  const base=terrain.height(x,z,referenceY);if(!terrain.land(x,z,referenceY)||!Number.isFinite(base))return null;
  const originY=Math.max(base,referenceY??base)+DOG_ROCK_LIMITS.step;
  const rocks=getRockContactSurface(terrain),hit=rocks?.sample(x,z,originY,originY-base+.01)??null;
  if(hit&&hit.y>base+.005){
   if(hit.normal.y<DOG_ROCK_LIMITS.minNormalY||hit.y>(referenceY??base)+DOG_ROCK_LIMITS.step+1e-6)return null;
   if(terrain.obstructedWithRockSupport(x,z,radius,[hit.collider]))return null;
   return{floor:hit.y,surface:0,wet:false,dx:-hit.normal.x/hit.normal.y,dz:-hit.normal.z/hit.normal.y,tag:'Rock-Surface',normal:hit.normal,support:hit,traction:hit.traction};
  }
  if(rocks?.sample(x,z,originY+3,3))return null;
  if(terrain.obstructed(x,z,radius)){
   // A conservative cylinder includes a margin outside the visible stone.
   // A reachable paw contact at that margin may authorize its own proxy,
   // while the body stays on real ground and exact chest rays remain solid.
   if(!rocks)return null;
   for(let i=0;i<8;i++){
    const angle=i*Math.PI/4,contact=rocks.sample(x+Math.sin(angle)*radius,z+Math.cos(angle)*radius,originY+3,originY+3-base+.01);
    if(!contact||terrain.obstructedWithRockSupport(x,z,radius,[contact.collider]))continue;
    let bodyClear=true;
    for(const lift of [.22,.45,.75])for(let axis=0;axis<4;axis++){
     const a=axis*Math.PI/4,nx=Math.cos(a),nz=Math.sin(a);
     if(rocks.raycast({x:x-nx*radius,y:base+lift,z:z-nz*radius},{x:nx,y:0,z:nz},radius*2)){bodyClear=false;break;}
    }
    if(bodyClear)return{floor:base,surface:0,wet:false,dx:0,dz:0,tag:'Ground',normal:up,traction:1,support:contact};
   }
   return null;
  }
  return{floor:base,surface:0,wet:false,dx:0,dz:0,tag:'Ground',normal:up,traction:1};
 }
 /** A foot is grounded by a real downward contact query. The same query
  * reaches ordinary ground after the paw leaves the exact rock silhouette. */
 const paw:DogPawSurface=(x,z,originY,maxDrop)=>{
  if(![x,z,originY,maxDrop].every(Number.isFinite)||maxDrop<0||!terrain.land(x,z,originY))return null;
  const base=terrain.height(x,z,originY),rocks=getRockContactSurface(terrain),hit=rocks?.sample(x,z,originY,maxDrop)??null;
  if(hit&&hit.y>=base-.005)return hit;
  // Ground hidden underneath a solid is never a valid fallback foot contact.
  if(rocks?.sample(x,z,originY+2,2))return null;
  if(base>originY+1e-6||base<originY-maxDrop-1e-6)return null;
  const d=.12,dx=(terrain.height(x+d,z,originY)-terrain.height(x-d,z,originY))/(2*d),dz=(terrain.height(x,z+d,originY)-terrain.height(x,z-d,originY))/(2*d),length=Math.hypot(dx,1,dz);
  return{x,y:base,z,normal:{x:-dx/length,y:1/length,z:-dz/length},traction:1,id:'ground'};
 };
 paw.footprintClearance=(points,originY,maxDrop)=>getRockContactSurface(terrain)?.footprintClearance(points,originY,maxDrop)??null;
 function clear(from:RockVector,to:RockVector,bodyRadius:number){
  const first=sample(from.x,from.z,from.y),last=sample(to.x,to.z,to.y),supports:RockContact[]=[];
  for(const contact of [first?.support,last?.support])if(contact&&!supports.some(s=>s.id===contact.id))supports.push(contact);
  return clearWithContacts(from,to,bodyRadius,supports);
 }
 function clearWithContacts(from:RockVector,to:RockVector,bodyRadius:number,supports:readonly RockContact[]){
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,length=Math.hypot(dx,dy,dz);if(length<1e-8)return true;
  const centers=supports.map(s=>s.collider),direction={x:dx/length,y:dy/length,z:dz/length};
  for(const lift of [.34,.68]){
   const origin={x:from.x,y:from.y+lift,z:from.z};
   const hit=centers.length?terrain.raycastWithRockSupport(origin,direction,length,bodyRadius,centers):terrain.raycastCamera(origin,direction,length,bodyRadius);
   if(hit!==null&&hit<=length+1e-6)return false;
  }
  const rocks=getRockContactSurface(terrain);if(!rocks)return true;
  // Exact geometry remains a second collision authority after the selective
  // cylinder exemption. Side tracks cover the dog's width; an overhang or
  // steep protrusion cannot be traversed just because its base is walkable.
  const horizontal=Math.hypot(dx,dz),sx=horizontal?dz/horizontal:1,sz=horizontal?-dx/horizontal:0;
  for(const side of [-1,0,1])for(const lift of [.34,.68]){
   const offset=side*bodyRadius,origin={x:from.x+sx*offset,y:from.y+lift,z:from.z+sz*offset};
   const hit=rocks.raycast(origin,direction,length);if(hit&&hit.distance<=length+1e-6)return false;
  }
  return true;
 }
 function rockAhead(from:DogWaterPoint,towards:DogWaterPoint){
  const rocks=getRockContactSurface(terrain),dx=towards.x-from.x,dz=towards.z-from.z,length=Math.hypot(dx,dz);if(!rocks||length<1e-8)return false;
  const y=from.y??terrain.height(from.x,from.z);
  return !!rocks.raycast({x:from.x,y:y+.3,z:from.z},{x:dx/length,y:0,z:dz/length},Math.min(3.5,length));
 }
 function clamber(from:SwimmingDog,towards:DogWaterPoint):DogClamberPlan|null{
  const rocks=getRockContactSurface(terrain),startSupport=sample(from.x,from.z,from.y),dx=towards.x-from.x,dz=towards.z-from.z,length=Math.hypot(dx,dz);
  if(!rocks||!startSupport||startSupport.wet||Math.abs(from.y-startSupport.floor)>.04||length<.24)return null;
  const nx=dx/length,nz=dz/length,start={x:from.x,y:from.y,z:from.z};
  // The reach is bounded by the actual foreleg chain plus its shoulder offset.
  // Only a supported upward landing can initiate this short, visible climb.
  for(const reach of [.34,.44,.54,DOG_ROCK_LIMITS.clamberReach,.80,.96]){
   if(reach>length+.05)break;const x=from.x+nx*reach,z=from.z+nz*reach;
   const hit=rocks.sample(x,z,from.y+DOG_ROCK_LIMITS.clamberRise,DOG_ROCK_LIMITS.clamberRise+DOG_ROCK_LIMITS.clamberDrop);
   const ground=!hit&&startSupport.support&&terrain.land(x,z,from.y)?terrain.height(x,z,from.y):null;
   const target=hit??(ground!==null?{x,y:ground,z,normal:up,id:'ground',traction:1}:null);
   if(!target||target.normal.y<DOG_ROCK_LIMITS.minNormalY||Math.abs(target.y-from.y)<.055||target.y-from.y>DOG_ROCK_LIMITS.clamberRise||from.y-target.y>DOG_ROCK_LIMITS.clamberDrop)continue;
   const descending=target.y<from.y-.1;if(!descending&&reach>DOG_ROCK_LIMITS.clamberReach)continue;
   const contacts=[startSupport.support,hit].filter((h):h is RockContact=>!!h),centers=contacts.map(h=>h.collider);
   if(terrain.obstructedWithRockSupport(x,z,radius,centers)||ground!==null&&!sample(x,z,ground))continue;
   let supported=true;
   for(const side of [-1,1]){
    const foot=paw(x+nz*.14*side,z-nx*.14*side,target.y+.24,.50);
    if(!foot||foot.normal.y<DOG_ROCK_LIMITS.minNormalY||Math.abs(foot.y-target.y)>.24){supported=false;break;}
   }
   // A descent must clear the rear paws as well as the body center before
   // landing. Shortening this footprint would leave the hind feet inside the
   // stone even though the front feet had reached the ground.
   if(descending&&ground!==null)for(const heading of [from.heading,Math.atan2(nx,nz)])for(const along of [-.68,.45])for(const side of [-1,0,1]){
    // Envelope includes the actual skinned hind heel/toe, not only its ankle
    // pivot, and both headings while the body completes its turn.
    const fx=Math.sin(heading),fz=Math.cos(heading),foot=paw(x+fx*along+fz*.20*side,z+fz*along-fx*.20*side,target.y+.25,.5);
    if(!foot||foot.normal.y<DOG_ROCK_LIMITS.minNormalY||Math.abs(foot.y-target.y)>.24)supported=false;
   }
   if(!supported)continue;const landing={x,y:target.y,z};
   if(!clearWithContacts(start,landing,radius,contacts))continue;
   return{start,landing,normal:target.normal,supportId:target.id,traction:target.traction,
    clear(a,b){
     const current=rocks.sample(landing.x,landing.z,landing.y+.025,.05);
     const valid=hit?!!current&&current.id===hit.id&&Math.abs(current.y-landing.y)<.025:terrain.land(landing.x,landing.z,landing.y)&&Math.abs(terrain.height(landing.x,landing.z,landing.y)-landing.y)<.025;
     return valid&&clearWithContacts(a,b,radius,contacts);
    },
    settle(px,pz,reference){const contact=paw(px,pz,reference+.48,1);return contact?.y??null;}
   };
  }
  return null;
 }
 return{sample,paw,clear,clamber,rockAhead};
}
