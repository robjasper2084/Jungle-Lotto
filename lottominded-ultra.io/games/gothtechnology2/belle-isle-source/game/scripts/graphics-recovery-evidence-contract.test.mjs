import test from 'node:test';
import assert from 'node:assert/strict';
import {assertGraphicsPreparationTrace,assertNativeRecoveryGpu,assertRecoveryCycle,recoveryEvidenceScope,retainRecoveryObservation} from './graphics-recovery-evidence-contract.mjs';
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
