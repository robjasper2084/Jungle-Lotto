/** Supplemental full-scene instrumentation, NOT an acceptance run.
 * Import the pinned original driver; turn on only its existing local trace probe.
 * Do not replace renderer, camera, timers, input, graphics or frame accounting. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function attributionUrl(value){
 if(typeof value!=='string')return value;
 let url;try{url=new URL(value);}catch{return value;}
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.pathname!=='/'||url.search!=='?profile=1&locationPerf=1'||url.hash)return value;
 url.searchParams.set('renderTrace','1');
 return url.href;
}
export function installAttribution(chromium){
 const evidence={navigations:[]};
 const launch=chromium.launch;
 chromium.launch=async function(...args){
  const browser=await launch.apply(this,args);
  const newPage=browser.newPage;
  browser.newPage=async function(...opts){
   const page=await newPage.apply(this,opts);
   const goto=page.goto;
   page.goto=function(value,...rest){
    const next=attributionUrl(value);
    if(next!==value)evidence.navigations.push({original:value,observed:next});
    return goto.call(this,next,...rest);
   };
   return page;
  };
  return browser;
 };
 return {evidence,restore(){chromium.launch=launch;}};
}

// The browser and the protected driver have already finished. Expose a bounded
// sample in the job log, even if the archive cannot be inspected on this host.
// Inclusive scopes overlap. Query times are per callback, not per object.
const phases=['simulationCpuMs','presentationCpuMs','worldAndActivityCpuMs','renderSubmitCpuMs','hudCpuMs'];
const label=value=>typeof value==='string'?value.slice(0,96):null;
const top=(rows,key,count)=>[...(rows??[])].sort((a,b)=>b[key]-a[key]).slice(0,count);
function scopes(group){
 if(!group)return null;
 return top(Object.entries(group).filter(([name,v])=>name!=='directDraw'&&v.calls>0)
  .map(([name,{calls,cpuMs,maxCpuMs}])=>({name,calls,cpuMs,maxCpuMs})),'cpuMs',3);
}
function work(row){
 if(!row)return null;
 const {sample,x,z,place,renderMs,draws,triangles,submission}=row;
 const draw=top(submission?.topDirectDraws,'cpuMs',1)[0];
 return {sample,x,z,place:label(place),renderSubmitCpuMs:renderMs,draws,triangles,
  largestDirectDraw:draw?{cpuMs:draw.cpuMs,object:label(draw.object),parent:label(draw.parent),
   material:label(draw.material),materialType:label(draw.materialType)}:null,
  compileCalls:submission?.operations.programCompile?.calls??null,linkCalls:submission?.operations.programLink?.calls??null,
  operations:scopes(submission?.operations),shaderQueries:scopes(submission?.shaderQueries)};
}
export function attributionSummary(report){
 const profile=report.profile,coverage=profile.submissionInstrumentation;
 return {diagnosticOnly:true,sourceHead:report.sourceHead,driverPassed:report.passed,
  scope:'CPU observations only. Timings overlap. Preceding work indicates association only.',
  hooks:[coverage?.atStart?.status??null,coverage?.atFinish?.status??null],
  frames:profile.frames,over100ms:profile.over100ms,over250ms:profile.over250ms,
  p95:Object.fromEntries(['frameMs',...phases].map(key=>[key,profile.metrics?.[key]?.p95??null])),
  worstIntervals:top(profile.slowFrames,'frameMs',6).map(row=>{
   // Never substitute the frame being measured for a missing prior callback.
   const prior=row.phaseTiming?.previousCallback,previous=row.previousEligibleCallback;
   const leading=prior?top(phases.map(name=>({name,cpuMs:prior[name]})),'cpuMs',1)[0]:null;
   return {frameMs:row.frameMs,x:row.x,z:row.z,place:label(row.place),
    precedingPhase:leading?{sample:prior.sample,...leading}:null,
    precedingWork:work(prior&&previous?.sample!==prior.sample?null:previous)};
  }),
  largestSubmissions:top(profile.renderDiagnostics?.topRenderWork,'renderMs',3).map(work)};
}

async function run(){
 const game=resolve(import.meta.dirname,'..'),device=process.env.BELLE_PROFILE_DEVICE;
 assert.equal(process.platform,'darwin','Native Metal required');
 assert.equal(device,'desktop');assert.equal(process.env.BELLE_PROFILE_MODE,'full');assert.equal(process.env.BELLE_PROFILE_SECONDS,'90');
 const original=resolve(game,'scripts/sustained-ride-profile.mjs'),bytes=await readFile(original);
 const gitBlob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(gitBlob,'c722b5810a7693e5ece72ed00b4401e7cde7267a');
 const require=createRequire(resolve(game,'../../package.json')), {chromium}=require('@playwright/test');
 const hook=installAttribution(chromium),out=resolve(game,'output/render-submission-attribution/desktop');
 await mkdir(out,{recursive:true});
 const receipt={diagnosticOnly:true,releaseAcceptance:false,sourceHead:process.env.GITHUB_SHA??null,gitBlob,navigations:hook.evidence.navigations,reportSha256:null,coverage:null,error:null};
 try{
  await import('./sustained-ride-profile.mjs');
  const raw=await readFile(resolve(game,'output/sustained-profile/full/desktop/report.json'));
  const report=JSON.parse(raw);receipt.reportSha256=createHash('sha256').update(raw).digest('hex');
  assert.equal(report.sourceHead,receipt.sourceHead);
  assert.equal(report.renderBackend,'angle-metal');
  assert.equal(report.mode,'full');assert.equal(report.device,'desktop');assert.equal(report.requestedSeconds,90);
  assert.equal(hook.evidence.navigations.length,1,'expected a single original ride navigation');
  const submission=report.profile?.submissionDiagnostics,render=report.profile?.renderDiagnostics;
  receipt.coverage={submissionCallbacks:submission?.profiledCallbacks??null,renderCallbacks:render?.profiledCallbacks??null,slowFrames:report.profile?.slowFrames?.length??0,operations:submission?.operations??null};
  assert.ok(render?.profiledCallbacks>0&&submission?.operations,'missing render attribution observations');
  console.log('BELLE_SUBMISSION_SUMMARY '+JSON.stringify(attributionSummary(report)));
  // Keep the original report and exit status, even when it fails. This receipt
  // is supplemental CPU wall-time evidence, never proof of GPU execution.
 }catch(error){receipt.error=String(error?.stack??error);process.exitCode=1;}
 finally{hook.restore();await writeFile(resolve(out,'report.json'),JSON.stringify(receipt,null,2)+'\n');}
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))await run();
