import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {SkyReflections} from './skyReflections.ts';
import {VolumetricSky,skyRadiance} from './volumetricSky.ts';
import {waveField,recoverWaveFields} from './waveField.ts';
import {waterRenderer,recoverWaterRenderers} from './zWater.mjs';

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
  const target=new T.WebGLRenderTarget(768,1024);captures.push({environment,sigma,target});onProbe(target);return target;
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
 await assert.rejects(recoverWaterRenderers(f.renderer),/context changed/);assert.equal(f.scene.environment,before);assert.equal(discarded,true);
 f.onProbe(()=>{});await recoverWaterRenderers(f.renderer);assert.notEqual(f.scene.environment,before);
});
