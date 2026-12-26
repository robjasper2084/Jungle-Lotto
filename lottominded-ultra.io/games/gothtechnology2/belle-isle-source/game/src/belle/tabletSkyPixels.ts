import {DataUtils} from 'three';
import {SKY_PROBE_HEIGHT,SKY_PROBE_WIDTH} from './skyProbe.ts';
import type {SkyPixels} from './tabletSky.ts';

/** Fast path for the exact 2K daylight asset. Other headers, dimensions or
 * encodings retain the main loader. Keep only one planar RGBE row alongside
 * the two output buffers, and round to half before filtering as in HDRLoader. */
export function tabletSkyPixels(buffer:ArrayBuffer):SkyPixels|undefined{
 const header='#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1024 +X 2048\n';
 const width=2048,height=1024,bytes=new Uint8Array(buffer);
 if(width!==4*SKY_PROBE_WIDTH||height!==4*SKY_PROBE_HEIGHT)return;
 for(let i=0;i<header.length;i++)if(bytes[i]!==header.charCodeAt(i))return;
 const day=new Uint16Array(width*height*4),probe=new Uint16Array(SKY_PROBE_WIDTH*SKY_PROBE_HEIGHT*4);
 const row=new Uint8Array(4*width),sums=new Float64Array(SKY_PROBE_WIDTH*4);
 // RGBE has only 256 possible channel values per exponent. Use the
 // loader's exact scale, saturation and half-float conversion for each.
 const half=new Uint16Array(65536),linear=new Float32Array(65536);
 for(let e=0;e<256;e++){
  const scale=Math.pow(2,e-128)/255;
  for(let c=0;c<256;c++){
   const i=e*256+c;
   half[i]=DataUtils.toHalfFloat(Math.min(65504,c*scale));
   linear[i]=DataUtils.fromHalfFloat(half[i]);
  }
 }
 const opaque=DataUtils.toHalfFloat(1);
 let cursor=header.length,pixel=0,output=0;
 for(let y=0;y<height;y++){
  if(bytes[cursor++]!==2||bytes[cursor++]!==2||bytes[cursor++]!==8||bytes[cursor++]!==0)return;
  for(let i=0;i<row.length;){
   const token=bytes[cursor++],count=token>128?token-128:token;
   if(!count||i+count>row.length)return;
   if(token>128){
    if(cursor>=bytes.length)return;
    row.fill(bytes[cursor++],i,i+count);
   }else{
    if(cursor+count>bytes.length)return;
    row.set(bytes.subarray(cursor,cursor+count),i);cursor+=count;
   }
   i+=count;
  }
  // Visit each 4x4 box in the same row-major order as boundedSkyProbe.
  for(let x=0;x<width;x++){
   const exponent=row[3*width+x]*256,bin=x&~3;
   const r=exponent+row[x],g=exponent+row[width+x],b=exponent+row[2*width+x];
   day[pixel++]=half[r];day[pixel++]=half[g];day[pixel++]=half[b];day[pixel++]=opaque;
   sums[bin]+=linear[r];sums[bin+1]+=linear[g];sums[bin+2]+=linear[b];
  }
  if((y&3)===3){
   for(let i=0;i<sums.length;i+=4){
    probe[output++]=DataUtils.toHalfFloat(sums[i]/16);
    probe[output++]=DataUtils.toHalfFloat(sums[i+1]/16);
    probe[output++]=DataUtils.toHalfFloat(sums[i+2]/16);
    probe[output++]=opaque;
   }
   sums.fill(0);
  }
 }
 if(cursor!==bytes.length)return;
 return {width,height,day,probe};
}
