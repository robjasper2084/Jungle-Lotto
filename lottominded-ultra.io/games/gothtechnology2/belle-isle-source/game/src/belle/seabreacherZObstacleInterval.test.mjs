import {test} from 'node:test';
import assert from 'node:assert/strict';
import {linearOriginPath,encloseObstacle,createObstacleInterval} from './seabreacherZObstacleInterval.mjs';
const identity=[1,0,0,0,1,0,0,0,1],localBounds={min:[-1,-1,-2],max:[1,2,2]},coverage={min:[-100,-20,-100],max:[100,20,100]};
const volume={minX:-3,maxX:3,minZ:-3,maxZ:3,minDepth:-1.5,maxDepth:1.5};
const obstacle=(a,b,options={})=>encloseObstacle({id:'boat',localBounds,originPath:linearOriginPath(a,b),attitude:'fixed',rotation:identity,...options});
const frame=(obstacles,options={})=>createObstacleInterval({startMs:0,endMs:1000,expectedIds:['boat'],obstacles,coverage,...options});
test('moving boat blocks the complete swept interval even with both endpoints clear',()=>{
 assert.equal(frame([obstacle([-10,0,0],[-10,0,0])]).query(volume,0,1000).clear,true);
 assert.equal(frame([obstacle([10,0,0],[10,0,0])]).query(volume,0,1000).clear,true);
 assert.deepEqual(frame([obstacle([-10,0,0],[10,0,0])]).query(volume,0,1000),{clear:false,reason:'obstacle',id:'boat'});
});
test('negative-down bed depths convert correctly to Y-up for submerged hull and full ascent',()=>{
 const f=frame([obstacle([0,0,0],[0,0,0])]);
 assert.equal(f.query({...volume,minDepth:2,maxDepth:5},0,100).clear,true);
 assert.equal(f.query({...volume,minDepth:-1.5,maxDepth:5},0,100).clear,false);
});
test('fixed nontrivial yaw encloses the rotated model',()=>{
 const o=obstacle([0,0,0],[0,0,0],{rotation:[0,0,1,0,1,0,-1,0,0]});
 assert.ok(o.min[0]<=-2&&o.max[0]>=2&&o.min[2]<=-1&&o.max[2]>=1);
});
test('arbitrary attitude bound contains all local corner rotations',()=>{
 const o=obstacle([0,0,0],[0,0,0],{attitude:'any'});
 assert.ok(o.min.every(v=>v<=-3)&&o.max.every(v=>v>=3));
});
test('touching obstacle boundary blocks clearance',()=>{
 const f=frame([obstacle([4,0,0],[4,0,0])]);
 assert.equal(f.query(volume,0,100).clear,false);
});
test('stale, reversed and out-of-volume queries fail closed',()=>{
 const f=frame([obstacle([30,0,0],[30,0,0])]);
 for(const [v,a,b] of [[volume,-1,2],[volume,0,1001],[volume,20,10],[{...volume,maxX:101},0,1],[{...volume,minDepth:5,maxDepth:2},0,1]])assert.equal(f.query(v,a,b).clear,false);
});
test('missing inventory, duplicate identity and invalid transforms are rejected',()=>{
 const o=obstacle([0,0,0],[0,0,0]);
 assert.throws(()=>frame([]));
 assert.throws(()=>frame([o,o],{expectedIds:['boat','second']}));
 assert.throws(()=>frame([o],{endMs:1001}));
 assert.throws(()=>obstacle([0,0,0],[1,0,0],{rotation:[2,0,0,0,1,0,0,0,1]}));
 assert.throws(()=>obstacle([0,0,0],[1,0,0],{attitude:'unverified'}));
});
test('submitted bounds cannot be weakened by later mutation',()=>{
 const o=obstacle([0,0,0],[0,0,0]),f=frame([o]);o.min[0]=100;o.max[0]=101;
 assert.equal(f.query(volume,0,100).clear,false);
});
