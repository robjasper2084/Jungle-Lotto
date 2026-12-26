import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {primeReferenceIsland} from './referenceIsland.ts';
import {addSunsetGarden} from './sunsetGarden.ts';
import {takeCanopies,startCanopies} from './referenceMaplePreload.ts';
import type {CanopyResult,CanopySource} from './referenceMaples.ts';

test('tablet transfers exact garden transforms, colors and bounds in original traversal and collision order',async t=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const terrain=new ParkTerrain(map,true),scene=new T.Scene(),solids:unknown[]=[];
 terrain.flightSolids.add=s=>{solids.push(s);};
 const scope={onmessage:null as null|((e:{data:CanopySource})=>void),
  postMessage(result:CanopyResult,options:StructuredSerializeOptions){
   received=structuredClone(result,options);
   for(const tile of result.tiles.values())assert.equal(tile.matrix.byteLength,0);
  }};
 let received:CanopyResult|undefined;
 class MockWorker{
  onmessage?:(event:{data:CanopyResult})=>void;
  terminate(){}
  postMessage(data:CanopySource){scope.onmessage!({data});this.onmessage!({data:received!});}
 }
 for(const [key,value] of [['self',scope],['Worker',MockWorker]] as const){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key);});
  Object.defineProperty(globalThis,key,{value,configurable:true});
 }
 await import('./referenceMaples.worker.ts');
 const begin=performance.now();
 const original=await addSunsetGarden(new T.Scene(),map,terrain);
 const oldTime=performance.now()-begin,baseline=solids.splice(0);
 primeReferenceIsland(scene,map,terrain);
 assert(received?.tiles.size);assert.equal(solids.length,0);
 const start=performance.now(),staged=await addSunsetGarden(scene,map,terrain);
 t.diagnostic('Local assembly with leaf data ready '+Math.round(performance.now()-start)+' ms, original '+Math.round(oldTime)+' ms');
 assert.deepEqual(staged.stats,original.stats);
 assert.deepEqual(solids,baseline);
 const list=(root:T.Group)=>{const all:T.Object3D[]=[];root.traverse(o=>all.push(o));return all;};
 const a=list(original.root),b=list(staged.root);
 assert.equal(a.length,b.length);
 for(const [i,o] of b.entries()){
  const prior=a[i];assert.equal(o.name,prior.name);assert.equal(o.type,prior.type);
  if(o instanceof T.InstancedMesh&&prior instanceof T.InstancedMesh){
   assert.equal(o.count,prior.count);assert.deepEqual(o.boundingSphere,prior.boundingSphere);
   assert.deepEqual(o.instanceMatrix.array,prior.instanceMatrix.array);
   assert.deepEqual(o.instanceColor?.array,prior.instanceColor?.array);
   const prefix='Sunset Point maple leaves ';
   if(o.name.startsWith(prefix))assert.equal(o.instanceMatrix.array,received.tiles.get(o.name.slice(prefix.length))!.matrix);
  }
 }
 const source={seed:1,sites:[{x:1,z:0,h:15,r:3,y:-100}]};
 startCanopies(scene,source);
 assert.equal(takeCanopies(scene,terrain,source.sites,1),undefined);
});
