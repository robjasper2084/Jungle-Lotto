/** Additive current-driver trace contract. Historical pins and gates remain unchanged. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {MARKER_PREFIX,sha256,gitBlob,sourcePin} from './sustained-trace-contract.mjs';
import {scanTraceFile} from './sustained-trace-stream.mjs';
import {CURRENT_HARNESS_BLOB,CURRENT_HARNESS_SHA256,SUBMISSION_RECEIPT,
 writeSubmissionInputs,writeSubmissionReceipt,verifySubmissionReceipt} from './sustained-submission-build.mjs';

export {CURRENT_HARNESS_BLOB,CURRENT_HARNESS_SHA256};
export const CURRENT_TRACE_BRANCH='upgrade-redesign-belle-native-trace-20261204';
export const CURRENT_TRACE_RECEIPT=SUBMISSION_RECEIPT;
const INPUTS='output/current-sustained-trace/build-inputs.json';
export const CURRENT_TRACE_COLLECTORS=Object.freeze([
 'scripts/current-sustained-trace-preload.mjs',
 'scripts/current-sustained-trace-observer.mjs',
 'scripts/current-sustained-trace-contract.mjs',
 'scripts/sustained-trace-stream.mjs',
]);
export const CURRENT_TRACE_LIMITATIONS=Object.freeze([
 'CPU profiling, native timeline recording, response hashing, and trusted-event snapshots add observer overhead. This diagnostic never qualifies release performance or physical-device acceptance.',
 'The original ninety-second ride and performance thresholds remain unchanged. Original failed reports and process exits remain failures.',
 'Tracing starts before the original browser probe; CPU profiling starts after the original game navigation. Both continue through the ride and the original native GPS checks until the source context closes. Summary coverage is restricted to the genuine first W-keydown through W-keyup interval.',
 'A quick page/profile snapshot follows the original trusted W-keyup. CPU stop and background timeline export begin at source-context close, after the original driver has read its immediate counters and copied the ride profile. No long export blocks those reads.',
 'On startup failure, browser-close cleanup retains available raw trace and CPU data. Missing ride boundaries remain incomplete evidence.',
 'Browser and GPU process events are observations, not certified GPU execution or presentation timing. Missing process activity remains explicit; maxima and associations alone do not establish causation.',
]);

export function currentTraceLane(environment=process.env){
 assert.equal(environment.BELLE_PROFILE_DEVICE,'desktop','Only the original desktop viewport is observed');
 assert.equal(environment.BELLE_PROFILE_MODE,'full','Only the original full scene is observed');
 assert.equal(environment.BELLE_PROFILE_SECONDS,'90','The original ninety-second duration is required');
 assert.ok(!environment.BELLE_PROFILE_HOVER_V3,'The original one-wheel driver is required');
 return {device:'desktop',mode:'full',quality:'high',viewport:[1440,900,1],seconds:90};
}
export function assertCurrentTraceHead(source,environment=process.env){
 assert.match(environment.GITHUB_SHA??'',/^[a-f0-9]{40}$/,'An actual GitHub workflow SHA is required');
 assert.equal(source.head,environment.GITHUB_SHA,'Actual checkout must equal the unmodified GITHUB_SHA');
 assert.equal(source.head,environment.BELLE_CURRENT_TRACE_EXPECTED_HEAD,'Exact requested source head mismatch');
}
export async function currentTraceCollectorInventory(game){
 const root=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();
 return Promise.all(CURRENT_TRACE_COLLECTORS.map(async file=>{
  const bytes=await readFile(resolve(game,file)),path=relative(root,resolve(game,file)).split('\\').join('/');
  const pinned=execFileSync('git',['show','HEAD:'+path],{cwd:game});
  assert.equal(gitBlob(bytes),gitBlob(pinned),'Trace collector differs from the actual source commit: '+file);
  return {file,bytes:bytes.length,sha256:sha256(bytes),gitBlob:gitBlob(bytes)};
 }));
}
export async function writeCurrentTraceInputs(game){
 const source=sourcePin(game);assertCurrentTraceHead(source);
 const buildInputs=await writeSubmissionInputs(game),collectors=await currentTraceCollectorInventory(game);
 await mkdir(resolve(game,'output/current-sustained-trace'),{recursive:true});
 await writeFile(resolve(game,INPUTS),JSON.stringify({source:buildInputs,collectors},null,2)+'\n');
 return {...buildInputs,traceCollectors:collectors};
}
export async function writeCurrentTraceReceipt(game){
 assertCurrentTraceHead(sourcePin(game));
 const inputs=JSON.parse(await readFile(resolve(game,INPUTS),'utf8')),receipt=await writeSubmissionReceipt(game);
 assert.deepEqual(inputs.source,receipt.buildInputs,'Trace build inputs changed');
 const collectors=await currentTraceCollectorInventory(game);assert.deepEqual(collectors,inputs.collectors,'Trace collectors changed during the build');
 receipt.currentTrace={version:1,collectors};
 await writeFile(resolve(game,'dist',CURRENT_TRACE_RECEIPT),JSON.stringify(receipt,null,2)+'\n');return receipt;
}
export async function verifyCurrentTraceReceipt(game,receipt){
 assertCurrentTraceHead(sourcePin(game));
 const source=await verifySubmissionReceipt(game,receipt),collectors=await currentTraceCollectorInventory(game);
 assert.equal(receipt.buildWorkflowSha,source.head,'Build workflow SHA does not match the exact source');
 assert.equal(receipt.currentTrace?.version,1,'Current trace receipt missing');
 assert.deepEqual(receipt.currentTrace.collectors,collectors,'Current trace collector receipt mismatch');
 return {...source,traceCollectors:collectors};
}
export function isCurrentTraceUrl(value){
 try{
  const url=new URL(value);
  return url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/'&&url.hash===''&&
   url.username===''&&url.password===''&&JSON.stringify([...url.searchParams])===JSON.stringify([['profile','1'],['locationPerf','1']]);
 }catch{return false;}
}
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const categories=event=>typeof event.cat==='string'?event.cat.split(',').map(value=>value.trim()):[];

// The historical accumulator is reproduced for this new strict full-scene URL.
// Its clock mapping, signed deltas and coverage checks are unchanged; tests
// compare valid legacy/current fixtures and reject the same malformed captures.
export function createCurrentTraceAccumulator(cpu,pageEvidence){
 const processes=[],threads=[],markerEvents=[],longEvents=[],observedCategories=Object.create(null);
 let count=0,summary,start,down,end;
 const index=event=>{
  count++;
  if(event.ph==='M'&&event.name==='process_name')processes.push({pid:event.pid,name:event.args?.name});
  if(event.ph==='M'&&event.name==='thread_name')threads.push({pid:event.pid,tid:event.tid,name:event.args?.name});
  for(const category of categories(event))observedCategories[category]=(observedCategories[category]??0)+1;
  if(typeof event.name==='string'&&event.name.startsWith(MARKER_PREFIX))markerEvents.push(event);
  if(event.ph==='X'&&finite(event.dur)&&event.dur>=50000){
   longEvents.push({name:event.name,cat:event.cat,pid:event.pid,tid:event.tid,ts:event.ts,dur:event.dur});
   longEvents.sort((a,b)=>b.dur-a.dur);if(longEvents.length>100)longEvents.pop();
  }
 };
 const beginCoverage=()=>{
  const errors=[],mapped=[];
  for(const label of ['profile-start-click','first-w-keydown','w-keyup']){
   const markers=(Array.isArray(pageEvidence?.markers)?pageEvidence.markers:[]).filter(row=>row.label===label);
   const matches=markerEvents.filter(e=>e.name===MARKER_PREFIX+label&&categories(e).includes('blink.user_timing')&&finite(e.ts)&&finite(e.pid)&&finite(e.tid));
   const unique=[...new Map(matches.map(e=>[[e.pid,e.tid,e.ts].join(':'),e])).values()];
   if(markers.length!==1||!finite(markers[0].atMs)||markers[0].atMs<0||unique.length!==1){errors.push('Missing or ambiguous clock marker: '+label);continue;}
   mapped.push({label,pageMs:markers[0].atMs,traceUs:unique[0].ts,pid:unique[0].pid,tid:unique[0].tid,offsetUs:unique[0].ts-markers[0].atMs*1000});
  }
  const offsets=mapped.map(x=>x.offsetUs),spreadUs=offsets.length?Math.max(...offsets)-Math.min(...offsets):null;
  if(mapped.length!==3||new Set(mapped.map(x=>[x.pid,x.tid].join(':'))).size!==1||spreadUs>1000)errors.push('Page/trace timestamp mapping incomplete or inconsistent');
  start=mapped.find(x=>x.label==='profile-start-click');down=mapped.find(x=>x.label==='first-w-keydown');end=mapped.find(x=>x.label==='w-keyup');
  if(!start||!down||!end||!(start.pageMs<=down.pageMs&&down.pageMs<end.pageMs&&start.traceUs<=down.traceUs&&down.traceUs<end.traceUs))errors.push('Native ride boundary order is invalid');
  const nativeRide=down&&end?{startPageMs:down.pageMs,endPageMs:end.pageMs,durationMs:end.pageMs-down.pageMs,
   startTraceUs:down.traceUs,endTraceUs:end.traceUs,traceDurationMs:(end.traceUs-down.traceUs)/1000,
   basis:'Trusted first W-keydown to W-keyup; eligible active frame time is a separate measurement.'}:null;
  const rendererPid=mapped[0]?.pid,rendererTid=mapped[0]?.tid;
  if(!processes.some(p=>p.pid===rendererPid&&/renderer/i.test(p.name||'')))errors.push('Actual game renderer process absent from trace metadata');
  if(!start||!end||!finite(cpu?.startTime)||!finite(cpu?.endTime)||!(cpu.startTime<=start.traceUs&&cpu.endTime>=end.traceUs))errors.push('CPU profile does not cover mapped ride boundaries');
  if(!isCurrentTraceUrl(pageEvidence?.url)||pageEvidence?.droppedMarkers||pageEvidence?.errors?.length)errors.push('Invalid game target or page observer evidence');
  const browserProcesses=processes.filter(p=>/browser/i.test(p.name||'')),gpuProcesses=processes.filter(p=>/gpu/i.test(p.name||''));
  const activity=rows=>({pids:rows.map(p=>p.pid),events:0,durationEvents:0,firstEventUs:null,lastEventUs:null,maximumDurationUs:0});
  summary={errors,events:count,processes,threads,gameRendererPid:rendererPid??null,gameRendererTid:rendererTid??null,
   observedCategories:{...observedCategories},rendererTimeline:{events:0,duringRide:0,firstUs:null,lastUs:null},cpuCoverage:null,nativeRide,
   categoryEvidence:{userTimingMarkers:mapped.length,gameRendererTimelineEvents:0},
   browserProcesses,gpuProcesses,nativeActivity:{browser:activity(browserProcesses),gpu:activity(gpuProcesses)},
   clockMapping:{markers:mapped,spreadUs,pageToTraceOffsetUs:offsets.length?offsets.reduce((a,b)=>a+b,0)/offsets.length:null,
    note:'PerformanceMark startTime is paired with its native trace timestamp. CPU header bounds cover the capture markers; actual samples span the native W interval. Native process tasks remain observations, not GPU-execution certification.'},longEvents};
 };
 const observe=event=>{
  assert.ok(summary,'Begin coverage before observing events');
  const duration=event.ph==='X'&&finite(event.ts)&&finite(event.dur)&&event.dur>0&&finite(event.ts+event.dur);
  if(duration&&event.pid===summary.gameRendererPid&&event.tid===summary.gameRendererTid&&categories(event).some(c=>c==='devtools.timeline'||c==='disabled-by-default-devtools.timeline')){
   const timeline=summary.rendererTimeline;timeline.events++;
   timeline.firstUs=timeline.firstUs===null?event.ts:Math.min(timeline.firstUs,event.ts);
   timeline.lastUs=timeline.lastUs===null?event.ts+event.dur:Math.max(timeline.lastUs,event.ts+event.dur);
   if(down&&end&&event.ts<end.traceUs&&event.ts+event.dur>down.traceUs)timeline.duringRide++;
   if(down&&end&&event.ts>=down.traceUs&&event.ts<end.traceUs)summary.categoryEvidence.gameRendererTimelineEvents++;
  }
  if(!down||!end||!finite(event.ts)||event.ts<down.traceUs||event.ts>=end.traceUs)return;
  for(const row of Object.values(summary.nativeActivity))if(event.ph!=='M'&&row.pids.includes(event.pid)){
   row.events++;if(duration){row.durationEvents++;row.maximumDurationUs=Math.max(row.maximumDurationUs,event.dur);}
   row.firstEventUs=row.firstEventUs===null?event.ts:Math.min(row.firstEventUs,event.ts);
   row.lastEventUs=row.lastEventUs===null?event.ts:Math.max(row.lastEventUs,event.ts);
  }
 };
 const finish=()=>{
  assert.ok(summary,'Begin coverage before finishing');
  const {errors,rendererTimeline:timeline}=summary;
  // Metadata, zero-duration records and menu-only work cannot prove ride coverage.
  if(!down||!end||!timeline.duringRide||timeline.firstUs===null||timeline.lastUs===null||timeline.firstUs>down.traceUs||timeline.lastUs<end.traceUs)errors.push('Renderer timeline work does not cover native ride boundaries');
  if(!Array.isArray(cpu?.nodes)||!cpu.nodes.length||!Array.isArray(cpu?.samples)||!cpu.samples.length||!Array.isArray(cpu.timeDeltas)||cpu.samples.length!==cpu.timeDeltas.length||
   !finite(cpu.startTime)||!finite(cpu.endTime)||cpu.endTime<cpu.startTime)errors.push('Missing or malformed CPU call-stack samples');
  else{
   const ids=new Set(cpu.nodes.map(node=>node.id));
   const coverage={samples:cpu.samples.length,firstSampleUs:null,lastSampleUs:null,rideSamples:0,
    firstRideSampleUs:null,lastRideSampleUs:null,initialUnsampledUs:null,finalUnsampledUs:null,
    maximumRawDeltaEndingDuringRideUs:null,negativeDeltas:0,minimumRawDeltaUs:null,
    unknownNodes:0,malformedDeltas:0,samplesOutsideProfileBounds:0,
    note:'Sample timestamp = profile.startTime plus cumulative original timeDeltas. Negative deltas and sampling gaps are retained; no clamping or interpolation.'};
   let at=cpu.startTime;
   for(let i=0;i<cpu.samples.length;i++){
    const delta=cpu.timeDeltas[i];
    if(!finite(delta)){coverage.malformedDeltas++;at=NaN;}
    else{at+=delta;if(delta<0)coverage.negativeDeltas++;coverage.minimumRawDeltaUs=coverage.minimumRawDeltaUs===null?delta:Math.min(coverage.minimumRawDeltaUs,delta);}
    if(i===0)coverage.firstSampleUs=finite(at)?at:null;coverage.lastSampleUs=finite(at)?at:null;
    const known=Number.isInteger(cpu.samples[i])&&ids.has(cpu.samples[i]);if(!known)coverage.unknownNodes++;
    if(finite(at)&&(at<cpu.startTime||at>cpu.endTime))coverage.samplesOutsideProfileBounds++;
    if(known&&finite(at)&&down&&end&&at>=down.traceUs&&at<=end.traceUs){
     coverage.rideSamples++;coverage.firstRideSampleUs=coverage.firstRideSampleUs===null?at:Math.min(coverage.firstRideSampleUs,at);
     coverage.lastRideSampleUs=coverage.lastRideSampleUs===null?at:Math.max(coverage.lastRideSampleUs,at);
     coverage.maximumRawDeltaEndingDuringRideUs=coverage.maximumRawDeltaEndingDuringRideUs===null?delta:Math.max(coverage.maximumRawDeltaEndingDuringRideUs,delta);
    }
   }
   if(coverage.firstRideSampleUs!==null){coverage.initialUnsampledUs=coverage.firstRideSampleUs-down.traceUs;coverage.finalUnsampledUs=end.traceUs-coverage.lastRideSampleUs;}
   summary.cpuCoverage=coverage;
   if(ids.size!==cpu.nodes.length||!cpu.nodes.every(node=>Number.isInteger(node.id))||coverage.unknownNodes||coverage.malformedDeltas)errors.push('CPU samples have invalid node IDs or time deltas');
   if(coverage.samplesOutsideProfileBounds||!down||!end||!coverage.rideSamples||coverage.firstSampleUs===null||coverage.lastSampleUs===null||coverage.firstSampleUs>down.traceUs||coverage.lastSampleUs<end.traceUs)errors.push('Actual CPU samples do not cover native ride boundaries');
  }
  for(const row of Object.values(summary.nativeActivity))row.limitation=row.events?'Recorded process activity is not GPU execution or presentation timing.':'No process activity captured during trusted W input; process metadata alone is not coverage.';
  return summary;
 };
 return {index,beginCoverage,observe,finish};
}

export function currentTraceSummary(trace,cpu,pageEvidence){
 const events=Array.isArray(trace)?trace:Array.isArray(trace?.traceEvents)?trace.traceEvents:[],accumulator=createCurrentTraceAccumulator(cpu,pageEvidence);
 for(const event of events)accumulator.index(event);accumulator.beginCoverage();
 for(const event of events)accumulator.observe(event);return accumulator.finish();
}
export async function summarizeCurrentTraceFile(file,cpu,pageEvidence){
 const accumulator=createCurrentTraceAccumulator(cpu,pageEvidence),first=await scanTraceFile(file,accumulator.index);
 accumulator.beginCoverage();const second=await scanTraceFile(file,accumulator.observe);
 if(first.sha256!==second.sha256||first.bytes!==second.bytes||first.events!==second.events){
  const error=Error('Raw trace changed between validation passes');
  error.traceReceipt={...second,unchangedBetweenPasses:false,firstPass:first};throw error;
 }
 return {summary:accumulator.finish(),receipt:{...first,passes:2,unchangedBetweenPasses:true}};
}
const settingsMatch=settings=>settings?.quality==='high'&&settings.effectiveQuality==='high'&&settings.cap===60&&settings.pixelRatio===1&&
 settings.adaptiveScale===1&&settings.vehicle==='onewheel'&&settings.diagnosticReduction===false&&settings.world?.performanceDiagnostic===false;
export function currentTraceVerdict({source,report,traceComplete,traceValidation,summary,pageEvidence,profileAtKeyup,receipts=[],errors=[]}){
 const reasons=[...errors,...(summary?.errors??[])],check=(ok,why)=>{if(!ok)reasons.push(why);},profile=report?.profile;
 check(source?.harness?.gitBlob===CURRENT_HARNESS_BLOB&&source?.harness?.sha256===CURRENT_HARNESS_SHA256,'Current original driver identity missing or changed');
 check(/^[a-f0-9]{40}$/.test(source?.head??'')&&/^[a-f0-9]{40}$/.test(source?.tree??''),'Exact source commit/tree missing');
 check(report?.sourceHead===source?.head,'Original report source mismatch');
 check(report?.mode==='full'&&report?.device==='desktop'&&report?.requestedSeconds===90,'Original desktop/full/ninety-second lane changed');
 check(report?.renderBackend==='angle-metal'&&/ANGLE Metal Renderer:\s*Apple/i.test(report?.actualGpu?.renderer??'')&&!/SwiftShader|llvmpipe|software rasterizer/i.test(report?.actualGpu?.renderer??''),'Native Apple Metal evidence missing');
 check(JSON.stringify(profile?.viewport)===JSON.stringify([1440,900,1]),'Original desktop viewport/DPR changed');
 check(settingsMatch(profile?.settingsAtStart)&&settingsMatch(profile?.settings),'Original High/full/one-wheel/scale/frame-cap inputs changed');
 check(profile?.stopReason==='trusted-W-keyup'&&finite(profile?.activeSeconds)&&profile.activeSeconds>=90,'Original trusted ninety-second active capture incomplete');
 check(finite(summary?.nativeRide?.durationMs)&&summary.nativeRide.durationMs>=90_000,'Genuine ninety-second native input boundary incomplete');
 check(finite(summary?.gameRendererPid),'Real game renderer/timestamp coverage missing');
 check(traceComplete?.dataLossOccurred===false&&typeof traceComplete?.stream==='string','Timeline incomplete or lost data');
 check(traceValidation?.completeFile===true&&traceValidation.completeDocument===true&&traceValidation.passes===2&&traceValidation.unchangedBetweenPasses===true&&traceValidation.bytes>0&&traceValidation.events>0&&/^[a-f0-9]{64}$/.test(traceValidation.sha256??''),'Complete unchanged raw trace validation missing');
 check(isCurrentTraceUrl(pageEvidence?.url)&&JSON.stringify(pageEvidence?.viewport)===JSON.stringify({width:1440,height:900,dpr:1}),'Observed original page or viewport mismatch');
 check(Array.isArray(report?.errors)&&report.errors.length===0&&Array.isArray(report?.failedRequests)&&report.failedRequests.length===0,'Original application or request errors remain');
 check(report?.input?.keydowns>=1&&report.input.keyups>=1&&!report.input.heartbeatError,'Original trusted input receipts incomplete');
 check(Number.isSafeInteger(profile?.frames)&&profile.frames>=8&&profile.sampledFrames===profile.frames&&profile.droppedFrameSamples===0&&profile.invalidMetricSamples===0,'Original frame samples incomplete');
 check(finite(profile?.movingSeconds)&&profile.movingSeconds>=5&&finite(profile?.distanceMetres)&&profile.distanceMetres>=3,'Original movement observations incomplete');
 check(profile?.visibilityInterruptions===0&&profile?.hiddenSeconds===0,'Visibility interrupted the observed ride');
 try{assert.deepEqual(profileAtKeyup,profile);}catch{check(false,'Trusted-keyup profile differs from the original driver report');}
 const validReceipt=row=>row.receivedBy==='browser-response-body'&&source?.files?.some(file=>file.file===row.file&&file.bytes===row.bytes&&file.sha256===row.sha256);
 check(receipts.length>1&&receipts.every(validReceipt)&&receipts.some(row=>row.file==='index.html')&&receipts.some(row=>/^assets\/main[^/]*\.js$/.test(row.file)),'Browser-consumed HTML/application hashes missing or mismatched');
 return {diagnosticOnly:true,releaseAcceptance:false,collectionComplete:reasons.length===0,errors:reasons,
  originalHarnessPassed:report?.passed??null,originalBaselinePassed:report?.baselinePassed??null,originalFrameQualityAccepted:report?.frameQualityAccepted??null,
  originalP95Ms:profile?.metrics?.frameMs?.p95??null,originalMaximumMs:profile?.metrics?.frameMs?.max??null,originalIntervalsOver250ms:profile?.over250ms??null,
  originalActiveSeconds:profile?.activeSeconds??null,originalExcludedSeconds:profile?.excludedSeconds??null,originalInvalidSamples:profile?.invalidSamples??null,
  nativeCapture:summary?.nativeRide??null,limitations:[...CURRENT_TRACE_LIMITATIONS]};
}
