import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkNativeRide,ultraSource} from './detroit-river-native.mjs';

test('Ultra changes only the desktop preset of the pinned original',()=>{
 const bytes=readFileSync(new URL('./sustained-ride-profile.mjs',import.meta.url));
 const code=ultraSource(bytes);
 assert.match(code,/const quality=device==='phone'\?'smooth':'ultra';/);
 assert.equal(code.replace("?'smooth':'ultra';","?'smooth':'high';"),bytes.toString('utf8'));
 assert.throws(()=>ultraSource(Buffer.concat([bytes,Buffer.from('\n')])),/driver changed/);
});

function fixture(tier){
 const ultra=tier==='ultra',renderer='ANGLE Metal Renderer: Apple GPU';
 const settings={quality:tier,effectiveQuality:'high',ultraActive:ultra,pixelRatio:ultra?1.25:1,
  cap:60,adaptiveScale:1,shadowMappingSupported:true,diagnosticReduction:false,
  vehicle:'onewheel',world:{performanceDiagnostic:false},
  ultraArchitecture:ultra?{enabled:true,pending:false,resident:['concrete','limestone','brick'],
   compressedBytes:67108944,gpuFormats:[36492,36492,36492]}:{enabled:false,pending:false,resident:[]}};
 return {sourceHead:'merge',device:'desktop',mode:'full',requestedSeconds:90,hardware:'Chrome darwin arm64',
  renderBackend:'angle-metal',rendererFallback:null,probeRenderer:renderer,actualGpu:{renderer},
  browserSchedulerProbe:{observationWindow:{transitions:[{event:'first-w-keydown',atMs:80},{event:'w-keyup',atMs:90080}]}},
  profile:{stopReason:'trusted-W-keyup',viewport:[1440,900,1],hiddenSeconds:0,visibilityInterruptions:0,
   activeSeconds:89.9841,movingSeconds:67,distanceMetres:1243,frames:5387,
   settingsAtStart:structuredClone(settings),settings,metrics:{frameMs:{p95:50}},over250ms:0,maxFrameMs:250},
  gpsRegression:{actualMacMetal:true,settings:{quality:tier},passed:true},passed:true};
}

for(const tier of ['high','ultra']){
 test(tier+' accepts the exact limits and rejects source, hardware, duration, tier and frame mismatches',()=>{
  const verify=report=>checkNativeRide(report,tier,'merge');
  verify(fixture(tier));
  for(const mutate of [
   r=>r.sourceHead='other',r=>r.device='phone',r=>r.mode='diagnostic',r=>r.requestedSeconds=89,
   r=>r.actualGpu.renderer='Metal SwiftShader',r=>r.probeRenderer='D3D11',r=>r.rendererFallback='fallback',
   r=>r.profile.stopReason='manual',r=>r.profile.viewport[2]=2,r=>r.profile.visibilityInterruptions++,
   r=>r.browserSchedulerProbe.observationWindow.transitions[1].atMs--,
   r=>r.profile.activeSeconds=null,r=>r.profile.frames=7,r=>r.profile.movingSeconds=4,r=>r.profile.distanceMetres=2,
   r=>r.profile.settingsAtStart.quality='automatic',r=>r.profile.settings.cap=30,
   r=>r.profile.settingsAtStart.adaptiveScale=.9,r=>r.profile.settings.pixelRatio=.9,
   r=>r.profile.settings.world.performanceDiagnostic=true,r=>r.profile.settings.shadowMappingSupported=false,
   r=>r.profile.metrics.frameMs.p95=null,r=>r.profile.metrics.frameMs.p95=50.001,
   r=>r.profile.over250ms++,r=>r.profile.maxFrameMs=250.001,
   r=>r.gpsRegression.passed=false,r=>r.passed=false
  ]){
   const report=fixture(tier);mutate(report);
   assert.throws(()=>verify(report),String(mutate));
  }
 });
}

for(const boundary of ['settingsAtStart','settings']){
 test('Ultra requires full active texture residency at '+boundary,()=>{
  for(const mutate of [
   s=>s.ultraActive=false,s=>s.ultraArchitecture.enabled=false,s=>s.ultraArchitecture.pending=true,
   s=>s.ultraArchitecture.resident.pop(),s=>s.ultraArchitecture.resident[0]='brick',
   s=>s.ultraArchitecture.compressedBytes=0,s=>s.ultraArchitecture.gpuFormats.pop()
  ]){
   const report=fixture('ultra');mutate(report.profile[boundary]);
   assert.throws(()=>checkNativeRide(report,'ultra','merge'),String(mutate));
  }
 });
}
