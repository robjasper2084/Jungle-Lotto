import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {warmTextureList} from './startupWork.ts';
const texture=()=>({image:{width:2,height:2},version:0});
const immediate=async()=>{};
function fixture(canvas=new EventTarget()){
 let lost=false;const calls=[];
 const renderer={domElement:canvas,getContext:()=>({isContextLost:()=>lost}),initTexture(t){calls.push(t);}};
 return {renderer,canvas,calls,lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));},restore(){lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));},setLost(value){lost=value;}};
}
test('unchanged texture versions remain deduplicated in a healthy context',async()=>{
 const f=fixture(),t=texture();assert.equal(await warmTextureList(f.renderer,[t,t],undefined,immediate),1);
 assert.equal(await warmTextureList(f.renderer,[t],undefined,immediate),0);t.version++;
 assert.equal(await warmTextureList(f.renderer,[t],undefined,immediate),1);assert.deepEqual(f.calls,[t,t]);
});
test('restored context rewarms unchanged texture versions exactly once',async()=>{
 const f=fixture(),t=texture();await warmTextureList(f.renderer,[t],undefined,immediate);f.lose();f.restore();
 assert.equal(await warmTextureList(f.renderer,[t],undefined,immediate),1);
 assert.equal(await warmTextureList(f.renderer,[t],undefined,immediate),0);assert.deepEqual(f.calls,[t,t]);
});
test('an already lost context never reports a cached success or submits textures',async()=>{
 const f=fixture(),t=texture();await warmTextureList(f.renderer,[t],undefined,immediate);f.lose();
 await assert.rejects(warmTextureList(f.renderer,[t],undefined,immediate),/context lost/);
 assert.equal(f.calls.length,1);f.restore();assert.equal(await warmTextureList(f.renderer,[t],undefined,immediate),1);
});
test('loss and restoration during a batch yield reject old work and retry the entire new context',async()=>{
 const f=fixture(),ts=Array.from({length:3},texture);
 await assert.rejects(warmTextureList(f.renderer,ts,undefined,async()=>{f.lose();f.restore();}),/context changed/);
 assert.ok(f.calls.length>=1&&f.calls.length<=2);assert.equal(await warmTextureList(f.renderer,ts,undefined,immediate),3);
 assert.equal(await warmTextureList(f.renderer,ts,undefined,immediate),0);
});
test('loss during initTexture invalidates even before a canvas loss event',async()=>{
 const f=fixture(),t=texture();let first=true;const upload=f.renderer.initTexture;
 f.renderer.initTexture=function(t){upload.call(this,t);if(first){first=false;f.setLost(true);}};
 await assert.rejects(warmTextureList(f.renderer,[t],undefined,immediate),/context lost/);
 f.setLost(false);assert.equal(await warmTextureList(f.renderer,[t],undefined,immediate),1);
});
test('a new context cache cannot be replaced by an interrupted old batch',async()=>{
 const f=fixture(),ts=Array.from({length:3},texture);let newCount;
 await assert.rejects(warmTextureList(f.renderer,ts,undefined,async()=>{f.lose();f.restore();newCount=await warmTextureList(f.renderer,ts,undefined,immediate);}),/context changed/);
 assert.equal(newCount,3);assert.equal(await warmTextureList(f.renderer,ts,undefined,immediate),0);
});
test('one listener pair per canvas with renderer-specific upload ownership',async()=>{
 const f=fixture(),g=fixture(f.canvas),t=texture();await warmTextureList(f.renderer,[t],undefined,immediate);await warmTextureList(g.renderer,[t],undefined,immediate);
 assert.equal(getEventListeners(f.canvas,'webglcontextlost').length,1);assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,1);
 assert.equal(f.calls.length,1);assert.equal(g.calls.length,1);f.lose();f.restore();
 assert.equal(await warmTextureList(f.renderer,[t],undefined,immediate),1);assert.equal(await warmTextureList(g.renderer,[t],undefined,immediate),1);
});
test('render-target and incomplete textures are never submitted',async()=>{
 const f=fixture(),t=texture();assert.equal(await warmTextureList(f.renderer,[{...t,isRenderTargetTexture:true},{version:0}],undefined,immediate),0);assert.equal(f.calls.length,0);
});
test('existing no-canvas test adapters retain deduplication and batching',async()=>{
 let calls=0,yields=0;const r={initTexture(){calls++;}},ts=Array.from({length:5},texture);
 assert.equal(await warmTextureList(r,[...ts,ts[0]],undefined,async()=>{yields++;}),5);
 assert.equal(await warmTextureList(r,ts,undefined,immediate),0);assert.equal(calls,5);assert.ok(yields>=2);
});
test('abort remains authoritative and existing successful uploads can be reused',async()=>{
 const f=fixture(),ts=Array.from({length:3},texture),c=new AbortController();
 await assert.rejects(warmTextureList(f.renderer,ts,c.signal,async()=>c.abort()),{name:'AbortError'});
 const count=f.calls.length;assert.ok(count>=1&&count<=2);assert.equal(await warmTextureList(f.renderer,ts,undefined,immediate),3-count);
});
test('an upload error is not marked warm',async()=>{
 let fail=true,count=0;const t=texture(),renderer={initTexture(){count++;if(fail)throw Error('upload failure');}};
 await assert.rejects(warmTextureList(renderer,[t],undefined,immediate),/upload failure/);fail=false;
 assert.equal(await warmTextureList(renderer,[t],undefined,immediate),1);assert.equal(count,2);
});
