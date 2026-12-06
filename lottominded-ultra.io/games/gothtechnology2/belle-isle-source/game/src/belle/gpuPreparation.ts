import type {WebGLRenderer} from 'three';
import {captureStartupContext,checkStartupAbort,checkStartupContext,StartupContextError} from './startupWork.ts';

type PreparationRenderer=Pick<WebGLRenderer,'getContext'>&Partial<Pick<WebGLRenderer,'domElement'>>;
export type GpuPreparationOptions={signal?:AbortSignal;timeoutMs?:number;stage?:string};

/** Retire already-submitted loading/recovery work before another pass begins.
 * Polling is nonblocking and independent of animation-frame delivery. A deadline
 * is failure, never permission to queue more work behind an unfinished pass. */
export function waitForGpuPreparation(renderer:PreparationRenderer,{signal,timeoutMs=45_000,stage='graphics preparation'}:GpuPreparationOptions={}):Promise<void>{
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>120_000)return Promise.reject(new Error('Invalid GPU preparation deadline'));
 return new Promise<void>((resolve,reject)=>{
  const stamp=captureStartupContext(renderer),gl=renderer.getContext() as WebGL2RenderingContext,deadline=performance.now()+timeoutMs;
  let fence:WebGLSync|null=null,settled=false;
  let pollTimer:ReturnType<typeof setTimeout>|undefined,deadlineTimer:ReturnType<typeof setTimeout>|undefined,unsubscribe:(()=>void)|undefined;
  const expired=()=>new Error('GPU work did not finish before the '+stage+' deadline');
  const check=()=>{
   checkStartupAbort(signal);checkStartupContext(renderer,stamp,stage);
   if(performance.now()>=deadline)throw expired();
  };
  const finish=(error?:unknown)=>{
   if(settled)return;settled=true;
   clearTimeout(pollTimer);clearTimeout(deadlineTimer);unsubscribe?.();signal?.removeEventListener('abort',abort);
   const owned=fence;fence=null;
   if(owned){
    try{
     // A restored context can reuse the same JavaScript GL object. Its epoch,
     // not that object's identity alone, decides whether this sync is ours.
     checkStartupContext(renderer,stamp,stage);gl.deleteSync(owned);
    }catch(cleanupError){if(error===undefined)error=cleanupError;}
   }
   if(error===undefined){try{check();}catch(finalError){error=finalError;}}
   if(error===undefined)resolve();else reject(error);
  };
  const abort=()=>finish(signal?.reason??new DOMException('GPU preparation cancelled','AbortError'));
  const poll=()=>{
   pollTimer=undefined;
   try{
    check();const status=gl.clientWaitSync(fence!,0,0);check();
    if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED){finish();return;}
    if(status!==gl.TIMEOUT_EXPIRED)throw new Error('GPU fence failed during '+stage);
    pollTimer=setTimeout(poll,10);
   }catch(error){finish(error);}
  };
  try{
   check();fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);check();
   if(!fence)throw new Error('GPU fence unavailable during '+stage);
   gl.flush();check();
   signal?.addEventListener('abort',abort,{once:true});
   unsubscribe=stamp.epoch?.subscribe(()=>finish(new StartupContextError('changed',stage)));
   deadlineTimer=setTimeout(()=>finish(expired()),Math.max(0,deadline-performance.now()));
   poll();
  }catch(error){finish(error);}
 });
}
