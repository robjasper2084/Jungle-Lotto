import type {Scene,WebGLRenderer} from 'three';
import {installSharedGeometryBuffers,type SharedGeometryBufferOptions} from './sharedGeometryBuffers.ts';

/** The Metal preflight has already submitted the original buffers. Keep
 * those bindings throughout the ride and avoid allocating a second pool. */
export function prepareDisplayGeometry(renderer:WebGLRenderer,scene:Scene,options:SharedGeometryBufferOptions,
 appleMetal:boolean,nativeIpadHigh:()=>boolean,quality:EventTarget){
 if(appleMetal)return;
 const buffers=installSharedGeometryBuffers(renderer,scene,options);
 if(nativeIpadHigh()){
  // The tablet's High preset uses the authored buffers. Prepare shared pages
  // only when the player first selects a preset that can draw them.
  const prepareAfterQualityChange=()=>{
   if(nativeIpadHigh())return;
   quality.removeEventListener('change',prepareAfterQualityChange);
   buffers.prepare();
  };
  quality.addEventListener('change',prepareAfterQualityChange);
 }else buffers.prepare();
 return buffers;
}
