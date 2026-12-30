import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {addIslandUtilityAccess} from './livingIsland.ts';
import {batchStaticArchitecture} from './staticArchitectureBatch.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import {bridgeGardenEntry,bridgeGameplayWarmupPlan,bridgeMetalPrelude} from './bridgeGameplayWarmupPlan.ts';
import {primeMetalIsland} from './metalIslandPrime.ts';

test('garden entry follows the launch lane before all original bridge views',()=>{
 const a=[94.62,161.41],b=[433.59,773.67],spawn=[0,0];
 const entry=bridgeGardenEntry(a,b,spawn,26),plan=bridgeGameplayWarmupPlan(a,b,spawn,26);
 assert.equal(plan.length,4);
 assert(entry.x>311&&entry.x<321&&entry.z>562&&entry.z<580);
 assert.equal(entry.heading,plan[0].heading);
 assert(Math.abs((plan[0].x-entry.x)*Math.cos(entry.heading)-(plan[0].z-entry.z)*Math.sin(entry.heading))<1e-6);
 assert.throws(()=>bridgeGardenEntry(a,a,spawn,26),/Invalid bridge/);
});

test('desktop Metal prelude covers the measured lane before the original garden and late spans',()=>{
 const a=[94.62,161.41],b=[433.59,773.67],spawn=[0,0];
 const [approach,entry,early,middle,garden]=bridgeMetalPrelude(a,b,spawn,26);
 // The stalls are measured between callbacks. Reproduce the submitting
 // callback rather than the later position that reports the frame gap.
 assert(Math.hypot(approach.x-85.405,approach.z-154.261)<.05);
 assert(Math.hypot(entry.x-139.176,entry.z-251.385)<.05);
 assert(Math.hypot(early.x-141,early.z-255)<1);
 assert(Math.hypot(middle.x-221.16,middle.z-399.47)<1);
 assert.deepEqual(garden,bridgeGardenEntry(a,b,spawn,26));
 const plan=bridgeGameplayWarmupPlan(a,b,spawn,26);
 assert.equal(plan.length,4);
 for(const stop of [approach,entry,early,middle]){
  assert.equal(stop.heading,plan[0].heading);
  assert(Math.abs((stop.x-garden.x)*Math.cos(stop.heading)-(stop.z-garden.z)*Math.sin(stop.heading))<1e-6);
 }
 assert.throws(()=>bridgeMetalPrelude(a,a,spawn,26),/Invalid bridge/);
});

test('touch ANGLE Metal primes just the observed crossing on the same launch lane',()=>{
 const a=[94.62,161.41],b=[433.59,773.67],spawn=[0,0];
 const plan=bridgeMetalPrelude(a,b,spawn,26,true);
 assert.equal(plan.length,1);
 assert(Math.hypot(plan[0].x-223.10,plan[0].z-402.98)<1);
 assert.equal(plan[0].heading,bridgeGardenEntry(a,b,spawn,26).heading);
 assert.throws(()=>bridgeMetalPrelude(a,a,spawn,26,true),/Invalid bridge/);
});

for(const lose of [false,true])test('Metal island priming preserves hidden materials and stops on a lost GPU epoch, loss='+lose,async()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),lamp=new T.SpotLight(),hidden=new T.Group();
 hidden.visible=false;scene.add(lamp,hidden);
 const meshes=Array.from({length:265},()=>new T.Mesh());
 hidden.add(...meshes.slice(0,100));scene.add(...meshes.slice(100));
 const submitted:T.Object3D[]=[],sizes:number[]=[];
 let flushes=0;
 const gl={isContextLost:()=>lose&&flushes===1,getExtension:()=>({}),flush(){flushes++;}};
 const renderer={shadowMap:{enabled:true},getContext:()=>gl,compile(root:T.Object3D,view:T.Camera,target:T.Scene){
  assert.equal(target,scene);assert.equal(view,camera);
  const prior=submitted.length;
  root.traverse(object=>submitted.push(object));
  root.traverseVisible(object=>assert.notEqual(object,lamp));
  sizes.push(submitted.length-prior);
 }};
 const prime=()=>primeMetalIsland(renderer as unknown as T.WebGLRenderer,scene,camera);
 if(lose)await assert.rejects(prime(),/context lost/);
 else await prime();
 assert.deepEqual(sizes,lose?[128]:[128,128,9]);
 assert.equal(flushes,sizes.length);
 assert.deepEqual(submitted.map(o=>o.uuid),meshes.slice(0,lose?128:265).map(o=>o.uuid));
 assert.equal(hidden.visible,false);assert.equal(meshes[0].parent,hidden);
});

test('one pavement submission retains the tiled triangle order and each source attribute',()=>{
 const roads=[0,300,600].map((x,i)=>({id:String(i),points:[[x,0],[x+90,0]],width:8,foot:i===1,bridge:false,
  surface:i===1?'concrete':'asphalt',highway:i===1?'footway':'residential'}));
 const map={roads,island:[[-100,-100],[800,-100],[800,100],[-100,100]],traffic:[]} as unknown as ParkMap;
 const terrain={roadContact:{height:(x:number)=>1+x*.001},height:()=>0,land:()=>true,bridge:()=>({active:false}),obstructed:()=>false} as unknown as ParkTerrain;
 const tiled=new T.Scene(),combined=new T.Scene();
 combined.userData.batchOpaqueLandmarks=true;
 assert.deepEqual(addIslandUtilityAccess(combined,map,terrain),addIslandUtilityAccess(tiled,map,terrain));
 assert.equal(tiled.children.length,3);
 assert.equal(combined.children.length,1);
 function attributes(scene:T.Scene){
  const values:Record<string,number[]>={};
  for(const o of scene.children){
   assert(o instanceof T.Mesh&&o.receiveShadow);
   const g:T.BufferGeometry=o.geometry;
   for(const [key,a] of Object.entries(g.attributes)){
    const list=values[key]??=[];
    for(let i=0;i<(g.index?.count??a.count);i++){
     const start=(g.index?.getX(i)??i)*a.itemSize;
     for(let n=0;n<a.itemSize;n++)list.push(a.array[start+n]);
    }
   }
  }
  return values;
 }
 assert.deepEqual(attributes(combined),attributes(tiled));
});

test('Metal architecture retains material identity, model coordinates, visibility and changed geometry',()=>{
 const scene=new T.Scene(),root=new T.Group();scene.add(root);
 const material=new T.MeshStandardMaterial({side:T.DoubleSide});
 material.userData.realisticProfile='marble|triplanar';
 material.userData.realisticBaseIsStandard=false;
 material.onBeforeCompile=()=>{};
 const sources=[1,2,3,4,5].map(i=>{
  const mesh=new T.Mesh(new T.BoxGeometry(1,1,1,15,15,15),material);
  mesh.position.x=i;root.add(mesh);return mesh;
 });
 sources[3].scale.x=-1;
 sources[4].geometry.setDrawRange(0,3);
 const renderer={extensions:{has:()=>true}} as unknown as T.WebGLRenderer;
 scene.userData.batchOpaqueLandmarks=true;
 const palette=batchStaticArchitecture(scene,renderer,[root],()=>false)!;
 assert.equal(palette.stats.sourceDraws,3);
 const batch=palette.root.children[0] as T.BatchedMesh;
 assert.equal(batch.material,material);
 for(let i=0;i<3;i++)assert(batch.getMatrixAt(i,new T.Matrix4()).equals(sources[i].matrixWorld));
 const old=sources[0].geometry;
 sources[0].geometry=new T.BoxGeometry();
 palette.beginView(false);
 assert.deepEqual(sources.map(s=>s.visible),[true,false,false,true,true]);
 assert.equal(batch.getVisibleAt(0),false);
 palette.endView();
 sources[0].geometry=old;
 sources[1].visible=false;
 palette.beginView(false);
 assert.equal(batch.getVisibleAt(1),false);
 palette.endView();
 assert.deepEqual(sources.map(s=>s.visible),[true,false,true,true,true]);
 palette.dispose();
});
