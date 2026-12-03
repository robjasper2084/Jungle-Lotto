import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hydroSceneReady,nextHydroCamera} from './hydrofestSceneReadiness.mjs';

test('a timed Detroit race waits for both exterior loads and GPU preparation',()=>{
 assert.equal(hydroSceneReady({}),true);
 for(const stage of ['initializing','preparing','waterfrontPending','sceneryPending'])assert.equal(hydroSceneReady({[stage]:true}),false,stage);
 // Changing back to training must not release a timed run while previously
 // requested Detroit assets can still attach and compile on the main thread.
 assert.equal(hydroSceneReady({synthetic:true,waterfrontPending:true,sceneryPending:true}),false);
 assert.equal(hydroSceneReady({synthetic:true,preparing:true}),false);
});

test('camera cycles keep old modes and skip unavailable geographic views',()=>{
 assert.deepEqual([0,1,2,3,4].map(n=>nextHydroCamera(n,true,false)),[1,2,3,4,0]);
 assert.deepEqual([0,1,2,4].map(n=>nextHydroCamera(n,false,false)),[1,2,4,0]);
 assert.deepEqual([0,1,2].map(n=>nextHydroCamera(n,false,true)),[1,2,0]);
});
