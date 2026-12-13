import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {boundedSkyProbe} from './skyProbe.ts';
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
test('blocked worker falls back to standard loader and consumes pending job',async t=>{
 let calls=0;
 Object.assign(globalThis,{Worker:class {constructor(){calls++;throw Error('blocked');}}});
 t.after(()=>{Reflect.deleteProperty(globalThis,'Worker');});
 primeTabletSky();primeTabletSky();
 assert.equal(await takeTabletSky(),undefined);
 primeTabletSky();assert.equal(await takeTabletSky(),undefined);
 assert.equal(calls,2);
});
