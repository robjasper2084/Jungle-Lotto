import * as T from 'three';
import layout from './yachtClubLayout.json';
import {getDisplayedWater} from './displayedWater.ts';
import {launchPoint,riverPilot} from './riverPilot.mjs';
import {loadZ} from './zLive.mjs';
import {boatLayout,openMarina,installBerths} from './zMarina.mjs';
import {checkStartupAbort,startupResource} from './startupWork.ts';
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
 let warming=false,tail=Promise.resolve();
 function install(q){
  if(q.group)return;
  const group=new T.Group();group.visible=Boolean(q.near);
  const dock=installBerths(group,q.loc,map,(x,z)=>getDisplayedWater(scene)?.height(x,z)||0);
  q.group=group;q.dock=dock;scene.add(group);
 }
 const update=(x,z,time)=>{
  // Preparation owns the temporary light layout. It never advances berth time
  // or lets a loading-screen world update change the active shader variant.
  if(warming)return;
  for(const q of slots){
   const near=q.near=Math.hypot(x-q.loc.center[0],z-q.loc.center[1])<265;
   if(!near){
    if(q.group){q.group.visible=false;delete document.documentElement.dataset['berth'+q.index]}
    q.tried=false;continue;
   }
   if(!q.group&&!q.tried&&!q.loading){
    q.tried=q.loading=true;
    ready().then(()=>{
     // A slow asset response must not expose four lights after the rider has
     // already left the club's unchanged visibility range.
     if(q.near)install(q);
    }).catch(e=>{console.error(e)}).finally(()=>q.loading=false);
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
 };
 /** Warm the real berth materials and four-light variants before riding. Both
  * clubs share their existing asset request; an aborted waiter cannot cancel a
  * marina review using that request or install a group after losing ownership.
  * The callback must honor its signal and settle after its own cleanup. */
 update.prepareLighting=(prepare,{signal,timeoutMs=45_000}={})=>{
  if(typeof prepare!=='function')return Promise.reject(new TypeError('Missing berth preparation callback'));
  if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>120_000)return Promise.reject(new Error('Invalid berth preparation deadline'));
  const cancel=new AbortController(),abort=()=>cancel.abort(signal?.reason);
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  const task=tail.then(async()=>{
   checkStartupAbort(cancel.signal);
   try{
    await startupResource(ready(),timeoutMs,'Berth asset',()=>{},cancel.signal);
    checkStartupAbort(cancel.signal);
    for(const q of slots)install(q);
   }catch(error){
    checkStartupAbort(cancel.signal);
    // Berths were optional deferred scenery before this preparation step.
    // Preserve island availability on an asset failure while retaining the
    // normal lazy retry when the player next approaches a club.
    console.error(error);return false;
   }
   const original=slots.flatMap(q=>[q.group,...q.dock.crafts.map(c=>c.root)]).map(object=>({object,visible:object.visible}));
   warming=true;
   try{
    // Leaving either club needs the no-berth variant even when preparation
    // starts inside its range. The clubs are over 1.9 km apart, so their 265 m
    // ranges never overlap: prepare none, then each real four-light group.
    for(const q of [undefined,...slots]){
     checkStartupAbort(cancel.signal);
     for(const other of slots)other.group.visible=other===q;
     for(const craft of q?.dock.crafts??[])craft.root.visible=true;
     const timer=setTimeout(()=>cancel.abort(new Error('Berth shader preparation exceeded its deadline')),90_000);
     try{await prepare(q?.group,cancel.signal);checkStartupAbort(cancel.signal);}
     finally{clearTimeout(timer);}
    }
   }finally{
    for(const {object,visible} of original)object.visible=visible;
    warming=false;
   }
   return true;
  });
  // Serialize ownership even when the caller cancels; the next attempt starts
  // only after the previous shader callback has restored its own scene state.
  tail=task.catch(()=>{});
  return task.finally(()=>signal?.removeEventListener('abort',abort));
 };
 return update;
}
