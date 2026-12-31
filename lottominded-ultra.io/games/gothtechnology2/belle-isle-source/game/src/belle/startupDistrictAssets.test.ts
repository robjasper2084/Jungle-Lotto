import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import type {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadStartupModel} from './startupAssets.ts';

test('packed district GLBs decode once, including transparent HTTP decompression',async t=>{
 const original=await readFile(new URL('./districtModels/detroit-scenery.glb',import.meta.url));
 const {gzipSync}=await import('node:zlib');
 const path='./assets/district/scenery.glb.gz';
 const loader={parseAsync:async(buffer:ArrayBuffer,base:string)=>{
  assert.equal(base,'./assets/district/');assert.deepEqual(Buffer.from(buffer),original);
  return 'parsed';
 },loadAsync:async(url:string)=>url} as unknown as GLTFLoader;
 let response=new Response(new Uint8Array(gzipSync(original)));
 const fetch=t.mock.method(globalThis,'fetch',async(url:string)=>{assert.equal(url,path);return response;});
 assert.equal(await loadStartupModel(loader,path),'parsed');
 response=new Response(new Uint8Array(original));assert.equal(await loadStartupModel(loader,path),'parsed');
 response=new Response(null,{status:503});
 await assert.rejects(loadStartupModel(loader,path),/503/);
 assert.equal(await loadStartupModel(loader,'./ordinary.glb'),'./ordinary.glb');
 assert.equal(fetch.mock.callCount(),3);
});
