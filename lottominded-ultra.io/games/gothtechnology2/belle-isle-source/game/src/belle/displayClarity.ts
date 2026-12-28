import type {WebGLRenderer} from 'three';

export const resolutionScale=(value:unknown)=>value==='native'?'native':'preset';
export const textureFiltering=(value:unknown)=>value==='16x'?'16x':'preset';

type SurfaceRenderer=Pick<WebGLRenderer,'capabilities'>;
const filtering=new WeakMap<SurfaceRenderer,number>();

/** Decide before the first upload. Deferred KTX2 and river textures use the
 * same limit without re-uploading already resident textures during a ride. */
export function configureSurfaceFiltering(renderer:SurfaceRenderer,choice:unknown){
 const maximum=renderer.capabilities.getMaxAnisotropy();
 const supported=Number.isFinite(maximum)?Math.max(1,Math.floor(maximum)):1;
 const value=Math.min(textureFiltering(choice)==='16x'?16:8,supported);
 filtering.set(renderer,value);
 return value;
}

export function surfaceAnisotropy(renderer:SurfaceRenderer){
 return filtering.get(renderer)??configureSurfaceFiltering(renderer,'preset');
}

/** The browser chooses the default framebuffer's MSAA sample count. Read it
 * once at startup, before any shadow, reflection or other target is bound. */
export function canvasSamples(gl:WebGLRenderingContext|WebGL2RenderingContext){
 if(!gl.getContextAttributes()?.antialias)return 0;
 const samples=gl.getParameter(gl.SAMPLES);
 return Number.isInteger(samples)&&samples>1?samples:0;
}

/** Bound the opt-in drawing buffer by the GPU and one 4K frame, in either orientation. */
export function nativePixelLimit(width:number,height:number,maxDimension:number){
 const w=Math.max(1,width),h=Math.max(1,height);
 return Math.min(maxDimension/Math.max(w,h),Math.sqrt((3840*2160)/(w*h)));
}

/** Moving between displays can change the DPR without a CSS resize. Each
 * query stops matching once, so follow the new display after every move. */
export function watchDisplayChanges(refresh:()=>void){
 let ratio=devicePixelRatio;
 const match=()=>matchMedia('(resolution: '+ratio+'dppx)');
 let query=match();
 const changed=()=>{
  if(ratio===devicePixelRatio)return;
  ratio=devicePixelRatio;
  query.removeEventListener('change',changed);
  query=match();
  query.addEventListener('change',changed);
  refresh();
 };
 query.addEventListener('change',changed);
 // Some Chromium display transitions silently change DPR without dispatching
 // either event. Check just the ratio once a second, outside the render loop.
 const fallback=window.setInterval(()=>{if(!document.hidden)changed();},1000);
 window.addEventListener('resize',refresh);
 window.addEventListener('pageshow',refresh);
 return ()=>{
  window.clearInterval(fallback);
  query.removeEventListener('change',changed);
  window.removeEventListener('resize',refresh);
  window.removeEventListener('pageshow',refresh);
 };
}
