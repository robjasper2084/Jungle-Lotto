import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {stick,proximity,margin} from './zInput.mjs';
import {createTrainingBasin} from './seabreacherZTrainingBasin.mjs';
const env=createTrainingBasin(),s={depthLimit:12,speed:0,pitch:0,verticalSpeed:0,pose:{x:8,z:14,depth:8,heading:0}};
test('neutral dead zone, full diagonal and invalid drag',()=>{
 assert.deepEqual(stick(2,-2,50),{x:0,y:0});assert.deepEqual(stick(NaN,5,50),{x:0,y:0});
 const {x,y}=stick(55,-55,40);assert(x>0&&y<0&&Math.abs(Math.hypot(x,y)-1)<1e-9);
});
test('dock prompt requires alignment, proximity and stillness',()=>{
 assert.equal(proximity(s,env).action,'Dock');
 for(const q of [{speed:1},{verticalSpeed:-.2},{pose:{...s.pose,heading:1}},{pose:{...s.pose,depth:6}}])assert.equal(proximity({...s,...q},env).action,'Align');
 assert.equal(proximity({...s,docked:'station'},env).action,'Release');
});
test('look-ahead catches a blocked path and motion towards the depth limit',()=>{
 const q={...s,pose:{x:0,z:36,depth:6,heading:0}};
 assert.equal(margin(q,env,0,0),'CLEAR');assert.equal(margin({...q,speed:2},env,0,0),'CAUTION');
 assert.equal(margin({...s,pose:{...s.pose,depth:12}},env,1,0),'LIMIT');
 assert.equal(margin({...s,collision:true},env,0,0),'BOUNDARY');
});
