import * as T from 'three';
import {SKY_PROBE_HEIGHT,SKY_PROBE_WIDTH} from './skyProbe.ts';

export const DAY_HDR='./belle/environment/kloppenheim-06-2k.hdr';
export type SkyPixels={width:number;height:number;day:Uint16Array;probe:Uint16Array};

export function restoreSky({width,height,day,probe}:SkyPixels){
 const texture=(data:Uint16Array,w:number,h:number)=>{
  const t=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  t.colorSpace=T.LinearSRGBColorSpace;t.flipY=true;
  t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;
  return t;
 };
 const hdr=texture(day,width,height),bounded=texture(probe,SKY_PROBE_WIDTH,SKY_PROBE_HEIGHT);
 bounded.mapping=T.EquirectangularReflectionMapping;
 return {hdr,bounded};
}

// Decode during the film without creating a graphics context. Never wait for a
// speculative job at handoff if the browser blocks worker creation or fetching.
let pending:Promise<SkyPixels|undefined>|undefined;
export function primeTabletSky(){
 if(pending||typeof Worker==='undefined')return;
 pending=new Promise(resolve=>{
  let worker:Worker|undefined;
  const finish=(pixels?:SkyPixels)=>{
   clearTimeout(timer);worker?.terminate();resolve(pixels);
  };
  const timer=setTimeout(()=>finish(),15000);
  try{
   worker=new Worker(new URL('./tabletSky.worker.ts',import.meta.url),{type:'module'});
   worker.onmessage=({data}:MessageEvent<SkyPixels|undefined>)=>finish(data);
   worker.onerror=worker.onmessageerror=()=>finish();
   // Worker fetch bypasses Three's URL modifier. Resolve the same asset as the fallback loader.
   worker.postMessage(new URL(T.DefaultLoadingManager.resolveURL(DAY_HDR),document.baseURI).href);
  }catch{finish();}
 });
}
export async function takeTabletSky(){
 const job=pending;pending=undefined;
 const pixels=await job;
 return pixels&&restoreSky(pixels);
}
