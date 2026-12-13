import assert from 'node:assert/strict';
import test from 'node:test';
import {guardGraphics} from './graphicsGuard.ts';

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
