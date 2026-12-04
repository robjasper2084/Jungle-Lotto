/** Evidence validation only. Synthetic tests of this contract are never native
 * observations. Query and render measurements below are CPU time, not GPU time. */
export const SEABREACHER_LOSSLESS_BASELINE='70a3446807eb61eb14994b240957939b54a077d5';
export const BLOCK_DURATION_MS=45000;
export const BLOCK_SEQUENCE=Object.freeze(['baseline','candidate','candidate','baseline']);
export const WARMUP_SEQUENCE=Object.freeze([...BLOCK_SEQUENCE,...BLOCK_SEQUENCE]);
export const PARITY_CASES=Object.freeze(['chase-4k','cockpit-4k','portrait-cockpit-4k','native-reset-4k','restored-cockpit-4k']);
export const GUARD_CASES=Object.freeze(['viewport-mutation','framebuffer-mutation','noncanvas-target','reader-replacement'].flatMap(id=>['baseline','candidate'].map(variant=>id+'-'+variant)));
export const QUERY_CATEGORIES=Object.freeze(['immutable-limit','immutable-extension','loss-check','allocation-capability','live-viewport','live-framebuffer']);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<.001;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const equalItems=values=>Array.isArray(values)&&values.length===4&&values.every(value=>value===values[0]);
const check=(errors,condition,message)=>{if(!condition)errors.push(message);};

export function timingStats(values){
 if(!values.length)return {count:0,mean:null,min:null,max:null,p50:null,p95:null,p99:null,over250ms:0,total:0};
 const sorted=[...values].sort((a,b)=>a-b),total=values.reduce((sum,value)=>sum+value,0);
 const percentile=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
 return {count:values.length,mean:total/values.length,min:sorted[0],max:sorted.at(-1),p50:percentile(.50),p95:percentile(.95),p99:percentile(.99),over250ms:values.filter(value=>value>250).length,total};
}
function summarizeRecords(records){
 const usable=key=>records.map(record=>record[key]).filter(value=>finite(value)&&value>=0);
 const queries=Object.fromEntries(QUERY_CATEGORIES.map(category=>[category,timingStats(records.flatMap(record=>Array.isArray(record.queries)?record.queries:[]).filter(query=>query.category===category&&finite(query.cpuMs)&&query.cpuMs>=0).map(query=>query.cpuMs))]));
 return {scheduledRecords:records.length,renderedRecords:records.filter(record=>record.kind==='render').length,
  skippedRecords:records.filter(record=>record.kind==='scheduler-skip').length,
  renderCpuMs:timingStats(records.filter(record=>record.kind==='render').map(record=>record.renderCpuMs).filter(value=>finite(value)&&value>=0)),
  callbackIntervalMs:timingStats(usable('frameIntervalMs')),renderIntervalMs:timingStats(usable('renderIntervalMs')),queryCpuMs:queries};
}
export function valid4KReceipt(receipt,width=3840,height=2160){
 return receipt?.mode==='cinematic-4k'&&receipt.width===width&&receipt.height===height&&receipt.anisotropy===16&&
  receipt.shadowSize===2048&&receipt.requestedShadowSize===2048&&receipt.screenSpaceTransmission===true;
}
export function validateLosslessWarmup(row,records){
 const errors=[];
 check(errors,row?.id==='equal-warmup'&&row.passed===true&&JSON.stringify(row.variants)===JSON.stringify(WARMUP_SEQUENCE),'Equal warmup order or status differs');
 check(errors,Array.isArray(records)&&records.length===WARMUP_SEQUENCE.length,'Exactly eight retained initialization renders are required');
 for(const [index,record]of (records??[]).entries()){
  check(errors,record.phase==='warmup'&&record.kind==='render'&&record.variant===WARMUP_SEQUENCE[index]&&record.sequence===index&&record.error===null&&record.hidden===false&&record.focused===true&&valid4KReceipt(record.receipt),'Warmup frame '+index+' is missing, failed, or uses different output settings');
 }
 for(const variant of ['baseline','candidate'])check(errors,(records??[]).some(record=>record.variant===variant&&record.labels?.includes('initial-render')&&record.labels?.includes('target-allocation')),'Cold shader/target initialization was not retained for '+variant);
 check(errors,finite(row?.completion?.startedAtMs)&&finite(row?.completion?.completedAtMs)&&row.completion.completedAtMs>=row.completion.startedAtMs,'Warmup completion boundary is missing');
 return {passed:errors.length===0,errors,framesPerVariant:4,scope:'Four actual initialization renders per variant; all cold/allocation records retained separately from the warmed 90-second timing windows.'};
}

export function analyzeLosslessTiming(blocks,records){
 const errors=[],summaries=[],timing=records.filter(record=>record?.phase==='timing'),ids=new Set();
 check(errors,Array.isArray(blocks)&&blocks.length===BLOCK_SEQUENCE.length,'Exactly four ABBA timing blocks are required');
 for(const record of timing){
  check(errors,typeof record.id==='string'&&record.id.length>0&&!ids.has(record.id),'Duplicate or missing timing record ID');ids.add(record.id);
  check(errors,Number.isInteger(record.blockIndex)&&record.blockIndex>=0&&record.blockIndex<BLOCK_SEQUENCE.length,'Timing record has no expected block');
 }
 for(let index=0;index<BLOCK_SEQUENCE.length;index++){
  const block=blocks[index],variant=BLOCK_SEQUENCE[index],rows=timing.filter(record=>record.blockIndex===index);
  if(!block){errors.push('Missing timing block '+index);continue;}
  check(errors,block.blockIndex===index&&block.variant===variant,'ABBA order differs at block '+index);
  check(errors,block.durationMs===BLOCK_DURATION_MS,'Block '+index+' does not request the complete 45-second window');
  check(errors,finite(block.startedAtMs)&&finite(block.endedAtMs)&&finite(block.elapsedMs)&&block.elapsedMs>=BLOCK_DURATION_MS&&close(block.elapsedMs,block.endedAtMs-block.startedAtMs),'Block '+index+' has an incomplete or inconsistent clock window');
  check(errors,finite(block.preBlockCompletion?.startedAtMs)&&finite(block.preBlockCompletion?.completedAtMs)&&block.preBlockCompletion.completedAtMs>=block.preBlockCompletion.startedAtMs&&block.preBlockCompletion.completedAtMs<=block.startedAtMs,'Block '+index+' lacks a completion boundary outside its measured window');
  check(errors,rows.length>=2&&block.scheduledRecords===rows.length&&block.renderedRecords===rows.filter(record=>record.kind==='render').length,'Block '+index+' record counts differ from the retained callbacks');
  let previous=null,previousRender=null;
  for(const [sequence,record]of rows.entries()){
   const label='Block '+index+' record '+sequence;
   check(errors,record.sequence===sequence&&record.variant===variant,label+' has a gap, reordering, or incorrect variant');
   check(errors,record.kind==='render'||record.kind==='scheduler-skip',label+' has an unknown kind');
   check(errors,finite(record.rafTimestampMs)&&finite(record.entryMs)&&record.entryMs>=block.startedAtMs&&record.entryMs<=block.endedAtMs,label+' is outside the actual monotonic window');
   check(errors,record.hidden===false&&record.focused===true,label+' was not foreground focused');
   check(errors,record.error===null,label+' contains a render error');
   check(errors,Array.isArray(record.labels)&&record.labels.every(value=>typeof value==='string'),label+' has invalid labels');
   if(previous){
    check(errors,finite(record.frameIntervalMs)&&record.frameIntervalMs>0&&close(record.frameIntervalMs,record.rafTimestampMs-previous.rafTimestampMs),label+' has a missing or inconsistent delivered-callback interval');
    check(errors,record.entryMs>=previous.entryMs,label+' reverses callback order');
   }else check(errors,record.frameIntervalMs===null,label+' must explicitly mark the first callback interval');
   check(errors,Array.isArray(record.queries),label+' omits query records');
   for(const query of Array.isArray(record.queries)?record.queries:[]){
    check(errors,QUERY_CATEGORIES.includes(query.category)&&typeof query.operation==='string'&&query.operation.length>0&&finite(query.cpuMs)&&query.cpuMs>=0&&query.threw===false,label+' contains an invalid or failed query');
   }
   if(record.kind==='render'){
    check(errors,finite(record.renderCpuMs)&&record.renderCpuMs>=0,label+' omits the whole render CPU measurement');
    check(errors,valid4KReceipt(record.receipt),label+' did not retain full 4K optical settings');
    const queries=Array.isArray(record.queries)?record.queries:[],count=category=>queries.filter(query=>query.category===category).length;
    check(errors,count('live-viewport')>=1&&count('live-framebuffer')>=1,label+' omitted actual target validation');
    check(errors,variant==='baseline'?count('immutable-limit')>=1&&count('immutable-extension')>=1:count('immutable-limit')===0&&count('immutable-extension')===0&&count('loss-check')>=1,label+' does not demonstrate the declared warmed capability-query behavior');
    if(previousRender)check(errors,finite(record.renderIntervalMs)&&record.renderIntervalMs>0&&close(record.renderIntervalMs,record.rafTimestampMs-previousRender.rafTimestampMs),label+' has an inconsistent actual-render interval');
    else check(errors,record.renderIntervalMs===null,label+' must explicitly mark the first actual-render interval');
    previousRender=record;
   }else check(errors,record.renderCpuMs===null&&record.renderIntervalMs===null&&record.receipt===null&&record.queries?.length===0,label+' invents a render for a scheduler skip');
   previous=record;
  }
  check(errors,!!previousRender,'Block '+index+' has no real scene renders');
  check(errors,close(rows[0]?.entryMs,block.startedAtMs),'Block '+index+' does not begin at its first retained callback');
  check(errors,rows.at(-1)?.entryMs-block.startedAtMs>=BLOCK_DURATION_MS,'Block '+index+' omits the callback crossing its 45-second boundary');
  check(errors,rows.slice(0,-1).every(record=>record.entryMs-block.startedAtMs<BLOCK_DURATION_MS),'Block '+index+' extends beyond its first boundary callback');
  summaries.push({...block,overshootMs:block.elapsedMs-BLOCK_DURATION_MS,...summarizeRecords(rows)});
 }
 const variants=Object.fromEntries(['baseline','candidate'].map(variant=>{
  const selected=summaries.filter(block=>block.variant===variant);
  return [variant,{requestedDurationMs:selected.reduce((sum,block)=>sum+block.durationMs,0),actualElapsedMs:selected.reduce((sum,block)=>sum+block.elapsedMs,0),
   blockRenderCpuMeans:selected.map(block=>block.renderCpuMs.mean),...summarizeRecords(timing.filter(record=>record.variant===variant))}];
 }));
 const baseline=variants.baseline,candidate=variants.candidate;
 const absoluteReductionMs=finite(baseline.renderCpuMs.mean)&&finite(candidate.renderCpuMs.mean)?baseline.renderCpuMs.mean-candidate.renderCpuMs.mean:null;
 const relativeReduction=absoluteReductionMs!==null&&baseline.renderCpuMs.mean>0?absoluteReductionMs/baseline.renderCpuMs.mean:null;
 const gainChecks={complete:errors.length===0,equalRequestedWindows:baseline.requestedDurationMs===90000&&candidate.requestedDurationMs===90000,
  atLeastOneMillisecond:absoluteReductionMs!==null&&absoluteReductionMs>=1,atLeastFivePercent:relativeReduction!==null&&relativeReduction>=.05,
  consistentlyLowerBlocks:candidate.blockRenderCpuMeans.length===2&&baseline.blockRenderCpuMeans.length===2&&candidate.blockRenderCpuMeans.every(finite)&&baseline.blockRenderCpuMeans.every(finite)&&Math.max(...candidate.blockRenderCpuMeans)<Math.min(...baseline.blockRenderCpuMeans),
  renderP95NoWorse:finite(candidate.renderIntervalMs.p95)&&finite(baseline.renderIntervalMs.p95)&&candidate.renderIntervalMs.p95<=baseline.renderIntervalMs.p95,
  over250msNoGreater:candidate.renderIntervalMs.over250ms<=baseline.renderIntervalMs.over250ms};
 const qualified=Object.values(gainChecks).every(Boolean);
 let classification='incomplete';
 if(!errors.length){
  const cpuBetter=absoluteReductionMs>0,cpuWorse=absoluteReductionMs<0;
  const pacingBetter=candidate.renderIntervalMs.p95<baseline.renderIntervalMs.p95||candidate.renderIntervalMs.over250ms<baseline.renderIntervalMs.over250ms;
  const pacingWorse=!gainChecks.renderP95NoWorse||!gainChecks.over250msNoGreater;
  if(qualified)classification='useful-gain';
  else if((cpuWorse&&!pacingBetter)||(!cpuBetter&&pacingWorse))classification='regression';
  else if((cpuBetter&&pacingWorse)||(cpuWorse&&pacingBetter)||(gainChecks.atLeastOneMillisecond&&gainChecks.atLeastFivePercent&&!gainChecks.consistentlyLowerBlocks))classification='mixed';
  else classification='neutral';
 }
 return {complete:errors.length===0,errors,blocks:summaries,variants,gain:{qualified,classification,checks:gainChecks,absoluteReductionMs,relativeReduction,
  pacingMetric:'renderIntervalMs',caveat:'Whole-render and query durations are instrumented CPU time, not GPU execution time. The gate compares equal warmed 90-second requested windows; four cold initialization renders per variant are retained separately. Callback and actual-render intervals are reported separately. Every boundary callback and scheduler skip is retained; actual window overshoot is disclosed. Query-count reduction alone is not a useful speedup.'}};
}

export function validateParityRows(rows){
 const errors=[];check(errors,Array.isArray(rows)&&rows.length===PARITY_CASES.length,'Exactly five parity cases are required');
 for(const [index,id]of PARITY_CASES.entries()){
  const row=rows[index],portrait=id==='portrait-cockpit-4k',width=portrait?2160:3840,height=portrait?3840:2160;
  check(errors,row?.id===id&&row.passed===true,'Parity case failed or is out of order: '+id);
  if(!row)continue;
  check(errors,row.width===width&&row.height===height&&valid4KReceipt(row.receipt,width,height),'Parity output settings differ: '+id);
  check(errors,JSON.stringify(row.variants)===JSON.stringify(BLOCK_SEQUENCE),'Parity render order is not ABBA: '+id);
  check(errors,row.changedPixels===0&&row.maxChannelDelta===0&&row.exactMatrices===true&&row.exactState===true&&row.exactCounts===true&&row.callerStateRestored===true&&row.nonempty===true&&row.controlRestoredPixels===0,'Parity differs in pixels, geometry, counts, or state: '+id);
  check(errors,Number.isInteger(row.positiveControlPixels)&&row.positiveControlPixels>0,'Parity lacks a visible positive control: '+id);
  check(errors,equalItems(row.rgbaSha256s)&&row.rgbaSha256s.every(hash)&&equalItems(row.matrixSha256s)&&row.matrixSha256s.every(hash),'Parity hash receipts differ or are incomplete: '+id);
  check(errors,equalItems(row.sceneTriangles)&&row.sceneTriangles.every(value=>Number.isInteger(value)&&value>0)&&equalItems(row.drawCalls)&&row.drawCalls.every(value=>Number.isInteger(value)&&value>0),'Parity scene counts differ or are empty: '+id);
  check(errors,Array.isArray(row.caseRecords)&&row.caseRecords.length>=4&&row.caseRecords.every(value=>typeof value==='string'),'Parity row lacks its retained record IDs: '+id);
 }
 return {passed:errors.length===0,errors};
}

export function evaluateLosslessProof(report){
 const parity=validateParityRows(report.parityRows??[]),guardRows=report.guardRows??[],restoration=report.restoration,warmup=validateLosslessWarmup(report.warmup,report.warmupRecords);
 const guards=GUARD_CASES.every(id=>{
  const matching=guardRows.filter(row=>row.id===id),row=matching[0],readerReplacement=id.startsWith('reader-replacement-');
  const expectedErrorText=readerReplacement?null:id.startsWith('noncanvas-target-')?'4K review requires the canvas target':'4K render target not complete at requested resolution';
  return matching.length===1&&row?.passed===true&&row.expectedThrow===!readerReplacement&&row.threw===!readerReplacement&&row.callerStateRestored===true&&row.expectedErrorMatched===true&&row.liveValidationObserved===true&&row.expectedErrorText===expectedErrorText&&
   (readerReplacement?row.errorObserved===null&&finite(row.immutableLimitQueries)&&row.immutableLimitQueries>=1&&finite(row.immutableExtensionQueries)&&row.immutableExtensionQueries>=1:typeof row.errorObserved==='string'&&row.errorObserved.includes(expectedErrorText));
 })&&guardRows.length===GUARD_CASES.length;
 const info=report.info;
 const checks={nativeRun:report.compileOnly===false&&report.platform==='darwin',source:report.sourceVerified===true,browserSource:report.browserSourceVerified===true,
  nativeMetal:typeof info?.gpu==='string'&&/Metal/i.test(info.gpu)&&!/SwiftShader|llvmpipe|software/i.test(info.gpu),
  native4K:info?.viewport?.width===3840&&info.viewport.height===2160&&info.viewport.dpr===1&&info.drawingBuffer?.width===3840&&info.drawingBuffer.height===2160&&info.canvasDisplay?.width===3840&&info.canvasDisplay.height===2160,
  requestedMotion:info?.motion===report.motion,preserveDrawingBufferFalse:info?.contextAttributes?.preserveDrawingBuffer===false,
  equalWarmup:warmup.passed,timingComplete:report.timing?.complete===true,exactParity:parity.passed,mutableGuards:guards,
  actualRestoration:restoration?.id==='context-restoration'&&restoration.passed===true&&['lostObserved','restoredObserved','sameContext','lostRendersRejected','baselineRequeried','candidateRequeried'].every(key=>restoration[key]===true),
  noErrors:Array.isArray(report.errors)&&report.errors.length===0};
 return {technicalParity:Object.values(checks).every(Boolean),checks,missing:Object.entries(checks).filter(([,value])=>!value).map(([key])=>key),parityErrors:parity.errors,warmupErrors:warmup.errors,
  usefulGain:Object.values(checks).every(Boolean)&&report.timing?.gain?.qualified===true,
  classification:Object.values(checks).every(Boolean)?report.timing.gain.classification:'incomplete',releaseAcceptance:false,
  scope:'Isolated Seabreacher rendering comparison only. This does not replace full-world native 1440p performance, wildlife, collision, or interaction acceptance.'};
}
