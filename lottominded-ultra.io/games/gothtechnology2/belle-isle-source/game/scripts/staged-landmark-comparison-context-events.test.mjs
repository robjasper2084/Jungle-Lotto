import {projectSettingsDriver} from './staged-landmark-settings-trace-source.mjs';
import './staged-landmark-settings-trace.test.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {installComparisonContextEvents,contextDiagnosticPassed,CONTEXT_EVENT_LIMITS} from './staged-landmark-comparison-context-events.mjs';

function fixture({send=async()=>({}),phase=()=> 'configure-settings',onFailure=null,offFailure=null}={}){
 const client=new EventEmitter(),page=new EventEmitter(),browser=new EventEmitter(),calls=[],timers=[];let clock=100;
 client.send=(...args)=>{calls.push(args);return send(...args);};
 for(const [name,host]of [['client',client],['page',page],['browser',browser]]){
  const on=host.on,off=host.off;
  host.on=function(event,listener){if(onFailure?.(name,event))throw Error('Listener installation failed');return on.call(this,event,listener);};
  host.off=function(event,listener){if(offFailure?.(name,event))throw Error('Listener removal failed');return off.call(this,event,listener);};
 }
 const options={client,page,browser,source:{head:'a'.repeat(40),tree:'b'.repeat(40)},phase,now:()=>++clock,wall:()=>1795890000000+clock,
  setTimer(fn,ms){const timer={fn,ms,cleared:false};timers.push(timer);return timer;},clearTimer(timer){timer.cleared=true;}};
 return {client,page,browser,calls,timers,start:()=>installComparisonContextEvents(options),install:async()=>{const c=installComparisonContextEvents(options);await c.ready;return c;}};
}
const boundary={phase:'aquarium-travel-to-entrance',originalPassedBeforeCleanup:false,afterOriginalEndState:true};

export function projectContextDriver(source){
 source=projectSettingsDriver(source);
 const replacements=[
  ["import {installComparisonContextEvents,contextDiagnosticPassed} from './staged-landmark-comparison-context-events.mjs';\n",''],
  ['let browser,context,page,client,contextEvents,stopped=false,timer;','let browser,context,page,client,stopped=false,timer;'],
  ['  contextEvents=installComparisonContextEvents({client,page,browser,source:{head:sourceSha,tree:sourceTree},phase:()=>report.phase});await contextEvents.ready;\n',''],
  ["  report.contextEventDiagnostic=contextEvents?.snapshotAndStop({phase:report.phase,originalPassedBeforeCleanup:report.passed,afterOriginalEndState:true})??\n   {diagnosticOnly:true,affectsOriginalVerdict:false,passed:false,status:'unavailable',reason:'The original owned game-page session was not available'};\n  report.diagnosticCollectionPassed=contextDiagnosticPassed(report);\n",''],
  ['  result.diagnosticCollectionPassed=result.modes.length===2&&result.modes.every(contextDiagnosticPassed);\n',''],
  [',diagnosticCollectionPassed:result.diagnosticCollectionPassed',''],
  ['if(!result.automatedEvidencePassed||!result.diagnosticCollectionPassed)process.exitCode=1;','if(!result.automatedEvidencePassed)process.exitCode=1;'],
 ];
 for(const [before,after]of replacements){assert.equal(source.split(before).length-1,1,'Reviewed integration token changed');source=source.replace(before,after);}
 assert.equal(createHash('sha256').update(source).digest('hex'),'02a9d78ee623f7ecc3cffe0b3b732d3bb497957a2aaf5d12461c6b0ffbd7103a');
 return source;
}

test('the existing owned session receives only read-only domain enables and every raw JSON event field survives',async()=>{
 const f=fixture(),originalError=()=>{},originalLog=()=>{};f.page.on('crash',originalError);f.client.on('Log.entryAdded',originalLog);
 const c=await f.install();assert.deepEqual(f.calls,[['Log.enable'],['Runtime.enable'],['Inspector.enable']]);
 assert.equal(f.timers.length,1);assert.equal(f.timers[0].ms,1000);assert.equal(f.timers[0].cleared,true);
 const raw={entry:{source:'rendering',level:'warning',text:'GPU loss \n原文\u0000end',timestamp:1795890000.125,url:'http://127.0.0.1/',
  args:[{type:'object',objectId:'opaque-17',preview:{type:'object',description:'Object',overflow:false,properties:[{name:'reason',type:'string',value:'device lost'}]}}],
  stackTrace:{callFrames:[{functionName:'original',scriptId:'7',url:'asset.js',lineNumber:8,columnNumber:13}]},unknownFutureField:{preserved:true}}};
 const saved=structuredClone(raw);f.client.emit('Log.entryAdded',raw);raw.entry.text='later mutation';
 f.client.emit('Runtime.consoleAPICalled',{type:'warning',args:[{type:'string',value:'all severities'}],executionContextId:4,timestamp:1795890001.5});
 f.client.emit('Inspector.targetCrashed');f.client.emit('Inspector.detached',{reason:'Render process gone'});f.client.emit('Inspector.targetReloadedAfterCrash');
 f.page.emit('crash',f.page);f.browser.emit('disconnected',f.browser);
 const r=c.snapshotAndStop(boundary);assert.equal(r.passed,true);assert.equal(r.events.length,7);assert.deepEqual(r.events[0].raw,saved);
 assert.equal(r.events[2].parametersPresent,false);assert.deepEqual(r.events[3].raw,{reason:'Render process gone'});
 assert.equal(r.events.every(e=>e.phase==='configure-settings'),true);assert.equal(r.listenerRegistrations.length,7);assert.equal(r.listenerRemovals.length,7);
 assert.equal(f.client.listenerCount('Log.entryAdded'),1);assert.equal(f.client.listeners('Log.entryAdded')[0],originalLog);
 assert.equal(f.page.listenerCount('crash'),1);assert.equal(f.page.listeners('crash')[0],originalError);
 assert.equal(f.browser.listenerCount('disconnected'),0);assert.equal(r.affectsOriginalVerdict,false);assert.equal(r.browserProcessSnapshots,null);
});

test('snapshots stop before teardown and remain immutable and idempotent without detaching the shared session',async()=>{
 const f=fixture(),c=await f.install();f.client.emit('Inspector.targetCrashed');const r=c.snapshotAndStop(boundary),original=structuredClone(r);
 f.client.emit('Log.entryAdded',{entry:{text:'after browser cleanup'}});f.page.emit('crash');f.browser.emit('disconnected');
 r.events[0].event='mutated';r.source.head='changed';assert.deepEqual(c.snapshotAndStop({originalPassedBeforeCleanup:true}),original);
 assert.equal(f.calls.length,3);assert.equal(f.client.listenerCount('Inspector.targetCrashed'),0);
});

test('one rejected CDP enable records the partial setup and fails only the separate diagnostic gate',async()=>{
 const f=fixture({send:async method=>{if(method==='Runtime.enable')throw Error('Unsupported Runtime domain');return{};}}),c=await f.install();
 f.client.emit('Log.entryAdded',{entry:{text:'still preserve available logs'}});const r=c.snapshotAndStop(boundary);
 assert.equal(r.passed,false);assert.equal(r.setup.status,'failed');assert.deepEqual(r.setup.commands.map(c=>c.status),['enabled','failed','enabled']);
 assert.equal(r.events.length,1);assert.equal(r.totals.errors,1);assert.match(r.errors[0].message,/Unsupported Runtime domain/);
 assert.equal(r.boundary.originalPassedBeforeCleanup,false);assert.equal(r.affectsOriginalVerdict,false);
});

test('a pending setup ends at its original fixed diagnostic bound; late resolution does not alter the stopped receipt',async()=>{
 const resolves=[],f=fixture({send:()=>new Promise(resolve=>resolves.push(resolve))}),installing=f.install();
 assert.equal(f.timers[0].ms,CONTEXT_EVENT_LIMITS.setupDeadlineMs);f.timers[0].fn();const c=await installing;
 const r=c.snapshotAndStop(boundary);assert.equal(r.setup.status,'timed-out');assert.equal(r.passed,false);assert.equal(r.totals.errors,1);
 for(const resolve of resolves)resolve({});await Promise.resolve();await Promise.resolve();assert.deepEqual(c.snapshotAndStop(boundary),r);
 assert.deepEqual(f.calls,[['Log.enable'],['Runtime.enable'],['Inspector.enable']]);
});

test('an original mode ending during setup stops its listeners and diagnostic wait synchronously before late CDP completion',async()=>{
 const resolves=[],f=fixture({send:()=>new Promise(resolve=>resolves.push(resolve))}),c=f.start();
 const r=c.snapshotAndStop(boundary);assert.equal(r.setup.status,'stopped-before-setup-completed');assert.equal(r.passed,false);
 assert.equal(f.timers[0].cleared,true);assert.equal(f.client.listenerCount('Log.entryAdded'),0);assert.equal(f.page.listenerCount('crash'),0);assert.equal(f.browser.listenerCount('disconnected'),0);
 let completed=false;c.ready.then(()=>{completed=true;});await c.ready;assert.equal(completed,true);
 for(const resolve of resolves)resolve({});await Promise.resolve();await Promise.resolve();assert.deepEqual(c.snapshotAndStop(boundary),r);
});

test('listener installation failures preserve other subscriptions but cannot report a complete diagnostic',async()=>{
 const f=fixture({onFailure:(host,event)=>host==='client'&&event==='Inspector.targetCrashed'}),c=await f.install();
 f.client.emit('Inspector.detached',{reason:'test reason'});const r=c.snapshotAndStop(boundary);
 assert.equal(r.passed,false);assert.equal(r.listenerRegistrations.length,6);assert.equal(r.events.length,1);assert.match(r.errors[0].message,/installation failed/);
 assert.equal(f.client.listenerCount('Inspector.detached'),0);
});

test('listener removal failures stay explicit and stopped handlers cannot retain teardown events',async()=>{
 const f=fixture({offFailure:(host,event)=>host==='client'&&event==='Log.entryAdded'}),c=await f.install();
 const r=c.snapshotAndStop(boundary);assert.equal(r.passed,false);assert.equal(r.listenerRemovals.filter(x=>!x.removed).length,1);
 f.client.emit('Log.entryAdded',{entry:{text:'late'}});assert.deepEqual(c.snapshotAndStop(boundary),r);
});

test('event-count and per-event byte overflow are explicit failures and never truncated accepted payloads',async()=>{
 const f=fixture(),c=await f.install();for(let i=0;i<4097;i++)f.client.emit('Inspector.targetCrashed');
 const r=c.snapshotAndStop(boundary);assert.equal(r.events.length,4096);assert.equal(r.overflow.events,1);assert.equal(r.passed,false);assert.equal(r.totals.eventsReceived,4097);
 const g=fixture(),d=await g.install();g.client.emit('Log.entryAdded',{entry:{text:'x'.repeat(CONTEXT_EVENT_LIMITS.eventBytes)}});
 const s=d.snapshotAndStop(boundary);assert.equal(s.events.length,0);assert.equal(s.overflow.events,1);assert(s.overflow.payloadBytes>CONTEXT_EVENT_LIMITS.eventBytes);assert.equal(s.passed,false);
});

test('the total stored-record byte cap is enforced without filtering or changing the retained raw records',async()=>{
 const f=fixture(),c=await f.install(),raw={entry:{text:'x'.repeat(200000)}};
 for(let i=0;i<20;i++)f.client.emit('Log.entryAdded',raw);
 const r=c.snapshotAndStop(boundary);assert(r.totals.storedRecordBytes<=CONTEXT_EVENT_LIMITS.storedRecordBytes);assert.equal(r.events.length,10);assert.equal(r.overflow.events,10);
 assert(r.events.every(e=>e.raw.entry.text===raw.entry.text));assert.equal(r.passed,false);
});

test('serialization and phase read errors are bounded diagnostic failures and never throw into the original emitter',async()=>{
 const f=fixture(),c=await f.install(),cycle={};cycle.self=cycle;
 for(let i=0;i<40;i++)assert.doesNotThrow(()=>f.client.emit('Log.entryAdded',cycle));
 const r=c.snapshotAndStop(boundary);assert.equal(r.totals.errors,40);assert.equal(r.errors.length,32);assert.equal(r.overflow.errors,8);assert.equal(r.passed,false);
 const g=fixture({phase:()=>{throw Error('phase unavailable');}}),d=await g.install();assert.doesNotThrow(()=>g.client.emit('Inspector.targetCrashed'));
 const s=d.snapshotAndStop(boundary);assert.equal(s.passed,false);assert.equal(s.totals.errors,1);assert.match(s.errors[0].message,/phase unavailable/);
});

test('diagnostic collection completeness never changes or substitutes for an original success or failure',()=>{
 const receipt={contextEventDiagnostic:{passed:true},endStateDiagnostic:{status:'available',browser:{liveness:{contextEventDetailsPassed:true,coverage:{existingContext:true},errors:[],dropped:{errors:0}}}}};
 for(const passed of [true,false]){
  const report={...structuredClone(receipt),passed,errors:passed?[]:['original90secondtimeout']},before=structuredClone(report);
  assert.equal(contextDiagnosticPassed(report),true);assert.deepEqual(report,before);
  for(const mutate of [r=>{r.contextEventDiagnostic.passed=false;},r=>{r.endStateDiagnostic.status='unavailable';},r=>{r.endStateDiagnostic.browser.liveness.contextEventDetailsPassed=false;},r=>{r.endStateDiagnostic.browser.liveness.errors.push('bounded raw field failure');},r=>{r.endStateDiagnostic.browser.liveness.coverage.existingContext=false;}]){
   const r=structuredClone(report);mutate(r);const snapshot=structuredClone(r);assert.equal(contextDiagnosticPassed(r),false);assert.deepEqual(r,snapshot);assert.equal(r.passed,passed);
  }
 }
});

test('all original #293 driver bytes and the separate5second post-verdict read remain exact after removing only reviewed additions',async()=>{
 const hash=s=>createHash('sha256').update(s).digest('hex');
 let source=await readFile(new URL('./staged-landmark-native-comparison.mjs',import.meta.url),'utf8');
 const current=source;projectContextDriver(source);
 const endState=await readFile(new URL('./staged-landmark-comparison-end-state.mjs',import.meta.url));assert.equal(hash(endState),'22b59fe026a0765e3bb1df97e5f598a792ded64e3632ed6ec98a922241dc9171');
 const install=current.indexOf('contextEvents=installComparisonContextEvents'),goto=current.indexOf("await page.goto(");assert(install<goto);
 const post=current.indexOf('report.endStateDiagnostic=await captureComparisonEndState'),stop=current.indexOf('report.contextEventDiagnostic=contextEvents?.snapshotAndStop'),cleanup=current.indexOf('await bounded(Promise.all(responseReads)');assert(post<stop&&stop<cleanup);
 assert(!current.slice(stop,cleanup).includes('await '));
});
