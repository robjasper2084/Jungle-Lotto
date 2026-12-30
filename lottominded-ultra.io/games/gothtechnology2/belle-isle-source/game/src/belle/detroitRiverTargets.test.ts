import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {releaseRiverPassStorage} from './detroitRiverTargets.ts';

function setup(){
 const scene=new T.Scene(),sun=new T.DirectionalLight();
 scene.add(sun);sun.castShadow=true;
 const map=new T.WebGLRenderTarget(1536,1536);
 map.depthTexture=new T.DepthTexture(1536,1536,T.UnsignedIntType);
 map.depthTexture.compareFunction=T.LessEqualCompare;
 sun.shadow.map=map;
 const mirror=new T.WebGLRenderTarget(768,384,{type:T.HalfFloatType});
 scene.userData.bridgeReflection={biMirror:{value:mirror.texture}};
 const events:unknown[]=[];
 let current:T.WebGLRenderTarget|null=null,active=true,mip=0,face=0;
 const gl={FRAMEBUFFER:36160,COLOR_ATTACHMENT0:36064,DEPTH_ATTACHMENT:36096,
  invalidateFramebuffer(binding:number,attachments:number[]){events.push([current,binding,...attachments]);}};
 const renderer={
  shadowMap:{type:T.PCFShadowMap,enabled:true},xr:{isPresenting:false},
  getContext:()=>gl,getRenderTarget:()=>current,getActiveMipmapLevel:()=>mip,getActiveCubeFace:()=>face,
  setRenderTarget(next:T.WebGLRenderTarget|null,cubeFace=0,level=0){current=next;face=cubeFace;mip=level;},
 } as unknown as T.WebGLRenderer;
 releaseRiverPassStorage(renderer,scene,()=>active);
 function finish(target:T.WebGLRenderTarget,level=0){
  renderer.setRenderTarget(target,0,level);
  assert.equal(renderer.getActiveMipmapLevel(),level);
  renderer.setRenderTarget(null);
  assert.equal(renderer.getRenderTarget(),null);
 }
 return {scene,sun,renderer,events,map,mirror,finish,stop:()=>{active=false;}};
}

test('PCF keeps its depth texture and the river mirror keeps its colour texture',()=>{
 const {map,mirror,events,finish,scene,sun}=setup();
 finish(map);finish(mirror);
 map.setSize(2048,2048);mirror.setSize(1536,768);
 finish(map);finish(mirror);
 assert.deepEqual(events,[[map,36160,36064],[mirror,36160,36096],[map,36160,36064],[mirror,36160,36096]]);
 assert.equal(scene.userData.bridgeReflection.biMirror.value,mirror.texture);
 assert.equal(sun.shadow.map?.depthTexture,map.depthTexture);
});

test('only complete single-sample river passes returning to the display qualify',()=>{
 const {scene,renderer,events,map,mirror,finish,stop}=setup();
 renderer.setRenderTarget(null);
 finish(mirror.clone());finish(map.clone());
 renderer.setRenderTarget(map);renderer.setRenderTarget(mirror.clone());renderer.setRenderTarget(null);
 finish(mirror,1);
 renderer.shadowMap.type=T.VSMShadowMap;finish(map);renderer.shadowMap.type=T.PCFShadowMap;
 map.depthTexture=null;finish(map);
 mirror.samples=4;finish(mirror);mirror.samples=0;
 mirror.depthTexture=new T.DepthTexture(768,384);finish(mirror);mirror.depthTexture=null;
 renderer.xr.isPresenting=true;finish(mirror);renderer.xr.isPresenting=false;
 scene.userData.bridgeReflection.biMirror.value=null;finish(mirror);
 scene.userData.bridgeReflection.biMirror.value=mirror.texture;
 stop();finish(mirror);
 assert.deepEqual(events,[]);
});
