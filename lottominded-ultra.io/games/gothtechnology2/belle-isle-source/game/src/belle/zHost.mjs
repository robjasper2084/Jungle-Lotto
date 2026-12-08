import * as T from 'three';
import layout from './yachtClubLayout.json';
import {getDisplayedWater} from './displayedWater.ts';
import {launchPoint,riverPilot} from './riverPilot.mjs';
import {loadZ} from './zLive.mjs';
import {boatLayout,openMarina,installBerths} from './zMarina.mjs';
let model,club;
// Scene-owned readiness for the original dockWorld instance. Keep world.ts's
// reviewed authority bytes unchanged and never create a second berth fleet.
const dockPreparations=new WeakMap();
export async function prepareBridgeDocks(scene,x,z,prepareTextureRoot){
 const prepare=dockPreparations.get(scene);
 if(!prepare)throw Error('Bridge berth preparation has no registered world');
 await prepare(x,z,prepareTextureRoot);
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
 const nearSlot=(q,x,z)=>Math.hypot(x-q.loc.center[0],z-q.loc.center[1])<265;
 function loadSlot(q){
  if(q.group)return Promise.resolve();
  if(q.loading)return q.loading;
  q.tried=true;
  // Keep the same authored craft and four spotlights. Share the in-flight
  // construction with the loading-screen bridge views instead of racing it.
  const task=ready().then(()=>{
   const group=new T.Group();
   const dock=installBerths(group,q.loc,map,(x,z)=>getDisplayedWater(scene)?.height(x,z)||0);
   scene.add(group);q.dock=dock;q.group=group;
  });
  q.loading=task;
  const clear=()=>{if(q.loading===task)q.loading=undefined;};
  void task.then(clear,clear);
  return task;
 }
 const update=(x,z,time)=>{
  for(const q of slots){
   if(!nearSlot(q,x,z)){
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
 // Do not prepare distant berths or alter the existing 265m display rule.
 // Await the actual load before the caller selects and renders a bridge view.
 dockPreparations.set(scene,async(x,z,prepareTextureRoot)=>{
  await Promise.all(slots.filter(q=>nearSlot(q,x,z)).map(loadSlot));
  // The same late-published roots need their original texture maps initialized
  // under the existing loading lock, not during the first gameplay draw.
  // Keep the authored groups, visibility rule, light topology and load sharing.
  if(prepareTextureRoot)for(const q of slots.filter(q=>nearSlot(q,x,z))){
   if(!q.group||q.group.parent!==scene)throw Error('Bridge berth texture root unavailable');
   await prepareTextureRoot(q.group);
  }
 });
 return update;
}
