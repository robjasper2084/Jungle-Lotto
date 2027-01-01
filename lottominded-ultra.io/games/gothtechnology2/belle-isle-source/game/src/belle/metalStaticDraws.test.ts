import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {addIslandUtilityAccess} from './livingIsland.ts';
import {batchStaticArchitecture} from './staticArchitectureBatch.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import {tabletBridgeWarmupPlan,bridgeMetalPrelude,bridgeGardenEntry,bridgeGameplayWarmupPlan} from './bridgeGameplayWarmupPlan.ts';
import {primeMetalIsland} from './metalIslandPrime.ts';

test('garden entry follows the launch lane before all original bridge views',()=>{
 const a=[94.62,161.41],b=[433.59,773.67],spawn=[0,0];
 const entry=bridgeGardenEntry(a,b,spawn,26),plan=bridgeGameplayWarmupPlan(a,b,spawn,26);
 assert.equal(plan.length,4);
 assert(entry.x>311&&entry.x<321&&entry.z>562&&entry.z<580);
 // The two independent Metal rides stalled on adjacent parts of this lane.
 assert(entry.x>=311.075&&entry.x<=312.899&&entry.z>=561.875&&entry.z<=565.17);
 assert.equal(entry.heading,plan[0].heading);
 assert(Math.abs((plan[0].x-entry.x)*Math.cos(entry.heading)-(plan[0].z-entry.z)*Math.sin(entry.heading))<1e-6);
 assert.throws(()=>bridgeGardenEntry(a,a,spawn,26),/Invalid bridge/);
});

test('desktop Metal prelude covers the measured lane before the original garden and late spans',()=>{
 const a=[94.62,161.41],b=[433.59,773.67],spawn=[0,0];
 const [early,middle,garden]=bridgeMetalPrelude(a,b,spawn,26);
 assert(Math.hypot(early.x-141,early.z-255)<1);
 assert(Math.hypot(middle.x-221.16,middle.z-399.47)<1);
 assert.deepEqual(garden,bridgeGardenEntry(a,b,spawn,26));
 const plan=bridgeGameplayWarmupPlan(a,b,spawn,26);
 assert.equal(plan.length,4);
 for(const stop of [early,middle]){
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

test('tablet approach and garden select the first live pools on the same lane',()=>{
 const a=[94.62,161.41],b=[433.59,773.67],spawn=[0,0];
 const [bank,garden]=tabletBridgeWarmupPlan(a,b,spawn,26);
 assert(Math.hypot(bank.x-66,bank.z-119)<1);
 assert(Math.hypot(bank.x-182.743,bank.z-138.782)<120);
 assert(Math.hypot(garden.x+20,garden.z-1450)<950);
 assert(Math.hypot(garden.x-309.57,garden.z-559.16)<1);
 assert.equal(bank.heading,garden.heading);
 assert.throws(()=>tabletBridgeWarmupPlan(a,a,spawn,26),/Invalid bridge/);
});

test('tablet landing view covers the first distant schools on each lane',()=>{
 const a=[94.62,161.41],b=[433.59,773.67],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
 const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
 for(const side of [-6.5,0,6.5]){
  const [,,canal,station]=tabletBridgeWarmupPlan(a,b,[a[0]+side*dz,a[1]-side*dx],26);
  assert(canal);
  assert(Math.abs((canal.x-b[0])*dx+(canal.z-b[1])*dz-120)<1e-6);
  assert(Math.abs((canal.x-b[0])*dz-(canal.z-b[1])*dx-side)<1e-6);
  assert(station);
  assert(Math.abs((station.x-b[0])*dx+(station.z-b[1])*dz-234)<1e-6);
  assert(Math.abs((station.x-b[0])*dz-(station.z-b[1])*dx-side)<1e-6);
  for(const offset of [0,4.8]){
   const x=station.x-offset*dx,z=station.z-offset*dz;
   for(const [sx,sz]of [[530.83,1050.54],[560.99,1089.42]]){
    const d=Math.hypot(sx-x,sz-z);
    assert(d>65&&d<125);
   }
   const cx=435.497-canal.x+offset*dx,cz=975.292-canal.z+offset*dz;
   assert(Math.hypot(cx,cz)<130);
   assert(cx*dx+cz*dz>0);
  }
 }
});

test('the desktop Jefferson approach covers the road-side bird before the original spans',async()=>{
 const {default:plan}=await import('./jeffersonEcologyPlacements.json',{with:{type:'json'}});
 const {JEFFERSON_FAUNA_LIMITS}=await import('./jeffersonFauna.ts');
 const a=[94.62,161.41],b=[433.59,773.67],launch=[0,0];
 const original=bridgeMetalPrelude(a,b,launch,26,false,false);
 const [approach,...remaining]=bridgeMetalPrelude(a,b,launch,26,false,true);
 assert.deepEqual(remaining,original);
 assert.deepEqual(bridgeMetalPrelude(a,b,launch,26,true,true),bridgeMetalPrelude(a,b,launch,26,true,false));
 assert(Math.hypot(approach.x-67.315,approach.z-121.587)<.1);
 const bird=plan.fauna.find(p=>p.id==='ecology-jefferson-riverbank-0-bird-1');
 assert(bird&&bird.species==='blackbird');
 const inView=({x,z}:{x:number;z:number})=>Math.hypot(bird.x-x,bird.z-z)<JEFFERSON_FAUNA_LIMITS.high.birdRange;
 assert(![...original,...bridgeGameplayWarmupPlan(a,b,launch,26),{x:0,z:0}].some(inView));
 assert(inView(approach));
 assert.equal(approach.heading,original[0].heading);
 assert(Math.abs(approach.x*Math.cos(approach.heading)-approach.z*Math.sin(approach.heading))<1e-6);
});

test('desktop Metal priming yields between complete batches and checks context loss before resuming',async t=>{
 const page={hidden:false},tasks:Array<()=>void>=[];
 let blocked=false,opened=0,closed=0;
 class PortPair{
  constructor(){opened++;}
  port1={close(){closed++;},onmessage:undefined as undefined|(()=>void)};
  port2={close(){closed++;},postMessage:()=>{
   if(blocked)throw Error('Message ports unavailable');
   tasks.push(()=>this.port1.onmessage!());
  }};
 }
 for(const [key,value] of Object.entries({window:{},document:page,navigator:{maxTouchPoints:0},MessageChannel:PortPair})){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key);});
 }
 const scene=new T.Scene(),camera=new T.PerspectiveCamera();
 const mesh=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial()),meshes=Array.from({length:129},()=>mesh.clone());
 scene.add(...meshes);
 let lost=false,flushes=0;
 const draws:T.Object3D[]=[];
 const gl={getExtension:()=>({}),flush(){flushes++;},isContextLost:()=>lost};
 const prime=()=>primeMetalIsland({shadowMap:{enabled:true},getContext:()=>gl,
  compile(root:T.Object3D){root.traverse(o=>draws.push(o));}
 } as unknown as T.WebGLRenderer,scene,camera);
 const pending=prime();
 await Promise.resolve();
 assert.equal(flushes,1);assert.deepEqual(draws,meshes.slice(0,128));assert.equal(tasks.length,1);
 lost=true;tasks.shift()!();await assert.rejects(pending,/context lost/);
 assert.equal(flushes,1);assert.equal(draws.length,128);
 lost=false;
 for(const reason of ['visible','hidden','blocked']){
  page.hidden=reason==='hidden';blocked=reason==='blocked';
  draws.length=0;flushes=0;
  const next=prime();
  assert.equal(tasks.length,reason==='visible'?1:0);
  tasks.shift()?.();await next;
  assert.equal(flushes,2);assert.deepEqual(draws,meshes);
 }
 assert.equal(opened,3);assert.equal(closed,2*opened);
 mesh.geometry.dispose();mesh.material.dispose();
});
