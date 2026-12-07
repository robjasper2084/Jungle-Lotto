import type {Camera,Object3D,Scene,WebGLRenderer} from 'three';
import {captureStartupContext,checkStartupAbort,checkStartupContext,StartupContextError,warmObjectTextures} from './startupWork.ts';

type RemoteRenderer=Pick<WebGLRenderer,'compile'|'properties'|'getContext'|'domElement'|'initTexture'>;
type RemoteProgram={program:WebGLProgram;getUniforms():unknown};
export type RemoteModelPreparationOptions={signal?:AbortSignal;timeoutMs?:number};

function abortable<T>(ready:Promise<T>,signal:AbortSignal):Promise<T>{
 return new Promise<T>((resolve,reject)=>{
  const abort=()=>{signal.removeEventListener('abort',abort);reject(signal.reason);};
  signal.addEventListener('abort',abort,{once:true});
  if(signal.aborted)abort();
  ready.then(value=>{signal.removeEventListener('abort',abort);resolve(value);},error=>{signal.removeEventListener('abort',abort);reject(error);});
 });
}

/** Live multiplayer preparation owns only this model's programs. It never
 * changes shared lights, visibility, scene membership or the gameplay loop. */
export async function prepareRemoteModel(renderer:RemoteRenderer,model:Object3D,camera:Camera,scene:Scene,
 {signal,timeoutMs=45_000}:RemoteModelPreparationOptions={}):Promise<void>{
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>120_000)throw new Error('Invalid remote model preparation deadline');
 checkStartupAbort(signal);
 const stamp=captureStartupContext(renderer),cancel=new AbortController(),deadline=performance.now()+timeoutMs;
 const expired=()=>new Error('Remote model preparation exceeded its deadline');
 const check=()=>{
  checkStartupAbort(cancel.signal);checkStartupContext(renderer,stamp,'remote model preparation');
  if(performance.now()>=deadline)throw expired();
 };
 const abort=()=>cancel.abort(signal?.reason);
 signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 const unsubscribe=stamp.epoch?.subscribe(()=>cancel.abort(new StartupContextError('changed','remote model preparation')));
 const deadlineTimer=setTimeout(()=>cancel.abort(expired()),timeoutMs);
 const wait=(milliseconds:number)=>new Promise<void>((resolve,reject)=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  const clean=()=>{clearTimeout(timer);cancel.signal.removeEventListener('abort',stop);};
  const stop=()=>{clean();reject(cancel.signal.reason);};
  cancel.signal.addEventListener('abort',stop,{once:true});
  if(cancel.signal.aborted)stop();else timer=setTimeout(()=>{clean();resolve();},milliseconds);
 });
 try{
  check();
  // A cancelled upload checks its signal before its next native call. Attach
  // both outcomes even when cancellation releases the remote loader first.
  await abortable(warmObjectTextures(renderer,model,cancel.signal),cancel.signal);check();
  const gl=renderer.getContext();check();
  const parallel=gl.getExtension('KHR_parallel_shader_compile');check();
  const materials=renderer.compile(model,camera,scene);check();
  const pending=new Map<WebGLProgram,RemoteProgram>();
  for(const material of materials){
   check();
   const owned=renderer.properties.get(material) as {programs?:Map<string,RemoteProgram>};
   if(!owned.programs?.size)throw new Error('Remote model shader programs are unavailable');
   // A material can be shared by ordinary/instanced meshes or produce both
   // DoubleSide passes. currentProgram alone loses those nonfinal variants.
   for(const entry of owned.programs.values())pending.set(entry.program,entry);
  }
  check();gl.flush();check();
  // Match Three's no-KHR head start without leaving its unowned cache timer.
  if(!parallel&&pending.size){await wait(10);check();}
  while(pending.size){
   let sliceStart=performance.now();
   for(const [handle,entry] of pending){
    check();
    const complete=!parallel||gl.getProgramParameter(handle,parallel.COMPLETION_STATUS_KHR);check();
    if(complete){
     const linked=gl.getProgramParameter(handle,gl.LINK_STATUS);check();
     if(!linked)throw new Error('Remote model shader failed to link');
     entry.getUniforms();check();pending.delete(handle);
    }
    if(performance.now()-sliceStart>=8){await wait(0);check();sliceStart=performance.now();}
   }
   if(pending.size){await wait(10);check();}
  }
  check();
 }finally{
  clearTimeout(deadlineTimer);unsubscribe?.();signal?.removeEventListener('abort',abort);
 }
}
