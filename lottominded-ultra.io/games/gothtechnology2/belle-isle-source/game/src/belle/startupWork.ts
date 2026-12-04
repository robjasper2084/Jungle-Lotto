import type {Object3D,Texture,WebGLRenderer} from 'three';

/** A real task boundary, not a resolved Promise: lets input and loading UI paint. */
export const yieldStartupTask=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
const abortError=(signal?:AbortSignal)=>signal?.reason??new DOMException('Preparation cancelled','AbortError');
export function checkStartupAbort(signal?:AbortSignal){if(signal?.aborted)throw abortError(signal);}

/** Bounded concurrent asset work. A failure stops new dispatch; issued work settles
 * before the caller owns cleanup, so late callbacks cannot publish partial state. */
export async function startupPool<T,R>(items:readonly T[],concurrency:number,work:(value:T,index:number)=>Promise<R>,signal?:AbortSignal):Promise<R[]>{
 if(!Number.isSafeInteger(concurrency)||concurrency<1||concurrency>8)throw Error('Invalid startup concurrency');
 checkStartupAbort(signal);let cursor=0,failed=false,failure:unknown;const results=new Array<R>(items.length);
 const worker=async()=>{while(!failed){checkStartupAbort(signal);const index=cursor++;if(index>=items.length)return;
  try{results[index]=await work(items[index],index);}catch(error){failed=true;failure=error;}
  if(!failed)await yieldStartupTask();
 }};
 const settled=await Promise.allSettled(Array.from({length:Math.min(concurrency,items.length)},worker));
 if(failed)throw failure;const rejected=settled.find(r=>r.status==='rejected');if(rejected?.status==='rejected')throw rejected.reason;
 checkStartupAbort(signal);return results;
}

/** Enforces a deadline without pretending underlying image decoding is cancellable.
 * Late successful resources are disposed instead of becoming an unowned texture. */
export function startupResource<T>(promise:Promise<T>,timeoutMs:number,label:string,release:(value:T)=>void,signal?:AbortSignal):Promise<T>{
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>120000)return Promise.reject(Error('Invalid startup deadline'));
 return new Promise<T>((resolve,reject)=>{
  let settled=false;let timer:ReturnType<typeof setTimeout>|undefined;
  const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);};
  const fail=(error:unknown)=>{if(settled)return;settled=true;cleanup();reject(error);};
  const onAbort=()=>fail(abortError(signal));
  timer=setTimeout(()=>fail(Error(label+' exceeded its preparation deadline')),timeoutMs);
  signal?.addEventListener('abort',onAbort,{once:true});if(signal?.aborted)onAbort();
  promise.then(value=>{if(settled){release(value);return;}settled=true;cleanup();resolve(value);},fail);
 });
}

export type StartupContextRenderer=Partial<Pick<WebGLRenderer,'domElement'|'getContext'>>;
export type StartupContextEpoch={readonly generation:number;subscribe:(listener:()=>void)=>()=>void};
export type StartupContextStamp={readonly canvas:StartupContextRenderer['domElement'];readonly context:ReturnType<WebGLRenderer['getContext']>|undefined;readonly epoch:StartupContextEpoch|undefined;readonly generation:number|undefined};
const contextEpochs=new WeakMap<object,StartupContextEpoch>();
export function startupContextEpoch(canvas:StartupContextRenderer['domElement']):StartupContextEpoch|undefined{
 if(!canvas)return;
 const existing=contextEpochs.get(canvas);if(existing)return existing;
 let generation=0;const listeners=new Set<()=>void>();
 const state:StartupContextEpoch={get generation(){return generation;},subscribe(listener){listeners.add(listener);return ()=>{listeners.delete(listener);};}};
 const invalidate=()=>{generation++;for(const listener of [...listeners])listener();};
 // The canvas owns one observer pair. Short-lived preparation subscribers
 // are removed when their work settles; they never retain a renderer.
 canvas.addEventListener('webglcontextlost',invalidate);
 canvas.addEventListener('webglcontextrestored',invalidate);
 contextEpochs.set(canvas,state);return state;
}
export class StartupContextError extends Error{
 readonly reason:'lost'|'changed';
 constructor(reason:'lost'|'changed',stage='graphics preparation'){super('WebGL context '+reason+' during '+stage);this.name='StartupContextError';this.reason=reason;}
}
export function isStartupContextError(error:unknown):error is StartupContextError{return error instanceof StartupContextError;}
export function captureStartupContext(renderer:StartupContextRenderer):StartupContextStamp{
 const canvas=renderer.domElement,epoch=startupContextEpoch(canvas);
 return Object.freeze({canvas,context:renderer.getContext?.(),epoch,generation:epoch?.generation});
}
/** Check ownership before using a native handle and again before publishing
 * readiness. Canvas-free structural compilers still retain their lost check. */
export function checkStartupContext(renderer:StartupContextRenderer,stamp:StartupContextStamp,stage='graphics preparation'){
 if(renderer.domElement!==stamp.canvas||stamp.epoch?.generation!==stamp.generation)throw new StartupContextError('changed',stage);
 const context=renderer.getContext?.();
 if(stamp.canvas&&context!==stamp.context)throw new StartupContextError('changed',stage);
 if(context?.isContextLost?.())throw new StartupContextError('lost',stage);
}
export type StartupContextWaitOptions={signal?:AbortSignal;timeoutMs?:number};
/** A restored event precedes Three's reset when the guard was installed first.
 * Browsers can checkpoint microtasks between native listeners, so readiness
 * must wait for a real task after the entire restoration dispatch. */
export function waitForStartupContext(renderer:Pick<WebGLRenderer,'getContext'|'domElement'>,{signal,timeoutMs=12000}:StartupContextWaitOptions={}):Promise<void>{
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>120000)return Promise.reject(Error('Invalid graphics restoration deadline'));
 return new Promise<void>((resolve,reject)=>{
  const canvas=renderer.domElement;let settled=false;
  let timer:ReturnType<typeof setTimeout>|undefined,readyTask:ReturnType<typeof setTimeout>|undefined;
  const cleanup=()=>{clearTimeout(timer);clearTimeout(readyTask);readyTask=undefined;canvas.removeEventListener('webglcontextrestored',restored);signal?.removeEventListener('abort',abort);};
  const fail=(error:unknown)=>{if(settled)return;settled=true;cleanup();reject(error);};
  const abort=()=>fail(abortError(signal));
  const check=()=>{
   readyTask=undefined;
   if(settled)return;
   try{
    checkStartupAbort(signal);
    if(renderer.domElement!==canvas)throw new StartupContextError('changed');
    if(renderer.getContext().isContextLost())return;
    settled=true;cleanup();resolve();
   }catch(error){fail(error);}
  };
  const restored=()=>{if(!settled&&readyTask===undefined)readyTask=setTimeout(check,0);};
  canvas.addEventListener('webglcontextrestored',restored);
  signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>fail(new Error('Graphics did not return before the restoration deadline')),timeoutMs);
  if(signal?.aborted)abort();else restored();
 });
}
type TextureUploadCache={stamp:StartupContextStamp;versions:WeakMap<Texture,number>};
const uploaded=new WeakMap<object,TextureUploadCache>();
export type TextureInitializer=StartupContextRenderer&Partial<Pick<WebGLRenderer,'initTexture'>>;
/** Uploads cached textures once per renderer/context generation/version, in
 * short UI-friendly batches. Render targets are reconstructed by their owners. */
export async function warmTextureList(renderer:TextureInitializer,textures:Iterable<Texture>,signal?:AbortSignal,yieldTask=yieldStartupTask){
 if(!renderer.initTexture)return 0;
 checkStartupAbort(signal);
 const stamp=captureStartupContext(renderer),previous=uploaded.get(renderer);
 const same=previous&&previous.stamp.canvas===stamp.canvas&&previous.stamp.epoch===stamp.epoch&&previous.stamp.generation===stamp.generation&&(!stamp.canvas||previous.stamp.context===stamp.context);
 const cache=same?previous:{stamp,versions:new WeakMap<Texture,number>()};
 if(cache!==previous)uploaded.set(renderer,cache);
 const checkContext=()=>{
  try{checkStartupContext(renderer,stamp,'texture preparation');if(uploaded.get(renderer)!==cache)throw new StartupContextError('changed','texture preparation');}
  catch(error){if(uploaded.get(renderer)===cache)uploaded.delete(renderer);throw error;}
 };
 checkContext();
 let count=0,batch=0,begin=performance.now();
 for(const texture of new Set(textures)){
  checkStartupAbort(signal);checkContext();
  if(texture.isRenderTargetTexture||!texture.image||cache.versions.get(texture)===texture.version)continue;
  renderer.initTexture(texture);checkContext();cache.versions.set(texture,texture.version);count++;batch++;
  if(batch>=2||performance.now()-begin>=4){await yieldTask();checkStartupAbort(signal);checkContext();batch=0;begin=performance.now();}
 }
 checkStartupAbort(signal);checkContext();
 return count;
}
/** Material maps and ShaderMaterial uniform textures. Realistic surface maps that
 * exist only inside onBeforeCompile are warmed by their own asset loader. */
export async function warmObjectTextures(renderer:TextureInitializer,root:Object3D,signal?:AbortSignal){
 if(!renderer.initTexture)return 0;
 const textures=new Set<Texture>();const add=(v:unknown)=>{if(v&&typeof v==='object'&&(v as Texture).isTexture)textures.add(v as Texture);};
 const inspected=new Set<object>();
 root.traverse(object=>{const material=(object as Object3D&{material?:object|object[]}).material;
  for(const m of material?(Array.isArray(material)?material:[material]):[]){
   if(inspected.has(m))continue;inspected.add(m);
   for(const value of Object.values(m))add(value);
   const uniforms=(m as {uniforms?:Record<string,{value:unknown}>}).uniforms;
   for(const uniform of Object.values(uniforms??{})){const value=uniform.value;if(Array.isArray(value))value.forEach(add);else add(value);}
  }
 });
 return warmTextureList(renderer,textures,signal);
}

/** Scene reflection capture is allowed in a loading overlay, never during the
 * protected initial gameplay window or immediately after a measured slow frame. */
export class ReflectionStartupGate{
 private until=0;private stable=0;
 protect(now:number,milliseconds=30000){if(Number.isFinite(now)&&Number.isFinite(milliseconds))this.until=Math.max(this.until,now+Math.max(0,Math.min(120000,milliseconds)));this.stable=0;}
 observe(frameMs:number,eligible:boolean){this.stable=eligible&&Number.isFinite(frameMs)&&frameMs>0&&frameMs<=40?Math.min(120,this.stable+1):0;}
 allowed(now:number){return Number.isFinite(now)&&now>=this.until&&this.stable>=30;}
 get stats(){return {protectedUntilMs:this.until,stableFrames:this.stable};}
}
