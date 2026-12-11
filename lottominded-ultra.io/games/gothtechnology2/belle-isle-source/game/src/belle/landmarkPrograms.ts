import type {Camera, Object3D, Scene, WebGLRenderer} from 'three';
import {yieldStartupTask} from './startupWork.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';

export type WarmProgramDiagnostics={inventory:number;unverified:number;cached:number;flushCpuMs:number;completionQueries:number;completionQueryCpuMs:number;linkQueryCpuMs:number;reflectionCpuMs:number;reflected:number};
export function newWarmProgramDiagnostics():WarmProgramDiagnostics{return {inventory:0,unverified:0,cached:0,flushCpuMs:0,completionQueries:0,completionQueryCpuMs:0,linkQueryCpuMs:0,reflectionCpuMs:0,reflected:0};}
function timed<T>(metrics:WarmProgramDiagnostics|undefined,key:'flushCpuMs'|'completionQueryCpuMs'|'linkQueryCpuMs'|'reflectionCpuMs',fn:()=>T):T{
 if(!metrics)return fn();const begin=performance.now();try{return fn();}finally{metrics[key]+=performance.now()-begin;}
}

type LandmarkProgram = {
 program: WebGLProgram;
 getUniforms(): unknown;
};
// Cache only successfully linked/reflected Three program wrappers with the
// exact GL handle in the current GPU lifetime. New variants still compile.
const verifiedPrograms=new WeakMap<AbortSignal,WeakMap<LandmarkProgram,WebGLProgram>>();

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
 for (const material of renderer.compile(root, camera, scene)) {
  const properties = renderer.properties.get(material) as {programs: Map<string, LandmarkProgram>};
  for (const program of properties.programs.values()) programs.add(program);
 }
 await verifyPrograms(renderer,programs,epoch);
}

/** Validate the actual handles encountered by real warmup draws, including
 * depth/transparent variants not collected by the color-only compile path. */
export async function verifyWarmDrawPrograms(renderer:WebGLRenderer,epoch=preparationEpoch(renderer),metrics?:WarmProgramDiagnostics){
 // Three exposes internal wrappers at runtime, although its declaration types
 // this inventory as raw WebGLProgram handles. Validate the runtime shape
 // before narrowing; do not silently skip an unexpected or missing wrapper.
 const entries:LandmarkProgram[]=[];
 for(const candidate of renderer.info?.programs??[]){
  const entry=candidate as unknown as Partial<LandmarkProgram>;
  if(!entry||!entry.program||typeof entry.getUniforms!=='function')throw Error('Invalid Three program wrapper in shader inventory');
  entries.push(entry as LandmarkProgram);
 }
 await verifyPrograms(renderer,entries,epoch,metrics);
}
async function verifyPrograms(renderer:WebGLRenderer,entries:Iterable<LandmarkProgram>,epoch:AbortSignal,metrics?:WarmProgramDiagnostics){
 assertPreparationEpoch(renderer,epoch);
 const gl=renderer.getContext(),parallel=gl.getExtension('KHR_parallel_shader_compile');
 let verified=verifiedPrograms.get(epoch);if(!verified){verified=new WeakMap();verifiedPrograms.set(epoch,verified);}
 const programs=new Set<LandmarkProgram>();
 for(const program of entries){if(metrics)metrics.inventory++;if(verified.get(program)!==program.program||!verified.has(program))programs.add(program);}
 if(metrics){metrics.unverified=programs.size;metrics.cached=metrics.inventory-programs.size;}
 if(!programs.size)return;
 timed(metrics,'flushCpuMs',()=>gl.flush());
 const deadline = performance.now() + 45000;
 let sliceStart = performance.now();
 while (programs.size) {
  assertPreparationEpoch(renderer,epoch);
  if (gl.isContextLost()) throw new Error('WebGL context lost while preparing landmark shaders');
  if (performance.now() >= deadline) throw new Error('Landmark shader preparation timed out');
  for (const entry of programs) {
   if(parallel){if(metrics)metrics.completionQueries++;if(!timed(metrics,'completionQueryCpuMs',()=>gl.getProgramParameter(entry.program,parallel.COMPLETION_STATUS_KHR)))continue;}
   if (!timed(metrics,'linkQueryCpuMs',()=>gl.getProgramParameter(entry.program,gl.LINK_STATUS))) throw new Error('Landmark shader failed to link');
   // In r185 getUniforms() also initializes the attribute cache on first use.
   const handle=entry.program;
   timed(metrics,'reflectionCpuMs',()=>entry.getUniforms());if(metrics)metrics.reflected++;assertPreparationEpoch(renderer,epoch);
   if(entry.program!==handle)throw Error('Landmark program changed during reflection');
   verified.set(entry,handle);programs.delete(entry);
   if (performance.now() - sliceStart >= 8) {
    await yieldStartupTask();assertPreparationEpoch(renderer,epoch);
    sliceStart = performance.now();
   }
  }
  if (programs.size) await new Promise(resolve => setTimeout(resolve, 10));
 }
 assertPreparationEpoch(renderer,epoch);
}
