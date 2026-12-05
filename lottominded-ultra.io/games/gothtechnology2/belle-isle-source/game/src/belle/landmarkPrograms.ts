import type {Camera, Object3D, Scene, WebGLRenderer} from 'three';
import {captureStartupContext,checkStartupAbort,checkStartupContext,yieldStartupTask} from './startupWork.ts';

type LandmarkProgram = {
 program: WebGLProgram;
 getUniforms(): unknown;
};

/** Three r185 compileAsync polls only the last program of each material. A
 * material shared by ordinary and batched meshes can own several programs.
 * Reflect each variant here so that a first visible draw doesn't do that work. */
export async function warmLandmarkPrograms(renderer: WebGLRenderer, root: Object3D, camera: Camera, scene: Scene, signal?:AbortSignal) {
 // Optional scenery can still be preparing when a graphics interruption occurs.
 // A healthy JS context after an await does not certify its previous handles.
 checkStartupAbort(signal);
 const stamp=captureStartupContext(renderer),check=()=>{checkStartupAbort(signal);checkStartupContext(renderer,stamp,'landmark shader preparation');};
 check();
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
  check();
 }
 const gl = renderer.getContext();
 const parallel = gl.getExtension('KHR_parallel_shader_compile');
 check();
 const programs = new Set<LandmarkProgram>();
 const materials=renderer.compile(root, camera, scene);
 check();
 for (const material of materials) {
  const properties = renderer.properties.get(material) as {programs: Map<string, LandmarkProgram>};
  for (const program of properties.programs.values()) programs.add(program);
 }
 check();gl.flush();check();
 const deadline = performance.now() + 45000;
 let sliceStart = performance.now();
 while (programs.size) {
  check();
  if (performance.now() >= deadline) throw new Error('Landmark shader preparation timed out');
  for (const entry of programs) {
   check();
   if (parallel) {
    const complete=gl.getProgramParameter(entry.program, parallel.COMPLETION_STATUS_KHR);check();
    if (!complete) continue;
   }
   const linked=gl.getProgramParameter(entry.program, gl.LINK_STATUS);check();
   if (!linked) throw new Error('Landmark shader failed to link');
   // In r185 getUniforms() also initializes the attribute cache on first use.
   entry.getUniforms();check();
   programs.delete(entry);
   if (performance.now() - sliceStart >= 8) {
    await yieldStartupTask();check();
    sliceStart = performance.now();
   }
  }
  if (programs.size) {await new Promise(resolve => setTimeout(resolve, 10));check();}
 }
 check();
}
