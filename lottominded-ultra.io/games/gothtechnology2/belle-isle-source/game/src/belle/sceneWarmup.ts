import {Color,DynamicDrawUsage,Group,type Camera,type DirectionalLight,type InstancedMesh,type Object3D,type Scene,type WebGLRenderer} from 'three';

import {checkStartupAbort,startupContextEpoch,startupPool,warmObjectTextures,yieldStartupTask,type StartupContextEpoch} from './startupWork.ts';

type Compiler=Pick<WebGLRenderer,'compileAsync'> & Partial<Pick<WebGLRenderer,'compile'|'getContext'|'info'|'initTexture'|'shadowMap'|'domElement'>>;
type Pending={promise:Promise<void>;signal?:AbortSignal;cancel:AbortController;topology:string};
type WarmupContext={canvas:Compiler['domElement'];epoch:StartupContextEpoch|undefined;generation:number|undefined;requests:Set<AbortController>};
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
 setShadows:(enabled:boolean)=>void,signal:AbortSignal,onStage:(stage:string)=>void,onNewLink:()=>void,verifyContext:()=>void,model?:Object3D){
 const check=()=>{checkStartupAbort(signal);verifyContext();};
 check();
 const gl=renderer.getContext?.(),extension=gl?.getExtension?.('KHR_parallel_shader_compile');
 if(!gl||!extension||!renderer.compile||!renderer.info?.programs)return false;
 const existing=new Set(renderer.info.programs.map(entry=>entry.program));
 const pending=new Map<WebGLProgram,(typeof renderer.info.programs)[number]>();
 for(const enabled of policies){
  check();setShadows(enabled);
  for(const [i,root] of roots.entries()){
   if(i)await yieldStartupTask();
   check();
   onStage('submitting island shader batch '+(i+1)+'/'+roots.length+(enabled?' with shadows':' without shadows'));
   const visible=model?.visible;
   if(model)model.visible=true;
   try{renderer.compile(root,camera,scene);}
   finally{if(model)model.visible=visible!;}
   check();
  }
  for(const entry of renderer.info.programs)pending.set(entry.program as WebGLProgram,entry);
  check();gl.flush();check();await yieldStartupTask();
 }
 const total=pending.size;let lastReported=-1;
 while(pending.size){
  check();
  if(pending.size!==lastReported){
   lastReported=pending.size;onStage('waiting for island shaders ('+(total-pending.size)+' of '+total+' programs verified)');
  }
  let sliceStart=performance.now();
  for(const [handle,entry] of pending){
   check();
   const complete=gl.getProgramParameter(handle,extension.COMPLETION_STATUS_KHR);check();if(!complete)break;
   const linked=gl.getProgramParameter(handle,gl.LINK_STATUS);check();if(!linked)throw Error('Island shader link failed: '+gl.getProgramInfoLog(handle));
   if(!existing.has(handle))onNewLink();
   // Prime Three's reflected uniforms and attributes before the first ride.
   entry.getUniforms();check();
   pending.delete(handle);
   if(performance.now()-sliceStart>=8){await yieldStartupTask();check();sliceStart=performance.now();}
  }
  if(pending.size)await new Promise(resolve=>setTimeout(resolve,10));
 }
 check();return true;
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
/** Cache receipts are scoped to the light topology at the preparation
 * boundary, not a claim that every shader variant has already been drawn.
 * No per-frame traversal or changes to lighting are introduced. */
function preparationLightTopology(scene:Scene,camera:Camera){
 const lights:unknown[][]=[];
 scene.traverse(object=>{
  const light=object as DirectionalLight&{isLight?:boolean;map?:{uuid:string}|null};
  if(!light.isLight&&!light.isDirectionalLight)return;
  let visible=true;
  for(let node:Object3D|null=light;node;node=node.parent??null)if(node.visible===false)visible=false;
  lights.push([light.uuid,light.type,visible,light.layers?.mask,camera.layers?.mask,
   light.castShadow,!!light.userData?.fixedShadowLayout,light.map?.uuid??null,
   light.shadow?.mapSize?.x,light.shadow?.mapSize?.y]);
 });
 return JSON.stringify(lights);
}
export class SceneWarmup {
 private context?:WarmupContext;
 private completed=new Map<string,string>();
 private pending=new Map<string,Pending>();
 private tail:Promise<void>=Promise.resolve();
 private renderer:Compiler;private scene:Scene;private camera:Camera;private busy:(value:boolean)=>void;private paint:()=>Promise<void>;private timeoutMs:number;
 constructor(renderer:Compiler,scene:Scene,camera:Camera,busy:(value:boolean)=>void,paint:()=>Promise<void>=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))),timeoutMs=45_000){this.renderer=renderer;this.scene=scene;this.camera=camera;this.busy=busy;this.paint=paint;this.timeoutMs=timeoutMs;}
 /** Abort only the invalidated generation. Late work must not erase the next context's receipts. */
 private invalidateContext(context:WarmupContext,error:Error){
  if(this.context!==context)return;
  this.context=undefined;this.completed.clear();this.pending.clear();
  for(const request of context.requests)request.abort(error);
 }
 /** Submit the mapped island's current programs while the rider assets load.
  * No light or model visibility is changed. prepare() still validates the
  * complete scene, including actors, both lighting states and textures. */
 primeIsland(){
  const gl=this.renderer.getContext?.();
  if(!this.renderer.compile||!this.renderer.shadowMap?.enabled||!gl||gl.isContextLost()||!gl.getExtension('KHR_parallel_shader_compile'))return;
  const epoch=startupContextEpoch(this.renderer.domElement),generation=epoch?.generation;
  this.renderer.compile(this.scene,this.camera,this.scene);
  if(!gl.isContextLost()&&epoch?.generation===generation)gl.flush();
 }
 prepare(model?:Object3D,signal?:AbortSignal){
  if(signal?.aborted)return Promise.reject(cancelled(signal));
  const canvas=this.renderer.domElement,epoch=startupContextEpoch(canvas),generation=epoch?.generation;
  const changed=()=>Error('WebGL context changed during shader preparation');
  if(this.context&&(this.context.canvas!==canvas||this.context.epoch!==epoch||this.context.generation!==generation))this.invalidateContext(this.context,changed());
  const context=this.context??(this.context={canvas,epoch,generation,requests:new Set()});
  const verifyContext=()=>{
   if(this.context!==context||this.renderer.domElement!==canvas||epoch?.generation!==generation){const error=changed();this.invalidateContext(context,error);throw error;}
   if(this.renderer.getContext?.()?.isContextLost?.()){const error=Error('WebGL context lost during shader preparation');this.invalidateContext(context,error);throw error;}
  };
  // Even a completed preparation must not certify a lost or replaced context.
  try{verifyContext();}catch(error){return Promise.reject(error);}
  const mappedShadows=this.renderer.shadowMap?.enabled!==false;
  const key=(model?.uuid??'island')+(mappedShadows?'-mapped':'-contact');
  const topology=preparationLightTopology(this.scene,this.camera);
  if(!this.pending.size&&this.completed.get(key)===topology)return Promise.resolve();
  const existing=this.pending.get(key);if(existing&&existing.topology===topology&&existing.signal===signal&&!existing.cancel.signal.aborted)return existing.promise;
  const cancel=new AbortController(),abort=()=>cancel.abort(signal?.reason);
  signal?.addEventListener('abort',abort,{once:true});
  context.requests.add(cancel);
  const unsubscribe=epoch?.subscribe(()=>this.invalidateContext(context,changed()));
  const task=this.tail.then(async()=>{
   if(cancel.signal.aborted)throw cancelled(cancel.signal);
   verifyContext();
   if((this.renderer.shadowMap?.enabled!==false)!==mappedShadows)throw Error('Shadow policy changed before shader preparation');
   const startTopology=preparationLightTopology(this.scene,this.camera);
   if(this.completed.get(key)===startTopology)return;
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
    verifyContext();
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
     policies,setShadows,cancel.signal,message=>{checkDeadline();stage=message;},onNewLink,verifyContext,model),cancel.signal);
    verifyContext();
    for(const enabled of islandReady?[]:policies){
     if(cancel.signal.aborted)throw cancelled(cancel.signal);
     verifyContext();setShadows(enabled);
     // Keep the compiler supplied while earlier programs link. Drain all work
     // for this light topology before changing the directional shadow policy.
     const submit=async(root:Object3D,i:number)=>{
      if(i>0)await readyOrCancelled(yieldStartupTask(),cancel.signal);
      if(cancel.signal.aborted)throw cancelled(cancel.signal);
      verifyContext();
      stage='compiling shader batch '+(i+1)+'/'+compileRoots.length+(enabled?' with shadows':' without shadows');
      let ready:Promise<unknown>;
      try{if(model)model.visible=true;ready=this.renderer.compileAsync(root,this.camera,this.scene);}
      finally{if(model)model.visible=visible!;}
      // No frames are drawn under the preparation lock. Submit queued GL work
      // before waiting for asynchronous shader completion on the driver.
      try{verifyContext();this.renderer.getContext?.().flush();}
      catch(error){void ready.catch(()=>{});throw error;}
      await readyOrCancelled(ready,cancel.signal);verifyContext();
     };
     if(compileRoots.length===1)await submit(compileRoots[0],0);
     else await startupPool(compileRoots,4,submit,cancel.signal);
     // Preserve model uniform-cache warmup on drivers without the parallel
     // shader path; their first visible draw must not perform reflection work.
     if(model){
      let sliceStart=performance.now();
      for(const program of this.renderer.info?.programs??[]){
       checkDeadline();program.getUniforms();verifyContext();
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
   verifyContext();
   if((this.renderer.shadowMap?.enabled!==false)!==mappedShadows||preparationLightTopology(this.scene,this.camera)!==startTopology)
    throw Error('Light topology changed during shader preparation');
   this.completed.set(key,startTopology);
  }).finally(()=>{signal?.removeEventListener('abort',abort);unsubscribe?.();context.requests.delete(cancel);});
  const entry={promise:task,signal,cancel,topology};this.pending.set(key,entry);
  this.tail=task.catch(()=>{});
  const remove=()=>{if(this.pending.get(key)===entry)this.pending.delete(key);};void task.then(remove,remove);
  return task;
 }
}
