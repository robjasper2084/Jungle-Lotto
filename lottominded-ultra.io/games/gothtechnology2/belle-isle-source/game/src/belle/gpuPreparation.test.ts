import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import type {WebGLRenderer} from 'three';
import {waitForGpuPreparation} from './gpuPreparation.ts';
import {StartupContextError} from './startupWork.ts';

function fixture(){
 const canvas=new EventTarget();let generation=0,lost=false,ready=false,next=0;
 const polls:unknown[]=[],deleted:unknown[]=[],submitted:unknown[]=[];let flushes=0;
 let onPoll=()=>{},onFlush=()=>{},onDelete=()=>{},available=true;
 const gl={SYNC_GPU_COMMANDS_COMPLETE:1,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3,TIMEOUT_EXPIRED:4,
  isContextLost:()=>lost,
  fenceSync(condition:number,flags:number){assert.equal(condition,1);assert.equal(flags,0);if(!available)return null;const fence={generation,id:++next};submitted.push(fence);return fence;},
  clientWaitSync(fence:{generation:number},flags:number,timeout:number){assert.equal(flags,0);assert.equal(timeout,0);assert.equal(fence.generation,generation);assert.equal(lost,false);polls.push(fence);onPoll();return ready?2:4;},
  deleteSync(fence:{generation:number}){assert.equal(fence.generation,generation,'old native sync must be forgotten');assert.equal(lost,false);deleted.push(fence);onDelete();},
  flush(){flushes++;onFlush();},
 };
 const renderer={domElement:canvas,getContext:()=>gl} as unknown as WebGLRenderer;
 return {renderer,canvas,gl,polls,deleted,submitted,setReady(value:boolean){ready=value;},setAvailable(value:boolean){available=value;},
  onPoll(value:()=>void){onPoll=value;},onFlush(value:()=>void){onFlush=value;},onDelete(value:()=>void){onDelete=value;},get flushes(){return flushes;},
  lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));},restore(){lost=false;generation++;canvas.dispatchEvent(new Event('webglcontextrestored'));}};
}

test('unfinished work remains pending beyond the old three-second handoff and only resolves when its sync completes',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let now=0;t.mock.method(performance,'now',()=>now);
 const f=fixture();let finished=false;const work=waitForGpuPreparation(f.renderer).then(()=>{finished=true;});
 assert.equal(f.submitted.length,1);assert.equal(f.flushes,1);assert.equal(f.polls.length,1);
 now=3001;t.mock.timers.tick(3001);await Promise.resolve();assert.equal(finished,false);assert.equal(f.deleted.length,0);
 f.setReady(true);now+=10;t.mock.timers.tick(10);await work;assert.equal(finished,true);assert.equal(f.deleted.length,1);
 const polls=f.polls.length;t.mock.timers.tick(90_000);assert.equal(f.polls.length,polls);assert.equal(f.deleted.length,1);
});

test('the deadline rejects without animation frames and deletes a still-current owned sync',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture(),signal=new AbortController();
 const rejected=assert.rejects(waitForGpuPreparation(f.renderer,{signal:signal.signal,stage:'test depth pass'}),/GPU work did not finish before the test depth pass deadline/);
 t.mock.timers.tick(45_000);await rejected;assert.equal(f.deleted.length,1);assert.equal(getEventListeners(signal.signal,'abort').length,0);
 const polls=f.polls.length;t.mock.timers.tick(90_000);assert.equal(f.polls.length,polls);
});

test('caller cancellation settles immediately and cleans its native sync without a later timer poll',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture(),cancel=new AbortController(),reason=Error('load view closed');
 const rejected=assert.rejects(waitForGpuPreparation(f.renderer,{signal:cancel.signal}),error=>error===reason);
 cancel.abort(reason);await rejected;assert.equal(f.deleted.length,1);assert.equal(getEventListeners(cancel.signal,'abort').length,0);
 t.mock.timers.tick(90_000);assert.equal(f.polls.length,1);assert.equal(f.deleted.length,1);
});

for(const restore of [false,true])test('context loss cancels without touching its sync again; same-object restoration='+restore,async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture();
 const rejected=assert.rejects(waitForGpuPreparation(f.renderer),StartupContextError);
 f.lose();if(restore)f.restore();await rejected;t.mock.timers.tick(90_000);
 assert.equal(f.polls.length,1);assert.equal(f.deleted.length,0);
 if(!restore)f.restore();f.setReady(true);await waitForGpuPreparation(f.renderer);
 assert.equal(f.submitted.length,2);assert.equal(f.deleted.length,1);
});

test('context replacement during a completion poll cannot delete or certify the old handle',async()=>{
 const f=fixture();f.setReady(true);f.onPoll(()=>{f.lose();f.restore();});
 await assert.rejects(waitForGpuPreparation(f.renderer),StartupContextError);
 assert.equal(f.polls.length,1);assert.equal(f.deleted.length,0);
});

test('replacement during sync deletion rejects readiness and preserves an existing cancellation failure',async()=>{
 const ready=fixture();ready.setReady(true);ready.onDelete(()=>{ready.lose();ready.restore();});
 await assert.rejects(waitForGpuPreparation(ready.renderer),StartupContextError);
 assert.equal(ready.deleted.length,1);
 const cancelled=fixture(),cancel=new AbortController(),reason=Error('original cancellation');
 cancelled.onDelete(()=>{cancelled.lose();cancelled.restore();});
 const rejected=assert.rejects(waitForGpuPreparation(cancelled.renderer,{signal:cancel.signal}),error=>error===reason);
 cancel.abort(reason);await rejected;assert.equal(cancelled.deleted.length,1);
});

test('cancellation during sync deletion cannot publish readiness after its listener is removed',async()=>{
 const f=fixture(),cancel=new AbortController(),reason=Error('cancelled during native cleanup');
 f.setReady(true);f.onDelete(()=>cancel.abort(reason));
 await assert.rejects(waitForGpuPreparation(f.renderer,{signal:cancel.signal}),error=>error===reason);
 assert.equal(f.deleted.length,1);assert.equal(getEventListeners(cancel.signal,'abort').length,0);
});

test('sync deletion that crosses the deadline cannot publish readiness',async t=>{
 let now=0;t.mock.method(performance,'now',()=>now);const f=fixture();
 f.setReady(true);f.onDelete(()=>{now=45_000;});
 await assert.rejects(waitForGpuPreparation(f.renderer),/GPU work did not finish before the graphics preparation deadline/);
 assert.equal(f.deleted.length,1);assert.equal(f.polls.length,1);
});

test('pre-aborted and invalid requests allocate nothing, while an unavailable fence fails instead of certifying readiness',async()=>{
 const f=fixture(),cancel=new AbortController();cancel.abort();
 await assert.rejects(waitForGpuPreparation(f.renderer,{signal:cancel.signal}),{name:'AbortError'});
 for(const timeoutMs of [0,-1,Infinity,120_001])await assert.rejects(waitForGpuPreparation(f.renderer,{timeoutMs}),/Invalid GPU preparation deadline/);
 assert.equal(f.submitted.length,0);assert.equal(f.flushes,0);assert.equal(f.polls.length,0);
 f.setAvailable(false);await assert.rejects(waitForGpuPreparation(f.renderer),/GPU fence unavailable/);
 assert.equal(f.flushes,0);assert.equal(f.polls.length,0);assert.equal(f.deleted.length,0);
});

test('a synchronous native submission that exceeds the deadline fails before polling',async t=>{
 let now=0;t.mock.method(performance,'now',()=>now);const f=fixture();f.onFlush(()=>{now=45_001;});
 await assert.rejects(waitForGpuPreparation(f.renderer),/GPU work did not finish/);
 assert.equal(f.polls.length,0);assert.equal(f.deleted.length,1);
});
