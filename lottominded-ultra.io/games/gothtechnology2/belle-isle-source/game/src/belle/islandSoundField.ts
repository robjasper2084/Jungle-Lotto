import {inside,type ParkMap,type ParkTerrain} from './terrain.ts';
import {NatureSpatialIndex} from './natureSpatialIndex.ts';
import {nearestBiomeEmitters,BIOME_KINDS,type BiomeEmitter,type SpatialListener,type SoundPoint} from './spatialAudioPolicy.ts';
type Tree={x:number;y:number;z:number;scale:number};
export type SpatialField={emitters(listener:SpatialListener):BiomeEmitter[];occlusion(listener:SoundPoint,source:SoundPoint):number};
/** Fixed habitat anchors are artistic acoustic zones, not surveyed individual wildlife. */
export function createIslandSoundField(map:ParkMap,terrain:ParkTerrain,trees:readonly Tree[],birds:()=>readonly BiomeEmitter[]):SpatialField{
 const woods=map.areas.filter(a=>a.kind==='wood'||a.kind==='forest');
 const zones:BiomeEmitter[]=[],cells=new Set<string>();
 const add=(kind:BiomeEmitter['kind'],x:number,y:number,z:number,cellSize:number)=>{
  const key=kind+':'+Math.floor(x/cellSize)+':'+Math.floor(z/cellSize);
  if(cells.has(key)||![x,y,z].every(Number.isFinite))return;
  cells.add(key);zones.push({id:key,kind,x,y,z});
 };
 // Select actual planned tree positions; height is a canopy acoustic proxy, not a verified perch.
 for(const t of trees){
  if(!inside(t.x,t.z,map.island)||!woods.some(w=>inside(t.x,t.z,w.points)&&!w.holes?.some(h=>inside(t.x,t.z,h))))continue;
  add('woodland',t.x,t.y+Math.max(2,Math.min(7,t.scale*3)),t.z,30);
  add('insects',t.x,t.y+.3,t.z,25);
 }
 // Sample mapped shoreline and canal edges once at startup.
 for(const ring of [map.island,...map.water.map(w=>w.points)])for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],d=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.max(1,Math.ceil(d/25));
  for(let j=0;j<steps;j++){const x=a[0]+(b[0]-a[0])*j/steps,z=a[1]+(b[1]-a[1])*j/steps;
   if(inside(x,z,map.island)||ring===map.island)add('water',x,Math.max(.4,terrain.height(x,z)-.6),z,25);
  }
 }
 const index=new NatureSpatialIndex(zones),canopy=new NatureSpatialIndex(zones.filter(z=>z.kind==='woodland'));
 return {
  emitters(listener){return nearestBiomeEmitters(listener,[...index.within(listener.x,listener.z,80),...birds()]);},
  occlusion(listener,source){
   const dx=source.x-listener.x,dy=source.y-listener.y,dz=source.z-listener.z,d=Math.hypot(dx,dy,dz);
   if(!Number.isFinite(d)||d<1)return 0;
   const direction={x:dx/d,y:dy/d,z:dz/d};
   // Existing collision-aware camera ray, no rendering raycaster or per-frame scene traversal.
   const hit=terrain.raycastCamera(listener,direction,d,.025);
   if(hit!==null&&hit<d-.5)return 1;
   // Approximate vegetation absorption from occupied woodland cells, not solid tree geometry.
   let dense=0;
   for(const t of [.25,.5,.75])if(canopy.within(listener.x+dx*t,listener.z+dz*t,12).length)dense++;
   return dense*.13;
  }
 };
}
