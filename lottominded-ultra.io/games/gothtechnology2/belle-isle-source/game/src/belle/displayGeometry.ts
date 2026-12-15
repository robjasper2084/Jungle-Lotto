import type {Scene,WebGLRenderer} from 'three';
import {installSharedGeometryBuffers,type SharedGeometryBufferOptions} from './sharedGeometryBuffers.ts';

/** The Metal preflight has already submitted the original buffers. Keep
 * those bindings throughout the ride and avoid allocating a second pool. */
export function prepareDisplayGeometry(renderer:WebGLRenderer,scene:Scene,options:SharedGeometryBufferOptions,
 appleMetal:boolean,nativeDisplay:()=>boolean,quality:EventTarget){
 if(appleMetal)return;
 const buffers=installSharedGeometryBuffers(renderer,scene,options);
 if(nativeDisplay()){
  // Prepare shared pages only when a preset can actually draw them.
  const prepareAfterQualityChange=()=>{
   if(nativeDisplay())return;
   quality.removeEventListener('change',prepareAfterQualityChange);
   buffers.prepare();
  };
  quality.addEventListener('change',prepareAfterQualityChange);
 }else buffers.prepare();
 return buffers;
}
