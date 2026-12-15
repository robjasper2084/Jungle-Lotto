import type {ParkTerrain} from './terrain.ts';
import {swimDepth} from './swimDepth.ts';

export type RiverBedBounds={minX:number;maxX:number;minZ:number;maxZ:number};
/** Conservative depth for the existing game-authored swimShelf mesh, not a
 * NOAA survey. Any intersecting triangle is bounded by its shallowest vertex.
 * The off-shelf rendered bed is -5.52 m; retain the existing 5.5 m swim limit. */
export function createAuthoredRiverBed(terrain:Pick<ParkTerrain,'beaches'>,canyonDepth?:(bounds:RiverBedBounds)=>number|null){
 const patches=terrain.beaches.filter(b=>b.waterside.length).map(b=>{
  const x=b.minX-27,z=b.minZ-27,nx=Math.ceil((b.maxX+27-x)/2),nz=Math.ceil((b.maxZ+27-z)/2);
  const cache=new Map<number,number>();
  const vertex=(i:number,j:number)=>{
   const key=j*(nx+1)+i,known=cache.get(key);if(known!==undefined)return known;
   const depth=Math.fround(swimDepth(terrain,x+i*2,z+j*2));cache.set(key,depth);return depth;
  };
  return{x,z,nx,nz,vertex};
 });
 return (b:RiverBedBounds)=>{
  if(![b.minX,b.maxX,b.minZ,b.maxZ].every(Number.isFinite)||b.minX>b.maxX||b.minZ>b.maxZ)return null;
  // The optional Blender grid already reserves .03 m below its rendered bed.
  // The legacy .01 m margin below remains unchanged for all swimming shelves.
  const canyon=canyonDepth?.(b);
  if(canyonDepth&&(canyon===null||!Number.isFinite(canyon)))return null;
  let result=canyonDepth?canyon!+.01:5.5;
  for(const p of patches){
   if(b.minX>p.x+p.nx*2||b.maxX<p.x||b.minZ>p.z+p.nz*2||b.maxZ<p.z)continue;
   const i0=Math.max(0,Math.floor((b.minX-p.x)/2)),i1=Math.min(p.nx,Math.ceil((b.maxX-p.x)/2));
   const j0=Math.max(0,Math.floor((b.minZ-p.z)/2)),j1=Math.min(p.nz,Math.ceil((b.maxZ-p.z)/2));
   for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)result=Math.min(result,p.vertex(i,j));
  }
  return Math.max(0,result-.01);
 };
}
