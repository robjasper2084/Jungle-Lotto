import test from 'node:test';
import assert from 'node:assert/strict';
import {HydroZ,tourFlight} from './zHydro.mjs';
import {createTrainingBasin} from './seabreacherZTrainingBasin.mjs';
const basin=createTrainingBasin(), dt=1/60;
const tank={...basin,sample:()=>basin.sample(0,0),sweep:()=>true};
function at(depth=8,v=0){
 const c=new HydroZ();c.pose.depth=depth;c.speed=v;c.drive=v/4;
 return c;
}
function run(c,t,input={},env=tank){
 for(let i=0;i<Math.round(60*t);i++)c.advance(dt,input,env);
 return c;
}
test('Submerged Maneuverability Â· helm acceleration and turn radii',()=>{
 const c=at(8,2);let lo,hi;
 const demand=.5,reference=demand*(.065+.72*2000/2820);
 for(let i=1;i<=60;i++){
  c.advance(dt,{throttle:.5,steer:demand},tank);
  if(c.yawRate>=.1*reference)lo??=i;
  if(c.yawRate>=.9*reference)hi??=i;
 }
 const ms=(hi-lo)*dt*1000;
 assert(ms>=150&&ms<=300);assert(c.roll<0);
 const rows=[.25,2,3.4].map(v=>{
  const s=run(at(8,v),.6,{throttle:v/4,steer:1});
  return {v:s.speed,yaw:s.yawRate,radius:s.speed/s.yawRate};
 });
 assert(rows[0].yaw<.25*rows[1].yaw&&rows[2].radius>rows[1].radius*1.5);
 console.log(JSON.stringify({riseMs:ms,turns:rows}));
});
test('Cut power Â· inertia, induced drag and rest',()=>{
 const c=at(8,4),hard=at(8,4);
 run(c,1);run(hard,1,{steer:1});const after1=c.speed;
 assert(c.speed<4&&c.speed>2&&hard.speed<c.speed);
 run(c,4);const after5=c.speed;assert(c.speed<1.4&&c.speed>.45);
 let t=5;while(c.speed>.15&&t<30){c.advance(dt,{},tank);t+=dt}
 const driftDistance=c.pose.z;
 run(c,25);assert.equal(c.speed,0);assert.equal(c.pose.depth,8);
 console.log(JSON.stringify({after1,after5,driftSeconds:t,driftDistance,stopDistance:c.pose.z}));
});
test('Planes oppose positive buoyancy in cruise, depth change needs flow',()=>{
 const rest=run(at(),6,{dive:-1});assert.equal(rest.pose.depth,8);
 const idle=run(at(4),10);const cruise=run(at(4,2),10,{throttle:.5});
 assert(idle.pose.depth<3.7&&cruise.plane>0&&Math.abs(cruise.pose.depth-4)<.04);
 const coast=run(at(.22,2),3,{dive:-1});
 assert(coast.pose.depth>.01);
 const a=run(at(8),16,{throttle:.85,dive:-1});assert(a.pitch>.1&&a.pose.depth===0);
 run(a,25,{throttle:.85,dive:1});assert(a.pitch<-.1&&Math.abs(a.pose.depth-12)<1e-6);
});
test('Cavitation is transient and limited to powered hard turns below water',()=>{
 const c=run(at(8,4),.36,{throttle:1,steer:1});
 assert(c.cavitation>.6&&c.yawRate<.31);
 run(c,1,{throttle:1,steer:1});assert(c.cavitation===0&&c.yawRate>.31);
 for(const [d,v,t,s] of [[0,4,1,1],[8,.3,1,1],[8,4,1,.1],[8,4,0,1]])
  assert.equal(run(at(d,v),.36,{throttle:t,steer:s}).cavitation,0);
});
test('Safety controller retains veto of every proposed movement',()=>{
 let sweeps=0;
 const e={...basin,sweep:()=>{sweeps++;return false}},c=at(8,2),start={...c.pose};
 for(let n=0;n<966;n++){
  const s=c.advance(dt,{throttle:1,steer:Math.cos(n),dive:Math.sin(n)},e);
  assert(s.collision);assert.deepEqual(s.pose,start);assert.equal(s.speed+s.verticalSpeed+s.yawRate,0);
 }
 assert.equal(sweeps,966);
 const hold=c.advance(dt,{emergency:true},e);assert.equal(hold.mode,'emergency-hold');
 assert.equal(run(c,20,{},basin).mode,'emergency-surface');
 const unknown=at().advance(dt,{throttle:1},{});assert.equal(unknown.mode,'emergency-hold');
});
test('Habitat, walls and station latch still enforce their envelopes',()=>{
 const c=at(8,4);c.pose.x=8;run(c,3,{throttle:1},basin);
 assert(c.collision&&c.pose.z<=2.6);
 const w=run(at(8,4),12,{throttle:1},basin);assert(w.collision&&w.pose.z<=37);
 const d=at(8,.7);d.pose.x=8;d.pose.z=13.91;
 run(d,1/60,{dock:true},basin);assert(!d.docked);
 d.speed=0;d.drive=0;run(d,1/60,{dock:true},basin);assert(d.docked);
 run(d,1/60,{releaseDock:true},basin);assert(!d.docked);
});
test('36-second demonstration completes at 24, 30 and 60 FPS',()=>{
 for(const rate of [24,30,60]){
  const c=new HydroZ(0,-14);let max=0;
  for(let i=1;i<=36*rate;i++){
   const s=c.advance(1/rate,tourFlight(i/rate),basin);
   max=Math.max(max,s.pose.depth);
   assert(!s.emergency&&!s.collision);
  }
  assert(max>8&&max<12);assert.equal(c.pose.depth,0);
 }
});

test('Powered rise breaches, follows gravity, then damps reentry at 30, 60 and 120 Hz',()=>{
 for(const hz of [30,60,120]){
  const c=at(4,4),modes=new Set();let peak=0,noseDown=false;
  for(let i=0;i<hz*6;i++){
   const s=c.advance(1/hz,{throttle:1,dive:-1},tank);
   modes.add(s.mode);peak=Math.max(peak,s.alt);
   if(s.alt>0&&s.up<0&&s.pitch<0)noseDown=true;
   assert.ok(s.pose.depth>=0);
  }
  assert(peak>3&&peak<4&&noseDown);
  for(const m of ['breaching','airborne','impact'])assert(modes.has(m));
  assert.equal(c.alt,0);
 }
});
test('Blocked surface, shallow rise, and partial thrust cannot breach',()=>{
 for(const [depth,power,blocked] of [[4,1,true],[1,1,false],[4,.8,false]]){
  const c=at(depth,4),env={...tank,sample:()=>({...tank.sample(),surfaceClear:!blocked})};
  for(let i=0;i<480;i++)assert.equal(c.advance(dt,{throttle:power,dive:-1},env).alt,0);
 }
});

test('No takeoff when the predicted landing lies beyond the basin',()=>{
 const c=at(3,4);c.pose.z=29;
 for(let i=0;i<180;i++)assert.equal(c.advance(dt,{throttle:1,dive:-1},basin).alt,0);
 assert(c.pose.z<=37);
});
