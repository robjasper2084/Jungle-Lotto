import * as T from 'three';
import layout from './yachtClubLayout.json';
import {getDisplayedWater} from './displayedWater.ts';
import {launchPoint,riverPilot} from './riverPilot.mjs';
import {loadZ} from './zLive.mjs';
import {boatLayout,openMarina,installBerths} from './zMarina.mjs';
let model,club;
async function bytes(name){
 const r=await fetch((name==='Z21-Play.glb'?import.meta.env.VITE_REEL_BASE:'./belle/')+name);if(!r.ok)throw Error('Could not load '+name);
 return new Uint8Array(await r.arrayBuffer());
}
export const ready=()=>model??=(bytes('Z21-Play.glb').then(loadZ).catch(e=>{model=null;throw e}));
import {berthPlan,mooring} from './zBerth.mjs';
export function boardExplorerSub(map,host,kind,exit){
 const index=kind==='red'?0:1;
 const berth=mooring(berthPlan(boatLayout(),map),index===0?-1:1,1,0);
 const point=launchPoint(host.terrain,berth,kind);
 if(!point)throw Error('Club exit blocked');
 return riverPilot(host,point,{...berth,club:1,index,menu:true},exit);
}
export async function review(map,host){
 await ready();club??=await bytes('yacht-club.glb');
 return function start(boat,closed){
  let current,switching=false,inputSuspended=false;
  function entry(other){
   switching=true;current?.dispose();switching=false;
   current=openMarina({map,layout,club,boat:other,switch:()=>entry(!other),exitName:'Return to island',
     pilot:host?(index,pose)=>{
      const point=launchPoint(host.terrain,pose,index?'silver':'red');
      if(!point)return false;
      switching=true;current.dispose();switching=false;
      current=riverPilot(host,point,{...pose,club:other?1:0,index},()=>{if(!switching)entry(other)});
      current.setInputSuspended?.(inputSuspended);
      return true;
     }:undefined,back:()=>current.dispose(),closed:()=>{if(!switching)closed()}});
   current.setInputSuspended?.(inputSuspended);
  }
  entry(boat);
  return {get active(){return current.active},dispose(){current.dispose()},
   setInputSuspended(suspended){inputSuspended=Boolean(suspended);current.setInputSuspended?.(inputSuspended)},
   frame(...args){if(!inputSuspended)current.frame(...args)}}
 }
}
export function dockWorld(scene,map){
 const slots=[layout,boatLayout()].map((loc,index)=>({loc,index}));
 return (x,z,time)=>{
  for(const q of slots){
   const near=Math.hypot(x-q.loc.center[0],z-q.loc.center[1])<265;
   if(!near){
    if(q.group){q.group.visible=false;delete document.documentElement.dataset['berth'+q.index]}
    q.tried=false;continue;
   }
   if(!q.group&&!q.tried&&!q.loading){
    q.tried=q.loading=true;
    ready().then(()=>{
     q.group=new T.Group();q.dock=installBerths(q.group,q.loc,map,(x,z)=>getDisplayedWater(scene)?.height(x,z)||0);scene.add(q.group);
    }).catch(e=>{q.group=null;console.error(e)}).finally(()=>q.loading=false);
   }
   if(q.group){
    q.group.visible=true;
    const t=time??performance.now()*.001;
    if(!q.last||t-q.last>=1/30){q.dock.crafts.forEach(c=>c.root.visible=true);q.dock.update(Math.min(.1,t-(q.last??t-.033)),t);q.last=t;
     const pilot=scene.userData.helmedSub;
     if(pilot?.club===q.index)q.dock.crafts[pilot.index].root.visible=false;
     document.documentElement.dataset['berth'+q.index]='moored'}
   }
  }
 }
}
