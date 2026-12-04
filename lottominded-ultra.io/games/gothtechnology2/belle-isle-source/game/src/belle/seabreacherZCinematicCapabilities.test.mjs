import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createSeabreacherCinematic} from './seabreacherZCinematic.mjs';

class Canvas extends EventTarget {
 listeners=new Map();
 addEventListener(type,callback,options){
  super.addEventListener(type,callback,options);
  if(!this.listeners.has(type))this.listeners.set(type,new Set());
  this.listeners.get(type).add(callback);
 }
 removeEventListener(type,callback,options){super.removeEventListener(type,callback,options);this.listeners.get(type)?.delete(callback);}
 count(type){return this.listeners.get(type)?.size??0;}
}
function context(){
 const state={lost:false,maxRenderbufferSize:8192,halfFloatColor:true,complete:true,viewport:[0,0,2560,1440],reportedViewport:null};
 const calls={limit:0,extension:0,viewport:0,completeness:0,samples:0,attributes:0};
 const gl={MAX_RENDERBUFFER_SIZE:0x84e8,MAX_SAMPLES:0x8d57,VIEWPORT:0xba2,FRAMEBUFFER:0x8d40,FRAMEBUFFER_COMPLETE:0x8cd5,
  isContextLost(){return state.lost;},
  getParameter(parameter){
   if(parameter===this.MAX_RENDERBUFFER_SIZE){calls.limit++;return state.maxRenderbufferSize;}
   if(parameter===this.MAX_SAMPLES){calls.samples++;return 8;}
   if(parameter===this.VIEWPORT){calls.viewport++;return state.reportedViewport??state.viewport;}
   throw Error('Unexpected GL parameter '+parameter);
  },
  getExtension(name){assert.equal(name,'EXT_color_buffer_float');calls.extension++;return state.halfFloatColor?{}:null;},
  getContextAttributes(){calls.attributes++;return {antialias:true};},
  checkFramebufferStatus(target){assert.equal(target,this.FRAMEBUFFER);calls.completeness++;return state.complete?this.FRAMEBUFFER_COMPLETE:0x8cd6;}
 };
 return {gl,state,calls};
}
function rendererFixture(initial=context()){
 let current=initial,target=null;
 const viewport=new T.Vector4(3,5,2560,1440),scissor=new T.Vector4(7,11,2200,1200);
 let scissorTest=true;
 const draws=[],targets=new Set();
 const renderer={domElement:new Canvas(),capabilities:{maxTextureSize:8192,getMaxAnisotropy:()=>16},
  shadowMap:{enabled:false,autoUpdate:false,needsUpdate:true},autoClear:false,
  info:{render:{calls:0,triangles:0}},
  getContext:()=>current.gl,getDrawingBufferSize(out){return out.set(2560,1440);},
  getRenderTarget:()=>target,getViewport:out=>out.copy(viewport),getScissor:out=>out.copy(scissor),getScissorTest:()=>scissorTest,
  setViewport(value){viewport.copy(value);current.state.viewport=value.toArray();},
  setScissor(value){scissor.copy(value);},setScissorTest(value){scissorTest=value;},
  setRenderTarget(value){target=value;if(value)targets.add(value);current.state.viewport=value?value.viewport.toArray():viewport.toArray();},
  render(scene,camera){
   draws.push({scene,camera,target,viewport:current.state.viewport.slice(),aspect:camera.aspect,shadow:{...this.shadowMap},autoClear:this.autoClear});
   this.info.render.calls=target?31:1;this.info.render.triangles=target?42000:2;
  }
 };
 return {renderer,draws,targets,get context(){return current;},replaceContext(value){current=value;},
  restoredState(){return {target,viewport:viewport.toArray(),scissor:scissor.toArray(),scissorTest,shadow:{...renderer.shadowMap},autoClear:renderer.autoClear};}};
}
function fixture(){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(61,4/3,.08,1000),sun=new T.DirectionalLight(0xffffff,2);
 scene.background=new T.Color(0x315e64);scene.add(camera,sun);camera.position.y=-3;sun.position.set(-18,35,12);
 const bed=new T.Mesh(new T.PlaneGeometry(15,15,3,3).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color:0x686e54}));
 bed.position.y=-8;scene.add(bed);
 const geometry=bed.geometry,material=bed.material;
 const cinematic=createSeabreacherCinematic({scene,camera,sun,beds:[bed],bounds:{minX:-7.5,maxX:7.5,minZ:-7.5,maxZ:7.5,minimumDepth:8}});
 const r=rendererFixture(),original=r.restoredState(),projection=camera.projectionMatrix.clone();
 const draw=(options={},renderer=r.renderer)=>cinematic.render(renderer,{dt:1/60,force4k:true,...options});
 function assertRestored(){assert.deepEqual(r.restoredState(),original);assert.equal(camera.aspect,4/3);assert.deepEqual(camera.projectionMatrix.elements,projection.elements);}
 return {...r,scene,camera,cinematic,draw,assertRestored,dispose(){cinematic.dispose();geometry.dispose();material.dispose();}};
}

test('actual 4K renders reuse immutable queries while preserving targets, output and every mutable validation',()=>{
 const f=fixture();
 try{
  const first=f.draw(),second=f.draw({reduced:true}),third=f.draw();
  for(const result of [first,second,third]){
   assert.equal(result.mode,'cinematic-4k');assert.equal(result.width,3840);assert.equal(result.height,2160);
   assert.equal(result.anisotropy,16);assert.equal(result.requestedShadowSize,2048);assert.equal(result.screenSpaceTransmission,true);
  }
  assert.deepEqual(f.context.calls,{limit:1,extension:1,viewport:3,completeness:3,samples:1,attributes:1});
  assert.equal(f.targets.size,1);assert.equal(f.draws.length,6);
  const target=[...f.targets][0];assert.equal(target.texture.type,T.HalfFloatType);assert.equal(target.samples,4);
  assert.equal(target.width,3840);assert.equal(target.height,2160);
  for(const draw of f.draws.filter(draw=>draw.scene===f.scene)){
   assert.equal(draw.target,target);assert.deepEqual(draw.viewport,[0,0,3840,2160]);assert.equal(draw.aspect,16/9);
   assert.equal(draw.shadow.enabled,true);assert.equal(draw.shadow.autoUpdate,true);assert.equal(draw.autoClear,true);
  }
  f.assertRestored();
 }finally{f.dispose();}
});

test('native frames do not read 4K limits and leaving 4K preserves target disposal/reallocation',()=>{
 const f=fixture();
 try{
  assert.equal(f.draw({force4k:false}).mode,'cinematic-native');assert.equal(f.context.calls.limit,0);assert.equal(f.context.calls.extension,0);
  f.draw();const first=[...f.targets][0];let disposed=0;first.addEventListener('dispose',()=>disposed++);
  f.draw({force4k:false});assert.equal(disposed,1);f.draw();
  assert.equal(f.targets.size,2);assert.equal(f.context.calls.limit,1);assert.equal(f.context.calls.extension,1);
  assert.equal(f.context.calls.viewport,2);assert.equal(f.context.calls.completeness,2);f.assertRestored();
 }finally{f.dispose();}
});

test('a warm capability cache cannot suppress new framebuffer or viewport failures',()=>{
 const f=fixture();
 try{
  f.draw();f.context.state.complete=false;
  assert.throws(()=>f.draw(),/4K render target not complete/);f.assertRestored();
  f.context.state.complete=true;f.context.state.reportedViewport=[0,0,1920,1080];
  assert.throws(()=>f.draw(),/4K render target not complete/);f.assertRestored();
  f.context.state.reportedViewport=null;f.draw();f.assertRestored();
  assert.equal(f.context.calls.limit,1);assert.equal(f.context.calls.extension,1);
  assert.equal(f.context.calls.viewport,4);assert.equal(f.context.calls.completeness,4);
 }finally{f.dispose();}
});

test('loss and restoration of the same GL object discard successful limits and preserve rejection',()=>{
 const f=fixture(),canvas=f.renderer.domElement;
 try{
  f.draw();const identity=f.renderer.getContext();
  f.context.state.lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.throws(()=>f.draw(),/WebGL context is lost/);assert.equal(f.context.calls.limit,1);f.assertRestored();
  f.context.state.lost=false;f.context.state.maxRenderbufferSize=2048;canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(f.renderer.getContext(),identity);assert.throws(()=>f.draw(),/no silent resolution downgrade/);assert.equal(f.context.calls.limit,2);f.assertRestored();
  f.context.state.maxRenderbufferSize=8192;f.context.state.halfFloatColor=false;canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.throws(()=>f.draw(),/no silent resolution downgrade/);assert.equal(f.context.calls.extension,3);
  f.context.state.halfFloatColor=true;canvas.dispatchEvent(new Event('webglcontextrestored'));f.draw();
  assert.equal(f.context.calls.limit,4);assert.equal(f.context.calls.extension,4);assert.equal(f.targets.size,1);f.assertRestored();
 }finally{f.dispose();}
});

test('loss detected before its event cannot retain previously successful capabilities',()=>{
 const f=fixture();
 try{
  f.draw();f.context.state.lost=true;
  assert.throws(()=>f.draw(),/WebGL context is lost/);assert.equal(f.context.calls.limit,1);
  f.context.state.lost=false;f.context.state.halfFloatColor=false;
  assert.throws(()=>f.draw(),/no silent resolution downgrade/);assert.equal(f.context.calls.limit,2);assert.equal(f.context.calls.extension,2);f.assertRestored();
 }finally{f.dispose();}
});

test('loss or an exception between capability reads never installs a partial cache',()=>{
 for(const failure of ['loss','throw']){
  const f=fixture(),gl=f.context.gl,read=gl.getExtension;let fail=true;
  gl.getExtension=function(name){const value=read.call(this,name);if(fail){if(failure==='throw')throw Error('Extension query failed');f.context.state.lost=true;}return value;};
  try{
   assert.throws(()=>f.draw(),failure==='throw'?/Extension query failed/:/WebGL context is lost/);f.assertRestored();
   fail=false;f.context.state.lost=false;f.context.state.halfFloatColor=false;
   assert.throws(()=>f.draw(),/no silent resolution downgrade/);
   assert.equal(f.context.calls.limit,2);assert.equal(f.context.calls.extension,2);assert.equal(f.targets.size,0);f.assertRestored();
  }finally{f.dispose();}
 }
});

test('renderer, context and canvas changes invalidate limits and release old event listeners',()=>{
 const f=fixture(),originalCanvas=f.renderer.domElement;
 try{
  f.draw();const otherRenderer=Object.create(f.renderer);
  f.draw({},otherRenderer);f.draw();assert.equal(f.context.calls.limit,3);
  assert.equal(originalCanvas.count('webglcontextlost'),1);assert.equal(originalCanvas.count('webglcontextrestored'),1);
  const replacement=context();f.replaceContext(replacement);f.draw();assert.equal(replacement.calls.limit,1);
  const nextCanvas=new Canvas();f.renderer.domElement=nextCanvas;f.draw();assert.equal(replacement.calls.limit,2);
  assert.equal(originalCanvas.count('webglcontextlost'),0);assert.equal(originalCanvas.count('webglcontextrestored'),0);
  assert.equal(nextCanvas.count('webglcontextlost'),1);assert.equal(nextCanvas.count('webglcontextrestored'),1);
  originalCanvas.dispatchEvent(new Event('webglcontextrestored'));f.draw();assert.equal(replacement.calls.limit,2);
  const nativeOnly=rendererFixture();f.draw({force4k:false},nativeOnly.renderer);f.draw();
  assert.equal(nativeOnly.context.calls.limit,0);assert.equal(nativeOnly.context.calls.extension,0);assert.equal(replacement.calls.limit,3);
  assert.equal(nativeOnly.renderer.domElement.count('webglcontextlost'),0);assert.equal(nativeOnly.renderer.domElement.count('webglcontextrestored'),0);f.assertRestored();
 }finally{f.dispose();}
});

test('current renderer texture limits and replaced GL readers retain explicit eligibility failures',()=>{
 const f=fixture(),gl=f.context.gl,parameter=gl.getParameter,extension=gl.getExtension;
 try{
  f.draw();f.renderer.capabilities.maxTextureSize=2048;
  assert.throws(()=>f.draw(),/no silent resolution downgrade/);assert.equal(f.context.calls.limit,1);
  f.renderer.capabilities.maxTextureSize=8192;
  gl.getParameter=function(name){const value=parameter.call(this,name);return name===this.MAX_RENDERBUFFER_SIZE?2048:value;};
  assert.throws(()=>f.draw(),/no silent resolution downgrade/);assert.equal(f.context.calls.limit,2);f.assertRestored();
  gl.getParameter=parameter;gl.getExtension=function(name){extension.call(this,name);return null;};
  assert.throws(()=>f.draw(),/no silent resolution downgrade/);assert.equal(f.context.calls.extension,3);
  gl.getExtension=extension;f.draw();assert.equal(f.context.calls.limit,4);assert.equal(f.context.calls.extension,4);f.assertRestored();
 }finally{f.dispose();}
});

test('effect disposal removes only its own context listeners and cannot reattach them',()=>{
 const f=fixture(),canvas=f.renderer.domElement;let external=0;
 const listener=()=>external++;canvas.addEventListener('webglcontextrestored',listener);
 try{
  f.draw();assert.equal(canvas.count('webglcontextlost'),1);assert.equal(canvas.count('webglcontextrestored'),2);
  f.cinematic.dispose();f.cinematic.dispose();
  assert.equal(canvas.count('webglcontextlost'),0);assert.equal(canvas.count('webglcontextrestored'),1);
  canvas.dispatchEvent(new Event('webglcontextrestored'));assert.equal(external,1);
  assert.throws(()=>f.draw(),/Disposed cinematic review/);assert.equal(canvas.count('webglcontextlost'),0);assert.equal(f.context.calls.limit,1);
 }finally{canvas.removeEventListener('webglcontextrestored',listener);f.dispose();}
});
