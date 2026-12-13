import assert from 'node:assert/strict';
import test from 'node:test';
import {guardGraphics} from './graphicsGuard.ts';

test('the iPad page keeps its renderer on Back and retires a discarded context exactly once',()=>{
 const canvas=new EventTarget() as HTMLCanvasElement;
 const guard=guardGraphics(canvas,()=>{});
 const calls:string[]=[];
 const renderer={
  setAnimationLoop(value:unknown){assert.equal(value,null);calls.push('stop');},
  dispose(){calls.push('dispose');},
  forceContextLoss(){calls.push('release');canvas.dispatchEvent(new Event('webglcontextlost'));}
 };
 guard.pageHidden(true,renderer);
 assert.deepEqual(calls,[]);
 assert.equal(guard.check({isContextLost:()=>false} as WebGLRenderingContext),true);
 guard.pageHidden(false,renderer);guard.pageHidden(false,renderer);
 assert.deepEqual(calls,['stop','dispose','release']);
 assert.equal(guard.check({isContextLost:()=>false} as WebGLRenderingContext),false);
});

test('a renderer disposal error does not strand its WebGL context',()=>{
 const guard=guardGraphics(new EventTarget() as HTMLCanvasElement,()=>{});
 let released=0;
 const renderer={setAnimationLoop(){},dispose(){throw Error('dispose');},forceContextLoss(){released++;}};
 assert.throws(()=>guard.pageHidden(false,renderer),/dispose/);
 assert.equal(released,1);
});
