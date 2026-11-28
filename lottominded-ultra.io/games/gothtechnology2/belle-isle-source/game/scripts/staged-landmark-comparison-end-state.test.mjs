import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {projectContextDriver} from './staged-landmark-comparison-context-events.test.mjs';
import {COMPARISON_END_STATE_DEADLINE_MS,summarizeComparisonObserver,readComparisonEndState,captureComparisonEndState} from './staged-landmark-comparison-end-state.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const importLine="import {captureComparisonEndState} from './staged-landmark-comparison-end-state.mjs';\n";
const callLine='   report.endStateDiagnostic=await captureComparisonEndState(page,report);\n';
const footer="\n// The unchanged CI invocation also runs these separate post-run observation contracts.\nawait import('./staged-landmark-comparison-end-state.test.mjs');\n";
const originalDriverHash='ba540580fa2eea0b42d3460534858e62a870b92550148de52f5820abc0335776';
function projectDriver(source){
 source=projectContextDriver(source);
 for(const addition of ["import {installComparisonLiveness} from './staged-landmark-comparison-liveness.mjs';\n",'  await context.addInitScript(installComparisonLiveness);\n']){
  assert.equal(source.split(addition).length-1,1,'Each liveness-only addition must occur once');source=source.replace(addition,'');
 }
 assert.equal(hash(source),'f1a1960259c5f7375ca2c434598cb1935d758b948b91599250de08d00c4daa4a','An original #289 driver byte changed');
 for(const addition of [importLine,callLine])assert.equal(source.split(addition).length-1,1,'Each exact additive diagnostic line must occur once');
 const preceding="   try{report.finalObserver=await bounded(page.evaluate(()=>window.__landmarkComparisonObserver?.snapshot()),10_000,'Final renderer receipt');}catch(error){report.errors.push(String(error));}\n";
 assert(source.includes(preceding+callLine),'The observation must follow the unchanged original finalObserver call');
 const projected=source.replace(importLine,'').replace(callLine,'');
 assert.equal(hash(projected),originalDriverHash,'An original driver byte changed');
 return projected;
}
const copy=value=>JSON.parse(JSON.stringify(value));
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
function syntheticReport(passed=false){
 return {mode:'default',layout:'phone',sourceSha:'a'.repeat(40),sourceTree:'b'.repeat(40),phase:'synthetic-wait',passed,
  errors:passed?[]:['Retained synthetic original 90000 ms nextFrame timeout'],failedRequests:[],
  finalObserver:{ready:false,canArm:false,fresh:true,frame:55,captureWindow:{kind:'one-shot-native-pass-boundary',atMs:87150.4,
   afterSequence:55,afterRendererFrame:104,preparationInvalidPasses:1},captureInvalidPasses:0,invalidPasses:1,
   coverage:{renderer:true,render:true,direct:true,currentRenderHook:true,currentDirectHook:true},errors:[],
   latest:{sequence:55,valid:true,startedAtMs:78637.7,finishedAtMs:78643.8,rendererFrameBefore:103,rendererFrameAfter:104,
    canvas:{id:'game',width:390,height:844}}}};
}
/** Synthetic DOM/WebGL read doubles only. They are not native failure measurements. */
function browserHarness({lost=[false,false],prior=summarizeComparisonObserver(syntheticReport().finalObserver),failFocus=false}={}){
 const calls=[];
 const gl=Object.freeze({
  RENDERER:0x1f01,
  isContextLost(){calls.push('isContextLost');return lost[Math.min(calls.filter(x=>x==='isContextLost').length-1,lost.length-1)];},
  getParameter(key){calls.push(['getParameter',key]);assert.equal(key,0x1f01);return 'WebKit WebGL';},
  getContextAttributes(){calls.push('getContextAttributes');return {alpha:false,antialias:true,preserveDrawingBuffer:false};},
 });
 const node=(tag,id,extra={})=>Object.freeze({tagName:tag,id,hidden:false,textContent:'',getAttribute(){return null;},...extra});
 const canvas=node('CANVAS','game',{width:390,height:844,isConnected:true,getContext(name){calls.push(['getContext',name]);assert.equal(name,'webgl2');return gl;}});
 const profile=node('OUTPUT','profile',{textContent:'last published profile',dataset:Object.freeze({quality:'smooth',effectiveQuality:'smooth',frameCap:'30',activeFrames:'55'})});
 const map={'#game':canvas,'#profile':profile,'#quality':node('SELECT','quality',{value:'smooth'}),'#fps':node('SELECT','fps',{value:'30'}),
  '#pause':node('BUTTON','pause',{textContent:'Pause'}),'#settings':node('DIALOG','settings',{open:false}),'#guide':node('DIALOG','guide',{open:false})};
 const document=Object.freeze({
  readyState:'complete',visibilityState:'visible',hidden:false,wasDiscarded:false,activeElement:canvas,
  body:Object.freeze({classList:Object.freeze({contains(name){assert.equal(name,'at-start');return false;}})}),
  querySelector(selector){return map[selector]??null;},
  querySelectorAll(selector){assert.equal(selector,'dialog[open]');return [];},
  hasFocus(){if(failFocus)throw Error('Synthetic focus read failure');return true;},
 });
 const context=vm.createContext({document,performance:Object.freeze({now:()=>200000}),innerWidth:390,innerHeight:844,devicePixelRatio:1,
  __landmarkComparisonObserver:Object.freeze({frame:()=>55,ready:()=>false})});
 const read=vm.runInContext('('+readComparisonEndState.toString()+')',context);
 return {value:copy(read(freeze(prior))),calls,document,canvas,profile};
}

test('diagnostic projections preserve every #289/C3 driver and original contract-test byte',async()=>{
 const driver=await readFile(new URL('./staged-landmark-native-comparison.mjs',import.meta.url),'utf8');
 projectDriver(driver);
 for(const change of [
  driver.replace(importLine,''),driver.replace(callLine,''),driver.replace(callLine,callLine+callLine),
  driver.replace('timeout:90_000','timeout:91_000'),driver.replace('report.passed=false','report.passed=true'),
  driver.replace(callLine,callLine.replace('page,report','page,{...report}')),
 ])assert.throws(()=>projectDriver(change));
 const tests=await readFile(new URL('./staged-landmark-comparison-contract.test.mjs',import.meta.url),'utf8');
 assert(tests.endsWith(footer));assert.equal(tests.split(footer).length-1,1);
 assert.equal(hash(tests.slice(0,-footer.length)),'51f29f8bcb6fa679cc0ce7e25b0fb80ec0a42d806b45736116ee5bb2080f0cdc');
 for(const [file,expected] of [
  ['landmark-comparison-observer.mjs','b62f69d328341a005330f1837c992d4ab298e2a80a8c11df9a7bfa64ac9054e4'],
  ['staged-landmark-comparison-contract.mjs','072e9e58a98b5a86616359cb47c021d0435db72b1855321ea82e426f8df4ab69'],
 ])assert.equal(hash(await readFile(new URL('./'+file,import.meta.url))),expected);
});

// Retain the existing workflow command while exercising the separate init-script companion.
await import('./staged-landmark-comparison-liveness.test.mjs');

test('end-state read copies bounded existing UI/observer values and makes only allowed read calls',()=>{
 const {value,calls}=browserHarness();
 assert.equal(value.document.focused,true);assert.equal(value.document.hidden,false);
 assert.equal(value.observer.currentFrame,55);assert.equal(value.observer.originalFinalReceipt.frame,55);
 assert.equal(value.profile.dataset.frameCap,'30');assert.match(value.profile.freshness,/may be stale/);
 assert.equal(value.graphics.maskedRenderer,'WebKit WebGL');assert.equal(value.graphics.actualBackendDescription,null);
 assert.equal(value.unavailable.actualGpuPacingMode,null);
 assert.match(value.unavailable.loopCounters,/No existing public/);assert.match(value.unavailable.gpuPacingCounters,/No existing public/);
 assert.deepEqual(calls,[['getContext','webgl2'],'isContextLost',['getParameter',0x1f01],'getContextAttributes','isContextLost']);
 assert.deepEqual(value.observationErrors,[]);assert.equal(value.droppedObservationErrors,0);
});

test('lost context suppresses renderer/attribute queries and preserves the original frozen frame summary',()=>{
 const {value,calls}=browserHarness({lost:[true,true]});
 assert.equal(value.graphics.contextLostBefore,true);assert.equal(value.graphics.contextLostAfter,true);
 assert.equal(value.graphics.maskedRenderer,null);assert.equal(value.graphics.actualBackendDescription,null);
 assert.equal(value.graphics.contextAttributes,null);
 assert.deepEqual(calls,[['getContext','webgl2'],'isContextLost','isContextLost']);
 assert.equal(value.observer.originalFinalReceipt.captureWindow.afterSequence,55);
 assert.equal(value.observer.originalFinalReceipt.latest.rendererFrameAfter,104);
 assert.equal(value.observer.currentFrame,55);
});

test('context loss during the read discards earlier renderer/attribute values without guessing a backend',()=>{
 const {value}=browserHarness({lost:[false,true]});
 assert.equal(value.graphics.contextLostBefore,false);assert.equal(value.graphics.contextLostAfter,true);
 assert.equal(value.graphics.maskedRenderer,null);assert.equal(value.graphics.contextAttributes,null);
 assert.equal(value.graphics.actualBackendDescription,null);
});

test('missing original renderer/pass attestation never looks up a canvas context',()=>{
 for(const prior of [null,{coverage:{renderer:false}}, {coverage:{renderer:true},latest:{canvas:{id:'game'},rendererFrameAfter:0}},
  {coverage:{renderer:true},latest:{canvas:{id:'other'},rendererFrameAfter:104}}]){
  const {value,calls}=browserHarness({prior});assert.equal(value.graphics.contextLookup,'not-attempted');
  assert.deepEqual(calls,[]);assert.equal(value.graphics.contextLostBefore,null);
 }
});

test('an individual read failure remains explicitly unavailable while other existing evidence is retained',()=>{
 const {value}=browserHarness({failFocus:true});
 assert.equal(value.document,null);assert.equal(value.observer.currentFrame,55);
 assert.deepEqual(value.observationErrors,[{where:'document state',message:'Synthetic focus read failure'}]);
 assert.equal(value.graphics.contextLostAfter,false);
});

test('post-run success and evaluation rejection never rewrite either original verdict or errors',async()=>{
 for(const passed of [false,true])for(const rejects of [false,true]){
  const report=freeze(syntheticReport(passed)),before=copy(report);let calls=0;
  const page={evaluate(fn,arg){calls++;assert.equal(fn,readComparisonEndState);assert.deepEqual(arg,summarizeComparisonObserver(report.finalObserver));
   return rejects?Promise.reject(Error('Synthetic browser closed')):Promise.resolve({synthetic:true});}};
  const result=await captureComparisonEndState(page,report);
  assert.equal(calls,1);assert.deepEqual(report,before);assert.equal(result.affectsOriginalVerdict,false);
  assert.equal(result.boundary.originalPassedBeforeCleanup,passed);assert.equal(result.deadlineMs,5000);
  assert.equal(result.status,rejects?'unavailable':'available');
  assert.equal(result.observationError,rejects?'Synthetic browser closed':null);
 }
});

test('the separate five-second deadline returns unavailable without input, retry, or original result mutation',async()=>{
 assert.equal(COMPARISON_END_STATE_DEADLINE_MS,5000);
 const scheduled=[],cleared=[];let evaluateCalls=0;
 const context=vm.createContext({COMPARISON_END_STATE_DEADLINE_MS,summarizeComparisonObserver,readComparisonEndState,
  setTimeout(fn,ms){scheduled.push({fn,ms});return 17;},clearTimeout(id){cleared.push(id);}});
 const capture=vm.runInContext('('+captureComparisonEndState.toString()+')',context);
 const report=freeze(syntheticReport()),before=copy(report);
 const pending=capture({evaluate(){evaluateCalls++;return new Promise(()=>{});}},report);
 assert.equal(scheduled.length,1);assert.equal(scheduled[0].ms,5000);scheduled[0].fn();
 const result=await pending;assert.equal(evaluateCalls,1);assert.deepEqual(cleared,[17]);assert.deepEqual(report,before);
 assert.equal(result.status,'unavailable');assert.equal(result.browser,null);assert.equal(result.affectsOriginalVerdict,false);
 assert.match(result.observationError,/separate 5000 ms deadline/);
});

