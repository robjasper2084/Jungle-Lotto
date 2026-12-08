import test from 'node:test';
import assert from 'node:assert/strict';
import {BridgeCrossingTrace} from './bridgeCrossingTrace.mjs';
const bridge={a:[0,0],b:[0,60],width:10};
const drive=(trace,positions,intervals=positions.map(()=>15),override=()=>({}))=>{
 let elapsedMs=0;
 for(const [i,z] of positions.entries()){
  const frameMs=intervals[i];elapsedMs+=frameMs;
  trace.record({sample:i+1,elapsedMs,frameMs,x:0,z,times:[1,1,2,8,1],draws:100,triangles:200,textures:10,geometries:20,...override(i)});
 }
 return trace.report();
};
const route=[-2,0,10,20,30,40,50,60,62];
test('complete bridge trace includes entry and exit and preserves every interval',()=>{
 const trace=new BridgeCrossingTrace(bridge),r=drive(trace,route);
 assert.equal(r.status,'complete');assert.equal(r.complete,true);assert.equal(r.frameCount,7);
 assert.equal(r.rows[0].z,0);assert.equal(r.rows.at(-1).z,60);
 assert.equal(r.strictSub16FrameIntervalsPassed,true);assert.equal(r.releaseAcceptance,false);
 assert.equal(r.gpuExecutionMs,null);assert.equal(r.gpuVramBytes,null);
 r.rows[0].frameMs=900;assert.equal(trace.report().rows[0].frameMs,15);
});
test('exactly 16ms and a 14-second stall fail strict frame gate without removing either',()=>{
 const intervals=route.map(()=>15);intervals[3]=16;intervals[4]=14300;
 const r=drive(new BridgeCrossingTrace(bridge),route,intervals);
 assert.equal(r.complete,true);assert.equal(r.framesAtOrAbove16Ms,2);assert.equal(r.framesOver250Ms,1);
 assert.equal(r.maxFrameMs,14300);assert.equal(r.strictSub16FrameIntervalsPassed,false);assert.equal(r.strictSub16RenderSubmissionPassed,true);
});
test('60Hz frame intervals cannot silently pass a strict sub-16ms gate',()=>{
 const r=drive(new BridgeCrossingTrace(bridge),route,route.map(()=>1000/60));
 assert.equal(r.complete,true);assert.equal(r.strictSub16FrameIntervalsPassed,false);
});
test('a partial crossing, side exit, teleport, or incomplete traversal cannot pass',()=>{
 for(const route of [[10,20,30,40,50,60],[-2,0,10,20],[-2,0,60]]){
  const r=drive(new BridgeCrossingTrace(bridge),route);assert.equal(r.complete,false);assert.equal(r.strictSub16FrameIntervalsPassed,false);
 }
 const r=drive(new BridgeCrossingTrace(bridge),route,undefined,i=>i===3?{x:8}:{});
 assert.equal(r.complete,false);assert.equal(r.status,'interrupted');
});
test('an interruption during the crossing invalidates it rather than dropping the missing interval',()=>{
 const t=new BridgeCrossingTrace(bridge);
 drive(t,[-2,0,10]);t.interrupt('hidden');
 assert.equal(t.report().status,'interrupted');assert.equal(t.report().strictSub16FrameIntervalsPassed,false);
});
test('truncation retains counts and maxima but cannot certify complete evidence',()=>{
 const intervals=route.map(()=>15);intervals[6]=450;
 const r=drive(new BridgeCrossingTrace(bridge,2),route,intervals);
 assert.equal(r.rows.length,2);assert.equal(r.droppedSamples,5);assert.equal(r.maxFrameMs,450);assert.equal(r.complete,false);
});
test('records CPU status/upload categories without inventing GPU timing',()=>{
 const r=drive(new BridgeCrossingTrace(bridge),route,undefined,i=>i===2?{submission:{invalidObservations:0,operations:{programStatus:{calls:4,cpuMs:300,maxCpuMs:200},textureUpload:{calls:2,cpuMs:1,maxCpuMs:1}},topDirectDraws:[{material:'MacArthur aged concrete'}]}}:{});
 assert.equal(r.rows[1].submission.operations.programStatus.cpuMs,300);
 assert.equal(r.rows[1].submission.operations.textureUpload.cpuMs,1);
 assert.equal(r.rows[1].submission.topDirectDraws[0].material,'MacArthur aged concrete');assert.equal(r.gpuExecutionMs,null);
});
