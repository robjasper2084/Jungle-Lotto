import {sample} from './carRoutes.mjs';

// Ten authored traffic slots: two original Cadillacs and eight 300-series cars.
// All traffic uses the existing directed lane paths; no new navmesh is allocated.
export const ISLAND_FLEET_KINDS=Object.freeze([
 'cadillac','hydraulic-cadillac','chrysler','chrysler-blue',
 'chrysler-red','chrysler-gold','chrysler-black','chrysler',
 'chrysler-blue','chrysler-black',
]);
export const ISLAND_FLEET_LIMIT=10;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const islandRoute=route=>route.p.some(p=>p.x>0&&!/jefferson/i.test(p.e?.r?.name??''));

/** One bounded roster, evenly distributed by mapped lane distance. */
export function planIslandFleet(paths,requested=ISLAND_FLEET_LIMIT){
 const count=Number.isFinite(requested)?Math.max(0,Math.min(ISLAND_FLEET_LIMIT,Math.floor(requested))):ISLAND_FLEET_LIMIT;
 const usable=paths.filter(path=>path.length>=50&&path.p?.length>=2);
 const onIsland=usable.filter(islandRoute);
 const selected=(onIsland.length?onIsland:usable).slice().sort((a,b)=>Number(b.loop)-Number(a.loop)||b.length-a.length);
 const total=selected.reduce((sum,path)=>sum+path.length,0),vehicles=[];
 if(!total||!count)return vehicles;
 for(let i=0;i<count;i++){
  const target=total*(i+.5)/count;
  let distanceAlong=target,path=selected.at(-1);
  for(const candidate of selected){if(distanceAlong<candidate.length){path=candidate;break;}distanceAlong-=candidate.length;}
  if(!path)break;
  const s=Math.max(0,Math.min(path.length-.001,distanceAlong));
  // Do not spawn overlapping cars even if separate roads cross the same point.
  for(const shift of [0,22,-22,44,-44]){
   const at=Math.max(0,Math.min(path.length-.001,s+shift)),pose=sample(path,at);
   if(vehicles.some(vehicle=>distance(vehicle.pose,pose)<16))continue;
   const index=vehicles.length;
   vehicles.push({id:'island-'+String(index+1).padStart(2,'0'),path,s:at,pose,
    kind:ISLAND_FLEET_KINDS[index],state:index===0?'driving':'staged',
    activateAfter:index*1.8,parkedUntil:0,speed:0,spin:0,done:new Set()});
   break;
  }
 }
 return vehicles;
}

/** One low-frequency density decision for the whole island fleet, not an
 * individual pathfinding agent per car. Parked/staged cars are pooled off-lane:
 * they do not render or reserve collision space until their route is clear. */
export function createTrafficFleetManager(vehicles){
 let epoch,lastProbe=-Infinity,critical=false;
 const safe=(v,actors)=>vehicles.every(other=>other===v||other.state!=='driving'||distance(v.pose,other.pose)>=13)
  &&actors.every(actor=>distance(v.pose,actor)>=14);
 const counts=()=>({total:vehicles.length,active:vehicles.filter(v=>v.state==='driving').length,
  staged:vehicles.filter(v=>v.state==='staged').length,
  parked:vehicles.filter(v=>v.state==='parked').length,critical});
 return {
  stats:counts,
  update(time,actors=[]){
   if(!Number.isFinite(time))return;
   if(epoch===undefined)epoch=time;
   const elapsed=Math.max(0,time-epoch);
   for(const v of vehicles)if(v.state==='staged'&&elapsed>=v.activateAfter&&safe(v,actors))v.state='driving';
   if(elapsed-lastProbe<1)return;
   lastProbe=elapsed;
   const moving=vehicles.filter(v=>v.state==='driving');
   const proximity=moving.map(v=>moving.filter(other=>other!==v&&distance(v.pose,other.pose)<52).length);
   critical=proximity.some(count=>count>=3);
   if(critical&&moving.length>6&&vehicles.filter(v=>v.state==='parked').length<2){
    const crowded=moving.map((v,i)=>({v,near:proximity[i],
     viewer:actors.length?Math.min(...actors.map(a=>distance(v.pose,a))):0}))
     .filter(entry=>entry.near>=3).sort((a,b)=>b.viewer-a.viewer||b.near-a.near);
    const chosen=crowded[0]?.v;
    if(chosen){chosen.state='parked';chosen.parkedUntil=elapsed+9;chosen.speed=0;}
   }else if(!critical){
    const recover=vehicles.find(v=>v.state==='parked'&&elapsed>=v.parkedUntil&&safe(v,actors));
    if(recover)recover.state='driving';
   }
  },
 };
}
