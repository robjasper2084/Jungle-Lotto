import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import * as T from 'three';

// Run the real host/controller. Replace only asset decoding and the detailed
// craft builder with real Three groups/lights, so no browser canvas is needed.
const {outputFiles}=await build({
 entryPoints:[fileURLToPath(new URL('./zHost.mjs',import.meta.url))],bundle:true,write:false,platform:'node',format:'esm',logLevel:'error',
 define:{'import.meta.env.VITE_REEL_BASE':'"/fixture/"'},
 plugins:[{name:'berth-builder-fixture',setup(build){
  build.onResolve({filter:/^three$/},()=>({path:import.meta.resolve('three'),external:true}));
  build.onResolve({filter:/\/(?:zMarina|zLive|riverPilot)\.mjs$|\/displayedWater\.ts$/},args=>({path:args.path,namespace:'berth-fixture'}));
  build.onLoad({filter:/.*/,namespace:'berth-fixture'},args=>{
   if(args.path.endsWith('riverPilot.mjs'))return {contents:'export const launchPoint=()=>{},riverPilot=()=>{};'};
   if(args.path.endsWith('displayedWater.ts'))return {contents:'export const getDisplayedWater=()=>undefined;'};
   if(args.path.endsWith('zLive.mjs'))return {contents:'export const loadZ=async()=>{};'};
   return {contents:`
    import * as T from 'three';
    const fixture=globalThis[Symbol.for('belle-dock-warmup-fixture')];
    export const boatLayout=()=>({center:[657.085,737.947]});
    export const openMarina=()=>{};
    export function installBerths(group,layout){
     fixture.beforeInstall?.(layout);
     const crafts=[0,1].map(index=>{
      const root=new T.Group();root.position.set(layout.center[0]+index,1,layout.center[1]-index);
      root.rotation.y=.7;root.scale.setScalar(1.2);
      root.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial()));
      root.add(new T.SpotLight(0xaff6ff,70,13,.36,.7),new T.SpotLight(0xaff6ff,70,13,.36,.7));
      group.add(root);return {root};
     });
     const entry={group,crafts,layout,updates:[],update(dt,time){this.updates.push({dt,time});crafts[0].root.position.y=time;}};
     fixture.installed.push(entry);return entry;
    }`};
  });
 }}],
});
let sequence=0;
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const visibleLights=scene=>{let count=0;scene.traverseVisible(object=>{if(object.isLight)count++;});return count;};
const transforms=scene=>{const result=[];scene.traverse(object=>result.push([object.uuid,...object.position.toArray(),...object.quaternion.toArray(),...object.scale.toArray()]));return result;};
async function fixture(t,{pendingAsset=false}={}){
 const asset=deferred(),state={installed:[],fetches:0,failFetch:false};
 if(!pendingAsset)asset.resolve();
 const key=Symbol.for('belle-dock-warmup-fixture'),old=globalThis[key],oldDocument=globalThis.document;
 globalThis[key]=state;globalThis.document={documentElement:{dataset:{}}};
 t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old;if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;});
 t.mock.method(globalThis,'fetch',async()=>{
  state.fetches++;await asset.promise;if(state.failFetch)throw new Error('fixture missing asset');
  return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};
 });
 const errors=[];t.mock.method(console,'error',error=>errors.push(error));
 const {dockWorld,ready}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text+`\n// fixture ${sequence++}`).toString('base64'));
 const scene=new T.Scene(),update=dockWorld(scene,{});
 return {scene,update,state,asset,errors,ready};
}

test('actual berth groups are ready before no-berth and four-light shader variants and return hidden without advancing time',async t=>{
 const f=await fixture(t,{pendingAsset:true}),seen=[];
 const task=f.update.prepareLighting(async(group,signal)=>{
  assert.equal(signal.aborted,false);assert.equal(visibleLights(f.scene),group?4:0);
  assert.equal(f.state.installed.length,2);if(group)assert(f.state.installed.some(entry=>entry.group===group));
  const before=transforms(f.scene);seen.push(group?.uuid);
  // Even an incidental loading-screen update cannot overwrite this topology.
  f.update(2310,-235,99);await Promise.resolve();
  assert.equal(visibleLights(f.scene),group?4:0);assert.deepEqual(transforms(f.scene),before);
 });
 await flush();assert.equal(f.state.installed.length,0);assert.equal(f.state.fetches,1);
 f.asset.resolve();assert.equal(await task,true);
 assert.equal(new Set(seen).size,3);assert.equal(seen[0],undefined);assert.equal(visibleLights(f.scene),0);
 assert(f.state.installed.every(entry=>entry.updates.length===0));
 assert.deepEqual(document.documentElement.dataset,{});
 await f.update.prepareLighting(async()=>{});assert.equal(f.state.installed.length,2);assert.equal(f.state.fetches,1);
});

test('runtime still uses the strict 265-metre range and restores craft visibility, pose and update cadence after warmup',async t=>{
 const f=await fixture(t);await f.update.prepareLighting(async()=>{});
 const yacht=f.state.installed[0],boat=f.state.installed[1],[x,z]=boat.layout.center;
 f.update(x+265,z,10);assert.equal(boat.group.visible,false);
 f.update(x+264.999,z,10);assert.equal(boat.group.visible,true);assert.equal(yacht.group.visible,false);
 f.scene.userData.helmedSub={club:1,index:0};f.update(x,z,11);
 assert.equal(boat.crafts[0].root.visible,false);assert.equal(visibleLights(f.scene),2);
 const before=transforms(f.scene),updates=boat.updates.slice(),dataset={...document.documentElement.dataset};
 assert.equal(await f.update.prepareLighting(async group=>{assert.equal(visibleLights(f.scene),group?4:0);}),true);
 assert.equal(boat.group.visible,true);assert.equal(yacht.group.visible,false);assert.equal(boat.crafts[0].root.visible,false);
 assert.deepEqual(transforms(f.scene),before);assert.deepEqual(boat.updates,updates);assert.deepEqual(document.documentElement.dataset,dataset);
 f.update(x,z,11.001);assert.deepEqual(boat.updates,updates);
 f.update(x+265,z,11.1);assert.equal(visibleLights(f.scene),0);assert.equal(document.documentElement.dataset.berth1,undefined);
});

test('preparation inside a visible club also warms its exit layout and restores all four original lights',async t=>{
 const f=await fixture(t);f.update(657.085,737.947,10);await flush();
 assert.equal(visibleLights(f.scene),4);
 const boat=f.state.installed[0],before=transforms(boat.group),updates=boat.updates.slice(),seen=[];
 assert.equal(await f.update.prepareLighting(async group=>{seen.push({group,lights:visibleLights(f.scene)});}),true);
 assert.deepEqual(seen.map(row=>row.lights),[0,4,4]);assert.equal(seen[0].group,undefined);
 assert.equal(boat.group.visible,true);assert.equal(visibleLights(f.scene),4);
 assert.deepEqual(transforms(boat.group),before);assert.deepEqual(boat.updates,updates);
});

test('cancelled model wait never installs late groups and does not cancel a shared marina request',async t=>{
 const f=await fixture(t,{pendingAsset:true}),cancel=new AbortController();let calls=0;
 const shared=f.ready();
 const task=assert.rejects(f.update.prepareLighting(async()=>{calls++;},{signal:cancel.signal}),{name:'AbortError'});
 await flush();cancel.abort();await task;
 assert.equal(f.state.fetches,1);assert.equal(f.state.installed.length,0);assert.equal(getEventListeners(cancel.signal,'abort').length,0);
 f.asset.resolve();await shared;await flush();assert.equal(f.state.installed.length,0);assert.equal(calls,0);
 assert.equal(await f.update.prepareLighting(async()=>{calls++;}),true);assert.equal(calls,3);assert.equal(f.state.fetches,1);
});

test('asset timeout is optional, cannot publish late groups, and a later preparation can reuse the completed asset',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=await fixture(t,{pendingAsset:true});let calls=0;
 const task=f.update.prepareLighting(async()=>{calls++;});await flush();t.mock.timers.tick(45_000);
 assert.equal(await task,false);assert.equal(f.errors.length,1);assert.match(f.errors[0].message,/Berth asset.*deadline/);
 f.asset.resolve();await flush();assert.equal(f.state.installed.length,0);assert.equal(calls,0);
 assert.equal(await f.update.prepareLighting(async()=>{calls++;}),true);assert.equal(calls,3);assert.equal(f.state.fetches,1);
});

test('optional asset rejection retains lazy retry and leaves the island scene untouched',async t=>{
 const f=await fixture(t);f.state.failFetch=true;
 assert.equal(await f.update.prepareLighting(async()=>{assert.fail('unavailable asset cannot compile');}),false);
 assert.equal(f.errors.length,1);assert.equal(f.scene.children.length,0);
 f.state.failFetch=false;f.update(657.085,737.947,10);await flush();
 assert.equal(f.state.fetches,2);assert.equal(f.state.installed.length,1);assert.equal(visibleLights(f.scene),4);
});

test('late runtime asset completion cannot add visible lights after leaving the club range',async t=>{
 const f=await fixture(t,{pendingAsset:true});f.update(657.085,737.947,10);await flush();
 f.update(0,0,11);f.asset.resolve();await flush();assert.equal(f.scene.children.length,0);
 f.update(657.085,737.947,12);await flush();assert.equal(f.state.installed.length,1);assert.equal(visibleLights(f.scene),4);
});

test('callback failure restores original state and remains an error rather than an optional asset failure',async t=>{
 const f=await fixture(t);let calls=0;
 await assert.rejects(f.update.prepareLighting(async()=>{calls++;throw new Error('fixture shader link failed');}),/shader link failed/);
 assert.equal(calls,1);assert.equal(f.errors.length,0);assert.equal(visibleLights(f.scene),0);
 assert.equal(await f.update.prepareLighting(async()=>{calls++;}),true);assert.equal(calls,4);assert.equal(f.state.installed.length,2);
});

test('cancellation waits for callback cleanup before restoring visibility or starting another preparation',async t=>{
 const f=await fixture(t),cancel=new AbortController(),cleanup=deferred(),entered=deferred();let nextCalls=0;
 const first=assert.rejects(f.update.prepareLighting(async(group,signal)=>{
  if(!group)return;
  entered.resolve();await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{
   cleanup.promise.then(()=>{assert.equal(group.visible,true);assert.equal(visibleLights(f.scene),4);reject(signal.reason);});
  },{once:true}));
 },{signal:cancel.signal}),{name:'AbortError'});
 await entered.promise;cancel.abort();
 const second=f.update.prepareLighting(async group=>{nextCalls++;assert.equal(visibleLights(f.scene),group?4:0);});
 await flush();assert.equal(nextCalls,0);assert.equal(visibleLights(f.scene),4);
 cleanup.resolve();await first;assert.equal(await second,true);assert.equal(nextCalls,3);assert.equal(visibleLights(f.scene),0);
 assert.equal(getEventListeners(cancel.signal,'abort').length,0);
});

test('the shader deadline aborts its owned signal and awaits cooperating cleanup',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=await fixture(t);let callbackSignal;
 const task=assert.rejects(f.update.prepareLighting(async(group,signal)=>{
  callbackSignal=signal;await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 }),/Berth shader preparation exceeded its deadline/);
 await flush();assert(callbackSignal);t.mock.timers.tick(90_000);await task;
 assert.equal(callbackSignal.aborted,true);assert.equal(visibleLights(f.scene),0);assert.equal(f.errors.length,0);
});

test('pre-aborted or invalid requests never dispatch asset work',async t=>{
 const f=await fixture(t),cancel=new AbortController();cancel.abort();
 await assert.rejects(f.update.prepareLighting(async()=>{},{signal:cancel.signal}),{name:'AbortError'});
 for(const timeoutMs of [0,-1,Infinity,120001])await assert.rejects(f.update.prepareLighting(async()=>{},{timeoutMs}),/Invalid berth preparation deadline/);
 assert.equal(f.state.fetches,0);assert.equal(f.scene.children.length,0);assert.equal(getEventListeners(cancel.signal,'abort').length,0);
});
