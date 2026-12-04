import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {swimShelf} from './swimShelf.ts';
import {swimFish} from './swimFish.ts';
import type {ParkTerrain} from './terrain.ts';

test('Beach shelf, fish and blending retire outside a beach approach',()=>{
 const scene=new T.Scene(),river=new T.MeshPhysicalMaterial();
 const terrain={land:(x:number)=>x<0,beaches:[{minX:-4,maxX:0,minZ:-20,maxZ:20,waterside:[{a:[0,-20],b:[0,20]}]}]} as unknown as ParkTerrain;
 const original=river.onBeforeCompile,key=river.customProgramCacheKey;
 const step=swimShelf(scene,terrain,river,()=>0);
 step(new T.Vector3(8,2,0),0,true);
 const bed=scene.getObjectByName('Beach sand shelf') as T.Mesh;
 const schools=scene.children.filter(o=>o instanceof T.InstancedMesh);
 assert(river.transparent&&bed.visible&&schools.some(o=>o.visible));
 bed.geometry.computeBoundingBox();
 assert.equal(bed.geometry.boundingBox!.min.y,-5.5);
 assert(bed.geometry.boundingBox!.max.y>-.32);
 step(new T.Vector3(1000,2,0),1,true);
 assert.equal(river.onBeforeCompile,original);assert.equal(river.customProgramCacheKey,key);
 assert(!river.transparent&&!bed.visible&&schools.every(o=>!o.visible));
});
test('Freshwater species have animated, bounded instances and distinct group sizes',()=>{
 const scene=new T.Scene(),step=swimFish(scene);
 const groups=[0,1,2,3].map(kind=>({kind,x:kind*5,y:-2,z:0,seed:kind}));
 step(0,groups);
 const banks=scene.children as T.InstancedMesh[];
 assert.deepEqual(banks.map(b=>b.count),[12,2,12,2]);
 const snapshot=Array.from(banks[0].instanceMatrix.array);
 step(1,groups);
 assert.notDeepEqual(Array.from(banks[0].instanceMatrix.array),snapshot);
 for(const b of banks)assert(b.boundingSphere!.radius<3&&b.frustumCulled);
});
