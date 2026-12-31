import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {cullMacArthurSpans} from './macArthurSpanCulling.ts';

function strip(count:number,indexed:boolean){
 const geometry=new T.BufferGeometry(),points=new Float32Array(count*9);
 for(let i=0;i<count;i++){
  const x=i*.1;
  points.set([x,0,0,x+.08,0,0,x,.8,0],i*9);
 }
 geometry.setAttribute('position',new T.BufferAttribute(points,3));
 if(indexed)geometry.setIndex(Array.from({length:count*3},(_,i)=>i));
 else{
  geometry.setAttribute('normal',new T.BufferAttribute(new Float32Array(count*9),3));
  geometry.setAttribute('uv',new T.BufferAttribute(new Float32Array(count*6),2));
 }
 const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial());
 mesh.name=indexed?'MacArthur strip':'MacArthur outer spandrel arches and cutwaters';
 return mesh;
}
function camera(x:number){
 const view=new T.OrthographicCamera(-1,1,1,-1,.1,20);
 view.position.set(x,.4,5);view.updateMatrixWorld();return view;
}

test('Trim both boundaries within a span independently for the rider and light, keeping full raycasts',()=>{
 const mesh=strip(1200,true),authored=mesh.geometry;
 cullMacArthurSpans(mesh);
 const display=mesh.geometry;
 const renderer={xr:{isPresenting:false},getRenderTarget:():object|null=>null};
 const rider=camera(10),light=camera(110);
 const color=[renderer,null,rider,display,mesh.material,null];
 const shadow=[renderer,null,rider,light,display,new T.MeshDepthMaterial(),null];
 const ray=new T.Raycaster(new T.Vector3(110.02,.2,5),new T.Vector3(0,0,-1));
 const full={start:0,count:Infinity};
 function check(view:T.Camera){
  const {start,count}=display.drawRange;
  assert(count>0&&count<3*180);
  assert.equal(start%3,0);assert.equal(count%3,0);
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
  for(let i=0;i<display.index!.count;i+=3){
   if(i>=start&&i<start+count)continue;
   const triangle=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(display.attributes.position,display.index!.getX(i+k)));
   assert(frustum.planes.some(p=>triangle.every(v=>p.distanceToPoint(v)<0)));
  }
 }
 Reflect.apply(mesh.onBeforeRender,mesh,color);check(rider);
 assert.equal(ray.intersectObject(mesh)[0]?.faceIndex,1100);
 assert.equal(mesh.geometry,display);assert.equal(authored.drawRange.count,Infinity);
 Reflect.apply(mesh.onAfterRender,mesh,color);assert.deepEqual(display.drawRange,full);
 Reflect.apply(mesh.onBeforeShadow,mesh,shadow);check(light);
 Reflect.apply(mesh.onAfterShadow,mesh,shadow);assert.deepEqual(display.drawRange,full);
 rider.position.x=160;rider.updateMatrixWorld();
 Reflect.apply(mesh.onBeforeRender,mesh,color);assert.equal(display.drawRange.count,0);
 Reflect.apply(mesh.onAfterRender,mesh,color);
 renderer.xr.isPresenting=true;
 Reflect.apply(mesh.onBeforeRender,mesh,color);assert.deepEqual(display.drawRange,full);
 Reflect.apply(mesh.onAfterRender,mesh,color);
 renderer.xr.isPresenting=false;renderer.getRenderTarget=()=>({});
 Reflect.apply(mesh.onBeforeRender,mesh,color);assert.deepEqual(display.drawRange,full);
 Reflect.apply(mesh.onAfterRender,mesh,color);
});

test('Authored spandrel order survives block 256 and a partial last block',()=>{
 const mesh=strip(256*64+7,false),position=mesh.geometry.attributes.position;
 cullMacArthurSpans(mesh);
 const index=mesh.geometry.index!;
 assert.equal(index.count,position.count);
 for(let i=0;i<index.count;i++){
  const vertex=index.getX(i);
  assert.equal(mesh.geometry.attributes.position.getX(vertex),position.getX(i));
  assert.equal(mesh.geometry.attributes.position.getY(vertex),position.getY(i));
 }
});

test('Desktop bridge draws reuse only identical static inputs and keep every corner in order',t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'matchMedia');
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'matchMedia',previous);else Reflect.deleteProperty(globalThis,'matchMedia');});
 for(const variant of ['barrier','bars','disabled','touch','unapproved','extra','dynamic','changed','other']){
  Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:(query:string)=>{
   assert.equal(query,'(pointer:coarse)');return {matches:variant==='touch'};
  }});
  const scene=new T.Scene(),root=new T.Group();
  scene.userData.batchOpaqueLandmarks=variant!=='disabled';scene.add(root);
  const geometry=new T.BufferGeometry(),material=new T.MeshStandardMaterial({side:T.DoubleSide});
  const points=[0,0,0,150,0,0,0,1,0],normals=[0,0,1,0,0,1,0,0,1];
  const position=new T.Float32BufferAttribute([...points,...points,-0,...points.slice(1)],3);
  const normal=new T.Float32BufferAttribute([...normals,...normals,...normals],3);
  // Equal coordinates alone do not join a hard edge, including signed zero.
  normal.setX(7,-0);normal.setY(8,1);
  geometry.setAttribute('position',position).setAttribute('normal',normal);
  geometry.setIndex([0,1,2,3,4,5,6,7,8]);
  if(variant==='extra')geometry.setAttribute('color',new T.Float32BufferAttribute([...normals,...normals,...normals],3));
  if(variant==='dynamic')position.setUsage(T.DynamicDrawUsage);
  const mesh=new T.Mesh(geometry,material);
  mesh.name=variant==='bars'?'MacArthur_Painted_steel_glazing_bars':
   variant==='other'?'MacArthur fixture':'MacArthur_MacArthur_galvanized_crash_barrier';
  const receipts=new Map([[mesh,{geometry,material,compile:material.onBeforeCompile,key:material.customProgramCacheKey}]]);
  if(variant==='changed')material.onBeforeCompile=()=>{};
  root.add(mesh);cullMacArthurSpans(root,variant==='unapproved'?undefined:receipts);
  const order=mesh.geometry.index!.array;
  assert.deepEqual([...geometry.index!.array],[0,1,2,3,4,5,6,7,8]);
  assert.deepEqual([...order],variant==='bars'||variant==='barrier'?[0,1,2,0,1,2,6,7,8]:[0,1,2,3,4,5,6,7,8],variant);
  for(const attribute of [position,normal]){
   const bits=new Uint32Array(attribute.array.buffer,attribute.array.byteOffset,attribute.array.length);
   for(let k=0;k<order.length;k++)for(let axis=0;axis<3;axis++)assert.equal(bits[3*order[k]+axis],bits[3*k+axis]);
  }
  const ray=new T.Raycaster(new T.Vector3(5,.2,5),new T.Vector3(0,0,-1));
  assert.deepEqual(ray.intersectObject(mesh).map(hit=>hit.face?.a),[0,3,6]);
  geometry.dispose();mesh.geometry.dispose();material.dispose();
 }
});
