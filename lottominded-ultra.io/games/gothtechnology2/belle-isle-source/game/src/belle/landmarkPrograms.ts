import {compileBerth} from './berthLampView.ts';
import {REVISION,type Camera,type Object3D,type Scene,type WebGLRenderer} from 'three';
import {yieldStartupTask} from './startupWork.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';

export type WarmProgramDiagnostics={inventory:number;unverified:number;cached:number;flushCpuMs:number;completionQueries:number;completionQueryCpuMs:number;linkQueryCpuMs:number;reflectionCpuMs:number;reflected:number};
export function newWarmProgramDiagnostics():WarmProgramDiagnostics{return {inventory:0,unverified:0,cached:0,flushCpuMs:0,completionQueries:0,completionQueryCpuMs:0,linkQueryCpuMs:0,reflectionCpuMs:0,reflected:0};}
function timed<T>(metrics:WarmProgramDiagnostics|undefined,key:'flushCpuMs'|'completionQueryCpuMs'|'linkQueryCpuMs'|'reflectionCpuMs',fn:()=>T):T{
 if(!metrics)return fn();const begin=performance.now();try{return fn();}finally{metrics[key]+=performance.now()-begin;}
}

export type LandmarkProgram = {
 program: WebGLProgram;
 getUniforms(): unknown;
};
export type StationPrograms=Map<WebGLProgram,{entry:LandmarkProgram;reflect:LandmarkProgram['getUniforms']}>;
export function reflectLinkedWarmProgram(renderer:Partial<Pick<WebGLRenderer,'debug'>>,entry:LandmarkProgram,reflect:LandmarkProgram['getUniforms'],eligible:boolean){
  // r185 first use repeats the link query and reads three diagnostic
  // strings. Only the immediately verified tablet wrapper is eligible.
  // Preserve the debug hook for custom reporters and restore it before
  // any task yield, even if reflection throws or the context is lost.
  const debug=eligible&&REVISION==='185'?renderer.debug:undefined;
  if(debug?.checkShaderErrors===true&&debug.onShaderError==null){
   debug.checkShaderErrors=false;
   try{reflect.call(entry);}finally{debug.checkShaderErrors=true;}
  }else reflect.call(entry);
}
// Cache only successfully linked/reflected Three program wrappers with the
// exact GL handle in the current GPU lifetime. New variants still compile.
type ProgramReceipt={handle:WebGLProgram;reflect:LandmarkProgram['getUniforms']};
const verifiedPrograms=new WeakMap<AbortSignal,WeakMap<LandmarkProgram,ProgramReceipt>>();
export function assertWarmProgramIdentity(entry:LandmarkProgram,handle:WebGLProgram,reflect:LandmarkProgram['getUniforms']){
 if(entry.program!==handle||entry.getUniforms!==reflect)throw Error('Shader program changed during preparation');
}

/** A receipt is valid only for this exact Three wrapper and linked GL handle
 * in the current, non-aborted GPU lifetime. It is not a material/cache-key
 * substitute and cannot authorize skipping a required render or compile. */
export function hasVerifiedWarmProgram(epoch:AbortSignal,entry:LandmarkProgram,handle:WebGLProgram){
 const receipt=verifiedPrograms.get(epoch)?.get(entry);
 return !epoch.aborted&&entry.program===handle&&receipt?.handle===handle&&receipt.reflect===entry.getUniforms;
}
/** Call only after successful link status, Three reflection and deadline /
 * context checks. Never record a failed, replaced or cancelled program. */
export function rememberVerifiedWarmProgram(epoch:AbortSignal,entry:LandmarkProgram,handle:WebGLProgram,reflect:LandmarkProgram['getUniforms']){
 if(epoch.aborted)throw epoch.reason;
 assertWarmProgramIdentity(entry,handle,reflect);
 let verified=verifiedPrograms.get(epoch);if(!verified){verified=new WeakMap();verifiedPrograms.set(epoch,verified);}
 verified.set(entry,{handle,reflect});
}

/** Three r185 compileAsync polls only the last program of each material. A
 * material shared by ordinary and batched meshes can own several programs.
 * Reflect each variant here so that a first visible draw doesn't do that work. */
export async function warmLandmarkPrograms(renderer: WebGLRenderer, root: Object3D, camera: Camera, scene: Scene) {
 const epoch=preparationEpoch(renderer);assertPreparationEpoch(renderer,epoch);
 // The live scene composes atmosphere and terrain shaders in microtasks on
 // childadded. Use that same path, hidden, before capturing any program keys.
 if (!root.parent) {
  const visible = root.visible;
  root.visible = false;
  try {
   scene.add(root);
   await Promise.resolve();
  } finally {
   root.removeFromParent();
   root.visible = visible;
  }
 }
 assertPreparationEpoch(renderer,epoch);
 const programs = new Set<LandmarkProgram>();
 for (const material of compileBerth(scene,root,()=>renderer.compile(root,camera,scene))) {
  const properties = renderer.properties.get(material) as {programs: Map<string, LandmarkProgram>};
  for (const program of properties.programs.values()) programs.add(program);
 }
 await verifyPrograms(renderer,programs,epoch);
}

/** Validate the actual handles encountered by real warmup draws, including
 * depth/transparent variants not collected by the color-only compile path. */
export async function verifyWarmDrawPrograms(renderer:WebGLRenderer,epoch=preparationEpoch(renderer),metrics?:WarmProgramDiagnostics,station?:StationPrograms){
 // Three exposes internal wrappers at runtime, although its declaration types
 // this inventory as raw WebGLProgram handles. Validate the runtime shape
 // before narrowing; do not silently skip an unexpected or missing wrapper.
 const entries:LandmarkProgram[]=[];
 for(const candidate of renderer.info?.programs??[]){
  const entry=candidate as unknown as Partial<LandmarkProgram>;
  if(!entry||!entry.program||typeof entry.getUniforms!=='function')throw Error('Invalid Three program wrapper in shader inventory');
  entries.push(entry as LandmarkProgram);
 }
 await verifyPrograms(renderer,entries,epoch,metrics,station);
}
async function verifyPrograms(renderer:WebGLRenderer,entries:Iterable<LandmarkProgram>,epoch:AbortSignal,metrics?:WarmProgramDiagnostics,station?:StationPrograms){
 assertPreparationEpoch(renderer,epoch);
 const gl=renderer.getContext(),parallel=gl.getExtension('KHR_parallel_shader_compile');
 const inventory=new Map<LandmarkProgram,ProgramReceipt>();
 for(const entry of entries)inventory.set(entry,{handle:entry.program,reflect:entry.getUniforms});
 const programs=new Map([...inventory].filter(([entry,{handle}])=>!hasVerifiedWarmProgram(epoch,entry,handle)));
 if(metrics){metrics.inventory=inventory.size;metrics.unverified=programs.size;metrics.cached=inventory.size-programs.size;}
 if(!programs.size){assertPreparationEpoch(renderer,epoch);return;}
 timed(metrics,'flushCpuMs',()=>gl.flush());
 const deadline=performance.now()+45000;
 const checkCurrent=()=>{
  assertPreparationEpoch(renderer,epoch);
  if(gl.isContextLost())throw Error('WebGL context lost while preparing landmark shaders');
  if(performance.now()>=deadline)throw Error('Landmark shader preparation timed out');
 };
 const checkEntry=(entry:LandmarkProgram,{handle,reflect}:ProgramReceipt)=>{checkCurrent();assertWarmProgramIdentity(entry,handle,reflect);};
 let sliceStart=performance.now();
 while(programs.size){
  checkCurrent();
  for(const [entry,receipt] of programs){
   const {handle,reflect}=receipt;checkEntry(entry,receipt);
   if(parallel){
    if(metrics)metrics.completionQueries++;
    const complete=timed(metrics,'completionQueryCpuMs',()=>gl.getProgramParameter(handle,parallel.COMPLETION_STATUS_KHR));
    checkEntry(entry,receipt);if(!complete)continue;
   }
   const linked=timed(metrics,'linkQueryCpuMs',()=>gl.getProgramParameter(handle,gl.LINK_STATUS));
   checkEntry(entry,receipt);
   if(!linked)throw Error('Landmark shader failed to link');
   // Check the exact handle and reflection method before and after each
   // synchronous driver call. A timer cannot interrupt native blocking.
   // Keep diagnostics for unrelated programs, even on the same device.
   const submitted=station?.get(handle);
   const eligible=!!parallel&&submitted?.entry===entry&&submitted.reflect===reflect;
   timed(metrics,'reflectionCpuMs',()=>reflectLinkedWarmProgram(renderer,entry,reflect,eligible));checkEntry(entry,receipt);
   if(metrics)metrics.reflected++;
   rememberVerifiedWarmProgram(epoch,entry,handle,reflect);programs.delete(entry);
   if(performance.now()-sliceStart>=8){
    await yieldStartupTask();checkCurrent();sliceStart=performance.now();
   }
  }
  if(programs.size)await new Promise(resolve=>setTimeout(resolve,10));
 }
 checkCurrent();
 for(const [entry,receipt] of inventory){
  checkEntry(entry,receipt);
  if(!hasVerifiedWarmProgram(epoch,entry,receipt.handle))throw Error('Shader readiness changed before handoff');
 }
}
