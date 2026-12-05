import {sample} from './carRoutes.mjs';

// Parallel curbside bays are derived from wide, mapped, paved roads; never
// fabricate a parking space on a footpath, bridge or narrow island lane.
const PARKING_ROADS=new Set(['Casino Way','Strand Drive','Lakeside Drive','Sunset Drive']);
const priority=[{kind:'cadillac',x:515.56,z:1359.85},{kind:'hydraulic-cadillac',x:1332.88,z:1173.99}];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const parkEase=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

function footprintClear(terrain,p,shift){
 if(!terrain)return true;
 const x=p.x-p.dz*shift,z=p.z+p.dx*shift;
 const y=terrain.height(x,z);
 if(!Number.isFinite(y))return false;
 for(const forward of [-3.2,-1.6,0,1.6,3.2])for(const side of [-1.25,0,1.25]){
  const px=x+p.dx*forward-p.dz*side,pz=z+p.dz*forward+p.dx*side;
  if(!terrain.land(px,pz,y)||terrain.obstructed(px,pz,.12)||Math.abs(terrain.height(px,pz,y)-y)>.48)return false;
 }
 return true;
}
export function parkingBays(paths,terrain){
 const bays=[];
 for(const path of paths){
  if(path.length<125||!path.p?.length)continue;
  const points=path.p;
  // Sparse, precomputed tests avoid doing terrain collision scans per frame.
  for(let i=11;i<points.length-11;i+=7){
   const q=points[i],road=q.e?.r;
   if(!road||!PARKING_ROADS.has(road.name)||road.width<11.65||road.foot||road.bridge||road.cycleTrack)continue;
   if(q.s<37||path.length-q.s<37)continue;
   if(path.events.some(e=>Math.abs(e.at-q.s)<29))continue;
   if(q.dx*points[i-7].dx+q.dz*points[i-7].dz<.985||q.dx*points[i+7].dx+q.dz*points[i+7].dz<.985)continue;
   const laneOffset=Math.min(road.width*.25,1.85);
   const shift=Math.min(4.25,road.width*.5-1.18-laneOffset);
   if(shift<2.70||!footprintClear(terrain,q,shift))continue;
   if(bays.some(b=>b.path===path&&Math.abs(b.s-q.s)<15))continue;
   bays.push({id:road.id+'/'+Math.round(q.s/6),road:road.name,path,s:q.s,shift,
    x:q.x-q.dz*shift,z:q.z+q.dx*shift,dx:q.dx,dz:q.dz});
  }
 }
 return bays;
}
export function parkingPose(base,bay,portion,out={}){
 const amount=bay.shift*parkEase(portion);
 Object.assign(out,base,{x:base.x-base.dz*amount,z:base.z+base.dx*amount,parked:portion>=.999});
 return out;
}
function findStart(path,bay,occupied){
 // Enter the traffic stream well before the chosen parking approach.
 for(let offset=65;offset>=24;offset-=7){
  const s=clamp(bay.s-offset,2,path.length-3),p=sample(path,s,{});
  if(occupied.every(v=>distance(v.pose,p)>12))return{s,pose:p};
 }
 return null;
}
export function seedAutonomousFleet(paths,vehicles,terrain){
 const bays=parkingBays(paths,terrain),used=[];
 for(const target of priority){
  const sorted=bays.filter(b=>!used.some(s=>distance(b,s)<18))
    .sort((a,b)=>(distance(a,target)+(used.some(s=>s.path===a.path)?300:0))-(distance(b,target)+(used.some(s=>s.path===b.path)?300:0)));
  let chosen,spawn;
  for(const bay of sorted){const trial=findStart(bay.path,bay,vehicles);if(trial){chosen=bay;spawn=trial;break;}}
  if(chosen&&spawn){
   const v={kind:target.kind,path:chosen.path,s:spawn.s,pose:spawn.pose,speed:0,spin:0,done:new Set(),parkBay:chosen,mode:'driving',featured:true};
   vehicles.push(v);used.push(chosen);
   continue;
  }
  // A missing valid parking bay must not prevent both Cadillacs from driving.
  // Such a car remains on-road; it will not fake a parked/trunk-open state.
  for(const path of paths.filter(p=>p.length>160&&p.p.some(q=>q.x>0&&q.z>100)).sort((a,b)=>b.length-a.length)){
   const s=path.length*(target.kind==='cadillac'?.26:.58),pose=sample(path,s,{});
   if(vehicles.every(v=>distance(v.pose,pose)>13)){
    vehicles.push({kind:target.kind,path,s,pose,speed:0,spin:0,done:new Set(),mode:'driving',featured:true});
    break;
   }
  }
 }
 // Small, staggered proportion of the Chrysler 300s take real curbside breaks.
 // A bay has a single reservation for the entire simulation, not per frame.
 let normalStops=0;
 for(const v of vehicles){
  if(v.featured||normalStops>=7)continue;
  const bay=bays.find(b=>!used.some(s=>distance(b,s)<17)&&b.path===v.path&&b.s-v.s>38);
  if(bay&&normalStops%2===0){v.parkBay=bay;used.push(bay);}
  if(bay)normalStops++;
 }
 return {bays,featured:vehicles.filter(v=>v.featured).length,scheduled:vehicles.filter(v=>v.parkBay).length};
}
export function trafficQueue(v,vehicles){
 let behind=0;
 for(const other of vehicles){
  if(other===v||other.mode==='parked'||other.mode==='predepart')continue;
  const x=other.pose.x-v.pose.x,z=other.pose.z-v.pose.z,forward=v.pose.dx*x+v.pose.dz*z;
  if(forward>=-42&&forward<=-7&&Math.abs(v.pose.dx*z-v.pose.dz*x)<4&&other.speed<1.8)behind++;
 }
 return behind;
}
