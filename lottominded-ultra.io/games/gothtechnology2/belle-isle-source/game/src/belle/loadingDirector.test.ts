import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chapterSeconds,loadingArea,loadingPlaylist,shuffle,shots} from './loadingDirector.ts';
import type {ParkMap} from './terrain.ts';

test('the four island scenes keep a location-aware order',()=>{
 for(const previous of Object.keys(shots))for(const seed of [0,.25,.5,.99]){
  for(const [area,first] of [['course','sprint'],['marina','harbor'],['preserve','grove']]){
   const order=shuffle(area,previous,()=>seed);
   assert.notEqual(order[0],previous);
   assert.equal(order[first===previous?1:0],first);
   assert.equal(new Set(order).size,4);
  }
  assert.notEqual(shuffle('island',previous,()=>seed)[0],previous);
  assert.notEqual(shuffle('river',previous,()=>seed)[0],'grove');
 }
});
test('every visit opens on MacArthur Bridge, rotates the first dive and retains every chapter once',()=>{
 let previous='';
 for(const first of ['launch-dive','perch-patrol','surface-run','launch-dive']){
  const order=loadingPlaylist('marina','grove',new URLSearchParams(),previous);
  assert.deepEqual(order.slice(0,3),['bridge-approach','lift-off',first]);
  assert.deepEqual(order.slice(5,8),['cadillac','onboard','harbor']);
  assert.deepEqual(order.slice().sort(),Object.keys(shots).sort());
  assert.equal(order.length*chapterSeconds,105);
  previous=first;
 }
});
test('short and preserve previews retain their requested first shot',()=>{
 assert.deepEqual(loadingPlaylist('marina','sprint',new URLSearchParams('reel=short')),['bridge-approach']);
 assert.deepEqual(loadingPlaylist('marina','grove',new URLSearchParams('loading=preserve&reel=short')),['grove']);
 assert.equal(loadingPlaylist('marina','grove',new URLSearchParams('loading=preserve'))[0],'grove');
});
test('classify a closed coastline, preserve, marina and active boat',()=>{
 const m={island:[[0,0],[500,0],[500,500],[0,500]],shoreline:[],water:[]} as unknown as ParkMap;
 assert.equal(loadingArea(m,0,250,false),'river');
 assert.equal(loadingArea(m,250,250,false),'island');
 assert.equal(loadingArea(m,3078,13,false),'preserve');
 assert.equal(loadingArea(m,657,738,false),'marina');
 assert.equal(loadingArea(m,657,738,true),'course');
});
