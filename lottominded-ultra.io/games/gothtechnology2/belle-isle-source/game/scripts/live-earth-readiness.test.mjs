import test from 'node:test';
import assert from 'node:assert/strict';
import {STARTUP_TIMEOUT_MS,startupTerminalReceipt,waitForStartup,traceGraphicsStartup} from './live-earth-readiness.mjs';
import {runInNewContext} from 'node:vm';

test('graphics events survive reload and detach before native measurement without changing the original result',async()=>{
 for(const fail of [false,true]){
  const doc=dom({loading:'Preparing bridge materials'}),listeners=new Map(),receipt={};
  doc.addEventListener=(type,fn,options)=>{assert(options.capture&&options.passive);listeners.set(type,fn);};
  doc.removeEventListener=(type,fn,capture)=>{assert(capture);assert.equal(fn,listeners.get(type));listeners.delete(type);};
  let collect,install,context;
  const page={
   on(name,fn){assert.equal(name,'console');collect=fn;},
   off(name,fn){assert.equal(name,'console');assert.equal(collect,fn);collect=null;},
   async addInitScript(fn){install=fn;},
   async evaluate(fn){runInNewContext('('+fn.toString()+')()',context);}
  };
  const emit=(type,id='game')=>listeners.get(type)({type,target:{id},statusMessage:'x'.repeat(300),preventDefault(){assert.fail();}});
  const error=Error('original failure');
  const pending=traceGraphicsStartup(page,receipt,async()=>{
   for(const timeOrigin of [10,20]){
    listeners.clear();
    const window={};window.top=window;
    context={window,document:doc,performance:{timeOrigin,now:()=>8},console:{debug:line=>collect({type:()=>'debug',text:()=>line})}};
    runInNewContext('('+install.toString()+')()',context);
    emit('webglcontextlost','preview');
    emit(timeOrigin===10?'webglcontextlost':'webglcontextcreationerror');
   }
   emit('webglcontextrestored');
   assert.deepEqual(receipt.canvasEvents.map(e=>[e.timeOrigin,e.event]),[[10,'webglcontextlost'],[20,'webglcontextcreationerror'],[20,'webglcontextrestored']]);
   assert.equal(receipt.canvasEvents[0].loading,'Preparing bridge materials');
   assert.equal(receipt.canvasEvents[0].status.length,240);
   for(let i=0;i<30;i++)emit('webglcontextlost');
   if(fail)throw error;
   return 'renderer';
  });
  if(fail)await assert.rejects(pending,cause=>cause===error);
  else assert.equal(await pending,'renderer');
  assert.equal(collect,null);assert.equal(listeners.size,0);
  assert.equal(receipt.canvasEvents.length,16);assert(receipt.canvasTraceTruncated);
  assert(!receipt.canvasTraceUnavailable);
 }
});
test('a failed GPU fence keeps its own view and timings through a subsequent restoration failure',async()=>{
 let log;const receipt={};
 const page={on(name,fn){assert.equal(name,'console');log=fn;},off(name,fn){assert.equal(log,fn);log=null;},async addInitScript(){},async evaluate(){}};
 const first={x:421,z:628,fullLaunchDraw:true,depthWallMs:37,screenWallMs:480,fencePolls:3,fenceWallMs:3004};
 const restore={x:0,z:0,fullLaunchDraw:false,fenceWallMs:3010};
 const failure=Error('original failed mount');
 await assert.rejects(traceGraphicsStartup(page,receipt,async()=>{
  const emit=text=>log({type:()=>'error',text:()=>text});
  emit('another console event');emit('BELLE_WARMUP_TIMEOUT invalid');
  for(const item of [first,restore,restore])emit('BELLE_WARMUP_TIMEOUT '+JSON.stringify(item));
  throw failure;
 }),e=>e===failure);
 assert.equal(log,null);assert.deepEqual(receipt.gpuTimeouts,[first,restore]);
 assert.equal(receipt.timeoutTraceTruncated,true);assert.equal(receipt.timeoutTraceMalformed,true);
 assert.deepEqual(receipt.canvasEvents,[]);
});
function dom({state='loading',startLabel='Start exploring',disabled=true,atStart=true,loading='Preparing',mount=null,hasWelcome=true}={}){
 const elements={
  welcome:hasWelcome?{dataset:{state}}:null,
  start:{disabled},
  'start-label':{textContent:startLabel},
  loading:{textContent:loading},
  'start-hint':{textContent:'Hint'},
  'hover-hud':mount===null?null:{dataset:mount},
 };
 return {getElementById:key=>elements[key]??null,body:{classList:{contains:name=>name==='at-start'&&atStart}}};
}
test('initial preparation remains pending until genuine welcome readiness or a terminal error',()=>{
 assert.equal(startupTerminalReceipt('welcome',dom()),null);
 assert.equal(startupTerminalReceipt('welcome',dom({hasWelcome:false})),null);
 assert.equal(startupTerminalReceipt('welcome',dom({state:'ready'})).outcome,'ready');
 const failed=startupTerminalReceipt('welcome',dom({state:'error',loading:'Island could not load. GPU completion was not confirmed'}));
 assert.equal(failed.outcome,'failed');assert.equal(failed.reason,'welcome-error');
 assert.match(failed.loading,/GPU completion/);
});
test('ride selection distinguishes ongoing preparation, explicit retry, and entry',()=>{
 assert.equal(startupTerminalReceipt('ride',dom({state:'ready',disabled:true,startLabel:'Preparing one wheel…'})),null);
 assert.equal(startupTerminalReceipt('ride',dom({state:'ready',disabled:false,startLabel:'Start exploring'})),null);
 assert.equal(startupTerminalReceipt('ride',dom({state:'ready',disabled:false,startLabel:'Try starting again'})).reason,'selected-ride-retry');
 assert.equal(startupTerminalReceipt('ride',dom({state:'error'})).outcome,'failed');
 assert.equal(startupTerminalReceipt('ride',dom({state:'leaving',disabled:true,atStart:false})).reason,'ride-entered');
});
test('every genuine mount terminal is classified without treating failures as ready',()=>{
 assert.equal(startupTerminalReceipt('mount',dom({state:'leaving',atStart:false,mount:{mountState:'preparing'}})),null);
 for(const mountState of ['ready','failed','blocked','cancelled']){
  const result=startupTerminalReceipt('mount',dom({state:'leaving',atStart:false,mount:{mountState,mountStage:'draw',mountErrorCode:'RECEIPT_TEST'}}));
  assert.equal(result.outcome,mountState==='ready'?'ready':'failed');
  assert.equal(result.mount.mountState,mountState);
  assert.equal(result.mount.mountErrorCode,'RECEIPT_TEST');
 }
});
test('a terminal failure produces a single wait with the original 180-second pending deadline',async()=>{
 assert.equal(STARTUP_TIMEOUT_MS,180000);
 const terminal=startupTerminalReceipt('welcome',dom({state:'error'}));
 const calls=[],receipts=[];
 const page={async waitForFunction(fn,stage,options){
  calls.push({fn,stage,options});
  return {jsonValue:async()=>terminal,dispose:async()=>{}};
 }};
 await assert.rejects(waitForStartup(page,'welcome',receipts),/welcome-error/);
 assert.equal(calls.length,1);assert.equal(calls[0].fn,startupTerminalReceipt);
 assert.deepEqual(calls[0].options,{timeout:180000});
 assert.deepEqual(receipts,[terminal]);
});
test('a real ready receipt remains accepted without extending any timeout',async()=>{
 const terminal=startupTerminalReceipt('welcome',dom({state:'ready'}));
 const receipts=[];
 assert.equal(await waitForStartup({waitForFunction:async()=>({jsonValue:async()=>terminal,dispose:async()=>{}})},'welcome',receipts),terminal);
 assert.deepEqual(receipts,[terminal]);
});

test('failed fixed-phase startup still attempts a separate realtime flight context, with no accepted evidence',async()=>{
 // Exercise the actual harness's control flow in an isolated Node fixture.
 // Nothing here is a browser/GPU verification or a release screenshot.
 const {mkdtemp,mkdir,writeFile,copyFile,readFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {spawnSync}=await import('node:child_process');
 const root=await mkdtemp(join(tmpdir(),'live-earth-startup-regression-'));
 try{
  const game=join(root,'outer','game'),scripts=join(game,'scripts');
  await mkdir(scripts,{recursive:true});
  await mkdir(join(root,'node_modules','@playwright','test'),{recursive:true});
  await writeFile(join(root,'package.json'),'{}');
  await writeFile(join(root,'node_modules','@playwright','test','index.js'),`exports.chromium={};exports.expect={configure:()=>()=>{throw Error("Unexpected acceptance assertion after terminal failure")}};`);
  for(const file of ['live-earth-readiness.mjs','live-earth-evidence.mjs'])await copyFile(new URL(file,import.meta.url),join(scripts,file));
  await writeFile(join(scripts,'coop-static-server.mjs'),`export const createCoopStaticServer=()=>({listen(_port,_host,ok){ok()},address:()=>({port:1}),close(ok){ok()}});`);
  await writeFile(join(scripts,'gallery-renderer.mjs'),`
   import {writeFileSync} from 'node:fs';
   const events=[];
   export const galleryRenderer=()=>{throw Error('Terminal welcome failure must not reach renderer assertions')};
   export const launchGalleryBrowser=async()=>{
    const browser=events.filter(e=>e.event==='launch').length;
    events.push({event:'launch',browser});
    return {async newPage(){
    const index=events.filter(e=>e.event==='newPage').length;
    events.push({event:'newPage',index,browser});
    const welcome={dataset:{state:'error'}},start={disabled:false};
    const doc={getElementById:id=>id==='welcome'?welcome:id==='start'?start:id==='loading'?{textContent:'Fixture GPU failure'}:null,body:{classList:{contains:()=>true}}};
    return {
     setDefaultTimeout(){},on(){},off(){},async addInitScript(){},async goto(){},
     clock:{async setFixedTime(){events.push({event:'fixedClock',index})}},
     async route(){events.push({event:'route',index})},
     async waitForFunction(fn,stage,options){events.push({event:'startupWait',index,stage,timeout:options.timeout});return {jsonValue:async()=>fn(stage,doc),dispose:async()=>{}}},
     async evaluate(){return null},
     async screenshot(){throw Error('No synthetic screenshot in control-flow test')},
     context(){return {close:async()=>{events.push({event:'closeContext',index})}}},
    };
   },async close(){
    events.push({event:'closeBrowser',browser});
    writeFileSync(${JSON.stringify(join(root,'events.json'))},JSON.stringify(events));
   }};};
  `);
  const child=spawnSync(process.execPath,[join(scripts,'live-earth-evidence.mjs')],{encoding:'utf8',timeout:20000,env:{...process.env,LIVE_EARTH_DEVICE:'desktop',LIVE_EARTH_SOURCE_SHA:'1'.repeat(40)}});
  assert.equal(child.error,undefined);assert.equal(child.status,1,child.stderr||child.stdout);
  const report=JSON.parse(await readFile(join(game,'output','live-earth','desktop','report.json'),'utf8'));
  const events=JSON.parse(await readFile(join(root,'events.json'),'utf8'));
  assert.deepEqual(events.filter(e=>e.event==='newPage').map(e=>e.index),[0,1]);
  assert.deepEqual(events.filter(e=>e.browser!==undefined).map(e=>[e.event,e.browser]),[
   ['launch',0],['newPage',0],['closeBrowser',0],['launch',1],['newPage',1],['closeBrowser',1]
  ]);
  assert.deepEqual(events.filter(e=>e.event==='fixedClock'||e.event==='route').map(e=>e.index),[0,0]);
  assert.deepEqual(events.filter(e=>e.event==='startupWait').map(e=>[e.index,e.stage,e.timeout]),[[0,'welcome',180000],[1,'welcome',180000]]);
  assert.deepEqual(events.filter(e=>e.event==='closeContext').map(e=>e.index),[0,1]);
  assert.equal(report.passed,false);assert.deepEqual(report.images,[]);
  assert.equal(report.liveApi,null);assert.equal(report.flight.passed,false);
  assert.equal(report.phaseStartup.stages[0].reason,'welcome-error');
  assert.equal(report.flight.startupStages[0].reason,'welcome-error');
  assert.equal(report.phaseStartup.failureCapture.accepted,false);
  assert.equal(report.flight.failureCapture.accepted,false);
  const summary=JSON.parse(child.stdout.split('\n').find(s=>s.startsWith('Live Earth startup receipts ')).slice('Live Earth startup receipts '.length));
  assert.deepEqual(summary.phases,[]);assert.equal(summary.jetson,null);
  assert.deepEqual(summary.canvas.map(stage=>stage.events),[[],[]]);
  assert.match(report.errors[0],/Fixed phase evidence failed/);
 }finally{await rm(root,{recursive:true,force:true});}
});
