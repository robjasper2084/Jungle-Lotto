import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {createShoreDetailPool} from './shoreDetail.ts';

test('empty shoreline tile stays out of the color pass and is restored after it', () => {
 const scene=new T.Scene();
 const geometry=new T.IcosahedronGeometry(1,0);
 const material=new T.MeshStandardMaterial();
 const stones=[10,30,35].map(x=>({x,y:0,z:20,yaw:0,sx:1,sy:1,sz:1,color:0xffffff}));
 const pool=createShoreDetailPool(scene,geometry,material,stones,'rocks','Test shoreline',{
  near:geometry.clone(),distant:geometry.clone(),viewBound:new T.Sphere(new T.Vector3(),1)
 });
 pool.setQuality('high');
 pool.update(22,0);
 scene.updateMatrixWorld(true);
 const tile=scene.getObjectByName('Test shoreline High') as T.InstancedMesh;
 const camera=new T.PerspectiveCamera(12,1,.1,120);
 camera.position.set(22,1,0);
 camera.lookAt(22,1,23);
 camera.updateMatrixWorld(true);
 let target:T.WebGLRenderTarget|null=null;
 const renderer={
  xr:{isPresenting:false},shadowMap:{type:T.PCFShadowMap},getRenderTarget:()=>target
 } as unknown as T.WebGLRenderer;
 scene.onBeforeRender(renderer,scene,camera,geometry,material,null!);
 assert.equal(tile.count,0);
 assert.equal(tile.visible,false);
 scene.onAfterRender(renderer,scene,camera,geometry,material,null!);
 assert.equal(tile.visible,true);
 target=new T.WebGLRenderTarget(1,1);
 scene.onBeforeRender(renderer,scene,camera,geometry,material,null!);
 assert.equal(tile.visible,true);
 scene.onAfterRender(renderer,scene,camera,geometry,material,null!);
 target.dispose();
 target=null;
 camera.lookAt(30,0,20);
 camera.updateMatrixWorld(true);
 scene.onBeforeRender(renderer,scene,camera,geometry,material,null!);
 assert.equal(tile.count,1);
 assert.equal(tile.visible,true);
 scene.onAfterRender(renderer,scene,camera,geometry,material,null!);
});

test('shore tiles reuse all transforms, restore a clipped view and skip redundant stone checks', t=>{
 const scene=new T.Scene(),geometry=new T.IcosahedronGeometry(1,0);
 const material=new T.MeshStandardMaterial();
 const stones=Array.from({length:120},(_,i)=>({
  x:[8,42,85][i%3],y:.5,z:20+i%11,yaw:i*.17,sx:1,sy:1+i%2,sz:.9,color:0x3377b0+i
 }));
 const pool=createShoreDetailPool(scene,geometry,material,stones,'rocks','Rock rows',{
  near:geometry.clone(),distant:geometry.clone(),viewBound:new T.Sphere(new T.Vector3(),3)
 });
 pool.setQuality('high');
 const tile=scene.getObjectByName('Rock rows High') as T.InstancedMesh;
 const positions=tile.instanceMatrix.array.slice(),colors=tile.instanceColor!.array.slice();
 pool.update(8,21);
 const parts:T.InstancedMesh[]=[];
 scene.traverse(o=>{if(o instanceof T.InstancedMesh&&o.name==='Rock rows High')parts.push(o);});
 assert.equal(parts.length,3);
 for(let i=0;i<stones.length;i++){
  const part=parts[i%3],row=Math.floor(i/3);
  assert.deepEqual(part.instanceMatrix.array.slice(row*16,row*16+16),positions.slice(i*16,i*16+16));
  assert.deepEqual(part.instanceColor!.array.slice(row*3,row*3+3),colors.slice(i*3,i*3+3));
 }
 pool.update(40,-130);
 scene.updateMatrixWorld(true);
 const camera=new T.PerspectiveCamera(65,1,.1,800);
 const renderer={xr:{isPresenting:false},shadowMap:{type:T.PCFShadowMap},getRenderTarget:()=>null} as unknown as T.WebGLRenderer;
 const draw=(fov:number)=>{
  camera.fov=fov;camera.updateProjectionMatrix();
  camera.position.set(42,1,-150);camera.lookAt(42,1,20);camera.updateMatrixWorld(true);
  scene.onBeforeRender(renderer,scene,camera,geometry,material,null!);
  scene.onAfterRender(renderer,scene,camera,geometry,material,null!);
 };
 const calls=t.mock.method(T.Frustum.prototype,'intersectsSphere');
 draw(6);assert.ok(tile.count>0&&tile.count<stones.length);
 draw(65);assert.equal(tile.count,stones.length);
 assert.deepEqual(tile.instanceMatrix.array,positions);assert.deepEqual(tile.instanceColor!.array,colors);
 const before=calls.mock.callCount();draw(65);
 assert.equal(calls.mock.callCount()-before,1);
 draw(6);assert.ok(tile.count>0&&tile.count<stones.length);
});
