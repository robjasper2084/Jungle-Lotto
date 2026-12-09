import test from 'node:test';import assert from 'node:assert/strict';import type {WebGLRenderer} from 'three';
import {prepareActualRenderPasses} from './actualRenderPassReadiness.ts';
function fixture(){
 const canvas=new EventTarget(),events:string[]=[],programs=[{program:{},getUniforms(){events.push('reflect');}},{program:{},getUniforms(){events.push('reflect');}}];
 let lost=false,current=programs[0];
 const gl={getExtension:()=>null,LINK_STATUS:1,isContextLost:()=>lost,getProgramParameter(){events.push('link');return true},flush(){},fenceSync:()=>({}),clientWaitSync:()=>2,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3,TIMEOUT_EXPIRED:4,deleteSync(){events.push('delete');}};
 const original=function(){events.push('draw');};
 const renderer={domElement:canvas,getContext:()=>gl,info:{programs},properties:{get:()=>({currentProgram:current})},renderBufferDirect:original};
 const render=renderer as unknown as WebGLRenderer;
 return {render,renderer,original,canvas,events,programs,select(i:number){current=programs[i];},draw(){renderer.renderBufferDirect();},lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));}};
}
test('actual scene and composite draws retain their selected live program handles and restore renderer',async()=>{
 const f=fixture();
 const count=await prepareActualRenderPasses(f.render,()=>{f.select(0);f.draw();f.select(1);f.draw();f.select(0);f.draw();},()=>{});
 assert.equal(count,2);assert.deepEqual(f.events,['draw','draw','draw','link','reflect','link','reflect','delete']);assert.equal(f.renderer.renderBufferDirect,f.original);
});
test('no readiness receipt if the original draw fails or loses its context',async()=>{
 const f=fixture();await assert.rejects(prepareActualRenderPasses(f.render,()=>{f.draw();throw Error('render failed');},()=>{}),/render failed/);assert.equal(f.renderer.renderBufferDirect,f.original);
 await assert.rejects(prepareActualRenderPasses(f.render,()=>{f.draw();f.lose();},()=>{}),/context generation changed/);assert.equal(f.renderer.renderBufferDirect,f.original);assert(!f.events.includes('link'));
});
test('empty draw and disposed owner fail closed',async()=>{
 const f=fixture();await assert.rejects(prepareActualRenderPasses(f.render,()=>{},()=>{}),/did not observe/);
 let active=true;await assert.rejects(prepareActualRenderPasses(f.render,()=>{f.draw();active=false;},()=>{if(!active)throw Error('owner disposed');}),/owner disposed/);assert.equal(f.renderer.renderBufferDirect,f.original);
});
