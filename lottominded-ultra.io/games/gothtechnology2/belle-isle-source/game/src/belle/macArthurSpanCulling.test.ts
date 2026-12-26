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
