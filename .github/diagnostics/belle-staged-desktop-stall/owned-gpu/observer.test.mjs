import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {sha256} from '../contract.mjs';
import {LIMITS,parseSampleReport,inspectOwnedProcesses,readProcess} from './identity.mjs';
import {observeAsync,observeCompletion} from '../observer.mjs';
import {observeBefore,createGpuLifecycle,validateNativeWindow,verifyOwnedGpuEvidence,createOriginalGamePageBinding,validateOriginalGamePageReceipt} from './observer.mjs';

const flush=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};
function clock(){let time=100,id=0;const timers=new Map();return {now:()=>time,wall:()=>100000+time,
 setTimer:(fn,delay)=>{timers.set(++id,{fn,at:time+delay});return id;},clearTimer:key=>timers.delete(key),
 advance:ms=>{const target=time+ms;for(;;){const next=[...timers].filter(([,v])=>v.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;time=next[1].at;timers.delete(next[0]);next[1].fn();}time=target;}};}
class Child extends EventEmitter{connected=true;messages=[];send(value,callback){this.messages.push(value);callback?.();}unref(){}channel={unref(){}};}
function fixture(options={}){
 const timer=clock(),processes={processInfo:[{type:'browser',id:301},{type:'GPU',id:304}]};
 const original={status:'armed',stop:null,processesAtStart:processes,processesAtEnd:processes,
  pageEvidence:{markers:[{label:'profile-start-click',atMs:900},{label:'first-w-keydown',atMs:1000},{label:'w-keyup',atMs:91000}]},
  verdict:{collectionComplete:true,originalHarnessPassed:false}};
 const child=new Child(),saves=[];let launches=0;
 const lifecycle=createGpuLifecycle({original,output:'/synthetic-evidence',source:{head:'synthetic'},diagnosticSource:{head:'synthetic'},
  ...timer,prepare:async()=>({ids:{browser:301,gpu:304},currentProcessInfo:processes}),
  launch:()=>{launches++;return child;},persist:async value=>saves.push(JSON.parse(JSON.stringify(value))),...options});
 return {timer,original,child,lifecycle,saves,launches:()=>launches};
}
function finishSample(f){
 f.child.emit('message',{kind:'sample-close',exit:{code:0,signal:null}});
 f.child.emit('message',{kind:'finished',receipt:{status:'completed',errors:[],files:[{file:'sample.txt',bytes:10,nativeIdentity:{pid:304}}]}});
}

const desktop={viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'};
// Exact selected page options/order from the retained PR292 trace. Its raw GPU
// executable was not exported, and no path is invented by this fixture.
const retainedPr292PageCalls=[[],[desktop]];
const retainedPr292ObserverSha256='ffa3bc20de4dcc29e1a1c785c043bd9c00d861e188f2aafab01c63bfdc48ee3c';
function pageScenario(){
 const browser={},original={pages:[],targetAtStart:{targetInfo:{targetId:'synthetic-target',browserContextId:'synthetic-context',type:'page',
  url:'http://127.0.0.1:49190/?profile=1&locationPerf=1'}}},rows=[];
 const makePage=viewport=>{
  const context={browser:()=>browser},page={closed:false,currentUrl:'about:blank',actualViewport:viewport,
   context:()=>context,isClosed(){return this.closed;},url(){return this.currentUrl;},viewportSize(){return this.actualViewport;}};
  return page;
 };
 const probe=makePage({width:1280,height:720}),game=makePage({width:1440,height:900});
 const binding=createOriginalGamePageBinding(browser,original,rows);
 const entry=(args,observedGame)=>original.pages.push({options:args[0]??null,observedGame});
 const start=()=>{entry([],false);binding.observe(probe,[],browser);probe.closed=true;};
 const finish=()=>{entry([desktop],true);binding.observe(game,[desktop],browser);game.currentUrl=original.targetAtStart.targetInfo.url;return binding.assertCurrent();};
 return {browser,original,rows,probe,game,binding,entry,start,finish};
}

test('actual original probe-close-game ordering binds only the owned desktop page and preserves the preinstalled promise',async()=>{
 assert.match(retainedPr292ObserverSha256,/^[a-f0-9]{64}$/);
 assert.throws(()=>assert.deepEqual(retainedPr292PageCalls[0],[desktop]),'The retained PR292 first-call assertion failure must reproduce');
 const f=pageScenario(),queue=[f.probe,f.game],nativeCalls=[],originalPromises=[],errors=[];
 f.browser.newPage=function(...args){nativeCalls.push({receiver:this,args});return Promise.resolve(queue.shift());};
 // Use the unchanged original asynchronous wrapper, followed by the unchanged
 // completion wrapper used in the real installation. Native calls are mocked.
 observeAsync(f.browser,'newPage',{after:(_page,args)=>f.entry(args,args.length===1),onError:error=>errors.push(error)});
 const originalNewPage=f.browser.newPage;
 f.browser.newPage=function(...args){const value=Reflect.apply(originalNewPage,this,args);originalPromises.push(value);return value;};
 const selected=[];
 observeCompletion(f.browser,'newPage',{after:(page,args,receiver)=>selected.push(f.binding.observe(page,args,receiver)),onError:error=>errors.push(error)});
 const probePromise=f.browser.newPage(...retainedPr292PageCalls[0]);assert.equal(probePromise,originalPromises[0]);
 assert.equal(await probePromise,f.probe);f.probe.closed=true;
 const gamePromise=f.browser.newPage(...retainedPr292PageCalls[1]);assert.equal(gamePromise,originalPromises[1]);
 assert.equal(await gamePromise,f.game);await flush();
 assert.deepEqual(errors,[]);assert.deepEqual(selected,[null,f.game]);assert.deepEqual(nativeCalls.map(row=>row.args),retainedPr292PageCalls);
 assert(nativeCalls.every(row=>row.receiver===f.browser));
 f.game.currentUrl=f.original.targetAtStart.targetInfo.url;
 assert.equal(validateOriginalGamePageReceipt(f.rows,f.binding.assertCurrent(),f.original).pages,2);
});

test('page binding rejects wrong order, foreign receiver/context, open probe, changed viewport and target identity',()=>{
 const firstMutations=[f=>({page:f.probe,args:[desktop],receiver:f.browser}),
  f=>({page:f.probe,args:[],receiver:{}}),
  f=>{f.probe.context=()=>({browser:()=>({})});return {page:f.probe,args:[],receiver:f.browser};},
  f=>{f.probe.currentUrl='https://example.invalid/';return {page:f.probe,args:[],receiver:f.browser};}];
 for(const mutate of firstMutations){const f=pageScenario();const input=mutate(f);f.entry(input.args,false);assert.throws(()=>f.binding.observe(input.page,input.args,input.receiver));}
 for(const mutate of [f=>f.probe.closed=false,f=>f.game.actualViewport={width:1440,height:901},
  f=>f.game.context=()=>f.probe.context(),f=>f.game.context=()=>({browser:()=>({})}),
  f=>f.original.pages[1].observedGame=false,f=>f.original.pages[1].options={...desktop,deviceScaleFactor:2}]){
  const f=pageScenario();f.start();f.entry([desktop],true);mutate(f);assert.throws(()=>f.binding.observe(f.game,[desktop],f.browser));
 }
 const missing=pageScenario();missing.entry([desktop],true);assert.throws(()=>missing.binding.observe(missing.game,[desktop],missing.browser));
 const duplicate=pageScenario();duplicate.start();duplicate.finish();duplicate.entry([desktop],false);assert.throws(()=>duplicate.binding.observe(duplicate.game,[desktop],duplicate.browser));
 for(const mutate of [f=>f.game.actualViewport={width:1,height:1},f=>f.game.closed=true,
  f=>f.original.targetAtStart.targetInfo.url='http://127.0.0.1:49191/?profile=1&locationPerf=1',
  f=>delete f.original.targetAtStart.targetInfo.targetId,f=>f.game.context=()=>({browser:()=>f.browser})]){
  const f=pageScenario();f.start();f.finish();mutate(f);assert.throws(()=>f.binding.assertCurrent());
 }
});

test('archived page binding keeps concrete options, actual viewport and original target cross-links',()=>{
 const f=pageScenario();f.start();const start=f.finish();
 assert(validateOriginalGamePageReceipt(f.rows,start,f.original).verified);
 for(const change of [v=>v.rows.reverse(),v=>v.rows[0].argumentCount=1,v=>v.rows[1].viewport.width=900,
  v=>v.rows[1].originalEntry.observedGame=false,v=>v.rows[1].contextIsOwnedBrowser=false,v=>v.rows[1].probeClosedBeforeGame=false,
  v=>v.start.targetAtStart.targetInfo.targetId='different',v=>v.start.viewport.height=899,v=>v.start.url+='&other=1']){
  const value=structuredClone({rows:f.rows,start});change(value);assert.throws(()=>validateOriginalGamePageReceipt(value.rows,value.start,f.original));
 }
});

test('supplemental before-hook preserves exact receiver, arguments, promise and native exception',async()=>{
 const calls=[],promise=Promise.resolve('native'),nativeError=Error('native rejection');
 const owner={value:7,up(...args){calls.push({this:this.value,args});return promise;}};
 const restore=observeBefore(owner,'up',args=>calls.push({before:args}));
 assert.equal(owner.up('w'),promise);assert.deepEqual(calls,[{before:['w']},{this:7,args:['w']}]);restore();
 const failing={up(){throw nativeError;}};observeBefore(failing,'up',()=>{throw Error('observer');},()=>{});
 assert.throws(()=>failing.up('w'),error=>error===nativeError);
});

test('single native W lifecycle ignores heartbeats and retains original strict failure with complete separate capture',async()=>{
 const f=fixture(),before=JSON.stringify(f.original),exit=process.exitCode;
 f.lifecycle.downCompleted(['w']);await flush();assert.equal(f.launches(),1);
 f.timer.advance(100);f.child.emit('message',{kind:'sample-start',sample:{command:'/usr/bin/sample'},samplerPid:900});
 for(let i=0;i<200;i++)f.lifecycle.downCompleted(['w']);assert.equal(f.launches(),1);assert.equal(f.lifecycle.receipt.heartbeatCompletions,200);
 f.timer.advance(50000);finishSample(f);f.timer.advance(39900);f.lifecycle.upRequested(['w']);
 f.lifecycle.closeRequested('original-context-close');await f.lifecycle.finalize();
 assert.equal(f.lifecycle.receipt.status,'complete');assert.equal(f.lifecycle.receipt.containment.contained,true);
 assert.equal(f.lifecycle.receipt.originalResult.originalHarnessPassed,false);assert.equal(JSON.stringify(f.original),before);assert.equal(process.exitCode,exit);
 assert.equal(f.child.messages.filter(row=>row.type==='start').length,1);assert.equal(f.child.messages.filter(row=>row.type==='stop').length,0);
});

test('release before metadata completion prevents any sampler launch and is retained as unavailable',async()=>{
 let ready;const f=fixture({prepare:()=>new Promise(resolve=>{ready=resolve;})});
 f.lifecycle.downCompleted(['w']);f.lifecycle.upRequested(['w']);ready({ids:{browser:301,gpu:304}});await flush();
 assert.equal(f.launches(),0);assert.equal(f.lifecycle.receipt.status,'unavailable');await f.lifecycle.finalize();assert.equal(f.lifecycle.receipt.status,'unavailable');
});

test('early release signals only the owned sidecar before forwarding input and cannot claim containment',async()=>{
 const f=fixture();f.lifecycle.downCompleted(['w']);await flush();f.child.emit('message',{kind:'sample-start',sample:{},samplerPid:900});
 const calls=[],native=Promise.resolve();const keyboard={up(){calls.push('native');return native;}};
 observeBefore(keyboard,'up',args=>{f.lifecycle.upRequested(args);calls.push('sidecar');});
 assert.equal(keyboard.up('w'),native);assert.deepEqual(calls,['sidecar','native']);
 assert.equal(f.child.messages.at(-1).type,'stop');assert.equal(f.child.messages.at(-1).reason,'original-W-up');
 f.timer.advance(1);finishSample(f);await f.lifecycle.finalize();assert.equal(f.lifecycle.receipt.status,'unavailable');
 assert.match(f.lifecycle.receipt.finalValidationError,/closure.*before/);
});

test('start and total watchdogs never change original exit or extend native calls',async()=>{
 const late=fixture();late.lifecycle.downCompleted(['w']);await flush();late.timer.advance(5000);
 assert.equal(late.lifecycle.receipt.status,'unavailable');assert.equal(late.child.messages.at(-1).reason,'start-deadline');
 const hung=fixture();hung.lifecycle.downCompleted(['w']);await flush();hung.child.emit('message',{kind:'sample-start',sample:{},samplerPid:900});hung.timer.advance(60000);
 assert.equal(hung.lifecycle.receipt.status,'unavailable');assert.equal(hung.child.messages.at(-1).reason,'total-deadline');
 hung.lifecycle.upRequested(['w']);await hung.lifecycle.finalize();assert.equal(hung.original.verdict.originalHarnessPassed,false);
});

test('missing process access, unarmed capture and malformed original call stay supplemental failures',async()=>{
 const denied=fixture({prepare:async()=>{throw Error('permission denied');}});denied.lifecycle.downCompleted(['w']);await flush();assert.equal(denied.launches(),0);assert.match(denied.lifecycle.receipt.unsupported[0],/permission denied/);
 const unarmed=fixture();unarmed.original.status='starting';unarmed.lifecycle.downCompleted(['w']);await flush();assert.equal(unarmed.launches(),0);
 const changed=fixture();changed.lifecycle.downCompleted(['w',{delay:1}]);await flush();assert.equal(changed.launches(),0);assert.equal(changed.lifecycle.receipt.status,'unavailable');
});

test('trusted-window validator rejects missing markers, late closure, replaced GPU and invalid original trace',async()=>{
 const f=fixture();f.lifecycle.downCompleted(['w']);await flush();f.child.emit('message',{kind:'sample-start',sample:{},samplerPid:900});f.timer.advance(50000);finishSample(f);f.timer.advance(40000);f.lifecycle.upRequested(['w']);
 assert(validateNativeWindow(f.lifecycle.receipt,f.original).contained);
 for(const change of [v=>v.pageEvidence.markers.pop(),v=>v.processesAtEnd={processInfo:[{type:'browser',id:301},{type:'GPU',id:999}]},v=>v.verdict.collectionComplete=false]){
  const value=structuredClone(f.original);change(value);assert.throws(()=>validateNativeWindow(f.lifecycle.receipt,value));
 }
 const value=structuredClone(f.lifecycle.receipt);value.sampleClosedObservedHostMs=value.wUpRequestedHostMs;assert.throws(()=>validateNativeWindow(value,f.original));
});

test('native containment requires finite and monotonically ordered explicit host boundaries',async()=>{
 const f=fixture();f.lifecycle.downCompleted(['w']);await flush();f.timer.advance(1);
 f.child.emit('message',{kind:'sample-start',sample:{},samplerPid:900});f.timer.advance(50000);finishSample(f);f.timer.advance(39999);f.lifecycle.upRequested(['w']);
 const valid=f.lifecycle.receipt;assert(validateNativeWindow(valid,f.original).contained);
 for(const key of ['wDownCompletedHostMs','launchRequestedHostMs','sampleStartObservedHostMs','sampleClosedObservedHostMs','wUpRequestedHostMs']){
  for(const invalid of [undefined,null,NaN,Infinity,-Infinity,'100']){
   const value=structuredClone(valid);value[key]=invalid;assert.throws(()=>validateNativeWindow(value,f.original),/finite.*boundary/);
  }
 }
 for(const change of [
  value=>{value.launchRequestedHostMs=value.wDownCompletedHostMs-1;},
  value=>{value.sampleStartObservedHostMs=value.wDownCompletedHostMs-1;},
  value=>{value.launchRequestedHostMs=value.sampleStartObservedHostMs+1;},
  value=>{value.sampleClosedObservedHostMs=value.sampleStartObservedHostMs-1;},
  value=>{value.sampleStartObservedHostMs=value.sampleClosedObservedHostMs+1;},
  value=>{value.wUpRequestedHostMs=value.sampleClosedObservedHostMs;},
 ]){
  const value=structuredClone(valid);change(value);assert.throws(()=>validateNativeWindow(value,f.original));
 }
});

test('raw sampler validation detects tampering while a valid separate capture preserves original performance failure',async()=>{
 const evidence=await mkdtemp(resolve(tmpdir(),'owned-gpu-synthetic-')),capture=resolve(evidence,'capture'),directory=resolve(capture,'owned-gpu');
 try{
  await mkdir(directory,{recursive:true});
  const processes={processInfo:[{type:'browser',id:301},{type:'GPU',id:304}]};
  const browser={pid:301,ppid:290,uid:501,started:'Sat Nov 28 17:00:00 2026',executable:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',arguments:'Google Chrome --remote-debugging-pipe'};
  const gpu={pid:304,ppid:301,uid:501,started:'Sat Nov 28 17:00:01 2026',executable:'/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Versions/158/Helpers/Google Chrome Helper (GPU).app/Contents/MacOS/Google Chrome Helper (GPU)',arguments:'Google Chrome Helper (GPU) --type=gpu-process'};
  async function metadata(file,previous=null){
   let saved;
   const selected=await inspectOwnedProcesses({initial:processes,current:processes,uid:501,previous,
    read:(pid,record)=>readProcess(pid,async(_command,args)=>{
     const row=pid===301?browser:gpu;return {stdout:args.includes('comm=')?`${row.pid} ${row.ppid} ${row.uid} ${row.started} ${row.executable}\n`:row.arguments+'\n',stderr:''};
    },record),record:async value=>{saved=value;}});
   await writeFile(resolve(directory,file),JSON.stringify(saved));return selected;
  }
  const identity={...await metadata('process-metadata-before-launch.json'),currentProcessInfo:processes};
  const supervisorIdentity=await metadata('process-metadata-supervisor-before.json',identity);
  const afterIdentity=await metadata('process-metadata-after-sample.json',supervisorIdentity);
  const source={head:'synthetic-source'},diagnosticSource={head:'synthetic-diagnostic'};
  const original={source,diagnosticSource,processesAtStart:processes,processesAtEnd:processes,
   pageEvidence:{markers:[{label:'profile-start-click',atMs:900},{label:'first-w-keydown',atMs:1000},{label:'w-keyup',atMs:91000}]},
   verdict:{collectionComplete:true,originalHarnessPassed:false}};
  const page=pageScenario();page.start();const pageBindingAtStart=page.finish();
  Object.assign(original,{pages:page.original.pages,targetAtStart:page.original.targetAtStart});
  const sample='Process: Google Chrome Helper (GPU) [304]\nParent Process: Google Chrome [301]\nCall graph:\n    synthetic stack\nBinary Images:\n    synthetic image\n';
  const files=[];
  for(const name of ['sample.stdout.log','sample.stderr.log','sample.txt']){const bytes=Buffer.from(name==='sample.txt'?sample:'');await writeFile(resolve(directory,name),bytes);
   files.push({file:name,bytes:bytes.length,sha256:sha256(bytes),...(name==='sample.txt'?{nativeIdentity:parseSampleReport(sample,identity),processIdentityAfter:afterIdentity,processMetadataFile:'process-metadata-after-sample.json'}:{})});}
  const supervisor={status:'completed',errors:[],limits:LIMITS,files,preparation:{identity:supervisorIdentity,processMetadataFile:'process-metadata-supervisor-before.json'},sample:{command:'/usr/bin/sample',args:['304','50','10','-f',resolve(directory,'sample.txt')]}};
  const receipt={status:'complete',source,diagnosticSource,identity,supervisor,pageCalls:page.rows,pageBindingAtStart,limits:LIMITS,errors:[],wDownCompletedHostMs:10,launchRequestedHostMs:11,
   sampleStartObservedHostMs:12,sampleClosedObservedHostMs:50011,wUpRequestedHostMs:90010};
  const originalBytes=JSON.stringify(original);await writeFile(resolve(capture,'trace-evidence.json'),originalBytes);
  await writeFile(resolve(directory,'observer.json'),JSON.stringify(receipt));await writeFile(resolve(directory,'supervisor.json'),JSON.stringify(supervisor));
  const result=await verifyOwnedGpuEvidence(evidence);assert.equal(result.passed,true);assert.equal(result.originalHarnessPassed,false);
  assert.equal(await readFile(resolve(capture,'trace-evidence.json'),'utf8'),originalBytes);
  await writeFile(resolve(directory,'sample.txt'),sample+'tampered');await assert.rejects(verifyOwnedGpuEvidence(evidence),/unavailable/);
  assert.equal(JSON.parse(await readFile(resolve(evidence,'owned-gpu-validation.json'),'utf8')).passed,false);
  assert.equal(await readFile(resolve(capture,'trace-evidence.json'),'utf8'),originalBytes);
  await writeFile(resolve(directory,'sample.txt'),sample);
  const metadataPath=resolve(directory,'process-metadata-before-launch.json'),rawMetadata=await readFile(metadataPath,'utf8');
  const altered=JSON.parse(rawMetadata);altered.queries.reverse();await writeFile(metadataPath,JSON.stringify(altered));
  await assert.rejects(verifyOwnedGpuEvidence(evidence),/unavailable/);
  await writeFile(metadataPath,rawMetadata);assert.equal((await verifyOwnedGpuEvidence(evidence)).processMetadata.length,3);
 }finally{await rm(evidence,{recursive:true,force:true});}
});

test('metadata persistence failure is unavailable before sampler launch and cannot alter the original verdict',async()=>{
 let reads=0;
 const f=fixture({prepare:()=>inspectOwnedProcesses({initial:{processInfo:[]},current:{processInfo:[]},uid:501,
  read:async()=>{reads++;throw Error('must not run');},record:async()=>{throw Error('synthetic metadata write failure');}})});
 const unchanged=JSON.stringify(f.original);
 f.lifecycle.downCompleted(['w']);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.launches(),0);assert.equal(reads,0);assert.equal(f.lifecycle.receipt.status,'unavailable');
 assert.match(f.lifecycle.receipt.unsupported[0],/metadata write failure/);assert.equal(JSON.stringify(f.original),unchanged);
});

test('setup correction preserves the exact PR292 lifecycle, sampler supervisor and all numeric limits',async()=>{
 const observer=await readFile(new URL('./observer.mjs',import.meta.url),'utf8');
 const supervisor=await readFile(new URL('./supervisor.mjs',import.meta.url),'utf8');
 const select=(text,start,end)=>{assert.equal(text.split(start).length,2);assert.equal(text.split(end).length,2);return text.slice(text.indexOf(start),text.indexOf(end));};
 assert.equal(sha256(Buffer.from(select(observer,'export function createGpuLifecycle(','export function installOwnedGpuStackObserver('))),
  'a1549ae75ec30fa75498158f383b0a8cb15f86d225cabf7f1ec7aa71de3a058a');
 assert.equal(sha256(Buffer.from(select(supervisor,'export function createSampleSupervisor(','async function nativeAdapters('))),
  'c98a18b822cf5e91979c277f4df0f14c83de7d7273b4b07b416253dd96d18a34');
 assert.deepEqual(LIMITS,{sampleSeconds:50,sampleIntervalMs:10,startDeadlineMs:5000,supervisorDeadlineMs:55000,totalDeadlineMs:60000,
  killGraceMs:250,metadataTimeoutMs:2000,maximumMetadataBytes:65536,maximumOutputBytes:32*1024*1024});
});
