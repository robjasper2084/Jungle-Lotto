import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export const SETTINGS_TRACE_LIMITS=Object.freeze({setupMs:5000,observationMs:50000,operationMs:15000,traceCompletionMs:60000,
 traceBufferKiB:262144,maximumTraceBytes:512*1024*1024,maximumCpuBytes:32*1024*1024,
 maximumScriptBytes:16*1024*1024,maximumScripts:16,maximumErrors:64,maximumBufferRows:128});
export const SETTINGS_MARKER_PREFIX='belle-settings-causal:';
// Exact categories of the reviewed #294 observer. No extra graphics flag/domain.
export const SETTINGS_TRACE_CATEGORIES=Object.freeze(['toplevel','devtools.timeline','disabled-by-default-devtools.timeline','blink.user_timing',
 'v8','disabled-by-default-v8.gc','renderer.scheduler']);
export const settingsSha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export const settingsGitBlob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
export function isSettingsGameUrl(value){try{const u=new URL(value);return u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.pathname==='/'&&u.searchParams.get('profile')==='1'&&!u.searchParams.has('locationPerf');}catch{return false;}}

/** Separate settings-window contract. It does not relabel markers as W input or
 * apply a full-ride duration/performance acceptance predicate. */
export function createSettingsTraceAccumulator(cpu,page,{ownedGpuPid=null}={}){
 const finite=Number.isFinite,cats=e=>typeof e.cat==='string'?e.cat.split(','):[];
 const labels=['window-start','quality-change','window-end'],matches=new Map(labels.map(x=>[x,new Map()]));
 const optionalLoss=new Map(),processes=[],threads=[],longEvents=[],errors=[];let events=0,phase='index',mapped=[],start,end,rendererPid,rendererTid,summary;
 const fail=text=>{if(errors.length<64)errors.push(text);else throw Error('Settings trace error cardinality exceeded');};
 function index(e){
  assert.equal(phase,'index');events++;
  if(e.ph==='M'&&(e.name==='process_name'||e.name==='thread_name')){
   const list=e.name==='process_name'?processes:threads;if(list.length>=4096)throw Error('Trace identity metadata bound exceeded');
   list.push(e.name==='process_name'?{pid:e.pid,name:e.args?.name}:{pid:e.pid,tid:e.tid,name:e.args?.name});
  }
  // Exact Chrome158 native PerformanceMark records from #294 have ph:'I'.
  // Metadata and missing-phase lookalikes are not clock evidence.
  if(e.ph==='I'&&typeof e.name==='string'&&e.name.startsWith(SETTINGS_MARKER_PREFIX)&&cats(e).includes('blink.user_timing')&&finite(e.ts)&&finite(e.pid)&&finite(e.tid)){
   const label=e.name.slice(SETTINGS_MARKER_PREFIX.length),list=matches.get(label)??(label==='context-lost'?optionalLoss:null);
   if(list){list.set([e.pid,e.tid,e.ts].join(':'),e);if(list.size>32)throw Error('Ambiguous marker cardinality exceeded');}
  }
  if(e.ph==='X'&&finite(e.ts)&&finite(e.dur)&&e.dur>=50000){
   longEvents.push({name:e.name,cat:e.cat,pid:e.pid,tid:e.tid,ts:e.ts,dur:e.dur,threadDurationUs:finite(e.tdur)?e.tdur:null});
   longEvents.sort((a,b)=>b.dur-a.dur);if(longEvents.length>100)longEvents.pop();
  }
 }
 function beginCoverage(){
  assert.equal(phase,'index');phase='coverage';
  for(const label of labels){
   const p=page?.markers?.filter(x=>x.label===label)??[],t=[...matches.get(label).values()];
   if(p.length!==1||t.length!==1||!finite(p[0].atMs)){fail('Missing or ambiguous settings clock marker: '+label);continue;}
   mapped.push({label,pageMs:p[0].atMs,traceUs:t[0].ts,pid:t[0].pid,tid:t[0].tid,offsetUs:t[0].ts-p[0].atMs*1000,detail:p[0].detail});
  }
  const offsets=mapped.map(x=>x.offsetUs),spreadUs=offsets.length?Math.max(...offsets)-Math.min(...offsets):null;
  if(mapped.length!==3||new Set(mapped.map(x=>x.pid+':'+x.tid)).size!==1||spreadUs>1000)fail('Settings page/trace mapping is incomplete or inconsistent');
  start=mapped.find(x=>x.label==='window-start');end=mapped.find(x=>x.label==='window-end');const quality=mapped.find(x=>x.label==='quality-change');
  if(!start||!end||!quality||!(start.traceUs<=quality.traceUs&&quality.traceUs<end.traceUs&&start.pageMs<=quality.pageMs&&quality.pageMs<end.pageMs))fail('Settings marker order differs');
  if(quality?.detail?.trusted!==true||quality.detail.value!=='smooth')fail('Original trusted Smooth change is absent');
  if(!isSettingsGameUrl(page?.url)||page?.dropped||page?.errors?.length||page?.ended!==true)fail('Actual owned settings page evidence is incomplete');
  rendererPid=start?.pid;rendererTid=start?.tid;
  if(!processes.some(x=>x.pid===rendererPid&&/renderer/i.test(x.name??'')))fail('Settings renderer identity is absent from trace');
  if(!start||!end||!finite(cpu?.startTime)||!finite(cpu?.endTime)||cpu.startTime>start.traceUs||cpu.endTime<end.traceUs)fail('CPU profile headers do not enclose the settings window');
  const losses=page?.markers?.filter(x=>x.label==='context-lost')??[];const rawLosses=[...optionalLoss.values()];
  if(losses.length!==rawLosses.length||losses.length>1)fail('Context-loss marker receipts differ');
  const mappedLoss=losses.length===1&&rawLosses.length===1?{pageMs:losses[0].atMs,traceUs:rawLosses[0].ts,pid:rawLosses[0].pid,tid:rawLosses[0].tid}:null;
  if(mappedLoss){
   const lossOffset=mappedLoss.traceUs-mappedLoss.pageMs*1000;
   if(!start||!end||!finite(mappedLoss.pageMs)||mappedLoss.pid!==rendererPid||mappedLoss.tid!==rendererTid||
    mappedLoss.pageMs<start.pageMs||mappedLoss.pageMs>end.pageMs||mappedLoss.traceUs<start.traceUs||mappedLoss.traceUs>end.traceUs||
    !finite(lossOffset)||Math.max(...offsets,lossOffset)-Math.min(...offsets,lossOffset)>1000||losses[0].detail?.trusted!==true)
    fail('Context loss is outside or disagrees with the qualified settings clock');
  }
  summary={scope:'Settings diagnostic only; no90-second ride or release acceptance',events,errors,processes,threads,clockMapping:{markers:mapped,spreadUs},contextLoss:mappedLoss,
   window:start&&end?{startPageMs:start.pageMs,endPageMs:end.pageMs,startTraceUs:start.traceUs,endTraceUs:end.traceUs,durationMs:(end.traceUs-start.traceUs)/1000}:null,
   renderer:{pid:rendererPid??null,tid:rendererTid??null,events:0,firstUs:null,lastUs:null,maximumWallUs:0,maximumThreadUs:null},
   gpu:{pid:ownedGpuPid,events:0,durationEvents:0,maximumWallUs:0,maximumThreadUs:null},cpu:null,longEvents,
   limits:'All raw events remain in the trace. This summary retains the100longest scopes; wall and optional thread durations stay separate. Native sampling is aggregate, not a per-frame GPU clock.'};
 }
 function observe(e){
  assert.equal(phase,'coverage');if(!start||!end||!finite(e.ts))return;
  const duration=e.ph==='X'&&finite(e.dur)&&e.dur>0&&finite(e.ts+e.dur),overlaps=duration&&e.ts<end.traceUs&&e.ts+e.dur>start.traceUs;
  if(overlaps&&e.pid===rendererPid&&e.tid===rendererTid&&cats(e).some(c=>c==='devtools.timeline'||c==='disabled-by-default-devtools.timeline')){
   const r=summary.renderer;r.events++;r.firstUs=r.firstUs===null?e.ts:Math.min(r.firstUs,e.ts);r.lastUs=r.lastUs===null?e.ts+e.dur:Math.max(r.lastUs,e.ts+e.dur);r.maximumWallUs=Math.max(r.maximumWallUs,e.dur);
   if(finite(e.tdur))r.maximumThreadUs=Math.max(r.maximumThreadUs??0,e.tdur);
  }
  if(e.pid===ownedGpuPid&&e.ph!=='M'&&e.ts>=start.traceUs&&e.ts<end.traceUs){const g=summary.gpu;g.events++;if(duration){g.durationEvents++;g.maximumWallUs=Math.max(g.maximumWallUs,e.dur);if(finite(e.tdur))g.maximumThreadUs=Math.max(g.maximumThreadUs??0,e.tdur);}}
 }
 function finish(){
  assert.equal(phase,'coverage');phase='finished';
  if(!summary.renderer.events||!start||!end||summary.renderer.firstUs>start.traceUs||summary.renderer.lastUs<end.traceUs)
   fail('Duration-bearing actual renderer work does not enclose the settings boundaries');
  if(!summary.gpu.durationEvents)fail('No duration-bearing owned GPU process activity in the settings window');
  if(!Array.isArray(cpu?.nodes)||!Array.isArray(cpu?.samples)||!Array.isArray(cpu?.timeDeltas)||!cpu.samples.length||cpu.samples.length!==cpu.timeDeltas.length){fail('Malformed raw CPU sample arrays');return summary;}
  const ids=new Set(cpu.nodes.map(x=>x.id));if(ids.size!==cpu.nodes.length||!cpu.nodes.every(x=>Number.isInteger(x.id)))fail('CPU node identities are malformed');
  const c={samples:cpu.samples.length,settingsSamples:0,negativeDeltas:0,minimumRawDeltaUs:null,maximumRawDeltaUs:null,unknownNodes:0,malformedDeltas:0,samplesOutsideHeader:0,firstSampleUs:null,lastSampleUs:null,firstWindowSampleUs:null,lastWindowSampleUs:null,
   note:'Every original signed timeDelta is accumulated in original order; samples are counts, not CPU milliseconds. No clamping, interpolation or dropped samples.'};let at=cpu.startTime;
  for(let i=0;i<cpu.samples.length;i++){
   const delta=cpu.timeDeltas[i];if(!finite(delta)){c.malformedDeltas++;at=NaN;}else{at+=delta;if(delta<0)c.negativeDeltas++;c.minimumRawDeltaUs=c.minimumRawDeltaUs===null?delta:Math.min(c.minimumRawDeltaUs,delta);c.maximumRawDeltaUs=c.maximumRawDeltaUs===null?delta:Math.max(c.maximumRawDeltaUs,delta);}
   if(i===0)c.firstSampleUs=finite(at)?at:null;c.lastSampleUs=finite(at)?at:null;
   const known=Number.isInteger(cpu.samples[i])&&ids.has(cpu.samples[i]);if(!known)c.unknownNodes++;
   if(finite(at)&&(at<cpu.startTime||at>cpu.endTime))c.samplesOutsideHeader++;
   if(known&&finite(at)&&start&&end&&at>=start.traceUs&&at<=end.traceUs){c.settingsSamples++;c.firstWindowSampleUs=c.firstWindowSampleUs===null?at:Math.min(c.firstWindowSampleUs,at);c.lastWindowSampleUs=c.lastWindowSampleUs===null?at:Math.max(c.lastWindowSampleUs,at);}
  }
  summary.cpu=c;
  if(c.unknownNodes||c.malformedDeltas||c.samplesOutsideHeader||!c.settingsSamples||!start||!end||c.firstSampleUs>start.traceUs||c.lastSampleUs<end.traceUs)fail('Actual signed CPU samples do not enclose the mapped settings window');
  return summary;
 }
 return {index,beginCoverage,observe,finish};
}

export function settingsCausalPassed(report){
 if(report.layout!=='phone')return report.settingsCausalDiagnostic?.status==='not-requested-for-this-mode';
 if(report.mode!=='default'&&report.mode!=='staged')return false;
 const d=report.settingsCausalDiagnostic;return d?.status==='complete'&&d?.passed===true&&d?.mode===report.mode&&d?.affectsOriginalVerdict===false&&d?.originalVerdict?.passed===report.passed;
}
