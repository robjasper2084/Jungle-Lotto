import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {WebGLTextures} from 'three/src/renderers/webgl/WebGLTextures.js';
import {WebGLProperties} from 'three/src/renderers/webgl/WebGLProperties.js';
import {WebGLGeometries} from 'three/src/renderers/webgl/WebGLGeometries.js';
import {WebGLAttributes} from 'three/src/renderers/webgl/WebGLAttributes.js';
import {WebGLBindingStates} from 'three/src/renderers/webgl/WebGLBindingStates.js';
import {SkyReflections} from './skyReflections.ts';
import {VolumetricSky,skyRadiance} from './volumetricSky.ts';
import {waveField,recoverWaveFields} from './waveField.ts';
import {waterRenderer,recoverWaterRenderers} from './zWater.mjs';
import {createIslandSky} from './islandSky.ts';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';

// Records shader inputs and populated rows, not rendered pixels or GPU speed.
// Loss discards all simulated target contents, just as a real context does.
function fixture(){
 const canvas=new EventTarget();Object.assign(canvas,{style:{},clientWidth:1280,clientHeight:720,width:1280,height:720});
 let lost=false,target=null,scissor=new T.Vector4(0,0,1280,720),viewport=scissor.clone(),test=false,ratio=1;
 const contents=new Map(),draws=[];let onRender=()=>{};
 const gl={isContextLost:()=>lost,MAX_RENDERBUFFER_SIZE:1,getParameter:()=>8192,getExtension:()=>null,drawingBufferWidth:1280,drawingBufferHeight:720};
 const uniforms=material=>Object.fromEntries(Object.entries(material.uniforms??{}).filter(([,u])=>!(u.value instanceof T.Texture)).map(([key,u])=>[key,u.value?.toArray?u.value.toArray():u.value]));
 const renderer={domElement:canvas,xr:{enabled:true,isPresenting:false},autoClear:true,toneMapping:3,shadowMap:{needsUpdate:false,enabled:true,type:T.PCFShadowMap,autoUpdate:true},
  capabilities:{maxTextureSize:8192,getMaxAnisotropy:()=>16},getContext:()=>gl,
  getRenderTarget:()=>target,setRenderTarget:value=>{target=value;},getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getViewport:out=>out.copy(viewport),setViewport:(a,b,c,d)=>{viewport=a instanceof T.Vector4?a.clone():new T.Vector4(a,b,c,d);},
  getScissor:out=>out.copy(scissor),setScissor:(a,b,c,d)=>{scissor=a instanceof T.Vector4?a.clone():new T.Vector4(a,b,c,d);},
  getScissorTest:()=>test,setScissorTest:value=>{test=value;},getClearColor:out=>out.set(0x102030),getClearAlpha:()=>.5,setClearColor(){},
  getSize:out=>out.set(canvas.width/ratio,canvas.height/ratio),getPixelRatio:()=>ratio,
  setDrawingBufferSize(w,h,r){ratio=r;canvas.width=gl.drawingBufferWidth=w*r;canvas.height=gl.drawingBufferHeight=h*r;},
  render(scene,camera){
   const mesh=scene.isMesh?scene:scene.children.find(o=>o.isMesh),material=mesh?.material;
   const entry={target,scene,camera,scissor:scissor.toArray(),viewport:viewport.toArray(),uniforms:uniforms(material??{})};draws.push(entry);
   if(target){
    let rows=contents.get(target.texture);if(!rows){rows=new Map();const texture=target.texture;contents.set(texture,rows);target.addEventListener('dispose',()=>contents.delete(texture));}
    if(material?.uniforms?.source?.value){rows.clear();for(const [key,value]of contents.get(material.uniforms.source.value)??[])rows.set(key,value);}
    else rows.set(test&&scissor.w===1?scissor.y:0,JSON.stringify(entry.uniforms));
   }
   onRender(entry);
  }
 };
 return {renderer,canvas,gl,contents,draws,setRenderHook(fn){onRender=fn;},lose(){lost=true;contents.clear();canvas.dispatchEvent(new Event('webglcontextlost'));},restore(){lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));}};
}
// Real Three allocation/dispose listeners, backed by generation-tagged native
// handles. This checks lifetime/order, not shader compilation or GPU performance.
function nativeLifecycle(f){
 let generation=0,nextId=1,cache;const constants=new Map(),deletes=[],invalid=[];
 const base=f.gl,gl=new Proxy(base,{get(object,key){
  if(key==='getParameter')return parameter=>parameter===gl.MAX_VERTEX_ATTRIBS?16:8192;
  if(key in object)return object[key];
  if(typeof key!=='string')return undefined;
  if(/^[A-Z_0-9]+$/.test(key)){if(!constants.has(key))constants.set(key,nextId++);return constants.get(key);}
  const method=key.startsWith('create')?()=>({generation,id:nextId++,kind:key}):key.startsWith('delete')?handle=>{
   if(!handle)return;const entry={operation:key,generation,handleGeneration:handle.generation,lost:gl.isContextLost()};deletes.push(entry);
   if(!entry.lost&&entry.handleGeneration!==generation)invalid.push(entry);
  }:()=>{};
  object[key]=method;return method;
 }});
 const state=new Proxy({buffers:{depth:{getReversed:()=>false}}},{get:(object,key)=>key in object?object[key]:()=>true});
 const reset=()=>{
  const info={memory:{textures:0,geometries:0},render:{frame:0}},properties=new WebGLProperties();
  const textures=new WebGLTextures(gl,{has:()=>false,get:()=>null},state,properties,{maxSamples:4,maxTextures:16,maxTextureSize:8192},{convert:value=>value},info);
  const attributes=new WebGLAttributes(gl),bindings=new WebGLBindingStates(gl,attributes),geometries=new WebGLGeometries(gl,attributes,info,bindings);
  cache={properties,textures,attributes,bindings,geometries};
 };
 reset();f.gl=gl;f.renderer.getContext=()=>gl;
 const allocateTarget=target=>{if(target&&!gl.isContextLost()&&!cache.properties.has(target))cache.textures.setupRenderTarget(target);};
 const allocateMesh=mesh=>{
  if(!mesh?.isMesh||gl.isContextLost())return;
  const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
  cache.geometries.get(mesh,mesh.geometry);cache.geometries.update(mesh.geometry);
  cache.bindings.setup(mesh,material,{id:1,getAttributes:()=>({position:{location:0,locationSize:1}})},mesh.geometry,mesh.geometry.index);
  for(const uniform of Object.values(material.uniforms??{})){
   const texture=uniform.value;if(!texture?.image?.data)continue;
   if(texture.isData3DTexture)cache.textures.setTexture3D(texture,0);
   else if(texture.isDataTexture)cache.textures.setTexture2D(texture,0);
  }
 };
 const setTarget=f.renderer.setRenderTarget,render=f.renderer.render,restore=f.restore;
 f.renderer.setRenderTarget=target=>{allocateTarget(target);setTarget(target);};
 f.renderer.render=(scene,camera)=>{scene.traverse?.(allocateMesh);render(scene,camera);};
 f.restore=()=>{generation++;reset();restore();};
 return Object.assign(f,{nativeDeletes:deletes,invalidDeletes:invalid,allocateTarget,allocateMesh});
}
function allocateProbe(f,generator,target,scene){
 if(!generator._lodMeshes.length){
  generator._lodMeshes=[new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial())];
  generator._pingPongRenderTarget=new T.WebGLRenderTarget(12,16,{depthBuffer:false});
 }
 for(const mesh of generator._lodMeshes)f.allocateMesh(mesh);
 f.allocateTarget(generator._pingPongRenderTarget);f.allocateTarget(target);scene?.traverse(f.allocateMesh);
 return target;
}
function probeMock(t,f){
 const probes=[];
 t.mock.method(T.PMREMGenerator.prototype,'fromEquirectangular',function(texture){
  const target=new T.WebGLRenderTarget(768,256);target.texture.userData.rows=[...(f.contents.get(texture)??[])];probes.push(target);return target;
 });
 return probes;
}
const skyFrame=time=>({sun:new T.Vector3(.2,.8,.1),zenith:new T.Color(.1,.2,.3),horizon:new T.Color(.4,.5,.6),warm:new T.Color(.7,.4,.2),sunColor:new T.Color(1,.9,.8),coverage:.65,density:1,stretch:1,scale:1,time,night:0});
function advance(sky,frame,rows){for(let i=0;i<rows*2;i++)sky.update(frame);}

test('traced recovery reproduces the front, older probe and partial back at unchanged resolution and time',async t=>{
 const f=fixture(),world=new T.Scene(),probes=probeMock(t,f),sky=new VolumetricSky(f.renderer,world,1024);
 t.after(()=>sky.dispose());t.mock.method(performance,'now',()=>10_000);
 advance(sky,skyFrame(10),256);assert.equal(probes.length,1);
 const oldProbeRows=structuredClone(world.environment.userData.rows);
 advance(sky,skyFrame(20),256);assert.equal(probes.length,1,'five-second probe cadence is unchanged');
 const front=skyRadiance.texture.value,frontRows=[...f.contents.get(front)];
 advance(sky,skyFrame(30),7);
 const back=f.draws.at(-1).target,backRows=[...f.contents.get(back.texture)].filter(([row])=>row<7||row>=256&&row<263);
 f.lose();assert.equal(skyRadiance.ready.value,0);f.restore();
 let yields=0;
 await sky.recoverGraphics(true,undefined,async()=>{yields++;assert.equal(skyRadiance.ready.value,0);});
 assert(yields>0);assert.equal(skyRadiance.ready.value,1);assert.equal(skyRadiance.texture.value,front);
 assert.deepEqual([...f.contents.get(front)],frontRows);
 assert.deepEqual(world.environment.userData.rows,oldProbeRows,'probe keeps its own original capture time');
 assert.deepEqual([...f.contents.get(back.texture)].filter(([row])=>row<7||row>=256&&row<263),backRows);
 const boundary=f.draws.length;advance(sky,skyFrame(30),1);
 assert.deepEqual(f.draws.slice(boundary).map(d=>d.scissor),[[0,7,1024,1],[0,263,1024,1]],'unfinished progressive row resumes exactly');
 assert.deepEqual(f.draws.slice(boundary).map(d=>d.viewport),[[0,0,1024,512],[0,0,1024,512]]);
});

test('a second context loss during sky reconstruction never publishes partial panorama or stale probe',async t=>{
 const f=fixture(),world=new T.Scene(),sky=new VolumetricSky(f.renderer,world,1024);probeMock(t,f);t.after(()=>sky.dispose());
 advance(sky,skyFrame(10),256);f.lose();f.restore();
 const fallback=new T.Texture();world.environment=fallback;let once=false;
 await assert.rejects(sky.recoverGraphics(true,undefined,async()=>{if(!once){once=true;f.lose();f.restore();}}),/context changed/);
 assert.equal(skyRadiance.ready.value,0);assert.equal(world.environment,fallback);
 await sky.recoverGraphics(true,undefined,async()=>{});assert.equal(skyRadiance.ready.value,1);assert.notEqual(world.environment,fallback);
});

test('aborted sky reconstruction retains interruption and can be retried without publishing incomplete work',async t=>{
 const f=fixture(),world=new T.Scene(),sky=new VolumetricSky(f.renderer,world,1024);probeMock(t,f);t.after(()=>sky.dispose());
 advance(sky,skyFrame(10),256);f.lose();f.restore();
 const controller=new AbortController();
 await assert.rejects(sky.recoverGraphics(true,controller.signal,async()=>controller.abort()),{name:'AbortError'});
 assert.equal(skyRadiance.ready.value,0);
 const count=f.draws.length;sky.update(skyFrame(999));assert.equal(f.draws.length,count,'normal updates remain blocked');
 await sky.recoverGraphics(true,undefined,async()=>{});assert.equal(skyRadiance.ready.value,1);
});

test('an unfinished panorama stays unpublished after restoring its exact partial rows',async t=>{
 const f=fixture(),world=new T.Scene(),sky=new VolumetricSky(f.renderer,world,1024);probeMock(t,f);t.after(()=>sky.dispose());
 advance(sky,skyFrame(12),3);const target=f.draws.at(-1).target,rows=[...f.contents.get(target.texture)];
 f.lose();f.restore();await sky.recoverGraphics(false,undefined,async()=>{});
 assert.equal(skyRadiance.ready.value,0);assert.deepEqual([...f.contents.get(target.texture)],rows);
});

test('layered reflection recovery uses original frozen uniforms and probe dimensions',t=>{
 const f=fixture(),world=new T.Scene(),fallback=new T.Texture();world.environment=fallback;
 const material=new T.ShaderMaterial({uniforms:{cloudTime:{value:2},zenith:{value:new T.Color(.1,.2,.3)},source:{value:new T.Texture()}},fragmentShader:'gl_FragColor=vec4(max(color,vec3(0.)),1.);'});
 const captures=[];
 t.mock.method(T.PMREMGenerator.prototype,'fromScene',function(scene,sigma,near,far,options){
  const u=scene.children[0].material.uniforms;captures.push({time:u.cloudTime.value,color:u.zenith.value.toArray(),source:u.source.value,size:options.size,sigma,near,far});
  return new T.WebGLRenderTarget(options.size*3,options.size*4);
 });
 const sky=new SkyReflections(world,f.renderer,material);t.after(()=>sky.dispose());sky.prepare(4,14,.5,'high');
 const original=world.environment;material.uniforms.cloudTime.value=999;material.uniforms.zenith.value.setRGB(.9,.8,.7);
 f.lose();f.restore();assert.equal(captures.length,1,'events do not submit work');
 sky.recoverGraphics(fallback,true);
 assert.deepEqual(captures[1],captures[0]);assert.notEqual(world.environment,original);assert.equal(material.uniforms.cloudTime.value,999);
 assert.equal(sky.ownsEnvironment(world.environment),true);
});

test('same-frame river height data is re-created once without advancing its clock',()=>{
 const f=fixture(),field=waveField(f.renderer),frame=Object.freeze({sequence:1,scale:2,time:17,centreX:24,centreZ:48,flat:false,running:false,reducedMotion:true});
 field.update(frame);field.update(frame);assert.equal(f.draws.length,1);const original=f.draws[0].uniforms;
 f.lose();field.update(frame);assert.equal(f.draws.length,1);f.restore();assert.equal(f.draws.length,1);
 recoverWaveFields(f.renderer);assert.equal(f.draws.length,2);assert.deepEqual(f.draws[1].uniforms,original);
 field.update(frame);assert.equal(f.draws.length,2);field.dispose();recoverWaveFields(f.renderer);assert.equal(f.draws.length,2);
});

test('a lost river draw is not cached as valid, and aborted recovery submits nothing',()=>{
 const f=fixture(),field=waveField(f.renderer),frame={sequence:1,time:1,centreX:2,centreZ:3,flat:false,running:true,reducedMotion:false};
 field.update(frame);f.setRenderHook(()=>f.lose());field.update({...frame,time:2});f.setRenderHook(()=>{});f.restore();
 const controller=new AbortController();controller.abort();const count=f.draws.length;
 assert.throws(()=>recoverWaveFields(f.renderer,controller.signal),{name:'AbortError'});assert.equal(f.draws.length,count);
 recoverWaveFields(f.renderer);assert.equal(f.draws.at(-1).uniforms.riverTime,1,'last successfully displayed frame is preserved');field.dispose();
});

function waterFixture(t){
 const f=fixture(),scene=new T.Scene(),sun=new T.DirectionalLight(),dialog={style:{},dataset:{}};scene.add(sun);
 const originalDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({textContent:'',remove(){}}),head:{append(){}}}});
 t.after(()=>{if(originalDocument)Object.defineProperty(globalThis,'document',originalDocument);else Reflect.deleteProperty(globalThis,'document');});
 const captures=[];let onProbe=()=>{};
 t.mock.method(T.PMREMGenerator.prototype,'fromScene',function(environment,sigma){
  const target=new T.WebGLRenderTarget(768,1024);captures.push({environment,sigma,target});onProbe(target,this,environment);return target;
 });
 const water=waterRenderer(f.renderer,scene,sun,dialog),camera=new T.PerspectiveCamera(60,16/9,.1,500);camera.position.set(1,2,3);camera.updateMatrixWorld();
 return{...f,water,scene,sun,dialog,camera,captures,onProbe(fn){onProbe=fn;}};
}
test('submerged review restores its own environment and native 4K targets at the last simulation snapshot',async t=>{
 const f=waterFixture(t);t.after(()=>f.water.dispose());
 f.water.frame(f.camera,31,null,{speed:8,pose:{heading:.7}},true);
 assert.equal(f.draws.length,2);const first=f.draws[0],post=f.draws[1],previousEnvironment=f.scene.environment;
 f.lose();f.restore();await recoverWaterRenderers(f.renderer);
 assert.equal(f.captures.length,2);assert.equal(f.captures[1].sigma,.065);assert.notEqual(f.scene.environment,previousEnvironment);
 assert.equal(f.draws.length,4);assert.equal(f.draws[2].target,first.target);assert.equal(first.target.width,3840);assert.equal(first.target.height,2160);
 assert.equal(f.draws[3].uniforms.clockZ,post.uniforms.clockZ);assert.equal(f.draws[3].uniforms.velocity,8);assert.deepEqual(f.draws[3].uniforms.headingZ,post.uniforms.headingZ);
 assert.equal(f.dialog.dataset.width,'3840');assert.equal(f.dialog.dataset.height,'2160');
 f.water.dispose();await recoverWaterRenderers(f.renderer);assert.equal(f.captures.length,2,'disposed owners are removed');
});

test('submerged recovery rejects a replacement context before publishing its probe',async t=>{
 const f=waterFixture(t);t.after(()=>f.water.dispose());const before=f.scene.environment;let discarded=false;
 f.lose();f.restore();f.onProbe(target=>{target.addEventListener('dispose',()=>{discarded=true;});f.lose();f.restore();});
 await assert.rejects(recoverWaterRenderers(f.renderer),/context changed/);assert.equal(f.scene.environment,before);
 assert.equal(discarded,false,'a candidate invalidated before publication must not call native disposal after restoration');
 f.onProbe(()=>{});await recoverWaterRenderers(f.renderer);assert.notEqual(f.scene.environment,before);
});

test('actual Three listeners expose old-context deletion if retirement waits until restoration',()=>{
 const f=nativeLifecycle(fixture()),target=new T.WebGLRenderTarget(4,4,{depthBuffer:false});
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial());
 f.allocateTarget(target);f.allocateMesh(mesh);f.lose();f.restore();target.dispose();mesh.geometry.dispose();
 assert.deepEqual(new Set(f.invalidDeletes.map(entry=>entry.operation)),new Set(['deleteFramebuffer','deleteTexture','deleteBuffer','deleteVertexArray']));
});

test('river owner retires real Three listeners while lost and reuses its exact CPU target over two restorations',()=>{
 const f=nativeLifecycle(fixture()),field=waveField(f.renderer),frame={sequence:1,time:7,centreX:3,centreZ:5,scale:2,flat:false,running:false,reducedMotion:true};
 field.update(frame);const target=f.draws[0].target;
 for(let i=0;i<2;i++){
  const start=f.nativeDeletes.length;f.lose();assert(f.nativeDeletes.slice(start).every(entry=>entry.lost));
  f.restore();recoverWaveFields(f.renderer);assert.equal(f.draws.at(-1).target,target);
 }
 const start=f.nativeDeletes.length;field.dispose();assert(f.nativeDeletes.length>start,'current-context final allocations are released');
 assert.deepEqual(f.invalidDeletes,[]);
});

test('layered owner retires actual PMREM target, buffer and VAO listeners during loss and preserves environment ownership',t=>{
 const f=nativeLifecycle(fixture()),scene=new T.Scene(),fallback=new T.Texture();scene.environment=fallback;
 t.mock.method(T.PMREMGenerator.prototype,'fromScene',function(probe,sigma,near,far,{size}){return allocateProbe(f,this,new T.WebGLRenderTarget(size*3,size*4),probe);});
 const material=new T.ShaderMaterial({uniforms:{cloudTime:{value:2}},fragmentShader:'gl_FragColor=vec4(max(color,vec3(0.)),1.);'});
 const sky=new SkyReflections(scene,f.renderer,material);t.after(()=>sky.dispose());sky.prepare(4,14,.5,'high');
 const oldEnvironment=scene.environment;f.lose();assert.equal(sky.ownsEnvironment(oldEnvironment),true);
 assert(f.nativeDeletes.some(entry=>entry.operation==='deleteVertexArray'&&entry.lost));
 f.restore();sky.recoverGraphics(fallback,true);assert.notEqual(scene.environment,oldEnvironment);
 // Hidden/cancelled work may retry in the same healthy context; it must still
 // free those live allocations normally rather than suppress all disposal.
 const start=f.nativeDeletes.length;sky.recoverGraphics(fallback,true);assert(f.nativeDeletes.slice(start).some(entry=>!entry.lost));
 f.lose();f.restore();sky.dispose();assert.deepEqual(f.invalidDeletes,[]);
});

test('traced owner retires partial reconstruction listeners on a second loss without losing row/time state',async t=>{
 const f=nativeLifecycle(fixture()),scene=new T.Scene(),sky=new VolumetricSky(f.renderer,scene,1024);t.after(()=>sky.dispose());
 t.mock.method(performance,'now',()=>10_000);
 t.mock.method(T.PMREMGenerator.prototype,'fromEquirectangular',function(){return allocateProbe(f,this,new T.WebGLRenderTarget(768,256));});
 advance(sky,skyFrame(10),256);advance(sky,skyFrame(20),5);
 const front=skyRadiance.texture.value,back=f.draws.at(-1).target;
 f.lose();f.restore();let interrupted=false;
 await assert.rejects(sky.recoverGraphics(true,undefined,async()=>{if(!interrupted){interrupted=true;f.lose();f.restore();}}),/context changed/);
 await sky.recoverGraphics(true,undefined,async()=>{});
 assert.equal(skyRadiance.texture.value,front);const start=f.draws.length;advance(sky,skyFrame(20),1);
 assert.deepEqual(f.draws.slice(start).map(draw=>draw.scissor),[[0,5,1024,1],[0,261,1024,1]]);assert.equal(f.draws.at(-1).target,back);
 sky.dispose();assert.deepEqual(f.invalidDeletes,[]);
});

test('submerged owner retires real target listeners and uses the current restored shadow-map controller',async t=>{
 const f=nativeLifecycle(waterFixture(t));t.after(()=>f.water.dispose());
 f.allocateTarget(f.captures[0].target);
 f.onProbe((target,generator,environment)=>allocateProbe(f,generator,target,environment));
 f.water.frame(f.camera,31,null,{speed:8,pose:{heading:.7}},true);
 f.sun.shadow.map=new T.WebGLRenderTarget(8,8);f.allocateTarget(f.sun.shadow.map);
 const retiredShadows=f.renderer.shadowMap;f.lose();f.restore();
 f.renderer.shadowMap={enabled:false,type:T.BasicShadowMap,autoUpdate:false,needsUpdate:false};
 await recoverWaterRenderers(f.renderer);
 assert.equal(f.renderer.shadowMap.enabled,true);assert.equal(f.renderer.shadowMap.type,T.PCFShadowMap);assert.equal(f.renderer.shadowMap.autoUpdate,true);
 retiredShadows.enabled=false;retiredShadows.type=T.BasicShadowMap;
 f.water.dispose();assert.equal(f.renderer.shadowMap.enabled,true);assert.equal(f.renderer.shadowMap.type,T.PCFShadowMap);assert.equal(f.renderer.shadowMap.autoUpdate,true);
 assert.equal(retiredShadows.enabled,false);assert.equal(retiredShadows.type,T.BasicShadowMap);assert.deepEqual(f.invalidDeletes,[]);
});

test('unpublished submerged PMREM from a replaced generation is discarded without native deletion',async t=>{
 const f=nativeLifecycle(waterFixture(t));t.after(()=>f.water.dispose());f.allocateTarget(f.captures[0].target);
 f.lose();f.restore();f.onProbe((target,generator,environment)=>{allocateProbe(f,generator,target,environment);f.lose();f.restore();});
 await assert.rejects(recoverWaterRenderers(f.renderer),/context changed/);assert.deepEqual(f.invalidDeletes,[]);
 f.onProbe((target,generator,environment)=>allocateProbe(f,generator,target,environment));
 await recoverWaterRenderers(f.renderer);f.water.dispose();assert.deepEqual(f.invalidDeletes,[]);
});

test('island fallback registers retirement before HDR loading and preserves its source and shadow layout',async t=>{
 const priorRadiance=skyRadiance.texture.value;skyRadiance.texture.value=null;t.after(()=>{skyRadiance.texture.value=priorRadiance;});
 const f=nativeLifecycle(fixture()),scene=new T.Scene(),globals={
  window:new EventTarget(),location:{search:''},localStorage:{getItem:()=>null,setItem(){}},
  document:{getElementById:()=>null,createElement:()=>({setAttribute(){},add(){},append(){},isConnected:false})},
  Option:class{constructor(text,value){this.text=text;this.value=value;}}
 };
 for(const [key,value]of Object.entries(globals)){
  const previous=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else Reflect.deleteProperty(globalThis,key);});
 }
 const hdr=new T.DataTexture(new Uint16Array(4*2*4).fill(T.DataUtils.toHalfFloat(.5)),4,2,T.RGBAFormat,T.HalfFloatType);
 t.mock.method(HDRLoader.prototype,'loadAsync',async()=>{
  const sun=scene.children.find(object=>object.isDirectionalLight);sun.shadow.map=new T.WebGLRenderTarget(8,8);f.allocateTarget(sun.shadow.map);
  f.lose();f.restore();return hdr;
 });
 t.mock.method(T.PMREMGenerator.prototype,'fromEquirectangular',function(){return allocateProbe(f,this,new T.WebGLRenderTarget(384,512));});
 const sky=await createIslandSky(scene,f.renderer,()=>{});t.after(()=>sky.dispose());
 const initial=scene.environment,sun=scene.children.find(object=>object.isDirectionalLight),shadowSize=sun.shadow.mapSize.toArray();
 assert(f.nativeDeletes.some(entry=>entry.lost),'loss during HDR loading already retires the sun target');
 const stages=[];
 f.lose();f.restore();await sky.recoverGraphics(new T.PerspectiveCamera(),0,0,undefined,async(stage,work)=>{
  stages.push('begin:'+stage);await work();stages.push('end:'+stage);
 });
 assert.deepEqual(stages,['begin:sky-hdr-reflections','end:sky-hdr-reflections','begin:sky-layered-reflections','end:sky-layered-reflections','begin:sky-volumetric-panorama','end:sky-volumetric-panorama']);
 assert.notEqual(scene.environment,initial);assert.deepEqual(scene.environment.image,{width:384,height:512,depth:1});
 assert.equal(scene.userData.dayProbe.islandDayHDR.value,hdr);assert.deepEqual(sun.shadow.mapSize.toArray(),shadowSize);
 sky.dispose();assert.deepEqual(f.invalidDeletes,[]);
});
