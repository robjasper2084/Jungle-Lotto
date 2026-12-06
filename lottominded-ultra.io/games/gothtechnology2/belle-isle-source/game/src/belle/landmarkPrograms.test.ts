import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,MeshStandardMaterial,PerspectiveCamera,Scene,type WebGLRenderer} from 'three';
import {createApproachDetail} from './approachDetail.ts';
import {warmLandmarkPrograms} from './landmarkPrograms.ts';
import {StartupContextError} from './startupWork.ts';

function fixture(pending=false){
 const canvas=new EventTarget(),root=new Group(),scene=new Scene(),camera=new PerspectiveCamera();
 const material=new MeshStandardMaterial();
 let generation=0,lost=false,complete=!pending,compiled=0,flushes=0,staleCalls=0;
 const queried:{generation:number;variant:number}[]=[],reflected:{generation:number;variant:number}[]=[];
 const hooks:{compile?:()=>void;linked?:()=>void;reflection?:()=>void}={};
 let observedPoll=()=>{};
 const firstPoll=new Promise<void>(resolve=>{observedPoll=resolve;});
 const valid=(handle:{generation:number;variant:number})=>{
  if(handle.generation!==generation){staleCalls++;throw Error('Fixture queried a stale native program');}
 };
 const gl={LINK_STATUS:2,isContextLost:()=>lost,flush(){flushes++;},
  getExtension:()=>({COMPLETION_STATUS_KHR:1}),
  getProgramParameter(handle:{generation:number;variant:number},key:number){
   valid(handle);queried.push(handle);
   if(key===2){hooks.linked?.();return true;}
   observedPoll();return complete;
  }};
 let context=gl;
 type Entry={program:{generation:number;variant:number};getUniforms():void};
 let entries:Entry[]=[];
 const renderer={domElement:canvas,getContext:()=>context,compile(){
  compiled++;
  entries=[0,1].map(variant=>{
   const program={generation,variant};
   return {program,getUniforms(){valid(program);reflected.push(program);hooks.reflection?.();}};
  });
  hooks.compile?.();return new Set([material]);
 },properties:{get:()=>({programs:new Map(entries.map(entry=>[String(entry.program.variant),entry]))})}};
 const lose=()=>{lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));};
 const restore=()=>{generation++;lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));};
 return {root,scene,camera,hooks,firstPoll,queried,reflected,
  renderer:renderer as unknown as WebGLRenderer,
  lose,restore,cycle(){lose();restore();},ready(){complete=true;},
  replaceContext(){context={...gl};},freePrograms(){generation++;},
  get counts(){return {compiled,flushes,staleCalls};},
  run(signal?:AbortSignal){return warmLandmarkPrograms(renderer as unknown as WebGLRenderer,root,camera,scene,signal);}};
}
const changed=(error:unknown)=>error instanceof StartupContextError&&error.reason==='changed';

test('landmark polling rejects a loss and restoration between tasks before reusing native handles',async()=>{
 const f=fixture(true),first=f.run();
 await f.firstPoll;
 // Both EventTarget notifications occur before the old poll resumes;
 // the same JS context already reports healthy again when the await settles.
 f.cycle();f.ready();
 await assert.rejects(first,changed);
 assert.equal(f.counts.staleCalls,0);assert.equal(f.reflected.length,0);
 assert.equal(f.root.parent,null);assert.equal(f.root.visible,true);
 await f.run();
 assert.equal(f.counts.compiled,2);assert.equal(f.counts.staleCalls,0);
 assert.deepEqual(f.reflected.map(handle=>[handle.generation,handle.variant]),[[1,0],[1,1]]);
});

test('context changes during hidden scene composition restore visibility without submitting shaders',async()=>{
 const f=fixture();
 f.scene.addEventListener('childadded',()=>queueMicrotask(()=>f.cycle()));
 await assert.rejects(f.run(),changed);
 assert.equal(f.root.parent,null);assert.equal(f.root.visible,true);
 assert.deepEqual(f.counts,{compiled:0,flushes:0,staleCalls:0});
});

test('a lost context cannot begin landmark compilation',async()=>{
 const f=fixture();f.lose();
 await assert.rejects(f.run(),(error:unknown)=>error instanceof StartupContextError&&error.reason==='lost');
 assert.equal(f.root.parent,null);assert.equal(f.root.visible,true);
 assert.deepEqual(f.counts,{compiled:0,flushes:0,staleCalls:0});
});

test('context changes during compile cannot flush or inspect the returned old programs',async()=>{
 const f=fixture();f.hooks.compile=()=>f.cycle();
 await assert.rejects(f.run(),changed);
 assert.deepEqual(f.counts,{compiled:1,flushes:0,staleCalls:0});
 assert.equal(f.queried.length,0);assert.equal(f.reflected.length,0);
});

for(const boundary of ['linked','reflection'] as const){
 test('landmark context changes during '+boundary+' cannot publish readiness',async()=>{
  const f=fixture();f.hooks[boundary]=()=>f.cycle();
  await assert.rejects(f.run(),changed);
  assert.equal(f.counts.staleCalls,0);
  assert.equal(f.reflected.length,boundary==='reflection'?1:0);
 });
}

test('a replacement context on the same canvas invalidates pending landmark handles',async()=>{
 const f=fixture(true),first=f.run();await f.firstPoll;
 f.replaceContext();f.ready();
 await assert.rejects(first,changed);
 assert.equal(f.reflected.length,0);
});

test('an interrupted optional approach stays unpublished and can retry with fresh programs',async()=>{
 const f=fixture(true);let published=0;
 const detail=createApproachDetail(f.scene,[[0,0]],50,async(stage,camera)=>{
  await warmLandmarkPrograms(f.renderer,stage,camera,f.scene);
  return {update(){}};
 },()=>{published++;});
 const first=detail.prepareAt(0,0,f.camera);await f.firstPoll;f.cycle();f.ready();
 await assert.rejects(first,changed);
 assert.equal(published,0);assert.equal(f.scene.children.length,0);
 assert.equal(detail.stats.loading,false);assert.equal(detail.stats.ready,false);
 await detail.prepareAt(0,0,f.camera);
 assert.equal(published,1);assert.equal(detail.stats.ready,true);
 assert.equal(detail.stats.attempts,2);assert.equal(detail.stats.failures,1);
 assert.equal(f.counts.staleCalls,0);
});

test('an already cancelled landmark preparation never attaches roots or submits shaders',async()=>{
 const f=fixture(),cancel=new AbortController(),reason=Error('Owner cancelled before preparation');let attached=0;
 f.scene.addEventListener('childadded',()=>{attached++;});cancel.abort(reason);
 await assert.rejects(f.run(cancel.signal),error=>error===reason);
 assert.equal(attached,0);assert.equal(f.root.parent,null);assert.equal(f.root.visible,true);
 assert.deepEqual(f.counts,{compiled:0,flushes:0,staleCalls:0});
});

test('cancelling a pending landmark preparation prevents polling freed native handles',async()=>{
 const f=fixture(true),cancel=new AbortController(),reason=Error('Owner disposed its programs');
 const first=f.run(cancel.signal);await f.firstPoll;const queried=f.queried.length;
 cancel.abort(reason);f.freePrograms();f.ready();
 await assert.rejects(first,error=>error===reason);
 assert.equal(f.queried.length,queried);assert.equal(f.counts.staleCalls,0);assert.equal(f.reflected.length,0);
});
