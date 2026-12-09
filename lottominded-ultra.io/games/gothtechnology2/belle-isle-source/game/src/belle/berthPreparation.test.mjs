import assert from 'node:assert/strict';
import test from 'node:test';
import {withinBerthRange,loadBerthSlot} from './berthPreparation.mjs';

test('the existing earlier bridge station is inside the original Boat Club radius',()=>{
 const layout={center:[657.085,737.947]},a=[92.0124026620756,163.1098535046261],b=[433.59,773.67];
 const station=f=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
 assert.equal(withinBerthRange(layout,...station(.8)),false);
 assert.equal(withinBerthRange(layout,...station(.94)),true);
 assert.equal(withinBerthRange(layout,460.23,821.79),true);
 assert.equal(withinBerthRange({center:[0,0]},265,0),false);
});

test('preparation and gameplay share one load and never install a second fleet',async()=>{
 let loads=0,installs=0,release;
 const slot={},group={visible:false};
 const ready=()=>{loads++;return new Promise(resolve=>{release=resolve;});};
 const first=loadBerthSlot(slot,ready,()=>{installs++;return slot.group=group;});
 const second=loadBerthSlot(slot,ready,()=>assert.fail('duplicate berth installation'));
 assert.equal(first,second);assert.equal(slot.tried,true);assert.equal(loads,1);
 release();assert.equal(await first,group);assert.equal(await second,group);
 assert.equal(slot.loading,undefined);assert.equal(installs,1);
 assert.equal(await loadBerthSlot(slot,ready,()=>assert.fail('existing berth reinstalled')),group);
 assert.equal(loads,1);assert.equal(group.visible,false);
});

test('failed loads are not cached as successful and can be retried explicitly',async()=>{
 const slot={},failure=Error('missing berth assets');
 await assert.rejects(loadBerthSlot(slot,()=>Promise.reject(failure),()=>assert.fail('unloaded berth installed')),failure);
 assert.equal(slot.loading,undefined);assert.equal(slot.group,undefined);
 const group={};assert.equal(await loadBerthSlot(slot,()=>Promise.resolve(),()=>slot.group=group),group);
 assert.equal(slot.loading,undefined);assert.equal(slot.group,group);
});
