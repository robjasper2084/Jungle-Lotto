import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FileLoader} from 'three';
import type {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {stageUnicyclistModel} from './unicyclistTransfer.ts';

test('Detroit rider consumes the same GLB bytes once, preserves the base URL and retries missed transfers',async t=>{
 const path='./exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb';
 const bytes=new Uint8Array([1,2,3,4]).buffer;
 let attempts=0,parses=0;
 t.mock.method(FileLoader.prototype,'loadAsync',async function(this:FileLoader,url:string){
  assert.equal(url,path);assert.equal(this.responseType,'arraybuffer');
  if(attempts++)throw Error('preload unavailable');
  return bytes;
 });
 const loader={parseAsync(value:ArrayBuffer,base:string){
  assert.equal(value,bytes);assert.equal(base,'./exports/glb/DS_Hoodie_Woman_01/');parses++;return 'staged';
 },loadAsync(url:string){assert.equal(url,path);return 'normal';}} as unknown as GLTFLoader;
 const read=stageUnicyclistModel(path);
 assert.equal(attempts,1);assert.equal(parses,0);
 assert.equal(await read(loader),'staged');assert.equal(parses,1);
 assert.equal(await read(loader),'normal');
 assert.equal(await stageUnicyclistModel(path)(loader),'normal');
 assert.equal(attempts,2);assert.equal(parses,1);
});
