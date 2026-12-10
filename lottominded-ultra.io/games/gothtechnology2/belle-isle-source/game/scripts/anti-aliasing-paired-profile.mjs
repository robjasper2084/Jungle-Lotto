/** Supplemental AA A/B: keep the original native V3 driver byte-identical.
 * Each arm gets a fresh browser, the same build and 90 seconds of trusted
 * input. Instrumented pairs are separate from uninstrumented frame budgets. */
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

const game=resolve(import.meta.dirname,'..'),output=resolve(game,'output/anti-aliasing-comparison');
const device=process.env.BELLE_AA_DEVICE,probe=process.env.BELLE_AA_PROBE==='1',source=process.env.BELLE_PROFILE_SOURCE_SHA;
if(!['desktop','phone'].includes(device)||!/^[0-9a-f]{40}$/.test(source??'')||process.platform!=='darwin')throw Error('AA comparison requires a pinned macOS Metal build and desktop or phone viewport');
const driver=await readFile(resolve(import.meta.dirname,'sustained-hover-v3-profile.mjs'));
const blob=createHash('sha1').update('blob '+driver.length+'\0').update(driver).digest('hex');
if(blob!=='98b3746fbee0366667bc25499fbb77503eccb33f')throw Error('Original V3 driver changed: audit supplemental comparison anchors before running');
const lane=probe?'instrumented':'uninstrumented',directory=resolve(output,device,lane);
await mkdir(directory,{recursive:true});
const summary={version:1,source,driverBlob:blob,device,lane,quality:'high',cap:60,vehicle:'hoverbike',requestedSeconds:90,
 notes:['Diagnostic comparison only. AA Off is not an authorized release quality change.','Same native driver, High quality, cap, camera and trusted 90-second input. Start pose receipts are checked; different travelled distances or route coverage are reported rather than corrected by teleportation.','Explicit renderbufferStorageMultisample and blitFramebuffer CPU durations are not GPU execution or implicit canvas resolve times.'],
 arms:{},matched:null,comparisonValid:false,originalGatesPassed:false};
function replaceOnce(text,from,to){if(text.split(from).length!==2)throw Error('Original driver anchor changed: '+from);return text.replace(from,to);}
function derived(aa){
 let text=driver.toString('utf8');
 text=replaceOnce(text,"const output=hoverV3?resolve(game,'output/hover-v3-native',hoverV3,device):resolve(game,'output/sustained-profile',mode,device);","const output="+JSON.stringify(resolve(directory,aa))+";");
 text=replaceOnce(text,"const quality=device==='phone'?'smooth':'high';","const quality='high';");
 text=replaceOnce(text,"antiAliasing:'automatic'","antiAliasing:"+JSON.stringify(aa));
 text=replaceOnce(text,"await expect(page.locator('#quality')).toHaveValue(quality);","await expect(page.locator('#quality')).toHaveValue(quality);\n await expect(page.locator('#anti-aliasing')).toHaveValue("+JSON.stringify(aa)+");");
 if(probe)text=replaceOnce(text,"+(hoverV3?'&hoverPhysics=v3':''),{waitUntil:'domcontentloaded'}","+(hoverV3?'&hoverPhysics=v3':'')+'&aaProbe=1',{waitUntil:'domcontentloaded'}");
 text=replaceOnce(text,"const holdStarted=performance.now();","report.aaRouteStart=await page.locator('#hover-hud').evaluate(e=>({...e.dataset,altitude:Number(document.querySelector('#hover-altitude')?.textContent)}));\n const holdStarted=performance.now();");
 return text;
}
const exactHead=spawnSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'});
if(exactHead.status!==0||exactHead.stdout.trim()!==source)throw Error('AA comparison checkout differs from build source');
const marker=JSON.parse(await readFile(resolve(game,'dist/belle-v3-native-source.json'),'utf8'));
const indexSha256=createHash('sha256').update(await readFile(resolve(game,'dist/index.html'))).digest('hex');
if(marker.commit!==source||marker.indexSha256!==indexSha256)throw Error('AA comparison build provenance mismatch');
summary.indexSha256=indexSha256;
for(const aa of ['on','off']){
 const temp=resolve(import.meta.dirname,'.aa-comparison-'+device+'-'+lane+'-'+aa+'.mjs');
 let result;
 try{
  await writeFile(temp,derived(aa),{flag:'wx'});
  result=spawnSync(process.execPath,[temp],{cwd:game,stdio:'inherit',env:{...process.env,BELLE_PROFILE_DEVICE:device,BELLE_PROFILE_MODE:'full',BELLE_PROFILE_SECONDS:'90',BELLE_PROFILE_HOVER_V3:'hoverbike',BELLE_PROFILE_SOURCE_SHA:source}});
 }finally{await rm(temp,{force:true});}
 let report=null;try{report=JSON.parse(await readFile(resolve(directory,aa,'report.json'),'utf8'));}catch{}
 const stats=report?.profile,start=stats?.settingsAtStart,end=stats?.settings;
 const hooks=stats?.submissionInstrumentation;
 const operations=stats?.submissionDiagnostics?.operations;
 const checks=['renderbufferStorageMultisample','blitFramebuffer'].every(name=>['atStart','atFinish'].every(boundary=>hooks?.[boundary]?.hooks?.some(h=>h.name==='gl.'+name&&h.status==='installed')));
 const receipt=setting=>setting?.antiAliasing;
 const sampleOk=r=>r?.status==='default-framebuffer'&&r.mode===aa&&r.requested===(aa==='on')&&r.actual===(aa==='on')&&(aa==='on'?r.sampleBuffers>0&&r.samples>1:r.sampleBuffers===0&&r.samples===0)&&r.drawingBuffer?.width>0&&r.drawingBuffer?.height>0;
 summary.arms[aa]={exitCode:result?.status??null,error:result?.error?.message??null,sourceHead:report?.sourceHead??null,renderer:report?.actualGpu??null,backend:report?.renderBackend??null,passed:report?.passed===true,
  settingsAtStart:start?{quality:start.quality,effectiveQuality:start.effectiveQuality,cap:start.cap,pixelRatio:start.pixelRatio,adaptiveScale:start.adaptiveScale,shadowMappingSupported:start.shadowMappingSupported,vehicle:start.vehicle,diagnosticReduction:start.diagnosticReduction,antiAliasing:receipt(start)}:null,
  settingsAtFinish:end?{quality:end.quality,effectiveQuality:end.effectiveQuality,cap:end.cap,pixelRatio:end.pixelRatio,adaptiveScale:end.adaptiveScale,shadowMappingSupported:end.shadowMappingSupported,vehicle:end.vehicle,diagnosticReduction:end.diagnosticReduction,antiAliasing:receipt(end)}:null,
  actualAaVerified:sampleOk(receipt(start))&&sampleOk(receipt(end)),routeStart:report?.aaRouteStart??null,routeEnd:report?.hoverV3?.after??null,places:stats?.places??null,distanceMetres:stats?.distanceMetres??null,activeSeconds:stats?.activeSeconds??null,holdWallMs:report?.hoverV3?.holdWallMs??null,
  completeSamples:report?.hoverV3?.checks?.completeSamples===true,uninterrupted:report?.hoverV3?.checks?.uninterrupted===true,
  trustedInput:stats?.stopReason==='trusted-W-keyup'&&report?.input?.keydowns>=1&&report?.input?.keyups>=1&&!report?.input?.heartbeatError,
  p95Ms:stats?.metrics?.frameMs?.p95??null,p99Ms:stats?.metrics?.frameMs?.p99??null,maxFrameMs:stats?.maxFrameMs??null,stallsOver250ms:stats?.over250ms??null,observedFPS:stats?.observedFPS??null,
  attribution:probe?{hooksVerified:checks,profiledCallbacks:stats?.submissionDiagnostics?.profiledCallbacks??null,multisampleStorage:operations?.multisampleStorage??null,framebufferBlit:operations?.framebufferBlit??null}:null,
  errors:report?.errors??['No report captured']};
}
const on=summary.arms.on,off=summary.arms.off;
const settingKey=s=>s&&JSON.stringify([s.quality,s.effectiveQuality,s.cap,s.pixelRatio,s.adaptiveScale,s.shadowMappingSupported,s.vehicle,s.diagnosticReduction,s.antiAliasing?.drawingBuffer]);
const settings=arm=>arm.settingsAtStart?.quality==='high'&&arm.settingsAtFinish?.quality==='high'&&arm.settingsAtStart?.cap===60&&arm.settingsAtFinish?.cap===60&&arm.settingsAtStart?.vehicle==='hoverbike'&&arm.settingsAtFinish?.vehicle==='hoverbike'&&arm.settingsAtStart?.diagnosticReduction===false&&arm.settingsAtFinish?.diagnosticReduction===false&&settingKey(arm.settingsAtStart)===settingKey(arm.settingsAtFinish);
const pos=p=>p&&['x','y','z','heading'].every(k=>p[k]!==undefined&&p[k]!==''&&Number.isFinite(Number(p[k])));
const startMatched=pos(on.routeStart)&&pos(off.routeStart)&&Math.hypot(Number(on.routeStart.x)-Number(off.routeStart.x),Number(on.routeStart.z)-Number(off.routeStart.z))<=1&&Math.abs(Number(on.routeStart.y)-Number(off.routeStart.y))<=1&&Math.abs(Math.atan2(Math.sin(Number(on.routeStart.heading)-Number(off.routeStart.heading)),Math.cos(Number(on.routeStart.heading)-Number(off.routeStart.heading))))<=.01;
summary.matched={source:on.sourceHead===source&&off.sourceHead===source,nativeMetal:on.backend==='angle-metal'&&off.backend==='angle-metal'&&!!on.renderer&&JSON.stringify(on.renderer)===JSON.stringify(off.renderer),actualAa:on.actualAaVerified&&off.actualAaVerified,settings:settings(on)&&settings(off)&&settingKey(on.settingsAtStart)===settingKey(off.settingsAtStart),startPoseWithinOneMetreAndPoint01Rad:startMatched,
 ninetySeconds:[on,off].every(a=>a.holdWallMs>=90000&&a.activeSeconds>=89&&a.trustedInput&&a.completeSamples&&a.uninterrupted),attribution:!probe||[on,off].every(a=>a.attribution?.hooksVerified&&a.attribution.profiledCallbacks>0&&a.attribution.multisampleStorage&&a.attribution.framebufferBlit)};
summary.comparisonValid=Object.values(summary.matched).every(Boolean);
summary.originalGatesPassed=[on,off].every(a=>a.passed&&Number.isFinite(a.p95Ms)&&a.p95Ms<=50&&a.stallsOver250ms===0);
summary.sameVisitedPlaces=!!on.places&&JSON.stringify(on.places)===JSON.stringify(off.places);
summary.distanceDeltaMetres=Number.isFinite(on.distanceMetres)&&Number.isFinite(off.distanceMetres)?on.distanceMetres-off.distanceMetres:null;
await writeFile(resolve(directory,'comparison.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary));
if(!summary.comparisonValid||!summary.originalGatesPassed)process.exitCode=1;
