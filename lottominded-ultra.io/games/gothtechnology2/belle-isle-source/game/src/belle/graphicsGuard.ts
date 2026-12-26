// Only the main game canvas owns the recovery flow. Stale render targets
// cannot be reconstructed just by re-uploading Three's mesh buffers.
export function guardGraphics(canvas:HTMLCanvasElement,status:(message:string)=>void){
 let failed=false,retired=false,unlock:(()=>void)|undefined;
 const key='belle-gpu-retry',pendingKey='belle-gpu-retry-awaiting-frame';
 const ready=()=>{unlock?.();unlock=undefined};
 function lost(creationFailed=false){
  if(failed||retired)return;
  failed=true;ready();
  let automatic=false;
  // Do not repeatedly create contexts after the browser rejects creation.
  // A reload remains unconfirmed until the replacement actually renders.
  try{automatic=!creationFailed&&!sessionStorage.getItem(pendingKey)&&Date.now()-Number(sessionStorage.getItem(key))>120000}catch{}
  const dialog=document.createElement('dialog');
  dialog.className='graphics-recovery';
  dialog.innerHTML='<section><small>SWOOP &nbsp; / &nbsp; BELLE ISLE</small><h2>Graphics interrupted</h2><p></p><button type="button">Return to bridge</button></section>';
  dialog.querySelector('p')!.textContent=automatic?
   'Reopening the island when this tab is visible. The current ride will end.':
   'Close any extra game tabs, then reopen the island. Your graphics settings will stay the same.';
  let reloading=false;
  const retry=()=>{
   if(retired||document.hidden||reloading)return;
   reloading=true;
   document.removeEventListener('visibilitychange',retry);
   try{sessionStorage.setItem(pendingKey,'1');sessionStorage.setItem(key,String(Date.now()))}catch{}
   location.reload();
  };
  dialog.querySelector('button')!.onclick=retry;
  dialog.oncancel=e=>e.preventDefault();
  document.body.append(dialog);dialog.showModal();
  if(automatic)setTimeout(()=>{
   if(document.hidden)document.addEventListener('visibilitychange',retry);
   else retry();
  },2500);
 }
 canvas.addEventListener('webglcontextlost',e=>{
  // A retired page must not opt its deliberately lost context into recovery.
  if(retired)return;
  e.preventDefault();lost();
 });
 canvas.addEventListener('webglcontextcreationerror',()=>lost(true));
 // Safari can return a WebGL2 context before precision queries are usable.
 // Match Three's canvas attributes and let Three reuse this same context.
 // Never drop MSAA or select a lower precision while the GPU is starting.
 async function checkTabletPrecision(antialias:boolean){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias,powerPreference:'high-performance'});
  if(!gl){lost(true);throw Error('Unable to create the iPad graphics context.');}
  for(let attempt=0;attempt<5;attempt++){
   if(failed||retired||gl.isContextLost())break;
   const vertex=gl.getShaderPrecisionFormat(gl.VERTEX_SHADER,gl.HIGH_FLOAT);
   const fragment=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT);
   if(vertex&&fragment&&vertex.precision>0&&fragment.precision>0&&!gl.isContextLost())return;
   if(attempt<4)await new Promise(resolve=>setTimeout(resolve,100));
  }
  lost();
  throw Error('The iPad graphics device could not initialize high precision shaders.');
 }
 // Limit concurrent cold GPU allocations. Hidden/frozen tabs must not
 // retain the lock and prevent other tabs from opening the island.
 async function acquire(){
  if(!navigator.locks)return;
  status('Waiting for the graphics device');
  await new Promise<void>(resume=>{
   void navigator.locks.request('belle-graphics-startup',()=>new Promise<void>(release=>{
    const hidden=()=>{if(document.hidden)ready()};
    const timer=setTimeout(ready,60000);
    unlock=()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',hidden);release()};
    document.addEventListener('visibilitychange',hidden);
    if(document.hidden||failed||retired)ready();
    resume();
   })).catch(()=>resume());
  });
 }
 // Desktop pages resume from BFCache in place. A cached iPad page instead
 // gives up its WebGL resources and reloads once if the user navigates back.
 type DepartingRenderer=Pick<import('three').WebGLRenderer,'setAnimationLoop'|'dispose'|'forceContextLoss'>;
 type TabletContext=Pick<WebGLRenderingContext,'isContextLost'>;
 function releaseOnExit(renderer:DepartingRenderer,tabletContext?:TabletContext,releaseScene?:()=>void){
  const exit=(event:PageTransitionEvent)=>{
   if((event.persisted&&!tabletContext)||retired)return;
   window.removeEventListener('pagehide',exit);
   pageHidden(renderer,tabletContext,releaseScene);
  };
  window.addEventListener('pagehide',exit);
  if(tabletContext)window.addEventListener('pageshow',event=>pageShown(event.persisted));
 }
 // Safari can keep the old document and its GPU allocations when leaving
 // through the back/forward cache. Retire the context on actual navigation.
 // A visibility change alone must not interrupt the current ride.
 function pageHidden(renderer:DepartingRenderer,tabletContext?:TabletContext,releaseScene?:()=>void){
  if(retired)return;
  retired=true;
  try{renderer.setAnimationLoop(null);}
  finally{
   let release=!failed;
   // Three's forceContextLoss is a no-op without WEBGL_lose_context. Drop
   // the departing tablet's full-size drawable independently. Never request
   // another context or resize a context WebKit has already lost.
   if(tabletContext&&release)try{
    release=!tabletContext.isContextLost();
    if(release){
     try{releaseScene?.();}finally{canvas.width=1;canvas.height=1;}
    }
   }catch{/* A rejected resize must not prevent disposal and unlock. */}
   try{renderer.dispose();}
   finally{
    try{if(release)renderer.forceContextLoss();}
    finally{ready();}
   }
  }
 }
 let reopening=false;
 function pageShown(persisted:boolean,reload=()=>location.reload()){
  if(!persisted||!retired||reopening)return;
  reopening=true;
  reload();
 }
 return {acquire,checkTabletPrecision,ready,releaseOnExit,pageHidden,pageShown,presented(gl:WebGLRenderingContext|WebGL2RenderingContext){
  if(failed||gl.isContextLost())return;
  try{sessionStorage.removeItem(pendingKey)}catch{}
 },check(gl:WebGLRenderingContext|WebGL2RenderingContext){
  if(!failed&&gl.isContextLost())lost();
  return !failed&&!retired;
 }};
}
