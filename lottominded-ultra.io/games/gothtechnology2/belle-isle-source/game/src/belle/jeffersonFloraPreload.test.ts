import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {primeJeffersonFlora,restoreJeffersonFloraModel,takeJeffersonFlora,type PreparedPlant} from './jeffersonFloraPreload.ts';
import {createJeffersonFloraModel} from './jeffersonFloraModels.ts';
import {addJeffersonFlora} from './jeffersonFlora.ts';

test('all 14 Jefferson models cross the worker boundary with unchanged attributes, bounds, materials and metadata',async t=>{
 const scene=new T.Scene();
 let transferred=0,stopped=0;
 class TestWorker{
  onmessage?:(event:{data:PreparedPlant[]})=>void;
  postMessage(){
   scope.onmessage();
  }
  terminate(){stopped++;}
 }
 const scope={onmessage:()=>{},postMessage(data:PreparedPlant[],options:StructuredSerializeOptions){
  transferred+=options.transfer?.length??0;
  const attributes=data[0].attributes;
  const value=structuredClone(data,options);
  assert.equal(attributes[0].array.byteLength,0);
  active.onmessage?.({data:value});
 }};
 let active:TestWorker;
 class ReadyWorker extends TestWorker{
  constructor(){super();active=this;}
 }
 Object.assign(globalThis,{self:scope,Worker:ReadyWorker});
 t.after(()=>{Reflect.deleteProperty(globalThis,'self');Reflect.deleteProperty(globalThis,'Worker');});
 await import('./jeffersonFlora.worker.ts');
 primeJeffersonFlora(scene);primeJeffersonFlora(scene);
 const plants=takeJeffersonFlora(scene);
 assert(plants);assert.equal(plants.length,14);assert.equal(transferred,56);
 assert.equal(takeJeffersonFlora(scene),undefined);assert.ok(stopped>0);
 const variants=new Set<string>();
 for(const plant of plants){
  variants.add([plant.species,plant.detail,plant.compact].join('/'));
  const expected=createJeffersonFloraModel(plant.species,plant.detail,plant.compact);
  const actual=restoreJeffersonFloraModel(plant);
  try{
   assert.deepEqual(actual.bounds,expected.bounds);
   for(const key of ['triangleCount','leafCount','flowerCount','detail','species'] as const)assert.equal(actual[key],expected[key]);
   for(const key of ['name','userData','boundingBox','boundingSphere','index','groups'] as const)
    assert.deepEqual(actual.geometry[key],expected.geometry[key]);
   for(const key of ['name','userData','vertexColors','side','roughness','metalness','color'] as const)
    assert.deepEqual(actual.material[key],expected.material[key]);
   assert.deepEqual(Object.keys(actual.geometry.attributes),Object.keys(expected.geometry.attributes));
   for(const name of Object.keys(expected.geometry.attributes)){
    const a=actual.geometry.getAttribute(name),b=expected.geometry.getAttribute(name);
    assert.equal(a.itemSize,b.itemSize);assert.equal(a.normalized,b.normalized);
    assert.equal(a.array,plant.attributes.find(entry=>entry.name===name)!.array);
    assert.deepEqual(a.array,b.array);
   }
  }finally{
   expected.geometry.dispose();expected.material.dispose();actual.geometry.dispose();actual.material.dispose();
  }
 }
 assert.equal(variants.size,14);
 primeJeffersonFlora(scene);
 const prepared=await addJeffersonFlora(scene,[],{listenToSeason:false});
 const other=new T.Scene(),local=await addJeffersonFlora(other,[],{listenToSeason:false,yieldStartup:false});
 try{
  assert.deepEqual(prepared.stats,local.stats);
  assert.equal(scene.children.length,14);assert.equal(other.children.length,14);
  for(let i=0;i<14;i++){
   const a=scene.children[i] as T.InstancedMesh,b=other.children[i] as T.InstancedMesh;
   assert.equal(a.name,b.name);
   for(const name of Object.keys(b.geometry.attributes))assert.deepEqual(a.geometry.getAttribute(name).array,b.geometry.getAttribute(name).array);
  }
 }finally{prepared.dispose();local.dispose();}
});

test('late Jefferson workers never hold up startup or publish into another scene',t=>{
 let stopped=0;
 class TestWorker{
  postMessage(){}
  terminate(){stopped++;}
 }
 Object.assign(globalThis,{Worker:TestWorker});t.after(()=>{Reflect.deleteProperty(globalThis,'Worker');});
 const scene=new T.Scene();
 primeJeffersonFlora(scene);primeJeffersonFlora(scene);
 assert.equal(takeJeffersonFlora(new T.Scene()),undefined);assert.equal(stopped,0);
 assert.equal(takeJeffersonFlora(scene),undefined);assert.equal(stopped,1);
});
