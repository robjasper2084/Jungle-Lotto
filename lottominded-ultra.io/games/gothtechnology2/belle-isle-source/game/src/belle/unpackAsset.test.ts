import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {unpackAsset} from './unpackAsset.ts';

function split(data:Uint8Array){
 return new Response(new ReadableStream({start(c){
  c.enqueue(new Uint8Array());
  c.enqueue(data.slice(0,1));
  c.enqueue(data.slice(1,2));
  c.enqueue(data.slice(2));
  c.close();
 }}));
}
test('native decode preserves every GLB byte even with a split signature',async()=>{
 const data=Uint8Array.from({length:8193},(_,i)=>i&255);
 const res=split(gzipSync(data));
 assert.deepEqual(new Uint8Array(await unpackAsset(res)),data);
 assert.equal(res.body!.locked,false);
});
test('already decoded, short and empty responses pass through unchanged',async()=>{
 for(const data of [new Uint8Array(),Uint8Array.of(31),Uint8Array.of(103,108,84,70)]){
  assert.deepEqual(new Uint8Array(await unpackAsset(split(data))),data);
 }
});
test('truncated compressed input and network errors are rejected',async()=>{
 await assert.rejects(unpackAsset(split(gzipSync('test').subarray(0,12))));
 const res=new Response(new ReadableStream({start(c){c.error(Error('disconnected'));}}));
 await assert.rejects(unpackAsset(res),/disconnected/);
 assert.equal(res.body!.locked,false);
});
test('worker fallback retains lossless gzip and raw payloads',async()=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,'DecompressionStream')!;
 try{
  Object.defineProperty(globalThis,'DecompressionStream',{value:undefined,configurable:true});
  const data=Uint8Array.of(7,9,11,0,255);
  for(const input of [data,gzipSync(data)])
   assert.deepEqual(new Uint8Array(await unpackAsset(split(input))),data);
 }finally{Object.defineProperty(globalThis,'DecompressionStream',saved);}
});
