import {REVISION,ShaderChunk} from 'three';

// Some iPad Metal translations turn sampleIndex into a thread int reference.
// The ten PCF calls in r185 pass integer literals, which cannot bind to it.
// Specialize only those two integer inputs, keeping the original floating
// point expressions, per-pixel rotation, tap order and hardware filtering.
export function tabletShadowChunk(source:string){
 const fn=/vec2 vogelDiskSample\( int sampleIndex, int samplesCount, float phi \) \{([^{}]+)\}/;
 const match=fn.exec(source);
 if(!match||!match[1].includes('float( sampleIndex )')||!match[1].includes('float( samplesCount )'))return source;
 let out=source,helpers='';
 for(let i=0;i<5;i++){
  const call='vogelDiskSample( '+i+', 5, phi )';
  if(out.split(call).length!==3)return source;
  const name='belleVogelSample'+i;
  const body=match[1].replace(/\bsampleIndex\b/g,String(i)).replace(/\bsamplesCount\b/g,'5');
  helpers+='vec2 '+name+'( float phi ) {'+body+'}\n';
  out=out.replaceAll(call,name+'( phi )');
 }
 out=out.replace(fn,helpers);
 return out.includes('vogelDiskSample')?source:out;
}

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
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost()});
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
   if(vertex&&fragment&&vertex.precision>0&&fragment.precision>0&&!gl.isContextLost()){
    if(REVISION==='185')ShaderChunk.shadowmap_pars_fragment=tabletShadowChunk(ShaderChunk.shadowmap_pars_fragment);
    return;
   }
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
 // A replacement tab can start allocating a second island while Chrome
 // still owns the first drawing buffer. Retire only a departing document.
 // A persisted page must resume with the same renderer and GPU resources.
 function releaseOnExit(renderer:{setAnimationLoop:(callback:null)=>void;dispose:()=>void;forceContextLoss:()=>void}){
  const exit=(event:PageTransitionEvent)=>{
   if(event.persisted||retired)return;
   window.removeEventListener('pagehide',exit);
   pageHidden(renderer);
  };
  window.addEventListener('pagehide',exit);
 }
 // Safari can keep the old document and its GPU allocations when leaving
 // through the back/forward cache. Retire the context on actual navigation.
 // A visibility change alone must not interrupt the current ride.
 function pageHidden(renderer:Pick<import('three').WebGLRenderer,'setAnimationLoop'|'dispose'|'forceContextLoss'>){
  if(retired)return;
  retired=true;
  try{renderer.setAnimationLoop(null);}
  finally{
   try{renderer.dispose();}
   finally{
    try{if(!failed)renderer.forceContextLoss();}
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
