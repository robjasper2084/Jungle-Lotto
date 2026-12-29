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
 for(let i=0;i<180;i++){const wasAir=h.alt>0,s=run(h,v,{acrobatic:true,rawStunts:true,roll:1,steer:1,levelOnBreach:true});air||=s.alt>0;impact||=s.mode==='impact';inverted||=!!s.inverted;if(wasAir)assert(Math.abs(s.pose.x)<1e-6,'airborne path and landing step are ballistic');}
 assert(air&&impact&&inverted);assert.equal(h.alt,0);
});
test('periscope falls back at depth or in flight and camera cycle is complete',()=>{
 let m='cockpit';for(const expected of aquaticCameraModes){assert.equal(m,expected);m=nextAquaticCamera(m);}
 assert.equal(m,'cockpit');assert.equal(availableAquaticCamera('periscope',.9,0),'periscope');assert.equal(availableAquaticCamera('periscope',2,0),'chase');assert.equal(availableAquaticCamera('periscope',0,1),'chase');
});

test('a full pitch loop and yaw turn also work in clear authored water at stationary thrust',()=>{
 for(const key of ['pitch','steer']){
  const h=new AcrobaticRiverHydro(0,0,0),v=env(5.49);h.pose.depth=h.targetDepth=2.35;
  let total=0,inverted=false;
  for(let i=0;i<280;i++){const s=run(h,v,{acrobatic:true,rawStunts:true,[key]:1});assert(!s.collision);total+=h.attitude.delta;inverted||=!!s.inverted;}
  assert(total>2*Math.PI);if(key==='pitch')assert(inverted);// The retained positive buoyancy and damping permit small drift at neutral thrust.
  assert(h.pose.depth>2.20&&h.pose.depth<=2.35,'stationary turns retain bounded upward buoyancy drift');
 }
});
test('launch leveling is optional and does not lock midair rotation',()=>{
 const v=env(),level=new AcrobaticRiverHydro(0,0,0),manual=new AcrobaticRiverHydro(0,0,0);
 for(const h of [level,manual]){h.alt=.1;h.up=8;h.speed=4;h.pitch=.45;h.roll=.7;}
 const a=run(level,v,{acrobatic:true,levelOnBreach:true}),b=run(manual,v,{acrobatic:true,levelOnBreach:false});
 assert(Math.abs(a.pitch)<1e-8&&Math.abs(a.roll)<1e-8);
 assert(Math.abs(b.pitch)>.3&&Math.abs(b.roll)>.4);
 const c=run(level,v,{acrobatic:true,levelOnBreach:true,roll:1},40);assert(Math.abs(c.roll)>.5);
});
test('rejected rotation preserves the previously accepted attitude and stops angular velocity',()=>{
 const h=new AcrobaticRiverHydro(0,0,0),v=env();h.pose.depth=h.targetDepth=2.7;
 run(h,v,{acrobatic:true,roll:1},30);const q=h.snapshot().attitude,pose={...h.pose};
 const blocked=createUnifiedRiverVolume({wet:()=>true,bed:()=>8,excluded:()=>false,solidRay:()=>0,trafficRay:()=>null,surfaceSweep:()=>true});
 const s=run(h,blocked,{acrobatic:true,roll:1});assert(s.collision);assert.deepEqual(s.attitude,q);assert.deepEqual(s.pose,pose);assert.deepEqual(s.angularVelocity,[0,0,0]);
});
test('rotating hull checks intermediate vertical obstruction as well as endpoint offsets',()=>{
 const v=createUnifiedRiverVolume({wet:()=>true,bed:()=>8,excluded:()=>false,solidRay:(o,d,l)=>d.y===1&&l>2&&o.y<-3?0:null,trafficRay:()=>null,surfaceSweep:()=>true});
 const p={x:0,z:0,depth:2,heading:0},q={...p,z:.05};
 assert.equal(v.sweep(p,q,0,0,0,0),true);
 assert.equal(v.sweep(p,q,0,0,0,2.2),false);
});
