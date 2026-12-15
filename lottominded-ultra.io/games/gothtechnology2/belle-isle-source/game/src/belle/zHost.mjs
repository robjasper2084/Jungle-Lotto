import {cacheIdleVehicleMatrices} from './idleVehicleMatrices.ts';
import {markBerthForCompilation,registerBerthLamps} from './berthLampView.ts';
import * as T from 'three';
import layout from './yachtClubLayout.json';
import {getDisplayedWater} from './displayedWater.ts';
import {launchPoint,riverPilot} from './riverPilot.mjs';
import {loadZ} from './zLive.mjs';
import {boatLayout,openMarina,installBerths} from './zMarina.mjs';
let model,club;
// Scene-owned readiness for the original dockWorld instance.
const dockPreparations=new WeakMap();
const launchPreparations=new WeakMap();
export async function prepareRiverLaunch(scene,kind,view,compile){
 const prepare=launchPreparations.get(scene);
 if(!prepare)throw Error('River launch requires a registered dock world');
 await prepare(kind==='club'?-1:kind==='red'?0:1,view,compile);
}
export async function prepareBridgeDocks(scene,x,z,view){
 const prepare=dockPreparations.get(scene);
 if(!prepare)throw Error('Bridge berth preparation has no registered world');
 await prepare(x,z,view);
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
  return {get active(){return current.active},dispose(){current.dispose()},suspendInput(){current.suspendInput?.()},frame(...args){current.frame(...args)}}
 }
}
export function dockWorld(scene,map,prepare=async()=>{}){
 const slots=[layout,boatLayout()].map((loc,index)=>({loc,index}));
 const nearSlot=(q,x,z)=>Math.hypot(x-q.loc.center[0],z-q.loc.center[1])<265;
 // Prepare the same actual berth group before publication; coalesce loads.
 function loadSlot(q,view){
  if(q.group)return Promise.resolve();
  if(q.loading)return q.loading;
  q.tried=true;
  const task=(async()=>{
   let dock,group;
   try{
    await ready();
    group=new T.Group();
    if(q.index===1)markBerthForCompilation(group);
    dock=installBerths(group,q.loc,map,(x,z)=>getDisplayedWater(scene)?.height(x,z)||0);
    await prepare(group,view);
    group.visible=!!q.near;scene.add(group);
    // Out-of-range berths receive no vessel or cable animation.
    cacheIdleVehicleMatrices(group,scene);
    if(q.index===1)registerBerthLamps(scene,group);
    q.group=group;q.dock=dock;
   }catch(error){group?.removeFromParent();dock?.dispose();throw error;}
  })();
  q.loading=task;
  const clear=()=>{if(q.loading===task)q.loading=undefined;};
  void task.then(clear,clear);
  return task;
 }
 const update=(x,z,time,view)=>{
  for(const q of slots){
   if(!nearSlot(q,x,z)){
    q.near=false;
    if(q.group){q.group.visible=false;delete document.documentElement.dataset['berth'+q.index]}
    q.tried=false;continue;
   }
   q.near=true;
   if(!q.group&&!q.tried&&!q.loading)void loadSlot(q,view).catch(e=>console.error(e));
   if(q.group){
    q.group.visible=true;
    const t=time??performance.now()*.001;
    if(!q.last||t-q.last>=1/30){q.dock.crafts.forEach(c=>c.root.visible=true);q.dock.update(Math.min(.1,t-(q.last??t-.033)),t);q.last=t;
     const pilot=scene.userData.helmedSub;
     if(pilot?.club===q.index)q.dock.release(pilot.index);
     document.documentElement.dataset['berth'+q.index]='moored'}
   }
  }
 };
 // A surface boat leaves all four berth spots in view. A sub leaves
 // only the other two. Prepare that exact arrangement
 // while the launch screen owns rendering. Restore it even on GPU loss.
 launchPreparations.set(scene,async(index,view,compile)=>{
  const club=slots[1];
  await loadSlot(club,view);
  const roots=club.dock.crafts.map(craft=>craft.root);
  const objects=[...slots.map(q=>q.group).filter(Boolean),...roots];
  const visibility=objects.map(o=>o.visible);
  try{
   for(const q of slots)if(q.group)q.group.visible=q===club;
   roots.forEach((root,i)=>root.visible=i!==index);
   await compile();
  }finally{
   objects.forEach((o,i)=>o.visible=visibility[i]);
  }
 });
 // Both callers share the same scene-owned preparation and load promises.
 dockPreparations.set(scene,async(x,z,view)=>{
  await Promise.all(slots.filter(q=>nearSlot(q,x,z)).map(q=>loadSlot(q,view)));
 });
 update.prepareNear=(x,z,view)=>prepareBridgeDocks(scene,x,z,view);
 return update;
}
