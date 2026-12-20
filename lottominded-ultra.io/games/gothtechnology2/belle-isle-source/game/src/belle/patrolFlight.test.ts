import test from 'node:test';
import assert from 'node:assert/strict';
import {HoverController,type HoverInput} from './hoverController.ts';
import {HOVER_TOP_SPEED,mphToMps,speedMph} from './speedUnits.ts';
import type {ParkTerrain} from './terrain.ts';

const space={land:()=>true,height:()=>0,raycastFlight:()=>null,obstructed:()=>false} as unknown as ParkTerrain;
const spawn={x:0,y:15,z:0,heading:0};
const neutral:HoverInput={throttle:0,steer:0,lift:0,brake:false,boost:false};
const full={...neutral,throttle:1};
function bike(performance:boolean,profile:'legacy'|'hoverbike'='legacy'){
 const c=new HoverController(space,spawn,undefined,profile);
 c.setPatrolBike(true);
 assert.equal(c.highPerformance,true);
 if(!performance)assert.equal(c.togglePerformance(),false);
 assert(c.startFlight(spawn));return c;
}
function run(c:HoverController,seconds:number,input=neutral,hz=120){
 for(let i=0;i<Math.round(seconds*hz);i++)c.advance(1/hz,input);
}
function sprint(c:HoverController){
 let steps=0;
 while(c.pose.speed<mphToMps(60)&&steps<1200){c.advance(1/120,full);steps++;}
 assert(c.pose.speed>=mphToMps(60));return steps/120;
}
function turn(c:HoverController){
  assert(c.toggleCruise());assert.equal(speedMph(c.cruiseSpeed!),60);
  run(c,2);
  const before={...c.pose};assert.equal(speedMph(before.speed),60);
  run(c,1,{...neutral,steer:1});
  const heading=Math.abs(c.pose.heading)*180/Math.PI;
  const x=c.pose.x,z=c.pose.z,speed=c.pose.speed;
  c.advance(1/120,{...neutral,steer:1});
  const slip=Math.abs(Math.atan2(c.pose.x-x,c.pose.z-z)-c.pose.heading);
  assert(speed>20);
  const start=c.pose.speed;run(c,.25,{...neutral,brake:true});
  return {heading,slip,deceleration:(start-c.pose.speed)*4};
}
test('517 launches faster, turns more tightly at a 60 mph cruise setting and brakes harder',t=>{
 const standard=bike(false),pursuit=bike(true);
 const a=sprint(standard),b=sprint(pursuit);
 assert(b<a*.75);
 const slow=turn(standard),fast=turn(pursuit);
 assert(fast.heading>slow.heading*1.5);assert(fast.slip<slow.slip*.7);
 assert(fast.deceleration>slow.deceleration*1.3);
 t.diagnostic('Standard / pursuit 0–60 mph '+a.toFixed(3)+' / '+b.toFixed(3)+' s, first second of steering '+slow.heading.toFixed(2)+' / '+fast.heading.toFixed(2)+' degrees, braking '+slow.deceleration.toFixed(1)+' / '+fast.deceleration.toFixed(1)+' m/s²');
});

test('patrol top speed, boost and virtual gear limits hold across both thrust profiles and frame rates',()=>{
 for(const profile of ['legacy','hoverbike'] as const){
  for(const hz of [30,60,120]){
   const patrol=bike(true,profile),normal=bike(false,profile);
   run(patrol,22,full,hz);run(normal,28,full,hz);
   assert.equal(speedMph(patrol.pose.speed),225);assert.equal(speedMph(normal.pose.speed),198);
   run(patrol,1,{...full,boost:true},hz);assert.equal(speedMph(patrol.pose.speed),225);
   patrol.reset();assert(patrol.drive.select(1,true));patrol.launch();
   run(patrol,8,full,hz);assert(Math.abs(patrol.pose.speed-mphToMps(225)*patrol.drive.ratio)<1e-6);
  }
 }
});

test('cruise remains stable while switching out of high performance at maximum airspeed',()=>{
 const c=bike(true);run(c,20,full);assert(c.toggleCruise());assert.equal(speedMph(c.cruiseSpeed!),225);
 run(c,1);assert.equal(speedMph(c.pose.speed),225);
 assert.equal(c.togglePerformance(),false);assert.equal(c.cruiseSpeed,HOVER_TOP_SPEED);
 const before=c.pose.speed;run(c,.1);assert(c.pose.speed<before&&before-c.pose.speed<3);
 run(c,3);assert.equal(speedMph(c.pose.speed),198);
 assert(c.togglePerformance());c.adjustCruise(1000);assert.equal(speedMph(c.cruiseSpeed!),225);
});

test('civilian bikes reject performance controls and competitive flight keeps legacy motion',()=>{
 const normal=new HoverController(space,spawn);
 assert(!normal.togglePerformance());assert(!normal.startTrick('front'));assert(normal.startFlight(spawn));
 const jetson=new HoverController(space,spawn,undefined,'jetson');
 jetson.setPatrolBike(true);assert(!jetson.highPerformance);assert(!jetson.startTrick('left'));
 const c=bike(true);assert(c.startTrick('right'));assert(c.togglePerformance());
 run(c,.1);assert(c.patrolMoves.active);
 c.setRaceThrustLock(true);assert(!c.patrolMoves.active);assert(!c.highPerformance);
 assert(!c.togglePerformance());assert(!c.startTrick('back'));assert(c.startFlight(spawn));
 const input={...full,steer:.48,boost:true};
 run(c,3,input);run(normal,3,input);assert.deepEqual(c.pose,normal.pose);
 c.setRaceThrustLock(false);assert(c.highPerformance);c.setMode('drone');assert(!c.togglePerformance());
 c.setMode('classic');assert(c.highPerformance);c.setPatrolBike(false);assert(!c.togglePerformance());
});

function aircraft(profile:'legacy'|'jetson',high:boolean){
 const c=new HoverController(space,spawn,undefined,profile,true);
 assert(!c.highPerformance);
 if(high)assert(c.togglePerformance());
 assert(c.startFlight(spawn));return c;
}

test('Jetson ONE high performance improves acceleration, steering, grip and stopping on both flight models',t=>{
 for(const profile of ['legacy','jetson'] as const){
  const standard=aircraft(profile,false),fast=aircraft(profile,true);
  const a=sprint(standard),b=sprint(fast);
  const base=turn(standard),high=turn(fast);
  assert(b<a*.8);assert(high.heading>base.heading*1.5);assert(high.slip<base.slip*.8);
  assert(high.deceleration>base.deceleration*1.2);
  t.diagnostic(profile+' Jetson standard / high 0–60 mph '+a.toFixed(3)+' / '+b.toFixed(3)+' s, first second of steering '+base.heading.toFixed(2)+' / '+high.heading.toFixed(2)+' degrees, braking '+base.deceleration.toFixed(1)+' / '+high.deceleration.toFixed(1)+' m/s²');
 }
});

test('Jetson ONE high has its own 215 mph cap and fades back to standard in cruise at 30, 60 and 120 Hz',()=>{
 for(const profile of ['legacy','jetson'] as const){
  for(const hz of [30,60,120]){
   const c=aircraft(profile,true),standard=aircraft(profile,false);
   run(c,20,full,hz);run(standard,28,full,hz);
   assert.equal(speedMph(c.pose.speed),215);assert.equal(speedMph(standard.pose.speed),198);
   run(c,1,{...full,boost:true},hz);assert.equal(speedMph(c.pose.speed),215);
   assert(c.toggleCruise());assert.equal(speedMph(c.cruiseSpeed!),215);
   const speed=c.pose.speed;assert(!c.togglePerformance());assert.equal(c.cruiseSpeed,HOVER_TOP_SPEED);
   run(c,.1,neutral,hz);assert(c.pose.speed<speed&&c.pose.speed>speed-3);
   run(c,3,neutral,hz);assert.equal(speedMph(c.pose.speed),198);
   assert(c.togglePerformance());c.adjustCruise(100);assert.equal(speedMph(c.cruiseSpeed!),215);
   c.reset();assert(c.drive.select(1,true));c.launch();run(c,12,full,hz);
   assert.equal(speedMph(c.pose.speed),speedMph(mphToMps(215)*c.drive.ratio));
  }
 }
});

test('Jetson Sport does not stack with high performance and race lock blocks tricks and restores race steering',()=>{
 for(const profile of ['legacy','jetson'] as const){
  const c=aircraft(profile,true),withSport=aircraft(profile,true);
  withSport.jetsonSportSteering=true;
  const input={...full,steer:.85};
  run(c,3,input);run(withSport,3,input);assert.deepEqual(c.pose,withSport.pose);
  assert(withSport.startTrick('left'));assert(withSport.togglePerformance());
  withSport.setRaceThrustLock(true);assert(!withSport.highPerformance);
  assert(!withSport.patrolMoves.active);assert(!withSport.startTrick('back'));assert(!withSport.togglePerformance());
  assert(withSport.startFlight(spawn));
  const reference=aircraft('legacy',false);run(withSport,3,input);run(reference,3,input);
  assert.deepEqual(withSport.pose,reference.pose);
  withSport.setRaceThrustLock(false);assert(withSport.highPerformance);
  withSport.setMode('drone');assert(!withSport.togglePerformance());assert(!withSport.startTrick('left'));
 }
});

test('high-speed patrol flight still sweeps the forward hull and stops at a narrow obstacle',()=>{
 const wall=1600;
 const c=new HoverController(space,spawn,(o,d,length)=>d.z>0&&o.z+length>=wall?wall-o.z:null);
 c.setPatrolBike(true);assert(c.startFlight(spawn));
 let fastest=0;
 for(let frame=0;frame<1200&&!c.collision;frame++){
  c.advance(1/30,full);fastest=Math.max(fastest,c.pose.speed);
 }
 assert.equal(speedMph(fastest),225);assert(c.collision);assert.equal(speedMph(c.impactSpeed),225);
 // The first sweep can stop short by a substep. Continued thrust must
 // settle at the wall instead of sliding through it on later frames.
 run(c,2,full,30);
 assert(c.pose.z+1.3<=wall+.001&&c.pose.z>wall-3);assert.equal(c.pose.speed,0);
});
