import {ParkTerrain,type ParkMap} from './terrain.ts';
import {pathSamples,roadIndex} from './streetPlan.ts';
export type StreetLamp={x:number;y:number;z:number;dx:number;dz:number;height:number;kind:'road'|'path';road:string};
/** Road-derived placement, not a survey of existing city-owned luminaires. */
export function planStreetLights(map:ParkMap,terrain=new ParkTerrain(map)){
 const occupied=roadIndex(map.roads),lamps:StreetLamp[]=[];
 // Both spacing tests fit in one neighboring cell. Retain the authored
 // distance check and placement priority in the smaller candidate set.
 const cells=new Map<string,StreetLamp[]>();
 const crowded=(x:number,z:number,a:number,b:number,spacing:number)=>{
  for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
   const cell=cells.get(i+','+j);
   if(cell&&cell.some(l=>Math.hypot(l.x-x,l.z-z)<spacing))return true;
  }
  return false;
 };
 const visitor=(x:number,z:number)=>map.landmarks.some(l=>Math.hypot(l.x-x,l.z-z)<85);
 const clear=(x:number,z:number)=>terrain.land(x,z)&&!terrain.bridge(x,z).active&&!occupied(x,z,'',.55)&&!terrain.obstructed(x,z,.65)&&!map.buildings.some(b=>terrain.contains(x,z,b.points));
 const roads=map.roads.filter(r=>!r.bridge&&r.highway!=='corridor'&&r.highway!=='steps'&&(!r.foot||r.surface==='concrete'||r.surface==='asphalt'));
 // Main roads get priority over adjoining footpaths when placements overlap.
 roads.sort((a,b)=>Number(a.foot)-Number(b.foot)||b.width-a.width||a.id.localeCompare(b.id));
 for(const r of roads){
  if(!r.foot&&r.width<6)continue;
  const spacing=r.foot?28:42;
  for(const [i,p]of pathSamples(r.points,spacing).entries()){
   if(r.foot&&!visitor(p.x,p.z))continue;
   const sides=r.width>=12?[-1,1]:[i%2?1:-1];
   for(const side of sides){
    const offset=r.width/2+(r.foot?.85:1.35),x=p.x+p.dz*offset*side,z=p.z-p.dx*offset*side;
    const a=Math.floor(x/26),b=Math.floor(z/26);
    if(crowded(x,z,a,b,r.foot?20:26)||!clear(x,z))continue;
    lamps.push({x,y:terrain.height(x,z),z,dx:-p.dz*side,dz:p.dx*side,height:r.foot?3.8:7.8,kind:r.foot?'path':'road',road:r.id});
    const key=a+','+b;
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key)!.push(lamps[lamps.length-1]);
   }
  }
 }
 return lamps;
}
