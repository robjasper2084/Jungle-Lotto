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
