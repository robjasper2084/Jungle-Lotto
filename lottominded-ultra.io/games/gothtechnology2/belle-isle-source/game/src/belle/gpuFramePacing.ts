import type {WebGLRenderer} from 'three';
import {observeLoop,type ManualLoopProbe,type LoopToken,type LoopOutcome} from './loopDiagnostics.ts';
import {softwareWebGLRenderer} from './worldPerformancePolicy.ts';

export type GpuFrameCapacity=1|2|3;
export type GpuFramePacingMode='fence'|'browser';
export interface GpuFramePacingOptions {
 capacity?:GpuFrameCapacity;mode?:GpuFramePacingMode;
 /** Only for a fresh Metal or Apple touch canvas before setAnimationLoop. */
 earlyWindow?:Pick<Window,'requestAnimationFrame'|'cancelAnimationFrame'|'navigator'>;
 /** Allow window reservation on desktop Metal while WebXR is idle. */
 desktopXRHandoff?:boolean;
}
/** Only the positively identified native ANGLE Metal canvas path is eligible.
 * Software backends and other Apple descriptions keep their existing policy. */
export function nativeAppleMetalRenderer(description:unknown):boolean {
 return typeof description==='string'&&!softwareWebGLRenderer(description)&&/\bANGLE Metal Renderer:\s*Apple\b/i.test(description);
}
/** Bound queued GPU work to complete animation callbacks, including every
 * split-screen view. Never block the main thread with finish()/a nonzero wait.
 * This is rendering backpressure, not a new simulation clock or readiness test.
 */
export class GpuFrameGate {
 private fences:WebGLSync[]=[];
 private failed=false;
 private completedCount=0;
 private peakCount=0;
 private gl:WebGL2RenderingContext;
 readonly capacity:GpuFrameCapacity;
 constructor(gl:WebGL2RenderingContext,capacity:GpuFrameCapacity=1){
  if(capacity!==1&&capacity!==2&&capacity!==3)throw new RangeError('GPU frame capacity must be 1, 2 or 3.');
  this.gl=gl;this.capacity=capacity;
 }
 get pending(){return this.fences.length>0;}
 get pendingCount(){return this.fences.length;}
 get completed(){return this.completedCount;}
 get peakPending(){return this.peakCount;}
 ready(){
  if(this.gl.isContextLost()){this.forgetLostContext();return false;}
  if(this.failed)throw new Error('Frame GPU fence failed.');
  while(this.fences.length){
   const fence=this.fences[0];let state:number;
   try{state=this.gl.clientWaitSync(fence,0,0);}catch(error){this.failed=true;this.clear();throw error;}
   if(state===this.gl.TIMEOUT_EXPIRED)return this.fences.length<this.capacity;
   if(state!==this.gl.ALREADY_SIGNALED&&state!==this.gl.CONDITION_SATISFIED){this.failed=true;this.clear();throw new Error('Frame GPU fence failed.');}
   this.fences.shift();this.gl.deleteSync(fence);this.completedCount++;
  }
  return true;
 }
 submitted(probe?:ManualLoopProbe,callback?:LoopToken){
  if(this.gl.isContextLost()){this.forgetLostContext();return false;}
  if(this.failed)throw new Error('Frame GPU fence unavailable after failure.');
  if(this.fences.length>=this.capacity)throw new Error('A GPU frame is already in flight at the queue limit.');
  const fenceTiming=observeLoop(probe,value=>value.beginScope(callback,'fenceSyncCpuMs'));
  let fence:WebGLSync|null;
  try{fence=this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE,0);}
  catch(error){this.failed=true;throw error;}
  finally{observeLoop(probe,value=>value.endScope(fenceTiming));}
  if(!fence){this.failed=true;throw new Error('Frame GPU fence unavailable.');}
  this.fences.push(fence);this.peakCount=Math.max(this.peakCount,this.fences.length);
  const flushTiming=observeLoop(probe,value=>value.beginScope(callback,'flushCpuMs'));
  try{this.gl.flush();}catch(error){this.failed=true;throw error;}finally{observeLoop(probe,value=>value.endScope(flushTiming));}
  return true;
 }
 clear(){const fences=this.fences;this.fences=[];for(const fence of fences)this.gl.deleteSync(fence);}
 forgetLostContext(){this.fences=[];this.failed=false;}
}

type Renderer=Pick<WebGLRenderer,'getContext'|'setAnimationLoop'|'xr'|'info'|'dispose'|'domElement'>;
/** Three r185 normally requests the next window frame after returning from the
 * entire draw. Reserve it at entry on the opted-in non-XR canvas instead.
 * There is just one live rAF and its timestamp is the only clock. A generation
 * owns its reservation so a stopped loop cannot revive a replacement loop.
 */
type BrowserDraw=(now:number,frame?:XRFrame)=>void;
function reserveBrowserFrames(host:AnimationFrameProvider,handoff?:{xr:Renderer['xr'];stopNative:()=>void}){
 let body:BrowserDraw|undefined,tick:FrameRequestCallback|undefined;
 let pending:number|undefined;
 function cancelWindow(){
  const id=pending;
  pending=tick=undefined;
  if(id!==undefined)host.cancelAnimationFrame(id);
 }
 function stop(){
  cancelWindow();body=undefined;
  if(handoff?.xr.isPresenting)handoff.xr.setAnimationLoop(null);
 }
 function start(callback:BrowserDraw){
  body=callback;
  if(handoff?.xr.isPresenting){handoff.xr.setAnimationLoop(callback);return;}
  if(tick)return; // Replacing a live callback retains the existing reservation.
  const deliver:FrameRequestCallback=now=>{
   if(tick!==deliver||!body)return;
   const current=body;
   pending=undefined;
   try{
    // Even a failure to reserve the following frame must not eat this one.
    try{pending=host.requestAnimationFrame(deliver);}
    finally{current(now);}
   }catch(error){
    // A failed frame must not keep retrying on its pre-booked callback.
    if(tick===deliver)stop();
    throw error;
   }
  };
  tick=deliver;
  try{pending=host.requestAnimationFrame(deliver);}
  catch(error){stop();throw error;}
 }
 // Three r185 registers its session handlers before this wrapper. The XR
 // manager owns headset frames. It schedules its first frame before emitting
 // sessionstart, so switch its callback synchronously in the same event.
 function enter(){
  cancelWindow();
  handoff?.xr.setAnimationLoop(body??null);
 }
 function leave(){
  // WebGLRenderer restarts its own window loop on sessionend even when
  // its callback is null. Cancel that reservation before booking ours.
  handoff?.stopNative();
  if(body)start(body);
 }
 handoff?.xr.addEventListener('sessionstart',enter);
 handoff?.xr.addEventListener('sessionend',leave);
 function dispose(){
  handoff?.xr.removeEventListener('sessionstart',enter);
  handoff?.xr.removeEventListener('sessionend',leave);
  stop();
 }
 return {start,stop,dispose};
}

const installed=new WeakMap<object,()=>void>();
const loopBindings=new WeakMap<object,{probe?:ManualLoopProbe}>();
export interface LoopProbeBinding {
 coverage():{installed:boolean;status:'installed'|'unavailable'|'detached'};
 detach():void;
}
/** Attach to the existing animation wrapper; never add another scheduler. */
export function attachGpuFramePacingProbe(target:object,probe:ManualLoopProbe):LoopProbeBinding {
 const binding=loopBindings.get(target);let detached=false;
 const attached=!!binding&&!binding.probe;
 if(attached)binding.probe=probe;
 return {coverage:()=>({installed:attached&&!detached&&loopBindings.get(target)===binding&&binding?.probe===probe,
   status:detached?'detached':attached&&loopBindings.get(target)===binding&&binding?.probe===probe?'installed':'unavailable'}),
  detach(){if(detached)return;detached=true;if(attached&&binding?.probe===probe){binding.probe=undefined;observeLoop(probe,value=>value.cancelCallback());}}};
}
/** Lifetime observations of the gate, not GPU execution timings. Pending spans
 * start at the first skipped callback, so omit time before that first poll.
 * They include all callback modes and any time between polls (including hidden
 * tabs). They must not be added to CPU phases or used to adjust captured FPS.
 */
export interface GpuFramePacingDiagnostics {
 installed:boolean;
 mode:GpuFramePacingMode;
 capacity:GpuFrameCapacity|null;
 pendingCallbacks:number|null;
 completedCallbacks:number|null;
 peakPendingCallbacks:number|null;
 animationCallbacks:number;
 executedCallbacks:number;
 /** Non-XR CPU callbacks that changed Three's render counter while the loop
  * remained active. Excludes stopped/disposed callbacks; not GPU completion/presentation. */
 renderedCallbacks:number;
 /** Callbacks with an application fence; zero in browser mode says nothing about GPU completion. */
 submittedCallbacks:number;
 xrCallbacks:number;
 pendingFenceSkippedCallbacks:number;
 contextLostSkippedCallbacks:number;
 pendingFenceResumptions:number;
 pendingFenceObservedSpanMs:number;
 longestPendingFenceObservedSpanMs:number;
 currentPendingFenceObservedSpanMs:number;
}
const observations=new WeakMap<object,GpuFramePacingDiagnostics>();
export function gpuFramePacingDiagnostics(target:object):GpuFramePacingDiagnostics|null {
 const value=observations.get(target);return value?{...value}:null;
}
/** Install before the game registers its one animation loop. Fake compilers and
 * unsupported contexts remain untouched. XR keeps the browser's own scheduler.
 */
export function installGpuFramePacing(target:object,options:GpuFramePacingOptions={}):()=>void {
 const candidate=target as Partial<Renderer>;
 const existing=installed.get(candidate);if(existing)return existing;
 if(typeof candidate.getContext!=='function'||typeof candidate.setAnimationLoop!=='function'||typeof candidate.dispose!=='function'||!candidate.xr||!candidate.info)return ()=>{};
 const renderer=candidate as Renderer,gl=renderer.getContext() as WebGL2RenderingContext;
 const mode=options.mode??'fence';
 if(mode!=='fence'&&mode!=='browser')throw new RangeError('GPU frame pacing mode must be fence or browser.');
 if(typeof gl.isContextLost!=='function'||(mode==='fence'&&(typeof gl.fenceSync!=='function'||typeof gl.clientWaitSync!=='function')))return ()=>{};
 const gate=mode==='fence'?new GpuFrameGate(gl,options.capacity):null,originalSet=renderer.setAnimationLoop,originalDispose=renderer.dispose;
 // Browser mode owns no completion fence. Unknown browser queue/completion
 // observations stay null; callback delivery is never reported as GPU retirement.
 const observed:GpuFramePacingDiagnostics={installed:true,mode,capacity:gate?.capacity??null,get pendingCallbacks(){return gate?.pendingCount??null;},get completedCallbacks(){return gate?.completed??null;},get peakPendingCallbacks(){return gate?.peakPending??null;},animationCallbacks:0,executedCallbacks:0,renderedCallbacks:0,submittedCallbacks:0,xrCallbacks:0,pendingFenceSkippedCallbacks:0,contextLostSkippedCallbacks:0,pendingFenceResumptions:0,pendingFenceObservedSpanMs:0,longestPendingFenceObservedSpanMs:0,currentPendingFenceObservedSpanMs:0};
 observations.set(candidate,observed);
 const loopBinding:{probe?:ManualLoopProbe}={};loopBindings.set(candidate,loopBinding);
 let lastPendingTimestamp:number|undefined;
 const observePending=(now:number)=>{
  if(lastPendingTimestamp!==undefined){const elapsed=Math.max(0,now-lastPendingTimestamp);observed.pendingFenceObservedSpanMs+=elapsed;observed.currentPendingFenceObservedSpanMs+=elapsed;observed.longestPendingFenceObservedSpanMs=Math.max(observed.longestPendingFenceObservedSpanMs,observed.currentPendingFenceObservedSpanMs);}
  lastPendingTimestamp=now;
 };
 const endPending=(now?:number)=>{if(lastPendingTimestamp!==undefined&&now!==undefined)observePending(now);lastPendingTimestamp=undefined;observed.currentPendingFenceObservedSpanMs=0;};
 // A suspended tab can lose and restore WebGL between animation callbacks.
 // Once the context changes, a sync from the old context cannot be polled.
 const resetContext=()=>{gate?.forgetLostContext();endPending();};
 renderer.domElement?.addEventListener('webglcontextlost',resetContext);
 renderer.domElement?.addEventListener('webglcontextrestored',resetContext);
 const host=options.earlyWindow;
 const xr=renderer.xr;
 const handoff=mode==='browser'&&options.desktopXRHandoff&&host?.navigator.xr&&!xr.isPresenting&&
  typeof xr.setAnimationLoop==='function'&&typeof xr.addEventListener==='function'&&
  typeof xr.removeEventListener==='function'&&typeof xr.getSession==='function'&&xr.getSession()===null
  ?{xr,stopNative:()=>originalSet.call(renderer,null)}:undefined;
 const early=mode==='browser'&&host&&(!host.navigator.xr||handoff)&&!xr.isPresenting&&
  typeof host.requestAnimationFrame==='function'&&typeof host.cancelAnimationFrame==='function'
  ?reserveBrowserFrames(host,handoff):undefined;
 let stopped=false,loopActive=false;
 const set:Renderer['setAnimationLoop']=value=>{
  if(stopped)return;
  // Three's window callback supplies only the timestamp. Only WebXR
  // supplies the second argument required in the renderer's XR typings.
  const callback=value as ((now:number,frame?:XRFrame)=>void)|null;
  loopActive=callback!==null;
  if(!callback){early?.stop();gate?.clear();endPending();originalSet.call(renderer,null);return;}
  const dispatch=(now:number,frame?:XRFrame)=>{
   if(stopped||!loopActive)return;
   observed.animationCallbacks++;
   const probe=loopBinding.probe,loop=observeLoop(probe,value=>value.beginCallback(observed.animationCallbacks,now));
   let outcome:LoopOutcome='error';
   try{
    if(renderer.xr.isPresenting){
     gate?.clear();endPending(now);observed.xrCallbacks++;observed.executedCallbacks++;
     const body=observeLoop(probe,value=>value.beginScope(loop,'callbackBodyCpuMs'));
     try{callback(now,frame);}finally{observeLoop(probe,value=>value.endScope(body));}
     outcome='xr';return;
    }
    const readyTiming=observeLoop(probe,value=>value.beginScope(loop,'gateReadyCpuMs'));let ready:boolean;
    // Preserve the original pre-body loss guard even when the browser owns pacing.
    // Skipping a lost context never rewrites the game's clock or profile eligibility.
    try{ready=gate?gate.ready():!gl.isContextLost();}finally{observeLoop(probe,value=>value.endScope(readyTiming));}
    if(!ready){
     if(gate?.pending){observed.pendingFenceSkippedCallbacks++;observePending(now);outcome='pending-fence';}
     else{observed.contextLostSkippedCallbacks++;endPending(now);outcome='context-lost';}
     return;
    }
    if(lastPendingTimestamp!==undefined)observed.pendingFenceResumptions++;
    endPending(now);observed.executedCallbacks++;
    const before=renderer.info.render.frame;let didRender:boolean|undefined;
    // Preserve the real timestamp and run the entire callback exactly once.
    // A fence after this callback covers BOTH co-op views, not only the first.
    const body=observeLoop(probe,value=>value.beginScope(loop,'callbackBodyCpuMs'));
    try{try{callback(now,frame);}finally{observeLoop(probe,value=>value.endScope(body));}}
    finally{if(!stopped&&loopActive&&!renderer.xr.isPresenting&&(didRender=renderer.info.render.frame!==before)){
     observed.renderedCallbacks++;
     if(gate){
      const submittedTiming=observeLoop(probe,value=>value.beginScope(loop,'gateSubmittedCpuMs'));
      try{if(gate.submitted(probe,loop))observed.submittedCallbacks++;}
      finally{observeLoop(probe,value=>value.endScope(submittedTiming));}
     }
    }}
    outcome=didRender===false?'no-draw':'executed';
   }finally{observeLoop(probe,value=>value.finishCallback(loop,outcome));}
  };
  if(early)early.start(dispatch);
  else originalSet.call(renderer,dispatch);
 };
 const cleanup=()=>{
  if(stopped)return;stopped=true;loopActive=false;early?.dispose();gate?.clear();endPending();observed.installed=false;installed.delete(candidate);
  renderer.domElement?.removeEventListener('webglcontextlost',resetContext);
  renderer.domElement?.removeEventListener('webglcontextrestored',resetContext);
  observeLoop(loopBinding.probe,value=>value.cancelCallback());loopBinding.probe=undefined;loopBindings.delete(candidate);
  if(renderer.setAnimationLoop===set)renderer.setAnimationLoop=originalSet;
  if(renderer.dispose===dispose)renderer.dispose=originalDispose;
 };
 const dispose:Renderer['dispose']=()=>{cleanup();originalDispose.call(renderer);};
 renderer.setAnimationLoop=set;renderer.dispose=dispose;installed.set(candidate,cleanup);return cleanup;
}
