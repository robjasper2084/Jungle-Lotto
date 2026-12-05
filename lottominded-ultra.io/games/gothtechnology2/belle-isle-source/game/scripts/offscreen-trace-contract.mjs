/** Additive offscreen trace contract. Historical pins and original gates are unchanged. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {MARKER_PREFIX,sha256,gitBlob,sourcePin} from './sustained-trace-contract.mjs';
import {scanTraceFile} from './sustained-trace-stream.mjs';
import {CURRENT_HARNESS_BLOB,CURRENT_HARNESS_SHA256,SUBMISSION_RECEIPT,
 writeSubmissionInputs,writeSubmissionReceipt,verifySubmissionReceipt} from './sustained-submission-build.mjs';

export {CURRENT_HARNESS_BLOB,CURRENT_HARNESS_SHA256};
export const OFFSCREEN_TRACE_BRANCH='upgrade-redesign-belle-offscreen-trace-20261204';
export const OFFSCREEN_TRACE_RECEIPT=SUBMISSION_RECEIPT;
const INPUTS='output/offscreen-trace/build-inputs.json';
export const OFFSCREEN_TRACE_COLLECTORS=Object.freeze([
 'scripts/offscreen-trace-preload.mjs',
 'scripts/offscreen-trace-observer.mjs',
 'scripts/offscreen-trace-contract.mjs',
 'scripts/offscreen-pass-observer.mjs',
 'scripts/sustained-trace-stream.mjs',
]);
export const OFFSCREEN_TRACE_LIMITATIONS=Object.freeze([
 'CPU profiling, native timeline recording, offscreen pass wrappers/marks, response hashing, and trusted-event snapshots add observer overhead. This diagnostic never qualifies release performance or physical-device acceptance.',
 'The unchanged driver requests its original full-scene URL. A documented adapter adds exactly renderTrace=1 and water-check=1; requested and actual URLs are retained, and every target/page/response receipt preserves the actual URL. No shore/perfProbe reduction or URL laundering is permitted.',
 'The original ninety-second ride and performance thresholds remain unchanged. Original failed reports and process exits remain failures.',
 'Tracing starts before the original browser probe; CPU profiling starts after the original game navigation. Both continue through the ride and the original native GPS checks until the source context closes. Summary coverage is restricted to the genuine first W-keydown through W-keyup interval.',
 'A quick page/profile snapshot follows the original trusted W-keyup. CPU stop and background timeline export begin at source-context close, after the original driver has read its immediate counters and copied the ride profile. No long export blocks those reads.',
 'The offscreen collector stops synchronously on genuine W-keyup. Its bounded rows are serialized only after original counter/profile reads and CPU stop, before closing that source context. Optional main-pass associations are bounded capture-first-observed samples, not native first use or complete main-draw coverage.',
 'Offscreen pass marks identify JavaScript submission owners. Joining them to backend flush tasks does not prove a particular pass caused a driver wait, context loss, or GPU execution time. Unknown owners and dropped or unmatched required records prevent complete offscreen coverage.',
 'On startup failure, browser-close cleanup retains available raw trace and CPU data. Missing ride boundaries remain incomplete evidence.',
 'Browser and GPU process events are observations, not certified GPU execution or presentation timing. Missing process activity remains explicit; maxima and associations alone do not establish causation.',
]);

export function offscreenTraceLane(environment=process.env){
 assert.equal(environment.BELLE_PROFILE_DEVICE,'desktop','Only the original desktop viewport is observed');
 assert.equal(environment.BELLE_PROFILE_MODE,'full','Only the original full scene is observed');
 assert.equal(environment.BELLE_PROFILE_SECONDS,'90','The original ninety-second duration is required');
 assert.ok(!environment.BELLE_PROFILE_HOVER_V3,'The original one-wheel driver is required');
 return {device:'desktop',mode:'full',quality:'high',viewport:[1440,900,1],seconds:90};
}
export function assertOffscreenTraceHead(source,environment=process.env){
 assert.match(environment.GITHUB_SHA??'',/^[a-f0-9]{40}$/,'An actual GitHub workflow SHA is required');
 assert.equal(source.head,environment.GITHUB_SHA,'Actual checkout must equal the unmodified GITHUB_SHA');
 assert.equal(source.head,environment.BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD,'Exact requested source head mismatch');
}
export async function offscreenTraceCollectorInventory(game){
 const root=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();
 return Promise.all(OFFSCREEN_TRACE_COLLECTORS.map(async file=>{
  const bytes=await readFile(resolve(game,file)),path=relative(root,resolve(game,file)).split('\\').join('/');
  const pinned=execFileSync('git',['show','HEAD:'+path],{cwd:game});
  assert.equal(gitBlob(bytes),gitBlob(pinned),'Trace collector differs from the actual source commit: '+file);
  return {file,bytes:bytes.length,sha256:sha256(bytes),gitBlob:gitBlob(bytes)};
 }));
}
export async function writeOffscreenTraceInputs(game){
 const source=sourcePin(game);assertOffscreenTraceHead(source);
 const buildInputs=await writeSubmissionInputs(game),collectors=await offscreenTraceCollectorInventory(game);
 await mkdir(resolve(game,'output/offscreen-trace'),{recursive:true});
 await writeFile(resolve(game,INPUTS),JSON.stringify({source:buildInputs,collectors},null,2)+'\n');
 return {...buildInputs,traceCollectors:collectors};
}
export async function writeOffscreenTraceReceipt(game){
 assertOffscreenTraceHead(sourcePin(game));
 const inputs=JSON.parse(await readFile(resolve(game,INPUTS),'utf8')),receipt=await writeSubmissionReceipt(game);
 assert.deepEqual(inputs.source,receipt.buildInputs,'Trace build inputs changed');
 const collectors=await offscreenTraceCollectorInventory(game);assert.deepEqual(collectors,inputs.collectors,'Trace collectors changed during the build');
 receipt.offscreenTrace={version:1,collectors};
 await writeFile(resolve(game,'dist',OFFSCREEN_TRACE_RECEIPT),JSON.stringify(receipt,null,2)+'\n');return receipt;
}
export async function verifyOffscreenTraceReceipt(game,receipt){
 assertOffscreenTraceHead(sourcePin(game));
 const source=await verifySubmissionReceipt(game,receipt),collectors=await offscreenTraceCollectorInventory(game);
 assert.equal(receipt.buildWorkflowSha,source.head,'Build workflow SHA does not match the exact source');
 assert.equal(receipt.offscreenTrace?.version,1,'Current trace receipt missing');
 assert.deepEqual(receipt.offscreenTrace.collectors,collectors,'Current trace collector receipt mismatch');
 return {...source,traceCollectors:collectors};
}
export function isOriginalFullTraceUrl(value){
 try{
  const url=new URL(value);
  return url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/'&&url.hash===''&&
   url.username===''&&url.password===''&&JSON.stringify([...url.searchParams])===JSON.stringify([['profile','1'],['locationPerf','1']]);
 }catch{return false;}
}
export function offscreenTraceUrl(value){
 assert.ok(isOriginalFullTraceUrl(value),'Expected the unchanged original full-scene navigation');
 const url=new URL(value);url.searchParams.append('renderTrace','1');url.searchParams.append('water-check','1');return url.href;
}
export function isOffscreenTraceUrl(value){
 try{
  const url=new URL(value);
  return url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/'&&url.hash===''&&url.username===''&&url.password===''&&
   JSON.stringify([...url.searchParams])===JSON.stringify([['profile','1'],['locationPerf','1'],['renderTrace','1'],['water-check','1']]);
 }catch{return false;}
}
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const categories=event=>typeof event.cat==='string'?event.cat.split(',').map(value=>value.trim()):[];
export const OFFSCREEN_PASS_MARKER_PREFIX='belle-offscreen-pass-v1:';
const offscreenCoverageFields=['handoffReady','wrappersInstalled','animationRegistered','bindingStable','callbackAssociationComplete',
 'metadataComplete','recordsComplete','ownerClassificationComplete','marksComplete','complete'];
const zeroOffscreenCounters=['callbacksDropped','passesDropped','drawsDropped','programsDropped','keysTruncated','missingProgramStates',
 'unclassifiedOffscreenPasses','unassociatedPasses','metadataFailures','observerErrors','contextLosses','contextRestores','markersDropped','errorsDropped','marksFailed','contextEventsDropped','bindingChanges'];

/** Validate only declared observer coverage; missing data never becomes a zero. */
export function validateOffscreenPassEvidence(envelope,pageEvidence){
 const value=envelope?.evidence,errors=[],check=(ok,message)=>{if(!ok)errors.push(message);};
 check(isOffscreenTraceUrl(envelope?.url)&&envelope.url===pageEvidence?.url,'Offscreen snapshot must retain the actual diagnostic URL');
 check(value?.version===1&&value.diagnosticOnly===true&&value.releaseAcceptance===false,'Offscreen observer identity missing');
 check(value?.url===envelope?.url&&JSON.stringify(value?.viewport)===JSON.stringify([1440,900,1]),'Offscreen actual page/viewport mismatch');
 check(value?.marks?.enabled===true&&value.marks.prefix===OFFSCREEN_PASS_MARKER_PREFIX,'Offscreen native ownership marks were not enabled');
 check(value?.started===true&&value.stopped===true&&value.recording===false&&value.stopReason==='trusted-W-keyup','Offscreen capture did not stop on trusted W-keyup');
 check(value?.handoff?.received===true&&value.handoff.valid===true&&value.handoff.count===1,'Original renderer/scene handoff incomplete or ambiguous');
 for(const field of offscreenCoverageFields)check(value?.coverage?.[field]===true,'Offscreen coverage incomplete: '+field);
 for(const field of zeroOffscreenCounters)check(value?.counters?.[field]===0,'Offscreen observer loss/error counter is not zero: '+field);
 check(Array.isArray(value?.errors)&&value.errors.length===0,'Offscreen observer reported errors');
 const markers=Array.isArray(value?.markers)?value.markers:[];
 const ordered=['profile-start-click','first-w-keydown','w-keyup'].map(label=>{
  const matches=markers.filter(marker=>marker.label===label);
  check(matches.length===1&&matches[0].trusted===true&&finite(matches[0].atMs),'Missing or untrusted offscreen boundary: '+label);
  return matches[0];
 });
 check(markers.length===3,'Unexpected offscreen boundary markers');
 check(ordered.every(Boolean)&&ordered[0].atMs<=ordered[1].atMs&&ordered[1].atMs<ordered[2].atMs,'Offscreen trusted boundary order is invalid');
 check(finite(value?.startedAtMs)&&finite(value?.stopAtMs)&&value.startedAtMs===ordered[0]?.atMs&&value.stopAtMs>=ordered[2]?.atMs,'Offscreen recording bounds disagree with its trusted events');
 const callbacks=Array.isArray(value?.callbacks)?value.callbacks:[],passes=Array.isArray(value?.passes)?value.passes:[];
 const offscreen=passes.filter(pass=>pass.offscreen===true),main=passes.filter(pass=>pass.offscreen===false),ids=new Set();
 check(callbacks.length>0&&value?.counters?.callbacksObserved===callbacks.length,'Offscreen callback coverage is missing or incomplete');
 check(offscreen.length>0&&value?.counters?.offscreenPasses===offscreen.length&&value?.counters?.mainPasses===main.length&&offscreen.length+main.length===passes.length,'Observed main/offscreen pass counts disagree');
 const callbackIds=new Set(callbacks.map(callback=>callback.id));
 check(callbackIds.size===callbacks.length,'Duplicate callback association IDs');
 const callbackById=new Map(callbacks.map(callback=>[callback.id,callback]));
 check(Number.isSafeInteger(value?.startedGeneration)&&value.startedGeneration>=0&&value.contextGeneration===value.startedGeneration,'Offscreen context generation changed during capture');
 check(callbacks.every(row=>Number.isSafeInteger(row.id)&&row.id>0&&finite(row.rafTimestampMs)&&finite(row.startMs)&&finite(row.endMs)&&
  row.startMs>=value.startedAtMs&&row.endMs>=row.startMs&&row.endMs<=value.stopAtMs&&row.completed===true&&row.interrupted===null&&
  row.contextGeneration===value.contextGeneration&&row.endContextGeneration===value.contextGeneration),'Incomplete or changed-generation callback records');
 const limits=value?.limits??{};
 for(const [field,ceiling] of Object.entries({passes:24000,callbacks:12000,drawsPerPass:512,draws:131072,programs:2048,keyCodeUnits:8192}))
  check(Number.isSafeInteger(limits[field])&&limits[field]>0&&limits[field]<=ceiling,'Missing or expanded offscreen bound: '+field);
 check(callbacks.length<=limits.callbacks&&passes.length<=limits.passes&&Array.isArray(value?.programs)&&value.programs.length<=limits.programs,'Offscreen records exceed their declared bounds');
 const programs=Array.isArray(value?.programs)?value.programs:[],programByRef=new Map(programs.map(program=>[program.ref,program]));
 check(programByRef.size===programs.length&&programs.every(program=>Number.isSafeInteger(program.ref)&&program.ref>0&&
  Number.isSafeInteger(program.programId)&&program.programId>=0&&program.contextGeneration===value.contextGeneration&&
  typeof program.cacheKey==='string'&&program.cacheKey.length===program.cacheKeyLength&&program.cacheKeyLength<=limits.keyCodeUnits&&program.truncated===false),'Incomplete, truncated or changed-generation cached program dictionary');
 const passById=new Map(passes.map(pass=>[pass.id,pass])),bad={identity:0,lifetime:0,association:0,owner:0,marks:0};
 for(const pass of passes){
  if(!Number.isSafeInteger(pass.id)||pass.id<1||ids.has(pass.id))bad.identity++;ids.add(pass.id);
  if(!finite(pass.startMs)||!finite(pass.endMs)||pass.endMs<pass.startMs||pass.startMs<value?.startedAtMs||pass.endMs>value?.stopAtMs||pass.completed!==true||pass.interrupted!==null||pass.contextGeneration!==value?.contextGeneration)bad.lifetime++;
  const callback=callbackById.get(pass.callbackId);
  if(!callback||pass.rafTimestampMs!==callback.rafTimestampMs||pass.startMs<callback.startMs||pass.endMs>callback.endMs)bad.association++;
  const parent=passById.get(pass.parentPassId);
  if(pass.parentPassId!==null&&(!parent||parent.id>=pass.id||parent.startMs>pass.startMs||parent.endMs<pass.endMs))bad.association++;
  if(pass.offscreen){
   if(pass.owner?.classified!==true||typeof pass.owner.label!=='string'||!pass.owner.label||!pass.owner.evidence||!pass.target)bad.owner++;
   if(typeof pass.startMark!=='string'||!pass.startMark.startsWith(OFFSCREEN_PASS_MARKER_PREFIX+pass.id+':start:')||typeof pass.endMark!=='string'||!pass.endMark.startsWith(OFFSCREEN_PASS_MARKER_PREFIX+pass.id+':end:'))bad.marks++;
   if(!Array.isArray(pass.draws)||pass.draws.length>limits.drawsPerPass||pass.directCalls!==pass.draws.length)bad.identity++;
   else for(const [index,draw] of pass.draws.entries()){
    if(draw.index!==index+1||!programByRef.has(draw.programRef))bad.identity++;
    if(!finite(draw.startMs)||!finite(draw.endMs)||draw.startMs<pass.startMs||draw.endMs>pass.endMs||draw.endMs<draw.startMs||draw.completed!==true||draw.interrupted!==null)bad.lifetime++;
   }
  }
 }
 for(const [key,count] of Object.entries(bad))check(count===0,'Invalid offscreen pass '+key+' records: '+count);
 check(value?.counters?.marksEmitted===offscreen.length*2,'Offscreen mark count does not cover every retained pass');
 const draws=offscreen.reduce((sum,pass)=>sum+(Array.isArray(pass.draws)?pass.draws.length:0),0);
 check(draws<=limits.draws&&draws===value?.counters?.offscreenDirectDraws,'Offscreen direct-draw coverage disagrees with retained records');
 const mainAssociations=value?.mainAssociations;
 check(mainAssociations?.enabled===true&&Array.isArray(mainAssociations.rows)&&Number.isSafeInteger(mainAssociations.limits?.rows)&&mainAssociations.limits.rows>0&&mainAssociations.limits.rows<=2048&&
  mainAssociations.limits?.checksPerPass===64&&mainAssociations.rows.length<=mainAssociations.limits.rows,'Bounded main-pass association configuration missing or expanded');
 for(const key of ['checks','skippedCalls','droppedRows','missingProgramStates','metadataFailures','layoutTruncations','programsDropped','keysTruncated'])check(Number.isSafeInteger(mainAssociations?.[key])&&mainAssociations[key]>=0,'Missing main association sampling counter: '+key);
 check(Array.isArray(mainAssociations?.programs)&&mainAssociations.programs.length<=mainAssociations.limits?.rows,'Main sampled program dictionary missing or exceeds its independent bound');
 check(limits.mainAssociationRows===mainAssociations?.limits?.rows&&limits.mainChecksPerPass===mainAssociations?.limits?.checksPerPass,'Main association bounds disagree');
 check(main.every(pass=>Number.isSafeInteger(pass.mainAssociationWindow?.start)&&pass.mainAssociationWindow.start>=0&&pass.mainAssociationWindow.limit===64&&
  Number.isSafeInteger(pass.mainAssociationWindow.checks)&&pass.mainAssociationWindow.checks>=0&&pass.mainAssociationWindow.checks<=64&&
  Number.isSafeInteger(pass.mainAssociationWindow.totalDirectCalls)&&pass.mainAssociationWindow.totalDirectCalls>=pass.mainAssociationWindow.checks),'Missing or expanded rotating main association window');
 return {errors,passes:offscreen,counts:{callbacks:callbacks.length,mainPasses:main.length,offscreenPasses:offscreen.length},limits:value?.limits??null,
  mainAssociations:mainAssociations?{enabled:mainAssociations.enabled,limits:mainAssociations.limits,rows:mainAssociations.rows?.length??null,checks:mainAssociations.checks,
   skippedCalls:mainAssociations.skippedCalls,droppedRows:mainAssociations.droppedRows,missingProgramStates:mainAssociations.missingProgramStates,
   metadataFailures:mainAssociations.metadataFailures,layoutTruncations:mainAssociations.layoutTruncations,
   programs:mainAssociations.programs?.length??null,programsDropped:mainAssociations.programsDropped,keysTruncated:mainAssociations.keysTruncated,
   limitation:'Bounded capture-first-observed samples only; skipped or unavailable main associations remain explicit and do not certify complete main coverage or native first use.'}:null};
}

// The historical accumulator is reproduced for this new strict full-scene URL.
// Its clock mapping, signed deltas and coverage checks are unchanged; tests
// compare valid legacy/current fixtures and reject the same malformed captures.
export function createOffscreenTraceAccumulator(cpu,pageEvidence,offscreenEvidence){
 const processes=[],threads=[],markerEvents=[],longEvents=[],observedCategories=Object.create(null);
 const passMarks=new Map();let droppedPassMarkNames=0;
 let count=0,summary,start,down,end;
 const index=event=>{
  count++;
  if(event.ph==='M'&&event.name==='process_name')processes.push({pid:event.pid,name:event.args?.name});
  if(event.ph==='M'&&event.name==='thread_name')threads.push({pid:event.pid,tid:event.tid,name:event.args?.name});
  for(const category of categories(event))observedCategories[category]=(observedCategories[category]??0)+1;
  if(typeof event.name==='string'&&event.name.startsWith(MARKER_PREFIX))markerEvents.push(event);
  if(typeof event.name==='string'&&event.name.startsWith(OFFSCREEN_PASS_MARKER_PREFIX)&&categories(event).includes('blink.user_timing')&&finite(event.pid)&&finite(event.tid)&&finite(event.ts)){
   let matches=passMarks.get(event.name);
   if(!matches){if(passMarks.size>=48_000){droppedPassMarkNames++;return;}matches=new Map();passMarks.set(event.name,matches);}
   const key=[event.pid,event.tid,event.ts].join(':');if(matches.size<2||matches.has(key))matches.set(key,{pid:event.pid,tid:event.tid,ts:event.ts});
  }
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
  if(!isOffscreenTraceUrl(pageEvidence?.url)||pageEvidence?.droppedMarkers||pageEvidence?.errors?.length)errors.push('Invalid game target or page observer evidence');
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
  const inspected=validateOffscreenPassEvidence(offscreenEvidence,pageEvidence),mapping=summary.clockMapping.pageToTraceOffsetUs;
  errors.push(...inspected.errors);
  const joined={prefix:OFFSCREEN_PASS_MARKER_PREFIX,...inspected.counts,limits:inspected.limits,mainAssociations:inspected.mainAssociations,matchedPasses:0,missingPasses:0,ambiguousPasses:0,wrongRendererPasses:0,
   clockMismatchPasses:0,maximumClockErrorUs:0,droppedPassMarkNames,unmatchedExamples:[],slowestPasses:[],
   limitation:'Matched User Timing marks identify submission owners on the actual game renderer. Raw pass rows and trace retain every association; backend-task overlap does not establish GPU causation.'};
  const expectedNames=new Set();
  for(const pass of inspected.passes){
   expectedNames.add(pass.startMark);expectedNames.add(pass.endMark);
   const first=[...(passMarks.get(pass.startMark)?.values()??[])],last=[...(passMarks.get(pass.endMark)?.values()??[])];
   let reason;
   if(!first.length||!last.length){joined.missingPasses++;reason='missing';}
   else if(first.length!==1||last.length!==1){joined.ambiguousPasses++;reason='ambiguous';}
   else if([first[0],last[0]].some(mark=>mark.pid!==summary.gameRendererPid||mark.tid!==summary.gameRendererTid)){joined.wrongRendererPasses++;reason='wrong-renderer';}
   else{
    const delta=Math.max(Math.abs(first[0].ts-(mapping+pass.startMs*1000)),Math.abs(last[0].ts-(mapping+pass.endMs*1000)));
    joined.maximumClockErrorUs=Math.max(joined.maximumClockErrorUs,delta);
    if(!finite(mapping)||!finite(delta)||delta>1000||last[0].ts<first[0].ts){joined.clockMismatchPasses++;reason='clock';}
    else{
     joined.matchedPasses++;
     joined.slowestPasses.push({id:pass.id,callbackId:pass.callbackId,owner:pass.owner.label,startPageMs:pass.startMs,endPageMs:pass.endMs,
      startTraceUs:first[0].ts,endTraceUs:last[0].ts,cpuSubmissionMs:pass.endMs-pass.startMs});
     joined.slowestPasses.sort((a,b)=>b.cpuSubmissionMs-a.cpuSubmissionMs);if(joined.slowestPasses.length>40)joined.slowestPasses.pop();
    }
   }
   if(reason&&joined.unmatchedExamples.length<20)joined.unmatchedExamples.push({id:pass.id,owner:pass.owner?.label??null,reason});
  }
  joined.unexpectedNativeMarkNames=[...passMarks.keys()].filter(name=>!expectedNames.has(name)).length;
  if(droppedPassMarkNames||joined.unexpectedNativeMarkNames||joined.matchedPasses!==inspected.passes.length)errors.push('Offscreen pass/native User Timing coverage is incomplete');
  summary.offscreenTimeline=joined;
  return summary;
 };
 return {index,beginCoverage,observe,finish};
}

export function offscreenTraceSummary(trace,cpu,pageEvidence,offscreenEvidence){
 const events=Array.isArray(trace)?trace:Array.isArray(trace?.traceEvents)?trace.traceEvents:[],accumulator=createOffscreenTraceAccumulator(cpu,pageEvidence,offscreenEvidence);
 for(const event of events)accumulator.index(event);accumulator.beginCoverage();
 for(const event of events)accumulator.observe(event);return accumulator.finish();
}
export async function summarizeOffscreenTraceFile(file,cpu,pageEvidence,offscreenEvidence){
 const accumulator=createOffscreenTraceAccumulator(cpu,pageEvidence,offscreenEvidence),first=await scanTraceFile(file,accumulator.index);
 accumulator.beginCoverage();const second=await scanTraceFile(file,accumulator.observe);
 if(first.sha256!==second.sha256||first.bytes!==second.bytes||first.events!==second.events){
  const error=Error('Raw trace changed between validation passes');
  error.traceReceipt={...second,unchangedBetweenPasses:false,firstPass:first};throw error;
 }
 return {summary:accumulator.finish(),receipt:{...first,passes:2,unchangedBetweenPasses:true}};
}
const settingsMatch=settings=>settings?.quality==='high'&&settings.effectiveQuality==='high'&&settings.cap===60&&settings.pixelRatio===1&&
 settings.adaptiveScale===1&&settings.vehicle==='onewheel'&&settings.diagnosticReduction===false&&settings.world?.performanceDiagnostic===false;
export function offscreenTraceVerdict({source,report,traceComplete,traceValidation,summary,pageEvidence,profileAtKeyup,navigations=[],receipts=[],errors=[]}){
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
 check(isOffscreenTraceUrl(pageEvidence?.url)&&JSON.stringify(pageEvidence?.viewport)===JSON.stringify({width:1440,height:900,dpr:1}),'Observed original page or viewport mismatch');
 check(navigations.length===1&&isOriginalFullTraceUrl(navigations[0].requestedUrl)&&isOffscreenTraceUrl(navigations[0].url)&&
  navigations[0].url===offscreenTraceUrl(navigations[0].requestedUrl)&&navigations[0].url===pageEvidence?.url,'Actual diagnostic navigation or declared added query flags mismatch');
 check(Array.isArray(report?.errors)&&report.errors.length===0&&Array.isArray(report?.failedRequests)&&report.failedRequests.length===0,'Original application or request errors remain');
 check(report?.input?.keydowns>=1&&report.input.keyups>=1&&!report.input.heartbeatError,'Original trusted input receipts incomplete');
 check(Number.isSafeInteger(profile?.frames)&&profile.frames>=8&&profile.sampledFrames===profile.frames&&profile.droppedFrameSamples===0&&profile.invalidMetricSamples===0,'Original frame samples incomplete');
 check(finite(profile?.movingSeconds)&&profile.movingSeconds>=5&&finite(profile?.distanceMetres)&&profile.distanceMetres>=3,'Original movement observations incomplete');
 check(profile?.visibilityInterruptions===0&&profile?.hiddenSeconds===0,'Visibility interrupted the observed ride');
 try{assert.deepEqual(profileAtKeyup,profile);}catch{check(false,'Trusted-keyup profile differs from the original driver report');}
 const validReceipt=row=>{
  try{
   const url=new URL(row.url),page=new URL(pageEvidence.url),file=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).slice(1);
   return url.origin===page.origin&&file===row.file&&(file!=='index.html'||row.url===pageEvidence.url)&&row.receivedBy==='browser-response-body'&&
    source?.files?.some(expected=>expected.file===row.file&&expected.bytes===row.bytes&&expected.sha256===row.sha256);
  }catch{return false;}
 };
 check(receipts.length>1&&receipts.every(validReceipt)&&receipts.some(row=>row.file==='index.html')&&receipts.some(row=>/^assets\/main[^/]*\.js$/.test(row.file)),'Browser-consumed HTML/application hashes missing or mismatched');
 return {diagnosticOnly:true,releaseAcceptance:false,collectionComplete:reasons.length===0,errors:reasons,
  originalHarnessPassed:report?.passed??null,originalBaselinePassed:report?.baselinePassed??null,originalFrameQualityAccepted:report?.frameQualityAccepted??null,
  originalP95Ms:profile?.metrics?.frameMs?.p95??null,originalMaximumMs:profile?.metrics?.frameMs?.max??null,originalIntervalsOver250ms:profile?.over250ms??null,
  originalActiveSeconds:profile?.activeSeconds??null,originalExcludedSeconds:profile?.excludedSeconds??null,originalInvalidSamples:profile?.invalidSamples??null,
  nativeCapture:summary?.nativeRide??null,limitations:[...OFFSCREEN_TRACE_LIMITATIONS]};
}
