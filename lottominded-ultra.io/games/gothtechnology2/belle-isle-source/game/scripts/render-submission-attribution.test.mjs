import test from 'node:test';
import assert from 'node:assert/strict';
import {attributionUrl,installAttribution,attributionSummary} from './render-submission-attribution.mjs';
test('the diagnostic query never changes other URLs or the full-scene selection',()=>{
 const original='http://127.0.0.1:8301/?profile=1&locationPerf=1';
 assert.equal(attributionUrl(original),original+'&renderTrace=1');
 for(const url of [original+'&perfProbe=1',original+'&renderTrace=1',original+'&profile=1',original+'#wrong','http://localhost:8301/?profile=1&locationPerf=1','https://127.0.0.1:8301/?profile=1&locationPerf=1','about:blank',null])assert.equal(attributionUrl(url),url);
});
test('observer forwards launch, page options, navigation options, results and failures',async()=>{
 const observed=[],failure=Error('original page failure');
 const page={goto(...args){observed.push(['goto',this,args]);if(args[1]==='fail')throw failure;return 'original response';}};
 const browser={async newPage(...args){observed.push(['newPage',this,args]);return page;}};
 const chromium={async launch(...args){observed.push(['launch',this,args]);return browser;}};
 const launch=chromium.launch,hook=installAttribution(chromium),options={headless:false},view={viewport:{width:1440,height:900}};
 const p=await (await chromium.launch(options)).newPage(view);
 const url='http://127.0.0.1:8301/?profile=1&locationPerf=1',nav={waitUntil:'domcontentloaded'};
 assert.equal(p.goto(url,nav),'original response');
 assert.throws(()=>p.goto('about:blank','fail'),error=>error===failure);
 assert.deepEqual(observed,[['launch',chromium,[options]],['newPage',browser,[view]],['goto',page,[url+'&renderTrace=1',nav]],['goto',page,['about:blank','fail']]]);
 assert.deepEqual(hook.evidence.navigations,[{original:url,observed:url+'&renderTrace=1'}]);
 hook.restore();assert.equal(chromium.launch,launch);
});

// The native job has only scripts/ and the built game. Reproduce its report
// shape here without importing modules from outside the sparse checkout.
function callback(sample,x,renderMs,object){
 const cost=cpuMs=>({calls:1,cpuMs,maxCpuMs:cpuMs});
 return {sample,x,z:600,renderMs,place:'MacArthur Bridge',draws:3,triangles:10,submission:{
  operations:{directDraw:cost(renderMs),programLink:cost(.25),programStatus:cost(renderMs-2),draw:cost(1),matrix:cost(.5)},
  shaderQueries:{linkStatus:cost(renderMs-2)},topDirectDraws:[{cpuMs:renderMs,object,parent:'Patrol',material:'Lights',materialType:'MeshBasicMaterial'}],
 }};
}
test('summarize the preceding callback without adding nested times or changing the failure',()=>{
 const previous=callback(1,317,301,'lamp'),current=callback(2,318,6,'unrelated');
 const previousCallback={sample:1,simulationCpuMs:1,presentationCpuMs:2,worldAndActivityCpuMs:1,renderSubmitCpuMs:301,hudCpuMs:1};
 const report={sourceHead:'abc',passed:false,profile:{metrics:{frameMs:{p95:320}},over250ms:1,
  slowFrames:[{frameMs:320,x:318,submission:current.submission,phaseTiming:{previousCallback},previousEligibleCallback:previous}],
  renderDiagnostics:{topRenderWork:[current,previous]}}};
 const before=structuredClone(report),s=attributionSummary(report);
 assert.deepEqual(report,before);assert.equal(s.driverPassed,false);assert.equal(s.diagnosticOnly,true);
 assert.equal(s.over250ms,1);assert.equal(s.p95.frameMs,320);
 const [slow]=s.worstIntervals;
 assert.equal(slow.frameMs,320);assert.equal(slow.x,318);
 assert.deepEqual(slow.precedingPhase,{sample:1,name:'renderSubmitCpuMs',cpuMs:301});
 const w=slow.precedingWork;
 assert.equal(w.x,317);assert.equal(w.sample,1);assert.equal(w.largestDirectDraw.object,'lamp');
 assert.equal(w.renderSubmitCpuMs,301);assert.equal(w.linkCalls,1);
 assert.deepEqual(w.operations.map(o=>o.name),['programStatus','draw','matrix']);
 assert.deepEqual(w.shaderQueries,[{name:'linkStatus',calls:1,cpuMs:299,maxCpuMs:299}]);
 assert.deepEqual(s.largestSubmissions.map(r=>r.x),[317,318]);
});
test('a capture boundary, sample mismatch or missing hooks cannot supply false attribution',()=>{
 const legacy=callback(3,3,5,'legacy');delete legacy.submission.shaderQueries;
 const profile={slowFrames:[
  {frameMs:600,previousEligibleCallback:null,phaseTiming:{previousCallback:null}},
  {frameMs:300,previousEligibleCallback:legacy,phaseTiming:{previousCallback:{sample:91}}},
  {frameMs:200,previousEligibleCallback:legacy},
 ]};
 const s=attributionSummary({profile});
 assert.deepEqual(s.hooks,[null,null]);assert.equal(s.worstIntervals[0].precedingPhase,null);
 assert.equal(s.worstIntervals[0].precedingWork,null);assert.equal(s.worstIntervals[1].precedingWork,null);
 assert.equal(s.worstIntervals[2].precedingWork.shaderQueries,null);
});
test('bounded logs preserve full-profile counts, percentiles and hook status',()=>{
 const profile={frames:20,over250ms:18,metrics:{renderSubmitCpuMs:{p95:21}},
  slowFrames:Array.from({length:19},(_,i)=>({x:i+2,frameMs:(i+2)*100})),
  renderDiagnostics:{topRenderWork:Array.from({length:20},(_,i)=>callback(i+1,i+1,21-i,'bridge'))},
  submissionInstrumentation:{atStart:{status:'partial'},atFinish:{status:'unavailable'}}};
 const s=attributionSummary({profile});
 assert.deepEqual(s.hooks,['partial','unavailable']);assert.equal(s.over250ms,18);
 assert.equal(s.frames,20);assert.equal(s.p95.renderSubmitCpuMs,21);
 assert.deepEqual(s.worstIntervals.map(r=>r.x),[20,19,18,17,16,15]);
 assert.deepEqual(s.largestSubmissions.map(r=>r.x),[1,2,3]);
 assert.equal(profile.slowFrames[0].x,2);
});
