import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {createBeachShelf} from './shorelineDepth.ts';
import {addNativeFish,nativeFishPose,planNativeFish,NATIVE_FISH} from './nativeFish.ts';
import {createNativeFishResponses,applyNativeFishResponse,NATIVE_FISH_ENVIRONMENT_LIMITS,type NativeFishEnvironment,type NativeFishHabitat,type NativeFishWake} from './nativeFishEnvironment.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const habitat:NativeFishHabitat={x:20,z:0,waterY:0,depth:2,radius:3.8,phase:.5};
const wake=(overrides:Partial<NativeFishWake>={}):NativeFishWake=>({x:20,z:8,dx:0,dz:1,length:30,width:3,power:1,waterY:0,...overrides});
function setup(environment?:NativeFishEnvironment){
 const scene=new T.Scene(),terrain=new ParkTerrain(map),surface=registerDisplayedWater(scene,map,terrain),shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 const fish=addNativeFish(scene,map,terrain,shelf,environment),camera=new T.PerspectiveCamera(65,16/9,.1,500);camera.position.set(1920,8,180);camera.lookAt(1900,-.6,183);
 return {scene,terrain,surface,shelf,fish,camera};
}
function snapshot(scene:T.Scene,visibleOnly=false){return scene.children.filter((o):o is T.InstancedMesh=>o instanceof T.InstancedMesh).map(m=>({name:m.name,count:m.count,visible:m.visible,bounds:m.boundingSphere?.clone(),matrices:Array.from(m.instanceMatrix.array).slice(0,visibleOnly?m.count*16:undefined),phases:Array.from(m.geometry.attributes.fishPhase.array).slice(0,visibleOnly?m.count:undefined)}));}
const current:NativeFishEnvironment={sampleCurrent(_x,_z,_waterY,_time,out){out.x=1.7;out.z=.8;}};

test('absent and zero environmental inputs retain exact original fish state',()=>{
 const a=setup(),b=setup({wakes:()=>[],sampleCurrent(_x,_z,_y,_t,out){out.x=out.z=0;}});
 for(const [time,running,reduced] of [[0,true,false],[.125,true,false],[.25,true,true],[.5,true,true],[.75,false,false],[100,false,false],[100.125,true,false],[100.25,true,false]] as const){
  for(const f of [a,b])f.fish.update(time,1920,180,f.camera,running,reduced);
  assert.deepEqual(b.fish.stats,a.fish.stats);assert.deepEqual(snapshot(b.scene),snapshot(a.scene));
 }
 a.fish.dispose();b.fish.dispose();
 const responses=createNativeFishResponses([habitat],{});responses.advance(.5);const pose={x:21,y:-.4,z:1,yaw:2},original={...pose};assert.equal(applyNativeFishResponse(pose,habitat,responses.offsets[0]),false);assert.deepEqual(pose,original);
});

test('current drift and vessel wake avoidance stay bounded and respect source depth/water body',()=>{
 const flow=createNativeFishResponses([habitat],current);flow.advance(.5);assert(flow.offsets[0].x>0&&flow.offsets[0].z>0);assert.equal(flow.offsets[0].alarm,0);assert.equal(flow.offsets[0].dive,0);
 const source=wake(),active=createNativeFishResponses([habitat],{wakes:()=>[source]}),differentWater=createNativeFishResponses([habitat],{wakes:()=>[wake({waterY:1.05})]}),deep=createNativeFishResponses([habitat],{wakes:()=>[wake({y:-40})]});
 for(let i=1;i<=30;i++){active.advance(i/30);differentWater.advance(i/30);deep.advance(i/30);}
 const a=active.offsets[0];assert(a.x>0,'school moves away from wake centreline');assert(a.dive>0&&a.dive<=NATIVE_FISH_ENVIRONMENT_LIMITS.maxDive);assert(a.alarm>0&&a.alarm<=1);assert(Math.hypot(a.x,a.z)<=habitat.radius*NATIVE_FISH_ENVIRONMENT_LIMITS.shiftRatio);assert.deepEqual(differentWater.offsets[0],{x:0,z:0,dive:0,alarm:0});assert(deep.offsets[0].alarm<a.alarm*.1,'far submerged sources cannot create a full surface alarm');
 const p={x:habitat.x+habitat.radius*.9,y:-.5,z:0,yaw:-1};assert(applyNativeFishResponse(p,habitat,a));assert(Math.hypot(p.x-habitat.x,p.z-habitat.z)<=habitat.radius*NATIVE_FISH_ENVIRONMENT_LIMITS.habitatRatio+1e-12);assert(p.y<-.5);
});

test('time-sampled response is invariant to caller frame rate and freezes at the same simulation time',()=>{
 function run(hz:number){
  let samples=0;const source={...wake()},events=[source];
  const r=createNativeFishResponses([habitat],{wakes(time){source.x=20+Math.sin(time)*2;source.power=time>=.3&&time<1.2?1:0;return events;},sampleCurrent(_x,_z,_y,time,out){samples++;out.x=.3+Math.sin(time)*.2;out.z=Math.cos(time)*.1;}});
  for(let i=1;i<=hz*2;i++)r.advance(i/hz);
  const before={...r.offsets[0]},reads=samples;for(let i=0;i<100;i++)r.advance(2);assert.deepEqual(r.offsets[0],before);assert.equal(samples,reads);return {offset:before,samples};
 }
 const reference=run(30);for(const hz of [20,60,120,144])assert.deepEqual(run(hz),reference);
});

test('response work has a strict catch-up/wake bound and ignores malformed inputs',()=>{
 let reads=0,wakeReads=0;const inactive=Array.from({length:4},()=>wake({power:0}));inactive.push(wake());
 const r=createNativeFishResponses(Array.from({length:32},()=>habitat),{wakes(){wakeReads++;return inactive;},sampleCurrent(_x,_z,_y,_t,out){reads++;out.x=NaN;out.z=Infinity;}});r.advance(1000);
 assert.equal(reads,32*NATIVE_FISH_ENVIRONMENT_LIMITS.maxSteps);assert.equal(wakeReads,NATIVE_FISH_ENVIRONMENT_LIMITS.maxSteps);assert(r.offsets.every(o=>o.x===0&&o.z===0&&o.dive===0&&o.alarm===0));r.advance(1000);assert.equal(wakeReads,NATIVE_FISH_ENVIRONMENT_LIMITS.maxSteps);
 const malformed=createNativeFishResponses([habitat],{wakes:()=>[wake({x:NaN}),wake({dx:0,dz:0}),wake({power:Infinity}),wake({length:-1})]});malformed.advance(.5);assert.deepEqual(malformed.offsets[0],{x:0,z:0,dive:0,alarm:0});
});

test('real habitat poses preserve mapped water, obstruction and shelf boundaries under strong responses',()=>{
 const f=setup(),schools=planNativeFish(map,f.terrain,f.shelf);
 for(const school of schools){
  const events=[wake({x:school.x,z:school.z+5,waterY:school.waterY,y:school.waterY-school.depth*.4,power:100})],responses=createNativeFishResponses([school],{...current,wakes:()=>events});
  for(const time of [.25,.5,.75,1,1.25]){
   responses.advance(time);
   for(let i=0;i<school.count;i++){
    const pose=nativeFishPose(school,i,time);applyNativeFishResponse(pose,school,responses.offsets[0]);
    assert(Math.hypot(pose.x-school.x,pose.z-school.z)<school.radius);assert(!f.terrain.land(pose.x,pose.z,school.waterY-.1));assert(!f.terrain.bridge(pose.x,pose.z).active);assert(!f.terrain.obstructed(pose.x,pose.z,NATIVE_FISH[school.species].length*.17));
    assert.equal(f.surface.datum(pose.x,pose.z),school.waterY);if(school.waterY===0)assert(f.shelf.sample(pose.x,pose.z));
   }
  }
 }
 f.fish.dispose();
});

test('an updated obstruction or rejected shelf response restores original poses without dropping fish',()=>{
 const baseline=setup(),obstructed=setup(current),shelf=setup(current);
 for(const f of [baseline,obstructed,shelf])for(const t of [0,.25,.5,.75,1])f.fish.update(t,1920,180,f.camera);
 obstructed.terrain.obstructed=()=>true;
 const allowed=new Set(shelf.fish.schools.flatMap(s=>Array.from({length:s.count},(_,i)=>{const p=nativeFishPose(s,i,1);return p.x+','+p.z;}))),sample=shelf.shelf.sample;
 shelf.shelf.sample=(x,z)=>allowed.has(x+','+z)?sample(x,z):null;
 for(const f of [baseline,obstructed,shelf]){f.fish.setQuality('high');f.fish.update(1,1920,180,f.camera);}
 assert(baseline.fish.stats.visible>0);assert.deepEqual(snapshot(obstructed.scene,true),snapshot(baseline.scene,true));assert.deepEqual(snapshot(shelf.scene,true),snapshot(baseline.scene,true));
 for(const f of [baseline,obstructed,shelf])f.fish.dispose();
});

test('offscreen schools retain the same response when revisited, and reduced motion uses the existing clock',()=>{
 const reference=setup(current),hidden=setup(current),reduced=setup(current);
 for(const f of [reference,hidden,reduced])f.fish.update(0,1920,180,f.camera);
 hidden.camera.lookAt(1990,30,180);
 for(let i=1;i<=64;i++)for(const f of [reference,hidden])f.fish.update(i/64,1920,180,f.camera);
 assert.equal(hidden.fish.stats.visible,0);hidden.camera.lookAt(1900,-.6,183);
 for(let i=1;i<=256;i++)reduced.fish.update(i/64,1920,180,reduced.camera,true,true);
 for(const [f,time] of [[reference,1],[hidden,1],[reduced,4]] as const){f.fish.setQuality('high');f.fish.update(time,1920,180,f.camera,true,f===reduced);assert.equal(f.fish.stats.clock,1);}
 assert.deepEqual(snapshot(hidden.scene,true),snapshot(reference.scene,true));assert.deepEqual(snapshot(reduced.scene,true),snapshot(reference.scene,true));
 const before=snapshot(reference.scene);reference.fish.update(1.125,1920,180,reference.camera,false);const paused=snapshot(reference.scene);assert.deepEqual(paused,before);reference.fish.update(100,1920,180,reference.camera,false);reference.fish.update(100.125,1920,180,reference.camera,true);assert.deepEqual(snapshot(reference.scene),paused);
 for(const f of [reference,hidden,reduced])f.fish.dispose();
});

test('callers may reuse one pose object without changing native fish arithmetic',()=>{
 const f=setup(),school=f.fish.schools[0],out={x:0,y:0,z:0,yaw:0,scale:0};
 for(let i=0;i<school.count;i++){const expected=nativeFishPose(school,i,1.375);assert.equal(nativeFishPose(school,i,1.375,out),out);assert.deepEqual(out,expected);}f.fish.dispose();
});
