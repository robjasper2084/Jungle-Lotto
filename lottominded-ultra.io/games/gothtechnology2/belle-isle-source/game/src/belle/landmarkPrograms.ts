import type {Camera, Object3D, Scene, WebGLRenderer} from 'three';
import {yieldStartupTask} from './startupWork.ts';

type GL = WebGLRenderingContext | WebGL2RenderingContext;
type LandmarkProgram = {program: WebGLProgram; id?: number; cacheKey?: string; getUniforms(): unknown};
type Fingerprint = {length: number; fnv32: string; mix32: string};
const fingerprints = new WeakMap<WebGLProgram, Fingerprint[]>();
let nextTraceId = 0;

// Fingerprint actual submitted GLSL without asking the driver to reflect a shader.
// This is a non-cryptographic diagnostic identity, not a proof of source equivalence.
function fingerprint(source: string): Fingerprint {
 let a = 2166136261, b = 0x9e3779b9;
 for (let i=0;i<source.length;i++) {const c=source.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,0x85ebca6b);}
 return {length:source.length,fnv32:(a>>>0).toString(16).padStart(8,'0'),mix32:(b>>>0).toString(16).padStart(8,'0')};
}

// Wrap only the synchronous compile call in explicit diagnostic capture mode.
// Restore exact own descriptors, including inherited methods, even on exceptions.
function observeSources<T>(gl: GL, run:()=>T, emit:(record:Record<string,unknown>)=>void): T {
 const sources=new WeakMap<WebGLShader,string>(), attachments=new Map<WebGLProgram,WebGLShader[]>();
 const names=['shaderSource','attachShader'] as const;
 const originalSource=gl.shaderSource, originalAttach=gl.attachShader;
 const descriptors=names.map(name=>Object.getOwnPropertyDescriptor(gl,name));
 let installed=0;
 const restore=()=>{while(installed){const i=--installed;const descriptor=descriptors[i];if(descriptor)Object.defineProperty(gl,names[i],descriptor);else Reflect.deleteProperty(gl,names[i]);}};
 try {
  Object.defineProperty(gl,'shaderSource',{configurable:true,writable:true,value:function(this:GL,shader:WebGLShader,source:string){originalSource.call(this,shader,source);if(this===gl)sources.set(shader,source);}});installed++;
  Object.defineProperty(gl,'attachShader',{configurable:true,writable:true,value:function(this:GL,program:WebGLProgram,shader:WebGLShader){originalAttach.call(this,program,shader);if(this===gl){const list=attachments.get(program)??[];list.push(shader);attachments.set(program,list);}}});installed++;
 }catch(error){restore();emit({event:'source-observer-unavailable',error:String(error)});return run();}
 try{return run();}finally{
  restore();
  const start=performance.now();let count=0;
  for(const [program,shaders] of attachments){const texts=shaders.map(shader=>sources.get(shader));if(texts.length&&texts.every((s):s is string=>s!==undefined)){fingerprints.set(program,texts.map(fingerprint));count++;}}
  emit({event:'source-fingerprints',programCount:count,durationMs:performance.now()-start});
 }
}

function landmarkTrace(gl:GL, parallel:boolean, root:Object3D){
 if(typeof location==='undefined'||!new URLSearchParams(location.search).has('gds-capture'))return;
 const traceId=++nextTraceId;let operationId=0;
 const loss=()=>{try{return gl.isContextLost();}catch{return null;}};
 const emit=(record:Record<string,unknown>)=>{try{console.info('[belle-landmark-timing] '+JSON.stringify({version:2,traceId,parallel,root:root.name,rootUuid:root.uuid,...record}));}catch{/* diagnostic sink */}};
 function measure<T>(operation:string,run:()=>T,programIndex?:number):T{
  const id=++operationId,lossBefore=loss();emit({event:'begin',operation,id,programIndex,atMs:performance.now(),lossBefore});
  const start=performance.now();let ok=false,error:string|undefined,booleanResult:boolean|undefined;
  try{const result=run();if(typeof result==='boolean')booleanResult=result;ok=true;return result;}
  catch(failure){error=failure instanceof Error?failure.message:String(failure);throw failure;}
  finally{const end=performance.now();emit({event:'end',operation,id,programIndex,startMs:start,endMs:end,durationMs:end-start,lossBefore,lossAfter:loss(),ok,error,booleanResult});}
 }
 function readFailureLogs(entry:LandmarkProgram,programIndex:number,stage:string){
  let programLog:string|null=null,attachedShaderLogs:(string|null)[]|null=null;const unavailable:string[]=[];
  try{measure('shader-info-log:'+stage,()=>{
   if(loss()!==false){unavailable.push('GL state unavailable or lost');return;}
   try{programLog=gl.getProgramInfoLog(entry.program);}catch(error){unavailable.push('program log: '+String(error));}
   try{const shaders=gl.getAttachedShaders(entry.program);if(!shaders?.length)unavailable.push('no attached shaders exposed by WebGL');else attachedShaderLogs=shaders.map(shader=>{try{return gl.getShaderInfoLog(shader);}catch(error){unavailable.push('attached shader log: '+String(error));return null;}});}catch(error){unavailable.push('attached shaders: '+String(error));}
  },programIndex);}finally{emit({event:'shader-log',programIndex,stage,atMs:performance.now(),loss:loss(),programLog,attachedShaderLogs,unavailable});}
 }
 return {measure,readFailureLogs,emit,loss};
}

/** Three r185 compileAsync polls only the last program of each material. A
 * material shared by ordinary and batched meshes can own several programs.
 * Reflect each variant here so that a first visible draw doesn't do that work. */
export async function warmLandmarkPrograms(renderer:WebGLRenderer,root:Object3D,camera:Camera,scene:Scene){
 if(!root.parent){const visible=root.visible;root.visible=false;try{scene.add(root);await Promise.resolve();}finally{root.removeFromParent();root.visible=visible;}}
 const gl=renderer.getContext(),parallel=gl.getExtension('KHR_parallel_shader_compile'),trace=landmarkTrace(gl,!!parallel,root);
 const programs=new Set<LandmarkProgram>();
 const owners=trace?new Map<LandmarkProgram,{materialId:number|null;materialUuid:string;name:string;type:string;key:string}[]>():undefined;
 const compile=()=>renderer.compile(root,camera,scene);
 const materials=trace?observeSources(gl,()=>trace.measure('renderer.compile',compile),trace.emit):compile();
 for(const material of materials){
  const properties=renderer.properties.get(material) as {programs:Map<string,LandmarkProgram>};
  for(const [key,program] of properties.programs){programs.add(program);if(owners){const list=owners.get(program)??[];list.push({materialId:'id' in material&&typeof material.id==='number'?material.id:null,materialUuid:material.uuid,name:material.name,type:material.type,key});owners.set(program,list);}}
 }
 const indices=trace?new Map(Array.from(programs,(entry,index)=>[entry,index] as const)):undefined;
 if(trace){
  trace.emit({event:'program-inventory',programCount:programs.size,programs:Array.from(programs,(entry,index)=>({programIndex:index,programId:entry.id,cacheKey:entry.cacheKey,owners:owners!.get(entry),sourceFingerprints:fingerprints.get(entry.program)??null}))});
  trace.measure('gl.flush',()=>gl.flush());
 }else gl.flush();
 const deadline=performance.now()+45000;let sliceStart=performance.now();
 while(programs.size){
  if(gl.isContextLost())throw new Error('WebGL context lost while preparing landmark shaders');
  if(performance.now()>=deadline)throw new Error('Landmark shader preparation timed out');
  for(const entry of programs){
   if(parallel&&!gl.getProgramParameter(entry.program,parallel.COMPLETION_STATUS_KHR))continue;
   if(trace){
    const index=indices!.get(entry)!;let linked:boolean;
    try{linked=trace.measure('gl.LINK_STATUS',()=>!!gl.getProgramParameter(entry.program,gl.LINK_STATUS),index);}catch(error){trace.readFailureLogs(entry,index,'link-exception');throw error;}
    if(!linked){trace.readFailureLogs(entry,index,'link-failed');throw new Error('Landmark shader failed to link');}
    try{trace.measure('getUniforms',()=>entry.getUniforms(),index);}catch(error){trace.readFailureLogs(entry,index,'uniform-exception');throw error;}
    if(trace.loss()!==false)trace.readFailureLogs(entry,index,'uniform-context-unavailable');
   }else{
    if(!gl.getProgramParameter(entry.program,gl.LINK_STATUS))throw new Error('Landmark shader failed to link');
    entry.getUniforms();
   }
   programs.delete(entry);
   if(performance.now()-sliceStart>=8){await yieldStartupTask();sliceStart=performance.now();}
  }
  if(programs.size)await new Promise(resolve=>setTimeout(resolve,10));
 }
}
