import test from 'node:test';
import assert from 'node:assert/strict';
import {assertNativeRecoveryGpu,assertRecoveryCycle,recoveryEvidenceScope} from './graphics-recovery-evidence-contract.mjs';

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
