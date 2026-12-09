import layout from './waterfrontLayout.json' with {type:'json'};
import type {ParkMap,Point} from './terrain.ts';
import {southPier,southDeck,pierEdge,onSouthPier} from './southPier.ts';
import {prepareLagoonRails,type LagoonBridge} from './lagoonBridge.ts';
const waterfrontBridgePlan:LagoonBridge[]=[...layout.piers.filter(p=>p.id!==southPier.id),...layout.bridges].flatMap(s=>s.points.slice(1).map((p,i)=>({id:s.id,a:s.points[i] as Point,b:p as Point,width:s.width+.16,floor:2.04,railHeight:s.style==='covered'?2.4:1.12})));
for(let i=1;i<southDeck.length;i++){
 const width=southPier.width+.16;
 waterfrontBridgePlan.push({id:southPier.id,a:southDeck[i-1],b:southDeck[i],width,floor:2.04,railHeight:1.12,
   rails:[-1,1].map(sign=>({a:pierEdge(southDeck,i-1,sign*(width/2-.04)),b:pierEdge(southDeck,i,sign*(width/2-.04))}))});
}
for(const pier of layout.piers){const b=pier.points.at(-1)!,a=pier.points.at(-2)!,dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz),nx=dz/l*pier.width/2,nz=-dx/l*pier.width/2;waterfrontBridgePlan.push({id:pier.id+'_end',a:[b[0]+nx,b[1]+nz],b:[b[0]-nx,b[1]-nz],width:.08,floor:2.04,railHeight:1.12});}
export const waterfrontRails=waterfrontBridgePlan.map(prepareLagoonRails);
const deckSegments=layout.piers.filter(pier=>pier.id!==southPier.id).flatMap(pier=>
 pier.points.slice(1).map((end,index)=>{
  const [x,z]=pier.points[index],dx=end[0]-x,dz=end[1]-z;
  return {x,z,dx,dz,lengthSquared:dx*dx+dz*dz,radius:pier.width/2,
   minX:Math.min(x,end[0]),maxX:Math.max(x,end[0]),minZ:Math.min(z,end[1]),maxZ:Math.max(z,end[1])};
 })
);

// Broad phase for the many bank-placement probes. The extra metre keeps
// candidates on cell boundaries. Larger margins use the original full scan.
const deckCells=new Map<number,typeof deckSegments>();
const deckKey=(ix:number,iz:number)=>ix*65536+iz;
for(const s of deckSegments){
 const r=s.radius+17;
 for(let ix=Math.floor((s.minX-r)/64);ix<=Math.floor((s.maxX+r)/64);ix++)
  for(let iz=Math.floor((s.minZ-r)/64);iz<=Math.floor((s.maxZ+r)/64);iz++){
   const k=deckKey(ix,iz);
   if(!deckCells.has(k))deckCells.set(k,[]);
   deckCells.get(k)!.push(s);
  }
}
export function pierDeck(x:number,z:number,margin=0){
 if(onSouthPier(x,z,margin))return true;
 const nearby=margin<=16?deckCells.get(deckKey(Math.floor(x/64),Math.floor(z/64))):deckSegments;
 if(!nearby)return false;
 for(const segment of nearby){
  const radius=segment.radius+margin;
  // Include a floating-point margin around the axis bounds so the original
  // distance test still decides contact at the ends and edges.
  const pad=radius+8*Number.EPSILON*Math.max(1,Math.abs(x),Math.abs(z),Math.abs(segment.x),Math.abs(segment.z),Math.abs(radius));
  if(x<segment.minX-pad||x>segment.maxX+pad||z<segment.minZ-pad||z>segment.maxZ+pad)continue;
  const fromX=x-segment.x,fromZ=z-segment.z;
  const t=Math.max(0,Math.min(1,(fromX*segment.dx+fromZ*segment.dz)/segment.lengthSquared));
  if(Math.hypot(fromX-segment.dx*t,fromZ-segment.dz*t)<=radius)return true;
 }
 return false;
}
export function prepareWaterfrontMap(map:ParkMap){for(const pier of layout.piers){if(!map.landmarks.some(l=>l.id===pier.id)){map.landmarks.push({id:pier.id,name:pier.name,x:pier.points[0][0],z:pier.points[0][1],kind:'viewpoint',description:'Walkable fishing pier, with railings and lamps modeled from the supplied photographs.'});}}}
