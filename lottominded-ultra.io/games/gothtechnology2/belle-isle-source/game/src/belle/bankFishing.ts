import type {FishingSpot} from './fishingPlan.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';

type BankTerrain=Pick<ParkTerrain,'land'|'height'|'contains'|'obstructed'|'bridge'|'raycastCamera'>&{
 map:Pick<ParkMap,'water'>;
};
type Angler={x:number;y:number;z:number;headingY:number};

/** Query on a fishing request only. Keep the angler planted and shorten the
 * cast for narrow channels instead of crossing a second bank. */
export function bankFishingSpot(terrain:BankTerrain,{x,y,z,headingY}:Angler):FishingSpot|undefined{
 if(![x,y,z,headingY].every(Number.isFinite)||!terrain.land(x,z,y)||terrain.bridge(x,z).active)return;
 const floor=terrain.height(x,z,y);
 if(!Number.isFinite(floor)||Math.abs(floor-y)>.25||terrain.obstructed(x,z,.45))return;
 // Smaller road bridges have physical deck slabs above the ordinary ground.
 if(terrain.raycastCamera({x,y:y+.4,z},{x:0,y:-1,z:0},.65,.12)!==null)return;

 const dx=Math.sin(headingY),dz=Math.cos(headingY);
 let shore=0,range=15,level:number|undefined;
 for(let d=.25;d<=range;d+=.25){
  const px=x+dx*d,pz=z+dz*d;
  if(terrain.bridge(px,pz).active)return;
  if(terrain.land(px,pz,y)){
   if(shore){range=d-.5;break;}
   if(d>=3.25)return;
   continue;
  }
  // Match the lake/river datums and island holes in displayedWater.ts.
  const datum=terrain.map.water.some(w=>terrain.contains(px,pz,w.points)&&!w.holes.some(h=>terrain.contains(px,pz,h)))?1.05:0;
  if(level===undefined){shore=d;level=datum;}
  if(level!==datum)return;
 }
 // Fishing.update reels through 78% of the cast. Its final bobber position
 // must still be on the water side of the bank.
 if(level===undefined||floor<=level||range<4||range*.22<shore)return;
 const endX=x+dx*range,endZ=z+dz*range;
 if(terrain.obstructed(endX,endZ,.25))return;
 // Camera rays hit walls, trees and rails but allow a line to cross water.
 const drop=level+.05-(y+1.55),length=Math.hypot(range,drop);
 if(terrain.raycastCamera({x,y:y+1.55,z},{x:dx*range/length,y:drop/length,z:dz*range/length},length,.18)!==null)return;
 return {id:'fish-here',name:level?'Island waterway':'Detroit River',stand:[x,z],cast:[endX,endZ],level};
}
