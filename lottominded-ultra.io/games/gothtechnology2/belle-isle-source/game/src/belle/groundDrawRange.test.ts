import {skipEmptyColourDraws} from './emptyColourDraws.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {limitStaticDrawToBounds,limitGroundDrawRange,orderPavementIndices,type GroundRange} from './groundDrawRange.ts';

test('each camera retains all intersecting triangles in one range and restores the mesh for other observers',()=>{
 for(const order of ['authored','joined pavement'] as const){
  const g=new T.BufferGeometry(),positions:number[]=[],indices:number[]=[];
  for(let row=0;row<30;row++)for(let col=0;col<40;col++){
   const id=indices.length,x=col*19,z=row*52;
   positions.push(x,0,z,x+7,0,z+8,x+14,0,z);indices.push(id,id+1,id+2);
  }
  // A long triangle intersects this view with its centroid several cells away.
  positions.push(-20,0,-50,1800,0,1200,-10,0,-50);indices.push(indices.length,indices.length+1,indices.length+2);
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  const ordered=indices.slice(),position=g.getAttribute('position');
  let bounds:GroundRange[];
  if(order==='joined pavement')bounds=orderPavementIndices(ordered,position);
  else{
   bounds=[];const p=new T.Vector3();
   for(let i=0;i<ordered.length;i+=192){
    const box=new T.Box3(),end=Math.min(ordered.length,i+192);
    for(let j=i;j<end;j++)box.expandByPoint(p.fromBufferAttribute(position,ordered[j]));
    bounds.push([end,box.min.x,box.min.y,box.min.z,box.max.x,box.max.y,box.max.z]);
   }
  }
  g.setIndex(ordered);
  const mesh=new T.Mesh(g,new T.MeshBasicMaterial());mesh.castShadow=true;mesh.position.set(41,2,-17);mesh.updateMatrixWorld();
  limitGroundDrawRange(mesh,bounds);const rebuilt=Array.from(g.index!.array);
  assert.deepEqual(rebuilt.filter((_,i)=>i%3===0).sort((a,b)=>a-b),indices.filter((_,i)=>i%3===0));
  if(order==='authored')assert.deepEqual(rebuilt,indices);
  const camera=new T.PerspectiveCamera(55,1,.1,450),scene=new T.Scene();
  let smallest=indices.length;for(const angle of [0,1.2,Math.PI,0]){
   camera.position.set(41,5,-17);camera.lookAt(41+Math.sin(angle)*100,1,-17+Math.cos(angle)*100);camera.updateMatrixWorld();
   const args=[{} as T.WebGLRenderer,scene,camera,g,mesh.material,undefined] as unknown as Parameters<typeof mesh.onBeforeRender>;
   mesh.onBeforeRender(...args);
   smallest=Math.min(smallest,g.drawRange.count);
   const submitted=new Set(rebuilt.slice(g.drawRange.start,g.drawRange.start+g.drawRange.count));
   const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld));
   const a=g.getAttribute('position'),vertex=new T.Vector3(),box=new T.Box3();
   for(let i=0;i<indices.length;i+=3){
    box.makeEmpty();for(let n=0;n<3;n++)box.expandByPoint(vertex.fromBufferAttribute(a,indices[i+n]));
    if(frustum.intersectsBox(box))assert(submitted.has(indices[i]),'conservative bounds retain every intersecting triangle');
   }
   const expected={...g.drawRange};mesh.onAfterRender(...args);assert.deepEqual(g.drawRange,{start:0,count:Infinity});
   const other=new T.PerspectiveCamera();
   const shadowArgs=[args[0],scene,other,camera,g,mesh.material,args[5]] as Parameters<typeof mesh.onBeforeShadow>;
   mesh.onBeforeShadow(...shadowArgs);assert.deepEqual(g.drawRange,expected);
   mesh.onAfterShadow(...shadowArgs);assert.deepEqual(g.drawRange,{start:0,count:Infinity});
  }
  assert(smallest<indices.length);mesh.material.dispose();g.dispose();
 }
});

test('Jefferson rejects only offscreen beach and streetlight boxes and restores the full draw on a turn',async t=>{
 const {readFileSync}=await import('node:fs');
 const {addStreetLighting}=await import('./streetLighting.ts');
 const {addBeach}=await import('./beach.ts');
 const {ParkTerrain}=await import('./terrain.ts');
 const assets=new URL('../../public/',import.meta.url);
 const map=JSON.parse(readFileSync(new URL('belle/map.json',assets),'utf8'));
 const terrain=new ParkTerrain(map,true),scene=new T.Scene();
 t.mock.method(globalThis,'fetch',async (url:string)=>{
  assert(['./belle/beach-surface.json','./belle/beach-surface.bin'].includes(url));
  return new Response(new Uint8Array(readFileSync(new URL(url,assets))));
 });
 t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture());
 await addBeach(scene,map,terrain);addStreetLighting(scene,map);
 scene.updateMatrixWorld(true);
 const camera=new T.PerspectiveCamera(60,1.6,.08,22000);
 const {a:[ax,az],b:[bx,bz]}=map.bridge,length=Math.hypot(bx-ax,bz-az),u=(bx-ax)/length,v=(bz-az)/length;
 for(const [name,s] of [['Mapped beach · sloping dry sand and wet shore',-110],['Streetlight fixtures 1,0',289],['Streetlight fixtures -1,0',470]] as const){
  const mesh=scene.getObjectByName(name);assert(mesh instanceof T.Mesh);
  const g=mesh.geometry as T.BufferGeometry,index=g.index!,position=g.getAttribute('position');
  mesh.material=mesh.material.clone();
  const source=index.array.slice(),x=ax+s*u-4.6*v,z=az+s*v+4.6*u,y=terrain.height(x,z);
  camera.position.set(x-u*4.8,y+2.7,z-v*4.8);
  const check=(hidden:boolean)=>{
   camera.updateMatrixWorld(true);
   const view=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   assert(view.intersectsObject(mesh),'the original sphere alone would submit this draw');
   if(hidden){
    const point=new T.Vector3();
    assert(view.planes.some(plane=>{
     for(let i=0;i<position.count;i++)if(plane.distanceToPoint(point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld))>=-.02)return false;
     return true;
    }),'one separating plane must reject every vertex with room for rounding');
   }
   let submitted=0;
   const renderer={properties:{get:(m:T.Material)=>({currentProgram:{},__version:m.version})},
    xr:{isPresenting:false},getRenderTarget:()=>null,renderBufferDirect(){submitted+=index.count;}
   } as unknown as T.WebGLRenderer;
   skipEmptyColourDraws(renderer,scene,()=>true,undefined,true);
   const args=[renderer,scene,camera,g,mesh.material,null!] as const;
   mesh.onBeforeRender(...args);
   renderer.renderBufferDirect(camera,scene,g,mesh.material,mesh,null!);
   assert.equal(submitted,hidden?0:index.count);
   assert.deepEqual(g.drawRange,{start:0,count:Infinity});
   mesh.onAfterRender(...args);
   assert.deepEqual(g.drawRange,{start:0,count:Infinity});
  };
  camera.lookAt(x,y+1,z);check(true);
  camera.lookAt(g.boundingSphere!.center);check(false);
  camera.lookAt(x,y+1,z);check(true);
  assert.equal(g.index,index);assert.deepEqual(index.array,source);
 }
});

test('failed cold or visible static draws cannot suppress picking or future visible submissions',()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.08,22000);
 const g=new T.PlaneGeometry(4,4),m=new T.MeshStandardMaterial(),mesh=new T.Mesh(g,m);
 scene.add(mesh);mesh.updateMatrixWorld(true);
 limitStaticDrawToBounds(mesh);
 camera.position.z=4;camera.lookAt(0,0,10);camera.updateMatrixWorld(true);
 const ray=new T.Raycaster(camera.position,new T.Vector3(0,0,-1));
 const hits=()=>ray.intersectObject(mesh).length;
 assert.equal(hits(),2);
 let warm=false;
 const renderer={properties:{get:()=>({currentProgram:warm?{}:undefined,__version:m.version})},
  xr:{isPresenting:false},getRenderTarget:()=>null,renderBufferDirect(){throw Error('submission failed');}
 } as unknown as T.WebGLRenderer;
 skipEmptyColourDraws(renderer,scene,()=>true,undefined,true);
 const draw=()=>{
  mesh.onBeforeRender(renderer,scene,camera,g,m,null!);
  renderer.renderBufferDirect(camera,scene,g,m,mesh,null!);
  mesh.onAfterRender(renderer,scene,camera,g,m,null!);
 };
 assert.throws(draw,/submission failed/);
 assert.equal(hits(),2);
 warm=true;draw();
 assert.equal(hits(),2);
 camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
 assert.throws(draw,/submission failed/);
 assert.equal(hits(),2);
 camera.lookAt(0,0,10);camera.updateMatrixWorld(true);
 const original=m.onBeforeCompile;
 m.onBeforeCompile=()=>{};
 assert.throws(draw,/submission failed/);
 m.onBeforeCompile=original;
 draw();
 g.attributes.position.needsUpdate=true;
 assert.throws(draw,/submission failed/);
 assert.deepEqual(g.drawRange,{start:0,count:Infinity});
 assert.equal(hits(),2);
});

test('warmed bridge views retain each visible fixture triangle in order, restoring every original index',async()=>{
 const {readFileSync}=await import('node:fs');
 const {addStreetLighting}=await import('./streetLighting.ts');
 const {ParkTerrain}=await import('./terrain.ts');
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const scene=new T.Scene(),terrain=new ParkTerrain(map,true);
 addStreetLighting(scene,map);scene.updateMatrixWorld(true);
 const camera=new T.PerspectiveCamera(60,1.6,.08,22000);
 const fixtures:T.Mesh[]=[];
 scene.traverse(o=>{if(o instanceof T.Mesh&&o.name.startsWith('Streetlight fixtures '))fixtures.push(o);});
 const point=new T.Vector3(),box=new T.Box3(),view=new T.Frustum();
 let cuts=0,omitted=0,submitted:T.BufferAttribute|undefined,count=0,fail=false,playing=true,warm=true;
 let target:T.WebGLRenderTarget|null=null;
 const renderer={properties:{get:(m:T.Material)=>({currentProgram:warm?{}:undefined,__version:m.version})},
  xr:{isPresenting:false},getRenderTarget:()=>target,
  renderBufferDirect(_camera:T.Camera,_scene:T.Scene,g:T.BufferGeometry){
   submitted=g.index!;count=Math.min(submitted.count,g.drawRange.count);
   if(fail)throw Error('fixture draw failed');
  }
 } as unknown as T.WebGLRenderer;
 skipEmptyColourDraws(renderer,scene,()=>playing,undefined,true);
 function draw(mesh:T.Mesh){
  count=0;submitted=undefined;
  const g=mesh.geometry as T.BufferGeometry,original=g.index,range={...g.drawRange};
  try{renderer.renderBufferDirect(camera,scene,g,mesh.material as T.Material,mesh,null!);}
  finally{assert.equal(g.index,original);assert.deepEqual(g.drawRange,range);}
  return submitted as T.BufferAttribute|undefined;
 }
 const u=Math.sin(map.spawn.heading),v=Math.cos(map.spawn.heading);
 for(const s of [0,95,185,361,470,600,738,900,1000,0]){
  const x=s*u,z=s*v,y=terrain.height(x,z);
  camera.position.set(x-u*4.8,y+3.1,z-v*4.8);camera.lookAt(x,y+1.4,z);camera.updateMatrixWorld(true);
  view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const mesh of fixtures){
   if(!view.intersectsObject(mesh))continue;
   const g=mesh.geometry as T.BufferGeometry,index=g.index!,position=g.getAttribute('position');
   const snapshot=index.array.slice(),result=draw(mesh);
   if(result===index)continue;
   if(result){
    cuts++;
    const version=result.version;
    assert.equal(draw(mesh),result);assert.equal(result.version,version);
   }
   // Walk the ORIGINAL stream in triples. Anything absent must fit wholly
   // outside a world-space clipping plane with room for transform rounding.
   let j=0;
   for(let i=0;i<snapshot.length;i+=3){
    if(result&&j<count&&snapshot[i]===result.array[j]&&snapshot[i+1]===result.array[j+1]&&snapshot[i+2]===result.array[j+2]){j+=3;continue;}
    box.makeEmpty();
    for(let k=i;k<i+3;k++)box.expandByPoint(point.fromBufferAttribute(position,snapshot[k]).applyMatrix4(mesh.matrixWorld));
    assert(!view.intersectsBox(box.expandByScalar(.019)));omitted++;
   }
   assert.equal(j,count);assert.deepEqual(index.array,snapshot);
  }
 }
 assert(cuts>0&&omitted>10000);
 const mesh=fixtures.find(o=>{const index=draw(o);return index&&index!==o.geometry.index;});assert(mesh);
 const g=mesh.geometry as T.BufferGeometry,index=g.index!,m=mesh.material as T.MeshStandardMaterial;
 fail=true;assert.throws(()=>draw(mesh),/fixture draw failed/);fail=false;
 playing=false;assert.equal(draw(mesh),index);playing=true;
 warm=false;assert.equal(draw(mesh),index);warm=true;
 target=new T.WebGLRenderTarget(2,2);assert.equal(draw(mesh),index);target.dispose();target=null;
 renderer.xr.isPresenting=true;assert.equal(draw(mesh),index);renderer.xr.isPresenting=false;
 m.wireframe=true;assert.equal(draw(mesh),index);m.wireframe=false;
 g.setDrawRange(0,36);assert.equal(draw(mesh),index);g.setDrawRange(0,Infinity);
 const compile=m.onBeforeCompile;m.onBeforeCompile=()=>{};assert.equal(draw(mesh),index);m.onBeforeCompile=compile;
 const privateOrder=draw(mesh);
 assert(privateOrder&&privateOrder!==index);
 index.needsUpdate=true;assert.equal(draw(mesh),index);
 const attributes=g.attributes;
 let disposed=false;
 g.addEventListener('dispose',()=>{disposed=g.attributes.fixtureOrder===privateOrder;});
 g.dispose();
 assert(disposed);assert.equal(g.attributes,attributes);
 assert.equal(g.dispose,T.BufferGeometry.prototype.dispose);
});
