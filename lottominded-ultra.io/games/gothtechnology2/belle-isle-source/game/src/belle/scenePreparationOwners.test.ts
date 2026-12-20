import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ScenePreparationOwners} from './scenePreparationOwners.ts';

test('overlapping owners cannot resume rendering before the last owner settles',()=>{
 for(const reverse of [false,true]){
  const states:boolean[]=[];const gate=new ScenePreparationOwners(busy=>states.push(busy));
  const first=gate.acquire(),second=gate.acquire();
  (reverse?second:first)();assert.equal(gate.busy,true);assert.deepEqual(states,[true]);
  (reverse?first:second)();assert.equal(gate.busy,false);assert.deepEqual(states,[true,false]);
  first();second();assert.deepEqual(states,[true,false]);
 }
});
test('late cleanup from an earlier attempt cannot release a replacement owner',()=>{
 const states:boolean[]=[];const gate=new ScenePreparationOwners(busy=>states.push(busy));
 const before=gate.acquire();before();const replacement=gate.acquire();before();
 assert.equal(gate.busy,true);replacement();assert.deepEqual(states,[true,false,true,false]);
});
test('async nested success and rejection release only the individual owner',async()=>{
 const states:boolean[]=[];const gate=new ScenePreparationOwners(busy=>states.push(busy));
 const outer=gate.acquire();
 await assert.rejects((async()=>{const inner=gate.acquire();try{await Promise.resolve();throw Error('GPU failure');}finally{inner();}})(),/GPU failure/);
 assert.equal(gate.busy,true);assert.deepEqual(states,[true]);
 outer();assert.deepEqual(states,[true,false]);
});
test('game uses ownership for all preparation state writes, including inner shader readiness',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 assert.equal((main.match(/\bscenePreparing\s*=/g)??[]).length,2);
 assert.match(main,/releaseSceneWarmup\?\?=scenePreparationOwners\.acquire\(\)/);
 assert.match(main,/else\{releaseSceneWarmup\?\.\(\);releaseSceneWarmup=undefined;\}/);
 assert.equal((main.match(/const releasePreparation=scenePreparationOwners\.acquire\(\)/g)??[]).length,3);
 assert.equal((main.match(/finally\{releasePreparation\(\);\}/g)??[]).length,3);
});
