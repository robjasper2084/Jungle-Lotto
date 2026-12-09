import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {transformSync} from 'esbuild';
import {BLOCK_DURATION_MS,BLOCK_SEQUENCE,WARMUP_SEQUENCE,PARITY_CASES,GUARD_CASES,
 analyzeLosslessTiming,validateParityRows,validateLosslessWarmup,evaluateLosslessProof} from './seabreacher-lossless-proof-support.mjs';

// These synthetic observations exercise evidence validation only. They are
// never saved as browser observations or substituted into the native proof.
const receipt=(width=3840,height=2160)=>({mode:'cinematic-4k',width,height,anisotropy:16,shadowSize:2048,requestedShadowSize:2048,screenSpaceTransmission:true});
const query=(category,operation)=>({category,operation,cpuMs:.01,threw:false});
function queries(variant){
 return [...(variant==='baseline'?[query('immutable-limit','getParameter(MAX_RENDERBUFFER_SIZE)'),query('immutable-extension','getExtension(EXT_color_buffer_float)')]:[]),
  query('loss-check','isContextLost'),query('live-viewport','getParameter(VIEWPORT)'),query('live-framebuffer','checkFramebufferStatus')];
}
function timingFixture({cpus=[20,18,18,20],interval=()=>100}={}){
 const blocks=[],records=[];
 for(const [blockIndex,variant]of BLOCK_SEQUENCE.entries()){
  const startedAtMs=100+blockIndex*60000;let offset=0,sequence=0;
  while(true){
   const delta=sequence?interval(blockIndex,sequence):null;
   if(sequence)offset+=delta;
   records.push({id:'synthetic-'+blockIndex+'-'+sequence,phase:'timing',variant,blockIndex,sequence,kind:'render',
    rafTimestampMs:startedAtMs+offset-7,entryMs:startedAtMs+offset,frameIntervalMs:delta,renderIntervalMs:delta,renderCpuMs:cpus[blockIndex],
    queries:queries(variant),labels:[],receipt:receipt(),error:null,hidden:false,focused:true});sequence++;
   if(offset>=BLOCK_DURATION_MS)break;
  }
  const endedAtMs=startedAtMs+offset+cpus[blockIndex];
  blocks.push({variant,blockIndex,durationMs:BLOCK_DURATION_MS,startedAtMs,endedAtMs,elapsedMs:endedAtMs-startedAtMs,
   preBlockCompletion:{startedAtMs:startedAtMs-5,completedAtMs:startedAtMs-1},scheduledRecords:sequence,renderedRecords:sequence});
 }
 return {blocks,records};
}
function warmupFixture(){
 const row={id:'equal-warmup',passed:true,variants:[...WARMUP_SEQUENCE],completion:{startedAtMs:1000,completedAtMs:1010}};
 const records=WARMUP_SEQUENCE.map((variant,sequence)=>({id:'warmup-'+sequence,phase:'warmup',variant,sequence,kind:'render',
  hidden:false,focused:true,error:null,receipt:receipt(),labels:sequence<2?['initial-render','target-allocation']:[]}));
 return {row,records};
}
function parityFixture(){
 return PARITY_CASES.map(id=>{const portrait=id==='portrait-cockpit-4k',width=portrait?2160:3840,height=portrait?3840:2160;
  return {id,passed:true,width,height,variants:[...BLOCK_SEQUENCE],changedPixels:0,maxChannelDelta:0,exactMatrices:true,exactState:true,exactCounts:true,
   callerStateRestored:true,nonempty:true,positiveControlPixels:43,controlRestoredPixels:0,rgbaSha256s:Array(4).fill('a'.repeat(64)),matrixSha256s:Array(4).fill('b'.repeat(64)),
   sceneTriangles:Array(4).fill(42000),drawCalls:Array(4).fill(31),receipt:receipt(width,height),caseRecords:['frame-a','frame-b','frame-c','frame-d']};});
}
function proofFixture(timing=timingFixture()){
 const warmup=warmupFixture();
 return {compileOnly:false,platform:'darwin',sourceVerified:true,browserSourceVerified:true,motion:'no-preference',errors:[],
  info:{gpu:'ANGLE (Apple, ANGLE Metal Renderer)',viewport:{width:3840,height:2160,dpr:1},drawingBuffer:{width:3840,height:2160},canvasDisplay:{width:3840,height:2160},motion:'no-preference',contextAttributes:{preserveDrawingBuffer:false}},
  timing:analyzeLosslessTiming(timing.blocks,timing.records),warmup:warmup.row,warmupRecords:warmup.records,parityRows:parityFixture(),
  restoration:{id:'context-restoration',passed:true,lostObserved:true,restoredObserved:true,sameContext:true,lostRendersRejected:true,baselineRequeried:true,candidateRequeried:true},
  guardRows:GUARD_CASES.map(id=>{
   const reader=id.startsWith('reader-replacement-'),expectedErrorText=reader?null:id.startsWith('noncanvas-target-')?'4K review requires the canvas target':'4K render target not complete at requested resolution';
   return {id,passed:true,expectedThrow:!reader,threw:!reader,callerStateRestored:true,expectedErrorText,expectedErrorMatched:true,errorObserved:expectedErrorText,liveValidationObserved:true,queryCount:reader?2:0,immutableLimitQueries:reader?1:0,immutableExtensionQueries:reader?1:0};
  })};
}

test('predeclared ABBA windows qualify only whole-render CPU gain with consistent blocks and unchanged pacing',()=>{
 const f=timingFixture(),result=analyzeLosslessTiming(f.blocks,f.records);
 assert.deepEqual(result.errors,[]);assert.equal(result.complete,true);assert.equal(result.gain.classification,'useful-gain');assert.equal(result.gain.qualified,true);
 assert.equal(result.variants.baseline.requestedDurationMs,90000);assert.equal(result.variants.candidate.requestedDurationMs,90000);
 assert.equal(result.gain.absoluteReductionMs,2);assert.equal(result.gain.relativeReduction,.1);assert.equal(result.gain.pacingMetric,'renderIntervalMs');
 assert.equal(result.variants.candidate.queryCpuMs['immutable-limit'].count,0);assert.equal(result.variants.baseline.queryCpuMs['immutable-limit'].count,902);
 assert.match(result.gain.caveat,/not GPU execution/);assert.match(result.gain.caveat,/cold initialization/);
});

test('fewer queries without a useful whole-render gain is a complete neutral result',()=>{
 for(const cpus of [[20,20,20,20],[20,19.5,19.5,20]]){
  const f=timingFixture({cpus}),result=analyzeLosslessTiming(f.blocks,f.records);
  assert.equal(result.complete,true);assert.equal(result.gain.qualified,false);assert.equal(result.gain.classification,'neutral');
  const acceptance=evaluateLosslessProof(proofFixture(f));assert.equal(acceptance.technicalParity,true);assert.equal(acceptance.usefulGain,false);
  assert.equal(acceptance.classification,'neutral');assert.deepEqual(acceptance.missing,[]);assert.equal(acceptance.releaseAcceptance,false);
 }
});

test('overlapping ABBA block means and worse actual-render pacing cannot qualify an average CPU improvement',()=>{
 const overlap=timingFixture({cpus:[24,19,22,20]}),mixed=analyzeLosslessTiming(overlap.blocks,overlap.records);
 assert.equal(mixed.complete,true);assert.equal(mixed.gain.checks.atLeastOneMillisecond,true);assert.equal(mixed.gain.checks.atLeastFivePercent,true);
 assert.equal(mixed.gain.checks.consistentlyLowerBlocks,false);assert.equal(mixed.gain.classification,'mixed');
 const slower=timingFixture({interval:index=>index===1||index===2?150:100}),pacing=analyzeLosslessTiming(slower.blocks,slower.records);
 assert.equal(pacing.complete,true);assert.equal(pacing.gain.checks.renderP95NoWorse,false);assert.equal(pacing.gain.qualified,false);assert.equal(pacing.gain.classification,'mixed');
 const regression=timingFixture({cpus:[20,22,22,20]}),bad=analyzeLosslessTiming(regression.blocks,regression.records);
 assert.equal(bad.complete,true);assert.equal(bad.gain.classification,'regression');
});

test('all scheduler callbacks remain recorded and skipped submissions cannot hide a render stall',()=>{
 const f=timingFixture(),rows=f.records.filter(row=>row.blockIndex===1);
 for(const row of rows.slice(1,4)){row.kind='scheduler-skip';row.renderCpuMs=null;row.renderIntervalMs=null;row.receipt=null;row.queries=[];}
 rows[4].renderIntervalMs=400;f.blocks[1].renderedRecords-=3;
 const result=analyzeLosslessTiming(f.blocks,f.records);
 assert.equal(result.complete,true);assert.equal(result.variants.candidate.scheduledRecords,902);assert.equal(result.variants.candidate.skippedRecords,3);
 assert.equal(result.variants.candidate.callbackIntervalMs.over250ms,0);assert.equal(result.variants.candidate.renderIntervalMs.over250ms,1);
 assert.equal(result.variants.candidate.renderIntervalMs.max,400);assert.equal(result.gain.checks.over250msNoGreater,false);assert.equal(result.gain.qualified,false);
});

test('a trailing long callback is retained rather than trimmed at the requested duration',()=>{
 const f=timingFixture({interval:(index,sequence)=>index===1&&sequence===450?350:100});
 const result=analyzeLosslessTiming(f.blocks,f.records);
 assert.equal(result.complete,true);assert.equal(result.blocks[1].overshootMs,268);assert.equal(result.blocks[1].callbackIntervalMs.over250ms,1);
 assert.equal(result.blocks[1].renderIntervalMs.over250ms,1);assert.equal(result.gain.qualified,false);
});

test('record loss, invalid samples, foreign windows, hidden intervals and output reductions fail closed',()=>{
 const mutations=[f=>{f.records[0].id=12;},f=>{f.records.splice(3,1);},f=>{f.records[2].renderCpuMs=NaN;},
  f=>{f.records[2].hidden=true;},f=>{f.records[2].focused=false;},f=>{f.records[2].queries[0].threw=true;},
  f=>{f.records[2].error='Shader error';},f=>{f.blocks[1].durationMs=40000;},f=>{f.blocks[1].variant='baseline';},
  f=>{f.records[2].receipt.anisotropy=8;},f=>{f.records[2].frameIntervalMs=50;},f=>{f.records[2].renderIntervalMs=50;},
  f=>{f.blocks[0].preBlockCompletion.completedAtMs=1000;}];
 for(const mutate of mutations){const f=timingFixture();mutate(f);const result=analyzeLosslessTiming(f.blocks,f.records);assert.equal(result.complete,false);assert.equal(result.gain.qualified,false);assert.equal(result.gain.classification,'incomplete');assert(result.errors.length>0);}
});

test('the warmed timing records must demonstrate the exact intended query mechanism and live validation',()=>{
 for(const mutate of [
  f=>{f.records[1].queries=f.records[1].queries.filter(q=>q.category!=='immutable-limit');},
  f=>{const row=f.records.find(r=>r.variant==='candidate');row.queries.push(query('immutable-extension','getExtension(EXT_color_buffer_float)'));},
  f=>{const row=f.records.find(r=>r.variant==='candidate');row.queries=row.queries.filter(q=>q.category!=='loss-check');},
  f=>{f.records[1].queries=f.records[1].queries.filter(q=>q.category!=='live-framebuffer');}
 ]){const f=timingFixture();mutate(f);const result=analyzeLosslessTiming(f.blocks,f.records);assert.equal(result.complete,false);assert.equal(result.gain.qualified,false);}
});

test('parity requires exact native dimensions, all paired hashes, nonempty features and a restored positive control',()=>{
 assert.equal(validateParityRows(parityFixture()).passed,true);
 for(const mutate of [rows=>{rows[0].changedPixels=1;},rows=>{rows[0].rgbaSha256s[2]='c'.repeat(64);},rows=>{rows[0].positiveControlPixels=0;},
  rows=>{rows[0].controlRestoredPixels=1;},rows=>{rows[0].sceneTriangles=[0,0,0,0];},rows=>{rows[2].receipt.width=3840;},rows=>{rows.pop();}]){
  const rows=parityFixture();mutate(rows);assert.equal(validateParityRows(rows).passed,false);
 }
});

test('cold initialization is retained equally and is separate from the warmed performance windows',()=>{
 const f=warmupFixture();assert.equal(validateLosslessWarmup(f.row,f.records).passed,true);
 const short=structuredClone(f);short.records.pop();assert.equal(validateLosslessWarmup(short.row,short.records).passed,false);
 const missing=structuredClone(f);missing.records[1].labels=[];assert.equal(validateLosslessWarmup(missing.row,missing.records).passed,false);
 const changed=structuredClone(f);changed.records[0].receipt.width=1920;assert.equal(validateLosslessWarmup(changed.row,changed.records).passed,false);
});

test('reader replacement must succeed with both refreshed categories; each mutable failure must be the expected one',()=>{
 const good=proofFixture();assert.equal(evaluateLosslessProof(good).technicalParity,true);assert.equal(evaluateLosslessProof(good).usefulGain,true);
 const missing=proofFixture(),reader=missing.guardRows.find(row=>row.id==='reader-replacement-candidate');reader.immutableLimitQueries=0;reader.immutableExtensionQueries=2;
 assert.equal(evaluateLosslessProof(missing).checks.mutableGuards,false);
 const wrong=proofFixture();wrong.guardRows[0].errorObserved='Unrelated renderer failure';assert.equal(evaluateLosslessProof(wrong).checks.mutableGuards,false);
 const stale=proofFixture();stale.restoration.candidateRequeried=false;assert.equal(evaluateLosslessProof(stale).checks.actualRestoration,false);
 const compile=proofFixture();compile.compileOnly=true;assert.equal(evaluateLosslessProof(compile).technicalParity,false);
 const display=proofFixture();display.info.canvasDisplay.width=1920;assert.equal(evaluateLosslessProof(display).checks.native4K,false);
});

test('actual browser timingBlock and newRow satisfy the contract under 100ms RAF delivery with unequal entry offsets',async()=>{
 const browser=await readFile(new URL('./seabreacher-lossless-proof-browser.ts',import.meta.url),'utf8');
 const scheduler=await readFile(new URL('../src/belle/frameBudget.ts',import.meta.url),'utf8');
 function declaration(source,name){
  const tree=ts.createSourceFile('fixture.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  const node=tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name);assert(node,'Missing actual function '+name);
  return node.getText(tree).replace(/^export\s+/,'');
 }
 // Only browser/environment operations are simulated. The two real browser
 // function bodies and the shipped frame-slot function are transpiled intact.
 const source=`const records=[],errors=[];let recordId=0,disposed=false,timingHandle=null,stopTiming=null;
 const requireTrue=(value,message)=>{if(!value)throw Error(message)};
 const errorText=error=>String(error);\n${declaration(browser,'newRow')}\n${declaration(browser,'timingBlock')}\n${declaration(scheduler,'rideFrameSlot')}`;
 const code=transformSync(source,{loader:'ts',target:'es2022'}).code;
 let now=100,raf=100,nextId=0;const pending=new Map();
 const functions=new Function('performance','requestAnimationFrame','cancelAnimationFrame','render','document','drainGpu','resize','canvas','innerWidth','innerHeight','devicePixelRatio',code+';return {timingBlock,records,errors};')(
  {now:()=>now},callback=>{const id=++nextId;pending.set(id,callback);return id;},id=>pending.delete(id),
  row=>{const cpu=row.variant==='baseline'?20:18;row.renderCpuMs=cpu;row.receipt=receipt();row.queries=queries(row.variant);now+=cpu;},
  {hidden:false,hasFocus:()=>true},async()=>({startedAtMs:now,completedAtMs:now}),()=>{},
  {clientWidth:3840,clientHeight:2160},3840,2160,1);
 const blocks=[];
 for(const [blockIndex,variant]of BLOCK_SEQUENCE.entries()){
  let settled=false,count=0;const task=functions.timingBlock({variant,blockIndex,durationMs:BLOCK_DURATION_MS}).then(result=>{settled=true;return result;});
  while(!settled){
   await Promise.resolve();
   if(pending.size){const [id,callback]=pending.entries().next().value;pending.delete(id);raf+=100;now=raf+(count===0?70:7);count++;callback(raf);}
   assert(count<1000,'Actual timing loop did not settle at the declared boundary');
  }
  const result=await task;blocks.push(result.block);
  assert.equal(result.records[0].frameIntervalMs,null);assert.equal(typeof result.records[0].id,'string');assert.equal(result.records.length,452);
  assert(result.records.at(-1).entryMs-result.block.startedAtMs>=45000);assert(result.records.at(-2).entryMs-result.block.startedAtMs<45000);
 }
 assert.deepEqual(functions.errors,[]);assert.equal(pending.size,0);
 const result=analyzeLosslessTiming(blocks,functions.records);assert.deepEqual(result.errors,[]);assert.equal(result.complete,true);assert.equal(result.gain.qualified,true);
});

test('actual context restoration waits for lost-event dispatch completion and retains timeout failures',async()=>{
 const browser=await readFile(new URL('./seabreacher-lossless-proof-browser.ts',import.meta.url),'utf8');
 const tree=ts.createSourceFile('fixture.ts',browser,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const declaration=name=>{const node=tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name);assert(node,'Missing actual function '+name);return node.getText(tree);};
 const restoration=declaration('restoreContext');
 async function simulate(body,{emitRestored=true}={}){
  let now=0,nextId=0,lost=false,restoreAllowed=false,invalidRestores=0,resizes=0;
  const tasks=new Map(),listeners=new Map(),order=[],timeoutDelays=[];
  const schedule=(callback,delay)=>{const id=++nextId;tasks.set(id,{callback,due:now+delay});return id;};
  const canvas={addEventListener(name,listener){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(listener);},
   removeEventListener(name,listener){listeners.get(name)?.delete(listener);}};
  async function dispatch(name){
   const event={defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
   for(const listener of [...(listeners.get(name)??[])])listener(event);
   // Hold simulated native dispatch open through all listener microtasks. The
   // separate fake task queue cannot run until this dispatch returns.
   await new Promise(resolve=>setImmediate(resolve));
   if(name==='webglcontextlost')restoreAllowed=event.defaultPrevented;
   order.push(name+'-complete');
  }
  const extension={loseContext(){lost=true;schedule(()=>dispatch('webglcontextlost'),0);},restoreContext(){
   order.push(restoreAllowed?'restore-allowed':'restore-too-early');
   if(!restoreAllowed){invalidRestores++;return;}
   if(emitRestored)schedule(()=>{lost=false;return dispatch('webglcontextrestored');},0);
  }};
  const gl={getExtension(name){assert.equal(name,'WEBGL_lose_context');return extension;},isContextLost:()=>lost};
  const code=transformSync(`const records=[],errors=[];let recordId=0,disposed=false,contextGeneration=0;
   const requireTrue=(value,message)=>{if(!value)throw Error(message)};const errorText=error=>String(error);
   ${declaration('newRow')}\n${body}`,{loader:'ts',target:'es2022'}).code;
  const functions=new Function('gl','canvas','renderer','performance','document','render','resize','drainGpu','setTimeout','clearTimeout','requestAnimationFrame',
   code+';return {restoreContext,records,errors,get generation(){return contextGeneration}};')(
   gl,canvas,{getContext:()=>gl},{now:()=>now},{hidden:false,hasFocus:()=>true},
   row=>{if(lost)row.error='Expected lost-context render rejection';else row.queries=[query('immutable-limit','limit'),query('immutable-extension','extension')];},
   ()=>resizes++,async()=>({startedAtMs:now,completedAtMs:now}),
   (callback,delay)=>{timeoutDelays.push(delay);return schedule(callback,delay);},id=>tasks.delete(id),callback=>schedule(()=>callback(now),16));
  let settled=false,result;const completion=functions.restoreContext().then(value=>{result=value;settled=true;});
  for(let turn=0;!settled&&turn<100;turn++){
   await Promise.resolve();
   if(tasks.size){const [id,task]=[...tasks].sort((a,b)=>a[1].due-b[1].due||a[0]-b[0])[0];tasks.delete(id);now=task.due;await task.callback();}
  }
  assert.equal(settled,true,'Restoration did not settle within the simulated event loop');await completion;
  assert.equal(tasks.size,0);assert([...listeners.values()].every(set=>set.size===0),'Event listeners leaked');
  assert.deepEqual(timeoutDelays.filter(delay=>delay>0),[30000,30000],'Both event waits must retain their 30-second timeout');
  return {result,functions,order,invalidRestores,resizes,now};
 }
 const good=await simulate(restoration);
 assert.equal(good.result.row.passed,true);assert.equal(good.invalidRestores,0);assert.equal(good.resizes,1);assert.equal(good.functions.generation,1);
 assert(good.order.indexOf('webglcontextlost-complete')<good.order.indexOf('restore-allowed'));
 assert.deepEqual(good.functions.errors,[]);assert.equal(good.result.records.length,6);
 assert(good.result.records.slice(0,2).every(row=>row.phase==='context-loss'&&row.error&&row.expectedError===true));
 assert.deepEqual(good.result.records.slice(2).map(row=>row.variant),BLOCK_SEQUENCE);
 assert(good.result.records.slice(2).every(row=>row.phase==='context-restored'&&row.error===null&&row.labels.includes('retained-restoration-warmup')));
 const microtaskOnly=restoration.replace('await new Promise<void>(resolve=>setTimeout(resolve,0));','await Promise.resolve();');
 assert.notEqual(microtaskOnly,restoration,'Regression control must remove the task boundary');
 const early=await simulate(microtaskOnly),missing=await simulate(restoration,{emitRestored:false});
 assert.equal(early.invalidRestores,1);assert.equal(missing.invalidRestores,0);
 for(const failed of [early,missing]){
  assert.equal(failed.result.row.passed,false);assert.equal(failed.result.row.restoredObserved,false);
  assert.equal(failed.result.row.baselineRequeried,false);assert.equal(failed.result.row.candidateRequeried,false);
  assert.match(failed.result.row.error,/webglcontextrestored timed out/);assert.equal(failed.functions.errors.length,1);
  assert.equal(failed.result.records.length,2);assert.equal(failed.functions.generation,0);assert.equal(failed.now,30000);
 }
});

test('actual native candidate guard refuses baseline-equivalent source before browser launch but permits compilation',async()=>{
 const source=await readFile(new URL('./seabreacher-lossless-proof.mjs',import.meta.url),'utf8');
 const tree=ts.createSourceFile('runner.mjs',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 const message='no active optimization candidate; cache reverted after native rejection';
 const body=tree.statements.find(node=>ts.isTryStatement(node))?.tryBlock;
 const guard=body?.statements.find(node=>ts.isIfStatement(node)&&node.getText(tree).includes(message));
 assert(guard,'Missing actual native candidate guard');
 const check=new Function('assert','compileOnly','readFile','effect','baselineBytes','return (async()=>{'+guard.getText(tree)+'})();');
 const baseline=Buffer.from('pinned effect');let reads=0;
 const readSame=async file=>{reads++;assert.equal(file,'effect.mjs');return Buffer.from(baseline);};
 await assert.rejects(check(assert,false,readSame,'effect.mjs',baseline),new RegExp(message));assert.equal(reads,1);
 await check(assert,true,readSame,'effect.mjs',baseline);assert.equal(reads,1,'Compile-only must not invoke the native candidate requirement');
 await check(assert,false,async()=>Buffer.from('declared candidate'),'effect.mjs',baseline);
 assert(source.indexOf(message)<source.indexOf('chromium.launch'),'Candidate rejection must precede any native browser launch');
});

test('native runner retains exact source binding, complete artifacts and strict unfavorable-result exit',async()=>{
 const source=await readFile(new URL('./seabreacher-lossless-proof.mjs',import.meta.url),'utf8');
 assert.match(source,/SEABREACHER_LOSSLESS_COMPILE_ONLY==='1'/);assert.match(source,/headless:false/);assert.match(source,/--use-angle=metal/);
 assert.match(source,/assert\.equal\(head,process\.env\.BELLE_WILDLIFE_SHA/);assert.match(source,/gitBytes\(SEABREACHER_LOSSLESS_BASELINE,effect\)/);
 assert.match(source,/export \{addBasin,addFish,destroyScene\}/);assert.match(source,/frameBudget\.ts.*shadowMatrixCache\.ts/);
 assert.match(source,/recordSource\(resolve\(game,'package-lock\.json'\),\{pinned:true\}\)/);
 assert.match(source,/installed-three-manifest\.json/);assert.match(source,/Browser-consumed bytes differ/);assert.match(source,/records\.ndjson/);
 assert(source.indexOf("api('warmup')")<source.indexOf("api('timingBlock'"));assert.match(source,/report\.passed=report\.result\.technicalParity&&report\.result\.usefulGain/);
 assert.match(source,/if\(report\.errors\.length\|\|\(!compileOnly&&!report\.passed\)\)process\.exitCode=1/);
 assert.doesNotMatch(source,/--use-angle=swiftshader|enable-unsafe|headless:true|page\.route|route\.fulfill/i);
});
