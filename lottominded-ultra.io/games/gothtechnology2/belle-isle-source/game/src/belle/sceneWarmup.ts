import {Color,DynamicDrawUsage,Group,type Camera,type DirectionalLight,type InstancedMesh,type Object3D,type Scene,type WebGLRenderer} from 'three';

import {captureStartupContext,checkStartupAbort,checkStartupContext,isStartupContextError,StartupContextError,startupPool,waitForStartupContext,warmObjectTextures,yieldStartupTask,type StartupContextStamp,type StartupContextWaitOptions} from './startupWork.ts';

type Compiler=Pick<WebGLRenderer,'compileAsync'> & Partial<Pick<WebGLRenderer,'compile'|'getContext'|'info'|'initTexture'|'shadowMap'|'domElement'>>;
type Pending={promise:Promise<void>;signal?:AbortSignal;cancel:AbortController};
type WarmupContext=StartupContextStamp&{requests:Set<AbortController>};
const white=new Color(0xffffff);

type CompileLight=Object3D&{isLight?:boolean;isLightProbe?:boolean;isDirectionalLight?:boolean;isPointLight?:boolean;isSpotLight?:boolean;isRectAreaLight?:boolean;isHemisphereLight?:boolean;map?:unknown};
/** Three's program keys depend on visible, camera-layer-matched light counts,
 * including lights whose intensity is zero. Directional shadows are canonical
 * here because prepare() submits both variable policies, then restores them. */
function lightingKey(scene:Scene,camera:Camera,model:Object3D|undefined,mapped:boolean,shadowType:unknown){
 const counts={directional:0,fixedDirectional:0,variableDirectional:0,point:0,pointShadow:0,spot:0,spotShadow:0,spotMap:0,spotShadowMap:0,rectArea:0,hemisphere:0,probe:0};
 const visible=model?.visible;
 try{
  if(model)model.visible=true;
  scene.traverseVisible(object=>{
   const light=object as CompileLight;
   if(!light.isLight||!light.layers.test(camera.layers))return;
   if(light.isDirectionalLight){
    counts.directional++;
    if(mapped){if(light.userData.fixedShadowLayout)counts.fixedDirectional++;else counts.variableDirectional++;}
   }else if(light.isPointLight){counts.point++;if(light.castShadow)counts.pointShadow++;}
   else if(light.isSpotLight){
    counts.spot++;if(light.castShadow)counts.spotShadow++;
    if(light.map){counts.spotMap++;if(light.castShadow)counts.spotShadowMap++;}
   }else if(light.isRectAreaLight)counts.rectArea++;
   else if(light.isHemisphereLight)counts.hemisphere++;
   else if(light.isLightProbe)counts.probe++;
  });
 }finally{if(model)model.visible=visible!;}
 return JSON.stringify([camera.layers.mask,mapped,shadowType,counts]);
}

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
  return IslandWarmupRoot.split(drawables);
 }
 /** A lighted model previously used compile(scene), whose material traversal
  * includes hidden and other-layer drawables. Preserve that exact coverage
  * while bounding each submission; targetScene still supplies the live lights. */
 static allMaterials(scene:Scene){
  const drawables:Object3D[]=[];
  scene.traverse(object=>{
   const drawable=object as Object3D&{isMesh?:boolean;isPoints?:boolean;isLine?:boolean;isSprite?:boolean};
   if(drawable.isMesh||drawable.isPoints||drawable.isLine||drawable.isSprite)drawables.push(object);
  });
  return IslandWarmupRoot.split(drawables);
 }
 private static split(drawables:Object3D[]){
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
 setShadows:(enabled:boolean)=>void,signal:AbortSignal,onStage:(stage:string)=>void,onNewLink:()=>void,verifyContext:()=>void,verifyLighting:()=>void,model?:Object3D){
 const check=()=>{checkStartupAbort(signal);verifyContext();};
 check();
 const gl=renderer.getContext?.(),extension=gl?.getExtension?.('KHR_parallel_shader_compile');
 if(!gl||!renderer.compile||!renderer.info?.programs)return false;
 const existing=new Set(renderer.info.programs.map(entry=>entry.program));
 const pending=new Map<WebGLProgram,(typeof renderer.info.programs)[number]>();
 for(const enabled of policies){
  check();setShadows(enabled);
  for(const [i,root] of roots.entries()){
   if(i)await yieldStartupTask();
   check();verifyLighting();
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
   // Without KHR, LINK_STATUS can block. Keep that query in this cancellable,
   // generation-checked owner: Three compileAsync otherwise schedules a timer
   // that can read an empty material cache after restoration. One synchronous
   // query cannot be preempted; the existing deadline still rejects overruns.
   if(extension){const complete=gl.getProgramParameter(handle,extension.COMPLETION_STATUS_KHR);check();if(!complete)break;}
   const linked=gl.getProgramParameter(handle,gl.LINK_STATUS);check();
   if(!linked){const detail=gl.getProgramInfoLog(handle);check();throw Error('Island shader link failed: '+detail);}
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
export class SceneWarmup {
 private context?:WarmupContext;
 private completed=new Set<string>();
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
  const stamp=captureStartupContext(this.renderer);
  checkStartupContext(this.renderer,stamp,'shader preparation');
  this.renderer.compile(this.scene,this.camera,this.scene);
  checkStartupContext(this.renderer,stamp,'shader preparation');gl.flush();
 }
 prepare(model?:Object3D,signal?:AbortSignal){
  if(signal?.aborted)return Promise.reject(cancelled(signal));
  const stamp=captureStartupContext(this.renderer),{canvas,epoch,generation}=stamp;
  const changed=()=>new StartupContextError('changed','shader preparation');
  if(this.context&&(this.context.canvas!==canvas||this.context.epoch!==epoch||this.context.generation!==generation||(canvas&&this.context.context!==stamp.context)))this.invalidateContext(this.context,changed());
  const context=this.context??(this.context={...stamp,requests:new Set()});
  const verifyContext=()=>{
   try{if(this.context!==context)throw changed();checkStartupContext(this.renderer,context,'shader preparation');}
   catch(error){this.invalidateContext(context,error instanceof Error?error:changed());throw error;}
  };
  // Even a completed preparation must not certify a lost or replaced context.
  try{verifyContext();}catch(error){return Promise.reject(error);}
  const mappedShadows=this.renderer.shadowMap?.enabled!==false;
  const getLighting=()=>lightingKey(this.scene,this.camera,model,this.renderer.shadowMap?.enabled!==false,this.renderer.shadowMap?.type);
  const lighting=getLighting(),key=(model?.uuid??'island')+'-'+lighting;
  const verifyLighting=()=>{if(getLighting()!==lighting)throw Error('Scene lighting changed during graphics preparation. Please try starting again.');};
  if(this.completed.has(key))return Promise.resolve();
  const existing=this.pending.get(key);if(existing&&existing.signal===signal&&!existing.cancel.signal.aborted)return existing.promise;
  const cancel=new AbortController(),abort=()=>cancel.abort(signal?.reason);
  signal?.addEventListener('abort',abort,{once:true});
  context.requests.add(cancel);
  const unsubscribe=epoch?.subscribe(()=>this.invalidateContext(context,changed()));
  const task=this.tail.then(async()=>{
   if(cancel.signal.aborted)throw cancelled(cancel.signal);
   verifyContext();verifyLighting();
   if(this.completed.has(key))return;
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
   const compileRoots=!model?IslandWarmupRoot.batches(this.scene,this.camera):addsLights?IslandWarmupRoot.allMaterials(this.scene):[model];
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
     policies,setShadows,cancel.signal,message=>{checkDeadline();stage=message;},onNewLink,verifyContext,verifyLighting,model),cancel.signal);
    verifyContext();
    for(const enabled of islandReady?[]:policies){
     if(cancel.signal.aborted)throw cancelled(cancel.signal);
     verifyContext();setShadows(enabled);
     // Keep the compiler supplied while earlier programs link. Drain all work
     // for this light topology before changing the directional shadow policy.
     const submit=async(root:Object3D,i:number)=>{
      if(i>0)await readyOrCancelled(yieldStartupTask(),cancel.signal);
      if(cancel.signal.aborted)throw cancelled(cancel.signal);
      verifyContext();verifyLighting();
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
    checkDeadline();verifyLighting();
    this.completed.add(key);
   }finally{
    clearTimeout(timeout);
    if(model)model.visible=visible!;
    for(const state of shadows)state.light.castShadow=state.enabled;
    this.busy(false);
   }
  }).finally(()=>{signal?.removeEventListener('abort',abort);unsubscribe?.();context.requests.delete(cancel);});
  const entry={promise:task,signal,cancel};this.pending.set(key,entry);
  this.tail=task.catch(()=>{});
  const remove=()=>{if(this.pending.get(key)===entry)this.pending.delete(key);};void task.then(remove,remove);
  return task;
 }
}

// Replay only the initial, idempotent resource preparation. Callers must not
// pass boot/createWorld, which create listeners and gameplay state.
export async function retryStartupWarmup(error:unknown,renderer:Pick<WebGLRenderer,'getContext'|'domElement'>,prepare:()=>Promise<void>,status:(message:string)=>void,options:StartupContextWaitOptions={}){
 if(!isStartupContextError(error))throw error;
 checkStartupAbort(options.signal);
 status('Waiting for graphics to return');
 await waitForStartupContext(renderer,options);
 const stamp=captureStartupContext(renderer);
 checkStartupAbort(options.signal);checkStartupContext(renderer,stamp,'shader preparation');
 status('Warming up island lighting');
 await prepare();
 checkStartupAbort(options.signal);checkStartupContext(renderer,stamp,'shader preparation');
}
