import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {installMapleShadowReuse} from './mapleShadowReuse.ts';

test('static depth is copied while moving casters are rendered on every refresh',()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),light=new T.DirectionalLight();
 const maple=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshStandardMaterial(),1);
 const actor=new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial());
 maple.castShadow=true;maple.frustumCulled=false;actor.castShadow=true;
 scene.add(maple,actor,light,light.target);
 scene.updateMatrixWorld(true);
 light.shadow.mapSize.set(16,16);
 light.shadow.map=new T.WebGLRenderTarget(16,16,{depthTexture:new T.DepthTexture(16,16)});
 const main=light.shadow.map;
 const depth=new Map<T.Texture,Set<string>>();
 let target:T.WebGLRenderTarget|null=null,treeDraws=0,actorDraws=0,copies=0,copyFails=false;
 const renderer={
  getRenderTarget:()=>target,
  setRenderTarget:(value:T.WebGLRenderTarget|null)=>{target=value;},
  clear:()=>{depth.set(target!.depthTexture!,new Set());},
  copyTextureToTexture:(source:T.Texture,destination:T.Texture)=>{
   if(copyFails)throw Error('copy unavailable');
   copies++;depth.set(destination,new Set(depth.get(source)));
  },
  renderBufferDirect:(_a:unknown,_b:unknown,_c:unknown,_d:unknown,o:T.Object3D)=>{
   if(o===maple)treeDraws++;else actorDraws++;
   depth.get(target!.depthTexture!)!.add(o.uuid);
  },
  shadowMap:{enabled:true,autoUpdate:false,needsUpdate:true,type:T.PCFShadowMap,render:()=>{
   target=light.shadow.map as T.WebGLRenderTarget;
   renderer.clear();
   for(const mesh of [maple,actor])renderer.renderBufferDirect(null,null,null,null,mesh);
   renderer.shadowMap.needsUpdate=false;
   target=null;
  }},
  xr:{isPresenting:false},capabilities:{reversedDepthBuffer:false},domElement:new EventTarget(),
 };
 const nativeDraw=renderer.renderBufferDirect,nativeShadowRender=renderer.shadowMap.render;
 installMapleShadowReuse(renderer as unknown as T.WebGLRenderer,scene,[maple],()=>true);
 function refresh(){
  renderer.shadowMap.needsUpdate=true;
  const render=renderer.shadowMap.render as T.WebGLRenderer['shadowMap']['render'];
  render.call(renderer.shadowMap,[light],scene,camera);
  assert.equal(light.shadow.map,main);
  assert.equal(renderer.renderBufferDirect,nativeDraw);
  assert.deepEqual(depth.get(main.depthTexture!),new Set([maple.uuid,actor.uuid]));
 }
 for(let i=0;i<6;i++)refresh();
 assert.equal(treeDraws,3);assert.equal(actorDraws,6);assert.equal(copies,4);
 maple.setMatrixAt(0,new T.Matrix4().makeTranslation(1,0,0));
 refresh();
 assert.equal(treeDraws,4);assert.equal(actorDraws,7);assert.equal(copies,4);
 refresh();refresh();
 assert.equal(copies,5,'the updated instance transforms have a replacement cache');
 light.position.set(4,2,3);
 scene.updateMatrixWorld(true);
 refresh();
 assert.equal(copies,5,'a changed light view rebuilds the complete map');
 refresh();refresh();
 assert.equal(copies,6);
 copyFails=true;
 refresh();
 assert.equal(copies,6,'copy failure restores the complete original shadow pass');
 assert.equal(target,null);
 for(let generation=0;generation<2;generation++){
  const before:{treeDraws:number;actorDraws:number;copies:number}={treeDraws,actorDraws,copies};
  const retiredOwner=renderer.shadowMap;
  copyFails=false;depth.clear();
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
  renderer.shadowMap={...retiredOwner,render:nativeShadowRender};
  renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(retiredOwner.render,nativeShadowRender,'the retired owner no longer holds the cache wrapper');
  for(let i=0;i<6;i++)refresh();
  assert.equal(treeDraws-before.treeDraws,3,'fresh static depths are cached again after restoration');
  assert.equal(actorDraws-before.actorDraws,6,'moving casters remain present on every restored refresh');
  assert.equal(copies-before.copies,4,'the new native owner uses its newly rendered depth cache');
 }
});
