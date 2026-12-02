import type {Camera, Object3D, Scene, WebGLRenderer} from 'three';
import {yieldStartupTask} from './startupWork.ts';

type LandmarkProgram = {
 program: WebGLProgram;
 getUniforms(): unknown;
};
type LogSnapshot = {
 stage: string;
 programLog: string | null;
 attachedShaderLogs: (string | null)[] | null;
 unavailable: string[];
};
let nextTraceId = 0;

// Only the existing explicit capture mode gets these extra WebGL queries.
// A diagnostic capture is not a clean performance benchmark.
function landmarkTrace(gl: WebGLRenderingContext | WebGL2RenderingContext, parallel: boolean) {
 if (typeof location === 'undefined' || !new URLSearchParams(location.search).has('gds-capture')) return;
 const traceId = ++nextTraceId;
 let operationId = 0;
 const logs = new Map<number, LogSnapshot>();
 const loss = () => { try { return gl.isContextLost(); } catch { return null; } };
 const emit = (record: Record<string, unknown>) => {
  // Capture in the existing Playwright console trace, not the acceptance-error list.
  try { console.info('[belle-landmark-timing] '+JSON.stringify({traceId,parallel,...record})); } catch { /* diagnostic sink must not mask rendering errors */ }
 };
 function measure<T>(operation: string, run: () => T, programIndex?: number): T {
  const id = ++operationId;
  const lastShaderLog = () => programIndex === undefined ? null : logs.get(programIndex) ?? null;
  const lossBefore = loss();
  emit({event:'begin',operation,id,programIndex,atMs:performance.now(),lossBefore,lastShaderLog:lastShaderLog(),logAvailability:programIndex === undefined ? 'no-individual-program' : lastShaderLog() ? 'previous-snapshot' : 'deferred-until-link-check'});
  const start = performance.now();
  let ok = false, error: string | undefined, booleanResult: boolean | undefined;
  try {
   const result = run();
   if (typeof result === 'boolean') booleanResult = result;
   ok = true;
   return result;
  } catch (failure) {
   error = failure instanceof Error ? failure.message : String(failure);
   throw failure;
  } finally {
   const end = performance.now();
   emit({event:'end',operation,id,programIndex,startMs:start,endMs:end,durationMs:end-start,lossBefore,lossAfter:loss(),ok,error,booleanResult,lastShaderLog:lastShaderLog()});
  }
 }
 function readLogs(entry: LandmarkProgram, programIndex: number, stage: string) {
  // Do not force an unfinished link to synchronize just to fetch its log.
  // The caller requests this only after LINK_STATUS, or after uniform reflection.
  const snapshot: LogSnapshot = {stage,programLog:null,attachedShaderLogs:null,unavailable:[]};
  try {
   measure('shader-info-log:'+stage,()=>{
    if (loss() !== false) { snapshot.unavailable.push('GL state unavailable or lost'); return; }
    try { snapshot.programLog = gl.getProgramInfoLog(entry.program); }
    catch (error) { snapshot.unavailable.push('program log: '+String(error)); }
    try {
     const shaders = gl.getAttachedShaders(entry.program);
     if (!shaders?.length) snapshot.unavailable.push('no attached shaders exposed by WebGL');
     else snapshot.attachedShaderLogs = shaders.map(shader=>{
      try { return gl.getShaderInfoLog(shader); }
      catch (error) { snapshot.unavailable.push('attached shader log: '+String(error)); return null; }
     });
    } catch (error) { snapshot.unavailable.push('attached shaders: '+String(error)); }
   },programIndex);
  } finally {
   logs.set(programIndex,snapshot);
   emit({event:'shader-log',programIndex,atMs:performance.now(),loss:loss(),...snapshot});
  }
 }
 return {measure,readLogs,emit};
}

/** Three r185 compileAsync polls only the last program of each material. A
 * material shared by ordinary and batched meshes can own several programs.
 * Reflect each variant here so that a first visible draw doesn't do that work. */
export async function warmLandmarkPrograms(renderer: WebGLRenderer, root: Object3D, camera: Camera, scene: Scene) {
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
 const gl = renderer.getContext();
 const parallel = gl.getExtension('KHR_parallel_shader_compile');
 const trace = landmarkTrace(gl,!!parallel);
 const programs = new Set<LandmarkProgram>();
 const materials = trace ? trace.measure('renderer.compile',()=>renderer.compile(root, camera, scene)) : renderer.compile(root, camera, scene);
 for (const material of materials) {
  const properties = renderer.properties.get(material) as {programs: Map<string, LandmarkProgram>};
  for (const program of properties.programs.values()) programs.add(program);
 }
 const indices = trace ? new Map(Array.from(programs,(entry,index)=>[entry,index] as const)) : undefined;
 if (trace) {
  trace.emit({event:'program-inventory',atMs:performance.now(),programCount:programs.size});
  trace.measure('gl.flush',()=>gl.flush());
 } else gl.flush();
 const deadline = performance.now() + 45000;
 let sliceStart = performance.now();
 while (programs.size) {
  if (gl.isContextLost()) throw new Error('WebGL context lost while preparing landmark shaders');
  if (performance.now() >= deadline) throw new Error('Landmark shader preparation timed out');
  for (const entry of programs) {
   if (parallel && !gl.getProgramParameter(entry.program, parallel.COMPLETION_STATUS_KHR)) continue;
   if (trace) {
    const index = indices!.get(entry)!;
    let linked: boolean;
    try { linked = trace.measure('gl.LINK_STATUS',()=>!!gl.getProgramParameter(entry.program, gl.LINK_STATUS),index); }
    finally { trace.readLogs(entry,index,'after-link-check'); }
    if (!linked) throw new Error('Landmark shader failed to link');
    // In r185 getUniforms() also initializes the attribute cache on first use.
    try { trace.measure('getUniforms',()=>entry.getUniforms(),index); }
    finally { trace.readLogs(entry,index,'after-uniforms'); }
   } else {
    if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) throw new Error('Landmark shader failed to link');
    entry.getUniforms();
   }
   programs.delete(entry);
   if (performance.now() - sliceStart >= 8) {
    await yieldStartupTask();
    sliceStart = performance.now();
   }
  }
  if (programs.size) await new Promise(resolve => setTimeout(resolve, 10));
 }
}
