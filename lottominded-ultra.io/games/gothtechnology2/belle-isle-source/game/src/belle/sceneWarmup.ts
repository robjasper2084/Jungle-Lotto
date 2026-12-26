import {Color,DynamicDrawUsage,Group,Mesh,type Material,type Camera,type DirectionalLight,type InstancedMesh,type Object3D,type Scene,type WebGLRenderer} from 'three';

import {checkStartupAbort,startupPool,warmObjectTextures,yieldStartupTask} from './startupWork.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';
import {verifyWarmDrawPrograms,assertWarmProgramIdentity,hasVerifiedWarmProgram,rememberVerifiedWarmProgram,type LandmarkProgram} from './landmarkPrograms.ts';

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
// Avoid putting the entire island's cold shader queue into one WebKit task.
// Preserve submission order and keep the live scene as the sole light source.
// WebKit translates GLSL in its GPU process. A task yield alone does not
// drain that queue. Apply backpressure only to newly submitted handles.
// This is scheduling only: the full link/identity/reflection sweep still runs.
function tabletCompileQueue(gl:WebGLRenderingContext|WebGL2RenderingContext,check:()=>void){
 const parallel=gl.getExtension('KHR_parallel_shader_compile');
 const pending=new Set<WebGLProgram>();
 return async(programs:NonNullable<WebGLRenderer['info']['programs']>,start:number,flushed=false)=>{
  // Three appends new programs synchronously during compile. Take the start
  // index immediately before each compile, never across an asynchronous yield.
  for(let j=start;j<programs.length;j++){
   const handle=(programs[j] as unknown as LandmarkProgram).program;
   if(handle)pending.add(handle);
  }
  if(pending.size<8)return;
  if(!flushed)gl.flush();
  while(pending.size>3){
   check();
   for(const handle of pending){
    if(parallel){
     if(!gl.getProgramParameter(handle,parallel.COMPLETION_STATUS_KHR))continue;
    }else if(!gl.getProgramParameter(handle,gl.LINK_STATUS)){
     check();
     throw Error('Island shader link failed: '+gl.getProgramInfoLog(handle));
    }
    pending.delete(handle);
    if(pending.size<=3)break;
   }
   check();
   if(pending.size>3)await new Promise(resolve=>setTimeout(resolve,4));
  }
 };
}
type TabletPrime={epoch:AbortSignal;handles:Set<unknown>;prefetch?:()=>void};
async function submitTabletBatches(renderer:Compiler,meshes:Object3D[],camera:Camera,scene:Scene,prime?:TabletPrime){
 const epoch=preparationEpoch(renderer);
 const gl=renderer.getContext!(),parallel=prime&&gl.getExtension('KHR_parallel_shader_compile');
 const candidates=new Map<LandmarkProgram,WebGLProgram>();
 // Share a single bounded prefetch window across submission and the
 // fitting loop. Never block on a shader that is still compiling.
 const stopPrefetch=performance.now()+35_000;
 const throttle=renderer.info?.programs&&typeof gl.getProgramParameter==='function'?tabletCompileQueue(gl,()=>{
  assertPreparationEpoch(renderer,epoch);
  if(performance.now()>=stopPrefetch+10_000)throw Error('Graphics preparation took too long during tablet shader submission');
 }):undefined;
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
  if(throttle&&renderer.info?.programs&&renderer.info.programs.length>start)await throttle(renderer.info.programs,start,true);
  // WebKit reflects each active uniform through the GPU process. Fill Three's
  // lazy caches for one completed program per rider-loading batch. Never wait
  // for an unfinished link here or issue a verification receipt: prepare()
  // still checks the full inventory under the island/river deadlines.
  prime?.prefetch?.();
 }
 assertPreparationEpoch(renderer,epoch);
}
/** Compile exactly these existing drawables with the lights of the staged view. */
export async function warmTrafficPrograms(renderer:WebGLRenderer,meshes:Object3D[],camera:Camera,scene:Scene,tablet=false){
 if(!meshes.length)return;
 if(tablet&&meshes.length>48){
  const epoch=preparationEpoch(renderer);
  await submitTabletBatches(renderer,meshes,camera,scene);
  await verifyWarmDrawPrograms(renderer,epoch);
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
 setShadows:(enabled:boolean)=>void,signal:AbortSignal,epoch:AbortSignal,onStage:(stage:string)=>void,onNewLink:()=>void,checkDeadline:()=>void,model?:Object3D,tablet=false,prime?:TabletPrime){
 const gl=renderer.getContext?.(),extension=gl?.getExtension?.('KHR_parallel_shader_compile');
 if(!gl||!renderer.compile||!renderer.info?.programs||typeof gl.getProgramParameter!=='function'||typeof gl.isContextLost!=='function')return false;
 // Preserve strict link/reflection verification on WebKit too: lack of the
 // parallel extension is not proof of readiness. Synchronous calls remain
 // inside the original loading deadline; never substitute a shorter draw.
 const checkCurrent=()=>{checkDeadline();checkStartupAbort(signal);assertPreparationEpoch(renderer,epoch);if(gl.isContextLost())throw Error('WebGL context lost during island preparation');};
 checkCurrent();
 const throttle=tablet?tabletCompileQueue(gl,checkCurrent):undefined;
 const existing=new Set(renderer.info.programs.map(entry=>entry.program));
 // Tablet priming starts the same island build while rider assets load.
 // Its new GL handles are still pending until link and reflection succeed.
 if(prime?.epoch===epoch)for(const handle of prime.handles)existing.delete(handle);
 const inventory=new Map<LandmarkProgram,{handle:WebGLProgram;reflect:LandmarkProgram['getUniforms']}>();
 const newLinks=new Set<WebGLProgram>();
 for(const enabled of policies){
  setShadows(enabled);
  for(const [i,root] of roots.entries()){
   if(i)await yieldStartupTask();
   checkCurrent();
   onStage('submitting island shader batch '+(i+1)+'/'+roots.length+(enabled?' with shadows':' without shadows'));
   const visible=model?.visible;
   if(model)model.visible=true;
   const start=renderer.info.programs.length;
   try{renderer.compile(root,camera,scene);}
   finally{if(model)model.visible=visible!;}
   checkCurrent();
   if(throttle&&renderer.info.programs.length>start)await throttle(renderer.info.programs,start);
  }
  for(const candidate of renderer.info.programs){
   // Three's public declarations do not describe the native wrapper's
   // linked handle. Validate the actual runtime shape before narrowing.
   const entry=candidate as unknown as Partial<LandmarkProgram>;
   if(!entry||!entry.program||typeof entry.getUniforms!=='function')throw Error('Invalid Three program wrapper in island shader inventory');
   const wrapper=entry as LandmarkProgram;
   const receipt=inventory.get(wrapper);
   if(receipt)assertWarmProgramIdentity(wrapper,receipt.handle,receipt.reflect);
   else inventory.set(wrapper,{handle:wrapper.program,reflect:wrapper.getUniforms});
  }
  // Keep the required submission flush for each topology, even if earlier
  // programs were verified: compile may have submitted other driver work.
  gl.flush();await yieldStartupTask();checkCurrent();
 }
 const pending=new Map(inventory);
 const total=pending.size;let lastReported=-1;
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
   const {handle,reflect}=receipt;
   checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);
   // Reuse only the exact independently verified wrapper/handle in this GPU
   // epoch. Cached readiness does not renew the inactivity deadline.
   if(hasVerifiedWarmProgram(epoch,entry,handle)){pending.delete(entry);continue;}
   if(extension){
    const complete=gl.getProgramParameter(handle,extension.COMPLETION_STATUS_KHR);
    checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);
    if(!complete){
     if(!tablet)break;
     pending.delete(entry);pending.set(entry,receipt);
     if(performance.now()-sliceStart>=8)break;
     continue;
    }
   }
   const linked=gl.getProgramParameter(handle,gl.LINK_STATUS);
   checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);
   if(!linked)throw Error('Island shader link failed: '+gl.getProgramInfoLog(handle));
   // Three r185 initializes both uniform and attribute caches here.
   reflect.call(entry);checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);
   rememberVerifiedWarmProgram(epoch,entry,handle,reflect);
   if(!existing.has(handle)&&!newLinks.has(handle)){newLinks.add(handle);onNewLink();}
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
 private completed=new Set<string>();
 private epoch?:AbortSignal;
 private pending=new Map<string,Pending>();
 private tail:Promise<void>=Promise.resolve();
 private renderer:Compiler;private scene:Scene;private camera:Camera;private busy:(value:boolean)=>void;private paint:()=>Promise<void>;private timeoutMs:number;
 constructor(renderer:Compiler,scene:Scene,camera:Camera,busy:(value:boolean)=>void,paint:()=>Promise<void>=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))),timeoutMs=45_000){this.renderer=renderer;this.scene=scene;this.camera=camera;this.busy=busy;this.paint=paint;this.timeoutMs=timeoutMs;}
 /** Submit the mapped island's current programs while the rider assets load.
  * No light or model visibility is changed. prepare() still validates the
  * complete scene, including actors, both lighting states and textures. */
 primeIsland(tablet=false){
  if(tablet)this.tablet=true;
  const gl=this.renderer.getContext?.();
  if(!this.renderer.compile||!this.renderer.shadowMap?.enabled||!gl||gl.isContextLost()||!gl.getExtension('KHR_parallel_shader_compile'))return;
  if(tablet){
   const meshes:Object3D[]=[];
   // Repeated static meshes share a compiled program by material and
   // vertex layout. Deduplicate only the speculative submission. The later
   // verification and draw passes still visit every required object.
   const previous=new Map<Material,number>();
   this.scene.traverse(object=>{
    if(!('material' in object))return;
    if(object instanceof Mesh&&object.constructor===Mesh&&!Array.isArray(object.material)&&
       !Object.keys(object.geometry.morphAttributes).length){
     const {position,normal,tangent,color,uv}=object.geometry.attributes;
     const layout=Number(!!position)+2*Number(!!normal)+4*Number(!!tangent)+
      8*Number(color?.itemSize===4)+16*Number(!!uv)+32*Number(!!color);
     if(previous.get(object.material)===layout)return;
     previous.set(object.material,layout);
    }else{
     // Preserve ordering across arrays, skinning, instancing and morphs.
     const material=object.material as Material|Material[];
     if(Array.isArray(material))for(const m of material)previous.delete(m);
     else previous.delete(material);
    }
    meshes.push(object);
   });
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
 prepare(model?:Object3D,signal?:AbortSignal,deferEmpty?:ReadonlySet<Object3D>,submerged?:ReadonlySet<object>,tablet=this.tablet,uploads:'eager'|'covered-draws'='eager'){
  if(signal?.aborted)return Promise.reject(cancelled(signal));
  const epoch=preparationEpoch(this.renderer);
  if(epoch.aborted)return Promise.reject(epoch.reason);
  if(this.epoch!==epoch){this.completed.clear();this.epoch=epoch;}
  const mappedShadows=this.renderer.shadowMap?.enabled!==false;
  const drawUploads=tablet&&!model&&uploads==='covered-draws';
  const key=(model?.uuid??'island')+(mappedShadows?'-mapped':'-contact')+(drawUploads?'-draws':'');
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
   const compileRoots=!model?IslandWarmupRoot.batches(this.scene,this.camera):[!addsLights?model:this.scene];
   const shadows:{light:DirectionalLight;enabled:boolean}[]=[];
   this.scene.traverse(object=>{const light=object as DirectionalLight;if(light.isDirectionalLight)shadows.push({light,enabled:light.castShadow});});
   try{
    // Paint the existing Preparing label before shader submission begins.
    await readyOrCancelled(this.paint(),cancel.signal);
    checkDeadline();
    // Tablet Ultra land starts draw the actual bridge, landing and spawn views
    // under cover. Let Three upload the maps those passes use. A whole-scene
    // traversal also allocates every hidden sector, race and underwater map
    // while both sets of shader programs are linking. Keep all bindings intact.
    if(!drawUploads){
     stage='uploading scene textures';
     await readyOrCancelled(warmObjectTextures(this.renderer,model??this.scene,cancel.signal,model?undefined:deferEmpty,model?undefined:submerged),cancel.signal);
     checkDeadline();
    }
    // Smooth has no shadow-map pass. A later prepare in a mapped mode
    // gets a distinct cache entry and still warms both lighting variants.
    const varyingShadow=shadows.some(({light})=>!light.userData.fixedShadowLayout);
    const policies=mappedShadows&&varyingShadow?[false,true]:[mappedShadows];
    const setShadows=(enabled:boolean)=>{for(const {light} of shadows)light.castShadow=light.userData.fixedShadowLayout?mappedShadows:enabled;};
    const islandReady=await readyOrCancelled(prepareIslandPrograms(this.renderer,compileRoots,this.scene,this.camera,
     policies,setShadows,cancel.signal,epoch,message=>{checkDeadline();stage=message;},onNewLink,checkDeadline,model,tablet,prime),cancel.signal);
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
