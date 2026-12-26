import test from 'node:test';
import assert from 'node:assert/strict';
import {guardGraphics} from './graphicsGuard.ts';

test('iPad waits for both high precision reports on one MSAA context',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const canvas=new EventTarget() as HTMLCanvasElement;
 let requests=0,queries=0;
 const gl={VERTEX_SHADER:1,FRAGMENT_SHADER:2,HIGH_FLOAT:3,isContextLost:()=>false,
  getShaderPrecisionFormat(stage:number,kind:number){
   assert.equal(stage,queries%2+1);assert.equal(kind,3);
   return ++queries===2?null:{precision:23};
  }};
 Object.assign(canvas,{getContext:(name:string,attrs:WebGLContextAttributes)=>{
  requests++;assert.equal(name,'webgl2');
  assert.deepEqual(attrs,{alpha:true,antialias:true,powerPreference:'high-performance'});
  return gl;
 }});
 const task=guardGraphics(canvas,()=>{}).checkTabletPrecision(true);
 assert.equal(queries,2);t.mock.timers.tick(100);await task;
 assert.equal(requests,1);assert.equal(queries,4);
});

test('page cache preserves the renderer, permanent exit releases it once without retry',t=>{
 const browser=new EventTarget();
 Object.defineProperty(globalThis,'window',{value:browser,configurable:true});
 t.after(()=>{Reflect.deleteProperty(globalThis,'window')});
 const canvas=new EventTarget() as HTMLCanvasElement;
 const guard=guardGraphics(canvas,()=>{});
 const calls:string[]=[];
 const gl={isContextLost:()=>calls.includes('release')} as WebGL2RenderingContext;
 guard.releaseOnExit({
  setAnimationLoop(callback){assert.equal(callback,null);calls.push('stop')},
  dispose(){calls.push('dispose')},
  forceContextLoss(){
   calls.push('release');
   canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
  }
 });
 const leave=(persisted:boolean)=>browser.dispatchEvent(Object.assign(new Event('pagehide'),{persisted}));
 leave(true);
 assert.deepEqual(calls,[]);
 assert.equal(guard.check(gl),true);
 leave(false);
 leave(false);
 assert.deepEqual(calls,['stop','dispose','release']);
 assert.equal(guard.check(gl),false);
});

test('dispose failure cannot strand a departing WebGL context',t=>{
 let leave!:(event:PageTransitionEvent)=>void;
 const browser={
  addEventListener(type:string,fn:typeof leave){assert.equal(type,'pagehide');leave=fn},
  removeEventListener(){}
 };
 Object.defineProperty(globalThis,'window',{value:browser,configurable:true});
 t.after(()=>{Reflect.deleteProperty(globalThis,'window')});
 const guard=guardGraphics(new EventTarget() as HTMLCanvasElement,()=>{});
 let released=0;
 guard.releaseOnExit({
  setAnimationLoop(){},dispose(){throw new Error('dispose failed')},
  forceContextLoss(){released++}
 });
 assert.throws(()=>leave({persisted:false} as PageTransitionEvent),/dispose failed/);
 assert.equal(released,1);
});

test('an iPad navigation releases its GPU and Back reloads only the retired document',()=>{
 const canvas=new EventTarget() as HTMLCanvasElement;
 const guard=guardGraphics(canvas,()=>{});
 const calls:string[]=[];
 const renderer={
  setAnimationLoop(value:unknown){assert.equal(value,null);calls.push('stop');},
  dispose(){calls.push('dispose');},
  forceContextLoss(){calls.push('release');canvas.dispatchEvent(new Event('webglcontextlost'));}
 };
 const reload=()=>calls.push('reload');
 guard.pageShown(true,reload);
 assert.deepEqual(calls,[]);
 assert.equal(guard.check({isContextLost:()=>false} as WebGLRenderingContext),true);
 guard.pageHidden(renderer);guard.pageHidden(renderer);
 guard.pageShown(false,reload);
 assert.deepEqual(calls,['stop','dispose','release']);
 guard.pageShown(true,reload);guard.pageShown(true,reload);
 assert.deepEqual(calls,['stop','dispose','release','reload']);
 assert.equal(guard.check({isContextLost:()=>false} as WebGLRenderingContext),false);
});

test('a renderer disposal error does not strand its WebGL context',()=>{
 const guard=guardGraphics(new EventTarget() as HTMLCanvasElement,()=>{});
 let released=0;
 const renderer={setAnimationLoop(){},dispose(){throw Error('dispose');},forceContextLoss(){released++;}};
 assert.throws(()=>guard.pageHidden(renderer),/dispose/);
 assert.equal(released,1);
});

for(const persisted of [false,true])test('iPad shrinks only the departing canvas, persisted='+persisted,t=>{
 const browser=new EventTarget(),calls:string[]=[];
 const canvas=Object.assign(new EventTarget(),{width:1791,height:1110}) as HTMLCanvasElement;
 const location={reload:()=>calls.push('reload')};
 Object.defineProperty(globalThis,'window',{value:browser,configurable:true});
 Object.defineProperty(globalThis,'location',{value:location,configurable:true});
 t.after(()=>{Reflect.deleteProperty(globalThis,'window');Reflect.deleteProperty(globalThis,'location');});
 const guard=guardGraphics(canvas,()=>{});
 const gl={isContextLost:()=>false};
 guard.releaseOnExit({
  setAnimationLoop(cb){assert.equal(cb,null);assert.equal(canvas.width,1791);calls.push('stop');},
  dispose(){assert.equal(canvas.width,1);assert.equal(canvas.height,1);calls.push('dispose');},
  forceContextLoss(){
   calls.push('release');
   // The loss event is also allowed to arrive asynchronously on a cached page.
   const loss=new Event('webglcontextlost',{cancelable:true});
   canvas.dispatchEvent(loss);assert.equal(loss.defaultPrevented,false);
  }
 },gl);
 for(const name of ['pageshow','blur','visibilitychange','focus'])browser.dispatchEvent(new Event(name));
 assert.deepEqual(calls,[]);assert.equal(canvas.width,1791);assert.equal(canvas.height,1110);
 const navigate=(name:string)=>browser.dispatchEvent(Object.assign(new Event(name),{persisted}));
 navigate('pagehide');navigate('pagehide');
 assert.deepEqual(calls,['stop','dispose','release']);
 navigate('pageshow');navigate('pageshow');
 assert.deepEqual(calls,persisted?['stop','dispose','release','reload']:['stop','dispose','release']);
});

test('desktop BFCache and permanent exit never resize the drawable',t=>{
 const browser=new EventTarget(),canvas=Object.assign(new EventTarget(),{width:1920,height:1080}) as HTMLCanvasElement;
 Object.defineProperty(globalThis,'window',{value:browser,configurable:true});
 t.after(()=>{Reflect.deleteProperty(globalThis,'window');});
 let releases=0;
 guardGraphics(canvas,()=>{}).releaseOnExit({
  setAnimationLoop(){},dispose(){},forceContextLoss(){releases++;}
 });
 for(const persisted of [true,false]){
  browser.dispatchEvent(Object.assign(new Event('pagehide'),{persisted}));
  assert.equal(releases,persisted?0:1);assert.equal(canvas.width,1920);assert.equal(canvas.height,1080);
 }
});

test('iPad retirement does not touch a lost context, including loss before event delivery',()=>{
 const canvas=Object.assign(new EventTarget(),{width:1791,height:1110}) as HTMLCanvasElement;
 const guard=guardGraphics(canvas,()=>{}),calls:string[]=[];
 guard.pageHidden({
  setAnimationLoop(){calls.push('stop');},dispose(){calls.push('dispose');},forceContextLoss(){calls.push('loss');}
 },{isContextLost:()=>true});
 assert.deepEqual(calls,['stop','dispose']);
 assert.equal(canvas.width,1791);assert.equal(canvas.height,1110);
 const event=new Event('webglcontextlost',{cancelable:true});
 canvas.dispatchEvent(event);assert.equal(event.defaultPrevented,false);
});

test('iPad resize rejection cannot bypass disposal or context release',()=>{
 const canvas=new EventTarget() as HTMLCanvasElement,calls:string[]=[];
 Object.defineProperty(canvas,'width',{set:()=>{throw Error('unavailable');}});
 guardGraphics(canvas,()=>{}).pageHidden({
  setAnimationLoop(){calls.push('stop');},dispose(){calls.push('dispose');},forceContextLoss(){calls.push('loss');}
 },{isContextLost:()=>false});
 assert.deepEqual(calls,['stop','dispose','loss']);
});

test('a genuine active context loss retains the existing manual retry and full canvas',t=>{
 const canvas=Object.assign(new EventTarget(),{width:1791,height:1110}) as HTMLCanvasElement;
 let shown=0,reloads=0;
 const button={onclick:undefined as undefined|(()=>void)};
 const dialog={showModal:()=>{shown++;},querySelector:(selector:string)=>selector==='button'?button:{}};
 const doc={hidden:false,createElement:()=>dialog,body:{append(){}},removeEventListener(){}};
 const storage={getItem:(key:string)=>key==='belle-gpu-retry-awaiting-frame'?'1':null,setItem(){}};
 for(const [name,value] of Object.entries({document:doc,sessionStorage:storage,location:{reload:()=>{reloads++;}}})){
  const original=Object.getOwnPropertyDescriptor(globalThis,name);
  t.after(()=>{if(original)Object.defineProperty(globalThis,name,original);else Reflect.deleteProperty(globalThis,name);});
  Object.defineProperty(globalThis,name,{configurable:true,value});
 }
 guardGraphics(canvas,()=>{});
 const loss=new Event('webglcontextlost',{cancelable:true});
 canvas.dispatchEvent(loss);
 assert.equal(loss.defaultPrevented,true);assert.equal(shown,1);assert.equal(reloads,0);
 assert.equal(canvas.width,1791);assert.equal(canvas.height,1110);
 button.onclick!();button.onclick!();assert.equal(reloads,1);
});
