import assert from 'node:assert/strict';

export const recoveryEvidenceScope=Object.freeze({
 supplemental:true,physicalDeviceCertification:false,releasePerformanceVerified:false,pixelEquivalenceVerified:false,
 description:'Deliberate WEBGL_lose_context cycles in the full current game, with genuine UI input and preserved exact-source receipts. Separate from the unchanged ninety-second performance and physical iPad gates.',
 originalPerformanceRequirements:{seconds:90,p95Ms:50,maximumAllowedIntervalMs:250},
});

export function assertNativeRecoveryGpu(platform,gpu){
 assert(['darwin','win32'].includes(platform),'Graphics recovery acceptance requires native macOS Metal or Windows D3D11');
 assert(gpu&&typeof gpu.renderer==='string'&&gpu.renderer.length>0,'Missing actual game GPU');
 assert(!/SwiftShader|llvmpipe|software rasterizer|Microsoft Basic Render|\bWARP\b|Disabled/i.test(gpu.renderer),'A software or disabled GPU cannot certify recovery');
 assert(platform==='darwin'?/Metal/i.test(gpu.renderer):/D3D11|Direct3D11/i.test(gpu.renderer),'The actual game GPU does not match the required native backend');
}

/** Validate diagnostic receipt integrity only. An open or failed preparation
 * stage is allowed here and cannot satisfy assertRecoveryCycle. */
export function assertGraphicsPreparationTrace(trace){
 assert.equal(trace?.version,1);assert.equal(trace.enabled,true);assert.equal(trace.limit,128);
 assert(Number.isSafeInteger(trace.totalEvents)&&trace.totalEvents>=0,'Invalid preparation event count');
 assert.equal(trace.droppedEvents,Math.max(0,trace.totalEvents-trace.limit));
 assert.equal(trace.truncated,trace.droppedEvents>0);
 assert(Array.isArray(trace.events));assert.equal(trace.events.length,Math.min(trace.totalEvents,trace.limit));
 const operations=new Map();let lastTime=-Infinity;
 for(const [index,row]of trace.events.entries()){
  assert.equal(row.sequence,trace.droppedEvents+index+1,'Preparation receipt order is incomplete');
  assert(Number.isSafeInteger(row.operation)&&row.operation>0&&row.operation<=trace.totalEvents);
  assert(Number.isSafeInteger(row.generation)&&row.generation>=0);
  assert(typeof row.stage==='string'&&row.stage.length>0&&row.stage.length<=120);
  assert(['begin','end','error'].includes(row.phase));
  assert(row.atMs===null||(Number.isFinite(row.atMs)&&row.atMs>=0));
  if(row.atMs!==null){assert(row.atMs>=lastTime,'Preparation clock moved backwards');lastTime=row.atMs;}
  if(row.phase==='error')assert(typeof row.error==='string'&&row.error.length<=500);
  else assert.equal(row.error,undefined);
  const prior=operations.get(row.operation);
  if(prior){
   assert.equal(row.stage,prior.stage);assert.equal(row.generation,prior.generation);
   assert.equal(prior.phase,'begin');assert.notEqual(row.phase,'begin');
  }
  operations.set(row.operation,row);
 }
}

/** Retain partial receipts too. Recording an observation never certifies it;
 * assertRecoveryCycle remains the only successful-cycle gate below. */
export function retainRecoveryObservation(report,cycle,observation){
 (report.contextObservations??=[]).push({cycle:cycle?.index??null,...observation});
 report.lastState=observation.state;report.contextEvents=observation.events;
 // Keep the last available diagnostic trail if the document later disappears.
 // Retain it before any acceptance assertions so a failed owner remains visible.
 if(observation.state?.preparationTrace)report.preparationTrace=observation.state.preparationTrace;
 if(!cycle)return;
 Object.assign(cycle,{lastState:observation.state,documentAfter:observation.document,canvasSame:observation.canvasSame,
  navigationsAfter:report.navigations.length,contextEvents:observation.events.slice(cycle.eventStartIndex??0),elapsedMs:observation.elapsedMs});
}

export function assertRecoveryCycle(cycle){
 const {before,lost,held,after,documentBefore,documentAfter,navigationsBefore,navigationsAfter,canvasSame}=cycle;
 assert.equal(before?.state.phase,'ready');assert.equal(before.active,true);assert.equal(before.paused,true);
 assert.equal(lost?.state.phase,'lost');assert.equal(held?.state.phase,'lost');assert.equal(after?.state.phase,'ready');
 assert.equal(lost.state.losses,before.state.losses+1,'The injected context loss was not observed exactly once');
 assert.equal(after.state.losses,lost.state.losses,'Unexpected additional context loss');
 assert.equal(after.state.recoveries,before.state.recoveries+1,'No completed new-generation recovery');
 assert.equal(lost.state.generation,after.state.generation,'The recovery receipt belongs to a different interruption');
 assert.equal(lost.submittedFrames,held.submittedFrames,'Game submissions continued while graphics were lost');
 assert(after.submittedFrames>held.submittedFrames,'No normal game submission resumed');
 assert.equal(documentAfter,documentBefore,'The page reloaded instead of recovering the ride');
 assert.equal(navigationsAfter,navigationsBefore,'Unexpected navigation during recovery');assert.equal(canvasSame,true,'The game canvas was replaced');
 for(const snapshot of [lost,held,after]){
  for(const key of ['identity','pose','camera'])assert.deepEqual(snapshot[key],before[key],key+' changed during the paused recovery');
  for(const key of ['quality','effectiveQuality','cap','pixelRatio','active','paused'])assert.equal(snapshot[key],before[key],key+' changed during recovery');
 }
 assert.equal(after.quality,'high','High detail is required for this supplemental recovery proof');
 assert.equal(after.effectiveQuality,'high','The actual renderer lowered the requested quality');
 const resources=after.resourcePreparation;
 assert(Number.isSafeInteger(resources?.generation)&&resources.generation>(before.resourcePreparation?.generation??-1),'Missing fresh resource preparation generation');
 assert.equal(resources.closureTextures,57,'All retained surface maps must be uploaded in the new context');
 assert(Number.isSafeInteger(resources.programs)&&resources.programs>0,'Missing prepared shader programs');
 assert(Number.isSafeInteger(resources.width)&&resources.width>0&&Number.isSafeInteger(resources.height)&&resources.height>0,'Missing restored render dimensions');
 assert.equal(cycle.contextEvents.filter(event=>event.type==='webglcontextlost').length,1);
 assert.equal(cycle.contextEvents.filter(event=>event.type==='webglcontextrestored').length,1);
 assert(cycle.contextEvents.every(event=>event.trusted===true),'Synthetic event dispatch is not a graphics-context test');
 return{passed:true,lossGeneration:after.state.generation,resourceGeneration:resources.generation,retainedIdentity:after.identity,resumedSubmissions:after.submittedFrames-held.submittedFrames};
}
