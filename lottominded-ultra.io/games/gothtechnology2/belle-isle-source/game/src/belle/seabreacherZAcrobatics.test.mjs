import test from 'node:test';
import assert from 'node:assert/strict';
import {AquaticAttitude,attitudeTelemetry,hullVerticalExtent,availableAquaticCamera,nextAquaticCamera,aquaticCameraModes} from './aquaticAttitude.mjs';
import {AcrobaticRiverHydro} from './acrobaticRiverHydro.mjs';
import {UnifiedRiverHydro} from './unifiedRiverHydro.mjs';
import {createUnifiedRiverVolume} from './unifiedRiverVolume.mjs';
const env=(bed=8)=>createUnifiedRiverVolume({wet:()=>true,bed:()=>bed,excluded:()=>false,solidRay:()=>null,trafficRay:()=>null,surfaceSweep:()=>true});
const run=(h,v,input,n=1)=>{for(let i=0;i<n;i++){const alt=h.alt;h.advance(1/60,input,{sample:v.sample,breachClearance:v.breachClearance,sweep:(a,b)=>v.sweep(a,b,alt,h.alt,h.pitch,h.sweepExtent??0)});}return h.snapshot();};
test('unbounded pitch, yaw and roll each complete rotations without quaternion drift',()=>{
 for(let axis=0;axis<3;axis++){
  const a=new AquaticAttitude(),d=[0,0,0];d[axis]=1;let invert=false,rotation=0;
  for(let i=0;i<300;i++){a.step(1/60,d,false,true);rotation+=a.delta;invert||=attitudeTelemetry(a.q).inverted;assert(Math.abs(Math.hypot(...a.q)-1)<1e-9);}
  assert(rotation>Math.PI*2);if(axis!==1)assert(invert);
 }
});
test('angular inertia continues on release and remains time-consistent at 60 and 120 Hz',()=>{
 const a=new AquaticAttitude(),b=new AquaticAttitude();
 for(let i=0;i<60;i++)a.step(1/60,[0,0,1],false,true);
 for(let i=0;i<120;i++)b.step(1/120,[0,0,1],false,true);
 assert(Math.abs(a.q.reduce((s,v,i)=>s+v*b.q[i],0))>.999999);
 const rate=a.rates[2];a.step(1/60,[0,0,0],false,true);assert(a.delta>0&&a.rates[2]<rate&&a.rates[2]>0);
});
test('disabled stunt driver exactly preserves original unified state',()=>{
 const a=new AcrobaticRiverHydro(0,0,0),b=new UnifiedRiverHydro(0,0,0),v=env();
 for(const input of [{throttle:1},{heave:1},{pitch:1,roll:1,side:1}]){
  assert.deepEqual(run(a,v,input,120),run(b,v,input,120));
 }
});
test('authored depth supports inverted roll and still rejects a bottom-overlapping attitude',()=>{
 const h=new AcrobaticRiverHydro(0,0,0),v=env(5.49);h.pose.depth=h.targetDepth=2.7;
 let inverted=false,angle=0;for(let i=0;i<200;i++){const s=run(h,v,{acrobatic:true,rawStunts:true,roll:1});assert(!s.collision);inverted||=s.inverted;angle+=h.attitude.delta;}
 assert(inverted&&angle>Math.PI*2);
 assert(!v.sweep({...h.pose,depth:3.8},{...h.pose,depth:3.8},0,0,0,2.6));
 assert(hullVerticalExtent(h.attitude.q)>=1.5);
});
test('midair orientation does not redirect ballistic horizontal travel and landing returns to water',()=>{
 const h=new AcrobaticRiverHydro(0,0,0),v=env();h.alt=.1;h.up=8.2;h.speed=4;
 let air=false,impact=false,inverted=false;
 for(let i=0;i<180;i++){const s=run(h,v,{acrobatic:true,rawStunts:true,roll:1,steer:1,levelOnBreach:true});air||=s.alt>0;impact||=s.mode==='impact';inverted||=!!s.inverted;assert(Math.abs(s.pose.x)<1e-6);}
 assert(air&&impact&&inverted);assert.equal(h.alt,0);
});
test('periscope falls back at depth or in flight and camera cycle is complete',()=>{
 let m='cockpit';for(const expected of aquaticCameraModes){assert.equal(m,expected);m=nextAquaticCamera(m);}
 assert.equal(m,'cockpit');assert.equal(availableAquaticCamera('periscope',.9,0),'periscope');assert.equal(availableAquaticCamera('periscope',2,0),'chase');assert.equal(availableAquaticCamera('periscope',0,1),'chase');
});
