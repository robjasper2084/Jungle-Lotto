import {Color,DynamicDrawUsage,Group,type Camera,type DirectionalLight,type InstancedMesh,type Object3D,type Scene,type WebGLRenderer} from 'three';

import {checkStartupAbort,startupPool,warmObjectTextures,yieldStartupTask} from './startupWork.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';
import {verifyWarmDrawPrograms,reflectLinkedWarmProgram,type StationPrograms,assertWarmProgramIdentity,hasVerifiedWarmProgram,rememberVerifiedWarmProgram,type LandmarkProgram} from './landmarkPrograms.ts';

type Compiler=Pick<WebGLRenderer,'compileAsync'> & Partial<Pick<WebGLRenderer,'debug'|'compile'|'getContext'|'info'|'initTexture'|'shadowMap'|'domElement'>>;
type Pending={promise:Promise<void>;signal?:AbortSignal;cancel:AbortController};
const white=new Color(0xffffff);

// Three selects the shader variant from the presence of instanceColor. A pool
// can be empty at spawn and receive its first colored instance well into a ride.
export function prepareColoredDetailPool(mesh:InstancedMesh){
 if(!mesh.instanceMatrix.count)return;
 mesh.setColorAt(0,white);
 mesh.instanceColor!.setUsage(DynamicDrawUsage);
}

/** Compile visible drawables and distance-selected pools against the live lights.
 * Hidden vehicles are prepared separately when the player selects them. */
class IslandWarmupRoot extends Group {
 private drawables:Object3D[];
 constructor(drawables:Object3D[]){super();this.drawables=drawables;}
 static batches(scene:Scene,camera:Camera,queued?:readonly Object3D[]){
  const drawables:Object3D[]=[];
  function collect(object:Object3D){
   if(!object.visible&&!object.userData.warmIslandShaders){
    const pool=object as InstancedMesh;
    if(!pool.isInstancedMesh||pool.count!==0||pool.instanceMatrix.count===0)return;
   }
   if('material' in object && object.layers.test(camera.layers))drawables.push(object);
   for(const child of object.children)collect(child);
  }
  collect(scene);
  // The initial inventory also contains hidden and out-of-layer meshes.
  // A mesh can disappear between the initial traversal and actor fitting.
  // Keep each such input even when it isn't part of the visible set now.
  if(queued){
   const seen=new Set(drawables);
   for(const object of queued)if(!seen.has(object)){
    drawables.push(object);seen.add(object);
   }
  }
  const batches:IslandWarmupRoot[]=[];
  for(let i=0;i<Math.max(1,drawables.length);i+=64)batches.push(new IslandWarmupRoot(drawables.slice(i,i+64)));
  return batches;
 }
 override traverse(callback:(object:Object3D)=>void){for(const object of this.drawables)callback(object);}
}
// Three walks the entire visible target scene for lights on every compile.
// During the joined tablet pass, reuse that scan across up to four adjacent
// groups while the material cache stays hot. Stop as soon as one group
// submits new programs, so the existing link queue retains its bounds.
class TabletWarmupSlice extends Group {
 private roots:Object3D[];
 private first:number;
 private canContinue:()=>boolean;
 end:number;
 constructor(roots:Object3D[],first:number,canContinue:()=>boolean){
  super();this.roots=roots;this.first=first;this.end=first+1;this.canContinue=canContinue;
 }
 override traverse(callback:(object:Object3D)=>void){
  this.roots[this.first].traverse(callback);
  const limit=Math.min(this.roots.length,this.first+4);
  while(this.end<limit&&this.canContinue())this.roots[this.end++].traverse(callback);
 }
}
// Avoid putting the entire island's cold shader queue into one WebKit task.
// Preserve submission order and keep the live scene as the sole light source.
// WebKit translates GLSL in its GPU process. A task yield alone does not
// drain that queue. Apply backpressure only to newly submitted handles.
// This is scheduling only: the full link/identity/reflection sweep still runs.
function tabletCompileQueue(gl:WebGLRenderingContext|WebGL2RenderingContext,check:()=>void,station?:{epoch:AbortSignal;renderer:Compiler;submitted:StationPrograms}){
 const parallel=gl.getExtension('KHR_parallel_shader_compile');
 const pending=new Set<WebGLProgram>();
 const pipeline=station&&!!parallel;
 // Keep completed, newly submitted wrappers available while the final
 // station links drain. No reflection is put ahead of another batch.
 const submitted=station?.submitted;
 const ready:WebGLProgram[]=[];
 let cursor=0;
 return async(programs:NonNullable<WebGLRenderer['info']['programs']>,start:number,flushed=false,final=false)=>{
  // Three appends new programs synchronously during compile. Take the start
  // index immediately before each compile, never across an asynchronous yield.
  for(let j=start;j<programs.length;j++){
   const entry=programs[j] as unknown as LandmarkProgram,handle=entry.program;
   if(!handle)continue;
   pending.add(handle);
   if(submitted&&pipeline&&typeof entry.getUniforms==='function')submitted.set(handle,{entry,reflect:entry.getUniforms});
  }
  // Keep the compiler working across consecutive 48-object groups while
  // the covered view is being prepared. Only the parallel station path
  // has this budget. Leave a small tail for the complete verification.
  const overlap=pipeline&&!final;
  const low=overlap?28:3;
  if(pending.size<(overlap?40:8))return;
  if(!flushed)gl.flush();
  let delay=4;
  while(pending.size>low){
   check();
   const waiting=pending.size;
   let misses=0;
   for(const handle of pending){
    if(parallel){
     if(!gl.getProgramParameter(handle,parallel.COMPLETION_STATUS_KHR)){
      if(pipeline){
       pending.delete(handle);pending.add(handle);
       if(++misses===8)break;
      }
      continue;
     }
    }else if(!gl.getProgramParameter(handle,gl.LINK_STATUS)){
     check();
     throw Error('Island shader link failed: '+gl.getProgramInfoLog(handle));
    }
    pending.delete(handle);
    if(pipeline&&submitted?.has(handle))ready.push(handle);
    if(pending.size<=low)break;
   }
   check();
   if(pending.size>low){
    // Each WebKit status query crosses into the GPU process. Back off only
    // while the entire queue is unchanged. Keep checking the original timer.
    if(pending.size<waiting)delay=4;
    // Spend only the existing poll wait (one 8 ms slice at most) on
    // already-complete handles. The final inventory still checks every
    // wrapper, including changed handles and any unprocessed tail.
    let remaining=delay;
    if(final&&station&&parallel&&cursor<ready.length){
     const startWait=performance.now(),stop=startWait+Math.min(8,delay);
     while(cursor<ready.length&&performance.now()<stop){
      const handle=ready[cursor++],{entry,reflect}=station.submitted.get(handle)!;
      const current=()=>{check();assertWarmProgramIdentity(entry,handle,reflect);};
      current();
      if(hasVerifiedWarmProgram(station.epoch,entry,handle))continue;
      const linked=gl.getProgramParameter(handle,gl.LINK_STATUS);
      current();
      if(!linked)throw Error('Landmark shader failed to link');
      reflectLinkedWarmProgram(station.renderer,entry,reflect,true);current();
      rememberVerifiedWarmProgram(station.epoch,entry,handle,reflect);
     }
     remaining=Math.max(1,Math.ceil(startWait+delay-performance.now()));
    }
    await new Promise(resolve=>setTimeout(resolve,remaining));
    if(pending.size===waiting)delay=Math.min(24,delay*2);
   }
  }
 };
}
type TabletPrime={epoch:AbortSignal;handles:Set<unknown>;prefetch?:()=>void};
async function submitTabletBatches(renderer:Compiler,meshes:Object3D[],camera:Camera,scene:Scene,prime?:TabletPrime,submitted?:StationPrograms){
 const epoch=preparationEpoch(renderer);
 const gl=renderer.getContext!(),parallel=prime&&gl.getExtension('KHR_parallel_shader_compile');
 const candidates=new Map<LandmarkProgram,WebGLProgram>();
 // Share a single bounded prefetch window across submission and the
 // fitting loop. Never block on a shader that is still compiling.
 const stopPrefetch=performance.now()+35_000;
 const throttle=renderer.info?.programs&&typeof gl.getProgramParameter==='function'?tabletCompileQueue(gl,()=>{
  assertPreparationEpoch(renderer,epoch);
  if(performance.now()>=stopPrefetch+10_000)throw Error('Graphics preparation took too long during tablet shader submission');
 },submitted?{epoch,renderer,submitted}:undefined):undefined;
 if(prime&&parallel)prime.prefetch=()=>{
  if(performance.now()>=stopPrefetch||epoch.aborted||!candidates.size)return;
  assertPreparationEpoch(renderer,epoch);
  const [entry,handle]=candidates.entries().next().value!;
  candidates.delete(entry);
  const reflect=entry.getUniforms;
  assertWarmProgramIdentity(entry,handle,reflect);
  if(!gl.getProgramParameter(handle,parallel.COMPLETION_STATUS_KHR)){
   candidates.set(entry,handle);
   return;
  }
  assertPreparationEpoch(renderer,epoch);
  if(!gl.getProgramParameter(handle,gl.LINK_STATUS))throw Error('Island shader link failed: '+gl.getProgramInfoLog(handle));
  assertPreparationEpoch(renderer,epoch);
  assertWarmProgramIdentity(entry,handle,reflect);
  reflect.call(entry);
  assertPreparationEpoch(renderer,epoch);
  assertWarmProgramIdentity(entry,handle,reflect);
 };
 for(let i=0;i<meshes.length;i+=48){
  if(i)await yieldStartupTask();
  assertPreparationEpoch(renderer,epoch);
  // Only credit links submitted by this batch. Other work can run during a yield.
  const before=prime&&new Set(renderer.info?.programs?.map(p=>p.program));
  const start=renderer.info?.programs?.length??0;
  renderer.compile!(new IslandWarmupRoot(meshes.slice(i,i+48)),camera,scene);
  if(prime&&before)for(const entry of renderer.info?.programs??[]){
   if(before.has(entry.program))continue;
   prime.handles.add(entry.program);
   const wrapper=entry as unknown as LandmarkProgram;
   if(wrapper.program&&typeof wrapper.getUniforms==='function')candidates.set(wrapper,wrapper.program);
  }
  gl.flush();
  const lastStationBatch=!prime&&i+48>=meshes.length;
  if(throttle&&renderer.info?.programs&&(renderer.info.programs.length>start||lastStationBatch))await throttle(renderer.info.programs,start,true,lastStationBatch);
  // Leave synchronous reflection for the rider-fit yields. Even a completed
  // program can need many IPC calls for its active uniforms. Do not put
  // those calls ahead of the next shader submission. prepare() still
  // checks every handle, link and reflection under its original deadlines.
 }
 assertPreparationEpoch(renderer,epoch);
}
/** Compile exactly these existing drawables with the lights of the staged view. */
export async function warmTrafficPrograms(renderer:WebGLRenderer,meshes:Object3D[],camera:Camera,scene:Scene,tablet=false){
 if(!meshes.length)return;
 if(tablet&&meshes.length>48){
  const epoch=preparationEpoch(renderer);
  const submitted:StationPrograms=new Map();
  await submitTabletBatches(renderer,meshes,camera,scene,undefined,submitted);
  await verifyWarmDrawPrograms(renderer,epoch,undefined,submitted);
  return;
 }
 const batch=new IslandWarmupRoot(meshes);
 batch.name='Bridge traffic shader preparation';
 renderer.compile(batch,camera,scene);
 await verifyWarmDrawPrograms(renderer);
}
const cancelled=(signal:AbortSignal)=>signal.reason instanceof Error?signal.reason:new DOMException('Ride preparation cancelled','AbortError');
/** Submit every required light topology before final verification. Keep each distinct GL
 * handle so a later submission cannot replace the material pointer we verify. */
async function prepareIslandPrograms(renderer:Compiler,roots:Object3D[],scene:Scene,camera:Camera,policies:boolean[],
 setShadows:(enabled:boolean)=>void,signal:AbortSignal,epoch:AbortSignal,onStage:(stage:string)=>void,onNewLink:()=>void,checkDeadline:()=>void,model?:Object3D,tablet=false,prime?:TabletPrime,checkSubmission:()=>void=checkDeadline,joinedIsland=false,parallelCapture=false){
 const gl=renderer.getContext?.(),extension=gl?.getExtension?.('KHR_parallel_shader_compile');
 if(!gl||!renderer.compile||!renderer.info?.programs||typeof gl.getProgramParameter!=='function'||typeof gl.isContextLost!=='function')return false;
 // Preserve strict link/reflection verification on WebKit too: lack of the
 // parallel extension is not proof of readiness. Synchronous calls remain
 // inside the original loading deadline; never substitute a shorter draw.
 const checkCurrent=()=>{checkDeadline();checkStartupAbort(signal);assertPreparationEpoch(renderer,epoch);if(gl.isContextLost())throw Error('WebGL context lost during island preparation');};
 checkCurrent();
 // The speculative prime only throttles submissions. For the real tablet
 // pass, finish each completed link as the queue drains, while the other
 // shaders continue compiling. A readiness poll alone never counts.
 const existing=new Set(renderer.info.programs.map(entry=>entry.program));
 // Tablet priming starts the same island build while rider assets load.
 // Its new GL handles are still pending until link and reflection succeed.
 if(prime?.epoch===epoch)for(const handle of prime.handles)existing.delete(handle);
 const inventory=new Map<LandmarkProgram,{handle:WebGLProgram;reflect:LandmarkProgram['getUniforms']}>();
 const newLinks=new Set<WebGLProgram>();
 const outstanding=new Set<LandmarkProgram>();
 const collect=(candidate:unknown)=>{
  const entry=candidate as Partial<LandmarkProgram>;
  if(!entry||!entry.program||typeof entry.getUniforms!=='function')throw Error('Invalid Three program wrapper in island shader inventory');
  const wrapper=entry as LandmarkProgram;
  const receipt=inventory.get(wrapper);
  if(receipt)assertWarmProgramIdentity(wrapper,receipt.handle,receipt.reflect);
  else inventory.set(wrapper,{handle:wrapper.program,reflect:wrapper.getUniforms});
  return wrapper;
 };
 // Use the same verifier during submission and the final inventory sweep.
 // Capture identity before polling. Neither a cached result nor a program
 // present at entry can extend the inactivity deadline.
 const readyForReflection=(entry:LandmarkProgram)=>{
  const {handle,reflect}=inventory.get(entry)!;
  checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);
  if(hasVerifiedWarmProgram(epoch,entry,handle))return true;
  if(extension){
   const complete=gl.getProgramParameter(handle,extension.COMPLETION_STATUS_KHR);
   checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);
   if(!complete)return false;
  }
  const linked=gl.getProgramParameter(handle,gl.LINK_STATUS);
  checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);
  if(!linked)throw Error('Island shader link failed: '+gl.getProgramInfoLog(handle));
  return true;
 };
 const verify=(entry:LandmarkProgram)=>{
  if(!readyForReflection(entry))return false;
  const {handle,reflect}=inventory.get(entry)!;
  if(hasVerifiedWarmProgram(epoch,entry,handle))return true;
  reflectLinkedWarmProgram(renderer,entry,reflect,!!(tablet&&extension&&(joinedIsland||parallelCapture)));
  checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);
  rememberVerifiedWarmProgram(epoch,entry,handle,reflect);
  if(!existing.has(handle)&&!newLinks.has(handle)){newLinks.add(handle);onNewLink();}
  return true;
 };
 // Link failure is fatal immediately. Move the many synchronous WebKit
 // uniform queries off the submission path when a burst of links finishes.
 // Neither a completed poll nor LINK_STATUS renews the inactivity budget.
 const deferred=new Set<LandmarkProgram>();
 const drainTablet=async(start:number)=>{
  const programs=renderer.info!.programs!;
  for(let i=start;i<programs.length;i++)outstanding.add(collect(programs[i]));
  // Keep the compiler supplied until the final inventory pass. Only
  // the full tablet world passes with parallel status queries can pipeline
  // this much work. A program stays in inventory after leaving the queue.
  const pipeline=!!extension&&(joinedIsland||parallelCapture);
  const high=pipeline?40:8,low=pipeline?28:3;
  if(outstanding.size<high)return;
  gl.flush();
  let reflected=false;
  // A slow first group is not proof the rest of the joined lighting
  // queue is blocked. Visit at most one rotation in short tasks before
  // sleeping. Keep the normal delay on subsequent no-progress polls.
  let unexamined=pipeline&&joinedIsland?outstanding.size:0;
  while(outstanding.size>low){
   let sliceStart=performance.now();
   // Check at most eight outstanding links per turn. Move incomplete
   // handles to the tail so the oldest one cannot starve its neighbours.
   let slots=pipeline?8:outstanding.size,progress=false;
   for(const entry of outstanding){
    if(slots--===0)break;
    if(unexamined)unexamined--;
    // Linear capture can finish ready wrappers while other links run.
    // Avoid paying for the same KHR/link status again on the final sweep.
    const defer=pipeline&&joinedIsland&&reflected;
    if(defer?readyForReflection(entry):verify(entry)){
     outstanding.delete(entry);progress=true;
     if(defer)deferred.add(entry);
     else reflected=true;
    }
    else if(pipeline){outstanding.delete(entry);outstanding.add(entry);}
    if(outstanding.size<=low)break;
    if(performance.now()-sliceStart>=8){
     await yieldStartupTask();checkCurrent();sliceStart=performance.now();
    }
   }
   if(outstanding.size>low){
    if(pipeline&&progress)await yieldStartupTask();
    else if(pipeline&&deferred.size){
     // Spend an otherwise idle turn on one reflection. Every entry stays
     // in the final sweep, including any whose status changed meanwhile.
     const entry=deferred.values().next().value!;
     deferred.delete(entry);verify(entry);
     await yieldStartupTask();
    }
    else if(unexamined)await yieldStartupTask();
    else await new Promise(resolve=>setTimeout(resolve,pipeline?12:4));
   }
   checkCurrent();
   if(pipeline)checkSubmission();
  }
 };
 for(const enabled of policies){
  setShadows(enabled);
  for(let i=0;i<roots.length;){
   if(i)await yieldStartupTask();
   checkCurrent();
   onStage('submitting island shader batch '+(i+1)+'/'+roots.length+(enabled?' with shadows':' without shadows'));
   const visible=model?.visible;
   if(model)model.visible=true;
   const start=renderer.info.programs.length;
   checkSubmission();
   const sliceEnd=performance.now()+8;
   const slice=joinedIsland&&extension?new TabletWarmupSlice(roots,i,()=>
    !signal.aborted&&!epoch.aborted&&renderer.info?.programs?.length===start&&performance.now()<sliceEnd):undefined;
   try{renderer.compile(slice??roots[i],camera,scene);}
   finally{if(model)model.visible=visible!;}
   i=slice?.end??i+1;
   checkCurrent();
   if(tablet&&renderer.info.programs.length>start)await drainTablet(start);
   checkSubmission();
  }
  // Include pre-existing, late and non-appended entries for every topology.
  for(const candidate of renderer.info.programs)collect(candidate);
  // Keep the required submission flush for each topology, even if earlier
  // programs were verified: compile may have submitted other driver work.
  gl.flush();await yieldStartupTask();checkCurrent();checkSubmission();
 }
 const pending=new Map(inventory);
 // A fully verified program should not consume one of the 16 WebKit poll
 // slots or incur another 10 ms sleep. Keep it in the final identity check.
 if(tablet)for(const [entry,{handle,reflect}] of pending){
  assertWarmProgramIdentity(entry,handle,reflect);
  if(hasVerifiedWarmProgram(epoch,entry,handle))pending.delete(entry);
 }
 const total=inventory.size;let lastReported=-1;
 while(pending.size){
  checkCurrent();
  if(pending.size!==lastReported){
   lastReported=pending.size;onStage('waiting for island shaders ('+(total-pending.size)+' of '+total+' programs verified)');
  }
  let sliceStart=performance.now();
  // A long-running WebKit link must not hide unrelated completed programs.
  // Rotate a bounded snapshot of the queue so one poll never spins on a
  // handle, and a driver without parallel compilation stays serial.
  let remaining=tablet&&extension?Math.min(16,pending.size):pending.size;
  for(const [entry,receipt] of pending){
   if(remaining--===0)break;
   if(!verify(entry)){
    if(!tablet)break;
    pending.delete(entry);pending.set(entry,receipt);
    if(performance.now()-sliceStart>=8)break;
    continue;
   }
   pending.delete(entry);
   if(performance.now()-sliceStart>=8){await yieldStartupTask();checkCurrent();sliceStart=performance.now();}
  }
  if(pending.size)await new Promise(resolve=>setTimeout(resolve,10));
 }
 checkCurrent();
 for(const [entry,{handle,reflect}] of inventory){
  assertWarmProgramIdentity(entry,handle,reflect);
  if(!hasVerifiedWarmProgram(epoch,entry,handle))throw Error('Island shader readiness changed before handoff');
 }
 return true;
}
function readyOrCancelled<T>(ready:Promise<T>,signal:AbortSignal){
 return new Promise<T>((resolve,reject)=>{
  const abort=()=>{signal.removeEventListener('abort',abort);reject(cancelled(signal));};
  if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  ready.then(value=>{signal.removeEventListener('abort',abort);resolve(value);},error=>{signal.removeEventListener('abort',abort);reject(error);});
 });
}
/** Warm both shadow policies and the actual bike light layout before handoff.
 * Temporary visibility is used only to collect programs; no preview is drawn.
 * Driver preparation is best effort: it is not a rendered-frame/GPU benchmark.
 */
export class SceneWarmup {
 private tablet=false;
 private prime?:TabletPrime;
 private queuedIsland?:Object3D[];
 private completed=new Set<string>();
 private epoch?:AbortSignal;
 private pending=new Map<string,Pending>();
 private tail:Promise<void>=Promise.resolve();
 private renderer:Compiler;private scene:Scene;private camera:Camera;private busy:(value:boolean)=>void;private paint:()=>Promise<void>;private timeoutMs:number;
 constructor(renderer:Compiler,scene:Scene,camera:Camera,busy:(value:boolean)=>void,paint:()=>Promise<void>=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))),timeoutMs=45_000){this.renderer=renderer;this.scene=scene;this.camera=camera;this.busy=busy;this.paint=paint;this.timeoutMs=timeoutMs;}
 /** Submit the mapped island's current programs while the rider assets load.
  * No light or model visibility is changed. prepare() still validates the
  * complete scene, including actors, both lighting states and textures. */
 primeIsland(tablet=false,joinIsland=false){
  if(tablet)this.tablet=true;
  const gl=this.renderer.getContext?.();
  if(!this.renderer.compile||!this.renderer.shadowMap?.enabled||!gl||gl.isContextLost()||!gl.getExtension('KHR_parallel_shader_compile'))return;
  if(tablet){
   const meshes:Object3D[]=[];
   this.scene.traverse(object=>{if('material' in object)meshes.push(object);});
   // On WebKit a second compile of this same island would run before
   // the required, link-checked pass. Retain all the initial inputs, then
   // submit their union with the fitted scene once per lighting policy.
   if(joinIsland&&this.renderer.info?.programs&&typeof gl.getProgramParameter==='function'){
    this.queuedIsland=meshes;
    return;
   }
   const prime:TabletPrime={epoch:preparationEpoch(this.renderer),handles:new Set()};
   this.prime=prime;
   return submitTabletBatches(this.renderer,meshes,this.camera,this.scene,prime);
  }
  this.renderer.compile(this.scene,this.camera,this.scene);
  gl.flush();
 }
 async yieldForRiderFit(){
  this.prime?.prefetch?.();
  await yieldStartupTask();
 }
 prepare(model?:Object3D,signal?:AbortSignal,deferEmpty?:ReadonlySet<Object3D>,submerged?:ReadonlySet<object>,tablet=this.tablet,pass?:'river-capture'){
  if(signal?.aborted)return Promise.reject(cancelled(signal));
  const epoch=preparationEpoch(this.renderer);
  if(epoch.aborted)return Promise.reject(epoch.reason);
  if(this.epoch!==epoch){this.completed.clear();this.epoch=epoch;}
  const mappedShadows=this.renderer.shadowMap?.enabled!==false;
  const key=(model?.uuid??'island')+(mappedShadows?'-mapped':'-contact');
  if(this.completed.has(key))return Promise.resolve();
  const existing=this.pending.get(key);if(existing&&existing.signal===signal&&!existing.cancel.signal.aborted)return existing.promise;
  const cancel=new AbortController(),abort=()=>cancel.abort(signal?.reason);
  signal?.addEventListener('abort',abort,{once:true});
  const gpuAbort=()=>cancel.abort(epoch.reason);
  epoch.addEventListener('abort',gpuAbort,{once:true});if(epoch.aborted)gpuAbort();
  const task=this.tail.then(async()=>{
   if(cancel.signal.aborted)throw cancelled(cancel.signal);
   if(this.completed.has(key))return;
   this.busy(true);
   const prime=model?undefined:this.prime;
   if(!model)this.prime=undefined;
   let stage='painting the preparation screen';
   const started=performance.now(),hardDeadline=started+Math.min(90_000,2*this.timeoutMs);
   let deadline=Math.min(started+this.timeoutMs,hardDeadline);
   const expire=()=>cancel.abort(new Error('Graphics preparation took too long while '+stage+'. Please try starting again.'));
   // Keep one timer. A sweep can verify hundreds of programs at once.
   const armTimer=(scheduled:number,delay:number):ReturnType<typeof setTimeout>=>setTimeout(()=>{
    const remaining=deadline-performance.now();
    if(scheduled===deadline||remaining<=0)expire();
    else timeout=armTimer(deadline,remaining);
   },Math.ceil(delay));
   let timeout=armTimer(deadline,deadline-started);
   const checkDeadline=()=>{
    const now=performance.now();
    // A synchronous driver call can outlast the timer that is waiting to run.
    if(now>=deadline)expire();
    if(cancel.signal.aborted)throw cancelled(cancel.signal);
    assertPreparationEpoch(this.renderer,epoch);
    return now;
   };
   const onNewLink=()=>{
    deadline=Math.min(checkDeadline()+this.timeoutMs,hardDeadline);
   };
   const visible=model?.visible;
   // Rider-only preparation must not recompile every island material. A model
   // with lights changes the scene light topology and still needs the full scene.
   let addsLights=false;model?.traverse?.(object=>{if((object as Object3D&{isLight?:boolean}).isLight)addsLights=true;});
   const queued=model?undefined:this.queuedIsland;
   const compileRoots=!model?IslandWarmupRoot.batches(this.scene,this.camera,queued):[!addsLights?model:this.scene];
   const shadows:{light:DirectionalLight;enabled:boolean}[]=[];
   this.scene.traverse(object=>{const light=object as DirectionalLight;if(light.isDirectionalLight)shadows.push({light,enabled:light.castShadow});});
   try{
    // Paint the existing Preparing label before shader submission begins.
    await readyOrCancelled(this.paint(),cancel.signal);
    checkDeadline();
    // Upload material textures under the loading lock, not in the first ridden frame.
    // A Guide trip can immediately expose a previously hidden island sector.
    // Upload its textures here while still compiling only the active shader set.
    stage='uploading scene textures';
    await readyOrCancelled(warmObjectTextures(this.renderer,model??this.scene,cancel.signal,model?undefined:deferEmpty,model?undefined:submerged),cancel.signal);
    checkDeadline();
    // Smooth has no shadow-map pass. A later prepare in a mapped mode
    // gets a distinct cache entry and still warms both lighting variants.
    const varyingShadow=shadows.some(({light})=>!light.userData.fixedShadowLayout);
    const policies=mappedShadows&&varyingShadow?[false,true]:[mappedShadows];
    const setShadows=(enabled:boolean)=>{for(const {light} of shadows)light.castShadow=light.userData.fixedShadowLayout?mappedShadows:enabled;};
    // The joined submission retains the original 45 s limit in addition
    // to the preparation inactivity and total deadlines. A failed attempt
    // retains the inventory for retry, and can never mark the island ready.
    const submissionEnd=queued?performance.now()+45_000:Infinity;
    const checkSubmission=()=>{
     checkDeadline();
     if(performance.now()>=submissionEnd)throw Error('Graphics preparation took too long during tablet shader submission');
    };
    const islandReady=await readyOrCancelled(prepareIslandPrograms(this.renderer,compileRoots,this.scene,this.camera,
     policies,setShadows,cancel.signal,epoch,message=>{checkDeadline();stage=message;},onNewLink,checkDeadline,model,tablet,prime,checkSubmission,!!queued,!model&&tablet&&pass==='river-capture'),cancel.signal);
    for(const enabled of islandReady?[]:policies){
     if(cancel.signal.aborted)throw cancelled(cancel.signal);
     setShadows(enabled);
     // Keep the compiler supplied while earlier programs link. Drain all work
     // for this light topology before changing the directional shadow policy.
     const submit=async(root:Object3D,i:number)=>{
      if(i>0)await readyOrCancelled(yieldStartupTask(),cancel.signal);
      if(cancel.signal.aborted)throw cancelled(cancel.signal);
      stage='compiling shader batch '+(i+1)+'/'+compileRoots.length+(enabled?' with shadows':' without shadows');
      let ready:Promise<unknown>;
      try{if(model)model.visible=true;ready=this.renderer.compileAsync(root,this.camera,this.scene);}
      finally{if(model)model.visible=visible!;}
      // No frames are drawn under the preparation lock. Submit queued GL work
      // before waiting for asynchronous shader completion on the driver.
      this.renderer.getContext?.().flush();
      await readyOrCancelled(ready,cancel.signal);
     };
     if(compileRoots.length===1)await submit(compileRoots[0],0);
     else await startupPool(compileRoots,4,submit,cancel.signal);
     // Preserve model uniform-cache warmup on drivers without the parallel
     // shader path; their first visible draw must not perform reflection work.
     if(model){
      let sliceStart=performance.now();
      for(const program of this.renderer.info?.programs??[]){
       checkDeadline();program.getUniforms();
       if(performance.now()-sliceStart>=8){
        await readyOrCancelled(yieldStartupTask(),cancel.signal);sliceStart=performance.now();
       }
      }
     }
     if(!shadows.length)break;
    }
    checkDeadline();
    if(queued===this.queuedIsland&&!model)this.queuedIsland=undefined;
    this.completed.add(key);
   }finally{
    clearTimeout(timeout);
    if(model)model.visible=visible!;
    for(const state of shadows)state.light.castShadow=state.enabled;
    this.busy(false);
   }
  }).finally(()=>{signal?.removeEventListener('abort',abort);epoch.removeEventListener('abort',gpuAbort);});
  const entry={promise:task,signal,cancel};this.pending.set(key,entry);
  this.tail=task.catch(()=>{});
  const remove=()=>{if(this.pending.get(key)===entry)this.pending.delete(key);};void task.then(remove,remove);
  return task;
 }
}
