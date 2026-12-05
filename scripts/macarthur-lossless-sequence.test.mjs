import test from 'node:test';
import assert from 'node:assert/strict';
import {triageMacArthur,assessLosslessRelease,SOURCE_SHA} from './macarthur-lossless-sequence.mjs';
const hooks=['renderer.renderBufferDirect','scene.updateMatrixWorld','gl.drawElements','gl.bufferData','gl.texImage2D','gl.compileShader','gl.linkProgram','gl.useProgram'];
const summary=(overrides={})=>({
  source:SOURCE_SHA,sourceIdentityMatches:true,requestedHigh:true,noSceneReduction:true,
  diagnosticOnly:true,releaseAcceptance:false,
  coverage:{status:'complete',hooks:hooks.map(name=>({name,status:'installed'}))},
  observedBridgeStalls:[{x:394,z:712,frameMs:2682,
    currentOperations:[{name:'textureUpload',cpuMs:132,maxCallCpuMs:132,calls:1},
      {name:'directDraw',cpuMs:151,maxCallCpuMs:151,calls:4}],
    previousEligibleCallback:{operations:[{name:'programLink',cpuMs:260,maxCallCpuMs:260,calls:1}]} }],
  ...overrides
});
test('exact-source, complete coverage and untouched High input are necessary',()=>{
  for(const bad of [
    {source:'f'.repeat(40)}, {requestedHigh:false}, {noSceneReduction:false},
    {releaseAcceptance:true}, {coverage:{status:'partial',hooks:[]}},
    {observedBridgeStalls:[{x:394,z:712,frameMs:200}]},
    {observedBridgeStalls:[{x:900,z:900,frameMs:6000}]}
  ]){
    const r=triageMacArthur(summary(bad));assert.equal(r.status,'INCOMPLETE');
    assert.equal(r.releaseApproved,false);
  }
});
test('ranks individual calls, does not add overlapping GL categories',()=>{
  const r=triageMacArthur(summary());
  assert.equal(r.status,'HYPOTHESIS_ONLY');
  assert.equal(r.candidateFamily,'shader-variant-preparation');
  assert.equal(r.highestSingleCall.maxSingleCallCpuMs,260);
  assert.equal(r.highestSingleCall.scope,'previous-eligible-render-callback');
  assert.equal(r.worstFrameGapMs,2682);assert.equal(r.releaseApproved,false);
});
test('diagnostic gap without a long GL call redirects to scheduler attribution',()=>{
  const r=triageMacArthur(summary({observedBridgeStalls:[{
    x:394,z:712,frameMs:4816,
    currentOperations:[{name:'draw',cpuMs:55,maxCallCpuMs:4,calls:80}]
  }]}));
  assert.equal(r.candidateFamily,'browser-gpu-scheduler-trace');
  assert.match(r.next,/GPU process scheduling/);
});
test('texture case preloads exact bytes without changing mip bias',()=>{
  const r=triageMacArthur(summary({observedBridgeStalls:[{
    x:394,z:712,frameMs:800,
    currentOperations:[{name:'textureUpload',cpuMs:600,maxCallCpuMs:600,calls:1}]
  }]}));
  assert.equal(r.candidateFamily,'texture-residency');
  assert.match(r.next,/mip bias/);
});
test('release gate rejects unverified and diagnostic-only claims',()=>{
  assert.equal(assessLosslessRelease(null).approved,false);
  assert.ok(assessLosslessRelease({nativeDesktop:{quality:'high',fullScene:true,activeSeconds:90,p95Ms:49,over250Ms:0}}).failed.length>0);
  const proof={
    nativeDesktop:{quality:'high',fullScene:true,activeSeconds:90,p95Ms:50,over250Ms:0},
    parity:Object.fromEntries(['high','ultra'].map(name=>[name,{pixelExact:true,geometryExact:true,matrixExact:true,shadowExact:true,reflectionExact:true}])),
    collision:{originalSweepsPassed:true,unchangedContacts:true},
    physicalIpad:{model:'iPad Pro 11-inch M1',quality:'high',activeSeconds:90,contextLosses:0,fullScene:true}
  };
  assert.equal(assessLosslessRelease(proof).approved,false);
  assert.equal(assessLosslessRelease(proof).candidateEvidenceComplete,true);
  assert.equal(assessLosslessRelease({...proof,instrumentedDiagnosticOnly:true}).approved,false);
  assert.equal(assessLosslessRelease({...proof,nativeDesktop:{...proof.nativeDesktop,over250Ms:1}}).approved,false);
  assert.equal(assessLosslessRelease({...proof,parity:{...proof.parity,ultra:{...proof.parity.ultra,pixelExact:false}}}).approved,false);
});
