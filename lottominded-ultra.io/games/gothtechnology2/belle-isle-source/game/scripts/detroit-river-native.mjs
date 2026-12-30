// Both jobs run in fresh checkouts against the same build. Inspect reports only after timing stops.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs';

const driver=new URL('./sustained-ride-profile.mjs',import.meta.url);
const reportPath=new URL('../output/sustained-profile/full/desktop/report.json',import.meta.url);

export function ultraSource(bytes){
 const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(blob,'c722b5810a7693e5ece72ed00b4401e7cde7267a','Original ride driver changed');
 const original=bytes.toString('utf8'),selection="const quality=device==='phone'?'smooth':'high';";
 assert.equal(original.split(selection).length,2,'Expected exactly one desktop quality selection');
 return original.replace(selection,"const quality=device==='phone'?'smooth':'ultra';");
}

async function runUltra(){
 assert.equal(process.platform,'darwin');
 assert.equal(process.env.BELLE_PROFILE_DEVICE,'desktop');
 assert.equal(process.env.BELLE_PROFILE_MODE,'full');
 assert.equal(process.env.BELLE_PROFILE_SECONDS,'90');
 assert(!existsSync(reportPath),'Use an isolated checkout for Ultra evidence');
 // A sibling module retains the original imports, game root, timeouts, GPS checks and failure status.
 const script=new URL('./.detroit-river-ultra-'+process.pid+'.mjs',import.meta.url);
 writeFileSync(script,ultraSource(readFileSync(driver)),{flag:'wx'});
 try{await import(script.href);}finally{unlinkSync(script);}
}

function checkSettings(settings,tier){
 const ultra=tier==='ultra',a=settings.ultraArchitecture;
 assert.equal(settings.vehicle,'onewheel');
 assert.equal(settings.quality,tier);
 // The Ultra preset uses the High base detail tier plus the separately enabled Ultra resources.
 assert.equal(settings.effectiveQuality,'high');
 assert.equal(settings.ultraActive,ultra);
 assert.equal(settings.pixelRatio,ultra?1.25:1);
 assert.equal(settings.cap,60);
 assert.equal(settings.adaptiveScale,1);
 assert.equal(settings.shadowMappingSupported,true);
 assert.equal(settings.diagnosticReduction,false);
 assert.equal(settings.world?.performanceDiagnostic,false);
 assert.equal(a.enabled,ultra);
 assert.equal(a.pending,false);
 assert.deepEqual([...a.resident].sort(),ultra?['brick','concrete','limestone']:[]);
 if(ultra){
  assert(Number.isSafeInteger(a.compressedBytes)&&a.compressedBytes>0);
  assert(Array.isArray(a.gpuFormats)&&a.gpuFormats.length===3&&a.gpuFormats.every(v=>Number.isInteger(v)&&v>0));
 }
}

function heldMs(report){
 const events=report.browserSchedulerProbe?.observationWindow?.transitions;
 const time=event=>events?.find(row=>row.event===event)?.atMs;
 return time('w-keyup')-time('first-w-keydown');
}

export function checkNativeRide(report,tier,head){
 assert(tier==='high'||tier==='ultra');
 assert(head&&report.sourceHead===head,'Wrong test merge');
 assert.equal(report.mode,'full');
 assert.equal(report.device,'desktop');
 assert.equal(report.requestedSeconds,90);
 assert.match(report.hardware,/^Chrome darwin /);
 assert.equal(report.renderBackend,'angle-metal');
 assert.equal(report.rendererFallback,null);
 for(const gpu of [report.probeRenderer,report.actualGpu?.renderer]){
  assert.match(gpu,/Metal/i);
  assert.doesNotMatch(gpu,/SwiftShader|llvmpipe|software rasterizer/i);
 }
 const p=report.profile;
 assert.equal(p?.stopReason,'trusted-W-keyup');
 assert.deepEqual(p.viewport,[1440,900,1]);
 assert.equal(p.visibilityInterruptions,0);
 assert.equal(p.hiddenSeconds,0);
 // The driver times the key hold. Active seconds count only complete eligible frame intervals.
 assert(heldMs(report)>=90000,'Missing full 90-second trusted key hold');
 assert(Number.isFinite(p.activeSeconds)&&p.activeSeconds>=p.movingSeconds);
 assert(p.frames>=8&&p.movingSeconds>=5&&p.distanceMetres>=3,'Insufficient original ride coverage');
 checkSettings(p.settingsAtStart,tier);
 checkSettings(p.settings,tier);
 const p95=p.metrics?.frameMs?.p95;
 assert(Number.isFinite(p95)&&p95>0&&p95<=50,'Frame p95 must be at most 50 ms');
 assert.equal(p.over250ms,0);
 assert(Number.isFinite(p.maxFrameMs)&&p.maxFrameMs>=p95&&p.maxFrameMs<=250);
 assert.equal(report.gpsRegression?.actualMacMetal,true);
 assert.equal(report.gpsRegression?.settings?.quality,tier);
 assert.equal(report.gpsRegression?.passed,true);
 assert.equal(report.passed,true,'Original ride and GPS gates must pass');
}

if(import.meta.main){
 const [, ,command,tier]=process.argv;
 if(command==='run-ultra')await runUltra();
 else{
  assert.equal(command,'verify');
  const report=JSON.parse(readFileSync(reportPath,'utf8')),p=report.profile;
  const settings=[p?.settingsAtStart,p?.settings].map(s=>s&&({quality:s.quality,effective:s.effectiveQuality,
   ultraActive:s.ultraActive,architecture:s.ultraArchitecture,pixelRatio:s.pixelRatio,adaptiveScale:s.adaptiveScale,
   cap:s.cap,shadows:s.shadowMappingSupported,diagnosticReduction:s.diagnosticReduction,vehicle:s.vehicle}));
  console.log('Metal ride evidence',JSON.stringify({tier,sourceHead:report.sourceHead,passed:report.passed,
   gpu:report.actualGpu,backend:report.renderBackend,viewport:p?.viewport,settings,requestedSeconds:report.requestedSeconds,
   heldMs:heldMs(report),activeSeconds:p?.activeSeconds,frames:p?.frames,movingSeconds:p?.movingSeconds,
   distanceMetres:p?.distanceMetres,p95:p?.metrics?.frameMs?.p95,maxMs:p?.maxFrameMs,over250ms:p?.over250ms,
   gps:report.gpsRegression?.passed,errors:report.errors?.slice(0,3)}));
  checkNativeRide(report,tier,process.env.GITHUB_SHA);
 }
}
