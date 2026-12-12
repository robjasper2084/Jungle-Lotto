import test from 'node:test';
import assert from 'node:assert/strict';
import {createGroundSample} from '../../runtime/ride-core/src/terrain.ts';
import {GolfRound} from './golfPlan.ts';
import {GOLF_PHYSICS,golfAir,golfContactOffset,golfContactTime,golfLaunch,golfStrikeDuration,golfStrikePose,stepGolfBall} from './golfPhysics.ts';
import type {GolfBallState,GolfEnvironment,GolfGroundSampler} from './golfPhysics.ts';

const flat:GolfGroundSampler=(_x,_z,out)=>{out.height=0;out.normal.x=out.normal.z=0;out.normal.y=1;out.surface='grass';out.offCourse=false;return out;};
function ball(patch:Partial<GolfBallState>={}):GolfBallState{return {x:0,z:0,y:0,vx:0,vy:0,vz:0,groundHeight:0,supportOffset:GOLF_PHYSICS.radius,grounded:true,...patch};}
function plane(slope:number):GolfGroundSampler{return (x,_z,out)=>{out.height=x*slope;out.normal.x=-slope;out.normal.y=1;out.normal.z=0;out.surface='grass';out.offCourse=false;return out;};}
function flight(environment:GolfEnvironment){
 const state=ball({vx:0,vz:14,vy:7,grounded:false}),air=golfAir(environment),ground=createGroundSample(),next=createGroundSample();let peak=0,landed=false;
 for(let i=0;i<1200;i++){stepGolfBall(state,GOLF_PHYSICS.step,air,'green',flat,ground,next);peak=Math.max(peak,state.y);
  assert([state.x,state.y,state.z,state.vx,state.vy,state.vz].every(Number.isFinite));assert(state.y>=0);
  if(i>2&&state.y===0){landed=true;break;}}
 assert(landed);return {x:state.x,z:state.z,peak};
}

test('air density treats humidity as lighter water vapour and keeps explicit default pressure/temperature',()=>{
 const dry=golfAir({temperatureC:30,humidity:0}),humid=golfAir({temperatureC:30,humidity:1});
 assert(dry.density>humid.density);assert(dry.density-humid.density>.015);assert(dry.density-humid.density<.03);
 const defaults=golfAir();assert.equal(defaults.temperatureC,20);assert.equal(defaults.pressureHpa,1013.25);assert(defaults.density>1.18&&defaults.density<1.22);
 const invalid=golfAir({windX:Infinity,windZ:NaN,humidity:NaN,temperatureC:NaN,pressureHpa:-5});
 assert(Object.values(invalid).every(Number.isFinite));assert.equal(invalid.windX,0);assert.equal(invalid.windZ,0);assert(invalid.density>0);
});

test('wind-relative drag gives headwind/tailwind and crosswind effects with physically modest humidity carry',()=>{
 const calm=flight({humidity:0,temperatureC:30}),tail=flight({windZ:6,humidity:0,temperatureC:30}),head=flight({windZ:-6,humidity:0,temperatureC:30});
 assert(head.z<calm.z&&calm.z<tail.z);assert(Math.abs(calm.x)<1e-12);
 const right=flight({windX:6}),left=flight({windX:-6});assert(right.x>.1&&left.x<-.1);assert(Math.abs(right.x+left.x)<1e-10);assert.equal(right.z,left.z);
 const humid=flight({humidity:1,temperatureC:30});assert(humid.z>calm.z);assert(humid.z-calm.z<.2);
});

test('constant-weather gameplay trajectories are exactly invariant at 30, 60 and 120 Hz',()=>{
 const run=(hz:number)=>{const r=new GolfRound(undefined,{environment:()=>({windX:3,windZ:-2,humidity:.82})});r.startHole(1);r.power=.56;r.contact=.15;r.strike();
  let samples=0;while(r.phase==='moving'&&samples++<hz*40)r.tick(1/hz);assert.notEqual(r.phase,'moving');
  return [r.x,r.y,r.z,r.vx,r.vy,r.vz,r.elapsed,r.phase,r.strokes,r.groundHeight];};
 assert.deepEqual(run(30),run(120));assert.deepEqual(run(60),run(120));
});

test('humidity cannot masquerade as wet ground or change flat rolling resistance',()=>{
 const putt=(humidity:number)=>{const r=new GolfRound(undefined,{environment:()=>({humidity,windX:0,windZ:0})});r.aim+=.4;r.power=.3;r.strike();for(let i=0;i<2400&&r.phase==='moving';i++)r.tick(1/120);return [r.x,r.z,r.elapsed,r.phase];};
 assert.deepEqual(putt(0),putt(1));
});

test('slope projects gravity into rolling contact and shallow rest does not creep',()=>{
 const state=ball(),ground=createGroundSample(),next=createGroundSample(),air=golfAir();
 for(let i=0;i<600;i++){stepGolfBall(state,GOLF_PHYSICS.step,air,'green',plane(.12),ground,next);
  assert.equal(state.y,0);assert(Math.abs(state.groundHeight-state.x*.12)<1e-10);assert(state.supportOffset>=GOLF_PHYSICS.radius);}
 assert(state.x<-1);assert(state.vx<0);assert(state.vy<0,'Downhill velocity must follow the downward contact plane');
 const resting=ball();for(let i=0;i<1200;i++)assert.equal(stepGolfBall(resting,GOLF_PHYSICS.step,air,'green',plane(.02),ground,next),true);
 assert.equal(resting.x,0);assert.equal(resting.z,0);assert.equal(resting.vx,0);
 // Compare full tangential gravity with contact resistance, not just its
 // horizontal projection: a steep sandy bank must still release the ball.
 const steep=ball();assert.equal(stepGolfBall(steep,GOLF_PHYSICS.step,air,'sand',plane(.75),ground,next),false);assert(steep.vx<0);
});

test('ground contact dissipates impact energy and settles without penetration',()=>{
 const state=ball({y:.001,vx:3,vy:-4,grounded:false}),air=golfAir(),ground=createGroundSample(),next=createGroundSample();
 const before=state.vx**2+state.vy**2;stepGolfBall(state,GOLF_PHYSICS.step,air,'green',flat,ground,next);
 assert.equal(state.y,0);assert(state.vy>0);assert(state.vx**2+state.vy**2<before);
 let settled=false;for(let i=0;i<2400;i++){settled=stepGolfBall(state,GOLF_PHYSICS.step,air,'green',flat,ground,next)||settled;assert(state.y>=0);}
 assert(settled);assert.equal(state.grounded,true);assert.deepEqual([state.vx,state.vy,state.vz],[0,0,0]);
});

test('pause, invalid deltas and long resume gaps cannot backfill unbounded simulation',()=>{
 const a=new GolfRound(),b=new GolfRound();a.strike();b.strike();a.tick(.05);b.tick(.05);const frozen=[a.x,a.y,a.z,a.elapsed];
 a.tick(600,false);a.tick(NaN);a.tick(Infinity);a.tick(-1);assert.deepEqual([a.x,a.y,a.z,a.elapsed],frozen);
 a.tick(600);b.tick(GOLF_PHYSICS.maxFrame);assert.deepEqual([a.x,a.y,a.z,a.elapsed],[b.x,b.y,b.z,b.elapsed]);
 assert(a.elapsed-frozen[3]<=GOLF_PHYSICS.maxFrame+1e-12);
});

test('the impulse occurs once at the procedural club contact, and shot conditions are sampled once',()=>{
 let calls=0;const r=new GolfRound(undefined,{environment:()=>{calls++;return {windZ:2,humidity:.5};}});r.power=.5;r.strike();const origin=[r.x,r.z];
 while(r.elapsed+GOLF_PHYSICS.step<golfContactTime(.5)-1e-12){r.tick(GOLF_PHYSICS.step);assert.deepEqual([r.x,r.z],origin);assert.equal(r.vx,0);}
 r.tick(GOLF_PHYSICS.step);assert(r.elapsed>=golfContactTime(.5));assert(Math.hypot(r.vx,r.vz)>0);assert.notDeepEqual([r.x,r.z],origin);
 for(let i=0;i<120;i++)r.tick(GOLF_PHYSICS.step);assert.equal(calls,1);assert.equal(r.strokes,1);
});

test('power and contact drive the existing swing; reduced motion keeps the same contact and result',()=>{
 const power=.7,hit=golfContactTime(power),center=golfLaunch('wedge',power,0,0),miss=golfLaunch('wedge',power,0,.6);
 assert(miss.vx>0);assert(miss.accuracy<center.accuracy);assert(Math.hypot(miss.vx,miss.vz)<Math.hypot(center.vx,center.vz));
 assert.equal(golfStrikePose(hit-.001,power,0).impact,false);assert.equal(golfStrikePose(hit,power,0).impact,true);
 const low=golfStrikePose(golfContactTime(.1)/2,.1,0),high=golfStrikePose(golfContactTime(.9)/2,.9,0);assert(Math.abs(high.along)>Math.abs(low.along));
 const normal=golfStrikePose(hit+.04,power,.6),reduced=golfStrikePose(hit+.04,power,.6,true);
 assert.equal(normal.impact,reduced.impact);assert.equal(normal.accuracy,reduced.accuracy);assert.equal(reduced.pitch,0);assert.equal(reduced.along,0);assert.equal(reduced.ringScale,1);
 assert.equal(golfStrikePose(golfStrikeDuration(power),power,0).active,false);
});

test('ball support matches existing authored course surfaces while exposed fairway uses terrain',()=>{
 const onGreen=new GolfRound();assert.equal(onGreen.groundHeight,2.035);assert.equal(onGreen.worldY,2.035+GOLF_PHYSICS.radius);
 const hill=new GolfRound(undefined,{ground:(x,z,out)=>{plane(.05)(x-3120,z,out);out.height+=3;return out;}});hill.startHole(1);
 assert.equal(hill.groundHeight,3);assert(hill.supportOffset>GOLF_PHYSICS.radius);assert(Math.abs(hill.supportOffset-golfContactOffset({height:3,normal:{x:-.05/Math.hypot(.05,1),y:1/Math.hypot(.05,1),z:0},surface:'grass',offCourse:false}))<1e-12);
});
