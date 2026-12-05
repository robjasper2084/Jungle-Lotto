/** Supplemental observation only. Collection completeness is never acceptance. */
import {scanTraceFile} from './sustained-trace-stream.mjs';
import {parseRideProfileBuildMarker} from '../src/belle/rideProfileBuild.ts';

export const WILDLIFE_TRACE_PREFIX='belle-wildlife-render:';
export const WILDLIFE_TRACE_CATEGORIES=['toplevel','devtools.timeline','disabled-by-default-devtools.timeline',
 'blink.user_timing','v8','disabled-by-default-v8.gc','renderer.scheduler','gpu','viz','cc','disabled-by-default-gpu.service'];
// Gzip preserves the exported bytes, but cannot recover events lost while
// recording. Native run 47396545914 filled the 128 MiB recording buffer and
// reported 10,784 discarded chunks. At the observed 4 KiB mean written chunk
// size, this suggests about 170.125 MiB attempted, rather than a full recording.
// Reserve a bounded 256 MiB for the same categories and full 90-second input;
// transport, decoded-size, deadline and no-data-loss checks remain unchanged.
export const WILDLIFE_TRACE_LIMITS=Object.freeze({durationMs:90000,bufferKb:262144,maxBytes:384*1024*1024,maxDecodedBytes:1024*1024*1024,flushMs:60000,readMs:60000});
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const categories=event=>typeof event.cat==='string'?event.cat.split(',').map(x=>x.trim()):[];

/** Use the game's actual parser, then bind every required manual field to the
 * checkout/index this diagnostic has independently verified. */
export function validateWildlifeManualMarker(value,source){
 const marker=parseRideProfileBuildMarker(value);
 if(!marker||marker.version!==1||marker.repository!=='robjasper2084/Jungle-Lotto'||
  marker.commit!==source?.commit||marker.buildId!=='wildlife-native-'+source?.commit||
  !/^[0-9a-f]{64}$/.test(marker.indexSha256??'')||marker.indexSha256!==source?.indexSha256||marker.profileQuery!=='manual')return null;
 return marker;
}
export function wildlifeManualProfileBuildMatches(build,source){
 if(build?.status!=='available'||build.source!=='same-origin build marker')return false;
 const actual=validateWildlifeManualMarker(build.marker,source),expected=validateWildlifeManualMarker(source?.manualBuild,source);
 return !!actual&&!!expected&&Object.keys(actual).length===Object.keys(expected).length&&Object.entries(expected).every(([key,value])=>actual[key]===value);
}

/** This init script observes actual UI events. It supplies no simulation input. */
export function installWildlifeTraceMarkers({prefix}){
 if(location.hostname!=='127.0.0.1'||new URLSearchParams(location.search).get('profile')!=='manual')return;
 let started=false,finished=false,down=false,droppedMarkers=0;
 const markers=[],errors=[],input={wDown:0,wUp:0,untrustedMovement:0,windowBlurs:0,hiddenTransitions:0};
 const mark=label=>{
  try{if(markers.length>=32){droppedMarkers++;return;}const name=prefix+label;performance.mark(name);
   markers.push({label,atMs:performance.getEntriesByName(name,'mark').at(-1).startTime});
  }catch(error){errors.push(String(error));}
 };
 document.addEventListener('click',event=>{
  if(event.isTrusted&&!started&&event.target?.closest?.('#ride-profile button')?.textContent?.startsWith('Start')){started=true;mark('profile-start-click');}
 },true);
 window.addEventListener('keydown',event=>{
  if(!started||finished||event.code!=='KeyW')return;
  if(!event.isTrusted){input.untrustedMovement++;return;}input.wDown++;
  if(!down){down=true;mark('first-w-keydown');}
 },true);
 window.addEventListener('keyup',event=>{
  if(!started||finished||event.code!=='KeyW')return;
  if(!event.isTrusted){input.untrustedMovement++;return;}input.wUp++;mark('w-keyup');finished=true;
 },true);
 window.addEventListener('blur',event=>{if(down&&!finished&&event.target===window)input.windowBlurs++;},true);
 document.addEventListener('visibilitychange',()=>{if(down&&!finished&&document.hidden)input.hiddenTransitions++;});
 Object.defineProperty(window,'__belleWildlifeTrace',{value:()=>({url:location.href,timeOriginMs:performance.timeOrigin,
  viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},markers:markers.map(x=>({...x})),errors:[...errors],
  input:{...input},droppedMarkers,visible:document.visibilityState==='visible',focused:document.hasFocus()})});
}

export function createWildlifeTraceAccumulator(pageEvidence,cpu){
 const processes=[],threads=[],markers=[],longEvents=[],observedCategories={};
 let events=0,summary,down,end;
 const index=event=>{
  events++;
  if(event.ph==='M'&&event.name==='process_name')processes.push({pid:event.pid,name:event.args?.name});
  if(event.ph==='M'&&event.name==='thread_name')threads.push({pid:event.pid,tid:event.tid,name:event.args?.name});
  if(typeof event.name==='string'&&event.name.startsWith(WILDLIFE_TRACE_PREFIX))markers.push(event);
  for(const category of categories(event))observedCategories[category]=(observedCategories[category]??0)+1;
 };
 const begin=()=>{
  const errors=[],mapped=[];
  for(const label of ['profile-start-click','first-w-keydown','w-keyup']){
   const page=(pageEvidence?.markers??[]).filter(x=>x.label===label);
   const native=[...new Map(markers.filter(x=>x.name===WILDLIFE_TRACE_PREFIX+label&&categories(x).includes('blink.user_timing')&&finite(x.ts)&&finite(x.pid)&&finite(x.tid))
    .map(x=>[[x.pid,x.tid,x.ts].join(':'),x])).values()];
   if(page.length!==1||!finite(page[0]?.atMs)||native.length!==1){errors.push('Missing or ambiguous native marker: '+label);continue;}
   mapped.push({label,pageMs:page[0].atMs,traceUs:native[0].ts,pid:native[0].pid,tid:native[0].tid,offsetUs:native[0].ts-page[0].atMs*1000});
  }
  const start=mapped.find(x=>x.label==='profile-start-click');down=mapped.find(x=>x.label==='first-w-keydown');end=mapped.find(x=>x.label==='w-keyup');
  const offsets=mapped.map(x=>x.offsetUs),spreadUs=offsets.length?Math.max(...offsets)-Math.min(...offsets):null;
  if(mapped.length!==3||new Set(mapped.map(x=>x.pid+':'+x.tid)).size!==1||spreadUs>1000)errors.push('Page and native trace clocks do not map uniquely');
  if(!start||!down||!end||!(start.traceUs<=down.traceUs&&down.traceUs<end.traceUs))errors.push('Native input marker order is invalid');
  const nativeRide=down&&end?{startTraceUs:down.traceUs,endTraceUs:end.traceUs,durationMs:(end.traceUs-down.traceUs)/1000,
   startPageMs:down.pageMs,endPageMs:end.pageMs,basis:'Actual trusted W-keydown to W-keyup'}:null;
  const activity=rows=>({pids:rows.map(x=>x.pid),events:0,durationEvents:0,firstEventUs:null,lastEventUs:null,maximumTaskDurationUs:0});
  summary={diagnosticOnly:true,releaseAcceptance:false,errors,events,processes,threads,observedCategories,mappedMarkers:mapped,clockOffsetSpreadUs:spreadUs,nativeRide,
   gameRendererPid:down?.pid??null,gameRendererTid:down?.tid??null,
   activity:{renderer:activity(processes.filter(x=>x.pid===down?.pid)),browser:activity(processes.filter(x=>/browser/i.test(x.name??''))),gpu:activity(processes.filter(x=>/gpu/i.test(x.name??'')))},
   rendererTimelineEvents:0,longEvents,cpuCoverage:null,
   caveat:'CPU samples and native browser/GPU-process tasks include instrumentation overhead. GPU-process CPU tasks are not GPU execution or presentation timings. Missing process activity is not zero cost.'};
  if(!processes.some(x=>x.pid===down?.pid&&/renderer/i.test(x.name??'')))errors.push('Actual game renderer process is absent from trace metadata');
  if(pageEvidence?.droppedMarkers||pageEvidence?.errors?.length)errors.push('Page marker observation incomplete');
 };
 const observe=event=>{
  if(!summary)throw Error('Trace metadata must be indexed first');
  if(!down||!end||!finite(event.ts)||event.ts<down.traceUs||event.ts>=end.traceUs||event.ph==='M')return;
  const duration=event.ph==='X'&&finite(event.dur)&&event.dur>0;
  for(const row of Object.values(summary.activity))if(row.pids.includes(event.pid)){
   row.events++;if(duration){row.durationEvents++;row.maximumTaskDurationUs=Math.max(row.maximumTaskDurationUs,event.dur);}
   row.firstEventUs=row.firstEventUs===null?event.ts:Math.min(row.firstEventUs,event.ts);
   row.lastEventUs=row.lastEventUs===null?event.ts:Math.max(row.lastEventUs,event.ts);
  }
  if(event.pid===summary.gameRendererPid&&event.tid===summary.gameRendererTid&&duration&&categories(event).some(x=>x==='devtools.timeline'||x==='disabled-by-default-devtools.timeline'))summary.rendererTimelineEvents++;
  if(duration&&event.dur>=50000){longEvents.push({name:event.name,cat:event.cat,pid:event.pid,tid:event.tid,ts:event.ts,dur:event.dur});longEvents.sort((a,b)=>b.dur-a.dur);if(longEvents.length>100)longEvents.pop();}
 };
 const finish=()=>{
  if(!summary)throw Error('Trace metadata must be indexed first');
  if(!summary.rendererTimelineEvents)summary.errors.push('No game renderer timeline tasks during trusted input');
  const good=Array.isArray(cpu?.nodes)&&cpu.nodes.length&&Array.isArray(cpu?.samples)&&cpu.samples.length&&Array.isArray(cpu?.timeDeltas)&&cpu.samples.length===cpu.timeDeltas.length&&finite(cpu.startTime)&&finite(cpu.endTime);
  if(!good)summary.errors.push('Missing or malformed CPU profile');
  else{
   const ids=new Set(cpu.nodes.map(x=>x.id)),coverage={samples:cpu.samples.length,rideSamples:0,negativeDeltas:0,malformedDeltas:0,unknownNodes:0,firstSampleUs:null,lastSampleUs:null,maximumRawRideDeltaUs:null};
   let time=cpu.startTime;
   for(let i=0;i<cpu.samples.length;i++){
    const delta=cpu.timeDeltas[i];if(!finite(delta)){coverage.malformedDeltas++;time=NaN;}else{time+=delta;if(delta<0)coverage.negativeDeltas++;}
    if(!ids.has(cpu.samples[i]))coverage.unknownNodes++;
    if(i===0)coverage.firstSampleUs=finite(time)?time:null;coverage.lastSampleUs=finite(time)?time:null;
    if(down&&end&&finite(time)&&time>=down.traceUs&&time<=end.traceUs){coverage.rideSamples++;coverage.maximumRawRideDeltaUs=coverage.maximumRawRideDeltaUs===null?delta:Math.max(coverage.maximumRawRideDeltaUs,delta);}
   }
   summary.cpuCoverage=coverage;
   if(coverage.malformedDeltas||coverage.unknownNodes||!coverage.rideSamples||!down||!end||cpu.startTime>down.traceUs||cpu.endTime<end.traceUs||coverage.firstSampleUs>down.traceUs||coverage.lastSampleUs<end.traceUs)summary.errors.push('CPU call-stack samples do not cover the trusted input window');
  }
  return summary;
 };
 return {index,begin,observe,finish};
}

export async function summarizeWildlifeTrace(file,pageEvidence,cpu){
 const accumulator=createWildlifeTraceAccumulator(pageEvidence,cpu);
 const first=await scanTraceFile(file,accumulator.index);accumulator.begin();
 const second=await scanTraceFile(file,accumulator.observe);
 if(first.sha256!==second.sha256||first.bytes!==second.bytes||first.events!==second.events)throw Error('Raw native trace changed while being analyzed');
 return {receipt:{...first,passes:2,unchangedBetweenPasses:true},summary:accumulator.finish()};
}

export function wildlifeSharedValidationComplete(value){
 const count=x=>Number.isSafeInteger(x)&&x>=0;
 const span=x=>!!x&&count(x.calls)&&finite(x.wallMs)&&x.wallMs>=0&&finite(x.maxWallMs)&&x.maxWallMs>=0&&
  x.maxWallMs<=x.wallMs&&x.invalidDurations===0&&count(x.throws)&&x.throws<=x.calls;
 const phase=x=>!!x&&['attempts','directThrows','validationPasses','validationFailures','validationPassedWithoutSecondRange',
  'pairedRanges','equalRanges','differentRanges','invalidFirstRanges','invalidSecondRanges'].every(k=>count(x[k]))&&
  ['validation','firstRange','secondRange'].every(k=>span(x[k]))&&x.ambiguousRangeAttempts===0&&x.interruptedAttempts===0&&
  x.validation.calls===x.attempts&&x.validationPasses+x.validationFailures===x.attempts&&x.directThrows<=x.attempts&&
  x.validationPassedWithoutSecondRange<=x.validationPasses&&x.firstRange.calls<=x.attempts&&x.secondRange.calls<=x.attempts&&
  x.pairedRanges===x.equalRanges+x.differentRanges&&x.pairedRanges<=Math.min(x.firstRange.calls,x.secondRange.calls)&&
  x.invalidFirstRanges<=x.firstRange.calls&&x.invalidSecondRanges<=x.secondRange.calls&&
  !!x.failureReasons&&Object.values(x.failureReasons).every(count)&&Object.values(x.failureReasons).reduce((sum,n)=>sum+n,0)===x.validationFailures;
 if(!value||value.version!==1||value.diagnosticOnly!==true||value.captureStarted!==true||value.running!==false||value.complete!==true||
  !['observerErrors','invalidObservations','droppedAttempts','lateCompletions'].every(k=>value[k]===0)||
  !count(value.entryLimit)||value.entryLimit>4096||value.pendingLimit!==32||!count(value.uniqueEntries)||!count(value.truncatedEntries)||
  !Array.isArray(value.entries)||value.entries.length>value.entryLimit||value.uniqueEntries!==value.entries.length+value.truncatedEntries||
  !phase(value.color)||!phase(value.shadow)||value.color.attempts+value.shadow.attempts===0)return false;
 const ids=new Set();
 return value.entries.every(row=>count(row.entryId)&&row.entryId>0&&row.entryId<=value.uniqueEntries&&!ids.has(row.entryId)&&
  (ids.add(row.entryId),phase(row.color)&&phase(row.shadow)));
}

export function wildlifeDiagnosticCollection(report){
 const profile=report.profile,quality=value=>value?.quality==='high'&&value?.effectiveQuality==='high'&&value?.cap===60&&value?.pixelRatio===1&&value?.adaptiveScale===1&&value?.diagnosticReduction===false&&value?.world?.performanceDiagnostic===false;
 const checks={source:report.sourceVerified===true,browserSource:report.browserSourceVerified===true,
  primaryFailurePreserved:report.primary?.passed===false&&report.primary?.unchanged===true,
  manualBuildAtStart:wildlifeManualProfileBuildMatches(profile?.buildAtStart,report.source),
  manualBuildAtFinish:wildlifeManualProfileBuildMatches(profile?.build,report.source),
  nativeMetal:/Metal/i.test(report.renderer?.renderer??'')&&!/SwiftShader|llvmpipe|software/i.test(report.renderer?.renderer??''),
  native1440p:report.renderer?.width===2560&&report.renderer?.height===1440&&JSON.stringify(profile?.viewport)===JSON.stringify([2560,1440,1]),
  fullHigh:quality(profile?.settingsAtStart)&&quality(profile?.settings),
  manualReport:profile?.stopReason==='manual'&&profile?.activeSeconds>=89&&profile?.frames>=8&&profile?.frames===profile?.sampledFrames&&profile?.invalidSamples===0&&profile?.invalidMetricSamples===0,
  instrumentedReport:profile?.renderDiagnostics?.profiledCallbacks>0&&profile?.submissionDiagnostics?.profiledCallbacks>0&&profile?.loopDiagnostics?.status==='available',
  // Earlier frozen reports did not request this observer. New captures fail
  // closed if their requested validation attribution is absent or incomplete.
  ...(report.requestedObservers?.includes('shared-geometry-validation-v1')?
   {sharedGeometryValidation:wildlifeSharedValidationComplete(profile?.sharedGeometryValidation)}:{}),
  trustedForeground:report.pageEvidence?.input?.wDown>0&&report.pageEvidence?.input?.wUp===1&&report.pageEvidence?.input?.untrustedMovement===0&&report.pageEvidence?.input?.windowBlurs===0&&report.pageEvidence?.input?.hiddenTransitions===0,
  ninetySeconds:report.trace?.summary?.nativeRide?.durationMs>=WILDLIFE_TRACE_LIMITS.durationMs,
  rawTrace:report.traceComplete?.dataLossOccurred===false&&report.traceComplete?.streamCompression==='gzip'&&
   report.traceTransfer?.complete===true&&report.traceTransfer?.decoded?.complete===true&&
   report.traceTransfer.decoded.bytes===report.trace?.receipt?.bytes&&report.traceTransfer.decoded.sha256===report.trace?.receipt?.sha256&&
   report.trace?.receipt?.completeDocument===true&&report.trace?.receipt?.unchangedBetweenPasses===true,
  traceCoverage:!!report.trace?.summary&&!report.trace.summary.errors.length,
  browserProcessActivity:report.trace?.summary?.activity?.browser?.events>0,
  gpuProcessActivity:report.trace?.summary?.activity?.gpu?.events>0,
  noErrors:report.errors.length===0};
 return {diagnosticOnly:true,releaseAcceptance:false,collectionComplete:Object.values(checks).every(Boolean),checks,
  missing:Object.entries(checks).filter(([,ok])=>!ok).map(([name])=>name),
  caveat:'Collection completeness is not a performance or visual pass. The independent primary 90-second frame gate and its original failure remain authoritative. Instrumented timings cannot qualify release performance.'};
}
