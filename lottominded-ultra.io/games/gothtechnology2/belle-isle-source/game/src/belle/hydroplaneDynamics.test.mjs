import test from 'node:test';
import assert from 'node:assert/strict';
import {HydroplaneDynamics,HYDROPLANE_SPEC} from './hydroplaneDynamics.mjs';
function physicsTests(test,a){
 const flat={sampleWater:()=>({height:0})};
 const control={throttle:1,steer:0,trim:0};
 const run=(sim,seconds,c=control,e=flat)=>{let s;for(let i=0;i<Math.round(seconds/HYDROPLANE_SPEC.stepSeconds);i++)s=sim.step(c,e);return s;};
 test("physical references are consistent with existing unlimited profile",()=>{a.equal(HYDROPLANE_SPEC.massKg,3062);a.equal(HYDROPLANE_SPEC.powerWatts,2237100);a.equal(new HydroplaneDynamics().snapshot().contactLoadsN.length,3);});
 test("stationary hull settles with balanced three point support",()=>{const s=run(new HydroplaneDynamics(),5,{throttle:0,steer:0});a.ok(Math.abs(s.contactLoadsN.reduce((x,y)=>x+y,0)-HYDROPLANE_SPEC.massKg*9.81)<100);a.ok(Math.abs(s.pitch)<.01);a.ok(Math.abs(s.roll)<.01);a.equal(s.speedMps,0);a.equal(s.roosterTail.intensity,0);});
 test("turbine spools progressively, not instantly",()=>{const sim=new HydroplaneDynamics();const s=sim.step(control,flat);a.ok(s.spool>0&&s.spool<.01);const t=run(sim,2);a.ok(t.spool>.6&&t.spool<.8);a.ok(t.speedMps>s.speedMps);});
 test("full throttle 90 second run reaches 150+ mph without instability",()=>{const s=run(new HydroplaneDynamics(),90);a.equal(s.incident,null);a.ok(s.speedMps>150/2.236936&&s.speedMps<100);a.ok(s.aeroLiftN>0);a.ok(s.planing>.99);a.ok(s.roosterTail.heightM>8&&s.roosterTail.heightM<=18);});
 test("zero throttle decelerates with thermal and spool recovery",()=>{const sim=new HydroplaneDynamics(),a0=run(sim,40),b=run(sim,20,{throttle:0,steer:0});a.ok(b.speedMps<a0.speedMps);a.ok(b.spool<a0.spool);a.ok(b.temperatureLoad<a0.temperatureLoad);});
 test("current changes world travel without adding propulsion speed",()=>{const sim=new HydroplaneDynamics(),s=run(sim,1,{throttle:0,steer:0},{sampleWater:()=>({height:0,currentX:1.5,currentZ:-.5})});a.ok(Math.abs(s.x-1.5)<1e-8);a.ok(Math.abs(s.z+.5)<1e-8);a.equal(s.speedMps,0);});
 test("cross-sponson wake produces unequal loads and correct roll sign",()=>{const sim=new HydroplaneDynamics();const s=sim.step({throttle:0,steer:0},{sampleWater:x=>({height:x>0?.18:0})});a.ok(s.contactLoadsN[1]>s.contactLoadsN[0]);a.ok(s.rollRate>0);});
 test("lost water contact reduces propulsive bite",()=>{const sim=new HydroplaneDynamics({initialSpeedMps:70});const first=sim.step(control,{sampleWater:()=>({height:-2})});a.equal(first.contactLoadsN[2],0);a.ok(first.speedMps<70);a.equal(first.roosterTail.intensity,0);});
 test("steering causes signed yaw with bounded angular rate",()=>{const sim=new HydroplaneDynamics();run(sim,25);const s=run(sim,2,{throttle:1,steer:.4});a.ok(s.yawRate>0&&s.yawRate<.32);a.equal(s.incident,null);});
 test("all handling profiles are deterministic across identical inputs",()=>{for(const mode of ["arcade","sport","professional"]){const p=new HydroplaneDynamics({mode}),q=new HydroplaneDynamics({mode});a.deepEqual(run(p,2),run(q,2));}});
 test("malformed environment or input is rejected without mutation",()=>{const sim=new HydroplaneDynamics(),s=sim.snapshot();a.throws(()=>sim.step({throttle:NaN,steer:0},flat));a.throws(()=>sim.step(control,{sampleWater:()=>({height:Infinity})}));a.throws(()=>sim.step(control,{sampleWater:()=>({height:0,currentX:99})}));a.equal(sim.snapshot(),s);});
 test("snapshot and nested telemetry are immutable",()=>{const sim=new HydroplaneDynamics(),s=sim.step(control,flat);a.ok(Object.isFrozen(s)&&Object.isFrozen(s.contactLoadsN)&&Object.isFrozen(s.roosterTail));});
 test("pitch upset can trigger blow-over; terminal model stops advancing",()=>{const sim=new HydroplaneDynamics({initialSpeedMps:85});let s;const e={sampleWater:(x,z,t)=>({height:t<.3?(z>t*85?1.8:-.4):0}),windZ:-20};for(let i=0;i<360;i++){s=sim.step(control,e);if(s.incident)break;}a.equal(s.incident,"blow-over");a.equal(sim.step(control,flat),s);});
 test("headwind raises aerodynamic lift at matching water-relative speed",()=>{const p=new HydroplaneDynamics({initialSpeedMps:75}),q=new HydroplaneDynamics({initialSpeedMps:75});a.ok(p.step(control,{...flat,windZ:-8}).aeroLiftN>q.step(control,flat).aeroLiftN);});
 test("fixed-step clock does not drift over a 90 second run",()=>{const s=run(new HydroplaneDynamics(),90,{throttle:0,steer:0});a.equal(s.tick,10800);a.equal(s.timeSeconds,90);});
}
physicsTests(test,assert);
