import type {MeadowCell} from './meadowPlan.ts';
import type {ParkTerrain} from './terrain.ts';
import {tunnelLocal,tunnelWorld} from './jeffersonTunnel.ts';

// The existing birch, nearby groundcover and its optional native replacements
// occupied a lawn removed by the south cut. Keep the group together on the
// clear, level lawn west of the bridge apron. Leave source placement IDs intact.
export function moveTunnelPlant<P extends {x:number;y:number;z:number}>(plant:P,terrain:Pick<ParkTerrain,'height'>):P{
 const q=tunnelLocal(plant.x,plant.z);
 if(!q||q.s<70||q.s>85||Math.abs(q.x)>7.5)return plant;
 const [x,z]=tunnelWorld(q.s,q.x+54);
 return {...plant,x,z,y:terrain.height(x,z)};
}

// Six-metre turf cells in the removed median. Each destination is an empty,
// level verge with clearance for the full blade footprint. Adjust only the
// runtime lookup and preserve the same tuft budgets and zones.
const moves=[[5,4,16,2],[5,5,15,5],[6,6,17,6],[6,7,-4,15],[7,9,16,13]];
export function moveTunnelMeadow(cells:Map<number,MeadowCell>,size:number){
 if(size!==6)return;
 for(const [x,z,u,v] of moves){
  const from=x*65536+z,to=u*65536+v,cell=cells.get(from);
  if(!cell||cells.has(to))continue;
  cells.delete(from);cells.set(to,[u,v,2,cell[3]]);
 }
}
