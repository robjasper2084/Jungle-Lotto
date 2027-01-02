import test from 'node:test';
import assert from 'node:assert/strict';
import {observeDesktop,summarize} from './detroit-river-trace.mjs';

test('only the locked desktop ride receives the trace flag, including with nested newContext calls',async()=>{
 const nav=[],browser={
  async newContext(){return {async newPage(){return {goto:async(url,opt)=>nav.push([url,opt])}}}},
  async newPage(options){return (await this.newContext(options)).newPage()}
 };
 const receipt=observeDesktop(browser);
 const src='http://127.0.0.1:4321/?profile=1&locationPerf=1',options={waitUntil:'domcontentloaded'};
 const probe=await browser.newPage();
 await probe.goto('about:blank');
 const primary=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
 await primary.goto(src,options);
 const gps=await (await browser.newContext({geolocation:{latitude:0,longitude:0}})).newPage();
 await gps.goto(nav[1][0],options);
 assert.deepEqual(nav,[['about:blank',undefined],[src+'&renderTrace=1',options],[src,options]]);
 assert.deepEqual(receipt,{primary:1,gps:1});
 await assert.rejects(primary.goto('https://example.org/'));
 assert.equal(nav.length,3);
});

test('diagnostics require valid coverage and never substitute current work for a missing preceding callback',()=>{
 const prior={sample:8,submission:{operations:{bufferData:{calls:3}},topDirectDraws:[]}};
 const p={frames:40,viewport:[1440,900,1],settings:{quality:'high',effectiveQuality:'high',world:{performanceDiagnostic:false}},
  stopReason:'trusted-W-keyup',submissionInstrumentation:{atFinish:{installed:true,status:'complete'}},
  renderDiagnostics:{profiledCallbacks:40},submissionDiagnostics:{profiledCallbacks:40},
  slowFrames:[{x:314,z:568,frameMs:315,previousEligibleCallback:prior,phaseTiming:{previousCallback:{sample:8,renderSubmitCpuMs:300},currentCallback:{sample:9}}}],
  loopDiagnostics:{status:'available',coverage:{atStart:{installed:true},atFinish:{installed:true}},
   completedCallbacks:40,acceptedSamplesWithoutObservedCallback:0,slowIntervals:[{sample:9,captureEpoch:1,callbackId:12}],
   allCallbacks:{callbacks:40},acceptedCallbacks:{callbacks:40},
   topCallbacks:[{captureEpoch:2,callbackId:12,acceptedSample:9,associationEligible:true,wallGapSincePreviousObservedCallbackMs:555}]}};
 const report={sourceHead:'test',device:'desktop',requestedSeconds:90,mode:'full',renderBackend:'angle-metal',
  actualGpu:{renderer:'ANGLE Metal'},passed:false,profile:p};
 const receipt={primary:1,gps:1},summary=()=>summarize(report,receipt,'test');
 const out=summary();assert.equal(out.releaseAcceptance,false);assert.equal(out.tracedDriverPassed,false);
 assert.equal(out.slow[0].operations.bufferData.calls,3);assert.equal(out.slow[0].callbackGapMs,null);
 p.loopDiagnostics.topCallbacks[0].captureEpoch=1;
 assert.equal(summary().slow[0].callbackGapMs,555);
 assert.equal(summary().callbacks.accepted.callbacks,40);
 p.loopDiagnostics.topCallbacks[0].acceptedSample=10;assert.equal(summary().slow[0].callbackGapMs,null);
 p.loopDiagnostics.topCallbacks[0].acceptedSample=9;
 p.loopDiagnostics.coverage.atFinish.installed=false;
 p.loopDiagnostics.acceptedSamplesWithoutObservedCallback=40;
 assert.equal(summary().slow[0].callbackGapMs,null);
 assert.deepEqual(summary().loopCoverage,{installed:false,completed:40,missing:40});
 assert.equal(summary().callbacks,null);
 p.loopDiagnostics.coverage.atFinish.installed=true;
 prior.sample=12;assert.equal(summary().slow[0].operations,null);prior.sample=8;
 p.settings.world.performanceDiagnostic=true;assert.throws(summary);p.settings.world.performanceDiagnostic=false;
 p.submissionInstrumentation.atFinish.installed=false;assert.throws(summary);
 p.submissionInstrumentation.atFinish.installed=true;receipt.primary=0;assert.throws(summary);
});

// The probe only observes a subset of callbacks. A timed-out poll cannot
// delay, replace or suppress the following requestAnimationFrame callback.
test('queue sampling never waits or flushes and releases pending sync on trusted stop',async()=>{
 const {installQueueSample,queueSummary}=await import('./detroit-river-trace.mjs');
 const {runInNewContext}=await import('node:vm');
 const events={},raf=new Map(),timers=new Map(),deleted=[],polls=[];
 let id=0,now=1,report;
 const gl={ALREADY_SIGNALED:1,CONDITION_SATISFIED:2,TIMEOUT_EXPIRED:3,SYNC_GPU_COMMANDS_COMPLETE:4,
  fenceSync(type,flags){assert.equal(type,4);assert.equal(flags,0);return {id:++id};},
  clientWaitSync(sync,flags,timeout){polls.push([sync.id,flags,timeout]);return polls.length===3?2:3;},
  deleteSync(sync){deleted.push(sync.id);}
 };
 const env={navigator:{},performance:{now:()=>now},document:{querySelector:()=>({getContext:()=>gl})},
  window:{addEventListener:(k,cb)=>events[k]=cb,belleTraceQueue:result=>report=result},
  requestAnimationFrame:cb=>{raf.set(++id,cb);return id;},cancelAnimationFrame:n=>raf.delete(n),
  setTimeout:cb=>{timers.set(++id,cb);return id;},clearTimeout:n=>timers.delete(n)};
 runInNewContext('('+installQueueSample.toString()+')()',env);
 function tick(){
  now+=80;
  for(const [i,cb] of [...raf]){raf.delete(i);cb(now);}
  for(const [i,cb] of [...timers]){timers.delete(i);cb();}
 }
 const key={isTrusted:true,code:'KeyW'};
 events.keydown({...key,isTrusted:false});assert.equal(raf.size,1);
 events.keydown(key);events.keydown({...key,repeat:true});assert.equal(raf.size,2);
 for(let i=0;i<36;i++)tick();
 events.keyup({...key,isTrusted:false});assert.equal(report,undefined);
 events.keyup(key);events.keyup(key);
 assert.equal(raf.size+timers.size,0);
 assert.equal(deleted.length,3);assert.equal(new Set(deleted).size,3);
 assert.equal(polls.length,4);assert(polls.every(([,flags,ns])=>!flags&&!ns));
 const s=queueSummary(report);
 assert.equal(s.frames,36);assert.equal(s.sampled,3);
 assert.equal(s.firstTask.pending,2);assert.equal(s.firstTask.ready,1);
 assert.equal(s.nextFrame.pending,1);assert.equal(s.pendingIntervalsMs.p95,80);
 assert.equal(s.readyIntervalsMs.p95,null);
 assert.equal(queueSummary(null).status,'missing');
});
