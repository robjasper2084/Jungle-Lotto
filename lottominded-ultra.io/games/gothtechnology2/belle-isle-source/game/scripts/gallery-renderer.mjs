/** Keep the desktop visual acceptance on the same Metal backend used for
 * sustained rides. Phone visual coverage can still use the software lane. */
export const galleryNeedsMetal=process.env.ENV_GALLERY_REQUIRE_METAL==='1';

export function launchGalleryBrowser(chromium,softwareChannel){
 return chromium.launch(galleryNeedsMetal
  ? {channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']}
  : {channel:softwareChannel,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
}

export async function galleryRenderer(page){
 const renderer=await page.locator('#game').evaluate(canvas=>{
  const gl=canvas.getContext('webgl2');
  if(!gl||gl.isContextLost())return null;
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));
 });
 if(!renderer)throw Error('Gallery requires an active WebGL2 canvas');
 if(galleryNeedsMetal&&(!/Metal/i.test(renderer)||/SwiftShader|llvmpipe|software rasterizer/i.test(renderer)))
  throw Error('The desktop gallery requires Chrome on Metal. Actual renderer: '+renderer);
 return renderer;
}

// Do not let a reload replace the document that lost its main canvas.
// Capture the failure on the host before Playwright waits on stale controls.
export async function observeGameContext(page,onLoss){
 page.on('crash',()=>onLoss({event:'page-crash'}));
 await page.exposeBinding('__belleGalleryCaptureLost',({frame},snapshot)=>{
  if(frame===page.mainFrame())onLoss(snapshot);
 });
 await page.addInitScript(()=>{
  if(window!==window.top)return;
  const observe=event=>{
   const canvas=event.target;
   if(!(canvas instanceof HTMLCanvasElement)||canvas.id!=='game')return;
   const read=id=>document.getElementById(id)?.value;
   const profile=document.getElementById('profile')?.dataset;
   void window.__belleGalleryCaptureLost({
    event:event.type,status:event.statusMessage||'',width:canvas.width,height:canvas.height,
    visible:document.visibilityState,quality:read('quality'),fps:read('fps'),skyHour:read('sky-hour'),
    activeFrames:profile?.activeFrames,displayedQuality:profile?.quality,
    dialogs:Array.from(document.querySelectorAll('dialog[open]'),d=>d.id||d.className)
   }).catch(()=>{});
  };
  document.addEventListener('webglcontextlost',observe,true);
  document.addEventListener('webglcontextcreationerror',observe,true);
 });
}

// This self-contained function runs in the game document via Playwright.
export function proveGalleryFrame(canvas){
 return new Promise((resolve,reject)=>{
  const gl=canvas.getContext('webgl2');
  if(!gl||gl.isContextLost())return reject(Error('Real WebGL renderer unavailable'));
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0),began=performance.now();
  if(!sync)return reject(Error('GPU fence unavailable'));
  let polls=0,disposed=false;
  const release=()=>{if(!disposed){disposed=true;gl.deleteSync(sync);}};
  function fail(reason){
   release();
   reject(Error('GPU-frame proof '+reason+' after '+polls+' polls and '+Math.round(performance.now()-began)+' ms'));
  }
  function presented(){
   if(gl.isContextLost())return fail('lost context before presentation');
   resolve({gpuFence:true,elapsedMs:performance.now()-began,polls});
  }
  function poll(){
   try{
    if(gl.isContextLost())return fail('lost context');
    if(performance.now()-began>60000)return fail('timed out');
    polls++;
    const status=gl.clientWaitSync(sync,0,0);
    if(gl.isContextLost())return fail('lost context while waiting');
    if(status===gl.WAIT_FAILED)return fail('WAIT_FAILED');
    if(performance.now()-began>60000)return fail('timed out');
    if(status===gl.TIMEOUT_EXPIRED)return requestAnimationFrame(poll);
    if(status!==gl.CONDITION_SATISFIED&&status!==gl.ALREADY_SIGNALED)return fail('unexpected fence status '+status);
    release();
    requestAnimationFrame(()=>requestAnimationFrame(presented));
   }catch(error){fail('driver exception '+String(error));}
  }
  try{gl.flush();poll();}catch(error){fail('flush exception '+String(error));}
 });
}
