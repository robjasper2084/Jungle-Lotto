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
 const body=source.slice(source.indexOf('async function capture('),source.indexOf('function native4kLampInspection('));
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

test('static qualification cannot enable the rejected CDP method for any live size',async()=>{
 for(const [qualified,size,mode]of [[false,{width:2560,height:1440},'playwright'],[true,{width:2560,height:1440},'playwright'],[true,{width:3840,height:2160},'playwright'],[true,{width:1440,height:2560},'playwright']]){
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

test('live rejection preserves its native provenance and never repeats the unchanged static comparison',()=>{
 const statement=source.slice(source.indexOf('const report={schema:'),source.indexOf('await mkdir(output,'));
 for(const motion of ['reduce','no-preference']){
  const report=new Function('viewport','motion',statement+'\nreturn report;')({width:2560,height:1440},motion);
  const value=report.nativePngQualification;assert.equal(value.status,'rejected-for-live-capture');assert.equal(value.qualified,false);assert.equal(value.selectedMode,'playwright');
  assert.equal(value.rejection.run,47434234204);assert.equal(value.rejection.source,'cdbce51ea1a8eee28f71806238e048c3cbd5ee1f');
  assert.deepEqual(value.rejection.expected,{width:2560,height:1440});assert.deepEqual(value.rejection.observed,{width:2562,height:597});assert.equal(value.rejection.failedAttemptsPerMotion,9);
  assert.deepEqual(report.rockTraversalObservations,[]);
 }
 assert.doesNotMatch(source,/runNativePngProof|qualifyNativePng/);
});
