import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {installWildlifeInputObserver} from './wildlife-evidence-observer.mjs';

function fixture(){
 const listeners=new Map(),window={addEventListener(type,fn,capture=false){
  const entries=listeners.get(type)??[];entries.push({fn,capture});listeners.set(type,entries);
 }};
 const context=vm.createContext({window});
 const install=()=>vm.runInContext('('+installWildlifeInputObserver.toString()+')()',context);
 install();
 return {window,install,read:()=>({...window.__belleWildlifeInput}),
  event(type,{target=window,code='KeyW',isTrusted=true,bubbles=false}={}){
   for(const {fn,capture} of listeners.get(type)??[]){
    if(target===window||capture||bubbles)fn({target,code,isTrusted});
   }
  }};
}

test('ordinary settings and canvas focus transfers do not report a background interruption',()=>{
 const f=fixture();
 for(const target of [{id:'settings-open'},{id:'settings'},{id:'game'}])f.event('blur',{target});
 assert.equal(f.read().blurs,0);
 // Even a bubbled synthetic descendant blur cannot masquerade as window loss.
 f.event('blur',{target:{id:'game'},bubbles:true,isTrusted:false});
 assert.equal(f.read().blurs,0);
 f.event('blur');assert.equal(f.read().blurs,1);
 f.event('blur');assert.equal(f.read().blurs,2);
});

test('trusted held input and untrusted movement remain distinguishable after serialization',()=>{
 const f=fixture(),canvas={id:'game'};
 f.event('keydown',{target:canvas});f.event('keydown',{target:canvas});
 f.event('keyup',{target:canvas});
 f.event('keydown',{target:canvas,isTrusted:false});f.event('keyup',{target:canvas,isTrusted:false});
 f.event('keydown',{code:'KeyD'});
 assert.deepEqual(f.read(),{wDown:2,wUp:1,untrustedMovement:2,blurs:0});
});

test('receipts are detached, installation is idempotent, and application focus hooks remain intact',()=>{
 const f=fixture();let applicationBlurs=0;
 f.window.addEventListener('blur',()=>applicationBlurs++);
 const before=f.read();before.blurs=99;
 f.install();f.event('blur');f.event('keydown');
 assert.deepEqual(f.read(),{wDown:1,wUp:0,untrustedMovement:0,blurs:1});
 assert.equal(applicationBlurs,1);
 const descriptor=Object.getOwnPropertyDescriptor(f.window,'__belleWildlifeInput');
 assert.equal(descriptor.set,undefined);assert.equal(descriptor.configurable,false);
});

const source=await readFile(new URL('./wildlife-evidence.mjs',import.meta.url),'utf8');
test('GPU-complete observation retains the original frame threshold, default polling and two paint opportunities',async()=>{
 const body=source.slice(source.indexOf('async function gpuFence('),source.indexOf('async function capture('));
 const counts=[10,11,12,13],calls=[];let rafCalls=0,statusCalls=0;
 const gl={SYNC_GPU_COMMANDS_COMPLETE:1,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3,WAIT_FAILED:4,drawingBufferWidth:2560,drawingBufferHeight:1440,
  isContextLost:()=>false,fenceSync:(...args)=>{calls.push(['fenceSync',...args]);return 'sync';},flush:()=>calls.push(['flush']),
  clientWaitSync:(...args)=>{calls.push(['clientWaitSync',...args]);return ++statusCalls===1?0:2;},deleteSync:sync=>calls.push(['deleteSync',sync])};
 const browserContext=vm.createContext({canvas:{getContext:type=>{assert.equal(type,'webgl2');return gl;}},performance,
  requestAnimationFrame:callback=>{rafCalls++;queueMicrotask(callback);}});
 const page={locator:selector=>selector==='#seabreacher-review'?{isVisible:async()=>false}:selector==='#profile'?{
  getAttribute:async attribute=>{assert.equal(attribute,'data-active-frames');return String(counts.shift());},
 }:{evaluate:fn=>vm.runInContext('('+fn.toString()+')(canvas)',browserContext)}};
 const expect={poll:(read,options)=>{assert.equal(options,undefined,'Default polling cadence/deadline must stay intact');return {
  toBeGreaterThan:async threshold=>{assert.equal(threshold,12);while(await read()<=threshold)assert(counts.length,'The actual third new frame was never observed');},
 };}};
 const observe=new Function('page','expect','assert','performance',body+'\nreturn gpuFence;')(page,expect,assert,performance);
 const receipt=await observe();assert.deepEqual(receipt.counter.samples.map(row=>row.value),[11,12,13]);assert.equal(counts.length,0);
 assert.equal(receipt.paintOpportunities,2);assert.equal(rafCalls,3);assert.equal(receipt.completed,true);
 assert.equal(calls.filter(row=>row[0]==='fenceSync').length,1);assert.equal(calls.filter(row=>row[0]==='flush').length,1);assert.equal(calls.filter(row=>row[0]==='deleteSync').length,1);
 assert.equal(receipt.elapsedMs,receipt.fenceWaitMs+receipt.paintWaitMs);assert(receipt.counter.elapsedMs>=0&&receipt.totalMs>=receipt.counter.elapsedMs);
});

function captureFixture({before=true,after=true,postError=null,writeError=null,imageError=null,qualified=false,size={width:2560,height:1440},inspectionStates=null}={}){
 const body=source.slice(source.indexOf('async function capture('),source.indexOf('async function qualifyNativePng('));
 assert.match(body,/^async function capture\(/);
 const report={captureAttempts:[],screenshots:[],nativePngQualification:{qualified}},events=[],states=[{flying:before},{flying:after}],bytes=Buffer.from('original acquired PNG bytes');
 const acquire=async(_page,options)=>{events.push({kind:'acquire',options});if(imageError)throw Object.assign(imageError,{buffer:bytes,receipt:{mode:options.mode,failed:true}});return {buffer:bytes,receipt:{mode:options.mode}};};
 const write=async(path,buffer)=>{events.push({kind:'write',path,buffer});if(writeError)throw writeError;return {sha256:createHash('sha256').update(buffer).digest('hex'),writeMs:1};};
 const snapshot=async()=>{events.push({kind:'snapshot'});if(states.length===1&&postError)throw postError;return states.shift();};
 const inspection=inspectionStates?{read:async()=>{events.push({kind:'inspection'});return inspectionStates.shift();},assert:value=>assert.equal(value.lights,2,'Effective lamp lights changed')}:undefined;
 const capture=new Function('report','gpuFence','snapshot','page','viewport','resolve','output','assert','performance','captureNativePng','writeNativePng',body+'\nreturn capture;')(
  report,async()=>({completed:true,paintOpportunities:2,buffer:size}),snapshot,
  {locator:()=>({evaluate:async()=>{events.push({kind:'render'});return {drawCalls:'333'};}})},
  {width:2560,height:1440},(...parts)=>parts.join('/'),'fixture-output',assert,performance,acquire,write);
 return {report,events,bytes,capture:()=>capture('live-flight',s=>s.flying,size,inspection)};
}

test('actual capture retains a failed live-pose attempt and writes original bytes after the post-state',async()=>{
 for(const [before,after,passed] of [[true,false,false],[false,true,false],[true,true,true]]){
  const {report,events,bytes,capture}=captureFixture({before,after});
  if(passed)await capture();
  else await assert.rejects(capture(),new RegExp(before?'while capturing':'before GPU-complete capture'));
  assert.equal(report.captureAttempts.length,1);const receipt=report.captureAttempts[0];
  assert.equal(receipt.passed,passed);assert.equal(receipt.state.flying,before);assert.equal(receipt.after?.flying,before?after:undefined);
  assert.deepEqual(events.map(e=>e.kind),before?['snapshot','acquire','snapshot','render','write']:['snapshot']);
  if(before){assert.strictEqual(events.at(-1).buffer,bytes);assert.equal(receipt.png.mode,'playwright');assert.equal(receipt.write.sha256,createHash('sha256').update(bytes).digest('hex'));}
  assert.equal(report.screenshots.length,passed?1:0);
  assert(receipt.finishedAtMs>=receipt.startedAtMs);assert.equal(receipt.fence.completed,true);
  if(!passed)assert.match(receipt.error,/Requested pose changed/);
 }
});

test('post-snapshot, PNG-validation and write failures preserve acquired evidence without another capture',async()=>{
 for(const scenario of [{postError:Error('post observation failed')},{imageError:Error('wrong PNG dimensions')},{imageError:Error('wrong PNG dimensions'),postError:Error('post observation failed')},{writeError:Error('disk write failed')},{after:false,writeError:Error('disk also failed')}]){
  const {report,events,bytes,capture}=captureFixture(scenario);await assert.rejects(capture());
  const receipt=report.captureAttempts[0];assert.equal(receipt.passed,false);assert.equal(report.screenshots.length,0);
  assert.equal(events.filter(e=>e.kind==='acquire').length,1);assert.equal(events.filter(e=>e.kind==='write').length,1);
  assert.strictEqual(events.at(-1).buffer,bytes);assert(receipt.finishedAtMs>=receipt.startedAtMs);
  if(scenario.postError){assert.match(receipt.postError,/post observation failed/);if(!scenario.imageError)assert.match(receipt.error,/post observation failed/);assert.deepEqual(events.map(e=>e.kind),['snapshot','acquire','snapshot','write']);}
  if(scenario.imageError){assert.match(receipt.error,/wrong PNG dimensions/);assert.equal(receipt.png.failed,true);assert.deepEqual(events.map(e=>e.kind),['snapshot','acquire','snapshot','write']);}
  if(scenario.writeError)assert.match(receipt.writeError,/disk/);
  if(scenario.after===false)assert.match(receipt.error,/Requested pose changed while capturing/);
 }
});

test('fast capture requires qualification for the exact 1440p size; 4K and unqualified captures keep baseline',async()=>{
 for(const [qualified,size,mode]of [[false,{width:2560,height:1440},'playwright'],[true,{width:2560,height:1440},'cdp-fast'],[true,{width:3840,height:2160},'playwright'],[true,{width:1440,height:2560},'playwright']]){
  const f=captureFixture({qualified,size});await f.capture();
  assert.deepEqual(f.events.find(e=>e.kind==='acquire').options,{...size,mode});assert.equal(f.report.screenshots.length,1);
 }
});

test('optional rendered-state inspection brackets the acquired PNG and rejects a changed lamp hierarchy',async()=>{
 for(const [before,after,passed] of [[2,2,true],[0,2,false],[2,0,false]]){
  const f=captureFixture({inspectionStates:[{lights:before},{lights:after}]});
  if(passed)await f.capture();else await assert.rejects(f.capture(),/Effective lamp lights changed/);
  const receipt=f.report.captureAttempts[0];assert.equal(receipt.passed,passed);assert.equal(f.report.screenshots.length,passed?1:0);
  assert.equal(receipt.inspection.before.lights,before);assert.equal(receipt.inspection.after?.lights,before===2?after:undefined);
  assert.deepEqual(f.events.map(row=>row.kind),before===2?['snapshot','inspection','acquire','snapshot','inspection',...(after===2?['render']:[]),'write']:['snapshot','inspection']);
  if(!passed)assert.match(receipt.inspectionError,/Effective lamp lights changed/);
 }
});

test('buffer-bearing failures retain exactly one post-state and rendered-state inspection before writing',async()=>{
 const f=captureFixture({imageError:Error('wrong PNG dimensions'),postError:Error('post observation failed'),inspectionStates:[{lights:2},{lights:0}]});
 await assert.rejects(f.capture(),/wrong PNG dimensions/);
 const receipt=f.report.captureAttempts[0];assert.equal(receipt.passed,false);assert.equal(f.report.screenshots.length,0);
 assert.match(receipt.postError,/post observation failed/);assert.match(receipt.inspectionError,/Effective lamp lights changed/);assert.equal(receipt.inspection.after.lights,0);
 assert.deepEqual(f.events.map(row=>row.kind),['snapshot','inspection','acquire','snapshot','inspection','write']);
 assert.strictEqual(f.events.at(-1).buffer,f.bytes);
});

function qualificationFixture({firstPassed=true,proof={qualify:true},proofError=null,restoreError=null}={}){
 const body=source.slice(source.indexOf('async function qualifyNativePng('),source.indexOf('async function visit('));
 const bytes=Buffer.from('unchanged first screenshot'),events=[];
 const first={name:'01-full-world-after-90-seconds.png',passed:firstPassed,png:{mode:'playwright'},write:{sha256:createHash('sha256').update(bytes).digest('hex')}};
 const report={sourceHead:'exact-source',sourceVerified:true,renderer:{renderer:'ANGLE Metal'},captureAttempts:[first,{...first,name:'later-valid.png',passed:true}],performance:{input:{wUp:1},profile:{stopReason:'trusted-W-keyup'},passed:false}};
 let context;
 const calibration={context:()=>context,setViewportSize:async size=>events.push(['viewport',size]),bringToFront:async()=>events.push(['calibration-front']),close:async()=>events.push(['calibration-close'])};
 context={newPage:async()=>{events.push(['new-calibration']);return calibration;}};
 const runProof=async(page,options)=>{assert.strictEqual(page,calibration);assert.strictEqual(options.input,bytes);events.push(['proof']);if(proofError)throw proofError;return proof;};
 const qualify=new Function('report','viewport','motion','performance','createHash','assert','readFile','resolve','output','browser','page','runNativePngProof','focused','snapshot','gpuFence',body+'\nreturn qualifyNativePng;')(
  report,{width:2560,height:1440},'reduce',performance,createHash,assert,async path=>{assert.equal(path,'output/'+first.name);events.push(['read-first']);return bytes;},(...parts)=>parts.join('/'),'output',
  {version:async()=>'native-test-browser'},{context:()=>context},runProof,async()=>{events.push(['game-focused']);if(restoreError)throw restoreError;},async()=>({quality:'high',cap:60}),async()=>({buffer:{width:2560,height:1440}}));
 return {report,events,qualify};
}

test('native startup uses an explicit multi-page context with unchanged capture settings',async()=>{
 const bootstrap=source.slice(source.indexOf(' browser=await chromium.launch('),source.indexOf(' // Boot the same High/60'));
 const start=new Function('chromium','viewport','motion','return (async()=>{let browser,page;'+bootstrap+';return {browser,page};})();');
 for(const motion of ['reduce','no-preference']){
  const events=[],pages=[];let context;
  const makeContext=owned=>({newPage:async()=>{
   if(owned&&pages.length)throw Error('Please use browser.newContext()');
   const page={context:()=>context,setDefaultTimeout:value=>events.push(['timeout',value]),closed:false,close:async()=>{page.closed=true;}};
   pages.push(page);return page;
  }});
  const browser={newPage:async()=>{context=makeContext(true);return context.newPage();},
   newContext:async options=>{events.push(['context',options]);context=makeContext(false);return context;}};
  // Reproduce the actual rejected convenience-context contract, then execute
  // the shipped startup block. No browser rasterization is claimed by this test.
  const old=await browser.newPage();await assert.rejects(old.context().newPage(),/browser.newContext/);pages.length=0;
  const actual=await start({launch:async options=>{events.push(['launch',options]);return browser;}},{width:2560,height:1440},motion);
  const calibration=await actual.page.context().newPage();assert.strictEqual(calibration.context(),actual.page.context());
  assert.equal(pages.length,2);await calibration.close();assert.equal(actual.page.closed,false);
  assert.deepEqual(events,[['launch',{channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']}],
   ['context',{viewport:{width:2560,height:1440},deviceScaleFactor:1,reducedMotion:motion}],['timeout',180000]]);
 }
});

test('4K lamp inspection rejects local-glow-only evidence and retains all original optics requirements',async()=>{
 const body=source.slice(source.indexOf('function native4kLampInspection('),source.indexOf('async function visit('));
 const actual={mode:'cinematic-4k',width:3840,height:2160,displayWidth:3840,displayHeight:2160,screenSpaceTransmission:true,cockpitGlassVisible:true,
  anisotropy:16,shadowSize:2048,activeLampGlows:2,activeLampLights:2,lampVisibilityScope:'scene-ancestor-camera-layer (not pixel visibility)'};
 const page={locator:selector=>{assert.equal(selector,'#seabreacher-review');return {getAttribute:async name=>{assert.equal(name,'data-cinematic-receipt');return JSON.stringify(actual);}};}};
 const create=new Function('page','report','assert',body+'\nreturn native4kLampInspection;')(page,{renderer:{maxAnisotropy:16}},assert),on=create(2),off=create(0);
 const read=await on.read();assert.deepEqual(read,actual);on.assert(read);assert.throws(()=>off.assert(read));
 off.assert({...read,activeLampGlows:0,activeLampLights:0});
 for(const changed of [{activeLampLights:0},{activeLampGlows:0},{lampVisibilityScope:'local-visible'},{cockpitGlassVisible:false},
  {width:2560},{displayWidth:2560},{height:1440},{displayHeight:1440},{anisotropy:8},{shadowSize:1024},{screenSpaceTransmission:false},{mode:'cinematic-native'}]){
  assert.throws(()=>on.assert({...read,...changed}));
 }
});

test('same-browser PNG qualification preserves the frozen failed primary result and restores focus before enabling fast capture',async()=>{
 const f=qualificationFixture(),before=structuredClone(f.report.performance);await f.qualify();
 const receipt=f.report.nativePngQualification;assert.equal(receipt.qualified,true);assert.equal(receipt.selectedMode,'cdp-fast');
 assert.deepEqual(f.report.performance,before);assert.equal(receipt.primaryOutcomeSha256Before,receipt.primaryOutcomeSha256After);
 assert.deepEqual(f.events.map(e=>e[0]),['read-first','new-calibration','viewport','calibration-front','proof','calibration-close','game-focused']);
 assert.equal(receipt.motion,'reduce');assert.deepEqual(receipt.viewport,{width:2560,height:1440,dpr:1});
});

test('failed or unavailable PNG qualification never substitutes another fixture or enables the candidate',async()=>{
 for(const scenario of [{firstPassed:false},{proof:{qualify:false}},{proofError:Error('parity failed')},{restoreError:Error('game focus unavailable')}]){
  const f=qualificationFixture(scenario);
  if(scenario.restoreError)await assert.rejects(f.qualify(),/game focus unavailable/);else await f.qualify();
  const receipt=f.report.nativePngQualification;assert.equal(receipt.qualified,false);assert.equal(receipt.selectedMode,'playwright');
  if(scenario.firstPassed===false){assert.equal(f.events.some(e=>e[0]==='read-first'||e[0]==='new-calibration'),false);assert.match(receipt.error,/first completed original baseline/);}
  else assert.equal(f.events.filter(e=>e[0]==='proof').length,1);
  if(scenario.proofError)assert.match(receipt.error,/parity failed/);
  if(scenario.restoreError){assert.equal(receipt.status,'restore-failed');assert.match(receipt.restoreError,/game focus unavailable/);}
 }
});
