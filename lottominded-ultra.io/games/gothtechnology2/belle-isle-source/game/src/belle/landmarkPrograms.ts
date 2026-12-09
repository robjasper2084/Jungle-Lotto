import type {Camera, Object3D, Scene, WebGLRenderer} from 'three';
import {yieldStartupTask} from './startupWork.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';

export type LandmarkProgram = {
 program: WebGLProgram;
 getUniforms(): unknown;
};
// Cache only successfully linked/reflected Three program wrappers with the
// exact GL handle in the current GPU lifetime. New variants still compile.
const verifiedPrograms=new WeakMap<AbortSignal,WeakMap<LandmarkProgram,WebGLProgram>>();

/** A receipt is valid only for this exact Three wrapper and linked GL handle
 * in the current, non-aborted GPU lifetime. It is not a material/cache-key
 * substitute and cannot authorize skipping a required render or compile. */
export function hasVerifiedWarmProgram(epoch:AbortSignal,entry:LandmarkProgram,handle:WebGLProgram){
 return !epoch.aborted&&entry.program===handle&&verifiedPrograms.get(epoch)?.get(entry)===handle;
}
/** Call only after successful link status, Three reflection and deadline /
 * context checks. Never record a failed, replaced or cancelled program. */
export function rememberVerifiedWarmProgram(epoch:AbortSignal,entry:LandmarkProgram,handle:WebGLProgram){
 if(epoch.aborted)throw epoch.reason;
 if(entry.program!==handle)throw Error('Landmark program changed during reflection');
 let verified=verifiedPrograms.get(epoch);if(!verified){verified=new WeakMap();verifiedPrograms.set(epoch,verified);}
 verified.set(entry,handle);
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
 for (const material of renderer.compile(root, camera, scene)) {
  const properties = renderer.properties.get(material) as {programs: Map<string, LandmarkProgram>};
  for (const program of properties.programs.values()) programs.add(program);
 }
 await verifyPrograms(renderer,programs,epoch);
}

/** Validate the actual handles encountered by real warmup draws, including
 * depth/transparent variants not collected by the color-only compile path. */
export async function verifyWarmDrawPrograms(renderer:WebGLRenderer,epoch=preparationEpoch(renderer)){
 // Three exposes internal wrappers at runtime, although its declaration types
 // this inventory as raw WebGLProgram handles. Validate the runtime shape
 // before narrowing; do not silently skip an unexpected or missing wrapper.
 const entries:LandmarkProgram[]=[];
 for(const candidate of renderer.info?.programs??[]){
  const entry=candidate as unknown as Partial<LandmarkProgram>;
  if(!entry||!entry.program||typeof entry.getUniforms!=='function')throw Error('Invalid Three program wrapper in shader inventory');
  entries.push(entry as LandmarkProgram);
 }
 await verifyPrograms(renderer,entries,epoch);
}
async function verifyPrograms(renderer:WebGLRenderer,entries:Iterable<LandmarkProgram>,epoch:AbortSignal){
 assertPreparationEpoch(renderer,epoch);
 const gl=renderer.getContext(),parallel=gl.getExtension('KHR_parallel_shader_compile');
 const programs=new Set<LandmarkProgram>();
 for(const program of entries)if(!hasVerifiedWarmProgram(epoch,program,program.program))programs.add(program);
 if(!programs.size)return;
 gl.flush();
 const deadline = performance.now() + 45000;
 let sliceStart = performance.now();
 while (programs.size) {
  assertPreparationEpoch(renderer,epoch);
  if (gl.isContextLost()) throw new Error('WebGL context lost while preparing landmark shaders');
  if (performance.now() >= deadline) throw new Error('Landmark shader preparation timed out');
  for (const entry of programs) {
   if (parallel && !gl.getProgramParameter(entry.program, parallel.COMPLETION_STATUS_KHR)) continue;
   if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) throw new Error('Landmark shader failed to link');
   // In r185 getUniforms() also initializes the attribute cache on first use.
   const handle=entry.program;
   entry.getUniforms();assertPreparationEpoch(renderer,epoch);
   rememberVerifiedWarmProgram(epoch,entry,handle);programs.delete(entry);
   if (performance.now() - sliceStart >= 8) {
    await yieldStartupTask();assertPreparationEpoch(renderer,epoch);
    sliceStart = performance.now();
   }
  }
  if (programs.size) await new Promise(resolve => setTimeout(resolve, 10));
 }
 assertPreparationEpoch(renderer,epoch);
}
