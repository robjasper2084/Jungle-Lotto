import test from 'node:test';
import assert from 'node:assert/strict';
import {BasinLeapInput} from './basinLeapInput.mjs';
import {HydroZ} from './zHydro.mjs';
const snapshot=(depth,extra={})=>({pose:{depth},alt:0,recovery:0,...extra});
const neutral={throttle:0,dive:0,trim:0,steer:.2};
test('shallow requests never arm until released and held again at depth',()=>{
 const c=new BasinLeapInput();
 assert.equal(c.apply(neutral,snapshot(1),true),neutral);
 assert.match(c.reason,/4 m/);
 assert.equal(c.apply(neutral,snapshot(5),true),neutral);
 c.apply(neutral,snapshot(5),false);
 assert.deepEqual(c.apply(neutral,snapshot(5),true),{...neutral,throttle:1,dive:-1,trim:-.86});
});
test('armed rise persists through shallow water but disarms on air, landing, interruption or release',()=>{
 const c=new BasinLeapInput();c.apply(neutral,snapshot(5),true);
 assert.equal(c.apply(neutral,snapshot(.3),true).dive,-1);
 assert.equal(c.apply(neutral,snapshot(0,{alt:2}),true),neutral);
 assert.equal(c.apply(neutral,snapshot(5),true),neutral);
 c.apply(neutral,snapshot(5),false);
 assert.equal(c.apply(neutral,snapshot(5),true).throttle,1);
 assert.equal(c.apply(neutral,snapshot(5),true,true),neutral);
 assert.equal(c.apply(neutral,snapshot(5,{emergency:'manual'}),true),neutral);
 assert.equal(c.apply({...neutral,deadMan:true},snapshot(5),true).throttle,0);
});
test('existing hydro controller executes assisted breach and landing with swept poses',()=>{
 const c=new BasinLeapInput(),h=new HydroZ(0,0,0);
 h.pose.depth=h.targetDepth=4;h.speed=4;h.drive=1;
 const tank={sample:()=>({wet:true,bottomDepth:14,surfaceClear:true}),sweep:()=>true};
 let peak=0;const phases=new Set();
 for(let i=0;i<360;i++){const s=h.advance(1/60,c.apply(neutral,h.snapshot(),true),tank);peak=Math.max(peak,s.alt);phases.add(s.mode);assert(s.pose.depth>=0)}
 assert(peak>2.5);assert(phases.has('airborne'));assert(phases.has('impact'));
});
test('existing swept-hull veto remains active during assisted rise',()=>{
 const c=new BasinLeapInput(),h=new HydroZ(0,0,0);h.pose.depth=h.targetDepth=5;h.speed=4;h.drive=1;
 const before={...h.pose},env={sample:()=>({wet:true,bottomDepth:14,surfaceClear:true}),sweep:()=>false};
 const s=h.advance(1/60,c.apply(neutral,h.snapshot(),true),env);
 assert(s.collision);assert.deepEqual(s.pose,before);
});
