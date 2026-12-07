/** Additive observations only. Original ride results and thresholds remain binding. */
import assert from 'node:assert/strict';
import {CURRENT_HARNESS_BLOB} from './sustained-submission-build.mjs';
import {renderSubmissionOperationNames} from '../src/belle/renderSubmissionDiagnostics.ts';

export const SUBMISSION_LIMITATIONS=Object.freeze([
 'Instrumentation adds CPU work. These timings cannot clear an original performance failure or qualify release performance.',
 'Native-call durations are CPU wall time, not GPU execution or presentation time. Direct-draw timing includes nested GL calls; overlapping categories must not be added.',
 'The existing observer intercepts core GL calls, not extension calls such as WEBGL_multi_draw. Named direct draws still include their nested work.',
 'The original startup link observers can remain captured beneath instance-level submission hooks after prototype cleanup. Their additional bookkeeping is part of diagnostic overhead.',
 'Each callback retains its three most expensive named direct draws. The report retains at most 100 slow intervals and 100 expensive render callbacks; no other samples are reconstructed.',
 'Only direct draws that actually invoke linkProgram retain old/new cached program keys and JavaScript renderer state. Each callback retains at most 128 such rows and 8192 UTF-16 units per key; explicit counts expose dropped rows, incomplete snapshots and key truncation. This metadata adds observer overhead and never changes original performance gates.',
 'A slow interval and its preceding eligible callback are associated observations, not proof of a particular draw causing the interval.',
]);

export function submissionLane(environment){
 const device=environment.BELLE_PROFILE_DEVICE,mode=environment.BELLE_PROFILE_MODE;
 assert.ok(['desktop','phone'].includes(device),'Explicit original viewport required');
 assert.ok(['full','diagnostic'].includes(mode),'Explicit original scene mode required');
 assert.equal(environment.BELLE_PROFILE_SECONDS,'90','Original 90-second duration required');
 assert.ok(!environment.BELLE_PROFILE_HOVER_V3,'This diagnostic keeps the original one-wheel ride');
 return {device,mode,quality:device==='phone'?'smooth':'high',viewport:device==='phone'?[390,844,1]:[1440,900,1]};
}

/** Keep profile=1: it owns the real trusted-keyup measurement boundary. */
export function submissionNavigation(value,mode){
 assert.equal(typeof value,'string','Expected the original navigation string');
 const url=new URL(value),expected=mode==='diagnostic'?'perfProbe':'locationPerf';
 assert.equal(url.protocol,'http:');assert.equal(url.hostname,'127.0.0.1');
 assert.equal(url.pathname,'/');assert.equal(url.hash,'');
 assert.equal(url.username,'');assert.equal(url.password,'');
 assert.deepEqual([...url.searchParams],[['profile','1'],[expected,'1']],'Original navigation/query changed');
 url.searchParams.append('renderTrace','1');
 return url.href;
}

const finite=value=>typeof value==='number'&&Number.isFinite(value);
const named=row=>row&&finite(row.cpuMs)&&row.cpuMs>=0&&Number.isSafeInteger(row.objectId)&&Number.isSafeInteger(row.geometryId)&&Number.isSafeInteger(row.materialId)&&typeof row.materialType==='string'&&row.materialType.length>0&&[row.object,row.material].some(label=>typeof label==='string'&&label.length>0);
function completeCoverage(coverage){
 return coverage?.installed===true&&coverage.status==='complete'&&coverage.context==='available'&&
  Array.isArray(coverage.hooks)&&coverage.hooks.length>2&&coverage.hooks.every(h=>h.status==='installed')&&
  ['renderer.renderBufferDirect','scene.updateMatrixWorld','gl.drawElements','gl.useProgram','gl.bufferData','gl.getProgramParameter','gl.linkProgram'].every(name=>coverage.hooks.some(h=>h.name===name));
}
function sameSettings(settings,lane){
 return settings?.quality===lane.quality&&settings.effectiveQuality===lane.quality&&settings.cap===60&&settings.pixelRatio===1&&settings.adaptiveScale===1&&
  settings.vehicle==='onewheel'&&settings.diagnosticReduction===(lane.mode==='diagnostic')&&settings.world?.performanceDiagnostic===(lane.mode==='diagnostic');
}
function readyWithoutLoss(state){return state?.phase==='ready'&&state.generation===0&&state.losses===0&&state.recoveries===0&&Array.isArray(state.events)&&state.events.length===0;}

export function submissionVerdict({source,lane,report,pageEvidence,profileAtKeyup,receipts=[],errors=[]}){
 const reasons=[...errors],check=(ok,why)=>{if(!ok)reasons.push(why);};
 const profile=report?.profile,summary=profile?.submissionDiagnostics,render=profile?.renderDiagnostics;
 check(source?.harness?.gitBlob===CURRENT_HARNESS_BLOB,'Original harness identity missing or changed');
 check(/^[a-f0-9]{40}$/.test(source?.head??'')&&/^[a-f0-9]{40}$/.test(source?.tree??''),'Exact source commit/tree missing');
 check(report?.sourceHead===source?.head,'Original report source does not match the verified build');
 check(report?.device===lane.device&&report.mode===lane.mode&&report.requestedSeconds===90,'Original lane or requested duration changed');
 check(report?.renderBackend==='angle-metal'&&/ANGLE Metal Renderer:\s*Apple/i.test(report?.actualGpu?.renderer??'')&&!/SwiftShader|llvmpipe/i.test(report?.actualGpu?.renderer??''),'Native Apple Metal renderer missing');
 check(Array.isArray(report?.errors)&&report.errors.length===0&&Array.isArray(report?.failedRequests)&&report.failedRequests.length===0,'Original application or request errors remain');
 check(report?.input?.keydowns>=1&&report.input.keyups>=1&&!report.input.heartbeatError,'Original trusted input receipt incomplete');
 check(profile?.stopReason==='trusted-W-keyup','Original trusted-keyup capture boundary missing');
 check(JSON.stringify(profile?.viewport)===JSON.stringify(lane.viewport),'Original viewport or DPR changed');
 check(sameSettings(profile?.settingsAtStart,lane)&&sameSettings(profile?.settings,lane),'Original quality, scene, vehicle, scale or frame cap changed');
 check(Number.isSafeInteger(profile?.frames)&&profile.frames>=8&&profile.sampledFrames===profile.frames&&profile.droppedFrameSamples===0&&profile.invalidMetricSamples===0,'Original frame samples incomplete');
 check(finite(profile?.activeSeconds)&&profile.activeSeconds>0&&finite(profile?.movingSeconds)&&profile.movingSeconds>=5&&finite(profile?.distanceMetres)&&profile.distanceMetres>=3,'Original active/moving frame evidence incomplete');
 check(completeCoverage(profile?.submissionInstrumentation?.atStart)&&completeCoverage(profile?.submissionInstrumentation?.atFinish),'Submission hook coverage missing or partial');
 check(summary?.profiledCallbacks===profile?.frames&&summary?.invalidDiagnosticSamples===0&&render?.profiledCallbacks===profile?.frames&&render?.invalidDiagnosticSamples===0,'Submission/nature observations do not cover every accepted callback');
 check(renderSubmissionOperationNames.every(name=>{const row=summary?.operations?.[name];return row&&Number.isSafeInteger(row.calls)&&row.calls>=0&&['cpuMs','maxCallCpuMs','maxFrameCpuMs','outsideDirectCpuMs','maxOutsideDirectFrameCpuMs'].every(key=>finite(row[key])&&row[key]>=0);})&&summary?.operations?.directDraw?.calls>0,'Native submission operation totals missing or invalid');
 const work=render?.topRenderWork;
 check(Array.isArray(work)&&work.length>0&&work.every(row=>row.submission?.invalidObservations===0&&Array.isArray(row.submission.topDirectDraws)&&row.submission.topDirectDraws.some(named)),'Named object/material draw evidence missing');
 const uninterrupted=readyWithoutLoss(profile?.graphicsRecovery?.atStart)&&readyWithoutLoss(profile?.graphicsRecovery?.atFinish)&&profile?.visibilityInterruptions===0&&profile?.hiddenSeconds===0;
 check(uninterrupted,'Graphics or visibility interrupted the native capture');
 let expectedUrl;
 try{expectedUrl=submissionNavigation(pageEvidence?.originalUrl,lane.mode);}catch{check(false,'Original navigation receipt missing or changed');}
 check(expectedUrl!==undefined&&pageEvidence?.url===expectedUrl&&JSON.stringify(pageEvidence?.viewport)===JSON.stringify(lane.viewport),'Observed diagnostic page or viewport mismatch');
 check(pageEvidence?.droppedMarkers===0&&Array.isArray(pageEvidence?.errors)&&pageEvidence.errors.length===0,'Trusted-event observer incomplete');
 const markers=Array.isArray(pageEvidence?.markers)?pageEvidence.markers:[];
 const read=label=>markers.filter(row=>row.label===label&&row.trusted===true&&finite(row.atMs));
 const starts=read('profile-start-click'),downs=read('first-w-keydown'),ups=read('w-keyup');
 const duration=downs.length===1&&ups.length===1?ups[0].atMs-downs[0].atMs:null;
 check(starts.length===1&&downs.length===1&&ups.length===1&&starts[0].atMs<=downs[0].atMs&&finite(duration)&&duration>=90000,'Full genuine 90-second W input boundary missing');
 try{assert.deepEqual(profileAtKeyup,profile);}catch{check(false,'Retained keyup profile differs from the original driver report');}
 const validReceipt=row=>source?.files?.some(file=>file.file===row.file&&file.bytes===row.bytes&&file.sha256===row.sha256)&&row.receivedBy==='browser-response-body';
 check(receipts.length>1&&receipts.every(validReceipt)&&receipts.some(row=>row.file==='index.html')&&receipts.some(row=>/^assets\/main[^/]*\.js$/.test(row.file)),'Browser-consumed HTML/application hashes missing or mismatched');
 return {diagnosticOnly:true,releaseAcceptance:false,collectionComplete:reasons.length===0,errors:reasons,
  originalHarnessPassed:report?.passed??null,originalBaselinePassed:report?.baselinePassed??null,originalFrameQualityAccepted:report?.frameQualityAccepted??null,
  originalP95Ms:profile?.metrics?.frameMs?.p95??null,originalMaximumMs:profile?.metrics?.frameMs?.max??null,originalIntervalsOver250ms:profile?.over250ms??null,
  originalActiveSeconds:profile?.activeSeconds??null,originalInvalidSamples:profile?.invalidSamples??null,originalExcludedSeconds:profile?.excludedSeconds??null,
  trustedInputDurationMs:duration,uninterrupted,limitations:[...SUBMISSION_LIMITATIONS]};
}
