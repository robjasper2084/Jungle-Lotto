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
