import test from 'node:test';
import assert from 'node:assert/strict';
import {circuitCameraOffset,circuitPeerObstacle} from './skyCircuitMotion.ts';

const origin={x:0,y:.65,z:0},forward={x:0,y:0,z:1};
test('peer contact sweeps the full flight segment without tunneling or writing poses',()=>{
 const peer=Object.freeze({x:0,y:0,z:30});
 assert.equal(circuitPeerObstacle(origin,forward,50,.9,peer),28);
 assert.equal(circuitPeerObstacle(origin,forward,27,.9,peer),null);
 assert.equal(circuitPeerObstacle(origin,forward,50,.9,{...peer,x:2.1}),null);
 assert.equal(circuitPeerObstacle({...origin,y:5},forward,50,.9,peer),null);
 assert.deepEqual(peer,{x:0,y:0,z:30});
});
test('touching peers can separate, stale/missing or malformed observations cannot collide',()=>{
 const peer={x:0,y:0,z:1};
 assert.equal(circuitPeerObstacle(origin,forward,1,.9,peer),0);
 assert.equal(circuitPeerObstacle(origin,{x:0,y:0,z:-1},1,.9,peer),null);
 assert.equal(circuitPeerObstacle(origin,forward,100,.9,null),null);
 assert.equal(circuitPeerObstacle(origin,forward,100,.9,{x:NaN,y:0,z:0}),null);
 assert.equal(circuitPeerObstacle(origin,forward,100,Infinity,peer),null);
});
test('team framing is bounded, fades at range, and leaves solo/cockpit frames unchanged',()=>{
 const self={x:10,y:20,z:30},zero={x:0,y:0,z:0,back:0};
 assert.deepEqual(circuitCameraOffset(self,null),zero);
 assert.deepEqual(circuitCameraOffset(self,{x:10,y:20,z:91}),zero);
 assert.deepEqual(circuitCameraOffset(self,{x:10,y:NaN,z:30}),zero);
 const near=circuitCameraOffset(self,{x:20,y:40,z:40});
 assert.equal(near.x,3.5);assert.equal(near.y,3);assert.equal(near.z,3.5);assert.ok(near.back<=14);
 assert.ok(circuitCameraOffset(self,{x:10,y:20,z:89.99}).z<.02,'no camera snap at the distance cutoff');
});
