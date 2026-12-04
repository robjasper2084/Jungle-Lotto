import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {BoxGeometry,DataTexture,DirectionalLight,Group,Mesh,MeshStandardMaterial,PerspectiveCamera,Scene,type Texture,type WebGLRenderer} from 'three';
import {SceneWarmup,retryStartupWarmup} from './sceneWarmup.ts';
import {captureStartupContext,checkStartupContext,isStartupContextError,StartupContextError,startupContextEpoch,waitForStartupContext,warmTextureList} from './startupWork.ts';

// Real Three scene/material/texture objects; the recording driver is structural.
// These tests establish resource ownership, never native GPU/device performance.
const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
const texture=()=>{const value=new DataTexture(new Uint8Array([255,80,20,255]),1,1);value.needsUpdate=true;return value;};
function deferred(){let resolve!:()=>void,reject!:(reason:unknown)=>void;const promise=new Promise<void>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
async function until(predicate:()=>boolean){for(let i=0;i<50;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,1));}throw Error('Fixture did not reach its preparation boundary');}
type Program={program:{generation:number;index:number};getUniforms():void};
function fixture(parallel=false){
 const canvas=new EventTarget() as unknown as HTMLCanvasElement;
 const scene=new Scene(),light=new DirectionalLight();light.castShadow=true;scene.add(light);
 const map=texture(),model=new Group(),mesh=new Mesh(new BoxGeometry(),new MeshStandardMaterial({map}));
 model.visible=false;model.add(mesh);scene.add(model);const camera=new PerspectiveCamera();
 let lost=false,generation=0,index=0,flushes=0,linked=true;
 let compileWork:(root:unknown)=>Promise<unknown>=async()=>scene;
 let afterCompile:(()=>void)|undefined,afterUpload:(()=>void)|undefined,afterPoll:(()=>void)|undefined,afterUniform:(()=>void)|undefined;
 const calls:{shadow:boolean;modelVisible:boolean;generation:number}[]=[],uploads:Texture[]=[],polls:{kind:number;generation:number}[]=[],uniforms:number[]=[],busy:boolean[]=[];
 const gl={
  LINK_STATUS:2,isContextLost:()=>lost,getExtension:()=>parallel?{COMPLETION_STATUS_KHR:1}:null,
  flush(){assert.equal(lost,false);flushes++;},
  getProgramParameter(handle:Program['program'],kind:number){assert.equal(handle.generation,generation,'Never query a stale native program');polls.push({kind,generation});afterPoll?.();return kind===1||linked;},
  getProgramInfoLog(handle:Program['program']){assert.equal(handle.generation,generation);return 'test link failure';},
 };
 const renderer={
  domElement:canvas,getContext:()=>gl,shadowMap:{enabled:true},info:{programs:[] as Program[]},
  initTexture(value:Texture){assert.equal(lost,false);uploads.push(value);afterUpload?.();},
  compile(){assert.equal(lost,false);calls.push({shadow:light.castShadow,modelVisible:model.visible,generation});const handle={generation,index:index++};
   renderer.info.programs.push({program:handle,getUniforms(){assert.equal(handle.generation,generation,'Never reflect a stale native program');uniforms.push(generation);afterUniform?.();}});afterCompile?.();
  },
  compileAsync(root:unknown){assert.equal(lost,false);calls.push({shadow:light.castShadow,modelVisible:model.visible,generation});return compileWork(root);},
 };
 const typed=renderer as unknown as WebGLRenderer;
 const warmup=new SceneWarmup(typed,scene,camera,value=>busy.push(value),async()=>{});
 function lose(event=true){lost=true;if(event)canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));}
 function restore(){lost=false;generation++;renderer.info.programs=[];canvas.dispatchEvent(new Event('webglcontextrestored'));}
 return {canvas,scene,light,model,map,mesh,renderer,typed,warmup,calls,uploads,polls,uniforms,busy,lose,restore,
  setLost(value:boolean){lost=value;},setLinked(value:boolean){linked=value;},
  setCompileWork(value:typeof compileWork){compileWork=value;},
  onCompile(value:typeof afterCompile){afterCompile=value;},onUpload(value:typeof afterUpload){afterUpload=value;},
  onPoll(value:typeof afterPoll){afterPoll=value;},onUniform(value:typeof afterUniform){afterUniform=value;},
  get flushes(){return flushes;},
 };
}

test('healthy texture deduplication still follows actual Three texture versions',async()=>{
 const f=fixture();assert.equal(await warmTextureList(f.typed,[f.map,f.map]),1);
 assert.equal(await warmTextureList(f.typed,[f.map]),0);
 f.map.needsUpdate=true;assert.equal(await warmTextureList(f.typed,[f.map]),1);
 assert.equal(f.uploads.length,2);
});

test('unchanged textures upload again after loss and restoration of the same context object',async()=>{
 const f=fixture();await warmTextureList(f.typed,[f.map]);const version=f.map.version,context=f.renderer.getContext();
 f.lose();f.restore();assert.equal(f.renderer.getContext(),context);assert.equal(f.map.version,version);
 assert.equal(await warmTextureList(f.typed,[f.map]),1);assert.equal(f.uploads.length,2);
 assert.equal(getEventListeners(f.canvas,'webglcontextlost').length,1);
 assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,1);
});

test('observed loss without an event invalidates even a cached texture receipt',async()=>{
 const f=fixture();await warmTextureList(f.typed,[f.map]);f.lose(false);
 await assert.rejects(warmTextureList(f.typed,[f.map]),StartupContextError);
 f.setLost(false);assert.equal(await warmTextureList(f.typed,[f.map]),1);
});

test('a generation change inside an upload cannot publish successful readiness',async()=>{
 const f=fixture();f.onUpload(()=>{f.lose();f.restore();});
 await assert.rejects(warmTextureList(f.typed,[f.map]),StartupContextError);
 f.onUpload(undefined);assert.equal(await warmTextureList(f.typed,[f.map]),1);assert.equal(f.uploads.length,2);
});

test('an interrupted yielded batch cannot erase valid replacement-generation receipts',async()=>{
 const f=fixture(),second=texture(),pause=deferred();let reached=false;
 const abandoned=assert.rejects(warmTextureList(f.typed,[f.map,second],undefined,async()=>{reached=true;await pause.promise;}),StartupContextError);
 await until(()=>reached);f.lose();f.restore();
 assert.equal(await warmTextureList(f.typed,[f.map,second]),2);
 pause.resolve();await abandoned;
 assert.equal(await warmTextureList(f.typed,[f.map,second]),0);assert.equal(f.uploads.length,4);
});

test('canvas replacement invalidates a captured stamp and old texture receipts',async()=>{
 const f=fixture(),stamp=captureStartupContext(f.typed);await warmTextureList(f.typed,[f.map]);
 f.renderer.domElement=new EventTarget() as unknown as HTMLCanvasElement;
 assert.throws(()=>checkStartupContext(f.typed,stamp),StartupContextError);
 assert.equal(await warmTextureList(f.typed,[f.map]),1);
});

test('render-target textures remain owned by their passes and are never ordinary uploads',async()=>{
 const f=fixture(),target=texture();target.isRenderTargetTexture=true;
 assert.equal(await warmTextureList(f.typed,[target,f.map]),1);assert.deepEqual(f.uploads,[f.map]);
});

test('completed shader readiness is invalidated while mesh, shadow and texture inputs stay exact',async()=>{
 const f=fixture(),positions=Array.from(f.mesh.geometry.attributes.position.array),materialVersion=f.mesh.material.version;
 await f.warmup.prepare(f.model);await f.warmup.prepare(f.model);
 assert.equal(f.calls.length,2);assert.deepEqual(f.calls.map(c=>c.shadow),[false,true]);assert.equal(f.uploads.length,1);
 f.lose();f.restore();await f.warmup.prepare(f.model);
 assert.equal(f.calls.length,4);assert.equal(f.uploads.length,2);assert.equal(f.model.visible,false);assert.equal(f.light.castShadow,true);
 assert.deepEqual(Array.from(f.mesh.geometry.attributes.position.array),positions);assert.equal(f.mesh.material.version,materialVersion);
});

test('lost context cannot reuse completed shader readiness',async()=>{
 const f=fixture();await f.warmup.prepare(f.model);f.lose(false);
 await assert.rejects(f.warmup.prepare(f.model),StartupContextError);
 assert.equal(f.calls.length,2);
});

test('active and queued old-generation requests cancel without corrupting a fresh preparation',async()=>{
 const f=fixture(),jobs:ReturnType<typeof deferred>[]=[];f.setCompileWork(()=>{const job=deferred();jobs.push(job);return job.promise;});
 const first=assert.rejects(f.warmup.prepare(f.model),StartupContextError);await until(()=>jobs.length===1);
 const other=new Group();other.visible=false;
 const queued=assert.rejects(f.warmup.prepare(other),StartupContextError);
 f.lose();f.restore();const replacement=f.warmup.prepare(f.model);
 await Promise.all([first,queued]);await until(()=>jobs.length===2);
 assert.deepEqual(f.busy,[true,false,true]);jobs[0].reject(Error('Late abandoned driver rejection'));await tick();
 assert.deepEqual(f.busy,[true,false,true]);jobs[1].resolve();await until(()=>jobs.length===3);jobs[2].resolve();await replacement;
 assert.deepEqual(f.busy,[true,false,true,false]);assert.equal(f.model.visible,false);assert.equal(other.visible,false);assert.equal(f.light.castShadow,true);
 await f.warmup.prepare(f.model);assert.equal(jobs.length,3);
});

test('generation change during native completion polling prevents further old-handle queries',async()=>{
 const f=fixture(true);let changed=false;
 f.onPoll(()=>{if(!changed){changed=true;f.lose();f.restore();}});
 await assert.rejects(f.warmup.prepare(f.model),StartupContextError);
 assert.equal(f.polls.length,1);assert.equal(f.polls[0].kind,1);assert.equal(f.uniforms.length,0);
 f.onPoll(undefined);await f.warmup.prepare(f.model);assert.equal(f.calls.length,4);assert.equal(f.model.visible,false);assert.equal(f.light.castShadow,true);
});

test('generation change during uniform reflection prevents completion and later native work',async()=>{
 const f=fixture(true);let changed=false;
 f.onUniform(()=>{if(!changed){changed=true;f.lose();f.restore();}});
 await assert.rejects(f.warmup.prepare(f.model),StartupContextError);
 assert.equal(f.uniforms.length,1);
 f.onUniform(undefined);await f.warmup.prepare(f.model);assert.equal(f.calls.length,4);
});

test('early shader submission cannot flush a context invalidated during compile',()=>{
 const f=fixture(true);f.onCompile(()=>{f.lose();f.restore();});
 assert.throws(()=>f.warmup.primeIsland(),StartupContextError);assert.equal(f.flushes,0);
});

test('failed links remain failures and cannot become context-retry successes',async()=>{
 const f=fixture(true);f.setLinked(false);
 await assert.rejects(f.warmup.prepare(f.model),/Island shader link failed: test link failure/);
 let retries=0;await assert.rejects(retryStartupWarmup(Error('link failed'),f.typed,async()=>{retries++;},()=>{}),/link failed/);assert.equal(retries,0);
});

test('restoration wait resolves after subsequent synchronous renderer reset listeners',async()=>{
 const f=fixture();f.lose();let reset=false;
 const waiting=waitForStartupContext(f.typed);
 const resetHandler=()=>{reset=true;};f.canvas.addEventListener('webglcontextrestored',resetHandler);
 f.restore();await waiting;assert.equal(reset,true);
 assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,1);
 f.canvas.removeEventListener('webglcontextrestored',resetHandler);
});
test('startup restoration wait survives native listener microtask checkpoints without certifying an old epoch',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const microtasks=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 const f=fixture();f.lose();let resolved=false,rendererReset=false,resolvedAfterReset=false;
 let prepared:ReturnType<typeof captureStartupContext>|undefined;
 const waiting=waitForStartupContext(f.typed).then(()=>{resolved=true;resolvedAfterReset=rendererReset;prepared=captureStartupContext(f.typed);});
 t.mock.timers.tick(0);await microtasks();assert.equal(resolved,false);
 f.canvas.addEventListener('webglcontextrestored',()=>{rendererReset=true;});
 captureStartupContext(f.typed);
 f.setLost(false);
 for(const listener of getEventListeners(f.canvas,'webglcontextrestored')){
  listener.call(f.canvas,new Event('webglcontextrestored'));await microtasks();
  assert.equal(resolved,false,'Startup readiness must wait until every native listener has finished');
 }
 t.mock.timers.tick(0);await waiting;
 assert.equal(resolvedAfterReset,true);assert.equal(prepared!.generation,1);checkStartupContext(f.typed,prepared!);
});

test('restoration wait does not resolve when a second loss occurs before its readiness task',async()=>{
 const f=fixture();f.lose();let resolved=false;
 const waiting=waitForStartupContext(f.typed).then(()=>{resolved=true;});
 f.restore();f.lose();await tick();assert.equal(resolved,false);
 f.restore();await waiting;assert.equal(resolved,true);
});
test('cancelling a restored startup waiter removes its queued readiness task',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture();f.lose();
 const cancel=new AbortController(),reason=Error('Owner cancelled before readiness');let resolved=false;
 const waiting=waitForStartupContext(f.typed,{signal:cancel.signal}).then(()=>{resolved=true;});
 const rejected=assert.rejects(waiting,error=>error===reason);
 f.restore();cancel.abort(reason);await rejected;t.mock.timers.tick(0);await tick();
 assert.equal(resolved,false);assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,0);assert.equal(getEventListeners(cancel.signal,'abort').length,0);
});

test('restoration timeout and cancellation remove temporary listeners',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const f=fixture();f.lose();
 const timeout=assert.rejects(waitForStartupContext(f.typed,{timeoutMs:12000}),/restoration deadline/);
 await tick();t.mock.timers.tick(12000);await timeout;
 assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,0);
 const cancel=new AbortController(),reason=Error('Preparation cancelled by owner');
 const aborted=assert.rejects(waitForStartupContext(f.typed,{signal:cancel.signal}),error=>error===reason);
 cancel.abort(reason);await aborted;
 assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,0);assert.equal(getEventListeners(cancel.signal,'abort').length,0);
});

test('initial resource retry is exactly one attempt after restoration',async()=>{
 const f=fixture();f.lose();let retries=0;const labels:string[]=[];
 const error=new StartupContextError('lost','shader preparation');
 const waiting=retryStartupWarmup(error,f.typed,async()=>{retries++;await f.warmup.prepare(f.model);},message=>labels.push(message));
 f.restore();await waiting;assert.equal(retries,1);assert.deepEqual(labels,['Waiting for graphics to return','Warming up island lighting']);
 assert.equal(f.calls.length,2);
});

test('second context failure propagates without another initial retry',async()=>{
 const f=fixture();let retries=0;const second=new StartupContextError('changed','shader preparation');
 await assert.rejects(retryStartupWarmup(new StartupContextError('lost'),f.typed,async()=>{retries++;throw second;},()=>{}),error=>error===second);
 assert.equal(retries,1);
});

test('shared epoch never accumulates duplicate canvas listener pairs',()=>{
 const f=fixture(),epoch=startupContextEpoch(f.canvas);
 for(let i=0;i<20;i++)assert.equal(captureStartupContext(f.typed).epoch,epoch);
 assert.equal(getEventListeners(f.canvas,'webglcontextlost').length,1);assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,1);
 const before=epoch!.generation;f.lose();f.restore();assert.equal(epoch!.generation,before+2);
 assert.equal(isStartupContextError(Error('WebGL context lost during shader preparation')),false);
});
