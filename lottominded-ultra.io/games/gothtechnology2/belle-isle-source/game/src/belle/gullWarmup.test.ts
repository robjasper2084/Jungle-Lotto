import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {addGulls,queueBridgeGull} from './gulls.ts';
import {warmRideShadows} from './rideShadowWarmup.ts';
import {takePatrolDraw} from './stagePatrol.ts';
import {needsBridgePreflight} from './softwareLaunchPrograms.ts';

function fixture(t:{after(fn:()=>void):void}){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 const paint=new Proxy({},{get:()=>()=>{}});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>paint})}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');});
 const scene=new T.Scene(),birds=addGulls(scene),view=new T.PerspectiveCamera(60,1.6,.08,22000);
 const root=scene.children.find(o=>o.userData.warmIslandShaders)!;
 const x=94.62+338.97*.46,z=161.41+612.26*.46;
 view.position.set(x-2.32,13,z-4.2);view.lookAt(x,11.3,z);view.updateMatrixWorld(true);
 birds.update(0,209.87,369.58);birds.update(0,x,z);
 scene.updateMatrixWorld(true);
 return {scene,birds,view,root,x,z};
}

for(const fail of [false,true])test('the covered view binds the shared gull without advancing the flock, failure='+fail,async t=>{
 const {scene,birds,view,root,x,z}=fixture(t);
 assert.equal(needsBridgePreflight(.46),false);
 assert.equal(birds.stats.visible,0);
 const parent=root.parent,pose=root.matrixWorld.clone(),stats={...birds.stats},layers=root.layers.mask;
 const restored=()=>{
  assert.equal(root.parent,parent);assert.equal(root.visible,false);assert.equal(root.layers.mask,layers);
  assert.deepEqual(root.matrixWorld,pose);assert.deepEqual(birds.stats,stats);
 };
 const gl={isContextLost:()=>false,fenceSync(){restored();return {};},flush(){},ALREADY_SIGNALED:1,clientWaitSync(){return 1;},deleteSync(){}};
 let renders=0;
 const data=new Set<T.BufferAttribute|T.InterleavedBufferAttribute>();
 const renderer={shadowMap:{enabled:false},getContext:()=>gl,getRenderTarget:()=>null,
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
  getScissor:(v:T.Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  renderBufferDirect(_view:T.Camera,_scene:T.Scene,g:T.BufferGeometry){
   assert.equal(g.drawRange.count,3);
   for(const a of Object.values(g.attributes))data.add(a);
   if(fail)throw Error('interrupted covered draw');
  },
  render(){
   renders++;
   assert.ok(root.visible);scene.updateMatrixWorld(true);
   const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
   root.traverseVisible(o=>{
    if(o instanceof T.Mesh&&frustum.intersectsObject(o))renderer.renderBufferDirect(view,scene,o.geometry,o.material,o,{start:0,count:Infinity,materialIndex:0});
   });
  }
 } as unknown as T.WebGLRenderer;
 queueBridgeGull(scene,view);restored();
 const pass=warmRideShadows(renderer,scene,new T.Group(),x,z,view,false,false,false,true);
 if(fail)await assert.rejects(pass,/interrupted covered draw/);else await pass;
 restored();assert.equal(renders,1);assert.equal(takePatrolDraw(view),undefined);
 if(fail)return;
 assert.equal(data.size,7);
 birds.update(1,226.417289,408.963181);
 assert.equal(birds.stats.visible,2);
 for(const bird of scene.children.filter(o=>o.visible&&o.name===root.name))bird.traverse(o=>{
  if(o instanceof T.Mesh){
   assert.deepEqual(o.geometry.drawRange,{start:0,count:Infinity});
   for(const a of Object.values(o.geometry.attributes))assert.ok(data.has(a as T.BufferAttribute));
  }
 });
});

test('missing, live or detached gull sources leave the covered view alone',t=>{
 const {scene,view,root,birds}=fixture(t);
 queueBridgeGull(new T.Scene(),view);assert.equal(takePatrolDraw(view),undefined);
 birds.update(1,199,1310);assert.ok(root.visible);
 queueBridgeGull(scene,view);assert.equal(takePatrolDraw(view),undefined);
 root.visible=false;root.removeFromParent();
 queueBridgeGull(scene,view);assert.equal(takePatrolDraw(view),undefined);
});
