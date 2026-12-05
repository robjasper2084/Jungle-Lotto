// Only the main game canvas owns the recovery flow. Stale render targets
// cannot be reconstructed just by re-uploading Three's mesh buffers.
export function guardGraphics(canvas:HTMLCanvasElement,status:(message:string)=>void){
 let failed=false,unlock:(()=>void)|undefined;
 const ready=()=>{unlock?.();unlock=undefined};
 function lost(){
  if(failed)return;
  failed=true;ready();
  const key='belle-gpu-retry';
  let automatic=false;
  try{automatic=Date.now()-Number(sessionStorage.getItem(key))>120000}catch{}
  const dialog=document.createElement('dialog');
  dialog.className='graphics-recovery';
  dialog.innerHTML='<section><small>SWOOP &nbsp; / &nbsp; BELLE ISLE</small><h2>Graphics interrupted</h2><p></p><button type="button">Return to bridge</button></section>';
  dialog.querySelector('p')!.textContent=automatic?
   'Reopening the island when this tab is visible. The current ride will end.':
   'Close any extra game tabs, then reopen the island. Your graphics settings will stay the same.';
  let reloading=false;
  const retry=()=>{
   if(document.hidden||reloading)return;
   reloading=true;
   try{sessionStorage.setItem(key,String(Date.now()))}catch{}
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
 canvas.addEventListener('webglcontextcreationerror',lost);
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
    if(document.hidden||failed)ready();
    resume();
   })).catch(()=>resume());
  });
 }
 return {acquire,ready,check(gl:WebGLRenderingContext|WebGL2RenderingContext){
  if(!failed&&gl.isContextLost())lost();
  return !failed;
 }};
}
