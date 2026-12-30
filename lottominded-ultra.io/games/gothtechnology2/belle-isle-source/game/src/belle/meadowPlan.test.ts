import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {warmRideShadows} from './rideShadowWarmup.ts';
import {addMeadow,withSpareMeadowBuffers} from './meadow.ts';
import {trimOffscreenInstanceRows,type InstanceRow} from './instanceRowCulling.ts';
import {ParkTerrain,inside,segment,type ParkMap} from './terrain.ts';
import {MEADOW_CELL,meadowBudget,meadowRandom,type MeadowPlan} from './meadowPlan.ts';
import type {NaturePlan} from './naturePlan.ts';
const map:ParkMap=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const plan:MeadowPlan=JSON.parse(fs.readFileSync(new URL('../../public/belle/nature/meadow.json',import.meta.url),'utf8'));
const terrain=new ParkTerrain(map);
test('streamed cell rows follow each camera and restore the current population after relocation',()=>{
 const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),300);
 const rows:InstanceRow[]=[];
 trimOffscreenInstanceRows(mesh,rows);
 const scene=new T.Scene(),renderer={xr:{isPresenting:false}} as T.WebGLRenderer;
 const camera=new T.OrthographicCamera(-5,5,5,-5,.1,80);
 const cell=(x:number,end:number)=>({box:new T.Box3(new T.Vector3(x-2,0,-15),new T.Vector3(x+2,1,-10)),end});
 const draw=(x:number,expected:number)=>{
  camera.position.x=x;camera.updateMatrixWorld();
  const total=mesh.count;mesh.onBeforeRender(renderer,scene,camera,mesh.geometry,mesh.material,null!);
  assert.equal(mesh.count,expected);mesh.onAfterRender(renderer,scene,camera,mesh.geometry,mesh.material,null!);
  assert.equal(mesh.count,total);
 };
 rows.push(cell(0,70),cell(20,194));mesh.count=194;draw(0,70);draw(20,194);draw(80,0);
 rows.splice(0,2,cell(80,96),cell(50,103));mesh.count=103;
 draw(50,103);draw(80,96);draw(0,0);renderer.xr.isPresenting=true;draw(0,103);
});
test('streamed grass has bounded geometry budgets and deterministic placement',()=>{
 assert(plan.cells.length>20000);assert.equal(plan.cellSize,MEADOW_CELL);
 assert(meadowBudget.smooth.tufts*56<=80000);assert(meadowBudget.automatic.tufts*56<=260000);assert(meadowBudget.high.tufts*56<=460000);
 assert(meadowBudget.smooth.radius<meadowBudget.high.radius);
 for(let i=0;i<50;i++){const value=meadowRandom(-i,i*2,i);assert(value>=0&&value<1);assert.equal(value,meadowRandom(-i,i*2,i));}
});
test('grass cells keep their full blade footprint off widened roads and water',()=>{
 const buckets=new Map<string,{a:[number,number];b:[number,number];w:number}[]>();
 for(const r of map.roads)for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],pad=r.width/2+6;
  for(let x=Math.floor((Math.min(a[0],b[0])-pad)/64);x<=Math.floor((Math.max(a[0],b[0])+pad)/64);x++)for(let z=Math.floor((Math.min(a[1],b[1])-pad)/64);z<=Math.floor((Math.max(a[1],b[1])+pad)/64);z++){
   const key=x+','+z,list=buckets.get(key)||[];list.push({a,b,w:r.width});buckets.set(key,list);
  }
 }
 for(const [ix,iz,y] of plan.cells){const x=ix*MEADOW_CELL,z=iz*MEADOW_CELL;
  assert(Number.isFinite(y));assert(terrain.land(x,z,2));assert(!terrain.bridge(x,z).active);
  for(const road of buckets.get(Math.floor(x/64)+','+Math.floor(z/64))||[])assert(segment(x,z,road.a,road.b).d>road.w/2+Math.SQRT2*MEADOW_CELL/2+1,'grass inside route shoulder');
 }
 const sign=map.entranceSign;if(sign)assert(plan.cells.some(c=>Math.hypot(c[0]*MEADOW_CELL-sign.point[0],c[1]*MEADOW_CELL-sign.point[1])<65),'entrance lawns need real grass too');
});
test('mature tree dimensions are consistent between close meshes and distant cards',()=>{
 const plants:NaturePlan=JSON.parse(fs.readFileSync(new URL('../../public/belle/nature/placements.json',import.meta.url),'utf8'));
 const manifest=JSON.parse(fs.readFileSync(new URL('../../public/belle/nature/manifest.json',import.meta.url),'utf8'));
 const heights=new Map<string,number>(manifest.trees.map((t:{id:string;height:number})=>[t.id,t.height]));
 const metres=plants.trees.map(p=>(heights.get(p.id)??0)*p.scale*(p.heightScale??1));
 assert(metres.every(h=>h>14&&h<33));assert(metres.filter(h=>h>20).length>plants.trees.length*.45);
 assert(plants.trees.every(p=>!map.areas.some(a=>['pitch','playground'].includes(a.kind)&&inside(p.x,p.z,a.points))));
});

test('cell streaming preserves ordered matrices, colors and wind data through partial clipping and refill',async()=>{
 const saved=['matchMedia','document','fetch'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 try{
  // At equal distance the native grid visits x first, then z.
  const cells=[[0,0,2,1],[0,1,2,2],[1,0,2,0],[1,1,2,1]];
  Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:()=>({matches:false})});
  Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById:()=>null}});
  globalThis.fetch=async()=>new Response(JSON.stringify({version:1,cellSize:MEADOW_CELL,cells}));
  const scene=new T.Scene(),garden=await addMeadow(scene);
  garden.setQuality('high');garden.update(0,0,0);
  const mesh=scene.children[0] as T.InstancedMesh;
  assert.equal(scene.children.length,1);
  const attrs=[mesh.instanceMatrix,mesh.instanceColor!,mesh.geometry.attributes.meadowWindPhase as T.InstancedBufferAttribute];
  const source=attrs.map(a=>a.array.slice()),points:{x:number;z:number;slot:number;cell:number[]}[]=[];
  for(const cell of cells){
   const [cx,cz,,zone]=cell;
   for(let i=0;i<(zone===2?70:zone===0?96:124);i++){
    points.push({cell,slot:points.length,x:(cx+meadowRandom(cx,cz,i*5)-.5)*MEADOW_CELL,z:(cz+meadowRandom(cx,cz,i*5+1)-.5)*MEADOW_CELL});
   }
  }
  assert.equal(mesh.count,points.length);
  let previous=points.map(p=>p.slot);
  for(const x of [49,53,46,0,-48,-44,6,0]){
   const distance=(c:number[])=>Math.hypot(c[0]*MEADOW_CELL-x,c[1]*MEADOW_CELL);
   const indices=points.filter(p=>Math.hypot(p.x-x,p.z)<=meadowBudget.high.radius)
    .sort((a,b)=>distance(a.cell)-distance(b.cell)).map(p=>p.slot);
   const dirty=indices.flatMap((id,i)=>previous[i]===id?[]:[i]);
   for(const a of attrs)a.clearUpdateRanges();
   garden.update(0,x,0);
   assert.equal(mesh.count,indices.length);
   for(const [j,a]of attrs.entries()){
    const size=a.itemSize;
    const expected=dirty.length?[{start:dirty[0]*size,count:(dirty[dirty.length-1]+1-dirty[0])*size}]:[];
    assert.deepEqual(a.updateRanges,expected);
    for(const [i,id]of indices.entries()){
     assert.deepEqual(a.array.subarray(i*size,i*size+size),source[j].subarray(id*size,id*size+size));
    }
   }
   for(const [i,id]of indices.entries())previous[i]=id;
  }
 }finally{
  for(const [key,descriptor] of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);
 }
});

test('population cap streams a partial final cell, then clears and refills empty tiles',async()=>{
 const saved=['matchMedia','document','fetch'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 try{
  // Eleven nearer rough cells leave 36 slots for the lone cell in the last tile.
  const cells=[[-2,0,2,1],[0,-2,2,1],[2,2,2,1]];
  for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++)cells.push([x,z,2,1]);
  Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:()=>({matches:false})});
  Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById:()=>null}});
  globalThis.fetch=async()=>new Response(JSON.stringify({version:1,cellSize:MEADOW_CELL,cells}));
  const scene=new T.Scene(),garden=await addMeadow(scene);
  const meshes=scene.children as T.InstancedMesh[];
  const attrs=(m:T.InstancedMesh)=>[m.instanceMatrix,m.instanceColor!,m.geometry.attributes.meadowWindPhase as T.InstancedBufferAttribute];
  const cap=meadowBudget.smooth.tufts,tail=cap-11*124;
  const clipped=()=>{
   assert.equal(garden.stats.tufts,cap);
   assert.equal(meshes.reduce((sum,m)=>sum+(m.visible?m.count:0),0),cap);
   const matches=meshes.filter(m=>m.visible&&m.count===tail);
   assert.equal(matches.length,1);return matches[0];
  };
  const prefix=(mesh:T.InstancedMesh)=>attrs(mesh).map(a=>a.array.slice(0,tail*a.itemSize));
  garden.setQuality('smooth');garden.update(0,0,0);
  const mesh=clipped(),savedPrefix=prefix(mesh);
  for(const a of attrs(mesh))a.clearUpdateRanges();
  garden.setQuality('high');garden.update(1,0,0);
  assert.equal(garden.stats.tufts,12*124);
  assert.equal(mesh.count,124);assert.deepEqual(prefix(mesh),savedPrefix);
  for(const a of attrs(mesh)){
   assert.deepEqual(a.updateRanges,[{start:tail*a.itemSize,count:(124-tail)*a.itemSize}]);
   a.clearUpdateRanges();
  }
  garden.setQuality('smooth');garden.update(2,0,0);
  assert.equal(clipped(),mesh);assert.deepEqual(prefix(mesh),savedPrefix);
  for(const a of attrs(mesh))assert.deepEqual(a.updateRanges,[]);
  garden.update(3,500,500);
  assert.equal(garden.stats.tufts,0);
  for(const m of meshes){assert.equal(m.count,0);assert.equal(m.visible,false);}
  garden.update(4,0,0);
  assert.deepEqual(prefix(clipped()),savedPrefix);
 }finally{
  for(const [key,descriptor] of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);
 }
});

test('covered desktop launch prepares only spare zero-count meadow tiles, even across a failed screen draw',async t=>{
 const saved=['matchMedia','document','fetch'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 t.after(()=>{
  for(const [key,descriptor] of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);
  else Reflect.deleteProperty(globalThis,key);
 });
 Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:()=>({matches:false})});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById:()=>null}});
 const cells=[[0,0,2,1],[1,1,2,1],[3,1,2,2],[22,0,2,0]];
 globalThis.fetch=async()=>new Response(JSON.stringify({version:1,cellSize:MEADOW_CELL,cells}));
 const scene=new T.Scene(),meadow=await addMeadow(scene);
 meadow.setQuality('high');meadow.update(0,0,0);meadow.update(1,22*MEADOW_CELL,0);
 const spare=scene.children.filter(m=>!m.visible) as T.InstancedMesh[];
 const live=scene.children.find(m=>m.visible) as T.InstancedMesh;
 assert.equal(spare.length,2);assert(live.count>0);
 const other=new T.InstancedMesh(live.geometry,live.material,1);
 other.name=live.name;other.visible=false;other.count=0;scene.add(other);
 const state=()=>scene.children.map(m=>{
  const mesh=m as T.InstancedMesh;
  return [mesh.id,mesh.count,mesh.visible,mesh.frustumCulled,mesh.instanceMatrix.version];
 });
 const before=state(),expected=live.count;
 let calls=0;
 const verify=()=>{
  calls++;assert.equal(other.visible,false);
  assert(live.visible&&live.frustumCulled&&live.count===expected);
  for(const m of spare)assert(m.visible&&!m.frustumCulled&&m.count===0);
 };
 withSpareMeadowBuffers(scene,verify);
 assert.deepEqual(state(),before);
 const failure=Error('covered screen draw failed');
 assert.throws(()=>withSpareMeadowBuffers(scene,()=>{verify();throw failure;}),e=>e===failure);
 assert.equal(calls,2);assert.deepEqual(state(),before);
 // Exercise the actual covered launch path, including a failed display draw.
 const view=new T.PerspectiveCamera(),rider=new T.Group();
 let throws=false,fences=0,screenCalls=0;
 const renderer={
  shadowMap:{enabled:false},getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:T.Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},setRenderTarget(){},
  getContext:()=>({isContextLost:()=>false,fenceSync(){fences++;return {};},clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}}),
  render(){
   screenCalls++;
   if(view.userData.prepareMeadowPool)verify();else assert.deepEqual(state(),before);
   if(throws)throw failure;
  }
 } as unknown as T.WebGLRenderer;
 const warm=()=>warmRideShadows(renderer,scene,rider,0,0,view,true,false,false,true);
 await warm();
 view.userData.prepareMeadowPool=true;
 await warm();assert.deepEqual(state(),before);
 throws=true;await assert.rejects(warm(),e=>e===failure);
 assert.deepEqual(state(),before);assert.equal(screenCalls,3);assert.equal(fences,2);
 assert.equal(calls,4);
 meadow.update(2,0,0);
 for(const m of spare)assert(m.visible&&m.frustumCulled&&m.count>0);
});
