import test from 'node:test';
import assert from 'node:assert/strict';
import {stageRequiredScenery} from './requiredScenery.ts';

test('required scene assets start early on opted-in devices and are handed over only once',async()=>{
 for(const enabled of [false,true]){
  const assets:object[]=[];
  const take=stageRequiredScenery(enabled,async()=>{const value={};assets.push(value);return value;});
  assert.equal(assets.length,enabled?1:0);
  const first=await take();assert.equal(assets.length,1);assert.equal(first,assets[0]);
  const second=await take();assert.notEqual(second,first);assert.equal(second,assets[1]);
 }
});
test('a failed required asset still fails the original assembly step',async()=>{
 const error=new Error('required scenery unavailable');
 const take=stageRequiredScenery(true,async()=>{throw error;});
 await new Promise<void>(r=>setTimeout(r,0));
 await assert.rejects(take(),e=>e===error);
});
