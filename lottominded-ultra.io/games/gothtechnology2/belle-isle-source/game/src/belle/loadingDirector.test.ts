import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadingArea,shuffle,shots} from './loadingDirector.ts';
import type {ParkMap} from './terrain.ts';

test('each loading reel visits all four scenes with a location-aware opener',()=>{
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
test('classify a closed coastline, preserve, marina and active boat',()=>{
 const m={island:[[0,0],[500,0],[500,500],[0,500]],shoreline:[],water:[]} as unknown as ParkMap;
 assert.equal(loadingArea(m,0,250,false),'river');
 assert.equal(loadingArea(m,250,250,false),'island');
 assert.equal(loadingArea(m,3078,13,false),'preserve');
 assert.equal(loadingArea(m,657,738,false),'marina');
 assert.equal(loadingArea(m,657,738,true),'course');
});
