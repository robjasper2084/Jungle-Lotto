import {Color,DynamicDrawUsage,Group,type Camera,type DirectionalLight,type Light,type InstancedMesh,type Object3D,type Scene,type WebGLRenderer} from 'three';

import {checkStartupAbort,startupPool,warmObjectTextures,yieldStartupTask} from './startupWork.ts';

type Compiler=Pick<WebGLRenderer,'compileAsync'> & Partial<Pick<WebGLRenderer,'compile'|'getContext'|'info'|'initTexture'|'shadowMap'|'domElement'>>;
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
 static batches(scene:Scene,camera:Camera){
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
  const batches:IslandWarmupRoot[]=[];
  for(let i=0;i<Math.max(1,drawables.length);i+=64)batches.push(new IslandWarmupRoot(drawables.slice(i,i+64)));
  return batches;
 }
 override traverse(callback:(object:Object3D)=>void){for(const object of this.drawables)callback(object);}
}
const cancelled=(signal:AbortSignal)=>signal.reason instanceof Error?signal.reason:new DOMException('Ride preparation cancelled','AbortError');
/** Submit every required light topology before polling. Keep each distinct GL
 * handle so a later submission cannot replace the material pointer we verify. */
async function prepareIslandPrograms(renderer:Compiler,roots:Object3D[],scene:Scene,camera:Camera,policies:boolean[],
 setShadows:(enabled:boolean)=>void,signal:AbortSignal,onStage:(stage:string)=>void,onNewLink:()=>void,checkDeadline:()=>void,model?:Object3D){
 const gl=renderer.getContext?.(),extension=gl?.getExtension?.('KHR_parallel_shader_compile');
 if(!gl||!renderer.compile||!renderer.info?.programs||typeof gl.getProgramParameter!=='function'||typeof gl.isContextLost!=='function')return false;
 // Without KHR_parallel_shader_compile, LINK_STATUS can block. Keep that
 // mandatory verification and Three's reflection inside the loading lock;
 // compileAsync's material readiness alone is not sufficient on WebKit.
 let invalidated=false;
 const invalidate=()=>{invalidated=true;};
 const canvas=renderer.domElement;
 canvas?.addEventListener('webglcontextlost',invalidate);
 canvas?.addEventListener('webglcontextrestored',invalidate);
 const checkCurrent=()=>{
  checkDeadline();checkStartupAbort(signal);
  if(invalidated||gl.isContextLost())throw Error('WebGL context lost during island preparation');
 };
 try{
 checkCurrent();
 const existing=new Set(renderer.info.programs.map(entry=>entry.program));
 const pending=new Map<WebGLProgram,(typeof renderer.info.programs)[number]>();
 for(const enabled of policies){
  setShadows(enabled);
  for(const [i,root] of roots.entries()){
   if(i)await yieldStartupTask();
   checkCurrent();
   onStage('submitting island shader batch '+(i+1)+'/'+roots.length+(enabled?' with shadows':' without shadows'));
   const visible=model?.visible;
   if(model)model.visible=true;
   try{renderer.compile(root,camera,scene);}
   finally{if(model)model.visible=visible!;}
   checkCurrent();
  }
  for(const entry of renderer.info.programs)pending.set(entry.program as WebGLProgram,entry);
  gl.flush();await yieldStartupTask();checkCurrent();
 }
 const total=pending.size;let lastReported=-1;
 while(pending.size){
  checkCurrent();
  if(pending.size!==lastReported){
   lastReported=pending.size;onStage('waiting for island shaders ('+(total-pending.size)+' of '+total+' programs verified)');
  }
  let sliceStart=performance.now();
  for(const [handle,entry] of pending){
   checkCurrent();
   if(extension&&!gl.getProgramParameter(handle,extension.COMPLETION_STATUS_KHR))break;
   const linked=gl.getProgramParameter(handle,gl.LINK_STATUS);
   checkCurrent();
   if(!linked)throw Error('Island shader link failed: '+gl.getProgramInfoLog(handle));
   // Prime Three's reflected uniforms and attributes before the first ride,
   // including programs reused from the preview and earlier light variants.
   entry.getUniforms();
   checkCurrent();
   if(!existing.has(handle))onNewLink();
   pending.delete(handle);
   if(performance.now()-sliceStart>=8){await yieldStartupTask();checkCurrent();sliceStart=performance.now();}
  }
  if(pending.size)await new Promise(resolve=>setTimeout(resolve,10));
 }
 checkCurrent();return true;
 }finally{
  canvas?.removeEventListener('webglcontextlost',invalidate);
  canvas?.removeEventListener('webglcontextrestored',invalidate);
 }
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
 private completed=new Map<string,string>();
 private contextRevision=0;
 private readonly invalidateContext=()=>{
  this.contextRevision++;
  this.completed.clear();
  for(const entry of this.pending.values())entry.cancel.abort(new Error('WebGL context lost during island preparation'));
 };
 private pending=new Map<string,Pending>();
 private tail:Promise<void>=Promise.resolve();
 private renderer:Compiler;private scene:Scene;private camera:Camera;private busy:(value:boolean)=>void;private paint:()=>Promise<void>;private timeoutMs:number;
 constructor(renderer:Compiler,scene:Scene,camera:Camera,busy:(value:boolean)=>void,paint:()=>Promise<void>=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))),timeoutMs=45_000){this.renderer=renderer;this.scene=scene;this.camera=camera;this.busy=busy;this.paint=paint;this.timeoutMs=timeoutMs;
  renderer.domElement?.addEventListener('webglcontextlost',this.invalidateContext);
  renderer.domElement?.addEventListener('webglcontextrestored',this.invalidateContext);
 }
 /** Only program-relevant topology is included, not moving lights or their
  * uniform-only intensity/color. Variable directional shadow states are
  * already explicitly prepared in both policies. Each model/policy retains
  * only its latest validated receipt, never a stale earlier light layout. */
 private preparationState(model?:Object3D){
  const mappedShadows=this.renderer.shadowMap?.enabled!==false;
  const counts=new Map<string,number>();
  let sawModel=false;
  const visit=(object:Object3D)=>{
   if(object===model)sawModel=true;
   if(!object.visible&&object!==model)return;
   const light=object as Light&{isDirectionalLight?:boolean;map?:unknown};
   if(light.isLight&&light.layers.test(this.camera.layers)){
    const shadow=light.isDirectionalLight?(light.userData.fixedShadowLayout?'fixed':'variable'):String(light.castShadow);
    const kind=light.type+':'+shadow+':'+String(!!light.map);
    counts.set(kind,(counts.get(kind)??0)+1);
   }
   for(const child of object.children)visit(child);
  };
  visit(this.scene);if(model&&!sawModel)visit(model);
  const cacheKey=(model?.uuid??'island')+(mappedShadows?'-mapped':'-contact');
  const receipt=JSON.stringify([this.contextRevision,this.camera.layers.mask,this.renderer.shadowMap?.type,
   this.scene.environment?.mapping??null,this.scene.fog?('isFogExp2' in this.scene.fog?'exp2':'linear'):null,
   [...counts].sort(([a],[b])=>a.localeCompare(b))]);
  return {cacheKey,receipt,mappedShadows};
 }
 /** Submit the mapped island's current programs while the rider assets load.
  * No light or model visibility is changed. prepare() still validates the
  * complete scene, including actors, both lighting states and textures. */
 primeIsland(){
  const gl=this.renderer.getContext?.();
  if(!this.renderer.compile||!this.renderer.shadowMap?.enabled||!gl||gl.isContextLost()||!gl.getExtension('KHR_parallel_shader_compile'))return;
  this.renderer.compile(this.scene,this.camera,this.scene);
  gl.flush();
 }
 prepare(model?:Object3D,signal?:AbortSignal){
  if(signal?.aborted)return Promise.reject(cancelled(signal));
  if(this.renderer.getContext?.()?.isContextLost?.())return Promise.reject(new Error('WebGL context lost during island preparation'));
  const requested=this.preparationState(model);
  const key=requested.cacheKey+'|'+requested.receipt;
  if(this.completed.get(requested.cacheKey)===requested.receipt)return Promise.resolve();
  const existing=this.pending.get(key);if(existing&&existing.signal===signal&&!existing.cancel.signal.aborted)return existing.promise;
  const cancel=new AbortController(),abort=()=>cancel.abort(signal?.reason);
  signal?.addEventListener('abort',abort,{once:true});
  const task=this.tail.then(async()=>{
   if(cancel.signal.aborted)throw cancelled(cancel.signal);
   if(this.renderer.getContext?.()?.isContextLost?.())throw Error('WebGL context lost during island preparation');
   const state=this.preparationState(model),mappedShadows=state.mappedShadows;
   if(this.completed.get(state.cacheKey)===state.receipt)return;
   this.busy(true);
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
    return now;
   };
   const onNewLink=()=>{
    deadline=Math.min(checkDeadline()+this.timeoutMs,hardDeadline);
   };
   const visible=model?.visible;
   // Rider-only preparation must not recompile every island material. A model
   // with lights changes the scene light topology and still needs the full scene.
   let addsLights=false;model?.traverse?.(object=>{if((object as Object3D&{isLight?:boolean}).isLight)addsLights=true;});
   const compileRoots=!model?IslandWarmupRoot.batches(this.scene,this.camera):[!addsLights?model:this.scene];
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
    await readyOrCancelled(warmObjectTextures(this.renderer,model??this.scene,cancel.signal),cancel.signal);
    checkDeadline();
    // Smooth has no shadow-map pass. A later prepare in a mapped mode
    // gets a distinct cache entry and still warms both lighting variants.
    const varyingShadow=shadows.some(({light})=>!light.userData.fixedShadowLayout);
    const policies=mappedShadows&&varyingShadow?[false,true]:[mappedShadows];
    const setShadows=(enabled:boolean)=>{for(const {light} of shadows)light.castShadow=light.userData.fixedShadowLayout?mappedShadows:enabled;};
    const islandReady=await readyOrCancelled(prepareIslandPrograms(this.renderer,compileRoots,this.scene,this.camera,
     policies,setShadows,cancel.signal,message=>{checkDeadline();stage=message;},onNewLink,checkDeadline,model),cancel.signal);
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
   }finally{
    clearTimeout(timeout);
    if(model)model.visible=visible!;
    for(const state of shadows)state.light.castShadow=state.enabled;
    this.busy(false);
   }
   if(cancel.signal.aborted)throw cancelled(cancel.signal);
   const verified=this.preparationState(model);
   if(verified.cacheKey!==state.cacheKey||verified.receipt!==state.receipt)throw Error('Lighting or context changed during shader preparation; retry');
   this.completed.set(state.cacheKey,state.receipt);
  }).finally(()=>{signal?.removeEventListener('abort',abort);});
  const entry={promise:task,signal,cancel};this.pending.set(key,entry);
  this.tail=task.catch(()=>{});
  const remove=()=>{if(this.pending.get(key)===entry)this.pending.delete(key);};void task.then(remove,remove);
  return task;
 }
}
