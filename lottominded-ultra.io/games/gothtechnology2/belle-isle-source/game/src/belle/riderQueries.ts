import type {ParkTerrain} from './terrain.ts';

/** Use the same conservative swept-footprint query as the vehicles. Each
 * synchronous advance sees fresh boxes, including newly streamed buildings.
 * A long ray or a teleport outside the window uses the full terrain query. */
export function riderQueries(terrain:ParkTerrain){
 type Ray=ParkTerrain['raycastObstacle'];
 let scoped=false,inFrame=false,local:Ray|undefined;
 const sampler={
  // RideCore scopes all 120 Hz substeps together. Share that window with
  // ground samples and casts, including when an advance exits early.
  beginRideFrame(x:number,z:number){
   const before=inFrame,release=terrain.beginRideFrame(x,z);
   inFrame=true;
   return ()=>{inFrame=before;release();};
  },
  sampleGround:terrain.sampleGround.bind(terrain),
  raycast:terrain.raycast.bind(terrain),
  raycastObstacle(...args:Parameters<Ray>){
   if(inFrame||!scoped)return terrain.raycastObstacle(...args);
   local??=terrain.footprintClearance(args[0].x,args[0].z,12).raycast;
   return local(...args);
  }
 };
 function advance<T>(step:()=>T){
  const previous=scoped;
  scoped=true;local=undefined;
  try{return step();}
  finally{local=undefined;scoped=previous;}
 }
 return {sampler,advance};
}
