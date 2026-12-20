import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assertIslandFleet,nearestPath,waitForFleet} from './belle-fleet-guide.mjs';

const fleet=()=>({
 total:4,cadillacs:1,chryslers:1,patrols:2,islandOnly:true,
 cars:['cadillac','chrysler-black','dpd-mach-e','dpd-utility']
  .map((kind,id)=>({kind,id,patrol:id>=2}))
});

test('wait for simulation publication, then validate the exact island roster',async t=>{
 const snapshot=fleet();
 t.after(()=>{delete globalThis.window;});
 globalThis.window={};
 await waitForFleet({waitForFunction(probe,arg,options){
  assert.equal(options.timeout,180000);
  assert.equal(probe(),false);
  window.carTrafficStatus=()=>({cars:[]});
  assert.equal(probe(),false);
  window.carTrafficStatus=()=>snapshot;
  assert.equal(probe(),true);
  assertIslandFleet(snapshot);
  snapshot.total=10;
  assert.equal(probe(),true,'a published mismatch must fail immediately, not wait three minutes');
  assert.throws(()=>assertIslandFleet(snapshot),/four ambient/);
 }});
});

test('reject missing, duplicate, wrong-model, off-island and misassigned cars',()=>{
 const exact=fleet();
 exact.cars.reverse();
 assertIslandFleet(exact);
 for(const change of [
  f=>f.cars.pop(), f=>f.cars[0].id=1, f=>f.cars[2].kind='dpd-charger',
  f=>f.cars[1].kind='chrysler-white', f=>f.islandOnly=false,
  f=>f.cars[0].patrol=true, f=>f.patrols=1, f=>f.chryslers=8, f=>f.cadillacs=2,
 ]){
  const bad=fleet();change(bad);
  assert.throws(()=>assertIslandFleet(bad),assert.AssertionError);
 }
});

test('use a reachable path closest to the moving Chrysler',()=>{
 const places=[{name:'Fountain',x:0,z:0},{name:'Pier',x:600,z:60},{name:'Closed',x:630,z:60}];
 const available=new Set(['Fountain','Pier']);
 assert.equal(nearestPath(places,available,{x:630,z:60}),'Pier');
 assert.equal(nearestPath(places,available,{x:10,z:2}),'Fountain');
 assert.throws(()=>nearestPath(places,available,null),/coordinates/);
});
