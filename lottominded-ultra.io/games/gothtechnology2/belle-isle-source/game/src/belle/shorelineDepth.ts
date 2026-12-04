import {makeBeachProfiles} from './beachProfile.ts';
import type {ParkMap,Point} from './terrain.ts';

/** Authored beach continuation for rendering and companion swimming. This is
 * deliberately separate from the surveyed Seabreacher navigation/depth grid. */
export const BEACH_SHELF_EXTENT=36;
export type BeachShelfSample={depth:number;bedHeight:number;shoreDistance:number;beachId:string};
export function segmentDistance(x:number,z:number,a:Point,b:Point){
 const dx=b[0]-a[0],dz=b[1]-a[1],length2=dx*dx+dz*dz;
 const t=length2?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/length2)):0;
 return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);
}
export function beachShelfDepth(distance:number){
 const d=Math.max(0,Math.min(BEACH_SHELF_EXTENT,Number.isFinite(distance)?distance:0));
 return .12+d*.085+d*d*.0015;
}
export function shorelineAlpha(depth:number,viewCosine=1){
 const d=Math.max(0,Number.isFinite(depth)?depth:0),c=Math.max(.15,Math.min(1,Math.abs(viewCosine)));
 const fresnel=.02+.98*(1-c)**5;
 return Math.min(1,1-Math.exp(-.55*d/c)*(1-fresnel));
}
export function createBeachShelf(map:ParkMap,isWater:(x:number,z:number)=>boolean){
 const profiles=makeBeachProfiles({...map,areas:map.areas??[]}).filter(p=>p.waterside.length);
 function sample(x:number,z:number):BeachShelfSample|null{
  if(!Number.isFinite(x)||!Number.isFinite(z))return null;
  let best=Infinity,id='';
  for(const p of profiles){
   if(x<p.minX-BEACH_SHELF_EXTENT||x>p.maxX+BEACH_SHELF_EXTENT||z<p.minZ-BEACH_SHELF_EXTENT||z>p.maxZ+BEACH_SHELF_EXTENT)continue;
   for(const edge of p.waterside){const d=segmentDistance(x,z,edge.a,edge.b);if(d<best){best=d;id=p.id;}}
  }
  if(best>BEACH_SHELF_EXTENT||!isWater(x,z))return null;
  const depth=beachShelfDepth(best);return {depth,bedHeight:-depth,shoreDistance:best,beachId:id};
 }
 return {profiles,sample};
}
export type BeachShelf=ReturnType<typeof createBeachShelf>;
