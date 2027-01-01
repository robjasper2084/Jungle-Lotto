import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {releaseRiverPassStorage} from './detroitRiverTargets.ts';

function setup(renderShadows?:T.WebGLRenderer['shadowMap']['render']){
 const scene=new T.Scene(),sun=new T.DirectionalLight();
 scene.add(sun);sun.castShadow=true;
 const map=new T.WebGLRenderTarget(1536,1536);
 map.depthTexture=new T.DepthTexture(1536,1536,T.UnsignedIntType);
 map.depthTexture.compareFunction=T.LessEqualCompare;
 sun.shadow.map=map;
 const mirror=new T.WebGLRenderTarget(768,384,{type:T.HalfFloatType});
 scene.userData.bridgeReflection={biMirror:{value:mirror.texture}};
 const events:unknown[]=[];
 const writes:boolean[]=[],masks:boolean[]=[];
 let colour=true,fail=false;
 function setMask(next:boolean){if(next!==colour)masks.push(next);colour=next;}
 let current:T.WebGLRenderTarget|null=null,active=true,mip=0,face=0;
 const gl={FRAMEBUFFER:36160,COLOR_ATTACHMENT0:36064,DEPTH_ATTACHMENT:36096,
  invalidateFramebuffer(binding:number,attachments:number[]){events.push([current,binding,...attachments]);}};
 const renderer={
  shadowMap:{type:T.PCFShadowMap,enabled:true,render:renderShadows},xr:{isPresenting:false},
  state:{buffers:{color:{setMask}}},
  renderBufferDirect(_camera:T.Camera,_world:T.Scene,_geometry:T.BufferGeometry,material:T.Material){
   setMask(material.colorWrite);writes.push(material.colorWrite);
   if(fail)throw Error('depth submission');
  },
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
 return {scene,sun,renderer,events,map,mirror,finish,stop:()=>{active=false;},
  masks,writes,colour:()=>colour,throwDraw:()=>{fail=true;}};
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

function pass(){
 const depth=new T.MeshDepthMaterial({alphaTest:.4});
 const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
 mesh.castShadow=true;
 const view=new T.PerspectiveCamera();
 let body=()=>{};
 const f=setup(()=>body());
 const {renderer,scene,sun}=f;
 function draw(material:T.Material=depth,camera:T.Camera=sun.shadow.camera,world:T.Scene|null=null){
  // WebGLShadowMap passes null for world and ungrouped geometry in r185.
  renderer.renderBufferDirect(camera,world!,mesh.geometry,material,mesh,null!);
 }
 function run(fn:()=>void){
  body=fn;renderer.shadowMap.render([sun],scene,view);
 }
 return {...f,depth,mesh,view,draw,run};
}

test('stock PCF casters share one colour mask, including a replacement sun map',()=>{
 const {run,draw,renderer,sun,map,depth,masks,writes,colour,view,scene}=pass();
 const original=renderer.renderBufferDirect;
 run(()=>{
  for(const target of [map.clone(),map]){
   sun.shadow.map=target;
   renderer.setRenderTarget(target);
   assert.equal(colour(),true);
   for(let i=0;i<24;i++){
    draw();
    assert.equal(depth.colorWrite,true);
    assert.equal(depth.alphaTest,.4);
   }
  }
  renderer.setRenderTarget(null);
  assert.equal(colour(),true);
 });
 assert.equal(renderer.renderBufferDirect,original);
 assert.deepEqual(masks,[false,true,false,true]);
 assert.deepEqual(writes,Array(48).fill(false));
 draw(new T.MeshBasicMaterial(),view,scene);
 assert.equal(writes.at(-1),true);
});

test('depth submission and later callback exceptions restore the draw, material and colour mask',()=>{
 for(const during of [true,false]){
  const {run,draw,renderer,map,depth,masks,colour,throwDraw}=pass();
  const original=renderer.renderBufferDirect;
  assert.throws(()=>run(()=>{
   renderer.setRenderTarget(map);
   if(during)throwDraw();
   draw();
   throw Error('after shadow');
  }),during?/depth submission/:/after shadow/);
  assert.equal(renderer.renderBufferDirect,original);
  assert.equal(depth.colorWrite,true);
  assert.equal(colour(),true);
  assert.deepEqual(masks,[false,true]);
 }
});

test('custom depths, alternate cameras, other targets and ineligible passes keep colour writes',()=>{
 const {run,draw,renderer,mesh,view,scene,map,mirror,writes,stop,depth}=pass();
 run(()=>{
  renderer.setRenderTarget(map);
  draw();
  mesh.customDepthMaterial=depth;draw();mesh.customDepthMaterial=undefined;
  draw(depth,view);draw(depth,view,scene);
  depth.alphaToCoverage=true;draw();depth.alphaToCoverage=false;
  depth.depthWrite=false;draw();depth.depthWrite=true;
  const custom=new T.MeshDepthMaterial();
  custom.onBeforeCompile=()=>{};draw(custom);
  renderer.setRenderTarget(mirror);draw();
  renderer.setRenderTarget(map,0,1);draw();
  renderer.setRenderTarget(null);
 });
 const other=()=>run(()=>{renderer.setRenderTarget(map);draw();renderer.setRenderTarget(null);});
 renderer.xr.isPresenting=true;other();renderer.xr.isPresenting=false;
 renderer.shadowMap.type=T.VSMShadowMap;other();renderer.shadowMap.type=T.PCFShadowMap;
 scene.overrideMaterial=new T.MeshBasicMaterial();other();scene.overrideMaterial=null;
 map.samples=4;other();map.samples=0;
 stop();other();
 assert.deepEqual(writes,[false,...Array(13).fill(true)]);
});
