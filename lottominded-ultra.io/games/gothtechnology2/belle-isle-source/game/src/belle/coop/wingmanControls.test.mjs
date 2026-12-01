import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {CoopInput,CoopHoldControl,CoopTeamCamera,coopTeamCameraDistance,coopWingmanSupported,assignPlayer,defaultPair} from './coop.ts';
import {PairSimulation} from './simulation.ts';
import {placeCoopCamera} from './cameraRig.ts';

const pad=(trigger=0,extra={})=>({index:0,id:'Assigned controller',connected:true,mapping:'standard',axes:[0,0],buttons:Array.from({length:16},(_,i)=>({pressed:i===7&&trigger>.5,value:i===7?trigger:0})),...extra});
const neutral=new Set();

test('dedicated Wingman keys hold independently and retain both Shift brakes and arrow gear zero',()=>{
 const readers=[new CoopInput('wasd'),new CoopInput('arrows')];readers.forEach(r=>r.read(neutral,[]));
 const p1=new Set(['KeyT','ShiftLeft']),p2=new Set(['Numpad0','ShiftRight']);
 for(let i=0;i<3;i++){
  assert.equal(readers[0].read(p1,[]).wingman,true);assert.equal(readers[0].read(p1,[]).brake,true);
  assert.equal(readers[1].read(p1,[]).wingman,false);assert.equal(readers[1].read(p1,[]).brake,false);
  assert.equal(readers[1].read(p2,[]).wingman,true);assert.equal(readers[1].read(p2,[]).brake,true);
  assert.equal(readers[0].read(p2,[]).wingman,false);
 }
 const gear=readers[1].read(new Set(['Digit0']),[]);assert.equal(gear.wingman,false);assert.equal(gear.shift,1);
});

test('startup, pause and controller replacement require neutral release including Wingman holds',()=>{
 for(const [binding,key] of [['wasd','KeyT'],['arrows','Numpad0']]){
  const reader=new CoopInput(binding),held=new Set([key]);
  assert.equal(reader.read(held,[]).wingman,false);reader.read(neutral,[]);assert.equal(reader.read(held,[]).wingman,true);
  reader.read(held,[],true);assert.equal(reader.read(held,[]).wingman,false);reader.read(neutral,[]);assert.equal(reader.read(held,[]).wingman,true);
 }
 const reader=new CoopInput('pad:0');reader.read(neutral,[pad()]);
 assert.equal(reader.read(neutral,[pad(.1)]).wingman,false,'trigger noise is not a coordinated request');
 const boost=reader.read(neutral,[pad(.8)]);assert.equal(boost.wingman,true);assert.equal(boost.clutch,0);assert.equal(boost.brake,false);
 reader.read(neutral,[]);assert.equal(reader.read(neutral,[pad(.8)]).wingman,false,'a reconnect cannot replay its held trigger');
 reader.read(neutral,[pad()]);assert.equal(reader.read(neutral,[pad(.8)]).wingman,true);
 assert.equal(reader.read(neutral,[pad(.8,{id:'Replacement'})]).wingman,false);
 assert.equal(reader.read(neutral,[pad(.8,{index:1})]).wingman,false,'another controller cannot inherit the seat');
 reader.read(neutral,[pad()]);const braking=pad(.8);braking.buttons[1]={pressed:true,value:1};
 assert.equal(reader.read(neutral,[braking]).brake,true);assert.equal(reader.read(neutral,[braking]).wingman,true);
});

test('touch and accessible keyboard holds have one owner and ignore unrelated or stale releases',()=>{
 const a=new CoopHoldControl(),b=new CoopHoldControl();
 assert(a.pressPointer(11));assert(b.pressPointer(12));assert.equal(a.pressPointer(13),false);
 assert.equal(a.releasePointer(12),false);assert(a.held&&b.held);
 a.reset();assert.equal(a.held,false);assert(a.pressPointer(14));assert.equal(a.releasePointer(11),false);assert(a.held);
 assert(a.releasePointer(14));assert.equal(a.held,false);assert(b.held,'one pilot releasing does not clear their partner');
 assert(a.pressKey('Space'));assert.equal(a.pressKey('Enter'),false);assert.equal(a.releaseKey('Enter'),false);assert(a.held);
 a.reset();assert.equal(a.pressKey('Space',true),false,'repeat after pause cannot rearm');assert(a.pressKey('Enter'));assert(a.releaseKey('Enter'));
 assert.equal(a.pressPointer(9,2),false);assert.equal(a.pressPointer(NaN),false);b.releasePointer(12);assert.equal(b.held,false);
});

const ground=()=>({sampleGround(_x,_z,out){Object.assign(out,{height:2,surface:'pavement',offCourse:false});out.normal={x:0,y:1,z:0};return out;},raycast:()=>null,raycastObstacle:()=>null,raycastFlight:()=>null,map:{water:[]},land:()=>true,height:()=>2,obstructed:()=>false});

test('the real keyboard-to-simulation path earns energy, waits for both holds, brakes and rearms after pause',()=>{
 const sim=new PairSimulation(ground(),defaultPair().map((p,i)=>assignPlayer(i,p)),{x:0,y:2,z:0,heading:0});
 sim.hovers.forEach((h,i)=>assert(h.startFlight({x:0,y:10,z:i*12,heading:0})));
 const readers=[new CoopInput('wasd'),new CoopInput('arrows')];readers.forEach(r=>r.read(neutral,[]));
 const move=['KeyW','ArrowUp'],both=[...move,'KeyT','Numpad0'];
 const run=(seconds,codes,paused=false)=>{for(let i=0;i<seconds*120;i++){const keys=new Set(codes);sim.advance(1/120,readers.map(r=>r.read(keys,[],paused)),paused);}};
 run(5,move);assert(sim.wingman.snapshot().energy>.25);
 run(.2,[...move,'KeyT']);assert.equal(sim.wingman.snapshot().engaged,false);assert.equal(sim.wingman.snapshot().waitingForPartner,true);
 run(.3,both);assert(sim.wingman.snapshot().engaged);assert(sim.hovers.every(h=>h.wingmanBoost>0));
 const speed=sim.hovers[0].pose.speed;run(1/120,[...both,'ShiftLeft']);
 assert.equal(sim.wingman.snapshot().boost,0);assert(sim.hovers[0].pose.speed<speed-.14,'Wingman must retain immediate deliberate braking');
 const reserve=sim.wingman.snapshot().energy;run(.1,both,true);assert.equal(sim.wingman.snapshot().energy,reserve);
 run(1,both);assert.equal(sim.wingman.snapshot().engaged,false,'held keyboard requests cannot replay after pause');
 readers.forEach(r=>r.read(neutral,[]));run(3,move);run(.3,both);assert(sim.wingman.snapshot().engaged,'fresh deliberate holds can use the existing reserve');
});

test('only exactly two supported flight seats expose the shared Wingman controls',()=>{
 const manifests=defaultPair().map((p,i)=>assignPlayer(i,p));assert(coopWingmanSupported(manifests));
 for(const vehicleId of ['jetson','jetson:maverick'])assert(coopWingmanSupported([manifests[0],assignPlayer(1,{...defaultPair()[1],vehicleId})]));
 for(const vehicleId of ['euc','corleo','cadillac'])assert.equal(coopWingmanSupported([manifests[0],assignPlayer(1,{...defaultPair()[1],vehicleId})]),false);
 assert.equal(coopWingmanSupported([...manifests,manifests[0]]),false);assert.equal(coopWingmanSupported([]),false);
});

const poses=()=>[{x:-8,y:10,z:0,headingY:Math.PI-.05},{x:8,y:10,z:12,headingY:-Math.PI+.05}];

test('team framing is opt-in, eases both ways, follows the short heading arc and never changes vehicle poses',()=>{
 const pair=poses(),before=structuredClone(pair),rig=new CoopTeamCamera();
 assert.equal(rig.advance(1,false,pair).blend,0);
 const first=rig.advance(1/60,true,pair);assert(first.blend>0&&first.blend<.1);assert(Math.abs(Math.abs(first.heading)-Math.PI)<.001);
 for(let i=0;i<120;i++)rig.advance(1/60,true,pair);
 const active=rig.advance(1/60,true,pair);assert(active.blend>.99);
 const off=rig.advance(1/60,false,pair);assert(off.blend>0&&off.blend<active.blend);
 const far=structuredClone(pair);far[1].x=20000;const lost=rig.advance(1/60,true,far);
 assert(lost.blend<off.blend);assert.deepEqual(lost.offsets,active.offsets,'out-of-range partners must not generate a distant camera target');assert(lost.distance<=60);
 assert.deepEqual(pair,before);rig.reset();assert.equal(rig.advance(0,false,pair).blend,0);
});

test('team framing fits both pilots in wide and narrow views, agrees across frame rates and honors reduced motion',()=>{
 const pair=poses(),blend=[];
 for(const hz of [30,60,120]){const rig=new CoopTeamCamera();let frame;for(let i=0;i<hz;i++)frame=rig.advance(1/hz,true,pair);blend.push(frame.blend);}
 assert(Math.max(...blend)-Math.min(...blend)<1e-10);
 const rig=new CoopTeamCamera();let frame;for(let i=0;i<180;i++)frame=rig.advance(1/60,true,pair);assert(frame.blend>.999);
 for(const aspect of [.45,1,2.4]){
  const camera=new T.PerspectiveCamera(62,aspect,.08,22000),target=new T.Vector3(0,11.3,6),distance=coopTeamCameraDistance(frame.distance,aspect);
  const eye=target.clone().add(new T.Vector3(-Math.sin(frame.heading)*distance,1.5+frame.distance*.18,-Math.cos(frame.heading)*distance));
  placeCoopCamera(camera,eye,target,1/60,false,false,true,true);camera.updateMatrixWorld();
  for(const p of pair){const projected=new T.Vector3(p.x,p.y+1.3,p.z).project(camera);assert(Math.abs(projected.x)<.9&&Math.abs(projected.y)<.9,'both riders need a visible border in the shared frame');}
 }
 assert.equal(rig.advance(1/60,true,pair,true).blend,0,'reduced motion clears optional shared framing even if it was enabled');
});
