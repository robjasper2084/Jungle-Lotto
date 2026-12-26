import {tabletSkyPixels} from './tabletSkyPixels.ts';

self.onmessage=async({data:url}:MessageEvent<string>)=>{
 try{
  const response=await fetch(url);
  if(!response.ok)throw Error('HDR preload failed');
  const pixels=tabletSkyPixels(await response.arrayBuffer());
  if(!pixels){self.postMessage(undefined);return;}
  self.postMessage(pixels,{transfer:[pixels.day.buffer,pixels.probe.buffer]});
 }catch{self.postMessage(undefined);}
};
