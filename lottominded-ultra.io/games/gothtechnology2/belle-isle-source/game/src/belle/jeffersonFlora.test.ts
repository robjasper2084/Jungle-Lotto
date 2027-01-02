import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {addJeffersonFlora,selectJeffersonFlora,JEFFERSON_FLORA_LIMITS} from './jeffersonFlora.ts';
import {createJeffersonFloraModel,JEFFERSON_FLORA_SPECS} from './jeffersonFloraModels.ts';
import {copySelectedTreeSource} from './farTreeVisibility.ts';
import type {EcologyPlant} from './jeffersonEcologyPlan.ts';

const plant=(species:EcologyPlant['species'],x:number,z:number):EcologyPlant=>({species,x,z,y:0,scale:1,yaw:0,tint:1,habitat:'street-grove'});

test('indexed Jefferson tree canopies reproduce every authored corner bit for bit in draw order',async()=>{
 const scene=new T.Scene();
 const flora=await addJeffersonFlora(scene,[plant('cottonwood',0,-90),plant('sycamore',3,-90)],{yieldStartup:false,listenToSeason:false});
 try{
  for(const species of ['cottonwood','sycamore'] as const){
   const near=scene.getObjectByName('Jefferson '+species+' detail') as T.InstancedMesh;
   assert.equal(near.geometry.index,null);assert.equal(near.castShadow,true);
   for(const flight of [false,true]){
    const mesh=scene.getObjectByName('Jefferson '+species+(flight?' flight canopy':' canopy')) as T.InstancedMesh;
    const g=mesh.geometry,source=createJeffersonFloraModel(species,'far',flight);
    try{
     assert.equal(source.geometry.index,null);
     assert.equal(mesh.castShadow,false);assert.equal(mesh.receiveShadow,true);
     assert(g.getAttribute('ecologyWeight') instanceof T.InstancedBufferAttribute);
     assert(g.index?.array instanceof Uint16Array);
     assert.equal(g.index.count,source.triangleCount*3);
     assert.equal(g.groups.length,0);
     assert.deepEqual(g.boundingBox,source.geometry.boundingBox);
     assert.deepEqual(g.boundingSphere,source.geometry.boundingSphere);
     let originalBytes=0,displayBytes=g.index.array.byteLength;
     for(const [name,attribute] of Object.entries(source.geometry.attributes)){
      const packed=g.getAttribute(name),size=attribute.itemSize;
      originalBytes+=attribute.array.byteLength;displayBytes+=packed.array.byteLength;
      assert.equal(packed.itemSize,size);assert.equal(packed.normalized,attribute.normalized);
      const actual=new Uint32Array(packed.array.buffer),expected=new Uint32Array(attribute.array.buffer);
      for(let i=0;i<g.index.count;i++)for(let j=0;j<size;j++){
       assert.equal(actual[g.index.array[i]*size+j],expected[i*size+j]);
      }
     }
     assert(displayBytes<originalBytes,'combined vertex and index storage shrinks');
    }finally{source.geometry.dispose();source.material.dispose();}
   }
  }
 }finally{flora.dispose();}
});

test('native LOD budgets preserve complete nearby coverage and distant tree crowns',()=>{
 const plants:EcologyPlant[]=[
  ...Array.from({length:400},(_,i)=>plant(i%2?'sycamore':'cottonwood',(i%13)*3-18,Math.floor(i/13)*6+2)),
  ...Array.from({length:180},(_,i)=>plant(i%2?'gray-dogwood':'ninebark',(i%15)-7,Math.floor(i/15)*2+1)),
  ...Array.from({length:160},(_,i)=>plant(i%2?'wild-bergamot':'black-eyed-susan',(i%16)/2-4,Math.floor(i/16)+1)),
 ];
 for(const quality of ['smooth','automatic','high'] as const){
  const selection=selectJeffersonFlora(plants,quality,0,0),weights=new Map<number,number>();
  assert.deepEqual(selectJeffersonFlora(plants,quality,0,0),selection);
  for(const lod of ['near','far'] as const){
   assert.equal(new Set(selection[lod].map(p=>p.index)).size,selection[lod].length);
   for(const kind of ['tree','shrub','flower'] as const){
    assert(selection[lod].filter(p=>JEFFERSON_FLORA_SPECS[plants[p.index].species].kind===kind).length<=JEFFERSON_FLORA_LIMITS[quality][kind][lod]);
   }
   for(const p of selection[lod]){assert(p.weight>0&&p.weight<=1);weights.set(p.index,(weights.get(p.index)??0)+p.weight);}
  }
  for(let i=0;i<400;i++)assert(Math.abs((weights.get(i)??0)-1)<1e-12,'a tree retains one complete near/far source canopy');
  for(const weight of weights.values())assert(Math.abs(weight-1)<1e-12,'LOD transition neither doubles nor drops selected coverage');
 }
 assert.deepEqual(selectJeffersonFlora(plants,'invalid',0,0),selectJeffersonFlora(plants,'automatic',0,0));
 assert.deepEqual(selectJeffersonFlora(plants,'high',NaN,0),{near:[],far:[]});
});

test('real view rotation compacts native instances without rebuilding unchanged placement or losing opposite crowns',async()=>{
 const scene=new T.Scene(),plants=[plant('cottonwood',0,-70),plant('cottonwood',0,70),plant('sycamore',10,-75),plant('sycamore',10,75)];
 let priorCalls=0;scene.onBeforeRender=()=>{priorCalls++;};
 const original=scene.onBeforeRender;
 const flora=await addJeffersonFlora(scene,plants,{yieldStartup:false,listenToSeason:false});
 const pools=scene.children.filter((x):x is T.InstancedMesh=>(x as T.InstancedMesh).isInstancedMesh);
 for(const pool of pools){
  assert.equal(pool.matrixAutoUpdate,false);assert.equal(pool.matrixWorldAutoUpdate,true);
  assert.equal(pool.instanceMatrix.usage,T.DynamicDrawUsage);
 }
 const renderer={shadowMap:{enabled:false}} as unknown as T.WebGLRenderer;
 const camera=new T.PerspectiveCamera(65,1.6,.1,2000);camera.position.set(0,8,0);
 const placeholder=new T.BufferGeometry(),material=new T.MeshBasicMaterial();
 const render=(targetZ:number)=>{camera.lookAt(0,8,targetZ);camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);scene.onBeforeRender(renderer,scene,camera,placeholder,material,null!);};
 flora.setQuality('high');flora.update(0,0);render(-100);
 assert.equal(flora.stats.selectedFar,4);assert.equal(flora.stats.selectedNear,0);
 const tree=pools.find(x=>x.name==='Jefferson cottonwood canopy')!;
 const source=copySelectedTreeSource(tree)!;assert.equal(source.count,2);
 assert.equal(tree.count,1);assert(tree.instanceMatrix.array[14]<0);
 const updates=flora.stats.selectionUpdates,version=tree.instanceMatrix.version;
 render(-100);assert.equal(flora.stats.selectionUpdates,updates);assert.equal(tree.instanceMatrix.version,version,'unchanged camera uses resident matrix data');
 render(100);assert.equal(tree.count,1);assert(tree.instanceMatrix.array[14]>0);
 assert.deepEqual(copySelectedTreeSource(tree),source,'view compaction retains immutable selected sources');
 assert.equal(flora.stats.selectionUpdates,updates,'rotation alone does not rebuild placement');
 assert.equal(priorCalls,3);
 const fullTriangles=flora.stats.triangles;
 camera.userData.tabletFlightView=true;render(100);
 const flightTree=pools.find(x=>x.name==='Jefferson cottonwood flight canopy')!;
 assert.equal(tree.visible,false);
 assert.equal(flightTree.count,1);
 assert.deepEqual(copySelectedTreeSource(flightTree),source);
 assert(flora.stats.triangles<fullTriangles/2);
 camera.userData.tabletFlightView=false;render(100);
 assert.equal(flightTree.visible,false);
 assert.equal(tree.visible,true);
 assert.equal(flora.stats.triangles,fullTriangles);
 const disposed=new Map<T.EventDispatcher,{count:number}>();
 for(const p of pools)for(const item of [p.geometry,p.material as T.Material,p.customDepthMaterial!,p.customDistanceMaterial!]){
  const entry={count:0};disposed.set(item,entry);item.addEventListener('dispose',()=>entry.count++);
 }
 flora.dispose();flora.dispose();assert.equal(scene.onBeforeRender,original);assert.equal(scene.children.length,0);
 assert([...disposed.values()].every(v=>v.count===1),'owned GPU resources are disposed exactly once');
 placeholder.dispose();material.dispose();
});

test('only warmed empty Jefferson draws leave the display walk, and other views immediately restore them',async()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1.6,.1,2000);
 camera.position.set(0,7,0);
 const target=new T.WebGLRenderTarget(2,2),placeholder=new T.BufferGeometry(),material=new T.MeshBasicMaterial();
 const sun=new T.DirectionalLight();sun.castShadow=true;
 sun.position.set(0,80,28);sun.target.position.set(0,0,28);
 sun.shadow.camera.far=120;sun.shadow.camera.updateProjectionMatrix();scene.add(sun,sun.target);
 const priorAfter=scene.onAfterRender;
 const flora=await addJeffersonFlora(scene,[plant('cottonwood',0,90),plant('sycamore',0,28)],{yieldStartup:false,listenToSeason:false});
 const far=scene.getObjectByName('Jefferson cottonwood canopy') as T.InstancedMesh;
 const near=scene.getObjectByName('Jefferson sycamore detail') as T.InstancedMesh;
 let cold=true,offscreen=false;
 const shadowMap={enabled:true,autoUpdate:false,needsUpdate:false,type:T.PCFShadowMap};
 const renderer={shadowMap,xr:{isPresenting:false},capabilities:{reversedDepthBuffer:false},getRenderTarget:()=>offscreen?target:null,
  properties:{get:(m:T.Material)=>cold?{}:{currentProgram:{},__version:m.version}}} as unknown as T.WebGLRenderer;
 const args=[renderer,scene,camera,placeholder,material,null!] as const;
 const render=(z:number)=>{camera.lookAt(0,7,z);camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);scene.onBeforeRender(...args);};
 const finish=()=>scene.onAfterRender(...args);
 try{
  flora.setQuality('high');flora.update(0,0);render(-100);
  const source=copySelectedTreeSource(far)!;
  assert.equal(source.count,1);assert.equal(far.count,0);assert(far.visible,'retain first use for warmup');finish();
  cold=false;render(-100);
  assert(!far.visible&&!near.visible);
  const visited:T.Object3D[]=[];scene.traverseVisible(o=>visited.push(o));
  assert(!visited.includes(far)&&!visited.includes(near));
  finish();assert(far.visible&&near.visible,'picking state restored');
  shadowMap.needsUpdate=true;render(-100);
  assert(!far.visible);assert(near.visible);assert.equal(near.count,1,'offscreen shadow caster retained');
  near.onBeforeRender(...args);assert.equal(near.count,0);
  near.onAfterRender(...args);assert.equal(near.count,1);finish();
  shadowMap.needsUpdate=false;
  render(-100);assert(!far.visible);
  render(100);assert(far.visible&&near.visible,'a new view also restores after a missed after-render hook');
  assert.equal(far.count,1);assert.deepEqual(far.instanceMatrix.array.slice(0,16),source.matrices);
  assert.deepEqual(copySelectedTreeSource(far),source);finish();
  offscreen=true;render(-100);assert(far.visible,'leave reflection passes intact');finish();offscreen=false;
  scene.overrideMaterial=material;render(-100);assert(far.visible);finish();scene.overrideMaterial=null;
  far.visible=false;render(-100);finish();assert(!far.visible,'leave prior hidden state intact');
  far.visible=true;render(-100);assert(!far.visible);flora.dispose();assert(far.visible);
  assert.equal(scene.onAfterRender,priorAfter);
 }finally{flora.dispose();target.dispose();placeholder.dispose();material.dispose();}
});
