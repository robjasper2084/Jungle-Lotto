import {makeBeachProfiles} from './beachProfile.ts';
import type {ParkTerrain} from './terrain.ts';
import type {DisplayedWaterSurface} from './displayedWater.ts';
import {createBeachShelf} from './shorelineDepth.ts';
import {createDogGroundContacts} from './dogGroundContacts.ts';
import {DOG_WATER_LIMITS,dogEntryPoint,dogWaterPathClear,type DogWaterEnvironment,type DogSwimEntry} from './dogSwimming.ts';

/** A local navigation graph joins dry mapped beach, the visible graded shelf,
 * and a bounded swimming lane. Inland ponds and ungraded/quay edges have no
 * entry edge. The ordinary rider and vessel collision boundaries are intact. */
export function createDogSwimmingNavigation(terrain:ParkTerrain,surface:DisplayedWaterSurface){
 const shelf=createBeachShelf(terrain.map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 const ground=createDogGroundContacts(terrain,DOG_WATER_LIMITS.radius);
 const environment:DogWaterEnvironment={
  sample(x,z,referenceY){
   if(!Number.isFinite(x+z))return null;
   const water=surface.sample(x,z);
   if(!surface.isWater(x,z))return ground.sample(x,z,referenceY);
   if(terrain.obstructed(x,z,DOG_WATER_LIMITS.radius))return null;
   const bed=shelf.sample(x,z);if(!bed||water.datum!==0)return null;
   return{floor:bed.bedHeight,surface:water.height,wet:true,dx:water.dx,dz:water.dz,tag:'Water-Surface'};
  },
  clear:ground.clear,clamber:ground.clamber,rockAhead:ground.rockAhead
 };
 const entries:DogSwimEntry[]=[];
 for(const profile of makeBeachProfiles(terrain.map))for(const edge of profile.waterside){
  const dx=edge.b[0]-edge.a[0],dz=edge.b[1]-edge.a[1],length=Math.hypot(dx,dz);if(length<5)continue;
  const count=Math.max(1,Math.ceil(length/12));
  for(let i=0;i<count;i++){
   const t=(i+.5)/count,x=edge.a[0]+dx*t,z=edge.a[1]+dz*t;
   const nx=dz/length,nz=-dx/length;
   const side=surface.isWater(x+nx,z+nz)?1:surface.isWater(x-nx,z-nz)?-1:0;if(!side)continue;
   const entry:DogSwimEntry={id:profile.id+':'+entries.length,x,z,nx:nx*side,nz:nz*side,distance:DOG_WATER_LIMITS.swimDistance};
   const land=dogEntryPoint(entry,-DOG_WATER_LIMITS.entryInset),out=dogEntryPoint(entry,entry.distance),ls=environment.sample(land.x,land.z),ws=environment.sample(out.x,out.z);
   if(!ls||ls.wet||!ws?.wet||ws.surface-ws.floor<.60||!dogWaterPathClear(environment,land,out,false,entry))continue;
   entries.push(entry);
  }
 }
 return{entries,environment,pawSurface:ground.paw};
}
