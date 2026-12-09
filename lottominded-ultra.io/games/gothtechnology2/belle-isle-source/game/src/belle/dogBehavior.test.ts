import test from 'node:test';
import assert from 'node:assert/strict';
import {DogBehavior,DOG_BEHAVIOR_HZ,readPetCommand,moveDogNavigation,type PetCommand} from './dogBehavior.ts';
import {DogSwimming,type SwimmingDog,type DogWaterEnvironment} from './dogSwimming.ts';
import {DogChaseNavigation} from './dogChaseNavigation.ts';
import {DogBehaviorClock} from './dogBehaviorClock.ts';
import type {ParkTerrain} from './terrain.ts';

const dog=():SwimmingDog=>({x:-2,y:.2,z:1,heading:1.2,speed:0,groundPitch:0,groundRoll:0,sit:0,lie:0});
const environment:DogWaterEnvironment={sample(x,z){return{x,z,floor:x<0?.2:-.2-x*.16,surface:0,wet:x>=0,dx:0,dz:0,tag:x<0?'Ground':'Water-Surface'};},clear:()=>true};

test('Sit, Stay and Lay anchor x/z and look heading until Come or Chase releases them',()=>{
 for(const command of ['sit','stay','lay'] as const){
  const d=dog(),b=new DogBehavior(),anchor={x:d.x,z:d.z,heading:d.heading};assert(b.issue(command,d));assert(b.locked);
  b.observePlayer({x:200,y:2,z:-40,headingY:3,speed:9});assert(!b.issue('follow',d));assert(!b.issue('swim',d));assert(!b.issue('shore',d));
  for(let i=0;i<600;i++){d.x+=1;d.z-=1;d.heading+=.3;b.tick(1/60);b.enforce(d,1/60);assert.equal(b.desired({x:100,z:100}),null);}
  assert.deepEqual({x:d.x,z:d.z,heading:d.heading},anchor);assert.equal(d.speed,0);
  assert(b.issue(command==='sit'?'come':'chase',d));assert(!b.locked);
 }
});

test('Come immediately cancels chase generation and recalls current authoritative player coordinates',()=>{
 const b=new DogBehavior(),d=dog();b.issue('chase',d);const chaseGeneration=b.generation;
 assert(b.acceptRoute(chaseGeneration,'deer-1',[{x:8,z:7}]));assert(b.chasing);
 b.observePlayer({x:12.25,y:2.1,z:-7.5,headingY:0,speed:0});assert(b.issue('come',d));
 assert(!b.chasing);assert.equal(b.targetId,null);assert.equal(b.waypoint,null);assert(!b.acceptRoute(chaseGeneration,'deer-1',[{x:900,z:900}]));
 assert.deepEqual(b.recallCoordinate,{x:12.25,y:2.1,z:-7.5});assert.deepEqual(b.desired({x:0,z:0}),{x:12.25,z:-7.5});
 b.observePlayer({x:14,y:2.2,z:-9,headingY:1,speed:2});assert.deepEqual(b.desired({x:0,z:0}),{x:14,z:-9});
});

test('behavior decisions are capped at 15 Hz and chase replanning at 200 ms without catch-up spikes',()=>{
 for(const hz of [30,60,120]){
  const b=new DogBehavior(),d=dog();b.issue('chase',d);let ticks=0,requests=0,last=-Infinity;
  for(let i=1;i<=hz*10;i++){if(b.tick(1/hz)){ticks++;if(b.chaseDue()){assert(i/hz-last>=.2-1e-8);last=i/hz;requests++;}}}
  assert.equal(ticks,DOG_BEHAVIOR_HZ*10);assert(requests<=50&&requests>=49);
 }
 const b=new DogBehavior();assert(b.tick(.25));assert(!b.tick(1/60));assert(!b.tick(1/60));assert(!b.tick(1/60));assert(b.tick(1/60));
});

test('validated pet events accept known intent and reject malformed or executable payloads',()=>{
 for(const command of ['sit','stay','lay','come','chase','swim','shore','follow','bark'])assert.equal(readPetCommand({command}),command);
 assert.equal(readPetCommand({command:'down'}),'lay');assert.equal(readPetCommand({command:' COME ',x:9999}),'come','Extra coordinates are not returned or trusted');
 let called=false;const getter=Object.defineProperty({},'command',{get(){called=true;return'come';}});
 for(const input of [null,undefined,[],{command:()=>{}},{command:'teleport'},{command:'window.run()'},Object.create({command:'come'}),getter])assert.equal(readPetCommand(input),null);
 assert(!called,'Accessor payloads are never evaluated');
});

test('locomotion entering Water-Surface automatically changes to buoyant swimming and a hold fixes horizontal pose',()=>{
 const d=dog(),swim=new DogSwimming(environment),b=new DogBehavior();
 for(let i=0;i<600;i++){moveDogNavigation(d,{x:8,z:1},1/60,environment);swim.update(d,1/60,false,true);}
 assert.equal(swim.mode,'swimming');assert.equal(swim.trip,'tracking');assert(d.y>-.56&&d.y<-.44);assert((d.swimBlend??0)>.99);
 b.issue('stay',d);swim.hold();const held={x:d.x,z:d.z,heading:d.heading};
 for(let i=0;i<600;i++){b.enforce(d,1/60);swim.update(d,1/60,false,true);b.enforce(d,0);}
 assert.deepEqual({x:d.x,z:d.z,heading:d.heading},held);assert.equal(d.sit,0,'Water hold retains breathing/paddle pose');
});

test('wet coat decays linearly to exactly zero over 30 seconds after exit and resets on reentry',()=>{
 const d=dog(),swim=new DogSwimming(environment);d.x=7;d.y=-.48;
 for(let i=0;i<600;i++)swim.update(d,1/60,false,true);const wet=swim.wetness;assert(wet>.99);
 d.x=-2;d.y=.2;for(let i=0;i<900;i++)swim.update(d,1/60,false,true);assert(Math.abs(swim.wetness-wet*.5)<1e-8);
 for(let i=0;i<899;i++)swim.update(d,1/60,false,true);assert(swim.wetness>0);swim.update(d,1/60,false,true);assert.equal(swim.wetness,0);
 d.x=7;for(let i=0;i<120;i++)swim.update(d,1/60,false,true);assert(swim.wetness>.99);
});

test('30-second drying uses running elapsed time even when motion frames are clamped',()=>{
 const d=dog(),swim=new DogSwimming(environment);d.x=7;d.y=-.48;
 for(let i=0;i<100;i++)swim.update(d,.05,false,true,.1);const wet=swim.wetness;assert(wet>.99);
 d.x=-2;d.y=.2;for(let i=0;i<150;i++)swim.update(d,.05,false,true,.1);assert(Math.abs(swim.wetness-wet*.5)<1e-8);
 for(let i=0;i<150;i++)swim.update(d,.05,false,true,.1);assert.equal(swim.wetness,0);
});

test('pauseClock excludes an unobserved modal interval without drying the coat or releasing a commanded hold',()=>{
 const clock=new DogBehaviorClock(),d=dog(),swim=new DogSwimming(environment),behavior=new DogBehavior();let now=0;assert.equal(clock.sample(now),0);d.x=7;d.y=-.48;
 const frame=()=>{now+=.1;const elapsed=clock.sample(now);behavior.tick(elapsed);behavior.enforce(d,.05);swim.update(d,.05,false,true,elapsed);};
 for(let i=0;i<100;i++)frame();const wet=swim.wetness;assert(wet>.99);d.x=-2;d.y=.2;behavior.issue('stay',d);const lock=behavior.lock;
 for(let i=0;i<50;i++)frame();assert(Math.abs(swim.wetness-wet*5/6)<1e-8);const before=swim.wetness,ticks=behavior.behaviorTicks;
 clock.pause();clock.pause();now+=600;const resumed=clock.sample(now);assert.equal(resumed,0);behavior.tick(resumed);swim.update(d,.05,false,true,resumed);behavior.enforce(d,.05);
 assert.equal(swim.wetness,before);assert.equal(behavior.behaviorTicks,ticks);assert(behavior.locked);assert.deepEqual(behavior.lock,lock);assert.deepEqual({x:d.x,z:d.z,heading:d.heading},lock);
 for(let i=0;i<249;i++)frame();assert(swim.wetness>0);frame();assert.equal(swim.wetness,0,'Exactly30 active seconds dry the coat despite ten paused minutes');assert.deepEqual(behavior.lock,lock);
});

test('chase navigation preparation is bounded, cached and preserves an inflated fence barrier',()=>{
 const terrain={boxes:[],height:()=>2,footprintClearance:()=>((x:number,_z:number,_y:number,margin:number)=>Math.abs(x)>margin)} as unknown as ParkTerrain;
 const dry:DogWaterEnvironment={sample:()=>({floor:2,surface:0,wet:false,dx:0,dz:0,tag:'Ground'}),clear:()=>true};
 const nav=new DogChaseNavigation(terrain,dry);let ticks=0;
 do{nav.update({x:-6,z:0});assert(nav.lastSamples<=64);ticks++;}while(nav.preparing&&ticks<20);
 assert(nav.grid);assert.equal(nav.sampledCells,625);assert.equal(ticks,10);
 const grid=nav.grid!;for(let i=0;i<grid.walkable.length;i++){const x=grid.originX+(i%grid.width)*grid.cellSize;if(Math.abs(x)<=1.72)assert.equal(grid.walkable[i],0);}
 nav.update({x:-6,z:0});assert.equal(nav.lastSamples,0,'Static grid does not resample per frame');
 const before=nav.sampledCells;for(let i=0;i<20;i++)nav.update({x:3,z:0});assert(nav.sampledCells-before<625,'Recent tiles reused after recenter');
});

test('authoritative movement refuses a thin obstacle even when a path waypoint is behind it',()=>{
 for(const prefix of [false,true])for(const dt of [.1,1/60]){
  const d=dog(),blocked={...environment,rockAhead:()=>prefix,clear:(a:{x:number},b:{x:number},radius:number)=>Math.max(a.x,b.x)+radius<2};
  for(let i=0;i<600;i++)moveDogNavigation(d,{x:10,z:1},dt,blocked,6.2);
  assert(d.x<1.72);assert.equal(d.speed,0);
 }
});
