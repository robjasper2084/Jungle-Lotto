import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installGpuFramePacing,gpuFramePacingDiagnostics,attachGpuFramePacingProbe,nativeAppleMetalRenderer} from './gpuFramePacing.ts';
import {softwareWebGLRenderer} from './worldPerformancePolicy.ts';
import {WebGLAnimation} from 'three/src/renderers/webgl/WebGLAnimation.js';
import {EventDispatcher} from 'three';
import {ManualLoopProbe} from './loopDiagnostics.ts';

function fixture({xr=false,presenting=false,mode='browser',api=true,install}={}){
 let id=0,native=null,disposed=0,error=null;
 const frames=new Map(),cancelled=[],nativeSets=[],trace=[];
 const host={
  navigator:{xr:xr?{}:undefined},
  requestAnimationFrame(fn){
   assert.equal(this,host);assert.equal(frames.size,0,'only one window callback');
   if(error)throw error;
   trace.push('reserve');frames.set(id,fn);return id++;
  },
  cancelAnimationFrame(handle){
   assert.equal(this,host);cancelled.push(handle);frames.delete(handle);
  }
 };
 if(!api)delete host.cancelAnimationFrame;
 const gl={lost:false,isContextLost(){return this.lost;},
  fenceSync(){assert.fail('unexpected fence');},clientWaitSync(){assert.fail('unexpected wait');},flush(){assert.fail('unexpected flush');}};
 const renderer={domElement:new EventTarget(),xr:{isPresenting:presenting},info:{render:{frame:0}},getContext:()=>gl,
  setAnimationLoop(fn){assert.equal(this,renderer);nativeSets.push(fn);native=fn;},
  dispose(){assert.equal(this,renderer);disposed++;}
 };
 const original=renderer.setAnimationLoop,dispose=renderer.dispose;
 const cleanup=install?install(renderer,host):installGpuFramePacing(renderer,{mode,earlyWindow:host});
 function fire(now){
  assert.equal(frames.size,1);
  const [[handle,fn]]=frames;
  frames.delete(handle);trace.push('fire');fn(now);
 }
 return {host,renderer,original,dispose,cleanup,gl,frames,trace,cancelled,nativeSets,fire,
  tick:(now,xr)=>native?.(now,xr),draw:()=>renderer.info.render.frame++,observed:()=>gpuFramePacingDiagnostics(renderer),
  stale:()=>frames.values().next().value,fail:e=>{error=e;},disposed:()=>disposed};
}

test('game entry reserves the next frame before a desktop Metal draw and preserves other scheduler choices',()=>{
 // Run the launch policy itself without loading the island or a real GPU.
 const lines=readFileSync(new URL('./main.ts',import.meta.url),'utf8').split('\n');
 const policy=lines.filter(line=>/^\s*(?:const (?:softwareStartup|appleMetal|desktopMetal|appleTouchGpu)=|if\(.*?\)installGpuFramePacing\(renderer,)/.test(line));
 const select=new Function('gpuName','aaDevice','ipad','window','renderer','softwareWebGLRenderer','nativeAppleMetalRenderer','installGpuFramePacing',policy.join('\n'));
 const metal='ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)';
 for(const [gpu,coarsePointer,ipad,xr,mode,early] of [
  [metal,false,false,false,'browser',true], [metal,false,false,true,'browser',false],
  [metal,true,false,false,'browser',false], ['Apple GPU',true,true,false,'browser',true],
  ['Apple GPU',true,false,false,'fence',false], ['Apple M1',false,false,false,'fence',false],
  ['ANGLE Metal Renderer: Apple SwiftShader',false,false,false,'fence',false],
  ['ANGLE (NVIDIA, Direct3D11)',false,false,false,undefined,false]
 ]){
  const f=fixture({xr,install(renderer,host){
   let cleanup=()=>{};
   select(gpu,{coarsePointer},ipad,host,renderer,softwareWebGLRenderer,nativeAppleMetalRenderer,
    (target,options)=>{cleanup=installGpuFramePacing(target,options);});
   return cleanup;
  }});
  const seen=[];
  f.renderer.setAnimationLoop(now=>{f.trace.push('body');seen.push(now);f.draw();});
  assert.equal(f.observed()?.mode,mode,gpu);
  assert.equal(f.frames.size,Number(early),gpu);
  assert.equal(f.nativeSets.length,Number(!early),gpu);
  if(early){
   const times=[83.3,218.5,468.8];
   for(const now of times)f.fire(now);
   assert.deepEqual(seen,times);
   assert.deepEqual(f.trace,['reserve',...times.flatMap(()=>['fire','reserve','body'])]);
   assert.equal(f.observed().renderedCallbacks,times.length);
   assert.equal(f.observed().submittedCallbacks,0);
  }
  f.cleanup();assert.equal(f.frames.size,0);
 }
});

test('one early reservation precedes the full draw and preserves every real timestamp and co-op view',()=>{
 const f=fixture(),seen=[],times=[0,7.25,16.666,17.125,68,492.5,8000.125,8000.125,8001];
 const probe=new ManualLoopProbe();const binding=attachGpuFramePacingProbe(f.renderer,probe);
 assert.equal(binding.coverage().installed,true);
 f.renderer.setAnimationLoop(function(now,frame){
  assert.equal(this,undefined);assert.equal(frame,undefined);assert.equal(f.frames.size,1);
  seen.push(now);f.trace.push('body');
  if(now!==68)for(let i=0;i<4;i++)f.draw();
 });
 for(const t of times)f.fire(t);
 assert.deepEqual(f.trace,['reserve',...times.flatMap(()=>['fire','reserve','body'])]);
 assert.deepEqual(seen,times);assert.deepEqual(f.nativeSets,[]);assert.equal(f.frames.size,1);
 const r=f.observed();
 assert.equal(r.animationCallbacks,times.length);assert.equal(r.executedCallbacks,times.length);
 assert.equal(r.renderedCallbacks,times.length-1);assert.equal(r.pendingFenceSkippedCallbacks,0);
 assert.equal(r.submittedCallbacks,0);assert.equal(r.completedCallbacks,null);
 assert.equal(f.renderer.info.render.frame,4*(times.length-1));
 binding.detach();f.cleanup();assert.equal(f.frames.size,0);
});

test('stop cancels even handle zero, including stop inside a callback and stale delivery after restart',()=>{
 const f=fixture(),seen=[];
 f.renderer.setAnimationLoop(now=>seen.push(now));const stale=f.stale();
 f.renderer.setAnimationLoop(null);assert.deepEqual(f.cancelled,[0]);assert.equal(f.frames.size,0);
 f.renderer.setAnimationLoop(now=>{seen.push(now);f.draw();f.renderer.setAnimationLoop(null);});
 stale(0);assert.equal(f.frames.size,1);f.fire(19.25);assert.deepEqual(seen,[19.25]);assert.equal(f.frames.size,0);
 assert.deepEqual(f.cancelled,[0,2]);assert.equal(f.observed().animationCallbacks,1);
 f.renderer.setAnimationLoop(now=>seen.push(now));f.fire(1300);assert.deepEqual(seen,[19.25,1300]);
 f.cleanup();assert.equal(f.renderer.setAnimationLoop,f.original);assert.equal(f.renderer.dispose,f.dispose);
});

test('callback replacement retains the sole pending frame, including replacement in a callback',()=>{
 const f=fixture(),seen=[];
 f.renderer.setAnimationLoop(()=>assert.fail('superseded'));
 f.renderer.setAnimationLoop(now=>{seen.push(now);f.renderer.setAnimationLoop(t=>seen.push(-t));});
 f.fire(10);f.fire(20);f.fire(30);
 assert.deepEqual(seen,[10,-20,-30]);assert.deepEqual(f.cancelled,[]);
 assert.deepEqual(f.trace,['reserve','fire','reserve','fire','reserve','fire','reserve']);
 f.cleanup();
});

test('context loss uses the original guard and restoration resumes at the actual timestamp',()=>{
 const f=fixture(),seen=[];
 f.renderer.setAnimationLoop(now=>{seen.push(now);f.draw();});f.fire(9);
 f.gl.lost=true;f.renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
 f.fire(31);f.fire(405);assert.deepEqual(seen,[9]);
 f.gl.lost=false;f.renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
 f.fire(820.125);assert.deepEqual(seen,[9,820.125]);assert.equal(f.frames.size,1);
 const r=f.observed();assert.equal(r.contextLostSkippedCallbacks,2);assert.equal(r.animationCallbacks,4);
 assert.equal(r.executedCallbacks,2);assert.equal(r.renderedCallbacks,2);
 f.cleanup();
});

test('cleanup and disposal during a callback cancel the reservation, restore methods and disarm stale setters',()=>{
 for(const action of ['cleanup','dispose']){
  const f=fixture(),set=f.renderer.setAnimationLoop;
  let stale;
  set(()=>{stale=f.stale();if(action==='dispose')f.renderer.dispose();else f.cleanup();});
  f.fire(11);assert.equal(f.frames.size,0);assert.deepEqual(f.cancelled,[1]);
  stale(12);set(()=>assert.fail('stale setter'));f.cleanup();
  assert.equal(f.frames.size,0);assert.equal(f.disposed(),action==='dispose'?1:0);
  assert.equal(f.renderer.setAnimationLoop,f.original);assert.equal(f.renderer.dispose,f.dispose);
  assert.equal(f.observed().installed,false);
  let restored=0;f.renderer.setAnimationLoop(now=>{restored=now;});f.tick(99);assert.equal(restored,99);
 }
});

test('callback exception cancels the outstanding reservation and propagates unchanged',()=>{
 const f=fixture(),e=new Error('draw failed');
 f.renderer.setAnimationLoop(()=>{f.draw();throw e;});
 assert.throws(()=>f.fire(13),error=>error===e);assert.equal(f.frames.size,0);assert.deepEqual(f.cancelled,[1]);
 assert.equal(f.observed().animationCallbacks,1);assert.equal(f.observed().renderedCallbacks,1);
 let n=0;f.renderer.setAnimationLoop(()=>n++);f.fire(99);assert.equal(n,1);f.cleanup();
});

test('stop and restart during a failing callback cannot cancel the new generation',()=>{
 const f=fixture(),e=new Error('old failure'),seen=[];
 f.renderer.setAnimationLoop(()=>{f.renderer.setAnimationLoop(null);f.renderer.setAnimationLoop(now=>seen.push(now));throw e;});
 assert.throws(()=>f.fire(14),error=>error===e);assert.deepEqual(f.cancelled,[1]);assert.equal(f.frames.size,1);
 f.fire(245);assert.deepEqual(seen,[245]);f.cleanup();
});

test('registration failure cannot skip the current frame or leave a ghost loop',()=>{
 const f=fixture(),e=new Error('reservation failed'),seen=[];
 f.fail(e);assert.throws(()=>f.renderer.setAnimationLoop(()=>{}),error=>error===e);assert.equal(f.frames.size,0);
 f.fail(null);f.renderer.setAnimationLoop(now=>seen.push(now));
 f.fail(e);assert.throws(()=>f.fire(88),error=>error===e);assert.deepEqual(seen,[88]);assert.equal(f.frames.size,0);
 f.fail(null);f.renderer.setAnimationLoop(now=>seen.push(now));f.fire(140);assert.deepEqual(seen,[88,140]);f.cleanup();
});

test('WebXR-capable, presenting, incomplete or fence-backed contexts retain the renderer scheduler',()=>{
 for(const options of [{xr:true},{presenting:true},{api:false},{mode:'fence'}]){
  const f=fixture(options),seen=[],xrFrame={frame:12};
  f.renderer.setAnimationLoop((now,frame)=>seen.push([now,frame]));
  assert.equal(f.frames.size,0);assert.equal(f.nativeSets.length,1);
  f.renderer.xr.isPresenting=true;f.tick(77.5,xrFrame);
  assert.equal(seen[0][0],77.5);assert.equal(seen[0][1],xrFrame);assert.equal(f.observed().xrCallbacks,1);
  f.renderer.setAnimationLoop(null);assert.equal(f.nativeSets.at(-1),null);f.cleanup();
 }
});

// Exercise r185's actual window loop, including its automatic restart on
// sessionend. The XR manager has its own frame source and supplies XRFrame.
function xrDesktop(gpu='ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)',touch=false){
 let xrBody=null;
 const f=fixture({xr:true,install(renderer,host){
  const manager=renderer.xr=Object.assign(new EventDispatcher(),{
   isPresenting:false,getSession(){return this.isPresenting?{}:null;},
   setAnimationLoop(fn){xrBody=fn;}
  });
  const native=WebGLAnimation();
  native.setContext(host);
  let windowBody=null;
  native.setAnimationLoop(now=>windowBody?.(now));
  manager.addEventListener('sessionstart',()=>native.stop());
  manager.addEventListener('sessionend',()=>native.start());
  renderer.setAnimationLoop=fn=>{
   windowBody=fn;manager.setAnimationLoop(fn);
   if(fn===null)native.stop();else native.start();
  };
  const entry=readFileSync(new URL('./main.ts',import.meta.url),'utf8').split('\n')
   .filter(line=>/^\s*(?:const (?:softwareStartup|appleMetal|desktopMetal|appleTouchGpu)=|if\(.*?\)installGpuFramePacing\(renderer,)/.test(line));
  let release;
  const select=new Function('gpuName','aaDevice','ipad','window','renderer','softwareWebGLRenderer','nativeAppleMetalRenderer','installGpuFramePacing',entry.join('\n'));
  select(gpu,{coarsePointer:touch},touch,host,renderer,softwareWebGLRenderer,nativeAppleMetalRenderer,
   (target,options)=>{release=installGpuFramePacing(target,options);});
  return release;
 }});
 const manager=f.renderer.xr;
 return {...f,enter(){manager.isPresenting=true;manager.dispatchEvent({type:'sessionstart'});},
  exit(){manager.isPresenting=false;manager.dispatchEvent({type:'sessionend'});},
  sendXR:(now,frame)=>xrBody?.(now,frame)};
}

test('Metal with exposed WebXR reserves before desktop work, then delivers XR frames only through Three',()=>{
 const f=xrDesktop(),seen=[];
 f.renderer.setAnimationLoop((now,xr)=>{seen.push([now,xr]);f.trace.push('body');f.draw();});
 f.fire(8.6);assert.deepEqual(f.trace,['reserve','fire','reserve','body']);
 for(let i=0;i<2;i++){
  const stale=f.stale(),headset={i};
  f.enter();assert.equal(f.frames.size,0);stale(100);assert.equal(f.frames.size,0);
  f.sendXR(111+i*400,headset);assert.equal(seen.at(-1)[1],headset);
  f.exit();assert.equal(f.frames.size,1);
  f.fire(381.2+i*400);assert.deepEqual(f.trace.slice(-3),['fire','reserve','body']);
 }
 assert.deepEqual(seen.map(row=>row[0]),[8.6,111,381.2,511,781.2]);
 assert.equal(f.observed().xrCallbacks,2);assert.equal(f.observed().renderedCallbacks,3);
 assert.equal(f.observed().executedCallbacks,5);f.cleanup();assert.equal(f.frames.size,0);
});
test('XR replacement, stop and restart cannot revive a stale desktop callback',()=>{
 const f=xrDesktop(),seen=[];
 f.renderer.setAnimationLoop(()=>assert.fail('superseded'));
 f.enter();f.renderer.setAnimationLoop((now,frame)=>seen.push([now,frame]));
 assert.equal(f.frames.size,0);
 const frame={};f.sendXR(46,frame);f.renderer.setAnimationLoop(null);f.sendXR(63,{});
 f.exit();assert.equal(f.frames.size,0);
 f.renderer.setAnimationLoop(now=>seen.push([now]));f.fire(522.3);
 assert.deepEqual(seen,[[46,frame],[522.3]]);
 f.enter();f.renderer.dispose();f.sendXR(600,{});assert.equal(seen.length,2);
 assert.equal(f.frames.size,0);assert.equal(f.observed().installed,false);
});
