import assert from 'node:assert/strict';
import test from 'node:test';
import {createWarmupSubmissionTrace,warmupMaterialId} from './warmupSubmissionTrace.ts';
test('records existing grass calls, explicit blit and restoration in order without flushing',()=>{
 let clock=0,created=0;const events:string[]=[],deleted:number[]=[];
 const gl={SYNC_GPU_COMMANDS_COMPLETE:1,ALREADY_SIGNALED:2,TIMEOUT_EXPIRED:3,isContextLost:()=>false,
  fenceSync(){events.push('fence:'+ ++created);return created;},clientWaitSync(id:number,flags:number,timeout:number){assert.equal(flags,0);assert.equal(timeout,0);return id<=2?2:3;},deleteSync(id:number){deleted.push(id);},
  flush(){assert.fail('extra flush');},finish(){assert.fail('extra finish');},
  drawArraysInstanced(...args:number[]){assert.equal(this,gl);assert.deepEqual(args,[4,0,21,146]);clock+=5;events.push('grass');},
  bufferSubData(){clock+=3;events.push('upload');},
  blitFramebuffer(){clock+=2;events.push('blit');},bindFramebuffer(){clock+=1;events.push('bind');}};
 const original=gl.drawArraysInstanced,trace=createWarmupSubmissionTrace(gl as unknown as WebGL2RenderingContext,()=>clock);
 trace.phase('launch-render',()=>{gl.bufferSubData();trace.grassDraw(()=>{gl.bufferSubData();gl.drawArraysInstanced(4,0,21,146);});gl.blitFramebuffer();gl.blitFramebuffer();},true);
 trace.phase('restore-target',()=>gl.bindFramebuffer(),true);trace.detach();
 assert.equal(gl.drawArraysInstanced,original);
 const r=trace.report();assert.deepEqual(events,['upload','upload','grass','fence:1','blit','fence:2','blit','fence:3','bind','fence:4']);
 assert.deepEqual(r.grass.operations.bufferSubData,{calls:1,cpuMs:3,maxCpuMs:3});assert.equal(r.grass.directCpuMs,8);
 assert.equal(r.framebuffers['launch-render:blitFramebuffer'].calls,2);assert.equal(r.phases['restore-target'].cpuMs,1);
 assert.deepEqual(r.checkpoints.map(x=>x.status),['retired','retired','pending','pending']);trace.release();assert.deepEqual(deleted,[1,2,3,4]);
});
test('original exceptions propagate, missing hooks remain unknown and lost contexts are not polled or deleted',()=>{
 let lost=false,clock=0;const original=()=>{lost=true;throw Error('native loss');};
 const gl={isContextLost:()=>lost,fenceSync:()=>({}),clientWaitSync:()=>assert.fail('poll lost context'),deleteSync:()=>assert.fail('delete lost context'),drawArrays:original};
 const trace=createWarmupSubmissionTrace(gl as unknown as WebGL2RenderingContext,()=>++clock);
 try{assert.throws(()=>trace.phase('launch-render',()=>trace.grassDraw(()=>gl.drawArrays()),true),/native loss/);}finally{trace.detach();}
 assert.equal(gl.drawArrays,original);assert.equal(trace.report().coverage.blitFramebuffer,'missing');assert.equal(trace.report().checkpoints[0].status,'unavailable');trace.release();
});

test('attributes slow launch draws across materials and preserves calls, exceptions and bounded evidence',()=>{
 let clock=0;const original=()=>{clock+=7;};
 const gl={isContextLost:()=>false,getProgramInfoLog:original,drawElements(){clock+=1;}};
 const trace=createWarmupSubmissionTrace(gl as unknown as WebGL2RenderingContext,()=>clock);
 const identity={objectId:1,object:'bridge',materialId:2,material:'stone',materialType:'MeshStandardMaterial',pass:'color' as const};
 trace.materialDraw(identity,()=>gl.getProgramInfoLog());
 trace.phase('launch-render',()=>{
  for(let i=0;i<30;i++)trace.materialDraw({...identity,objectId:i},()=>{gl.getProgramInfoLog();gl.drawElements();clock+=i;});
  assert.throws(()=>trace.materialDraw({...identity,material:'water'},()=>{gl.getProgramInfoLog();clock+=100;throw Error('original');}),/original/);
  trace.materialDraw(identity,()=>gl.drawElements());
 });
 trace.detach();assert.equal(gl.getProgramInfoLog,original);
 const r=trace.report().materialDraws;assert.equal(r.count,32);assert.equal(r.top.length,24);
 assert.equal(r.top[0].material,'water');assert.equal(r.top[0].cpuMs,107);
 assert.deepEqual(r.top[0].operations.getProgramInfoLog,{calls:1,cpuMs:7,maxCpuMs:7});
 assert.equal(r.top[1].objectId,29);assert.equal(r.top[1].cpuMs,37);
 trace.release();
});

test('warmup material identity retains numeric runtime ids and represents missing ids honestly',()=>{
 assert.equal(warmupMaterialId({id:42}),42);
 assert.equal(warmupMaterialId({id:0}),0);
 assert.equal(warmupMaterialId({}),null);
 assert.equal(warmupMaterialId({id:'42'}),null);
 assert.equal(warmupMaterialId({id:NaN}),null);
});

test('observes actual depth and color work, framebuffer bindings and final fence scheduling without new GL commands',()=>{
 let clock=0;const events:string[]=[];const offscreen={};
 const gl={FRAMEBUFFER:1,DRAW_FRAMEBUFFER:2,isContextLost:()=>false,
  bindFramebuffer(_target:number,_handle:object|null){events.push('bind');clock+=1;},
  drawElements(_mode:number,_count:number,_type:number,_offset:number){events.push('depth');clock+=2;},
  blitFramebuffer(){events.push('depth blit');clock+=1;},
  drawArraysInstanced(_mode:number,_first:number,_count:number,_instances:number){events.push('color');clock+=3;},
  drawArrays(_mode:number,_first:number,_count:number){events.push('background');clock+=1;},
  fenceSync(){assert.fail('no extra fence');},clientWaitSync(){assert.fail('no extra poll');},flush(){assert.fail('no extra flush');}};
 const trace=createWarmupSubmissionTrace(gl as unknown as WebGL2RenderingContext,()=>clock);
 const id={objectId:1,object:'bridge',materialId:2,material:'stone',materialType:'MeshStandardMaterial'};
 trace.phase('depth-target-bind',()=>gl.bindFramebuffer(1,offscreen));
 trace.phase('depth-render',()=>{trace.materialDraw({...id,pass:'depth'},()=>gl.drawElements(4,3,1,0));gl.blitFramebuffer();});
 trace.phase('launch-target-bind',()=>gl.bindFramebuffer(1,null));
 trace.phase('launch-render',()=>{
  gl.drawArrays(4,0,6);
  trace.materialDraw({...id,pass:'color'},()=>gl.drawArraysInstanced(4,0,21,171));
 });
 trace.detach();
 trace.phase('final-fence-submit',()=>{events.push('original submit');clock+=3;});
 trace.phase('final-fence-poll',()=>{events.push('original poll');clock+=2;});
 const start=trace.beginFrameWait();clock+=250;trace.endFrameWait(start);
 trace.phase('final-fence-poll',()=>{events.push('original poll');clock+=1;});
 const r=trace.report();
 assert.deepEqual(events,['bind','depth','depth blit','bind','background','color','original submit','original poll','original poll']);
 assert.deepEqual(r.drawWork['depth-render:depth:offscreen-1'],{calls:1,elements:3,instances:1,instancedElements:3,unknownArguments:0});
 assert.deepEqual(r.drawWork['launch-render:color:default'],{calls:1,elements:21,instances:171,instancedElements:3591,unknownArguments:0});
 assert.equal(r.drawWork['launch-render:outside-material:default'].elements,6);
 assert.deepEqual(r.phaseOperations['launch-render'].drawArraysInstanced,{calls:1,cpuMs:3,maxCpuMs:3});
 assert.equal(r.phases['final-fence-submit'].cpuMs,3);
 assert.deepEqual(r.phases['final-fence-poll'],{calls:2,cpuMs:3,maxCpuMs:2});
 assert.deepEqual(r.phases['final-fence-frame-wait'],{calls:1,cpuMs:250,maxCpuMs:250});
 assert.equal(r.phaseOperations['depth-render'].blitFramebuffer.calls,1);
 assert.equal(r.checkpoints.length,0);
 assert.equal(r.materialDraws.count,1);trace.release();
});
