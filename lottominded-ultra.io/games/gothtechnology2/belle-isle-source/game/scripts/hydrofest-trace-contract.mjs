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
 return {startPageMs:timestamps[startIndex],endPageMs:timestamps[startIndex+samples.length],wallMs:frames.wallMs,sampleCount:samples.length,outliers};
}

function gameUrl(value){
 try{const url=new URL(value);return url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/hydrofest-preview.html'&&url.searchParams.get('hydrofestDiagnostics')==='1'&&!url.username&&!url.password;}catch{return false;}
}

function cpuCoverage(cpu,alignment,errors){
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
 if(!alignment||cpu.startTime>alignment.startTraceUs||cpu.endTime<alignment.endTraceUs||!coverage.measuredSamples||coverage.minimumSampleUs===null||coverage.maximumSampleUs===null||coverage.minimumSampleUs>alignment.startTraceUs||coverage.maximumSampleUs<alignment.endTraceUs)errors.push('Actual CPU samples do not cover the original measured frame interval');
 if(alignment&&coverage.firstMeasuredSampleUs!==null){coverage.initialUnsampledUs=coverage.firstMeasuredSampleUs-alignment.startTraceUs;coverage.finalUnsampledUs=alignment.endTraceUs-coverage.lastMeasuredSampleUs;}
 return coverage;
}

/** Fully hash and validate the unchanged raw file in two passes. Summaries are
 * secondary: nested, async and flow records remain intact in the source archive.
 * Semantic incompleteness is reported in summary.errors; invalid raw framing or
 * a file changed between passes throws with the full-file validation receipt. */
export async function summarizeHydroTrace(file,cpu,pageEvidence,frames){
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
 const mapped=[];
 for(const label of ['measurement-before','measurement-after']){
  const marks=(Array.isArray(pageEvidence?.markers)?pageEvidence.markers:[]).filter(mark=>mark?.label===label);
  const matches=markerEvents.filter(event=>event.name===MARKER_PREFIX+label&&['R','I','i'].includes(event.ph)&&categories(event).includes('blink.user_timing')&&finite(event.ts)&&event.ts>=0&&nativeId(event.pid)&&nativeId(event.tid));
  const unique=[...new Map(matches.map(event=>[[event.pid,event.tid,event.ts].join(':'),event])).values()];
  if(marks.length!==1||!finite(marks[0].atMs)||marks[0].atMs<0||unique.length!==1){errors.push('Missing or ambiguous clock marker: '+label);continue;}
  mapped.push({label,pageMs:marks[0].atMs,traceUs:unique[0].ts,pid:unique[0].pid,tid:unique[0].tid,offsetUs:unique[0].ts-marks[0].atMs*1000});
 }
 const offsets=mapped.map(mark=>mark.offsetUs),spreadUs=offsets.length?Math.max(...offsets)-Math.min(...offsets):null;
 const before=mapped.find(mark=>mark.label==='measurement-before'),after=mapped.find(mark=>mark.label==='measurement-after');
 const consistent=mapped.length===2&&new Set(mapped.map(mark=>mark.pid+':'+mark.tid)).size===1&&spreadUs<=1000&&before.pageMs<after.pageMs&&before.traceUs<after.traceUs;
 if(!consistent)errors.push('Page-to-trace timestamp mapping is missing or inconsistent');
 const offset=consistent?offsets.reduce((sum,value)=>sum+value,0)/offsets.length:null;
 if(frameAlignment&&consistent){
  if(before.pageMs>frameAlignment.startPageMs||after.pageMs<frameAlignment.endPageMs)errors.push('UserTiming markers do not enclose the original measured frame interval');
  frameAlignment={...frameAlignment,startTraceUs:frameAlignment.startPageMs*1000+offset,endTraceUs:frameAlignment.endPageMs*1000+offset,
   outliers:frameAlignment.outliers.map(row=>({...row,startTraceUs:row.startPageMs*1000+offset,endTraceUs:row.endPageMs*1000+offset}))};
 }
 const aligned=frameAlignment&&finite(frameAlignment.startTraceUs)&&finite(frameAlignment.endTraceUs)?frameAlignment:null;
 const processes=[...processMap.values()],threads=[...threadMap.values()],rendererPid=consistent?before.pid:null,rendererTid=consistent?before.tid:null;
 if(!processes.some(process=>process.pid===rendererPid&&/renderer/i.test(process.name)))errors.push('Actual game renderer process is absent from trace metadata');
 const activity=(pids,tid=null)=>({pids:[...new Set(pids)],tid,events:0,durationEvents:0,firstEventUs:null,lastEventUs:null,coverageFirstUs:null,coverageLastUs:null,maximumDurationUs:0});
 const processActivity={renderer:activity(rendererPid===null?[]:[rendererPid],rendererTid),browser:activity(processes.filter(process=>/browser/i.test(process.name)).map(process=>process.pid)),gpu:activity(processes.filter(process=>/gpu/i.test(process.name)).map(process=>process.pid))};
 const second=await scanTraceFile(file,event=>{
  if(event.ph==='M'||!finite(event.ts)||!nativeId(event.pid)||!nativeId(event.tid))return;
  const duration=event.ph==='X'&&finite(event.dur)&&event.dur>0&&finite(event.ts+event.dur),end=duration?event.ts+event.dur:event.ts;
  for(const row of Object.values(processActivity)){
   if(!row.pids.includes(event.pid)||(row.tid!==null&&row.tid!==event.tid))continue;
   row.coverageFirstUs=row.coverageFirstUs===null?event.ts:Math.min(row.coverageFirstUs,event.ts);
   row.coverageLastUs=row.coverageLastUs===null?end:Math.max(row.coverageLastUs,end);
   if(!aligned||end<aligned.startTraceUs||event.ts>aligned.endTraceUs)continue;
   row.events++;if(duration){row.durationEvents++;row.maximumDurationUs=Math.max(row.maximumDurationUs,event.dur);}
   row.firstEventUs=row.firstEventUs===null?event.ts:Math.min(row.firstEventUs,event.ts);
   row.lastEventUs=row.lastEventUs===null?end:Math.max(row.lastEventUs,end);
  }
 });
 if(first.sha256!==second.sha256||first.bytes!==second.bytes||first.events!==second.events){const error=Error('Raw Hydrofest trace changed between validation passes');error.traceReceipt={...second,unchangedBetweenPasses:false,firstPass:first};throw error;}
 for(const [kind,row] of Object.entries(processActivity)){
  if(!row.pids.length||!row.events||!row.durationEvents)errors.push('Missing measured-interval '+kind+' process activity; metadata or instant records alone are insufficient');
  if(!aligned||row.coverageFirstUs===null||row.coverageLastUs===null||row.coverageFirstUs>aligned.startTraceUs||row.coverageLastUs<aligned.endTraceUs)errors.push(kind+' process activity does not cover the measured frame boundaries');
 }
 const summary={diagnosticOnly:true,releaseAcceptance:false,errors,events:first.events,rendererPid,rendererTid,processes,threads,
  frameAlignment,clockMapping:{markers:mapped,spreadUs,pageToTraceOffsetUs:offset,maximumMarkerResidualUs:spreadUs===null?null:spreadUs/2,
   note:'UserTiming marks enclose the original evaluation. Frame endpoints come only from one exact passive-RAF interval match; the enclosing mark is never substituted for the first frame.'},
  cpuCoverage:cpuCoverage(cpu,aligned,errors),processActivity,observedCategories:{...observedCategories},phaseCounts:{...phaseCounts},
  longEvents,longEventCount,longEventsTruncated:longEventCount>longEvents.length,
  limitations:['CPU sampling, tracing and the passive RAF observer add overhead; this diagnostic cannot qualify release performance.',
   'Recorded GPU process activity is not a measurement of native GPU execution or presentation timing.',
   'Complete raw nested, async and flow records are retained. Bounded long-event summaries and temporal overlap alone do not establish causation.']};
 return {receipt:{...first,passes:2,unchangedBetweenPasses:true},summary};
}
