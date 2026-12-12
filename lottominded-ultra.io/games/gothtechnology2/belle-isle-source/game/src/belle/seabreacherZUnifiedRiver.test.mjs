import test from 'node:test';
import assert from 'node:assert/strict';
import {createUnifiedRiverVolume} from './unifiedRiverVolume.mjs';
import {UnifiedRiverHydro,RiverLeapInput} from './unifiedRiverHydro.mjs';
const origin={x:0,z:0,depth:0,heading:0};
const fixtures=over=>createUnifiedRiverVolume({wet:()=>true,bed:()=>5.49,excluded:()=>false,solidRay:()=>null,trafficRay:()=>null,surfaceSweep:()=>true,...over});
const run=(h,t,input,env,hz=60)=>{
 for(let i=0;i<Math.round(t*hz);i++){
  const alt=h.alt;h.advance(1/hz,input,{sample:env.sample,breachClearance:env.breachClearance,sweep:(a,b)=>env.sweep(a,b,alt,h.alt,h.pitch)});
 }
 return h.snapshot();
};
test('depth is bounded by every intersecting hull-expanded cell; excluded cells stay surface-only',()=>{
 const v=fixtures({excluded:b=>b.maxX>=10,bed:b=>b.maxZ>=8?2:5.49});
 assert.equal(v.sample(0,0).bottomDepth,5.49);
 assert.equal(v.sample(7,0).bottomDepth,1.5);
 assert.equal(v.sweep(origin,{...origin,x:7}),true);
 assert.equal(v.sweep({...origin,depth:1},{...origin,x:7,depth:1}),false);
 assert.equal(v.sweep({...origin,depth:3},{...origin,z:5,depth:3}),false);
 assert.equal(v.sweep({...origin,depth:4},{...origin,depth:4}),false);
});
test('independent heave, pitch, yaw, roll and strafe remain swept',()=>{
 const env=fixtures(),h=new UnifiedRiverHydro(0,0,0,{surfaceSpeedLimit:8});
 let s=run(h,4,{heave:1},env);assert(s.pose.depth>1.5);assert(Math.abs(s.pose.x)<.01);assert(Math.abs(s.pose.z)<.01);
 s=run(h,1,{pitch:1,roll:1,side:1,steer:1},env);assert(s.pitch<-.03);assert(s.roll>.1);assert(s.pose.x>.1);assert(Math.abs(s.pose.heading)>.1);
 const before={...h.pose};s=run(h,.1,{side:1},fixtures({solidRay:()=>0}));assert(s.collision);assert.deepEqual(s.pose,before);
});
test('surface-to-depth-to-air uses one pose and the original powered breach',()=>{
 const env=fixtures(),h=new UnifiedRiverHydro(0,0,0);
 run(h,5,{heave:1},env);assert(h.pose.depth>=2.6);
 h.speed=4;h.drive=1;
 const leap=new RiverLeapInput(),phases=new Set();let peak=0;
 for(let i=0;i<600;i++){
  const s=run(h,1/60,leap.apply({throttle:0},h.snapshot(),true).input,env);
  phases.add(s.mode);peak=Math.max(peak,s.alt);assert(s.pose.depth>=0);
 }
 assert(peak>2.5);assert(phases.has('airborne'));assert(phases.has('impact'));
});
test('dynamic traffic and overhead obstruction veto breach; unknown water cannot dive',()=>{
 const blocked=fixtures({trafficRay:()=>0});assert.equal(blocked.breachClearance({...origin,depth:3},10),false);
 assert.equal(blocked.sweep({...origin,depth:2},{...origin,depth:1}),false);
 const dry=fixtures({wet:()=>false});assert.equal(dry.sample(0,0),undefined);
 const leap=new RiverLeapInput(),s={pose:{depth:1},alt:0,recovery:0};
 assert.equal(leap.apply({},s,true).surfaceLeap,false);
 assert.equal(leap.apply({}, {...s,pose:{depth:3}},true).input.poweredBreach,undefined);
 leap.apply({},s,false);assert.equal(leap.apply({}, {...s,pose:{depth:3}},true).input.poweredBreach,true);
});
test('surface-only fallback preserves its depth lock and ordinary movement',()=>{
 const v=fixtures({excluded:()=>true}),h=new UnifiedRiverHydro(0,0,0,{surfaceSpeedLimit:8});
 const s=run(h,2,{throttle:1,heave:1},v);assert.equal(s.pose.depth,0);assert(s.pose.z>0);
});

test('surface leap is an edge-triggered request, never an automatic second jump',()=>{
 const leap=new RiverLeapInput(),s={pose:{depth:0},alt:0,recovery:0};
 assert(leap.apply({},s,true).surfaceLeap);
 assert(!leap.apply({},s,true).surfaceLeap);
 leap.apply({},s,false);assert(!leap.apply({emergency:true},s,true).surfaceLeap);
});
