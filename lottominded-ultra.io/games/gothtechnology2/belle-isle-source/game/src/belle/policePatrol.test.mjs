import {setGTMode} from './patrolSelection.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('GT response changes without moving either patrol or replacing their models',()=>{
 const model={},gt={kind:'dpd-mach-e',patrol:true,s:221,model};
 const suv={kind:'dpd-utility',patrol:true},cars=[{kind:'cadillac'},suv,gt];
 const acceleration=['whisper','engage','unbridle'].map(mode=>{
  setGTMode(cars,mode);
  assert.equal(gt.powerHp,480);return gt.acceleration;
 });
 assert(acceleration[0]<acceleration[1]&&acceleration[1]<acceleration[2]);
 setGTMode(cars,'unbridle-400');
 assert.equal(gt.powerHp,400);assert(gt.acceleration<acceleration[2]);
 assert.equal(gt.s,221);assert.equal(gt.model,model);assert.equal(suv.driveMode,undefined);
 setGTMode(cars,'unknown');assert.equal(gt.driveMode,'engage');
});
