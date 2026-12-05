/** Evidence contract for the untouched Hydrofest preview harness. Diagnostic only. */
import assert from 'node:assert/strict';
import {scanTraceFile} from './sustained-trace-stream.mjs';

export const HARNESS_BLOB='19c638180f2e9159f44a8d0688bc4d7ad03d90c2';
export const MARKER_PREFIX='hydrofest-native-trace:';
const MEASUREMENT_SOURCE='()=>new Promise(resolve=>{requestAnimationFrame(start=>{const samples=[];let last=start;function tick(now){samples.push(now-last);last=now;if(now-start>=90000)resolve({samples,wallMs:now-start});else requestAnimationFrame(tick);}requestAnimationFrame(tick);});})';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const nativeId=value=>Number.isInteger(value)&&value>=0;
const categories=event=>typeof event.cat==='string'?event.cat.split(',').map(value=>value.trim()):[];

/** Match the exact callback without invoking it or trusting an overridden toString. */
export function isMeasurementCall(fn){
 return typeof fn==='function'&&Function.prototype.toString.call(fn)===MEASUREMENT_SOURCE;
}

/** Match every original interval to a separate passive RAF observer. No samples
 * are removed, rounded, interpolated or clamped. Repeated ambiguous sequences
 * cannot establish an absolute timestamp. KMP keeps long repeated runs bounded. */
export function alignFrameTimes(frames,timestamps){
 assert.ok(frames&&Array.isArray(frames.samples)&&frames.samples.length>0,'Missing original frame samples');
 assert.ok(finite(frames.wallMs)&&frames.wallMs>=90000,'Original frame window is shorter than 90 seconds or invalid');
 assert.ok(frames.samples.every(value=>finite(value)&&value>0),'Invalid original frame interval');
 assert.ok(Array.isArray(timestamps)&&timestamps.length>=frames.samples.length+1,'Passive RAF timestamps do not cover the original samples');
 for(let i=0;i<timestamps.length;i++)assert.ok(finite(timestamps[i])&&timestamps[i]>=0&&(i===0||timestamps[i]>timestamps[i-1]),'Passive RAF timestamps must be finite and strictly increasing');
 const samples=frames.samples,prefix=new Array(samples.length).fill(0);
 for(let i=1,j=0;i<samples.length;i++){
  while(j>0&&samples[i]!==samples[j])j=prefix[j-1];
  if(samples[i]===samples[j])j++;prefix[i]=j;
 }
 let matched=0,startIndex=null;
 for(let i=0;i<timestamps.length-1;i++){
  const interval=timestamps[i+1]-timestamps[i];
  while(matched>0&&interval!==samples[matched])matched=prefix[matched-1];
  if(interval===samples[matched])matched++;
  if(matched===samples.length){
   const candidate=i+1-samples.length;
   if(timestamps[i+1]-timestamps[candidate]===frames.wallMs){
    assert.equal(startIndex,null,'Ambiguous passive RAF alignment');startIndex=candidate;
   }
   matched=prefix[matched-1];
  }
 }
 assert.notEqual(startIndex,null,'Original frame intervals have no exact passive RAF alignment');
 const outliers=[];
 for(let index=0;index<samples.length;index++)if(samples[index]>250)outliers.push({index,durationMs:samples[index],startPageMs:timestamps[startIndex+index],endPageMs:timestamps[startIndex+index+1]});
 return {startIndex,endIndex:startIndex+samples.length,startPageMs:timestamps[startIndex],endPageMs:timestamps[startIndex+samples.length],wallMs:frames.wallMs,sampleCount:samples.length,outliers};
}

/** Preserve the first interval after the original last RAF, including a gap
 * that starts at that exact endpoint. This is separate from the original
 * measurement and never changes its samples or performance verdict. */
function postWindowFrames(alignment,timestamps){
 const startIndex=alignment.endIndex,endIndex=timestamps.length-1,samples=[],outliers=[];
 for(let passiveIndex=startIndex;passiveIndex<endIndex;passiveIndex++){
  const index=passiveIndex-startIndex,durationMs=timestamps[passiveIndex+1]-timestamps[passiveIndex];samples.push(durationMs);
  if(durationMs>250)outliers.push({index,passiveIndex,durationMs,startPageMs:timestamps[passiveIndex],endPageMs:timestamps[passiveIndex+1]});
 }
 return {startIndex,endIndex,startPageMs:timestamps[startIndex],endPageMs:timestamps[endIndex],wallMs:timestamps[endIndex]-timestamps[startIndex],sampleCount:samples.length,samples,outliers};
}

function gameUrl(value){
 try{const url=new URL(value);return url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/hydrofest-preview.html'&&url.searchParams.get('hydrofestDiagnostics')==='1'&&!url.username&&!url.password;}catch{return false;}
}

function cpuCoverage(cpu,alignment,errors,interval='original measured frame interval'){
 if(!cpu||!Array.isArray(cpu.nodes)||!cpu.nodes.length||!Array.isArray(cpu.samples)||!cpu.samples.length||!Array.isArray(cpu.timeDeltas)||cpu.samples.length!==cpu.timeDeltas.length||!finite(cpu.startTime)||!finite(cpu.endTime)||cpu.startTime<0||cpu.endTime<=cpu.startTime){
  errors.push('Missing or malformed raw CPU profile');return null;
 }
 const ids=new Set(cpu.nodes.map(node=>node?.id));
 if(ids.size!==cpu.nodes.length||!cpu.nodes.every(node=>nativeId(node?.id)))errors.push('CPU profile has duplicate or invalid node IDs');
 if(!cpu.nodes.every(node=>node&&(!Object.hasOwn(node,'children')||Array.isArray(node.children)&&new Set(node.children).size===node.children.length&&node.children.every(id=>nativeId(id)&&id!==node.id&&ids.has(id)))))errors.push('CPU call stacks contain invalid child node references');
 const coverage={samples:cpu.samples.length,firstSampleUs:null,lastSampleUs:null,minimumSampleUs:null,maximumSampleUs:null,
  measuredSamples:0,firstMeasuredSampleUs:null,lastMeasuredSampleUs:null,initialUnsampledUs:null,finalUnsampledUs:null,
  maximumRawDeltaEndingDuringFramesUs:null,negativeDeltas:0,minimumRawDeltaUs:null,unknownNodes:0,malformedDeltas:0,samplesOutsideProfileBounds:0,
  note:'Timestamps use the cumulative original signed timeDeltas. Sampling gaps and negative deltas are retained, without clamping or interpolation.'};
 let at=cpu.startTime;
 for(let i=0;i<cpu.samples.length;i++){
  const delta=cpu.timeDeltas[i];
  if(!finite(delta)){coverage.malformedDeltas++;at=NaN;}
  else{
   at+=delta;if(delta<0)coverage.negativeDeltas++;
   coverage.minimumRawDeltaUs=coverage.minimumRawDeltaUs===null?delta:Math.min(coverage.minimumRawDeltaUs,delta);
  }
  if(i===0)coverage.firstSampleUs=finite(at)?at:null;coverage.lastSampleUs=finite(at)?at:null;
  const known=nativeId(cpu.samples[i])&&ids.has(cpu.samples[i]);if(!known)coverage.unknownNodes++;
  if(finite(at)){
   coverage.minimumSampleUs=coverage.minimumSampleUs===null?at:Math.min(coverage.minimumSampleUs,at);
   coverage.maximumSampleUs=coverage.maximumSampleUs===null?at:Math.max(coverage.maximumSampleUs,at);
   if(at<cpu.startTime||at>cpu.endTime)coverage.samplesOutsideProfileBounds++;
  }
  if(known&&finite(at)&&alignment&&at>=alignment.startTraceUs&&at<=alignment.endTraceUs){
   coverage.measuredSamples++;
   coverage.firstMeasuredSampleUs=coverage.firstMeasuredSampleUs===null?at:Math.min(coverage.firstMeasuredSampleUs,at);
   coverage.lastMeasuredSampleUs=coverage.lastMeasuredSampleUs===null?at:Math.max(coverage.lastMeasuredSampleUs,at);
   coverage.maximumRawDeltaEndingDuringFramesUs=coverage.maximumRawDeltaEndingDuringFramesUs===null?delta:Math.max(coverage.maximumRawDeltaEndingDuringFramesUs,delta);
  }
 }
 if(coverage.unknownNodes||coverage.malformedDeltas)errors.push('CPU samples have unknown nodes or malformed time deltas');
 if(coverage.samplesOutsideProfileBounds)errors.push('CPU samples fall outside the original profile bounds');
 if(!alignment||cpu.startTime>alignment.startTraceUs||cpu.endTime<alignment.endTraceUs||!coverage.measuredSamples||coverage.minimumSampleUs===null||coverage.maximumSampleUs===null||coverage.minimumSampleUs>alignment.startTraceUs||coverage.maximumSampleUs<alignment.endTraceUs)errors.push('Actual CPU samples do not cover the '+interval);
 if(alignment&&coverage.firstMeasuredSampleUs!==null){coverage.initialUnsampledUs=coverage.firstMeasuredSampleUs-alignment.startTraceUs;coverage.finalUnsampledUs=alignment.endTraceUs-coverage.lastMeasuredSampleUs;}
 return coverage;
}

/** Fully hash and validate the unchanged raw file in two passes. Summaries are
 * secondary: nested, async and flow records remain intact in the source archive.
 * Semantic incompleteness is reported in summary.errors; invalid raw framing or
 * a file changed between passes throws with the full-file validation receipt. */
export async function summarizeHydroTrace(file,cpu,pageEvidence,frames,operations=[]){
 const errors=[],processMap=new Map(),threadMap=new Map(),markerEvents=[],observedCategories=Object.create(null),phaseCounts=Object.create(null),longEvents=[];
 let longEventCount=0;
 const first=await scanTraceFile(file,event=>{
  if(event.ph==='M'&&event.name==='process_name'&&nativeId(event.pid)&&typeof event.args?.name==='string')processMap.set(event.pid+':'+event.args.name,{pid:event.pid,name:event.args.name});
  if(event.ph==='M'&&event.name==='thread_name'&&nativeId(event.pid)&&nativeId(event.tid)&&typeof event.args?.name==='string')threadMap.set(event.pid+':'+event.tid+':'+event.args.name,{pid:event.pid,tid:event.tid,name:event.args.name});
  for(const category of categories(event))observedCategories[category]=(observedCategories[category]??0)+1;
  if(typeof event.ph==='string')phaseCounts[event.ph]=(phaseCounts[event.ph]??0)+1;
  if(typeof event.name==='string'&&event.name.startsWith(MARKER_PREFIX))markerEvents.push(event);
  if(event.ph==='X'&&finite(event.ts)&&finite(event.dur)&&event.dur>=50000){
   longEventCount++;longEvents.push({name:event.name,cat:event.cat,pid:event.pid,tid:event.tid,ts:event.ts,dur:event.dur});
   longEvents.sort((a,b)=>b.dur-a.dur);if(longEvents.length>100)longEvents.pop();
  }
 });
 let frameAlignment=null;
 try{frameAlignment=alignFrameTimes(frames,pageEvidence?.timestamps);}catch(error){errors.push(error.message);}
 if(!gameUrl(pageEvidence?.url)||!finite(pageEvidence?.timeOriginMs)||pageEvidence.timeOriginMs<=0||!Array.isArray(pageEvidence?.errors)||pageEvidence.errors.length||pageEvidence?.droppedFrames!==0)errors.push('Invalid page target, clock, or passive-observer evidence');
 const mapped=[],markerCache=new Map();
 const mapMarker=label=>{
  if(markerCache.has(label))return markerCache.get(label);
  const marks=(Array.isArray(pageEvidence?.markers)?pageEvidence.markers:[]).filter(mark=>mark?.label===label);
  const matches=markerEvents.filter(event=>event.name===MARKER_PREFIX+label&&['R','I','i'].includes(event.ph)&&categories(event).includes('blink.user_timing')&&finite(event.ts)&&event.ts>=0&&nativeId(event.pid)&&nativeId(event.tid));
  const unique=[...new Map(matches.map(event=>[[event.pid,event.tid,event.ts].join(':'),event])).values()];
  if(marks.length!==1||!finite(marks[0].atMs)||marks[0].atMs<0||unique.length!==1){errors.push('Missing or ambiguous clock marker: '+label);markerCache.set(label,null);return null;}
  const result={label,pageMs:marks[0].atMs,traceUs:unique[0].ts,pid:unique[0].pid,tid:unique[0].tid,offsetUs:unique[0].ts-marks[0].atMs*1000};
  if(Object.hasOwn(marks[0],'state'))result.state=structuredClone(marks[0].state);
  mapped.push(result);markerCache.set(label,result);return result;
 };
 const before=mapMarker('measurement-before'),after=mapMarker('measurement-after'),captureAfter=mapMarker('capture-after');
 const coreOffsets=mapped.map(mark=>mark.offsetUs),coreSpreadUs=coreOffsets.length?Math.max(...coreOffsets)-Math.min(...coreOffsets):null;
 const consistent=mapped.length===3&&new Set(mapped.map(mark=>mark.pid+':'+mark.tid)).size===1&&coreSpreadUs<=1000&&before.pageMs<after.pageMs&&after.pageMs<captureAfter.pageMs&&before.traceUs<after.traceUs&&after.traceUs<captureAfter.traceUs;
 if(!consistent)errors.push('Page-to-trace timestamp mapping is missing or inconsistent');
 const offset=consistent?coreOffsets.reduce((sum,value)=>sum+value,0)/coreOffsets.length:null;
 let postWindow=null,fullCapture=null;
 if(frameAlignment){
  postWindow=postWindowFrames(frameAlignment,pageEvidence.timestamps);
  fullCapture={startIndex:frameAlignment.startIndex,endIndex:postWindow.endIndex,startPageMs:frameAlignment.startPageMs,endPageMs:postWindow.endPageMs,
   wallMs:postWindow.endPageMs-frameAlignment.startPageMs,sampleCount:postWindow.endIndex-frameAlignment.startIndex,
   outliers:[...frameAlignment.outliers.map(row=>({...row,passiveIndex:frameAlignment.startIndex+row.index})),
    ...postWindow.outliers.map(row=>({...row,index:frameAlignment.sampleCount+row.index}))]};
  if(!postWindow.sampleCount)errors.push('Passive RAF evidence is missing the post-window interval');
 }
 const mapFrames=alignment=>({...alignment,startTraceUs:alignment.startPageMs*1000+offset,endTraceUs:alignment.endPageMs*1000+offset,
  outliers:alignment.outliers.map(row=>({...row,startTraceUs:row.startPageMs*1000+offset,endTraceUs:row.endPageMs*1000+offset}))});
 if(frameAlignment&&consistent){
  if(before.pageMs>frameAlignment.startPageMs||after.pageMs<frameAlignment.endPageMs)errors.push('UserTiming markers do not enclose the original measured frame interval');
  if(fullCapture.endPageMs<=after.pageMs)errors.push('Passive RAF evidence does not continue beyond the measurement-after marker');
  if(captureAfter.pageMs<fullCapture.endPageMs)errors.push('Capture-after marker does not enclose the last passive RAF');
  fullCapture.unobservedTailMs=captureAfter.pageMs-fullCapture.endPageMs;
  // A pending interval is not a measured frame. Retain its lower bound and
  // reject an incomplete tail that could conceal another over-250 ms gap.
  if(fullCapture.unobservedTailMs>250)errors.push('Incomplete post-window RAF tail exceeds 250 ms before capture-after; its interval duration is unknown');
  frameAlignment=mapFrames(frameAlignment);postWindow=mapFrames(postWindow);fullCapture=mapFrames(fullCapture);
 }
 const aligned=frameAlignment&&finite(frameAlignment.startTraceUs)&&finite(frameAlignment.endTraceUs)?frameAlignment:null;
 const fullAligned=fullCapture&&finite(fullCapture.startTraceUs)&&finite(fullCapture.endTraceUs)?fullCapture:null;
 // The final screenshot/marker can settle between RAFs. Cover that whole
 // enclosing observation span as well, without inventing a final RAF sample.
 const captureEnvelope=aligned&&consistent?{startPageMs:aligned.startPageMs,endPageMs:captureAfter.pageMs,
  startTraceUs:aligned.startTraceUs,endTraceUs:captureAfter.traceUs,wallMs:captureAfter.pageMs-aligned.startPageMs,
  note:'Coverage through the capture-after UserTiming event, including any pending RAF tail and operation completion. This is not an additional measured frame interval.'}:null;
 const retainedOperations=[];let previousHostEndNs=null,previousPageEndMs=null;
 if(!Array.isArray(operations)||operations.length>128)errors.push('Operation receipts must be a bounded array');
 else for(let index=0;index<operations.length;index++){
  const operation=operations[index];
  try{
   assert.ok(operation&&typeof operation==='object'&&!Array.isArray(operation),'Receipt is not an object');
   assert.equal(operation.id,index,'Operation IDs must increase from zero');
   assert.ok(['screenshot','classification'].includes(operation.kind),'Unknown operation kind');
   assert.ok(typeof operation.name==='string'&&operation.name.length>0&&operation.name.length<=1024&&!/[\u0000-\u001f\u007f]/.test(operation.name),'Invalid operation name');
   assert.ok(['fulfilled','rejected'].includes(operation.outcome),'Operation has no completion outcome');
   assert.equal(operation.beforeLabel,'operation-'+index+'-before','Operation before label differs');
   assert.equal(operation.afterLabel,'operation-'+index+(operation.outcome==='fulfilled'?'-after':'-error'),'Operation completion label differs');
   assert.ok(typeof operation.hostStartNs==='string'&&/^\d{1,30}$/.test(operation.hostStartNs)&&typeof operation.hostEndNs==='string'&&/^\d{1,30}$/.test(operation.hostEndNs),'Invalid host monotonic timestamps');
   const hostStart=BigInt(operation.hostStartNs),hostEnd=BigInt(operation.hostEndNs);
   assert.ok(hostEnd>=hostStart&&(previousHostEndNs===null||hostStart>=previousHostEndNs),'Operation host timestamps run backwards or overlap');
   previousHostEndNs=hostEnd;
   const operationBefore=mapMarker(operation.beforeLabel),operationAfter=mapMarker(operation.afterLabel);
   assert.ok(operationBefore&&operationAfter&&consistent,'Operation marker mapping is incomplete');
   for(const [field,label] of [['before',operation.beforeLabel],['after',operation.afterLabel]])if(Object.hasOwn(operation,field)){
    assert.deepEqual(operation[field],pageEvidence.markers.find(mark=>mark.label===label),'Operation '+field+' receipt differs from the retained page marker');
   }
   assert.ok(operationBefore.pageMs<operationAfter.pageMs&&operationBefore.traceUs<operationAfter.traceUs,'Operation page/trace markers run backwards');
   assert.ok(operationBefore.pageMs>=after.pageMs&&operationAfter.pageMs<=captureAfter.pageMs,'Operation markers are outside the post-measurement capture');
   assert.ok(previousPageEndMs===null||operationBefore.pageMs>=previousPageEndMs,'Operation page markers overlap or run backwards');previousPageEndMs=operationAfter.pageMs;
   assert.ok([operationBefore,operationAfter].every(mark=>mark.pid===before.pid&&mark.tid===before.tid),'Operation markers do not belong to the game renderer thread');
   retainedOperations.push({...operation,before:operationBefore,after:operationAfter,hostDurationMs:Number(hostEnd-hostStart)/1e6,
    pageBracketMs:operationAfter.pageMs-operationBefore.pageMs,
    overlappingPostWindowOutlierIndices:(postWindow?.outliers??[]).filter(row=>row.endPageMs>=operationBefore.pageMs&&row.startPageMs<=operationAfter.pageMs).map(row=>row.index),
    note:'Page UserTiming markers enclose the observed Playwright call. Host monotonic timestamps describe its invocation-to-promise-settlement span; neither is a hardware screenshot timestamp. Temporal overlap does not establish causation.'});
  }catch(error){errors.push('Invalid operation receipt '+index+': '+error.message);}
 }
 const offsets=mapped.map(mark=>mark.offsetUs),spreadUs=offsets.length?Math.max(...offsets)-Math.min(...offsets):null;
 if(consistent&&spreadUs>1000)errors.push('Operation page-to-trace clock mapping is inconsistent');
 const processes=[...processMap.values()],threads=[...threadMap.values()],rendererPid=consistent?before.pid:null,rendererTid=consistent?before.tid:null;
 if(!processes.some(process=>process.pid===rendererPid&&/renderer/i.test(process.name)))errors.push('Actual game renderer process is absent from trace metadata');
 const activity=(pids,tid=null)=>({pids:[...new Set(pids)],tid,events:0,durationEvents:0,firstEventUs:null,lastEventUs:null,coverageFirstUs:null,coverageLastUs:null,maximumDurationUs:0});
 const activityRows=()=>({renderer:activity(rendererPid===null?[]:[rendererPid],rendererTid),browser:activity(processes.filter(process=>/browser/i.test(process.name)).map(process=>process.pid)),gpu:activity(processes.filter(process=>/gpu/i.test(process.name)).map(process=>process.pid))});
 const processActivity=activityRows(),fullCaptureProcessActivity=activityRows(),captureEnvelopeProcessActivity=activityRows();
 const activityWindows=[{alignment:aligned,rows:processActivity,label:'measured'},{alignment:fullAligned,rows:fullCaptureProcessActivity,label:'full capture'},
  {alignment:captureEnvelope,rows:captureEnvelopeProcessActivity,label:'capture envelope'}];
 const second=await scanTraceFile(file,event=>{
  // Our clock marks prove timestamp correspondence, not renderer work. They
  // must not conceal a process stream that stops at the 90-second boundary.
  if(event.ph==='M'||categories(event).includes('blink.user_timing')||!finite(event.ts)||!nativeId(event.pid)||!nativeId(event.tid))return;
  const duration=event.ph==='X'&&finite(event.dur)&&event.dur>0&&finite(event.ts+event.dur),end=duration?event.ts+event.dur:event.ts;
  for(const {alignment,rows} of activityWindows)for(const row of Object.values(rows)){
   if(!row.pids.includes(event.pid)||(row.tid!==null&&row.tid!==event.tid))continue;
   row.coverageFirstUs=row.coverageFirstUs===null?event.ts:Math.min(row.coverageFirstUs,event.ts);
   row.coverageLastUs=row.coverageLastUs===null?end:Math.max(row.coverageLastUs,end);
   if(!alignment||end<alignment.startTraceUs||event.ts>alignment.endTraceUs)continue;
   row.events++;if(duration){row.durationEvents++;row.maximumDurationUs=Math.max(row.maximumDurationUs,event.dur);}
   row.firstEventUs=row.firstEventUs===null?event.ts:Math.min(row.firstEventUs,event.ts);
   row.lastEventUs=row.lastEventUs===null?end:Math.max(row.lastEventUs,end);
  }
 });
 if(first.sha256!==second.sha256||first.bytes!==second.bytes||first.events!==second.events){const error=Error('Raw Hydrofest trace changed between validation passes');error.traceReceipt={...second,unchangedBetweenPasses:false,firstPass:first};throw error;}
 for(const {alignment,rows,label} of activityWindows)for(const [kind,row] of Object.entries(rows)){
  if(!row.pids.length||!row.events||!row.durationEvents)errors.push('Missing '+label+'-interval '+kind+' process activity; metadata or instant records alone are insufficient');
  if(!alignment||row.coverageFirstUs===null||row.coverageLastUs===null||row.coverageFirstUs>alignment.startTraceUs||row.coverageLastUs<alignment.endTraceUs)errors.push(kind+' process activity does not cover the '+label+' frame boundaries');
 }
 const summary={diagnosticOnly:true,releaseAcceptance:false,errors,events:first.events,rendererPid,rendererTid,processes,threads,
  frameAlignment,postWindow,fullCapture,captureEnvelope,operations:retainedOperations,
  clockMapping:{markers:mapped,spreadUs,pageToTraceOffsetUs:offset,maximumMarkerResidualUs:offset===null?null:Math.max(...offsets.map(value=>Math.abs(value-offset))),
   note:'Three required UserTiming marks enclose measurement and capture; operation markers are checked on the same renderer clock. Original frame endpoints come only from one exact passive-RAF interval match. The later timestamps remain a separate post-window sequence.'},
  cpuCoverage:cpuCoverage(cpu,aligned,errors),fullCaptureCpuCoverage:cpuCoverage(cpu,fullAligned,errors,'full capture frame interval'),
  captureEnvelopeCpuCoverage:cpuCoverage(cpu,captureEnvelope,errors,'capture envelope through capture-after'),
  processActivity,fullCaptureProcessActivity,captureEnvelopeProcessActivity,observedCategories:{...observedCategories},phaseCounts:{...phaseCounts},
  longEvents,longEventCount,longEventsTruncated:longEventCount>longEvents.length,
  limitations:['CPU sampling, tracing and the passive RAF observer add overhead; this diagnostic cannot qualify release performance.',
   'Recorded GPU process activity is not a measurement of native GPU execution or presentation timing.',
   'Complete raw nested, async and flow records are retained. Bounded long-event summaries and temporal overlap alone do not establish causation.']};
 return {receipt:{...first,passes:2,unchangedBetweenPasses:true},summary};
}
