import {GraphicsRecovery,type GraphicsRecoveryHooks} from './graphicsRecovery.ts';

/** Only the game canvas owns this flow. Recovery preserves the ride; reload is
 * an explicit last resort, never a timer racing the browser's restoration. */
export function guardGraphics(canvas:HTMLCanvasElement,status:(message:string)=>void){
 let unlock:(()=>void)|undefined,queued:AbortController|undefined,disposed=false;
 const lifetime=new AbortController();
 let dialog:HTMLDialogElement|undefined,focusBefore:HTMLElement|null=null,reloading=false;
 const ready=()=>{unlock?.();unlock=undefined;};
 const recovery=new GraphicsRecovery(canvas,state=>{
  canvas.dataset.graphicsState=state.phase;canvas.dataset.graphicsGeneration=String(state.generation);
  canvas.dataset.graphicsLosses=String(state.losses);canvas.dataset.graphicsRecoveries=String(state.recoveries);
  if(state.phase==='ready'){
   dialog?.close();dialog?.remove();dialog=undefined;
   if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});focusBefore=null;
   return;
  }
  ready();queued?.abort();
  if(!dialog){
   focusBefore=document.activeElement instanceof HTMLElement?document.activeElement:null;
   dialog=document.createElement('dialog');dialog.className='graphics-recovery';
   dialog.setAttribute('aria-labelledby','graphics-recovery-title');dialog.setAttribute('aria-describedby','graphics-recovery-message');
   dialog.innerHTML='<section><small>SWOOP &nbsp; / &nbsp; BELLE ISLE</small><h2 id="graphics-recovery-title"></h2><p id="graphics-recovery-message" role="status" aria-live="polite"></p><div class="graphics-recovery-actions"><button type="button" data-retry>Retry graphics</button><button type="button" data-reload>Reload island</button></div></section>';
   dialog.querySelector<HTMLButtonElement>('[data-retry]')!.onclick=()=>recovery.retry();
   dialog.querySelector<HTMLButtonElement>('[data-reload]')!.onclick=()=>{
    if(document.hidden||reloading)return;reloading=true;recovery.dispose();ready();queued?.abort();location.reload();
   };
   dialog.oncancel=event=>event.preventDefault();document.body.append(dialog);
   // Existing game flows close their own dialogs in batches. Their completion
   // must not dismiss an active graphics interruption or strand blocked input.
   dialog.addEventListener('close',()=>queueMicrotask(()=>{
    if(!disposed&&!reloading&&recovery.blocked&&dialog?.isConnected&&!dialog.open)dialog.showModal();
   }));
  }
  const waiting=state.phase==='lost'||state.phase==='restoring';
  const title=waiting?'Restoring graphics':state.phase==='unavailable'?'Graphics unavailable':'Graphics interrupted';
  dialog.querySelector('h2')!.textContent=title;
  dialog.querySelector('p')!.textContent=waiting
   ? 'Your ride is paused while graphics recover. Your ride and graphics settings will stay the same.'
   : state.phase==='unavailable'
    ? 'Close any extra game tabs, then reload the island. If graphics are still unavailable, fully close and reopen your browser. Your graphics settings will stay the same.'
    : 'Graphics could not recover yet. Your ride is paused. Reloading the island will end this ride; your graphics settings will stay the same.';
  const retry=dialog.querySelector<HTMLButtonElement>('[data-retry]')!;
  const retryFocused=document.activeElement===retry;
  retry.hidden=!recovery.canRetry;
  // Configure visibility before native autofocus chooses its first control.
  if(!dialog.open)dialog.showModal();
  else if(retryFocused&&retry.hidden)dialog.querySelector<HTMLButtonElement>('[data-reload]')!.focus({preventScroll:true});
  status(title);
 });
 canvas.dataset.graphicsState='ready';
 const visible=()=>{if(document.hidden){ready();queued?.abort();}recovery.visibilityChanged();};
 document.addEventListener('visibilitychange',visible);
 const cancellationReason=(signal?:AbortSignal)=>(signal?.aborted?signal.reason:lifetime.signal.reason)??new Error('Graphics startup cancelled');
 // Listen directly to both owners without requiring newer signal combinators.
 function waitVisible(signal?:AbortSignal){
  if(signal?.aborted||lifetime.signal.aborted)return Promise.reject(cancellationReason(signal));
  if(!document.hidden)return Promise.resolve();
  return new Promise<void>((resolve,reject)=>{
   const clean=()=>{document.removeEventListener('visibilitychange',show);signal?.removeEventListener('abort',abort);lifetime.signal.removeEventListener('abort',abort);};
   const abort=()=>{clean();reject(cancellationReason(signal));};
   const show=()=>{if(!document.hidden){clean();resolve();}};
   document.addEventListener('visibilitychange',show);signal?.addEventListener('abort',abort,{once:true});
   if(signal!==lifetime.signal)lifetime.signal.addEventListener('abort',abort,{once:true});
  });
 }
 // Bound queued and held locks. A hidden tab must not retain GPU startup
 // ownership or begin a queued allocation burst while another game opens.
 async function acquire(signal?:AbortSignal){
  signal??=lifetime.signal;
  await waitVisible(signal);
  if(disposed||signal.aborted)throw cancellationReason(signal);
  if(!navigator.locks)return;
  status('Waiting for the graphics device');
  for(;;){
   if(disposed||signal.aborted)throw cancellationReason(signal);
   await waitVisible(signal);
   if(disposed||signal.aborted)throw cancellationReason(signal);
   const cancel=new AbortController();queued=cancel;
   const abort=()=>cancel.abort(signal?.reason);signal?.addEventListener('abort',abort,{once:true});
   let acquired=false,queueExpired=false;
   const timeout=setTimeout(()=>{queueExpired=true;cancel.abort();},60000);
   try{
    await new Promise<void>((resume,reject)=>{
     void navigator.locks.request('belle-graphics-startup',{signal:cancel.signal},()=>new Promise<void>(release=>{
      clearTimeout(timeout);acquired=true;queued=undefined;
      const heldTimer=setTimeout(ready,60000);
      const releaseOnAbort=()=>ready();
      unlock=()=>{clearTimeout(heldTimer);signal?.removeEventListener('abort',releaseOnAbort);release();};
      signal?.addEventListener('abort',releaseOnAbort,{once:true});
      if(disposed||document.hidden||signal?.aborted)ready();
      resume();
     })).catch(reject);
    });
   }catch(error){if(queueExpired||disposed||signal?.aborted||!document.hidden)throw error;}
   finally{clearTimeout(timeout);if(queued===cancel)queued=undefined;signal?.removeEventListener('abort',abort);}
   if(disposed||signal.aborted){ready();throw cancellationReason(signal);}
   if(acquired&&!document.hidden)return;
  }
 }
 const dispose=()=>{disposed=true;lifetime.abort(new DOMException('Graphics guard disposed','AbortError'));recovery.dispose();queued?.abort(lifetime.signal.reason);ready();document.removeEventListener('visibilitychange',visible);dialog?.close();dialog?.remove();};
 window.addEventListener('pagehide',event=>{if(!event.persisted)dispose();});
 return {acquire,ready,check:(gl:WebGLRenderingContext|WebGL2RenderingContext)=>recovery.check(gl),
  connect:(hooks:GraphicsRecoveryHooks)=>recovery.connect(hooks),startupFailed:(error:unknown)=>recovery.startupFailed(error),
  snapshot:()=>recovery.snapshot(),get blocked(){return recovery.blocked;},dispose};
}
