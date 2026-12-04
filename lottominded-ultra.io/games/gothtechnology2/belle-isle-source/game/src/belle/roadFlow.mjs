import {sample} from './carRoutes.mjs';
import {jeffersonSignalPhase} from './jeffersonSignalPlan.ts';
import {carNames} from './carNames.mjs';
const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
const ids=Object.keys(carNames);
export function traffic(paths){
 const vehicles=[];
 const clear=p=>vehicles.every(v=>distance(p,v.pose)>9);
 for(const path of paths){
  const n=Math.ceil(path.length/240);
  for(let i=0;i<n;i++){
   const s=(i+.32)*path.length/n,p=sample(path,s);
   if(clear(p))vehicles.push({path,s,pose:p,speed:0,spin:0,done:new Set(),kind:ids[vehicles.length%ids.length]})
  }
 }
 // Keep the narrow-phase test and sequential movement. A neighbor list has a
 // 20 m safety margin beyond the 44 m query. Refresh before either endpoint
 // can move 10 m on either axis, including loop and spawn teleports.
 for(const v of vehicles){v.near=[];v.next={};v.event=0}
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
 function step(dt,t,actors=[]){
  for(const [key,{v,end}]of locks)if(v.s>end||v.s<end-60)locks.delete(key);
  for(const v of vehicles){
   const {path,pose:p,s}=v;
   let limit=p.limit,room=path.length-s;v.turn=0;
   while(v.event<path.events.length&&path.events[v.event].at+4<s)v.event++;
   for(let i=v.event;i<path.events.length;i++){
    const e=path.events[i];
    if(e.s>s+51)break;
    if(e.at+4<s)continue;
    if(e.turn&&e.at<s+29)v.turn=e.turn;
    const delta=e.s-s;
    if(delta<-.001)continue;
    if(e.stop&&!v.done.has(e)){
     room=Math.min(room,delta);
     if(delta<.05&&v.speed<.04){
      v.pause=(v.pause??0)+dt;if(v.pause>=1.15){v.done.add(e);v.pause=0}
     }
    }
    if(e.axis && jeffersonSignalPhase(t,e.offset)[e.axis]!=='green')room=Math.min(room,delta);
    if(e.id&&!e.axis){
     const owner=locks.get(e.id)?.v;
     if(owner&&owner!==v)room=Math.min(room,delta);
     else if(!owner&&delta<7&&room>=delta)locks.set(e.id,{v,end:e.at+6});
    }
   }
   function yieldTo(q,isPlayer){
    const x=q.x-p.x,z=q.z-p.z;
    if(Math.abs(x)>44||Math.abs(z)>44||Math.abs(p.y-q.y)>2.25)return;
    const along=p.dx*x+p.dz*z,lateral=Math.abs(x*p.dz-z*p.dx);
    if(along>0&&lateral<(isPlayer?2.15:1.95))room=Math.min(room,Math.max(0,along-(isPlayer?6.5:6.1)));
   }
   for(const b of v.near)yieldTo(b.pose,false);
   for(const q of actors)yieldTo(q,true);
   const prev=v.speed;
   limit=Math.min(limit,Math.sqrt(Math.max(0,room)*5.4));
   v.speed=Math.min(limit,prev+dt*1.9);
   v.brake=v.speed<.05||v.speed<prev-.003;
   const ds=Math.min(room,v.speed*dt);v.spin+=ds;v.s+=ds;
   const next=sample(path,v.s,v.next,v);
   v.steer=ds>0?Math.atan2((next.dx*p.dz-next.dz*p.dx)*3.05,ds):0;
   v.pose=next;v.next=p;
   if(Math.abs(v.ox-next.x)>=10||Math.abs(v.oz-next.z)>=10)relist(v);
   if(path.length-v.s<.03){
    const first=sample(path,0);
    if((path.loop||actors.every(a=>distance(a,next)>85&&distance(a,first)>85))&&vehicles.every(c=>c===v||distance(c.pose,first)>9)){
     v.s=0;v.i=0;v.event=0;v.done.clear();v.pose=first;v.speed=0;relist(v);
     for(const [k,h]of locks)if(h.v===v)locks.delete(k);
    }
   }
  }
 }
 return {vehicles,step}
}
