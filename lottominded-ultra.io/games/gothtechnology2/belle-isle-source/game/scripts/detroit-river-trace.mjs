// Supplemental timing only. Run in a separate checkout with the completed river build.
import {browserSlice} from './desktop-compositor.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

// Injected on the separate trace page only. Never let the probe pace the game.
// A fence covers *all* prior commands. A ready result bounds completion; neither
// timer delay nor a pending result measures the duration of an individual draw.
export function installQueueSample(){
 const sample={status:'waiting',frames:0,rows:[],xrAvailable:!!navigator.xr};
 let gl=null,active=false,done=false,frame=0,pending=null,task,post;
 function release(){
  if(pending?.sync){try{gl.deleteSync(pending.sync);}catch{}}
  pending=null;
  clearTimeout(task);
 }
 function finish(reason){
  if(done)return;
  done=true;active=false;
  cancelAnimationFrame(frame);
  release();
  sample.status=reason;
  void window.belleTraceSlice?.(false);
  void window.belleTraceQueue(sample);
 }
 function poll(row,stage){
  if(!pending||pending.row!==row)return;
  const at=performance.now();
  let state;
  try{state=gl.clientWaitSync(pending.sync,0,0);}catch{finish('poll failed');return;}
  const waited=performance.now()-at;
  const ready=state===gl.ALREADY_SIGNALED||state===gl.CONDITION_SATISFIED;
  const result=ready?'ready':state===gl.TIMEOUT_EXPIRED?'pending':'error';
  row[stage]={afterMs:at-row.insertedMs,pollMs:waited,result};
  if(result==='error')finish('wait failed');
  else if(ready||stage==='nextFrame')release();
 }
 // Registered before the scene starts. The tail observer begins on trusted
 // input after the game's own loop. Only pair distinct, increasing timestamps.
 function before(stamp){
  if(done)return;
  frame=requestAnimationFrame(before);
  if(pending&&stamp>pending.row.stamp){
   pending.row.intervalMs=stamp-pending.row.stamp;
   poll(pending.row,'nextFrame');
  }
 }
 function tail(stamp){
  if(!active)return;
  post=requestAnimationFrame(tail);
  if(++sample.frames%12||pending||sample.rows.length>=500)return;
  const row={stamp,tailMs:performance.now()};
  sample.rows.push(row);
  let sync;
  try{sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);}catch{}
  if(!sync){finish('no sync');return;}
  row.insertedMs=performance.now();
  pending={row,sync};
  task=setTimeout(()=>poll(row,'firstTask'),0);
 }
 frame=requestAnimationFrame(before);
 window.addEventListener('keydown',event=>{
  if(event.code!=='KeyW'||!event.isTrusted||event.repeat||active||done)return;
  gl=document.querySelector('#game')?.getContext('webgl2');
  if(!gl){finish('no webgl2');return;}
  active=true;
  void window.belleTraceSlice?.(true);
  post=requestAnimationFrame(tail);
 },true);
 window.addEventListener('keyup',event=>{
  if(event.code!=='KeyW'||!event.isTrusted||!active)return;
  cancelAnimationFrame(post);
  finish('stopped');
 },true);
}
export function queueSummary(sample){
 if(!sample)return {status:'missing'};
 const stats=values=>{
  const ordered=values.filter(Number.isFinite).sort((a,b)=>a-b);
  const q=f=>ordered.length?ordered[Math.ceil(ordered.length*f)-1]:null;
  return {n:ordered.length,p50:q(.5),p95:q(.95),max:q(1)};
 };
 const rows=sample.rows;
 const stage=key=>{
  const polls=rows.map(r=>r[key]).filter(Boolean);
  return {count:polls.length,pending:polls.filter(p=>p.result==='pending').length,
   ready:polls.filter(p=>p.result==='ready').length,delayMs:stats(polls.map(p=>p.afterMs)),pollMs:stats(polls.map(p=>p.pollMs))};
 };
 return {status:sample.status,xrAvailable:sample.xrAvailable,frames:sample.frames,sampled:rows.length,
  insertCpuMs:stats(rows.map(r=>r.insertedMs-r.tailMs)),firstTask:stage('firstTask'),nextFrame:stage('nextFrame'),
  pendingIntervalsMs:stats(rows.filter(r=>r.nextFrame?.result==='pending').map(r=>r.intervalMs)),
  readyIntervalsMs:stats(rows.filter(r=>r.nextFrame?.result==='ready').map(r=>r.intervalMs))};
}

export function observeDesktop(browser,onSample,onSlice){
 const seen={primary:0,gps:0};
 const newPage=browser.newPage.bind(browser),newContext=browser.newContext.bind(browser);
 let original;
 browser.newPage=async options=>{
  const page=await newPage(options);
  if(!options?.viewport)return page; // WebGL probe
  assert.deepEqual(options.viewport,{width:1440,height:900});
  assert.equal(options.deviceScaleFactor,1);
  if(onSample){
   await page.exposeFunction('belleTraceQueue',onSample);
   if(onSlice){
    const observe=browserSlice(browser,onSlice);
    await page.exposeFunction('belleTraceSlice',observe);
    page.once('close',()=>observe(false));
   }
   await page.addInitScript(installQueueSample);
  }
  const goto=page.goto.bind(page);
  page.goto=async(url,opts)=>{
   assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/\?profile=1&locationPerf=1$/);
   assert.equal(++seen.primary,1);original=url;
   return goto(url+'&renderTrace=1',opts);
  };
  return page;
 };
 // The GPS harness copies the ride URL to a fresh context. Restore the
 // original URL there only. Browser.newPage itself also calls newContext.
 browser.newContext=async options=>{
  const context=await newContext(options);
  if(!options?.geolocation)return context;
  const open=context.newPage.bind(context);
  context.newPage=async(...args)=>{
   const page=await open(...args),goto=page.goto.bind(page);
   page.goto=async(url,opts)=>{
    assert(original);assert.equal(url,original+'&renderTrace=1');
    assert.equal(++seen.gps,1);
    return goto(original,opts);
   };
   return page;
  };
  return context;
 };
 return seen;
}

export function summarize(report,seen,head){
 const p=report.profile,coverage=p?.submissionInstrumentation?.atFinish;
 assert(head&&report.sourceHead===head);
 assert.deepEqual(seen,{primary:1,gps:1});
 assert(report.mode==='full'&&report.device==='desktop'&&report.requestedSeconds===90);
 assert(report.renderBackend==='angle-metal'&&/Metal/i.test(report.actualGpu?.renderer));
 assert.equal(p?.stopReason,'trusted-W-keyup');assert.deepEqual(p.viewport,[1440,900,1]);
 assert(p.settings.quality==='high'&&p.settings.effectiveQuality==='high'&&p.settings.world.performanceDiagnostic===false);
 assert(coverage?.installed&&coverage.status==='complete','Incomplete submission hooks. Inspect the raw report.');
 assert(p.frames>0&&p.renderDiagnostics?.profiledCallbacks===p.frames&&p.submissionDiagnostics?.profiledCallbacks===p.frames);
 const loop=p.loopDiagnostics;assert.equal(loop?.status,'available');
 const loopCoverage={installed:loop.coverage?.atStart?.installed===true&&loop.coverage?.atFinish?.installed===true,
  completed:loop.completedCallbacks,missing:loop.acceptedSamplesWithoutObservedCallback};
 // Report the whole capture as well as its worst intervals. In-flight and
 // missing observations are kept separate from completed callbacks.
 const callbacks=loopCoverage.installed?{
  all:loop.allCallbacks,accepted:loop.acceptedCallbacks,samples:loop.acceptedSamples,
  invalid:loop.invalidObservations,inFlight:loop.inFlightAtSnapshot
 }:null;
 const slow=p.slowFrames.slice(0,12).map(s=>{
  const prev=s.phaseTiming?.previousCallback,work=s.previousEligibleCallback;
  const submit=prev&&work?.sample===prev.sample?work.submission:null;
  const key=loop.slowIntervals.find(i=>i.sample===s.phaseTiming?.currentCallback?.sample);
  const current=callbacks&&Number.isSafeInteger(key?.callbackId)&&loop.topCallbacks.find(c=>
   c.captureEpoch===key.captureEpoch&&c.callbackId===key.callbackId&&c.acceptedSample===key.sample&&c.associationEligible);
  return {x:s.x,z:s.z,frameMs:s.frameMs,previous:prev??null,callbackGapMs:current?.wallGapSincePreviousObservedCallbackMs??null,
   operations:submit?.operations??null,queries:submit?.shaderQueries??null,top:submit?.topDirectDraws?.slice(0,3)??null};
 });
 return {diagnosticOnly:true,releaseAcceptance:false,head,tracedDriverPassed:report.passed,frames:p.frames,loopCoverage,callbacks,slow,
  note:'Instrumented CPU observations. Missing callback associations stay null. GPU completion is unmeasured.'};
}

async function run(){
 const game=resolve(import.meta.dirname,'..'),driver=resolve(game,'scripts/sustained-ride-profile.mjs');
 const output=resolve(game,'output/sustained-profile/full/desktop');
 assert.equal(process.platform,'darwin');assert.equal(process.cwd(),game);
 assert(!existsSync(output),'Diagnostic requires a clean, separate checkout');
 const bytes=readFileSync(driver);
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'c722b5810a7693e5ece72ed00b4401e7cde7267a');
 const {chromium}=createRequire(resolve(game,'../../package.json'))('@playwright/test');
 const launch=chromium.launch.bind(chromium);
 let seen,queue,compositor={diagnosticOnly:true,status:'missing'};
 chromium.launch=async options=>{
  const browser=await launch(options);
  seen=observeDesktop(browser,sample=>{queue=sample;},slice=>{compositor=slice;});
  return browser;
 };
 // The unchanged harness owns all controls, timing, GPS checks and exit status.
 await import('./sustained-ride-profile.mjs');
 const report=JSON.parse(readFileSync(resolve(output,'report.json'),'utf8'));
 const summary=summarize(report,seen,process.env.GITHUB_SHA);
 writeFileSync(resolve(output,'diagnostic-only.json'),JSON.stringify(summary,null,2)+'\n');
 writeFileSync(resolve(output,'compositor-observations.json'),JSON.stringify({head:report.sourceHead,...compositor},null,2)+'\n');
 console.log('Supplemental Chrome trace',compositor.status,JSON.stringify(compositor.longGapMs));
 const bounds=queueSummary(queue);
 writeFileSync(resolve(output,'queue-observations.json'),JSON.stringify({bounds,queue},null,2)+'\n');
 console.log('Supplemental queue bounds',JSON.stringify(bounds));
 console.log('Supplemental scheduler',JSON.stringify({longTasks:report.browserSchedulerProbe?.longTasks,cpu:report.cdpCpuProbe}));
 console.log('Supplemental callback coverage',JSON.stringify(summary.loopCoverage));
 console.log('Supplemental callback totals',JSON.stringify(summary.callbacks));
 console.log('Supplemental operations',JSON.stringify(report.profile.submissionDiagnostics.operations));
 for(const row of summary.slow)console.log('Supplemental CPU observation',JSON.stringify(row));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await run();
