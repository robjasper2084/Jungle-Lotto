import test from 'node:test';
import assert from 'node:assert/strict';
import {readAntiAliasingMode,enableHardwareAntialiasing,isIPadDevice,captureAntiAliasing} from './antiAliasingPolicy.ts';

const desktop={coarsePointer:false,deviceMemoryGB:8,logicalCores:8};
test('legacy or corrupt graphics settings resolve to Automatic',()=>{
 for(const v of [undefined,null,'','msaa','AUTO',{},false])assert.equal(readAntiAliasingMode(v),'automatic');
 assert.equal(readAntiAliasingMode('on'),'on');
 assert.equal(readAntiAliasingMode('off'),'off');
});
test('Automatic preserves desktop MSAA and protects touch and low-end devices',()=>{
 assert.equal(enableHardwareAntialiasing('automatic',desktop),true);
 assert.equal(enableHardwareAntialiasing('automatic',{...desktop,coarsePointer:true}),false);
 assert.equal(enableHardwareAntialiasing('automatic',{...desktop,deviceMemoryGB:2}),false);
 assert.equal(enableHardwareAntialiasing('automatic',{...desktop,logicalCores:2}),false);
 assert.equal(enableHardwareAntialiasing('automatic',{coarsePointer:false}),true);
});
test('explicit On or Off overrides automatic device selection',()=>{
 for(const d of [desktop,{coarsePointer:true,deviceMemoryGB:1,logicalCores:1}]){
  assert.equal(enableHardwareAntialiasing('on',d),true);
  assert.equal(enableHardwareAntialiasing('off',d),false);
 }
});
test('invalid device hints do not disable desktop smoothing',()=>{
 for(const v of [NaN,Infinity,-1,0]){
  assert.equal(enableHardwareAntialiasing('automatic',{coarsePointer:false,deviceMemoryGB:v,logicalCores:v}),true);
 }
});

test('desktop-mode iPad identity does not depend on the trackpad pointer',()=>{
 const ipad={userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X)',platform:'MacIntel',maxTouchPoints:5};
 assert.equal(isIPadDevice(ipad),true);
 assert.equal(isIPadDevice({...ipad,maxTouchPoints:0}),false);
 assert.equal(isIPadDevice({userAgent:'iPad',platform:'iPad',maxTouchPoints:5}),true);
 assert.equal(enableHardwareAntialiasing('automatic',{coarsePointer:false,logicalCores:8}),true,'preserve the existing Auto rendering policy pending evidence');
});
test('report captures the actual default sample count and physical framebuffer, without rebinding',()=>{
 const calls:number[]=[];
 const gl={DRAW_FRAMEBUFFER_BINDING:1,SAMPLE_BUFFERS:2,SAMPLES:3,MAX_SAMPLES:4,drawingBufferWidth:1390,drawingBufferHeight:1040,isContextLost:()=>false,getContextAttributes:()=>({antialias:true}),getParameter(p:number){calls.push(p);return [undefined,null,1,4,8][p];}};
 const device={ipad:true,primaryCoarseAtStartup:false,primaryCoarse:false,anyCoarse:true,maxTouchPoints:5};
 const receipt=captureAntiAliasing(gl as unknown as Parameters<typeof captureAntiAliasing>[0],'automatic',true,device);
 assert.equal(receipt.actual,true);assert.equal(receipt.samples,4);assert.equal(receipt.sampleBuffers,1);assert.equal(receipt.maxSamples,8);
 assert.deepEqual(receipt.drawingBuffer,{width:1390,height:1040});assert.equal(receipt.defaultFramebuffer,true);assert.equal(receipt.automaticPointerMismatch,true);
 assert.deepEqual(calls,[4,1,2,3]);assert.equal(receipt.status,'default-framebuffer');
});
test('offscreen and lost-context reports never misidentify multisampling',()=>{
 const calls:number[]=[];let lost=false;
 const gl={DRAW_FRAMEBUFFER_BINDING:1,SAMPLE_BUFFERS:2,SAMPLES:3,MAX_SAMPLES:4,drawingBufferWidth:800,drawingBufferHeight:600,isContextLost:()=>lost,getContextAttributes:()=>({antialias:false}),getParameter(p:number){calls.push(p);return p===1?{}:4;}};
 const device={ipad:false,primaryCoarseAtStartup:false,primaryCoarse:false,anyCoarse:false,maxTouchPoints:0};
 const capture=()=>captureAntiAliasing(gl as unknown as Parameters<typeof captureAntiAliasing>[0],'off',false,device);
 assert.equal(capture().samples,null);assert.deepEqual(calls,[4,1]);lost=true;
 const unavailable=capture();assert.equal(unavailable.status,'context-lost');assert.equal(unavailable.actual,null);assert.equal(unavailable.samples,null);assert.deepEqual(calls,[4,1]);
});
