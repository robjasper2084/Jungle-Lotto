import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {waitForGalleryFrame,yachtClubFrames} from './gallery-renderer.mjs';

test('Yacht Club evidence requires three fresh frames with its own boats moored',async()=>{
 const canvas=new EventTarget(),dataset={berth1:'moored'},profile={dataset:{activeFrames:'11'}};
 const gl={isContextLost:()=>false};
 canvas.getContext=()=>gl;
 const document={documentElement:{dataset},querySelector:selector=>selector==='#profile'?profile:null};
 const page={locator(selector){
  assert.equal(selector,'#game');
  return {evaluate:fn=>runInNewContext('('+fn.toString()+')(canvas)',{canvas,document})};
 }};
 const progress=yachtClubFrames(page);
 assert.equal(await progress(),0);
 dataset.berth0='moored';profile.dataset.activeFrames='85';
 assert.equal(await progress(),0);
 profile.dataset.activeFrames='87';assert.equal(await progress(),2);
 delete dataset.berth0;assert.equal(await progress(),0);
 dataset.berth0='moored';profile.dataset.activeFrames='91';
 assert.equal(await progress(),0);
 profile.dataset.activeFrames='94';assert.equal(await progress(),3);
 gl.isContextLost=()=>true;
 await assert.rejects(progress(),/Yacht Club.*context lost/);
});

// Exercise the serialized browser function with separate GPU and paint clocks.
function fixture(results){
 const sync={},timers=new Map(),paints=new Map(),canvas=new EventTarget();
 let id=0,now=0,lost=false,deletes=0;
 const gl={
  SYNC_GPU_COMMANDS_COMPLETE:1,TIMEOUT_EXPIRED:2,ALREADY_SIGNALED:3,CONDITION_SATISFIED:4,WAIT_FAILED:5,
  isContextLost:()=>lost,fenceSync:()=>sync,flush(){},
  clientWaitSync(s,flags,timeout){
   assert.equal(s,sync);assert.equal(flags,0);assert.equal(timeout,0);
   return results.shift();
  },
  deleteSync(s){assert.equal(s,sync);deletes++;}
 };
 canvas.getContext=kind=>kind==='webgl2'?gl:null;
 const pending=runInNewContext('('+waitForGalleryFrame.toString()+')(canvas)',{
  canvas,performance:{now:()=>now},
  setTimeout(fn,ms){timers.set(++id,{fn,ms});return id;},clearTimeout:key=>timers.delete(key),
  requestAnimationFrame(fn){paints.set(++id,fn);return id;},cancelAnimationFrame:key=>paints.delete(key)
 });
 return {pending,paints,
  fire(ms){const [key,{fn}]=[...timers].find(([,t])=>t.ms===ms);timers.delete(key);now=ms;fn();},
  paint(){const [key,fn]=paints.entries().next().value;paints.delete(key);fn();},
  lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));},
  cleaned(){assert.equal(deletes,lost?0:1);assert.equal(timers.size+paints.size,0);}
 };
}
test('late fence polls use zero waits and still require two paint callbacks',async()=>{
 const f=fixture([2,4]);
 assert.equal(f.paints.size,0);f.fire(16);f.paint();assert.equal(f.paints.size,1);f.paint();
 const result=await f.pending;
 assert(result.gpuFence);assert.equal(result.polls,2);assert.equal(result.paints,2);
 assert.equal(result.fenceMs,16);f.cleaned();
});
test('a lost context before or after a fence cannot qualify a screenshot',async()=>{
 for(const result of [2,3]){
  const f=fixture([result]);f.lose();await assert.rejects(f.pending,/context lost/);f.cleaned();
 }
});
test('failed, unexpected and stalled fences and missing paints have distinct failures',async()=>{
 for(const [result,reason] of [[5,/wait failed/],[0,/unexpected/],[2,/GPU fence timed out/],[3,/presentation timed out/]]){
  const f=fixture([result]);
  if(result===2||result===3)f.fire(60000);
  await assert.rejects(f.pending,reason);f.cleaned();
 }
});
