import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {spanMirror} from './spanMirror.mjs';

test('MacArthur reflection captures retain arch world transforms and update the sun without recomputing static copies',()=>{
 const world=new T.Scene(),group=new T.Group(),bridge=new T.Group();
 world.add(group);group.add(bridge);group.position.set(12,3,14);group.rotation.y=.2;bridge.position.set(240,1,400);
 world.userData.dayProbe={islandPhoto:{value:1}};
 const geometry=new T.BoxGeometry(2,4,6),material=new T.MeshStandardMaterial();
 function mesh(name,x){
  const m=new T.Mesh(geometry,material);m.name=name;m.position.set(x,4,10);m.rotation.z=.12;bridge.add(m);return m;
 }
 const arches=[mesh('MacArthur arch',-4),mesh('MacArthur_support',4)];
 mesh('MacArthur rail',8);mesh('MacArthur lamp',10);mesh('Other arch',12);
 world.updateMatrixWorld();
 const expected=arches.map(mesh=>mesh.matrixWorld.toArray());
 const currentTarget={name:'main'},captures=[];
 let activeTarget=currentTarget,alpha=.7,staticProducts=0;
 const renderer={
  xr:{enabled:true,isPresenting:false},shadowMap:{autoUpdate:true,needsUpdate:true},capabilities:{maxTextureSize:2048},
  autoClear:true,state:{buffers:{depth:{setMask(){}}}},domElement:{addEventListener(){}},
  getClearAlpha(){return alpha},setClearAlpha(value){alpha=value},
  getRenderTarget(){return activeTarget},setRenderTarget(target){activeTarget=target},
  render(scene,reflectionCamera){
   // WebGLRenderer updates the scene in this order with matrixWorldAutoUpdate enabled.
   if(captures.length===0){
    const copies=scene.children.filter(child=>child.isMesh);
    for(const copy of copies){
     const multiply=copy.matrixWorld.multiplyMatrices;
     copy.matrixWorld.multiplyMatrices=function(...args){staticProducts++;return multiply.apply(this,args)};
    }
   }
   scene.updateMatrixWorld();
   const copies=scene.children.filter(child=>child.isMesh);
   const sun=scene.children.find(child=>child.isDirectionalLight);
   assert.equal(copies.length,arches.length,'only selected arch/support meshes enter the reflection pass');
   assert(copies.every(copy=>copy.geometry===geometry&&copy.material===material&&copy.visible));
   assert.deepEqual(copies.map(copy=>copy.matrixWorld.toArray()),expected);
   assert.equal(renderer.shadowMap.autoUpdate,false);
   assert.equal(renderer.shadowMap.needsUpdate,false);
   assert.equal(renderer.xr.enabled,false);
   assert.equal(alpha,0);
   assert(reflectionCamera.isPerspectiveCamera);
   assert(activeTarget.isWebGLRenderTarget);
   captures.push({target:activeTarget,width:activeTarget.width,height:activeTarget.height,
    light:new T.Vector3().setFromMatrixPosition(sun.matrixWorld).toArray(),staticProducts});
  }
 };
 const camera=new T.PerspectiveCamera(65,16/9,.1,1000);
 camera.position.set(264,26,420);camera.lookAt(264,7,467);
 const capture=spanMirror(world,bridge,renderer);
 const dir1=new T.Vector3(2,8,3).normalize(),dir2=new T.Vector3(-1,7,4).normalize();
 capture(camera,dir1,'high');
 assert.equal(captures.length,1);assert.equal(captures[0].staticProducts,arches.length);
 assert.equal(captures[0].width,768);assert.equal(captures[0].height,384);
 assert.equal(world.userData.bridgeReflection.biMirror.value,captures[0].target.texture);
 assert(world.userData.bridgeReflection.biReflect.value>0);
 camera.position.x+=10;camera.lookAt(264,7,467);
 capture(camera,dir2,'high');
 assert.equal(captures.length,2,'camera movement still forces a fresh reflection');
 assert.equal(captures[1].target,captures[0].target);
 assert.deepEqual(captures[0].light,dir1.toArray());assert.deepEqual(captures[1].light,dir2.toArray());
 capture(camera,dir2,'high');
 assert.equal(captures.length,2,'an unchanged camera and sun still reuse the capture');
 capture(camera,dir2,'high',true);
 assert.equal(captures.length,3,'enhanced target still triggers a new capture');
 assert.equal(captures[2].target,captures[0].target);assert.equal(captures[2].width,1536);assert.equal(captures[2].height,768);
 assert.equal(activeTarget,currentTarget);assert.equal(alpha,.7);assert.equal(renderer.xr.enabled,true);
 assert.equal(renderer.shadowMap.autoUpdate,true);assert.equal(renderer.shadowMap.needsUpdate,true);
 assert.deepEqual(captures.map(c=>c.staticProducts),[arches.length,arches.length,arches.length],
  'the identity root should not force static arch copies to multiply their world matrices again');
});
