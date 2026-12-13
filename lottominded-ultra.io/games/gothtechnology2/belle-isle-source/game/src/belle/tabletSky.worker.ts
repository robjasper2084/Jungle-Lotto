import {HalfFloatType} from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {boundedSkyProbe} from './skyProbe.ts';
import type {SkyPixels} from './tabletSky.ts';

self.onmessage=async({data:url}:MessageEvent<string>)=>{
 try{
  const response=await fetch(url);
  if(!response.ok)throw Error('HDR preload failed');
  const hdr=new HDRLoader().setDataType(HalfFloatType).createDataTexture(await response.arrayBuffer());
  const {width,height}=hdr.image;
  const day=hdr.image.data as Uint16Array,probe=boundedSkyProbe(hdr).image.data as Uint16Array;
  self.postMessage({width,height,day,probe} satisfies SkyPixels,{transfer:[day.buffer,probe.buffer]});
 }catch{self.postMessage(undefined);}
};
