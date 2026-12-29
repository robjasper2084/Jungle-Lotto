import test from 'node:test';
import assert from 'node:assert/strict';
import {FishingSession} from './fishingPlan.ts';
import {FishingBobber,FishingPhysics,FISHING_STEP,FISHING_MAX_FRAME,FISHING_MAX_STEPS,FISHING_SPECIES,
 fishingEnvironment,fishingActivity,chooseFishingSpecies,fishingPull,type FishingEnvironment} from './fishingPhysics.ts';

function hooked(species=0,environment:Partial<FishingEnvironment>={}){
 const session=new FishingSession(environment);
 const random=Array.from({length:100},(_,i)=>(i+.5)/100).find(n=>chooseFishingSpecies(n,environment)===species);
 assert.notEqual(random,undefined);session.cast(random);
 for(let i=0;i<1500&&session.phase!=='bite';i++)session.tick(FISHING_STEP,false);
 assert.equal(session.phase,'bite');assert(session.hook());return session;
}
function state(session:FishingSession){
 const p=session.physics;
 return {phase:session.phase,age:session.age,elapsed:session.elapsed,tension:session.tension,progress:session.progress,
  slack:p.slack,loadVelocity:p.loadVelocity,pull:p.pull,drift:p.drift,bobber:p.bobber.height,velocity:p.bobber.velocity};
}

test('fixed fishing state is identical at 30, 60 and 120 updates per second',()=>{
 const results=[];
 for(const hz of [30,60,120]){
  const session=hooked(1,{hour:6.5,waterKind:'river',windSpeed:8,rain:.4,waterLevel:1.05,currentSpeed:.25});
  for(let repeat=0;repeat<7;repeat++)for(const [seconds,reel] of [[.4,true],[.3,false]] as const){
   for(let i=0;i<seconds*hz;i++)session.tick(1/hz,reel);
  }
  results.push(state(session));
 }
 assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2]);
});

test('background-sized intervals and invalid time cannot cause an unbounded catch-up loop',()=>{
 const session=hooked(),before=state(session);
 for(const dt of [0,-1,NaN,Infinity]){session.tick(dt,true);assert.equal(session.stepsLastTick,0);assert.deepEqual(state(session),before);}
 session.tick(60,true);assert.equal(session.stepsLastTick,FISHING_MAX_STEPS);
 assert(Math.abs(session.elapsed-before.elapsed-FISHING_MAX_FRAME)<1e-12);
 const after=session.elapsed;session.tick(FISHING_STEP,true);assert.equal(session.stepsLastTick,1);
 assert(Math.abs(session.elapsed-after-FISHING_STEP)<1e-12,'no retained background backlog');
});

test('every existing species can be landed by managing load; holding or sustained slack loses the fish',()=>{
 for(let species=0;species<FISHING_SPECIES.length;species++){
  const managed=hooked(species);let reel=true;
  for(let i=0;i<12000&&managed.phase==='reeling';i++){
   if(managed.tension>.72)reel=false;
   if(managed.tension<.3)reel=true;
   managed.tick(FISHING_STEP,reel);
   assert(managed.tension>=0&&managed.tension<=1.01);assert(managed.progress>=0&&managed.progress<=1);
  }
  assert.equal(managed.phase,'caught','managed species '+species);assert.equal(managed.progress,1);
  const held=hooked(species);
  for(let i=0;i<3000&&held.phase==='reeling';i++)held.tick(FISHING_STEP,true);
  assert.equal(held.phase,'lost');assert.match(held.reason,/tension/);assert(held.progress<1);
  const slack=hooked(species);
  for(let i=0;i<3000&&slack.phase==='reeling';i++)slack.tick(FISHING_STEP,false);
  assert.equal(slack.phase,'lost');assert.match(slack.reason,/slack/);assert.equal(slack.progress,0);
 }
});

test('hook and catch transitions remain gated by a real bite and clear on a new cast',()=>{
 const session=new FishingSession({hour:18.5});assert.equal(session.hook(),false);
 session.cast(.2);assert.equal(session.hook(),false);const selected=session.catchIndex;
 session.cast(.99);assert.equal(session.catchIndex,selected,'a second cast cannot replace an active bite sequence');
 for(let i=0;i<2000&&session.phase!=='lost';i++)session.tick(FISHING_STEP,false);
 assert.equal(session.phase,'lost');assert.match(session.reason,/let go/);assert.equal(session.hook(),false);
 session.cast(.7);assert.equal(session.phase,'casting');assert.equal(session.age,0);assert.equal(session.progress,0);
 assert.equal(session.tension,.25);assert.equal(session.reason,'');assert.equal(session.physics.loadVelocity,0);
});

test('buoyancy settles without energy growth at a stationary water surface',()=>{
 const bobber=new FishingBobber();bobber.reset(1.05);bobber.height+=.3;
 const rest=1.105,energy=()=>.5*bobber.velocity**2+.5*12**2*(bobber.height-rest)**2;
 const initial=energy();let previous=initial;
 for(let i=0;i<720;i++){
  bobber.step(FISHING_STEP,rest);const next=energy();
  assert(next<=previous+1e-12,'damping must not create energy');previous=next;
 }
 assert(previous<initial*1e-10);assert(Math.abs(bobber.height-rest)<1e-8);assert(Math.abs(bobber.velocity)<1e-8);
 const old={height:bobber.height,velocity:bobber.velocity};bobber.step(0,rest+1);bobber.step(NaN,rest+1);bobber.step(FISHING_STEP,NaN);
 assert.deepEqual({height:bobber.height,velocity:bobber.velocity},old);
});

test('wave-following buoyancy, bite dips and wind drift remain bounded along the cast corridor',()=>{
 const physics=new FishingPhysics(),environment=fishingEnvironment({waterLevel:1.05,windSpeed:20,rain:1,currentSpeed:3});physics.reset(environment.waterLevel);
 let lowest=Infinity,highest=-Infinity;
 for(let i=0;i<3600;i++){
  const time=i*FISHING_STEP;environment.waterLevel=1.05+.08*Math.sin(time*1.7);
  physics.step(FISHING_STEP,time,time,i<1200?'waiting':i<2400?'bite':'reeling',i>=2400,3,environment);
  lowest=Math.min(lowest,physics.bobber.height);highest=Math.max(highest,physics.bobber.height);
  assert(physics.drift>=0&&physics.drift<=.32);assert(physics.lineSag>0&&physics.lineSag<.7);
  assert(Number.isFinite(physics.bobber.height));assert(Math.abs(physics.bobber.velocity)<=3);
 }
 assert(lowest>.75&&highest<1.3);
 const loose=new FishingPhysics(),tight=new FishingPhysics();
 for(let i=0;i<180;i++){loose.step(FISHING_STEP,0,i*FISHING_STEP,'reeling',false,0,environment);tight.step(FISHING_STEP,0,i*FISHING_STEP,'reeling',true,0,environment);}
 assert(loose.slack>tight.slack);assert(loose.lineSag>tight.lineSag,'a taut line must have less sag than slack line');
});

test('authored species profiles respond differently to daylight, habitat and water current',()=>{
 const noon=fishingEnvironment({hour:13}),dawn=fishingEnvironment({hour:6.5}),river=fishingEnvironment({hour:6.5,waterKind:'river',currentSpeed:.8});
 assert(fishingActivity(2,noon)>fishingActivity(2,dawn),'bluegill profile favors daylight');
 assert(fishingActivity(3,dawn)>fishingActivity(3,noon),'largemouth profile favors twilight');
 assert(fishingActivity(1,river)>fishingActivity(1,dawn),'smallmouth profile has river preference');
 assert(fishingActivity(2,river)<fishingActivity(2,dawn),'bluegill profile has sheltered-water preference');
 const calm=fishingPull(0,1,noon);assert(fishingPull(0,1,river)>calm);
 assert.notEqual(fishingPull(0,1,noon),fishingPull(3,1,noon));
 const selections=(environment:FishingEnvironment)=>Array.from({length:100},(_,i)=>chooseFishingSpecies((i+.5)/100,environment));
 assert.notDeepEqual(selections(noon),selections(river));
 assert(selections(river).every(index=>Number.isInteger(index)&&index>=0&&index<4));
});

test('environment and random inputs are bounded without inventing weather data',()=>{
 assert.deepEqual(fishingEnvironment(),{hour:12,cloud:0,rain:0,windSpeed:0,currentSpeed:0,waterLevel:0,waterKind:'lake'});
 const e=fishingEnvironment({hour:-6,cloud:7,rain:-4,windSpeed:Infinity,currentSpeed:50,waterLevel:NaN});
 assert.deepEqual(e,{hour:18,cloud:1,rain:0,windSpeed:0,currentSpeed:3,waterLevel:0,waterKind:'lake'});
 for(const value of [-Infinity,NaN,Infinity,-5,0,.5,1,50]){
  const session=new FishingSession(e);session.cast(value);
  assert(Number.isInteger(session.catchIndex)&&session.catchIndex>=0&&session.catchIndex<4);
  assert(Number.isFinite(session.wait)&&session.wait>=2.4&&session.wait<=10);
 }
});
