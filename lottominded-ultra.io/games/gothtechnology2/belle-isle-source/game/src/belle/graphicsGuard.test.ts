import test from 'node:test';
import assert from 'node:assert/strict';
import {guardGraphics} from './graphicsGuard.ts';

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
