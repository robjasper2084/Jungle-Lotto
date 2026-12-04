import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeBirdPose} from '../src/belle/islandWildlifePlan.ts';
import {BIRD_PHASE_TIMEOUT_MS,createBirdPhaseReceipt,observeFreshBirdPhase} from './wildlife-evidence-phases.mjs';

const route={id:0,species:'red-winged-blackbird',a:{x:0,y:4.6,z:0},b:{x:24,y:4.6,z:8},phase:0,clearance:6};
const snapshot=(perched,flying,wingPhase=0)=>({birds:{total:24,visible:perched+flying,perched,flying,wingPhase,startles:0},player:{x:5,y:2,z:20}});

function authoredClock(arrival,hz,reduced){
 let wall=0,simulation=arrival,nextFrame=1000/hz;const polls=[];
 const advance=milliseconds=>{
  const end=wall+milliseconds;
  while(nextFrame<=end+1e-8){simulation+=Math.min(1/hz,.05);nextFrame+=1000/hz;}
  wall=end;
 };
 const read=()=>{const pose=nativeBirdPose(route,simulation,reduced);return snapshot(pose.state==='perched'?1:0,pose.state==='flying'?1:0,pose.wing);};
 const waitState=async(label,predicate,timeout)=>{
  const deadline=wall+timeout;let index=0;polls.push({label,timeout});
  while(wall<deadline){const state=read();if(predicate(state))return state;advance(Math.min([80,120,200,250][Math.min(index++,3)],deadline-wall));}
  throw new Error('Original observation deadline expired');
 };
 return {now:()=>wall,advance,read,waitState,polls,get simulation(){return simulation;}};
}

function ageWithinPhase(simulation,phase){
 const cycle=((simulation%30)+30)%30;
 if(phase==='perch')return cycle<7.8?cycle:cycle-15;
 return cycle<15?cycle-7.8:cycle-22.8;
}

test('actual authored cycle acquires fresh perch and flight at varied arrivals, frame rates and motion preferences',async t=>{
 const arrivals=[0,3,7.79,7.8,10,14.99,15,18,22.79,22.8,26,29.99],normal=new Map();let acquisitions=0,maxAge=0;
 for(const reduced of [false,true])for(const hz of [10,20,60])for(const arrival of arrivals){
  const clock=authoredClock(arrival,hz,reduced),perch=createBirdPhaseReceipt('perch');
  const perched=await observeFreshBirdPhase(perch,{waitState:clock.waitState,now:clock.now});
  assert.equal(perched.birds.perched,1);assert.equal(perch.firstOpposite.state.birds.flying,1);assert.equal(perch.firstOpposite.state.birds.perched,0);
  assert.equal(perch.status,'acquired');assert(perch.finishedAtMs<perch.deadlineAtMs);assert.equal(clock.polls.length,1);assert.equal(clock.polls[0].timeout,45_000);
  const perchAge=ageWithinPhase(clock.simulation,'perch');assert(perchAge>=-1e-8&&perchAge<.31,'Acquire the first observed landing, not a late initial perch');
  const acquiredSimulation=clock.simulation;
  // Advance the live authored clock during a representative retained capture
  // duration. This is a simulation of elapsed time, never a paused bird pose.
  clock.advance(4348.480625);const after=clock.read();assert.equal(after.birds.perched,1);
  const flight=createBirdPhaseReceipt('flight'),flying=await observeFreshBirdPhase(flight,{waitState:clock.waitState,now:clock.now,seed:after});
  assert.equal(flying.birds.flying,1);assert.equal(flight.firstOpposite.source,'preceding-capture-after');assert.equal(flight.status,'acquired');
  assert.equal(clock.polls.length,2);assert.equal(clock.polls[1].timeout,45_000);assert(flight.finishedAtMs<flight.deadlineAtMs);
  const flightAge=ageWithinPhase(clock.simulation,'flight');assert(flightAge>=-1e-8&&flightAge<.31);maxAge=Math.max(maxAge,perchAge,flightAge);acquisitions+=2;
  const key=hz+':'+arrival,times=[acquiredSimulation,clock.simulation];if(!reduced)normal.set(key,times);else assert.deepEqual(times,normal.get(key),'Wing animation preference does not change phase acquisition');
 }
 t.diagnostic(`${acquisitions} phase acquisitions through the actual cycle; maximum observed new-phase age ${maxAge.toFixed(6)} simulation seconds`);
});

test('stale initial perches, mixed populations and invisible frames cannot arm a fresh perch',async()=>{
 const inputs=[snapshot(1,0,99),snapshot(1,1,-99),snapshot(0,0),snapshot(0,1,0),snapshot(0,1,0),snapshot(1,0,99)];
 const original=structuredClone(inputs),receipt=createBirdPhaseReceipt('perch');let time=0,calls=0;
 const result=await observeFreshBirdPhase(receipt,{now:()=>time,waitState:async(_label,predicate,timeout)=>{
  calls++;assert.equal(timeout,BIRD_PHASE_TIMEOUT_MS);
  for(let i=0;i<inputs.length;i++){time=i*100;const accepted=predicate(inputs[i]);assert.equal(accepted,i===inputs.length-1);if(accepted)return inputs[i];}
 }});
 assert.equal(calls,1);assert.equal(result,inputs.at(-1));assert.equal(receipt.initial.state.birds.perched,1);
 assert.equal(receipt.firstOpposite.observedAtMs,300);assert.equal(receipt.lastOpposite.observedAtMs,400);assert.equal(receipt.acquired.observedAtMs,500);
 assert.deepEqual(inputs,original,'Observing never mutates the supplied game snapshots');
 inputs[3].player.x=999;inputs[5].birds.perched=0;
 assert.equal(receipt.firstOpposite.state.player.x,5);assert.equal(receipt.acquired.state.birds.perched,1,'Retained edges are independent copies');
});

test('flight uses the successful perch after-state, but a mixed or already-flying seed cannot imply an onset',async()=>{
 for(const seed of [snapshot(1,1),snapshot(0,1)]){
  const receipt=createBirdPhaseReceipt('flight'),states=[snapshot(0,1),snapshot(1,0),snapshot(0,1)];let time=0;
  await observeFreshBirdPhase(receipt,{seed,now:()=>time,waitState:async(_label,predicate)=>{
   for(let i=0;i<states.length;i++){time=i*100;const accepted=predicate(states[i]);assert.equal(accepted,i===2);if(accepted)return states[i];}
  }});
  assert.equal(receipt.firstOpposite.source,'poll');assert.equal(receipt.firstOpposite.observedAtMs,100);assert.equal(receipt.acquired.observedAtMs,200);
 }
 const receipt=createBirdPhaseReceipt('flight'),seed=snapshot(1,0);let polls=0;
 await observeFreshBirdPhase(receipt,{seed,now:()=>10,waitState:async(_label,predicate,timeout)=>{polls++;assert.equal(timeout,45_000);assert(predicate(snapshot(0,1)));}});
 assert.equal(polls,1);assert.equal(receipt.firstOpposite,receipt.seed);assert.equal(receipt.seed.registeredAtMs,10);assert.equal(Object.hasOwn(receipt.seed,'observedAtMs'),false);
});

test('one original deadline includes both opposite-phase observation and the requested transition',async()=>{
 const receipt=createBirdPhaseReceipt('perch'),timeout=new Error('Original 45-second poll timed out');let time=0,calls=0;
 await assert.rejects(observeFreshBirdPhase(receipt,{now:()=>time,waitState:async(_label,predicate,limit)=>{
  calls++;assert.equal(limit,45_000);assert.equal(predicate(snapshot(1,0)),false);
  time=44_900;assert.equal(predicate(snapshot(0,1)),false);
  time=45_000;assert.equal(predicate(snapshot(1,0)),false,'A phase arriving on the deadline cannot extend it');throw timeout;
 }}),error=>error===timeout);
 assert.equal(calls,1);assert.equal(receipt.status,'timed-out');assert.equal(receipt.deadlineAtMs,45_000);assert.equal(receipt.finishedAtMs,45_000);
 assert.equal(receipt.firstOpposite.observedAtMs,44_900);assert.equal(receipt.last.observedAtMs,45_000);assert.equal(receipt.acquired,null);assert.match(receipt.error,/Original 45-second poll timed out/);
});

test('late poll completion remains failed and preserves the observed edge',async()=>{
 const receipt=createBirdPhaseReceipt('flight');let time=0;
 await assert.rejects(observeFreshBirdPhase(receipt,{seed:snapshot(1,0),now:()=>time,waitState:async(_label,predicate)=>{
  time=44_999;assert(predicate(snapshot(0,1)));time=45_001;
 }}),/completed after its deadline/);
 assert.equal(receipt.status,'timed-out');assert.equal(receipt.acquired.observedAtMs,44_999);assert.equal(receipt.finishedAtMs,45_001);
});

test('snapshot/poll errors retain the original failure and the edge already observed',async()=>{
 const receipt=createBirdPhaseReceipt('perch'),failure=new Error('Browser snapshot disconnected');let time=0;
 await assert.rejects(observeFreshBirdPhase(receipt,{now:()=>time,waitState:async(_label,predicate)=>{predicate(snapshot(0,1));time=125;throw failure;}}),error=>error===failure);
 assert.equal(receipt.status,'failed');assert.equal(receipt.finishedAtMs,125);assert.equal(receipt.firstOpposite.state.birds.flying,1);assert.match(receipt.error,/Browser snapshot disconnected/);
 const malformed=createBirdPhaseReceipt('perch');
 await assert.rejects(observeFreshBirdPhase(malformed,{now:()=>0,waitState:async(_label,predicate)=>predicate({birds:{visible:1,perched:0,flying:NaN}})}),/consistent visible\/perched\/flying/);
 assert.equal(malformed.status,'failed');assert(Number.isNaN(malformed.last.state.birds.flying));
});

test('a poll cannot return success without an observed transition, and receipts cannot be reset or reused',async()=>{
 const receipt=createBirdPhaseReceipt('perch');
 await assert.rejects(observeFreshBirdPhase(receipt,{now:()=>0,waitState:async(_label,predicate)=>{predicate(snapshot(1,0));return snapshot(1,0);}}),/without observing the natural transition/);
 const retained=structuredClone(receipt);
 await assert.rejects(observeFreshBirdPhase(receipt,{now:()=>0,waitState:async()=>{throw Error('Must not run');}}),/fresh registered/);assert.deepEqual(receipt,retained);
 assert.throws(()=>createBirdPhaseReceipt('unknown'),/Unknown native bird phase/);
 const illegalSeed=createBirdPhaseReceipt('perch');await assert.rejects(observeFreshBirdPhase(illegalSeed,{seed:snapshot(0,1),now:()=>0,waitState:async()=>{throw Error('Must not run');}}),/Only flight/);assert.equal(illegalSeed.status,'failed');
});
