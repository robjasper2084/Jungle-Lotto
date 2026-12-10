/**
 * Read-only MacArthur Bridge diagnostic triage. Not a renderer, build or release
 * patch. A 90-second manual GL probe is observational, never a performance pass.
 *
 * Run: node scripts/macarthur-lossless-sequence.mjs attribution-summary.json
 */
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export const SOURCE_SHA = '2bdcbeffb0488c16b660a7da6508d5aff3175884';
export const BRIDGE = Object.freeze({x:394,z:712,xRadius:55,zRadius:90});
export const ACCEPTANCE = Object.freeze({
  minimumFullDesktopSeconds:90,
  maximumDesktopP95Ms:50,
  permittedNativeIntervalsOver250Ms:0,
  requireHighUltraExactPixelAndGeometryParity:true,
  requireUnchangedCollisionAndShadowResults:true,
  requirePhysicalM1IpadHigh90SecondRide:true,
});

const opFamilies = Object.freeze({
  matrix:'static-transform-update',
  directDraw:'draw-submission', draw:'draw-submission',
  bufferData:'buffer-residency', bufferSubData:'buffer-residency',
  textureUpload:'texture-residency',
  programCompile:'shader-variant-preparation',programLink:'shader-variant-preparation',
  programStatus:'shader-variant-preparation',programUse:'shader-variant-preparation',
});
const requiredHooks = Object.freeze([
  'renderer.renderBufferDirect','scene.updateMatrixWorld','gl.drawElements',
  'gl.bufferData','gl.texImage2D','gl.compileShader','gl.linkProgram','gl.useProgram'
]);
const finite = n=>typeof n==='number'&&Number.isFinite(n);
const nearBridge = row=>finite(row?.x)&&finite(row?.z)&&
  Math.abs(row.x-BRIDGE.x)<=BRIDGE.xRadius&&Math.abs(row.z-BRIDGE.z)<=BRIDGE.zRadius;

/**
 * Identify *candidate operations*, not causal attribution. Original frame
 * gaps are distinct from the current and previous recorded CPU call scopes.
 * Overlapping directDraw and nested GL costs are never added together.
 */
export function triageMacArthur(summary){
  if(!summary||typeof summary!=='object')throw TypeError('Expected retained attribution-summary object');
  const reasons=[];
  if(summary.source!==SOURCE_SHA||summary.sourceIdentityMatches!==true)reasons.push('source identity mismatch');
  if(summary.requestedHigh!==true||summary.noSceneReduction!==true)reasons.push('not proven original full High scene');
  if(summary.diagnosticOnly!==true||summary.releaseAcceptance!==false)reasons.push('instrumented lane must not claim release acceptance');
  const coverage=summary.coverage;
  const installed=new Set((coverage?.hooks??[]).filter(x=>x?.status==='installed').map(x=>x.name));
  const missing=requiredHooks.filter(hook=>!installed.has(hook));
  if(coverage?.status!=='complete'||missing.length)reasons.push('incomplete renderer observation coverage: '+missing.join(', '));
  const observations=Array.isArray(summary.observedBridgeStalls)?summary.observedBridgeStalls:[];
  const stalls=observations.filter(row=>nearBridge(row)&&finite(row.frameMs)&&row.frameMs>250);
  if(!stalls.length)reasons.push('no original >250 ms MacArthur observation in diagnostic capture');
  if(reasons.length)return {status:'INCOMPLETE',source:summary.source??null,
    observedBridgeStalls:stalls.length,reasons,releaseApproved:false,
    next:'Retain original reports; obtain complete exact-source manual High evidence before choosing a runtime patch.'};

  const peaks=[];
  for(const row of stalls){
    for(const [scope,ops] of [
      ['current-render-callback',row.currentOperations],
      ['previous-eligible-render-callback',row.previousEligibleCallback?.operations]
    ]){
      if(!Array.isArray(ops))continue;
      for(const op of ops){
        if(!opFamilies[op?.name]||!finite(op.maxCallCpuMs)||op.maxCallCpuMs<0||
          !finite(op.cpuMs)||op.cpuMs<0||!Number.isSafeInteger(op.calls)||op.calls<0)continue;
        peaks.push({family:opFamilies[op.name],operation:op.name,scope,
          maxSingleCallCpuMs:op.maxCallCpuMs,totalOperationCpuMs:op.cpuMs,
          frameGapMs:row.frameMs,position:{x:row.x,z:row.z},
          note:'Measured instrumented CPU call only; not uninstrumented GPU execution or established causal link.'});
      }
    }
  }
  // Single call peaks preserve the inclusive/overlapping GL scope semantics.
  // Never sum renderer directDraw with nested buffer/texture/draw timings.
  peaks.sort((a,b)=>b.maxSingleCallCpuMs-a.maxSingleCallCpuMs);
  const materialPeak=peaks.find(p=>p.maxSingleCallCpuMs>=100);
  const suggestedFamily=materialPeak?.family??'browser-gpu-scheduler-trace';
  const plans={
    'draw-submission':'Compare only exact-material rigid static meshes already eligible for existing BatchedMesh/multi-draw; preserve per-view/shadow visibility, draw ordering and exact pixels before replacing draws.',
    'buffer-residency':'Find exact immutable buffer and actual first-upload call; compare pre-ride residency or identical-byte reuse, not a fictional asynchronous WebGL bufferData operation.',
    'texture-residency':'Preload identical full-resolution texture/mips before bridge exposure; keep filters, mip bias, anisotropy and pixels unchanged.',
    'shader-variant-preparation':'Find exact missing material/light/shadow variant; extend existing compileAsync/KHR_parallel_shader_compile warmup, do not invent a global WebGL PSO cache.',
    'static-transform-update':'Measure only truly rigid owner-controlled local matrices; use existing cacheStaticLocalTransform and verify exact world/shadow/collision matrices each frame.',
    'browser-gpu-scheduler-trace':'No long eligible GL call identified; correlate renderer/GPU process scheduling and prior callbacks before any runtime modification.',
  };
  return {
    status:'HYPOTHESIS_ONLY',source:summary.source,releaseApproved:false,
    observedBridgeStalls:stalls.length,worstFrameGapMs:Math.max(...stalls.map(row=>row.frameMs)),
    candidateFamily:suggestedFamily,highestSingleCall:materialPeak??null,
    topObservedCalls:peaks.slice(0,12),
    next:plans[suggestedFamily],
    constraints:ACCEPTANCE,
    warning:'Instrumentation overhead and callback lag confound attribution. No optimization is certified by this report. Test one candidate against an unchanged original full-scene release gate.'
  };
}

/** The release gate fails closed if physical-device or parity proof is absent. */
export function assessLosslessRelease(proof){
  const failed=[];
  if(!proof||typeof proof!=='object')return {approved:false,failed:['missing independent candidate evidence']};
  const desktop=proof.nativeDesktop;
  if(!desktop||desktop.quality!=='high'||desktop.fullScene!==true||
    !finite(desktop.activeSeconds)||desktop.activeSeconds<ACCEPTANCE.minimumFullDesktopSeconds||
    !finite(desktop.p95Ms)||desktop.p95Ms>ACCEPTANCE.maximumDesktopP95Ms||
    !Number.isSafeInteger(desktop.over250Ms)||desktop.over250Ms!==0)
    failed.push('unchanged native desktop High 90s p95<=50 and zero >250ms');
  const parity=proof.parity;
  if(!parity||!['high','ultra'].every(mode=>parity[mode]?.pixelExact===true&&
    parity[mode]?.geometryExact===true&&parity[mode]?.matrixExact===true&&
    parity[mode]?.shadowExact===true&&parity[mode]?.reflectionExact===true))
    failed.push('exact High/Ultra pixels, geometry, matrices, shadows and reflections');
  if(proof.collision?.originalSweepsPassed!==true||proof.collision?.unchangedContacts!==true)
    failed.push('unchanged collisions and contact sweeps');
  const ipad=proof.physicalIpad;
  if(!ipad||ipad.model!=='iPad Pro 11-inch M1'||ipad.quality!=='high'||
    !finite(ipad.activeSeconds)||ipad.activeSeconds<90||ipad.contextLosses!==0||
    ipad.fullScene!==true)failed.push('physical M1 iPad Pro 11-inch High 90s no-context-loss');
  if(proof.instrumentedDiagnosticOnly===true)failed.push('instrumented measurement cannot qualify release');
  return {approved:false,candidateEvidenceComplete:failed.length===0,failed,
    note:'Checklist inputs are unverified claims. Only independent source-aligned native, image, collision and physical-device receipts can authorize release.'};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const filename=process.argv[2];
  if(!filename)throw Error('Usage: node scripts/macarthur-lossless-sequence.mjs <attribution-summary.json>');
  const result=triageMacArthur(JSON.parse(await readFile(filename,'utf8')));
  console.log(JSON.stringify(result,null,2));
  if(result.status==='INCOMPLETE')process.exitCode=2;
}
