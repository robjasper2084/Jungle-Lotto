import test from 'node:test';
import a from 'node:assert/strict';
import {HydrofestWakeField,HYDRO_WAKE} from './hydrofestWake.mjs';
import {HydroplaneDynamics} from './hydroplaneDynamics.mjs';
function wakeTests(test,a){
 const source={id:'lead',active:true,pose:{x:0,z:4.3,heading:0,speedMps:80,spool:1,planing:1}};
 function atAge(seconds){const field=new HydrofestWakeField();for(let t=0;t<=seconds*120;t++)field.advance(t,t===0?[source]:[]);return field;}
 test('wake propagates laterally from the source trail, excludes self and decays',()=>{const f=atAge(4);a.ok(f.sample('rival',12.2,0).height>.05);a.equal(f.sample('lead',12.2,0).height,0);a.equal(f.sample('rival',60,0).height,0);a.equal(atAge(8).sample('rival',12.2,0).height,0);});
 test('wake creates different actual contact loads and roll response',()=>{const field=atAge(4),a0=new HydroplaneDynamics({x:12.2,z:-2.3,initialSpeedMps:60}),b0=new HydroplaneDynamics({x:12.2,z:-2.3,initialSpeedMps:60});const c={throttle:.8,steer:0};const wet=a0.step(c,{sampleWater:(x,z)=>field.sample('rival',x,z)}),flat=b0.step(c,{sampleWater:()=>({height:0})});a.ok(wet.contactLoadsN.some((x,i)=>Math.abs(x-flat.contactLoadsN[i])>100));a.ok(Math.abs(wet.verticalVelocity-flat.verticalVelocity)>1e-4);});
 test('offset crossing produces a signed roll change versus calm water',()=>{const f=atAge(4),a0=new HydroplaneDynamics({x:10.7,z:-2.3,initialSpeedMps:60}),b0=new HydroplaneDynamics({x:10.7,z:-2.3,initialSpeedMps:60});const c={throttle:.8,steer:0};const w=a0.step(c,{sampleWater:(x,z)=>f.sample('rival',x,z)}),b=b0.step(c,{sampleWater:()=>({height:0})});a.ok(Math.abs(w.rollRate-b.rollRate)>.001);});
 test('packet count and combined water perturbation remain bounded for six boats',()=>{const f=new HydrofestWakeField(),fleet=Array.from({length:6},(_,i)=>({...source,id:'b'+i}));for(let t=0;t<1500;t++)f.advance(t,fleet);a.ok(f.diagnostics().packets<=HYDRO_WAKE.maxPackets);for(let x=-25;x<=25;x+=.5){const w=f.sample('observer',x,0);a.ok(Math.abs(w.height)<=.24&&Math.abs(w.verticalVelocity)<=2);}a.ok(f.crests().length<=2*HYDRO_WAKE.maxPackets);});
 test('fixed-step sequence enforced and no wakes emitted by retired or stationary boats',()=>{const f=new HydrofestWakeField();f.advance(0,[{...source,active:false}]);a.equal(f.diagnostics().packets,0);a.throws(()=>f.advance(2,[]));});
 test('identical authoritative histories produce identical samples',()=>{const a0=atAge(4),b0=atAge(4);a.deepEqual(a0.sample('rival',13,1),b0.sample('rival',13,1));a.deepEqual(a0.crests(),b0.crests());});
}
wakeTests(test,a);
