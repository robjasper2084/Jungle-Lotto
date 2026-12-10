import * as T from 'three';
import layout from './yachtClubLayout.json';
import {getDisplayedWater} from './displayedWater.ts';
import {launchPoint,riverPilot} from './riverPilot.mjs';
import {loadZ} from './zLive.mjs';
import {boatLayout,openMarina,installBerths} from './zMarina.mjs';
import {withinBerthRange,loadBerthSlot} from './berthPreparation.mjs';
let model,club;
const dockPreparations=new WeakMap();
/** Reuse the live world's original berth instances. The original update
 * still selects their visibility and applies the existing dim illumination. */
export async function prepareBridgeDocks(scene,x,z){
 const prepare=dockPreparations.get(scene);
 if(!prepare)throw Error('Bridge berth preparation has no registered world');
 return prepare(x,z);
}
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
  let current,switching=false;
  function entry(other){
   switching=true;current?.dispose();switching=false;
   current=openMarina({map,layout,club,boat:other,switch:()=>entry(!other),exitName:'Return to island',
     pilot:host?(index,pose)=>{
      const point=launchPoint(host.terrain,pose,index?'silver':'red');
      if(!point)return false;
      switching=true;current.dispose();switching=false;
      current=riverPilot(host,point,{...pose,club:other?1:0,index},()=>{if(!switching)entry(other)});
      return true;
     }:undefined,back:()=>current.dispose(),closed:()=>{if(!switching)closed()}});
  }
  entry(boat);
  return {get active(){return current.active},dispose(){current.dispose()},frame(...args){current.frame(...args)}}
 }
}
export function dockWorld(scene,map){
 const slots=[layout,boatLayout()].map((loc,index)=>({loc,index}));
 const nearSlot=(q,x,z)=>withinBerthRange(q.loc,x,z);
 function loadSlot(q,preparation=false){
  return loadBerthSlot(q,ready,()=>{
   const group=new T.Group(),dock=installBerths(group,q.loc,map,(x,z)=>getDisplayedWater(scene)?.height(x,z)||0);
   // Preparation can finish before the original location selection. Keep
   // its new group hidden until the normal update selects the real view.
   if(preparation)group.visible=false;
   scene.add(group);q.group=group;q.dock=dock;return group;
  });
 }
 dockPreparations.set(scene,async(x,z)=>{
  return Promise.all(slots.filter(q=>nearSlot(q,x,z)).map(q=>loadSlot(q,true)));
 });
 return (x,z,time)=>{
  for(const q of slots){
   const near=nearSlot(q,x,z);
   if(!near){
    if(q.group){q.group.visible=false;delete document.documentElement.dataset['berth'+q.index]}
    q.tried=false;continue;
   }
   if(!q.group&&!q.tried&&!q.loading)void loadSlot(q).catch(e=>{q.group=null;console.error(e)});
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
