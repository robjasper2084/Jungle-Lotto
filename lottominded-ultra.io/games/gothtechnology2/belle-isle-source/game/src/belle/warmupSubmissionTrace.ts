/** Preparation-only CPU timings and cumulative zero-wait GPU checkpoints.
 * Explicit WebGL blits are observable; browser/driver implicit resolve is not.
 * Never call flush, finish, or wait with a nonzero timeout in this observer. */
const methods=['blitFramebuffer','bindFramebuffer','drawArrays','drawElements','drawRangeElements','drawArraysInstanced','drawElementsInstanced','bufferData','bufferSubData','texImage2D','texSubImage2D','texImage3D','texSubImage3D','texStorage2D','texStorage3D','compressedTexImage2D','compressedTexSubImage2D','compressedTexImage3D','compressedTexSubImage3D','generateMipmap','compileShader','linkProgram','useProgram','getProgramParameter','getShaderParameter','getProgramInfoLog','getShaderInfoLog','getUniformLocation','getActiveUniform','getAttribLocation','getActiveAttrib','vertexAttribPointer','vertexAttribIPointer','vertexAttribDivisor'] as const;
type Counts={calls:number;cpuMs:number;maxCpuMs:number};
type Hook={name:string;own:PropertyDescriptor|undefined;wrapper:Function};
export function createWarmupSubmissionTrace(gl:WebGL2RenderingContext,clock=()=>performance.now()){
 const phases:Record<string,Counts>={},grass:Record<string,Counts>={},framebuffers:Record<string,Counts>={};
 const marks:{name:string;sync:WebGLSync|null}[]=[],hooks:Hook[]=[],coverage:Record<string,string>={};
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
    const framebuffer=!!phase&&(name==='blitFramebuffer'||name==='bindFramebuffer');
    if(!grassDepth&&!framebuffer)return Reflect.apply(original,this,args);
    const firstBlit=framebuffer&&name==='blitFramebuffer'&&!blits.has(phase);
    if(firstBlit){blits.add(phase);mark(phase+':before-first-explicit-blit');}
    const start=time();try{return Reflect.apply(original,this,args);}finally{
     if(grassDepth)count(grass,name,start);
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
  grassDraw<T>(work:()=>T):T{
   const start=time();grassDraws++;grassDepth++;
   try{return work();}finally{grassDepth--;grassCpuMs+=Math.max(0,time()-start);}
  },
  detach(){for(const {name,own,wrapper} of hooks.splice(0).reverse())try{
   if(Object.getOwnPropertyDescriptor(gl,name)?.value===wrapper){if(own)Object.defineProperty(gl,name,own);else Reflect.deleteProperty(gl,name);}
  }catch{/* never replace another owner's hook */}},
  report(){return {phases,grass:{draws:grassDraws,directCpuMs:grassCpuMs,operations:grass},framebuffers,coverage,
   checkpoints:marks.map(({name,sync})=>({name,status:status(sync)})),note:'CPU timings and cumulative fences, not GPU stage duration; explicit first blit per phase only; implicit resolves unavailable.'};},
  release(){if(!gl.isContextLost())for(const {sync} of marks)if(sync)try{gl.deleteSync(sync);}catch{/* context can be lost during cleanup */}marks.length=0;}
 };
}
