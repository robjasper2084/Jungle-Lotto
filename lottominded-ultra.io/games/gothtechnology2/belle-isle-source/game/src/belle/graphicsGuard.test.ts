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
