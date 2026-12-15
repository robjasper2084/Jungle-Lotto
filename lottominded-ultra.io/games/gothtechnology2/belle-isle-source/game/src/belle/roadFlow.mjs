import {sample} from './carRoutes.mjs';
import {jeffersonSignalPhase} from './jeffersonSignalPlan.ts';

import {parkingPose,seedAutonomousFleet,seedIslandChryslers,seedDetroitPatrols,scheduleIslandParking,islandTrafficPaths,ISLAND_TRAFFIC_TOTAL,ISLAND_CIVILIANS,trafficQueue} from './autonomousRoadFleet.mjs';

const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);

const cruiseGap=(v,other)=>v.featured||other.featured?9.2:7.8;
export function traffic(paths,terrain,map=terrain?.map,circuit){
 // A continuous route must be fully contained within Belle Isle's mapped
 // shoreline. No commuter traffic from the bridge or mainland is spawned.
 const islandPaths=islandTrafficPaths(paths,map?.island);
 const vehicles=[];
 const fleet=seedAutonomousFleet(islandPaths,vehicles,terrain);
 seedIslandChryslers(islandPaths,vehicles);
 fleet.scheduled=vehicles.filter(v=>v.parkBay).length+scheduleIslandParking(vehicles,fleet.bays);
 const patrols=seedDetroitPatrols(circuit,vehicles,map?.island);
 const target=circuit?ISLAND_TRAFFIC_TOTAL:ISLAND_CIVILIANS;
 if(vehicles.length!==target){
  console.warn('Belle Isle traffic fleet incomplete; refusing off-island substitutes',vehicles.length);
 }
 // Update the spatial neighbor list only after a 10 m displacement.
 // Curbside cars stay in the list, but cars in the moving lane may pass them.
 for(const v of vehicles){
  v.near=[];v.next={};v.event=0;v.stuckTime=0;
  // Only a geometrically closed lane can wrap in view. The usual
  // following and player clearance checks still apply on both sides.
  v.closedLane=v.path.loop&&distance(v.path.p[0],v.path.p.at(-1))<.01;
 }
 function relist(v){
  v.ox=v.pose.x;v.oz=v.pose.z;
  for(const other of vehicles){
   if(other===v)continue;
   const keep=Math.abs(v.ox-other.ox)<=64&&Math.abs(v.oz-other.oz)<=64;
   const j=v.near.indexOf(other);
   if(keep&&j<0){v.near.push(other);other.near.push(v)}
   else if(!keep&&j>=0){v.near.splice(j,1);other.near.splice(other.near.indexOf(v),1)}
  }
 }
 for(const v of vehicles)relist(v);
 const locks=new Map();
 function clearMerge(v,actors){
  const lane=sample(v.path,v.s,{});
  return [...v.near.map(other=>other.pose),...actors].every(p=>distance(lane,p)>16||Math.abs((p.y??0)-(lane.y??0))>3);
 }
 function parkIdle(v,t,actors){
  if(v.mode!=='parked'&&v.mode!=='predepart')return false;
  v.pose.parked=true;v.speed=0;v.brake=true;
  if(v.mode==='parked'&&t-v.parkedAt>(v.kind==='cadillac'?17:v.featured?12:8)){
   v.mode='predepart';v.predepartAt=t;
  }
  if(v.mode==='predepart'&&t-v.predepartAt>2.2&&(!v.actor||v.kind!=='cadillac'||v.trunkStowed)&&clearMerge(v,actors)){
   v.mode='departing';v.pose.parked=false;v.brake=false;
   v.stuckTime=0;return false;
  }
  return true;
 }
 function step(dt,t,actors=[],watchers=[]){
  for(const [key,{v,end,started}]of locks){
   if(v.s>end||v.s<end-60||(t-started>15&&v.speed<.05))locks.delete(key);
  }
  for(const v of vehicles){
   if(parkIdle(v,t,actors))continue;
   const {path,pose:p,s}=v;
   let limit=v.patrol?Math.min(9.8,p.limit):p.limit,room=v.closedLane?Infinity:path.length-s,regulated=false;v.turn=0;
   while(v.event<path.events.length&&path.events[v.event].at+4<s)v.event++;
   for(let i=v.event;i<path.events.length;i++){
    const e=path.events[i];
    if(e.s>s+51)break;
    if(e.at+4<s)continue;
    if(e.turn&&e.at<s+29)v.turn=e.turn;
    const delta=e.s-s;
    if(delta<-.001)continue;
    if(e.stop&&!v.done.has(e)){
     room=Math.min(room,delta);regulated=true;
     if(delta<.05&&v.speed<.04){
      v.pause=(v.pause??0)+dt;
      if(v.pause>=1.15){v.done.add(e);v.pause=0;}
     }
    }
    if(e.axis&&jeffersonSignalPhase(t,e.offset)[e.axis]!=='green'){
     room=Math.min(room,delta);regulated=true;
    }
    if(e.id&&!e.axis){
     const owner=locks.get(e.id)?.v;
     if(owner&&owner!==v){room=Math.min(room,delta);regulated=true;}
     else if(!owner&&delta<7&&room>=delta)locks.set(e.id,{v,end:e.at+6,started:t});
    }
   }
   function yieldTo(q,isPlayer,other){
    const x=q.x-p.x,z=q.z-p.z;
    if(Math.abs(x)>44||Math.abs(z)>44||Math.abs(p.y-q.y)>2.25)return;
    const along=p.dx*x+p.dz*z,lateral=Math.abs(x*p.dz-z*p.dx);
    if(along>0&&lateral<(isPlayer?2.7:2.55)){
     const buffer=isPlayer?8.0:cruiseGap(v,other)+v.speed*.55;
     // Snap sub-micrometre clearance to zero. On curved lanes the final
     // projection can leave a residual too small to advance the position.
     const clearance=along-buffer;
     room=Math.min(room,clearance<1e-6?0:clearance);
    }
   }
   for(const b of v.near)yieldTo(b.pose,false,b);
   for(const q of actors)yieldTo(q,true);
   if(!regulated&&v.speed<.2&&room<12){
    v.stuckTime+=dt;
    if(!v.patrol&&v.stuckTime>7&&trafficQueue(v,vehicles)>=2&&!v.parkBay){
     const bay=fleet.bays.find(b=>b.path===path&&b.s-s>18&&b.s-s<90&&
       vehicles.every(other=>other===v||!other.parkBay||distance(other.parkBay,b)>17));
     if(bay)v.parkBay=bay;
    }
   }else v.stuckTime=0;
   const bay=v.parkBay,remaining=bay?bay.s-s:Infinity;
   if(bay&&v.mode==='driving'&&remaining<=35&&remaining>=0)v.mode='approach';
   if(v.mode==='approach'&&remaining>=0){
    limit=Math.min(limit,5.2);room=Math.min(room,remaining);
   }
   if(v.mode==='departing')limit=Math.min(limit,5.8);
   const prev=v.speed;
   limit=Math.min(limit,Math.sqrt(Math.max(0,room)*5.4));
   v.speed=Math.min(limit,prev+dt*(v.acceleration??1.9));
   v.brake=v.speed<.05||v.speed<prev-.003;
   const ds=Math.max(0,Math.min(room,v.speed*dt));
   v.spin+=ds;v.s+=ds;
   // Carry residual distance and speed through the seam on each lap.
   if(v.closedLane&&v.s>=path.length){
    v.s-=path.length;v.i=0;v.event=0;v.done.clear();v.pause=0;
   }
   const next=sample(path,v.s,v.next,v);
   let portion=0;
   if(bay&&v.mode==='approach')portion=1-Math.max(0,(bay.s-v.s)/30);
   if(bay&&v.mode==='departing'){
    portion=1-Math.min(1,Math.max(0,(v.s-bay.s)/30));
    if(portion<=0){v.mode='driving';v.parkBay=undefined;}
   }
   if(bay&&portion>0)parkingPose(next,bay,portion,next,v.mode==='departing'?-1:1);
   // Use the actual curved pull-off tangent for tire and steering-wheel
   // animation, including the counter-steer when returning to the lane.
   v.steer=ds>0?Math.atan2((next.dx*p.dz-next.dz*p.dx)*3.05,ds):0;
   v.pose=next;v.next=p;
   if(v.mode==='approach'&&bay&&bay.s-v.s<.085&&v.speed<.7){
    v.s=bay.s;v.mode='parked';v.parkedAt=t;v.speed=0;v.brake=true;
    const at=sample(path,v.s,v.next,v);
    parkingPose(at,bay,1,at);v.pose=at;v.next=p;
   }
   if(Math.abs(v.ox-v.pose.x)>=10||Math.abs(v.oz-v.pose.z)>=10)relist(v);
   if(!v.closedLane&&path.length-v.s<.03){
    const first=sample(path,0,{});
    const continuous=path.loop&&distance(first,v.pose)<4;
    const outOfSight=watchers.every(a=>distance(a,v.pose)>145&&distance(a,first)>145);
    const safe=actors.every(a=>distance(a,v.pose)>75&&distance(a,first)>75)&&
      vehicles.every(c=>c===v||distance(c.pose,first)>13);
    if((continuous||outOfSight)&&safe){
     v.s=0;v.i=0;v.event=0;v.done.clear();v.pose=first;v.speed=0;v.mode='driving';v.pause=0;
     // Existing bay remains valid on the next circuit.
     relist(v);
     for(const [k,h]of locks)if(h.v===v)locks.delete(k);
    }else{v.speed=0;v.brake=true;}
   }
  }
 }
 return {vehicles,step,fleet,diagnostics:()=>({
  total:vehicles.length,target,patrols,cadillacs:vehicles.filter(v=>v.featured).length,
  chryslers:vehicles.filter(v=>v.kind.startsWith('chrysler')).length,islandOnly:vehicles.every(v=>islandTrafficPaths([v.path],map?.island).length===1),
  parked:vehicles.filter(v=>v.mode==='parked'||v.mode==='predepart').length,
  queued:vehicles.filter(v=>v.stuckTime>4).length
 })};
}
