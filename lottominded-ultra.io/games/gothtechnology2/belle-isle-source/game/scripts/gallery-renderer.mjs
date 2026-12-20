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

// Guide travel can finish before the separate Yacht Club dock load. Count
// frames only after that dock is visible, within the existing arrival wait.
export function yachtClubFrames(page){
 let first;
 return async()=>{
  const frame=await page.locator('#game').evaluate(canvas=>{
   const gl=canvas.getContext('webgl2');
   if(!gl||gl.isContextLost())throw Error('Yacht Club WebGL context lost during dock verification');
   if(document.documentElement.dataset.berth0!=='moored')return null;
   return Number(document.querySelector('#profile')?.dataset.activeFrames);
  });
  if(!Number.isFinite(frame)){first=undefined;return 0;}
  if(first===undefined||frame<first)first=frame;
  return frame-first;
 };
}

// Playwright serializes this function into the game page. Poll the fence
// independently of Chrome's paint schedule, then require two real paints.
export function waitForGalleryFrame(canvas){
 return new Promise((resolve,reject)=>{
  const gl=canvas.getContext('webgl2');
  if(!gl||gl.isContextLost())return reject(Error('Gallery WebGL2 context unavailable'));
  const began=performance.now(),sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!sync)return reject(Error('Gallery GPU fence allocation failed'));
  let timer,deadline,raf,polls=0,paints=0,fenceMs=null,settled=false;
  const elapsed=()=>performance.now()-began;
  const finish=error=>{
   if(settled)return;
   settled=true;
   clearTimeout(timer);clearTimeout(deadline);
   if(raf!==undefined)cancelAnimationFrame(raf);
   canvas.removeEventListener('webglcontextlost',lost);
   try{if(!gl.isContextLost())gl.deleteSync(sync);}catch(cleanup){error??=String(cleanup);}
   const elapsedMs=elapsed();
   if(error)return reject(Error('Gallery '+error+' after '+Math.round(elapsedMs)+' ms, polls='+polls+', paints='+paints));
   resolve({gpuFence:true,elapsedMs,fenceMs,polls,paints});
  };
  const lost=()=>finish('WebGL context lost');
  const expired=()=>finish(fenceMs===null?'GPU fence timed out':'presentation timed out');
  const valid=()=>{
   if(settled)return false;
   if(gl.isContextLost()){lost();return false;}
   if(elapsed()>=60000){expired();return false;}
   return true;
  };
  const paint=()=>{
   if(!valid())return;
   if(++paints===2)finish();
   else raf=requestAnimationFrame(paint);
  };
  const poll=()=>{
   if(!valid())return;
   try{
    polls++;
    const result=gl.clientWaitSync(sync,0,0);
    if(!valid())return;
    if(result===gl.TIMEOUT_EXPIRED){timer=setTimeout(poll,16);return;}
    if(result===gl.WAIT_FAILED)return finish('GPU fence wait failed');
    if(result!==gl.ALREADY_SIGNALED&&result!==gl.CONDITION_SATISFIED)return finish('unexpected GPU fence result '+result);
    fenceMs=elapsed();raf=requestAnimationFrame(paint);
   }catch(error){finish(String(error));}
  };
  canvas.addEventListener('webglcontextlost',lost);
  deadline=setTimeout(expired,60000);
  try{gl.flush();poll();}catch(error){finish(String(error));}
 });
}
