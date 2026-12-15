import assert from 'node:assert/strict';
import test from 'node:test';
import {emptyArchive,importArchive} from './hudLayoutModel.ts';
import {localWaterLevels} from './natureSoundscape.ts';
import {CompanionSurface} from './companionSurface.ts';
import {ElmwoodCompanion} from '../detroit/elmwood-companion.ts';
import {CarCues,CarEngine,VehicleLoop} from './vehicleSamples.ts';
import type {Point} from './terrain.ts';

test('river and canal sounds follow distinct edges and fade inland',()=>{
 const box=(r:number):Point[]=>[[-r,-r],[-r,r],[r,r],[r,-r],[-r,-r]];
 const shores=[box(250),box(12)];
 assert.deepEqual(localWaterLevels(shores,10,0),{river:0,canal:1});
 assert.deepEqual(localWaterLevels(shores,250,0),{river:1,canal:0});
 assert.deepEqual(localWaterLevels(shores,110,0),{river:0,canal:0});
 assert.deepEqual(localWaterLevels(shores,1200,0),{river:0,canal:0});
});
test('production dog follows an explicit rock run, swims, and climbs back to dry ground',()=>{
 const surface=new CompanionSurface({
  beaches:[],rockTop:(x,z)=>Math.abs(x)<1&&z>=1&&z<7?.45:-Infinity,
  sampleGround(_x,z,out){out.height=.1;out.offCourse=z>=9;return out;},
  raycast:()=>null,raycastCompanion:()=>null
 },()=>0);
 const dog=new ElmwoodCompanion(surface),r={x:-1.35,z:0,speed:0,headingY:0};
 dog.stepHeight=2.6;dog.reset(r);
 let running=false;
 for(const kind of ['rocks','swim','shore'] as const){
  const goal=surface.excursion(dog,kind);assert.ok(goal,kind);
  for(let i=0;i<120&&Math.hypot(dog.x-goal.x,dog.z-goal.z)>.22;i++){
   dog.maxSpeed=surface.depth>=.46?2.65:surface.rock?4.8:7;
   dog.update(r,1/15,[],goal);surface.floor(dog.x,dog.z);
   running||=surface.rock&&dog.speed>3.2;
  }
  assert.ok(Math.hypot(dog.x-goal.x,dog.z-goal.z)<.22);
  assert.equal(surface.rock,kind==='rocks');assert.equal(surface.depth>.46,kind==='swim');
 }
 assert.ok(running);assert.equal(dog.recoveries,0);
 surface.terrain.raycastCompanion=()=>.1;
 assert.equal(surface.excursion(dog,'swim'),undefined);
});
test('sampled engines stop on exit and signal clicks only follow lamp changes',async()=>{
 const old=globalThis.fetch;let starts=0,stops=0;
 const gain={setTargetAtTime(){},cancelScheduledValues(){},setValueAtTime(){}};
 const node={connect(){},disconnect(){},gain,playbackRate:{...gain,value:1},start(){starts++},stop(){stops++}};
 const context={currentTime:1,createWaveShaper:()=>({...node}),createGain:()=>({...node}),createBufferSource:()=>({...node}),decodeAudioData:async()=>({}),destination:{}} as unknown as BaseAudioContext;
 const flush=()=>new Promise(ok=>setTimeout(ok,0));
 globalThis.fetch=async()=>new Response(new Uint8Array([1]));
 try{
  const engine=new CarEngine(),car={speed:8,engine:true,cadillac:true,throttle:.3,signal:1};
  engine.update(context,car,0);await flush();assert.equal(starts,0);
  engine.update(context,car,.7);await flush();
  for(let i=0;i<200;i++)engine.update(context,car,.7);
  assert.equal(starts,1);engine.update(context,undefined,.7);assert.equal(stops,1);
  const cues=new CarCues();
  for(const phase of [1,1,1,-1,-1,0,0])cues.signal(context,phase,.5);
  await flush();assert.equal(starts,3);cues.silence();assert.equal(stops,3);
  const late=new VehicleLoop(context,'late',context.destination);late.dispose();await flush();assert.equal(starts,3);
 }finally{globalThis.fetch=old;}
});

test('existing flight display placements migrate to Jasper',()=>{
 const initial=emptyArchive(),key='solo:hover:portrait';
 const placement={u:.4,v:.2,scale:1,opacity:.9,hidden:false};
 initial.profiles[0].layouts[key]={handedness:'right',centerGuardFraction:0,controls:{jasper:placement}};
 const migrated=importArchive(JSON.stringify(initial).replace('"jasper":','"jarvs":'));
 assert.deepEqual(migrated,initial);
});
