import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assetSha256} from './assetSha256.ts';

const model=Uint8Array.from(readFileSync(new URL('../../public/exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb',import.meta.url)));
const expected=createHash('sha256').update(model).digest('hex');
test('native model digest matches the packaged Boerboel',async()=>{
 assert.equal(await assetSha256(model.buffer),expected);
});
test('a tablet on HTTP verifies the exact asset without SubtleCrypto',async()=>{
 const original=new Map<string,PropertyDescriptor|undefined>();
 const override=(key:string,value:unknown)=>{
  if(!original.has(key))original.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{value,configurable:true});
 };
 try{
  override('crypto',{});override('isSecureContext',false);override('location',{protocol:'http:'});
  assert.equal(await assetSha256(model.buffer),expected);
  const broken=model.slice();broken[broken.length-1]^=1;
  assert.notEqual(await assetSha256(broken.buffer),expected);
  override('isSecureContext',true);override('location',{protocol:'https:'});
  await assert.rejects(assetSha256(model.buffer),/refusing unchecked/);
  override('crypto',{subtle:{digest:async()=>{throw Error('native failure');}}});
  await assert.rejects(assetSha256(model.buffer),/native failure/);
 }finally{
  for(const [key,descriptor] of original){
   if(descriptor)Object.defineProperty(globalThis,key,descriptor);
   else Reflect.deleteProperty(globalThis,key);
  }
 }
});
