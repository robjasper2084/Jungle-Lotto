import type {WebGLRenderer} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
import {beginWarmupProgramBatch,type PendingShadowProgram} from './shadowProgramReadiness.ts';

/** Observe the exact original render passes, including render targets and the
 * screen composite. Never substitute compile() or change the framebuffer.
 * Call only inside a user-requested loading/preparation boundary. */
export async function prepareActualRenderPasses(renderer:WebGLRenderer,draw:()=>void,assertActive:()=>void){
 const gl=renderer.getContext() as WebGL2RenderingContext;
 const batch=beginWarmupProgramBatch(renderer.domElement,gl,()=>renderer.getContext(),()=>{assertActive();return renderer.info.programs??[];});
 const assertCurrent=()=>{assertActive();batch.assertCurrent();};
 const original=renderer.renderBufferDirect;
 const remember=(value:unknown)=>{
  if(!value||typeof value!=='object')return;
  const entry=value as Partial<PendingShadowProgram>;
  if(entry.program&&typeof entry.getUniforms==='function')batch.remember(entry as PendingShadowProgram);
 };
 const observe:WebGLRenderer['renderBufferDirect']=function(this:WebGLRenderer,view,scene,geometry,material,object,group){
  assertCurrent();const before=renderer.info.programs?.length??0;
  original.call(this,view,scene,geometry,material,object,group);assertCurrent();
  remember((renderer.properties.get(material) as {currentProgram?:unknown}|undefined)?.currentProgram);
  const programs=renderer.info.programs??[];
  for(let i=before;i<programs.length;i++)remember(programs[i]);
 };
 let gate:GpuFrameGate|undefined;
 try{
  assertCurrent();renderer.renderBufferDirect=observe;
  try{draw();assertCurrent();}finally{renderer.renderBufferDirect=original;}
  const count=await batch.finish();assertCurrent();
  if(count===0)throw Error('Render preparation did not observe a live shader program');
  gate=new GpuFrameGate(gl);
  if(!gate.submitted())throw Error('Render preparation GPU fence was not submitted');
  const deadline=performance.now()+3000;
  while(!gate.ready()){
   assertCurrent();if(performance.now()>=deadline)throw Error('Render preparation GPU fence timed out');
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
  }
  assertCurrent();return count;
 }finally{
  try{if(gate){let current=true;try{batch.assertCurrent();}catch{current=false;}if(current)gate.clear();else gate.forgetLostContext();}}
  finally{batch.dispose();}
 }
}
