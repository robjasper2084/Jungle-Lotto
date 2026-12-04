import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {assertGraphicsPreparationTrace,assertNativeRecoveryGpu,assertRecoveryCycle,attachNativeRecoveryExtension,installNativeRecoveryCapture,readRecoveryObservation,recoveryEvidenceScope,retainRecoveryObservation} from './graphics-recovery-evidence-contract.mjs';
import {createGraphicsPreparationTrace} from '../src/belle/graphicsPreparationTrace.ts';

function cycle(){
 const snapshot={state:{phase:'ready',generation:0,losses:0,recoveries:0},identity:{scene:'scene-a',hero:'hero-a',vehicle:'onewheel'},
  pose:{x:1,y:2,z:3,headingY:.5,speed:0},camera:{position:[1,2,3],quaternion:[0,0,0,1],fov:60},
  quality:'high',effectiveQuality:'high',cap:30,pixelRatio:1.25,active:true,paused:true,submittedFrames:12,resourcePreparation:null};
 const before=structuredClone(snapshot),lost=structuredClone(snapshot),held=structuredClone(snapshot),after=structuredClone(snapshot);
 lost.state=held.state={phase:'lost',generation:1,losses:1,recoveries:0};
 after.state={phase:'ready',generation:1,losses:1,recoveries:1};after.submittedFrames=15;
 after.resourcePreparation={generation:2,closureTextures:57,programs:20,width:1200,height:900};
 return{before,lost,held,after,documentBefore:'document-a',documentAfter:'document-a',navigationsBefore:1,navigationsAfter:1,canvasSame:true,
  contextEvents:[{type:'webglcontextlost',trusted:true},{type:'webglcontextrestored',trusted:true}]};
}
test('supplemental recovery accepts a preserved ride with freshly prepared resources and resumed submissions',()=>{
 assert.equal(assertRecoveryCycle(cycle()).passed,true);
 assert.deepEqual(recoveryEvidenceScope.originalPerformanceRequirements,{seconds:90,p95Ms:50,maximumAllowedIntervalMs:250});
 assert.equal(recoveryEvidenceScope.releasePerformanceVerified,false);assert.equal(recoveryEvidenceScope.pixelEquivalenceVerified,false);
});
test('native renderer qualification refuses software, Linux, disabled, or mismatched backends',()=>{
 assert.doesNotThrow(()=>assertNativeRecoveryGpu('darwin',{renderer:'ANGLE (Apple M1, ANGLE Metal Renderer: Apple M1)'}));
 assert.doesNotThrow(()=>assertNativeRecoveryGpu('win32',{renderer:'ANGLE (NVIDIA, D3D11)'}));
 for(const [platform,renderer]of [['linux','ANGLE (NVIDIA, OpenGL)'],['darwin','ANGLE (SwiftShader Metal)'],['win32','ANGLE (Microsoft Basic Render Driver D3D11)'],['win32','Disabled'],['darwin','ANGLE (D3D11)']])assert.throws(()=>assertNativeRecoveryGpu(platform,{renderer}));
});
test('recovery proof rejects state replacement, visual downgrade, stale resources and missing native events',()=>{
 const cases=[
  c=>c.after.identity.hero='new-hero',c=>c.after.pose.x+=.001,c=>c.after.camera.fov=59,
  c=>c.after.quality='smooth',c=>c.after.effectiveQuality='smooth',c=>c.after.pixelRatio=.8,
  c=>c.after.cap=60,c=>c.after.paused=false,c=>c.after.active=false,
  c=>c.after.state.recoveries=0,c=>c.after.state.losses=2,c=>c.after.state.generation=2,
  c=>c.held.submittedFrames++,c=>c.after.submittedFrames=12,c=>c.after.resourcePreparation.generation=-1,
  c=>c.after.resourcePreparation.closureTextures=0,c=>c.after.resourcePreparation.programs=0,
  c=>c.documentAfter='new-document',c=>c.navigationsAfter++,c=>c.canvasSame=false,
  c=>c.contextEvents.pop(),c=>c.contextEvents[0].trusted=false,
 ];
 for(const change of cases){const c=cycle();change(c);assert.throws(()=>assertRecoveryCycle(c),change.toString());}
});
test('a failed in-flight cycle retains baseline, held state and native events without satisfying success gates',()=>{
 const complete=cycle(),{after,...partial}=complete;
 partial.eventStartIndex=2;partial.stage='failed';partial.failureStage='restore-requested';partial.failure='Timeout waiting for ready';
 const report={navigations:[{}],cycles:[partial],contextEvents:[]};
 const state={...after,state:{phase:'failed',generation:1,losses:1,recoveries:0,message:'WebGL context changed during graphics restoration'}};
 const events=[...complete.contextEvents,...complete.contextEvents.map(event=>({...event,atMs:100}))];
 retainRecoveryObservation(report,partial,{state,document:'document-a',canvasSame:true,events,elapsedMs:90000});
 assert.deepEqual(report.contextEvents,events);assert.deepEqual(partial.contextEvents,events.slice(2));
 assert.equal(report.lastState,state);assert.equal(partial.lastState,state);assert.equal(partial.navigationsAfter,1);
 assert.equal(partial.before,complete.before);assert.equal(partial.lost,complete.lost);assert.equal(partial.held,complete.held);
 assert.equal(partial.failure,'Timeout waiting for ready');assert.equal(partial.failureStage,'restore-requested');
 assert.equal(partial.after,undefined);assert.equal(partial.result,undefined);assert.throws(()=>assertRecoveryCycle(partial));
 const saved=JSON.parse(JSON.stringify(report));assert.equal(saved.cycles[0].lastState.state.recoveries,0);assert.equal(saved.cycles[0].contextEvents.length,2);
 // Final observation outside an active cycle must not overwrite a completed cycle.
 const beforeFinal=JSON.stringify(partial);retainRecoveryObservation(report,undefined,{state:null,events:[]});
 assert.equal(JSON.stringify(partial),beforeFinal);
 assert.deepEqual(report.contextObservations[0].events,events,'A later unavailable document cannot erase recorded native events');
});

test('partial resource-owner traces remain diagnostic and survive a later unavailable document',async()=>{
 let time=10;const trace=createGraphicsPreparationTrace(true,()=>time++);
 await trace.run('textures',2,()=>57);
 await assert.rejects(trace.run('sky',2,()=>{throw Error('context interrupted');}),/context interrupted/);
 const preparationTrace=trace.read();assert.doesNotThrow(()=>assertGraphicsPreparationTrace(preparationTrace));
 const c=cycle();delete c.after;
 const report={navigations:[{}]},state={state:{phase:'lost',losses:2,recoveries:0},preparationTrace};
 const events=[{type:'webglcontextlost',trusted:true,atMs:14,statusMessage:'GPU reset'}];
 retainRecoveryObservation(report,c,{state,document:'document-a',canvasSame:true,events,elapsedMs:100});
 assert.deepEqual(report.preparationTrace,preparationTrace);assert.deepEqual(c.lastState.preparationTrace,preparationTrace);
 assert.equal(c.contextEvents[0].statusMessage,'GPU reset');assert.throws(()=>assertRecoveryCycle(c));
 retainRecoveryObservation(report,undefined,{state:null,events:[]});
 assert.deepEqual(report.preparationTrace,preparationTrace,'An unavailable final page cannot erase the last owner trail');
 assert.deepEqual(JSON.parse(JSON.stringify(report)).preparationTrace,preparationTrace);
});

test('preparation receipt validation accepts bounded open work and rejects missing or misleading history',async()=>{
 let time=0;const trace=createGraphicsPreparationTrace(true,()=>time++);
 for(let i=0;i<70;i++)await trace.run('owner',i,()=>{});
 const pending=trace.run('pending',70,()=>new Promise(()=>{}));void pending;
 const snapshot=trace.read();assert.doesNotThrow(()=>assertGraphicsPreparationTrace(snapshot));
 assert.equal(snapshot.totalEvents,141);assert.equal(snapshot.droppedEvents,13);assert.equal(snapshot.events.at(-1).phase,'begin');
 const changes=[
  t=>t.enabled=false,t=>t.limit=256,t=>t.totalEvents++,t=>t.droppedEvents=0,t=>t.truncated=false,
  t=>t.events.pop(),t=>t.events[0].sequence=1,t=>t.events[0].atMs=-1,t=>t.events[1].atMs=0,
  t=>t.events[0].stage='',t=>t.events[0].generation=-1,t=>t.events[0].phase='ready',
  t=>t.events[2].stage='wrong owner',t=>t.events[2].generation=999,t=>t.events[2].phase='begin',
 ];
 for(const mutate of changes){const copy=structuredClone(snapshot);mutate(copy);assert.throws(()=>assertGraphicsPreparationTrace(copy),mutate.toString());}
 assert.deepEqual(recoveryEvidenceScope.originalPerformanceRequirements,{seconds:90,p95Ms:50,maximumAllowedIntervalMs:250});
 assert.equal(recoveryEvidenceScope.releasePerformanceVerified,false);
});

// A small page-realm fixture verifies collector behavior only, never native
// event authenticity, WebGL recovery, rendering, or device performance.
function pageFixture(){
 let time=50,contextReads=0;const handlers=new Map(),extension={loseContext(){},restoreContext(){}};
 class Canvas{constructor(id='game'){this.id=id;}getContext(){contextReads++;return{getExtension:()=>extension};}}
 const canvas=new Canvas(),welcome={dataset:{state:'error'}},loading={textContent:'Preparing shadows'};
 const window={__graphicsEvidenceDocument:'same-document'};
 const context=vm.createContext({window,HTMLCanvasElement:Canvas,performance:{timeOrigin:1000,now:()=>time},document:{
  addEventListener(type,fn,capture){const rows=handlers.get(type)??[];rows.push({fn,capture});handlers.set(type,rows);},
  querySelector(selector){return({'#game':canvas,'#welcome':welcome,'#loading':loading})[selector]??null;},
 }});
 const run=(fn,...args)=>{context.args=args;return vm.runInContext('('+fn.toString()+')(...args)',context);};
 return{window,canvas,welcome,loading,extension,run,handlers,setTime(value){time=value;},get contextReads(){return contextReads;},
  emit(type,{target=canvas,statusMessage='',trusted=true}={}){for(const {fn}of handlers.get(type)??[])fn({type,target,statusMessage,isTrusted:trusted});},preview:()=>new Canvas('preview')};
}

test('native event capture starts before boot and attaching the forced extension does not erase or duplicate it',()=>{
 const page=pageFixture();page.run(installNativeRecoveryCapture);
 assert.deepEqual([...page.handlers.values()].map(rows=>rows.map(row=>row.capture)),[[true],[true]]);
 page.emit('webglcontextlost',{statusMessage:'x'.repeat(1000)});
 page.emit('webglcontextlost',{target:page.preview()});
 assert.equal(page.contextReads,0,'Observing early native events must not create or query a context');
 const evidence=page.window.__graphicsEvidence;assert.equal(evidence.events.length,1);assert.equal(evidence.events[0].statusMessage.length,500);assert.equal(evidence.canvas,page.canvas);
 page.run(attachNativeRecoveryExtension);
 assert.equal(page.window.__graphicsEvidence,evidence);assert.equal(evidence.extension,page.extension);assert.equal(evidence.events.length,1);assert.equal(page.contextReads,1);
 page.setTime(60);page.emit('webglcontextrestored');
 assert.equal(evidence.events.length,2);assert.equal(evidence.events[1].atMs,60);
 assert.deepEqual([...page.handlers.values()].map(rows=>rows.length),[1,1],'The later injection setup must not register duplicate event observers');
});

test('boot observations retain the early preparation trail and bounded startup fields without a full ride getter',()=>{
 const page=pageFixture();page.run(installNativeRecoveryCapture);page.emit('webglcontextlost',{statusMessage:'native failure'});
 const trace={version:1,enabled:true,limit:128,totalEvents:1,droppedEvents:0,truncated:false,events:[{sequence:1,operation:1,stage:'startup-shadows',generation:0,phase:'begin',atMs:20}]};
 page.window.__belleGraphicsPreparationTrace=()=>trace;
 page.loading.textContent='loading '.repeat(1000);
 page.window.__belleStartupProfile=()=>({mode:'solo',scope:'CPU only',currentPhase:'p'.repeat(1000),submittedFrames:0,
  phases:Array.from({length:200},(_,i)=>({name:'n'.repeat(1000),ms:i})),longTasks:Array.from({length:256},(_,i)=>({startMs:i,durationMs:50})),unbounded:'omit me'});
 const observed=page.run(readRecoveryObservation,null);
 assert.equal(observed.state,null);assert.equal(observed.preparationTrace,trace);assert.equal(observed.document,'same-document');assert.equal(observed.canvasSame,true);
 assert.equal(observed.startup.welcomeState,'error');assert.equal(observed.startup.loadingText.length,500);
 const telemetry=observed.startup.telemetry;
 assert.equal(telemetry.currentPhase.length,160);assert.equal(telemetry.phaseCount,200);assert.equal(telemetry.phases.length,128);assert.equal(telemetry.phases[0].ms,72);assert.equal(telemetry.phases[0].name.length,160);assert.equal(telemetry.phasesTruncated,true);
 assert.equal(telemetry.longTaskCount,256);assert.equal(telemetry.longTasks.length,128);assert.equal(telemetry.longTasksTruncated,true);assert.equal(telemetry.unbounded,undefined);
 assert.equal(observed.clock.timeOrigin,1000);assert.equal(observed.clock.now,50);assert.equal(observed.elapsedMs,null);assert.equal(page.contextReads,0);
 const report={navigations:[{}]};retainRecoveryObservation(report,undefined,observed);
 assert.equal(report.lastState,null);assert.equal(report.preparationTrace,trace);assert.equal(report.startup,observed.startup);assert.equal(report.contextEvents[0].statusMessage,'native failure');
 retainRecoveryObservation(report,undefined,{state:null,events:[]});assert.equal(report.preparationTrace,trace);assert.equal(report.startup,observed.startup);
});

test('full ride observations avoid startup reads and failed optional readers remain separate diagnostic errors',()=>{
 const page=pageFixture(),trace={events:[]},state={state:{phase:'ready'},preparationTrace:trace};
 page.window.__belleGraphicsRecovery=()=>state;
 page.window.__belleStartupProfile=()=>{throw Error('Startup should not be sampled during a completed ride');};
 page.window.__belleGraphicsPreparationTrace=()=>{throw Error('The full state already supplied its trace');};
 let observed=page.run(readRecoveryObservation,10);
 assert.equal(observed.state,state);assert.equal(observed.preparationTrace,trace);assert.equal(observed.startup,null);assert.equal(observed.readErrors.length,0);assert.equal(observed.elapsedMs,40);
 page.window.__belleGraphicsRecovery=()=>{throw Error('state reader unavailable');};
 page.window.__belleGraphicsPreparationTrace=()=>trace;
 page.window.__belleStartupProfile=()=>{throw Error('telemetry unavailable');};
 observed=page.run(readRecoveryObservation,null);
 assert.equal(observed.state,null);assert.equal(observed.preparationTrace,trace);assert.equal(observed.startup.telemetry,null);assert.equal(observed.readErrors.length,2);
 assert.equal(observed.readErrors[0].name,'ride state');assert.equal(observed.readErrors[1].name,'startup telemetry');
});
