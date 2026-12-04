import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {SceneWarmup,retryStartupWarmup} from './sceneWarmup.ts';
import {warmTextureList} from './startupWork.ts';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,1));}throw Error('fixture did not reach expected phase');}
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function fixture({parallel=false,mapped=true}={}){
 const canvas=new EventTarget(),busy=[],calls=[],polls=[],reflected=[];
 const light={isDirectionalLight:true,castShadow:true,userData:{}};
 const scene={visible:true,userData:{},children:[light],traverse(fn){fn(this);fn(light);}};
 const model={uuid:'test-model',visible:false,traverse(fn){fn(this);}};
 let lost=false,flushes=0,ready=true;
 const gl={isContextLost:()=>lost,getExtension:()=>parallel?{COMPLETION_STATUS_KHR:1}:null,LINK_STATUS:2,flush(){flushes++;},getProgramParameter(handle,key){polls.push([handle,key]);return key===2||ready;},getProgramInfoLog:()=>''};
 const renderer={domElement:canvas,shadowMap:{enabled:mapped},getContext:()=>gl,
  compileAsync(){calls.push(light.castShadow);return Promise.resolve();},
  compile(){calls.push(light.castShadow);},info:{programs:[]}};
 const warmup=new SceneWarmup(renderer,scene,{},value=>busy.push(value),async()=>{},1000);
 return {canvas,busy,calls,polls,reflected,light,scene,model,renderer,gl,warmup,
  get flushes(){return flushes;},setReady(v){ready=v;},setLost(v){lost=v;},
  lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));},
  restore(){lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));},
  program(id){return {program:id,getUniforms(){reflected.push(id);}};}};
}
test('healthy preparations keep both shadow variants, deduplication, and visibility',async()=>{
 const f=fixture();await f.warmup.prepare(f.model);await f.warmup.prepare(f.model);
 assert.deepEqual(f.calls,[false,true]);assert.deepEqual(f.busy,[true,false]);assert.equal(f.light.castShadow,true);assert.equal(f.model.visible,false);
});
test('context restoration invalidates completed mapped and contact readiness',async()=>{
 const f=fixture();await f.warmup.prepare(f.model);f.renderer.shadowMap.enabled=false;await f.warmup.prepare(f.model);
 f.lose();f.restore();await f.warmup.prepare(f.model);f.renderer.shadowMap.enabled=true;await f.warmup.prepare(f.model);
 assert.deepEqual(f.calls,[false,true,false,false,false,true]);assert.deepEqual(f.busy,[true,false,true,false,true,false,true,false]);
});
test('restore event alone invalidates a completed cache',async()=>{
 const f=fixture({mapped:false});await f.warmup.prepare(f.model);f.restore();await f.warmup.prepare(f.model);await f.warmup.prepare(f.model);assert.equal(f.calls.length,2);
});
test('already-lost context cannot certify cached success or submit',async()=>{
 const f=fixture();await f.warmup.prepare(f.model);f.setLost(true);
 await assert.rejects(f.warmup.prepare(f.model),/context lost/);assert.equal(f.calls.length,2);
 f.setLost(false);await f.warmup.prepare(f.model);assert.equal(f.calls.length,4);
});
test('loss while fallback compiler is unresolved promptly releases the loading lock',async()=>{
 const f=fixture({mapped:false}),d=deferred();let started=false;f.renderer.compileAsync=()=>{started=true;return d.promise;};
 const pending=f.warmup.prepare(f.model),rejected=assert.rejects(pending,/context changed/);await until(()=>started);f.lose();f.restore();
 // Resolve the abandoned driver operation after the rejection has been observed.
 try{await rejected;assert.deepEqual(f.busy,[true,false]);assert.equal(f.light.castShadow,true);assert.equal(f.model.visible,false);}finally{d.resolve();}
});
test('late fallback completion cannot unlock or certify the replacement',async()=>{
 const f=fixture({mapped:false}),jobs=[];f.renderer.compileAsync=()=>{const d=deferred();jobs.push(d);return d.promise;};
 const first=f.warmup.prepare(f.model);const old=assert.rejects(first,/context changed/);await until(()=>jobs.length===1);f.lose();f.restore();
 const replacement=f.warmup.prepare(f.model);try{await old;await until(()=>jobs.length===2);jobs[0].resolve();await tick();assert.deepEqual(f.busy,[true,false,true]);jobs[1].resolve();await replacement;await f.warmup.prepare(f.model);assert.equal(jobs.length,2);assert.deepEqual(f.busy,[true,false,true,false]);}finally{for(const d of jobs)d.resolve();}
});
test('queued same-key requests with different abort signals are all invalidated',async()=>{
 const f=fixture({mapped:false}),jobs=[];f.renderer.compileAsync=()=>{const d=deferred();jobs.push(d);return d.promise;};
 const one=new AbortController(),two=new AbortController();const a=assert.rejects(f.warmup.prepare(f.model,one.signal),/context changed/);await until(()=>jobs.length===1);
 const b=assert.rejects(f.warmup.prepare(f.model,two.signal),/context changed/);f.lose();f.restore();
 try{await Promise.all([a,b]);assert.equal(jobs.length,1);assert.deepEqual(f.busy,[true,false]);assert.equal(getEventListeners(one.signal,'abort').length,0);assert.equal(getEventListeners(two.signal,'abort').length,0);}finally{for(const d of jobs)d.resolve();}
});
test('parallel path does not reflect stale handles after loss inside a readiness query',async()=>{
 const f=fixture({parallel:true,mapped:false});f.renderer.info.programs=[f.program('old')];const query=f.gl.getProgramParameter;
 f.gl.getProgramParameter=(handle,key)=>{const result=query(handle,key);if(handle==='old'&&key===1){f.lose();f.restore();}return result;};
 await assert.rejects(f.warmup.prepare(f.model),/context changed/);assert.deepEqual(f.reflected,[]);assert.deepEqual(f.polls,[['old',1]]);
 f.renderer.info.programs=[f.program('new')];await f.warmup.prepare(f.model);assert.deepEqual(f.reflected,['new']);assert.deepEqual(f.busy,[true,false,true,false]);
});
test('synchronous compile context replacement never flushes old work and late rejection is handled',async()=>{
 const f=fixture({mapped:false}),d=deferred();f.renderer.compileAsync=()=>{f.lose();f.restore();return d.promise;};
 const result=assert.rejects(f.warmup.prepare(f.model),/context changed/);
 try{await result;assert.equal(f.flushes,0);assert.equal(f.model.visible,false);assert.deepEqual(f.busy,[true,false]);}finally{d.reject(Error('abandoned driver compilation'));await tick();}
});
test('shader and texture recovery share one listener pair at the canvas event boundary',async()=>{
 const f=fixture({mapped:false}),tex={image:{width:2,height:2},version:0};f.renderer.initTexture=()=>{};
 await warmTextureList(f.renderer,[tex]);await f.warmup.prepare(f.model);
 assert.equal(getEventListeners(f.canvas,'webglcontextlost').length,1);assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,1);
 f.lose();f.restore();await f.warmup.prepare(f.model);assert.equal(await warmTextureList(f.renderer,[tex]),1);assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,1);
});
test('replacing the canvas invalidates cached preparation even with no loss event',async()=>{
 const f=fixture({mapped:false});await f.warmup.prepare(f.model);f.renderer.domElement=new EventTarget();await f.warmup.prepare(f.model);assert.equal(f.calls.length,2);
});
test('parallel successful links retain both mapped variants and never recompile healthy cached work',async()=>{
 const f=fixture({parallel:true});f.renderer.info.programs=[f.program('one'),f.program('two')];await f.warmup.prepare(f.model);await f.warmup.prepare(f.model);
 assert.deepEqual(f.calls,[false,true]);assert.deepEqual(f.reflected,['one','two']);assert.equal(f.flushes,2);assert.deepEqual(f.busy,[true,false]);
});

test('startup waits for restoration and retries just once',async()=>{
 const f=fixture(),error=Error('WebGL context lost during shader preparation');
 f.lose();let count=0;
 const p=retryStartupWarmup(error,f.renderer,async()=>{count++;await f.warmup.prepare(f.model);},()=>{});
 assert.equal(count,0);f.restore();await p;assert.equal(count,1);
 await assert.rejects(retryStartupWarmup(error,f.renderer,async()=>{count++;throw error;},()=>{}),e=>e===error);
 assert.equal(count,2);
});
test('startup preserves unrelated failures and expires if restoration never arrives',async()=>{
 const f=fixture(),unexpected=Error('Bad shader'),lost=Error('WebGL context changed during texture preparation');
 f.lose();
 const count=()=>getEventListeners(f.canvas,'webglcontextrestored').length;
 const before=count();
 for(const error of [unexpected,lost])
  await assert.rejects(retryStartupWarmup(error,f.renderer,()=>assert.fail(),()=>{},5),e=>e===error);
 assert.equal(count(),before);
});
