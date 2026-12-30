/** Diagnostic-only paired phone experiment. Never merge or deploy the patched build. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {buildInventory,gitBlob,generatedTimingReceipt,RECEIPT} from './sustained-trace-contract.mjs';
import {cdp as send} from './sustained-trace-observer.mjs';
import {TRACE_CATEGORIES,TRACE_FLUSH_MS,stopNativeTrace,trustedRideReceipt} from './macarthur-native-trace-export.mjs';
import {collectWildlifeTraceStream} from './wildlife-trace-transfer.mjs';
import {WILDLIFE_TRACE_PREFIX,WILDLIFE_TRACE_LIMITS,installWildlifeTraceMarkers,summarizeWildlifeTrace} from './wildlife-render-diagnostic-support.mjs';
const game=resolve(import.meta.dirname,'..');
const PIN='2bdcbeffb0488c16b660a7da6508d5aff3175884',TREE='06e50888dbb7ea47d9f948f37ca2bede0356888d';
const DRIVER='98b3746fbee0366667bc25499fbb77503eccb33f';
const dir=resolve(game,'output/macarthur-phone-shadow'),dist=resolve(game,'dist');
const sha=b=>createHash('sha256').update(b).digest('hex');
const save=async(file,value)=>{await mkdir(resolve(file,'..'),{recursive:true});await writeFile(file,JSON.stringify(value,null,2)+'\n');};
const git=(...args)=>execFileSync('git',args,{cwd:game,encoding:'utf8'}).trim();
const root=()=>git('rev-parse','--show-toplevel');
const rel=p=>relative(root(),resolve(game,p));
const exact=(s,b,a)=>{assert.equal(s.split(b).length,2,'Non-unique or missing exact source anchor: '+b);return s.replace(b,a);};
function pinned(){assert.equal(git('rev-parse','HEAD'),PIN);assert.equal(git('rev-parse','HEAD^{tree}'),TREE);}
async function driver(){const b=await readFile(resolve(game,'scripts/sustained-ride-profile.mjs'));assert.equal(gitBlob(b),DRIVER);return b.toString('utf8');}
const policyImport="import {forceDiagnosticMappedShadows} from './macarthurDiagnosticPolicy.ts';\n";
const patches=[
 ['src/belle/worldQuality.ts','0eec420ff1364bbfac539c1a7f70067a851da665',[
  ["return quality!=='smooth';","return quality!=='smooth'||forceDiagnosticMappedShadows;"]]],
 ['src/belle/worldPerformancePolicy.ts','b05c638ca991aca706a692aaef08663d0a230075',[
  ['export function directionalShadowResolution(quality:WorldPerformanceTier,software=false):number{','export function directionalShadowResolution(quality:WorldPerformanceTier,software=false):number{\n if(forceDiagnosticMappedShadows&&quality===\'smooth\')quality=\'high\';'],
  ['export function directionalCasterEligible(quality:WorldPerformanceTier,distance:number,radius:number,authored:boolean):boolean{','export function directionalCasterEligible(quality:WorldPerformanceTier,distance:number,radius:number,authored:boolean):boolean{\n if(forceDiagnosticMappedShadows&&quality===\'smooth\')quality=\'high\';']]],
 ['src/belle/islandSky.ts','9864435d7b0eee3caf88c4ad31465025216cc3a7',[
  ["shadowQuality=q!=='smooth';","shadowQuality=q!=='smooth'||forceDiagnosticMappedShadows;"]]],
 ['src/belle/renderSubmissionDiagnostics.ts','14d16134bd905155c840fd385dd87b131b392dac',[
  ['return new SubmissionProbe(renderer,scene,clock);',"const probe=new SubmissionProbe(renderer,scene,clock);\n  if(typeof window!=='undefined')Object.defineProperty(window,'__macarthurDiagnosticDraws',{configurable:true,value:()=>({depthDraws:diagnosticDepthDraws,colorDraws:diagnosticColorDraws,slowCalls:diagnosticSlowCalls.slice(),dropped:diagnosticDropped})});\n  return probe;"],
  ['private leave(token:Token,args:unknown[]){','private leave(token:Token,args:unknown[],method:string){'],
  ["if(token.operation==='directDraw')this.recordDraw(duration,args);", "if(token.operation==='directDraw'){\n      if(args[1]===null)diagnosticDepthDraws++;else diagnosticColorDraws++;\n      this.recordDraw(duration,args);\n    }\n    if(duration>=25&&token.operation!=='directDraw'&&token.operation!=='matrix'){\n      if(diagnosticSlowCalls.length<2048)diagnosticSlowCalls.push({method,kind:token.operation,startMs:token.start,endMs:end,durationMs:duration,pname:typeof args[1]==='number'&&method==='gl.getProgramParameter'?args[1]:null});else diagnosticDropped++;\n    }"],
  ['probe.leave(token,args);','probe.leave(token,args,name);']]]
];
const policyFile='src/belle/macarthurDiagnosticPolicy.ts';
const policySource="/** Disposable local diagnostic build ONLY. Same bytes in both phone lanes. */\nexport const forceDiagnosticMappedShadows=typeof location!=='undefined'&&location.hostname==='127.0.0.1'&&new URLSearchParams(location.search).get('diagnosticMappedShadows')==='1';\n";
const drawPrelude="let diagnosticDepthDraws=0,diagnosticColorDraws=0,diagnosticDropped=0;\nconst diagnosticSlowCalls:{method:string;kind:string;startMs:number;endMs:number;durationMs:number;pname:number|null}[]=[];\n";
async function prepare(){
 pinned();await driver();assert.equal(git('diff','--name-only','HEAD','--'),'');
 const files=[];
 for(const [path,blob,replacements] of patches){
  const b=await readFile(resolve(game,path));assert.equal(gitBlob(b),blob);
  let s=b.toString('utf8');for(const [before,after] of replacements)s=exact(s,before,after);
  s=(path.endsWith('renderSubmissionDiagnostics.ts')?drawPrelude:policyImport)+s;
  files.push({path,originalBlob:blob,originalSha256:sha(b),patchedSha256:sha(s),replacements,prepend:path.endsWith('renderSubmissionDiagnostics.ts')?drawPrelude:policyImport});
  await writeFile(resolve(game,path),s);
 }
 await writeFile(resolve(game,policyFile),policySource,{flag:'wx'});
 files.push({path:policyFile,originalBlob:null,patchedSha256:sha(policySource),newSource:policySource});
 await save(resolve(dir,'patch-receipt.json'),{base:PIN,tree:TREE,files,patchSha256:sha(JSON.stringify(files)),diagnosticOnly:true,releaseAcceptance:false});
}
async function receipt(){
 pinned();await driver();const patch=JSON.parse(await readFile(resolve(dir,'patch-receipt.json')));
 assert.equal(patch.patchSha256,sha(JSON.stringify(patch.files)));
 for(const f of patch.files)assert.equal(sha(await readFile(resolve(game,f.path))),f.patchedSha256,'Patched input changed during build');
 const generated=rel('../research/street-detail-stats.json'),changed=git('diff','--name-only','HEAD','--').split('\n').filter(Boolean);
 const expected=new Set(patch.files.filter(f=>f.originalBlob).map(f=>rel(f.path)));
 assert(changed.every(f=>expected.has(f)||f===generated)&&[...expected].every(f=>changed.includes(f)),'Unexpected tracked build mutation');
 let generatedTiming=null;
 if(changed.includes(generated))generatedTiming=generatedTimingReceipt(Buffer.from(execFileSync('git',['show',PIN+':'+generated],{cwd:game})),await readFile(resolve(root(),generated)));
 const marker={version:1,repository:'robjasper2084/Jungle-Lotto',commit:PIN,baseCommit:PIN,candidate:'phone-shadow-pair',sourceState:'base-plus-verified-patch',patchSha256:patch.patchSha256,buildId:'macarthur-phone-shadow-'+patch.patchSha256,builtAt:new Date().toISOString(),indexSha256:sha(await readFile(resolve(dist,'index.html'))),profileQuery:'manual'};
 await save(resolve(dist,'__belle_test_build.json'),marker);
 const files=await buildInventory(dist);
 await save(resolve(dist,RECEIPT),{diagnosticOnly:true,releaseAcceptance:false,base:PIN,tree:TREE,patch,generatedTiming,marker,files,driverBlob:DRIVER});
 console.log('Verified diagnostic build',marker.buildId,files.length,'files');
}
const changes=[
 ["'/?profile=1'","'/?profile=manual&diagnosticMappedShadows='+(process.env.BELLE_PHONE_SHADOW_POLICY==='mapped'?'1':'0')"],
 ['const report={sourceHead:process.env.GITHUB_SHA||null,','const report={sourceHead:process.env.BELLE_PINNED_DIAGNOSTIC_BASE,diagnosticOnly:true,sourceState:\'base-plus-verified-patch\',shadowPolicy:process.env.BELLE_PHONE_SHADOW_POLICY,'],
 ['const begin=Date.now();let browser,page;','const begin=Date.now();let browser,page,shadowProbe;'],
 ['const navigationStarted=Date.now();','shadowProbe=await setupMacArthurPhoneProbe(browser,page);\n const navigationStarted=Date.now();'],
 ["await panel.getByRole('button',{name:'Start 10-minute capture'}).click();","await shadowProbe.start();\n await panel.getByRole('button',{name:'Start 10-minute capture'}).click();"],
 [' // Local RideProfile finishes on real W-keyup; keyboard input and GPU frames are unmodified.',' // Diagnostic manual capture stops after trusted W-keyup using the original visible control.'],
 [" if(!await panel.evaluate(node=>node.open))await panel.locator('summary').click();\n await expect(panel.getByRole('button',{name:'Start 10-minute capture',exact:true})).toBeVisible();"," if(!await panel.evaluate(node=>node.open))await panel.locator('summary').click();\n await panel.getByRole('button',{name:'Stop and show report',exact:true}).click();\n await expect(panel.getByRole('button',{name:'Start 10-minute capture',exact:true})).toBeVisible();"],
 ["if(report.profile.stopReason!=='trusted-W-keyup')","if(report.profile.stopReason!=='manual')"],
 [" report.profile=JSON.parse(await panel.locator('textarea').inputValue());"," report.profile=JSON.parse(await panel.locator('textarea').inputValue());\n await shadowProbe.finish();"],
 [" report.elapsedWallMs=Date.now()-begin;"," await shadowProbe?.finish();\n report.elapsedWallMs=Date.now()-begin;"]
];
const driverImport="import {setupMacArthurPhoneProbe} from './macarthur-phone-shadow-diagnostic.mjs';\n";
async function derive(){
 pinned();const original=await driver(),build=JSON.parse(await readFile(resolve(dist,RECEIPT)));
 assert.equal(build.base,PIN);assert.equal(build.tree,TREE);assert.equal(build.driverBlob,DRIVER);
 assert.equal(build.patch.patchSha256,sha(JSON.stringify(build.patch.files)));
 assert.equal(build.patch.patchSha256,'909e578ec8630ffea2470ac1817cac52f248ffe797bd98af26d70b41c4d0cb1b','Previous tested patch required');
 assert.equal(build.marker.indexSha256,'23c48cdf6734af855687be2d3abda6684f93e879c8fdb5840287a36540748a42');
 assert.equal(sha(JSON.stringify(build.files)),'f84af26419dc9a50d81f030f539313c47f29e554ca1f1fcda07bb7b7beac8a1f','Previous full inventory required');
 assert.deepEqual(await buildInventory(dist),build.files,'Build inventory changed during handoff');
 let s=original;for(const [before,after] of changes)s=exact(s,before,after);
 let reverse=s;for(const [before,after] of [...changes].reverse())reverse=exact(reverse,after,before);assert.equal(reverse,original);
 s=driverImport+s;
 await mkdir(dir,{recursive:true});await writeFile(resolve(game,'scripts/macarthur-phone-manual-driver.mjs'),s);
 await save(resolve(dir,'driver-receipt.json'),{diagnosticOnly:true,releaseAcceptance:false,base:PIN,driverBlob:DRIVER,derivedSha256:sha(s),changes,prepend:driverImport,build});
}
const run=promisify(execFile);
async function host(command,args){try{const v=await run(command,args,{timeout:4000,maxBuffer:1024*1024});return {stdout:v.stdout,stderr:v.stderr};}catch(error){return {error:String(error),stdout:error.stdout??'',stderr:error.stderr??''};}}
export async function setupMacArthurPhoneProbe(browser,page){
 const build=JSON.parse(await readFile(resolve(dist,RECEIPT)));
 const e={diagnosticOnly:true,releaseAcceptance:false,base:PIN,marker:build.marker,shadowPolicy:process.env.BELLE_PHONE_SHADOW_POLICY,
  errors:[],memorySamples:[],scripts:[],memoryCaveat:'Host vm_stat/swap are host-wide; PID RSS includes shared pages. Neither is exact app VRAM or proof of swapping causation.'};
 const fail=(name,error)=>e.errors.push({name,error:String(error?.stack??error)});
 const optional=async(session,method,params)=>{try{return await send(session,method,params);}catch(error){fail(method,error);return null;}};
 const out=(name,value)=>save(resolve(dir,name),value);
 const tasks=new Set();let browserCDP,pageCDP,trace=false,cpu=false,timer,pending,finishing,started=false;
 const expected=new Map(build.files.map(f=>[f.file,f]));
 await page.addInitScript(installWildlifeTraceMarkers,{prefix:WILDLIFE_TRACE_PREFIX});
 await page.addInitScript(()=>{performance.setResourceTimingBufferSize(5000);let full=0;performance.addEventListener('resourcetimingbufferfull',()=>full++);Object.defineProperty(window,'__macarthurResourceEvidence',{value:()=>({bufferFullEvents:full,entries:performance.getEntriesByType('resource').map(x=>x.toJSON())})});});
 page.on('response',response=>{
  const u=new URL(response.url());if(u.hostname!=='127.0.0.1'||!u.pathname.endsWith('.js'))return;
  const task=(async()=>{const name=decodeURIComponent(u.pathname).slice(1),row=expected.get(name);assert(row,'Unbound browser JS '+name);assert.equal(response.status(),200);
   const bytes=await response.body();assert.equal(bytes.length,row.bytes);assert.equal(sha(bytes),row.sha256);
   const file='consumed/'+row.sha256+'.js';await mkdir(resolve(dir,'consumed'),{recursive:true});await writeFile(resolve(dir,file),bytes);
   e.scripts.push({url:response.url(),file,sha256:row.sha256,bytes:bytes.length});
  })().catch(error=>fail('browser response',error));tasks.add(task);task.finally(()=>tasks.delete(task));
 });
 async function snapshot(){
  if(pending)return pending;
  pending=(async()=>{const at=Date.now(),pids=(e.processesBefore?.processInfo??[]).map(p=>p.id).filter(Number.isSafeInteger);
   const [vm,swap,ps]=await Promise.all([host('/usr/bin/vm_stat',[]),host('/usr/sbin/sysctl',['-n','vm.swapusage']),pids.length?host('/bin/ps',['-p',pids.join(','),'-o','pid=,ppid=,rss=,comm=']):Promise.resolve({error:'No CDP process identities'})]);
   e.memorySamples.push({startWallMs:at,endWallMs:Date.now(),vm,swap,ps});
  })();try{await pending;}finally{pending=null;}
 }
 return {
  async start(){
   started=true;
   try{
    browserCDP=await browser.newBrowserCDPSession();pageCDP=await page.context().newCDPSession(page);
    e.browser=await optional(browserCDP,'Browser.getVersion');e.processesBefore=await optional(browserCDP,'SystemInfo.getProcessInfo');
    e.hostPhysicalBytes=await host('/usr/sbin/sysctl',['-n','hw.memsize']);
    e.before=await page.evaluate(()=>({wallMs:Date.now(),timeOrigin:performance.timeOrigin,nowMs:performance.now(),draws:window.__macarthurDiagnosticDraws?.()}));
    await snapshot();timer=setInterval(()=>{if(e.memorySamples.length<120)void snapshot().catch(error=>fail('host sampler',error));},2000);
    try{await send(pageCDP,'Profiler.enable');await send(pageCDP,'Profiler.setSamplingInterval',{interval:1000});await send(pageCDP,'Profiler.start');cpu=true;}catch(error){fail('Profiler.start',error);}
    e.traceConfiguration={categories:[...TRACE_CATEGORIES],bufferKb:WILDLIFE_TRACE_LIMITS.bufferKb,flushMs:TRACE_FLUSH_MS,scope:'Narrowed native scheduler/GPU trace; V8 CPU samples collected separately'};
    try{await send(browserCDP,'Tracing.start',{transferMode:'ReturnAsStream',streamFormat:'json',streamCompression:'gzip',traceConfig:{recordMode:'recordUntilFull',traceBufferSizeInKb:WILDLIFE_TRACE_LIMITS.bufferKb,includedCategories:[...TRACE_CATEGORIES]}});trace=true;}catch(error){fail('Tracing.start',error);}
   }catch(error){fail('start',error);}
  },
  finish(){
   if(finishing)return finishing;
   return finishing=(async()=>{
    clearInterval(timer);try{if(pending)await pending;if(started)await snapshot();}catch(error){fail('final host sample',error);}
    try{if(!page.isClosed())e.after=await page.evaluate(()=>({wallMs:Date.now(),timeOrigin:performance.timeOrigin,nowMs:performance.now(),draws:window.__macarthurDiagnosticDraws?.(),markers:window.__belleWildlifeTrace?.(),resources:window.__macarthurResourceEvidence?.()}));}catch(error){fail('page evidence',error);}
    if(cpu)try{const p=(await send(pageCDP,'Profiler.stop')).profile;await out('renderer.cpuprofile',p);e.cpu={samples:p.samples?.length??0,sha256:sha(await readFile(resolve(dir,'renderer.cpuprofile')))};}catch(error){fail('Profiler.stop',error);}
    if(trace)try{
     e.traceStop={};
     e.traceComplete=await stopNativeTrace(browserCDP,send,e.traceStop);
     const handle=e.traceComplete.stream;assert(handle,'Missing stream');
     if(e.traceComplete.streamCompression!=='gzip'){await send(browserCDP,'IO.close',{handle});throw Error('Missing requested gzip trace');}
     e.traceTransfer=await collectWildlifeTraceStream({output:dir,limits:WILDLIFE_TRACE_LIMITS,read:({size,timeoutMs})=>send(browserCDP,'IO.read',{handle,size},timeoutMs),close:()=>send(browserCDP,'IO.close',{handle})});
    }catch(error){if(error.traceTransfer)e.traceTransfer=error.traceTransfer;fail('trace transfer',error);}
    if(browserCDP)e.processesAfter=await optional(browserCDP,'SystemInfo.getProcessInfo');
    await Promise.allSettled([...tasks]);
    try{if(e.traceTransfer?.complete&&e.cpu){e.trace=await summarizeWildlifeTrace(resolve(dir,e.traceTransfer.decoded.file),e.after?.markers,JSON.parse(await readFile(resolve(dir,'renderer.cpuprofile'))));assert.equal(e.trace.receipt.sha256,e.traceTransfer.decoded.sha256);}}catch(error){fail('trace verification',error);}
    await out('observer-evidence.json',e);
    await pageCDP?.detach().catch(()=>{});await browserCDP?.detach().catch(()=>{});
   })();
  }
 };
}
async function verify(){
 const r=JSON.parse(await readFile(resolve(game,'output/sustained-profile/full/phone/report.json')));
 const e=JSON.parse(await readFile(resolve(dir,'observer-evidence.json'))),d=JSON.parse(await readFile(resolve(dir,'driver-receipt.json')));
 const p=r.profile??{},on=process.env.BELLE_PHONE_SHADOW_POLICY==='mapped';
 const delta=(e.after?.draws?.depthDraws??NaN)-(e.before?.draws?.depthDraws??NaN);
 const c=p.submissionInstrumentation?.atFinish;
 const rows=(p.slowFrames??[]).filter(x=>Math.abs(x.x-394)<=55&&Math.abs(x.z-712)<=90);
 const checks={source:r.sourceHead===PIN&&r.sourceState==='base-plus-verified-patch'&&e.marker.patchSha256===d.build.patch.patchSha256,
  native:r.renderBackend==='angle-metal'&&/Metal/i.test(r.actualGpu?.renderer??''),fullSmooth:r.device==='phone'&&r.mode==='full'&&r.requestedSeconds===90&&p.settingsAtStart?.quality==='smooth'&&p.settings?.quality==='smooth'&&p.settingsAtStart?.diagnosticReduction===false,
  marker:p.buildAtStart?.status==='available'&&p.buildAtStart?.marker?.patchSha256===e.marker.patchSha256&&p.build?.marker?.patchSha256===e.marker.patchSha256,
  actualShadowPolicy:p.settingsAtStart?.shadowMappingSupported===on&&p.settings?.shadowMappingSupported===on&&Number.isFinite(delta)&&(on?delta>0:delta===0),
  completeOperations:c?.status==='complete'&&e.before?.draws?.dropped===0&&e.after?.draws?.dropped===0,
  actualInput:p.stopReason==='manual'&&r.input?.keydowns>=1&&r.input?.keyups>=1&&p.droppedFrameSamples===0&&p.hiddenSeconds===0&&p.visibilityInterruptions===0&&trustedRideReceipt(e.after?.markers),
  crossedBridge:p.places?.some?.(x=>x==='MacArthur Bridge'||x?.place==='MacArthur Bridge')||rows.length>0,
  completeNativeTrace:e.traceTransfer?.complete===true&&e.traceComplete?.dataLossOccurred!==true&&e.trace?.summary?.errors?.length===0&&e.trace?.summary?.activity?.gpu?.durationEvents>0&&e.trace?.summary?.nativeRide?.durationMs>=90000&&e.scripts.length>0,
  hostSamples:e.memorySamples.length>=30&&e.memorySamples.every(s=>!s.vm.error&&!s.swap.error&&!s.ps.error),
  noObserverErrors:e.errors.length===0};
 const summary={diagnosticOnly:true,releaseAcceptance:false,policy:e.shadowPolicy,checks,collectionComplete:Object.values(checks).every(Boolean),actualDepthDrawDelta:delta,
  frameMetrics:p.metrics?.frameMs,activeSeconds:p.activeSeconds,stallsOver250:p.over250ms,locatedSlowFrames:rows.length,profilePassed:r.passed,retainedErrors:r.errors,
  patchSha256:e.marker.patchSha256,trace:e.trace?.receipt,hostSampleCount:e.memorySamples.length,
  note:'An instrumented comparison of Smooth with mapped shadows disabled vs enabled plus High directional map resolution, landmark caster reach and refresh. Other Smooth quality settings are retained. Not physical-device or original release acceptance. A missing stall is an observation, not grounds for a favorable rerun.'};
 await save(resolve(dir,'collection-summary.json'),summary);console.log(JSON.stringify(summary));assert(summary.collectionComplete,'Incomplete or unqualified diagnostic pair member; retain all evidence');
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 const op={prepare,receipt,derive,verify}[process.argv[2]];assert(op,'Unknown diagnostic action');await op();
}
