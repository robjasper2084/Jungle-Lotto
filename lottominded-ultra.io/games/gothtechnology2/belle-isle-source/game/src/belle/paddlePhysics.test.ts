import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {fishingSpots} from './fishingPlan.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';
import {PaddlePhysics,type PaddleKind} from './paddlePhysics.ts';
import type {FlightObstacle} from './hoverController.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const spots=fishingSpots(map);
const lake=spots.find(p=>p.level===1.05)!;
const river=spots.find(p=>p.level===0)!;
const kinds=['kayak','canoe'] as const;
function create(kind:PaddleKind,traffic?:FlightObstacle){
 const terrain=new ParkTerrain(map),water=new DisplayedWaterSurface(map,terrain);
 return {terrain,water,sim:new PaddlePhysics(kind,terrain,water,traffic)};
}
function paddle(sim:PaddlePhysics,seconds:number,throttle:number,steer=0,hz=60){
 for(let i=0;i<hz*seconds;i++)sim.advance(1/hz,throttle,steer,false);
}

for(const kind of kinds){
 test(kind+' launches in real mapped lakes and river, rejecting dry and invalid launches',()=>{
  const {sim,water}=create(kind);
  assert.deepEqual(spots.map(s=>s.name),['Lake Muskoday','Lake Okonoka','Sunset Point']);
  for(const {cast,stand,level} of spots){
   const heading=Math.atan2(cast[0]-stand[0],cast[1]-stand[1]);
   water.prepare(0,...cast);
   assert(sim.reset(...cast,heading));
   assert.equal(sim.pose.y,water.height(...cast));
   assert.equal(water.datum(...cast),level);
   for(let i=0;i<180;i++){
    const p=sim.pose;
    water.prepare(i,p.x,p.z,i/60);
    sim.advance(1/60,1,0,false);
    assert(!sim.collision);
   }
   assert(Math.hypot(sim.pose.x-cast[0],sim.pose.z-cast[1])>1.4);
   const before={...sim.pose};
   assert(!sim.reset(...stand,heading));
   assert(!sim.reset(NaN,stand[1],heading));
   assert.deepEqual(sim.pose,before);
  }
 });
 test(kind+' coasts, brakes by back-paddling, and pivots from rest',()=>{
  const {sim}=create(kind);
  assert(sim.reset(...lake.cast,Math.PI));
  paddle(sim,3,1);
  const speed=sim.pose.speed;
  assert(kind==='kayak'?speed>3.4&&speed<3.7:speed>2.9&&speed<3.2);
  paddle(sim,2,0);
  assert(sim.pose.speed>0&&sim.pose.speed<speed);
  paddle(sim,6,-1);
  assert(sim.pose.speed<-.5);
  assert.equal(sim.strokeDirection,-1);
  assert(sim.reset(...lake.cast,0));
  paddle(sim,2,0,1);
  assert(sim.pose.heading<-.8);
  assert.equal(sim.pose.x,lake.cast[0]);
  assert.equal(sim.pose.z,lake.cast[1]);
 });
 test(kind+' anchor keeps station while the hull follows the displayed waves',()=>{
  const {sim,water}=create(kind);
  const [x,z]=river.cast;
  water.prepare(0,x,z);
  assert(sim.reset(x,z,0));
  paddle(sim,1,1,.4);
  const {x:px,z:pz,heading}=sim.pose;
  let rise=0,heel=0,pitch=0;
  for(let i=0;i<480;i++){
   water.prepare(i,px,pz,i/60);
   const p=sim.advance(1/60,1,1,true,18,-7);
   assert.equal(p.x,px);assert.equal(p.z,pz);
   assert.equal(p.heading,heading);assert.equal(p.speed,0);
   rise=Math.max(rise,Math.abs(p.y));
   heel=Math.max(heel,Math.abs(p.roll));pitch=Math.max(pitch,Math.abs(p.pitch));
   assert(Math.abs(p.y-water.height(px,pz))<.06);
  }
  assert(rise>.05&&heel>.01&&pitch>.01);
  assert.equal(sim.effort,0);
  paddle(sim,4,0);
  assert(sim.pose.x<px-.5&&sim.pose.z>pz+.1);
  assert(sim.reset(...lake.cast,0));
  paddle(sim,1,0);
  assert.equal(sim.waterSpeed,0);
  for(let i=0;i<120;i++)sim.advance(1/60,0,0,false,10,0);
  assert(sim.pose.x>lake.cast[0]+.15&&sim.pose.z===lake.cast[1]);
 });

 test(kind+' stops short of shore and can paddle away',()=>{
  const {sim}=create(kind);
  const {cast,stand}=lake;
  assert(sim.reset(...cast,Math.atan2(stand[0]-cast[0],stand[1]-cast[1])));
  paddle(sim,11,1);
  const {x,z,heading}=sim.pose;
  assert(sim.collision&&sim.canPlace(x,z,heading));
  const distance=Math.hypot(stand[0]-x,stand[1]-z);
  assert(distance>3+sim.profile.length*.49&&distance<7);
  paddle(sim,3,-1);
  assert(!sim.collision&&Math.hypot(stand[0]-sim.pose.x,stand[1]-sim.pose.z)>distance+.6);
 });
}

test('double blade drives on the return half while a canoe recovers',()=>{
 for(const kind of kinds){
  const {sim}=create(kind);
  assert(sim.reset(...lake.cast,Math.PI));
  let gains=0,losses=0;
  for(let i=0;i<120;i++){
   const before=sim.pose.speed;
   sim.advance(1/60,1,0,false);
   if(sim.strokePhase>1.25*Math.PI&&sim.strokePhase<1.75*Math.PI){
    if(sim.pose.speed>before)gains++;
    if(sim.pose.speed<before)losses++;
   }
  }
  if(kind==='kayak')assert(gains>10&&losses===0);
  else assert(gains===0&&losses>10);
 }
});

test('a rotating bow cannot swing into a rock or pass a beam-wide traffic sweep',()=>{
 const [x,z]=lake.cast;
 const {sim,terrain}=create('canoe');
 terrain.registerBoulders([{x:x-2,z,bottom:.5,top:1.8,radius:.24}]);
 assert(sim.reset(x,z,0));
 assert(!sim.canPlace(x,z,-Math.PI/2));
 paddle(sim,4,0,1);
 assert(sim.collision&&sim.pose.heading<-.6&&sim.pose.heading>-Math.PI/2);
 const boat=create('kayak',(o,d,max,half)=>o.z+d.z*max+half>=z+4?0:null).sim;
 assert(boat.reset(x,z,0));
 paddle(boat,5,1);
 assert(boat.collision&&boat.pose.z>z&&boat.pose.z+boat.profile.length/2+boat.profile.beam/2<z+4);
});

test('substeps preserve steering across frame rates, zero time freezes, unsafe input stays finite',()=>{
 const {sim}=create('kayak');
 const trial=(hz:number)=>{
  assert(sim.reset(...lake.cast,Math.PI));
  paddle(sim,3,1,.3,hz);
  return {...sim.pose,effort:sim.effort,phase:sim.strokePhase};
 };
 const fast=trial(60);
 assert.deepEqual(trial(20),fast);
 for(const dt of [NaN,-1,0])sim.advance(dt,1,1,true);
 assert.deepEqual({...sim.pose,effort:sim.effort,phase:sim.strokePhase},fast);
 sim.advance(5,Infinity,NaN,false,NaN,-Infinity);
 assert(Object.values(sim.pose).every(Number.isFinite));
});

test('High and Ultra agree throughout 90 seconds of river paddling, anchoring and bank contact',()=>{
 for(const kind of kinds){
  const a=create(kind),b=create(kind);
  const heading=Math.atan2(river.stand[0]-river.cast[0],river.stand[1]-river.cast[1]);
  a.water.setQuality('high');b.water.setQuality('ultra');
  for(const trial of [a,b])assert(trial.sim.reset(...river.cast,heading));
  let contacts=0;
  for(let step=0;step<5400;step++){
   for(const {sim,water} of [a,b]){
    water.prepare(step,sim.pose.x,sim.pose.z,step/60);
    sim.advance(1/60,step>=720&&step<1200?-1:1,step>1200?.45*Math.sin(step/500):0,step>=3000&&step<3900,2,-1);
   }
   assert.deepEqual(a.sim.pose,b.sim.pose);
   assert.equal(a.sim.collision,b.sim.collision);
   if(a.sim.collision)contacts++;
  }
  assert(contacts>0);
 }
});

test('electric kayak soft starts, coasts, steers and reverses without paddle strokes',()=>{
 const {sim}=create('kayak');
 assert(sim.reset(...lake.cast,Math.PI));
 assert(!sim.motor);
 sim.motor=true;
 sim.advance(1/60,1,0,false);
 assert(sim.motorEffort>0&&sim.motorEffort<.1&&sim.propellerPhase>0);
 paddle(sim,12,1);
 assert(sim.pose.speed>5.55&&sim.pose.speed<5.72);
 assert.equal(sim.effort,0);
 assert.equal(sim.strokePhase,0);
 const before=sim.pose.speed;
 paddle(sim,1,0);
 assert(sim.pose.speed>0&&sim.pose.speed<before);
 paddle(sim,1,.5,1);
 assert(sim.pose.heading<Math.PI-.1&&sim.motorEffort>.4&&sim.motorEffort<.5);
 assert(sim.motorSteer>.9);
 sim.advance(1/60,-1,0,false);
 assert(sim.motorEffort>0);
 paddle(sim,8,-1);
 assert(sim.pose.speed<-.4&&sim.motorEffort<-.9);
 assert.equal(sim.motorSteer,0);
 const angle=sim.propellerPhase;
 sim.advance(.05,1,1,true);
 assert.equal(sim.motorEffort,0);
 assert.equal(sim.propellerPhase,angle);
 assert.equal(sim.pose.speed,0);
 assert(sim.reset(...lake.cast,0));
 assert(!sim.motor&&sim.propellerPhase===0);
 paddle(sim,1,1);
 assert(sim.effort>.9&&sim.motorEffort===0);
});

test('canoe ignores electric drive, kayak drive clears only rocks below its own draft',()=>{
 const [x,z]=lake.cast;
 const canoe=create('canoe').sim;
 assert(canoe.reset(x,z,0));
 canoe.motor=true;
 paddle(canoe,1,1);
 assert(canoe.effort>.9&&canoe.motorEffort===0&&canoe.propellerPhase===0);
 const {sim,terrain}=create('kayak');
 terrain.registerBoulders([{x,z:z+.95,bottom:.55,top:.82,radius:.08}]);
 assert(!sim.canPlace(x,z,0));
 assert(sim.canPlace(x,z,Math.PI));
 assert(new PaddlePhysics('canoe',terrain,new DisplayedWaterSurface(map,terrain)).canPlace(x,z,0));
});
