import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {riverSkyGL,dayClouds,dayRiver} from './riverDay.mjs';
import {retainTabletDaylight} from './tabletDaylight.ts';
import {DAY_HDR,restoreSky} from './tabletSky.ts';
import {tabletSkyPixels} from './tabletSkyPixels.ts';

test('both daylight decoders retain the exact texels and linear interpolation weights for the entire sampled range',async()=>{
 const file=await readFile(new URL('../../public/'+DAY_HDR,import.meta.url));
 const buffer=new Uint8Array(file).buffer;
 const decoded=tabletSkyPixels(buffer);
 assert(decoded);
 const {hdr,bounded}=restoreSky(decoded);
 const probe=bounded.image.data!.slice();
 const fallback=new HDRLoader().setDataType(T.HalfFloatType).createDataTexture(buffer);
 for(const texture of [hdr,fallback]){
  const original=texture.image;
  assert(original.data instanceof Uint16Array);
  assert.equal(retainTabletDaylight(texture,false),false);
  assert.equal(texture.image,original);
  assert.equal(retainTabletDaylight(texture,true),true);
  const kept=texture.image;
  assert(kept.data instanceof Uint16Array);
  assert.equal(kept.width,original.width);assert.equal(kept.height,512);
  assert.equal(original.data.byteLength-kept.data.byteLength,8*1024*1024);
  assert.deepEqual(kept.data,original.data.subarray(0,kept.data.length));
  assert.equal(texture.flipY,true);assert.equal(texture.generateMipmaps,false);
  assert.equal(texture.minFilter,T.LinearFilter);assert.equal(texture.magFilter,T.LinearFilter);
  // At abs(y)=0 and 1, and between them, map UVs to pixel centers as
  // linear filtering does. flipY maps each tap to the indicated file row.
  for(let i=0;i<=65536;i++){
   const y=i/65536;
   const v=Math.fround(Math.asin(.048+y*.94)*.31831+.5);
   const local=Math.fround(2*v-1);
   const a:number=v*original.height-.5,b:number=local*kept.height-.5;
   assert(b>=0&&b<kept.height-1);
   assert.equal(a-Math.floor(a),b-Math.floor(b));
   for(let tap=0;tap<=1;tap++)
    assert.equal(original.height-1-Math.floor(a)-tap,kept.height-1-Math.floor(b)-tap);
  }
 }
 assert.deepEqual(bounded.image.data,probe);
 assert.match(riverSkyGL,/asin\(clamp\(\.048\+abs\(d.y\)\*\.94/);
 assert.match(riverSkyGL,/islandDayUpperHalf\?vec2\(uv.x,2\.\*uv.y-1\.\):uv/);
 assert.match(dayClouds,/vec2 st=vec2\(uv.x,2\.\*uv.y-1\.\)/);
 assert.match(dayRiver,/lakeRadiance\(lakeSkyUV\(ray\)\)/);
});

test('unexpected dimensions, filtering, orientation, data or mip chains keep the full daylight sampler',()=>{
 const data=new Uint16Array(2048*1024*4);
 for(const change of [
  {image:{width:1024,height:2048,data}}, {image:{width:2048,height:1024,data:data.subarray(4)}},
  {flipY:false},{minFilter:T.NearestFilter},{magFilter:T.NearestFilter},{generateMipmaps:true},
  {mipmaps:[{}]},{type:T.UnsignedByteType},{format:T.RGFormat},{anisotropy:4}
 ]){
  const t=new T.DataTexture(data,2048,1024,T.RGBAFormat,T.HalfFloatType);
  t.magFilter=t.minFilter=T.LinearFilter;t.flipY=true;
  Object.assign(t,change);
  const original=t.image;
  assert.equal(retainTabletDaylight(t,true),false);
  assert.equal(t.image,original);
 }
});
