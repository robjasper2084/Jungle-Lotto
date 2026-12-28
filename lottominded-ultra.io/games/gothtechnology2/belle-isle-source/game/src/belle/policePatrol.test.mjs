import {setGTMode} from './patrolSelection.mjs';
import {detroitPoliceCar} from './detroitPoliceCar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('retired police cars cannot construct a second vehicle or allocate its atlas',()=>{
 for(const kind of ['dpd-utility','dpd-charger','patrol-mustang'])assert.throws(()=>detroitPoliceCar(kind),/Unsupported police car/);
});

test('GT response changes without moving the patrol or replacing its model',()=>{
 const model={},gt={kind:'dpd-mach-e',patrol:true,s:221,model};
 const civilian={kind:'chrysler-black'},cars=[{kind:'cadillac'},civilian,gt];
 const acceleration=['whisper','engage','unbridle'].map(mode=>{
  setGTMode(cars,mode);
  assert.equal(gt.powerHp,480);return gt.acceleration;
 });
 assert(acceleration[0]<acceleration[1]&&acceleration[1]<acceleration[2]);
 setGTMode(cars,'unbridle-400');
 assert.equal(gt.powerHp,400);assert(gt.acceleration<acceleration[2]);
 assert.equal(gt.s,221);assert.equal(gt.model,model);assert.equal(civilian.driveMode,undefined);
 setGTMode(cars,'unknown');assert.equal(gt.driveMode,'engage');
});
