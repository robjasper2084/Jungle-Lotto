/** Preparation-only CPU timings and cumulative zero-wait GPU checkpoints.
 * Explicit WebGL blits are observable; browser/driver implicit resolve is not.
 * Never call flush, finish, or wait with a nonzero timeout in this observer. */
import {createWarmupBindingEvidence,warmupBindingMethods} from './warmupBindingEvidence.mjs';
const extraBindingHooks=new Set<string>(warmupBindingMethods);
const observedBindings=new Set<string>([...warmupBindingMethods,'bindFramebuffer','generateMipmap','vertexAttribPointer','vertexAttribIPointer','vertexAttribDivisor','bufferData','bufferSubData']);
const methods=['blitFramebuffer','bindFramebuffer','clear','clearBufferfv','clearBufferiv','clearBufferuiv','clearBufferfi','invalidateFramebuffer','invalidateSubFramebuffer','drawArrays','drawElements','drawRangeElements','drawArraysInstanced','drawElementsInstanced','bufferData','bufferSubData','texImage2D','texSubImage2D','texImage3D','texSubImage3D','texStorage2D','texStorage3D','compressedTexImage2D','compressedTexSubImage2D','compressedTexImage3D','compressedTexSubImage3D','generateMipmap','compileShader','linkProgram','useProgram','getProgramParameter','getShaderParameter','getProgramInfoLog','getShaderInfoLog','getUniformLocation','getActiveUniform','getAttribLocation','getActiveAttrib','vertexAttribPointer','vertexAttribIPointer','vertexAttribDivisor',...warmupBindingMethods] as const;
type Counts={calls:number;cpuMs:number;maxCpuMs:number};
type DrawIdentity={objectId:number;object:string;materialId:number|null;material:string;materialType:string;pass:'color'|'depth'};
type DrawTiming=DrawIdentity&{cpuMs:number;operations:Record<string,Counts>};
type Hook={name:string;own:PropertyDescriptor|undefined;wrapper:Function};
type DrawWork={calls:number;elements:number;instances:number;instancedElements:number;unknownArguments:number};
const drawMethods=new Set<string>(['drawArrays','drawElements','drawRangeElements','drawArraysInstanced','drawElementsInstanced']);
// Three exposes a numeric runtime material id, but its public Material type need not.
// Keep the observed id when available; never invent one for a missing property.
export function warmupMaterialId(material:object):number|null{
 const id='id' in material?material.id:undefined;
 return typeof id==='number'&&Number.isFinite(id)?id:null;
}
export function createWarmupSubmissionTrace(gl:WebGL2RenderingContext,clock=()=>performance.now()){
 const bindings=createWarmupBindingEvidence(gl);
 const phases:Record<string,Counts>={},grass:Record<string,Counts>={},framebuffers:Record<string,Counts>={};
 const marks:{name:string;sync:WebGLSync|null}[]=[],hooks:Hook[]=[],coverage:Record<string,string>={};
 const phaseOperations:Record<string,Record<string,Counts>>={},drawWork:Record<string,DrawWork>={};
 const framebufferIds=new Map<unknown,number>();let drawFramebuffer='unobserved';
 const observeBinding=(args:unknown[])=>{
  if(args[0]!==gl.FRAMEBUFFER&&args[0]!==gl.DRAW_FRAMEBUFFER)return;
  const handle=args[1];if(handle===null){drawFramebuffer='default';return;}
  if(typeof handle!=='object'||!handle){drawFramebuffer='unobserved';return;}
  if(!framebufferIds.has(handle))framebufferIds.set(handle,framebufferIds.size+1);
  drawFramebuffer='offscreen-'+framebufferIds.get(handle);
 };
 const observeDraw=(name:string,args:unknown[])=>{
  const pass=activeDraw?.pass??'outside-material';
  const key=phase+':'+pass+':'+drawFramebuffer;
  const row=drawWork[key]??={calls:0,elements:0,instances:0,instancedElements:0,unknownArguments:0};
  const count=name==='drawRangeElements'?args[3]:name==='drawArrays'||name==='drawArraysInstanced'?args[2]:args[1];
  const instances=name==='drawArraysInstanced'?args[3]:name==='drawElementsInstanced'?args[4]:1;
  row.calls++;
  if(typeof count!=='number'||typeof instances!=='number'||!Number.isFinite(count)||!Number.isFinite(instances)||count<0||instances<0){row.unknownArguments++;return;}
  row.elements+=count;row.instances+=instances;row.instancedElements+=count*instances;
 };
 const topDraws:DrawTiming[]=[];let drawCount=0,activeDraw:DrawTiming|undefined;
 const blits=new Set<string>();let phase='',grassDepth=0,grassDraws=0,grassCpuMs=0;
 const time=()=>{try{const value=clock();return Number.isFinite(value)?value:0;}catch{return 0;}};
 const count=(rows:Record<string,Counts>,name:string,start:number)=>{
  const ms=Math.max(0,time()-start),row=rows[name]??=( {calls:0,cpuMs:0,maxCpuMs:0} );row.calls++;row.cpuMs+=ms;row.maxCpuMs=Math.max(row.maxCpuMs,ms);
 };
 function mark(name:string){
  if(marks.length>=16)return;
  let sync:WebGLSync|null=null;try{if(!gl.isContextLost())sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);}catch{/* unavailable evidence */}
  marks.push({name,sync});
 }
 function status(sync:WebGLSync|null){
  if(!sync)return 'unavailable';try{if(gl.isContextLost())return 'context-lost';const value=gl.clientWaitSync(sync,0,0);return value===gl.ALREADY_SIGNALED||value===gl.CONDITION_SATISFIED?'retired':value===gl.TIMEOUT_EXPIRED?'pending':'unknown';}catch{return 'unknown';}
 }
 for(const name of methods){
  try{
   const own=Object.getOwnPropertyDescriptor(gl,name),original=Reflect.get(gl,name);
   if(typeof original!=='function'){coverage[name]='missing';continue;}
   if(own&&(!('value' in own)||!own.writable)){coverage[name]='unavailable';continue;}
   const wrapper=function(this:unknown,...args:unknown[]){
    const binding=observedBindings.has(name);
    const observeBindingEvidence=()=>{if(binding)try{bindings.observe(name,args,phase,activeDraw?{objectId:activeDraw.objectId,object:activeDraw.object,materialId:activeDraw.materialId,material:activeDraw.material,pass:activeDraw.pass}:null);}catch{/* evidence cannot change native behavior */}};
    if(extraBindingHooks.has(name)){const result=Reflect.apply(original,this,args);observeBindingEvidence();return result;}
    const framebuffer=!!phase&&(name==='blitFramebuffer'||name==='bindFramebuffer');
    const submittedPhase=phase==='launch-render'||phase==='depth-render';
    if(!grassDepth&&!framebuffer&&!activeDraw&&!submittedPhase){const result=Reflect.apply(original,this,args);observeBindingEvidence();return result;}
    // Depth accounting is new, but must not insert depth-pass fences. Keep
    // the original diagnostic checkpoints at exactly their old boundaries.
    const firstBlit=framebuffer&&phase!=='depth-render'&&phase!=='depth-target-bind'&&name==='blitFramebuffer'&&!blits.has(phase);
    if(firstBlit){blits.add(phase);mark(phase+':before-first-explicit-blit');}
    const start=time();try{
     const result=Reflect.apply(original,this,args);
     observeBindingEvidence();
     // Observe only calls that actually returned. Never query GL state or
     // acquire an extension just for this diagnostic.
     try{
      if(name==='bindFramebuffer')observeBinding(args);
      if(submittedPhase&&drawMethods.has(name))observeDraw(name,args);
     }catch{/* diagnostic accounting cannot replace the native return */}
     return result;
    }finally{
     if(submittedPhase)count(phaseOperations[phase]??={},name,start);
     if(grassDepth)count(grass,name,start);
     if(activeDraw)count(activeDraw.operations,name,start);
     if(framebuffer)count(framebuffers,phase+':'+name,start);
     if(firstBlit)mark(phase+':after-first-explicit-blit');
    }
   };
   Object.defineProperty(gl,name,own?{...own,value:wrapper}:{value:wrapper,configurable:true,writable:true,enumerable:false});
   hooks.push({name,own,wrapper});coverage[name]='installed';
  }catch{coverage[name]='unavailable';}
 }
 return {
  phase<T>(name:string,work:()=>T,checkpoint=false):T{
   const previous=phase;phase=name;const start=time();
   try{return work();}finally{count(phases,name,start);if(checkpoint)mark(name+':returned');phase=previous;}
  },
  // Observe existing scheduling gaps without requesting another frame.
  beginFrameWait(){return time();},
  endFrameWait(start:number){count(phases,'final-fence-frame-wait',start);},
  // Keep bounded slow-draw attribution; do not issue any new GL commands.
  materialDraw<T>(identity:DrawIdentity,work:()=>T):T{
   if(phase!=='launch-render'&&phase!=='depth-render')return work();
   const previous=activeDraw,row:DrawTiming={...identity,cpuMs:0,operations:{}};
   activeDraw=row;if(phase==='launch-render')drawCount++;const start=time();
   try{return work();}finally{
    activeDraw=previous;row.cpuMs=Math.max(0,time()-start);
    if(phase==='launch-render'&&row.cpuMs>=5&&(topDraws.length<24||row.cpuMs>topDraws[topDraws.length-1].cpuMs)){
     topDraws.push(row);topDraws.sort((a,b)=>b.cpuMs-a.cpuMs);if(topDraws.length>24)topDraws.pop();
    }
   }
  },
  grassDraw<T>(work:()=>T):T{
   const start=time();grassDraws++;grassDepth++;
   try{return work();}finally{grassDepth--;grassCpuMs+=Math.max(0,time()-start);}
  },
  detach(){for(const {name,own,wrapper} of hooks.splice(0).reverse())try{
   if(Object.getOwnPropertyDescriptor(gl,name)?.value===wrapper){if(own)Object.defineProperty(gl,name,own);else Reflect.deleteProperty(gl,name);}
  }catch{/* never replace another owner's hook */}},
  report(resolveTexture?:(handle:object)=>unknown){return {bindingEvidence:bindings.report(resolveTexture),phases,materialDraws:{count:drawCount,minimumRecordedCpuMs:5,top:topDraws},grass:{draws:grassDraws,directCpuMs:grassCpuMs,operations:grass},framebuffers,coverage,phaseOperations,drawWork,
   checkpoints:marks.map(({name,sync})=>({name,status:status(sync)})),note:'CPU timings and cumulative fences, not GPU stage duration; explicit first blit checkpoints retain their original scope; implicit resolves unavailable. Draw work counts submitted vertex/index elements and instances, not GPU duration; extension multi-draw calls are not covered. Framebuffer identity is observed from existing bind calls only.'};},
  release(){if(!gl.isContextLost())for(const {sync} of marks)if(sync)try{gl.deleteSync(sync);}catch{/* context can be lost during cleanup */}marks.length=0;}
 };
}
