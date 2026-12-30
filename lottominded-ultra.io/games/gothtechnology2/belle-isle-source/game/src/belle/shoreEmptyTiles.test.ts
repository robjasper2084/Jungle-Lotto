import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {createShoreDetailPool} from './shoreDetail.ts';
import {TreeInstanceVisibility} from './farTreeVisibility.ts';

test('a fully visible rock tile reuses the complete buffer only after restoring every source slot', t => {
 const scene=new T.Scene(),g=new T.IcosahedronGeometry(1,0),m=new T.MeshStandardMaterial();
 const stones=Array.from({length:96},(_,i)=>({x:4+i*.18,y:0,z:14,yaw:i*.01,sx:.27,sy:.32,sz:.27,color:0x223300+i}));
 const pool=createShoreDetailPool(scene,g,m,stones,'rocks','Guard',{
  near:g,distant:g,viewBound:new T.Sphere(new T.Vector3(),1)
 });
 pool.setQuality('high');pool.update(12,-90);scene.updateMatrixWorld(true);
 const tile=scene.getObjectByName('Guard High') as T.InstancedMesh;
 const originalMatrix=tile.instanceMatrix.array.slice(),originalColor=tile.instanceColor!.array.slice();
 const camera=new T.PerspectiveCamera(60,1,.1,400);
 const secondary=new T.WebGLRenderTarget(1,1);
 let target:T.WebGLRenderTarget|null=null;
 const renderer={xr:{isPresenting:false},shadowMap:{type:T.PCFShadowMap},getRenderTarget:()=>target} as unknown as T.WebGLRenderer;
 const testTile=t.mock.method(TreeInstanceVisibility.prototype,'render');
 function render(fov:number,x:number){
  camera.position.set(12,1,-90);camera.fov=fov;camera.updateProjectionMatrix();
  camera.lookAt(x,0,14);camera.updateMatrixWorld(true);
  testTile.mock.resetCalls();
  scene.onBeforeRender(renderer,scene,camera,g,m,null!);
  scene.onAfterRender(renderer,scene,camera,g,m,null!);
  return testTile.mock.callCount();
 }
 assert.equal(render(60,12),0);
 assert.equal(render(4,18),1);
 assert(tile.count>0&&tile.count<stones.length);
 assert.notEqual(tile.instanceMatrix.array[12],originalMatrix[12]);
 assert.equal(render(60,12),1,'a partial prefix must be rebuilt');
 const version=tile.instanceMatrix.version;
 assert.equal(render(60,11),0);
 assert.equal(tile.count,stones.length);
 assert.deepEqual(tile.instanceMatrix.array,originalMatrix);
 assert.deepEqual(tile.instanceColor!.array,originalColor);
 assert.equal(tile.instanceMatrix.version,version);
 target=secondary;
 assert.equal(render(60,12),1,'offscreen view uses the original path');
 target=null;renderer.xr.isPresenting=true;
 assert.equal(render(60,12),1,'XR uses the original path');
 renderer.xr.isPresenting=false;tile.position.x=1;tile.updateMatrix();scene.updateMatrixWorld(true);
 assert.equal(render(60,12),1,'world transform changed');
 secondary.dispose();g.dispose();m.dispose();
});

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
