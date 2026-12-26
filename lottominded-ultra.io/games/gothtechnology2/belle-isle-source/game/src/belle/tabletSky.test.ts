import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {boundedSkyProbe} from './skyProbe.ts';
import {tabletSkyPixels} from './tabletSkyPixels.ts';
import {primeTabletSky,restoreSky,takeTabletSky,DAY_HDR,type SkyPixels} from './tabletSky.ts';

test('worker transfers unchanged day HDR and filtered half floats with identical sampling',async t=>{
 const file=await readFile(new URL('../../public/'+DAY_HDR,import.meta.url));
 const reference=new HDRLoader().setDataType(T.HalfFloatType).createDataTexture(new Uint8Array(file).buffer);
 const filtered=boundedSkyProbe(reference);
 let result:SkyPixels|undefined;
 const scope={onmessage:undefined as unknown as (event:{data:string})=>Promise<void>,
  postMessage(data:SkyPixels,options:StructuredSerializeOptions){result=structuredClone(data,options);}};
 Object.assign(globalThis,{self:scope});t.after(()=>{Reflect.deleteProperty(globalThis,'self');});
 t.mock.method(globalThis,'fetch',async()=>new Response(new Uint8Array(file)));
 await import('./tabletSky.worker.ts');
 await scope.onmessage({data:DAY_HDR});
 assert.ok(result);
 const {hdr,bounded}=restoreSky(result);
 for(const [actual,expected] of [[hdr,reference],[bounded,filtered]]){
  assert.deepEqual(actual.image,expected.image);
  for(const k of ['format','type','mapping','colorSpace','flipY','minFilter','magFilter','generateMipmaps','unpackAlignment','wrapS','wrapT'] as const)
   assert.equal(actual[k],expected[k],k);
 }
});
test('unrecognized daylight encodings and damaged scanlines fall back to the standard loader',()=>{
 const header='#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1024 +X 2048\n';
 for(const data of ['','#?RADIANCE\n',header,header+'\x02\x02\x08\0\0',header+'\x02\x02\x08\0\x08abc']){
  assert.equal(tabletSkyPixels(new TextEncoder().encode(data).buffer),undefined);
 }
});
test('tablet preload requests the same pinned or local HDR as the main loader',async t=>{
 const baseURI='https://example.org/game/',pinned='https://example.org/pinned/sky.hdr';
 const requests:string[]=[];
 class TestWorker {
  onmessage?: (event:{data:undefined})=>void;
  postMessage(url:string){requests.push(url);this.onmessage?.({data:undefined});}
  terminate(){}
 }
 Object.assign(globalThis,{document:{baseURI},Worker:TestWorker});
 t.after(()=>{Reflect.deleteProperty(globalThis,'document');Reflect.deleteProperty(globalThis,'Worker');});
 primeTabletSky();await takeTabletSky();
 t.mock.method(T.DefaultLoadingManager,'resolveURL',(url:string)=>url===DAY_HDR?pinned:url);
 primeTabletSky();await takeTabletSky();
 assert.deepEqual(requests,[new URL(DAY_HDR,baseURI).href,pinned]);
});
test('blocked worker falls back to standard loader and consumes pending job',async t=>{
 let calls=0;
 Object.assign(globalThis,{Worker:class {constructor(){calls++;throw Error('blocked');}}});
 t.after(()=>{Reflect.deleteProperty(globalThis,'Worker');});
 primeTabletSky();primeTabletSky();
 assert.equal(await takeTabletSky(),undefined);
 primeTabletSky();assert.equal(await takeTabletSky(),undefined);
 assert.equal(calls,2);
});
