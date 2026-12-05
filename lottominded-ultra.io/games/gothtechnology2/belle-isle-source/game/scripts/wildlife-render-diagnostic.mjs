/** Full-quality supplemental trace after a primary failure. Never an acceptance lane. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {cdp} from './sustained-trace-observer.mjs';
import {collectWildlifeTraceStream} from './wildlife-trace-transfer.mjs';
import {createWildlifeAllocationSampler,wildlifeAllocationCollection} from './wildlife-allocation-diagnostic.mjs';
import {WILDLIFE_TRACE_PREFIX,WILDLIFE_TRACE_CATEGORIES,WILDLIFE_TRACE_LIMITS,
 installWildlifeTraceMarkers,summarizeWildlifeTrace,wildlifeDiagnosticCollection,validateWildlifeManualMarker,wildlifeManualProfileBuildMatches} from './wildlife-render-diagnostic-support.mjs';

const game=resolve(import.meta.dirname,'..'),dist=resolve(game,'dist');
const motion=process.env.BELLE_WILDLIFE_MOTION==='reduce'?'reduce':'no-preference';
const output=resolve(game,'output/wildlife-render-diagnostic',motion);
const viewport={width:2560,height:1440};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const save=(file,value)=>writeFile(resolve(output,file),JSON.stringify(value,null,2)+'\n');
const errorText=error=>String(error?.stack??error);
const report={schema:1,diagnosticOnly:true,releaseAcceptance:false,status:'starting',motion,viewport,
 requestedObservers:['shared-geometry-validation-v1'],
 scope:'Fresh full-world native Chrome Metal, 2560×1440 High/cap60, 90 seconds of ordinary foreground W input. Manual renderer hooks, CPU and allocation sampling, and tracing add overhead.',
 source:null,sourceVerified:false,browserSourceVerified:false,primary:null,renderer:null,profile:null,pageEvidence:null,
 traceComplete:null,trace:null,cpu:null,allocation:null,limits:WILDLIFE_TRACE_LIMITS,browserScripts:[],errors:[],unsupported:[],collection:null};
report.requestedObservers.push('allocation-sampling-v1');
await mkdir(output,{recursive:true});
const fail=error=>report.errors.push(errorText(error));
const optional=async(session,method,params)=>{try{return await cdp(session,method,params);}catch(error){report.unsupported.push({method,error:errorText(error)});return null;}};
let server,browser,page,browserSession,gameSession,allocationSampler,cpuRecording=false,traceRecording=false,primaryBytes;
const responseTasks=new Set(),responseErrors=[];

async function endObservations(){
 // A missing/failed allocation export must never prevent the existing CPU
 // profile and native trace from being stopped, retained and validated.
 if(allocationSampler)try{await allocationSampler.stop();}catch(error){fail(error);}
 if(cpuRecording){
  cpuRecording=false;
  try{const result=await cdp(gameSession,'Profiler.stop');const bytes=Buffer.from(JSON.stringify(result.profile)+'\n');
   await writeFile(resolve(output,'renderer.cpuprofile'),bytes);
   report.cpu={file:'renderer.cpuprofile',bytes:bytes.length,sha256:digest(bytes),samples:result.profile.samples?.length??0,
    startTime:result.profile.startTime,endTime:result.profile.endTime};
  }catch(error){fail(error);}
 }
 if(!traceRecording)return;
 traceRecording=false;
 try{
  let notify,timer;const ended=new Promise((ok,reject)=>{notify=ok;timer=setTimeout(()=>reject(Error('Native trace flush exceeded '+WILDLIFE_TRACE_LIMITS.flushMs+' ms')),WILDLIFE_TRACE_LIMITS.flushMs);});
  browserSession.once('Tracing.tracingComplete',notify);
  try{await cdp(browserSession,'Tracing.end');report.traceComplete=await ended;}
  finally{clearTimeout(timer);browserSession.off('Tracing.tracingComplete',notify);}
  assert(report.traceComplete.stream,'Native trace returned no raw stream');
  const handle=report.traceComplete.stream;
  if(report.traceComplete.streamCompression!=='gzip'){
   await cdp(browserSession,'IO.close',{handle});throw Error('Native trace did not return the requested lossless gzip transport');
  }
  report.traceTransfer=await collectWildlifeTraceStream({output,limits:WILDLIFE_TRACE_LIMITS,
   read:({size,timeoutMs})=>cdp(browserSession,'IO.read',{handle,size},timeoutMs),
   close:()=>cdp(browserSession,'IO.close',{handle})});
 }catch(error){if(error.traceTransfer)report.traceTransfer=error.traceTransfer;fail(error);}
}

async function settings(){
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
 await page.locator('#settings-open').click();
 await page.locator('#settings').waitFor({state:'visible'});
}

try{
 assert.equal(process.platform,'darwin','Supplemental wildlife tracing requires native macOS Metal; no software fallback');
 const checkout=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim();
 const tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:game,encoding:'utf8'}).trim();
 assert.equal(checkout,process.env.BELLE_WILDLIFE_SHA,'Diagnostic checkout must match the failed candidate');
 const build=JSON.parse(await readFile(resolve(dist,'belle-wildlife-build.json'),'utf8'));
 const indexSha256=digest(await readFile(resolve(dist,'index.html')));
 assert.equal(build.commit,checkout);assert.equal(build.indexSha256,indexSha256);assert.equal(build.wildlifePreview,true);
 const manualBuildBytes=await readFile(resolve(dist,'__belle_test_build.json'));
 const manualBuild=validateWildlifeManualMarker(JSON.parse(manualBuildBytes),{commit:checkout,indexSha256});
 assert(manualBuild,'Manual build marker does not identify this exact checkout/index');
 const primaryPath=resolve(game,'output/wildlife-evidence',motion,'report.json');
 primaryBytes=await readFile(primaryPath);const primary=JSON.parse(primaryBytes);
 assert.equal(primary.sourceHead,checkout,'Primary report belongs to another source');
 assert.equal(primary.passed,false,'Supplemental trace runs only after a primary failure');
 report.primary={file:relative(output,primaryPath),sha256:digest(primaryBytes),passed:false,
  p95:primary.performance?.profile?.metrics?.frameMs?.p95??null,over250ms:primary.performance?.profile?.over250ms??null};
 report.source={commit:checkout,tree,indexSha256,build,manualBuild,manualBuildSha256:digest(manualBuildBytes)};report.sourceVerified=true;
 const require=createRequire(resolve(game,'../../package.json'));
 const {chromium,expect:rawExpect}=require('@playwright/test'),expect=rawExpect.configure({timeout:90000});
 server=createCoopStaticServer(dist);await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 browser=await chromium.launch({channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']});
 page=await browser.newPage({viewport,deviceScaleFactor:1,reducedMotion:motion});page.setDefaultTimeout(90000);
 await page.addInitScript(()=>localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap:60,antiAliasing:'automatic'})));
 await page.addInitScript(installWildlifeTraceMarkers,{prefix:WILDLIFE_TRACE_PREFIX});
 page.on('pageerror',fail);page.on('console',message=>{if(message.type()==='error')fail(Error(message.text()));});
 page.on('requestfailed',request=>fail(Error('Request failed: '+request.url()+' '+request.failure()?.errorText)));
 page.on('response',response=>{
  const url=new URL(response.url());if(url.hostname!=='127.0.0.1')return;
  if(response.status()>=400)fail(Error('HTTP '+response.status()+' '+url.pathname));
  if(url.pathname!=='/'&&url.pathname!=='/__belle_test_build.json'&&!url.pathname.endsWith('.js'))return;
  const task=(async()=>{
   const name=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).slice(1),path=resolve(dist,name);
   assert(!relative(dist,path).startsWith('..'),'Unexpected source response path');
   const bytes=await response.body(),expected=await readFile(path);assert.equal(digest(bytes),digest(expected),'Browser-consumed source differs from the exact build: '+name);
   const hash=digest(bytes),savedAs='browser-source/'+hash+(name.endsWith('.js')?'.js':name.endsWith('.json')?'.json':'.html');
   await mkdir(resolve(output,'browser-source'),{recursive:true});await writeFile(resolve(output,savedAs),bytes);
   report.browserScripts.push({file:name,url:response.url(),savedAs,bytes:bytes.length,sha256:hash});
  })().catch(error=>responseErrors.push(errorText(error)));responseTasks.add(task);task.finally(()=>responseTasks.delete(task));
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=manual&wildlife-evidence=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 const reduced=page.locator('#startup-motion');if(await reduced.getAttribute('aria-pressed')!==String(motion==='reduce'))await reduced.click();
 await expect(reduced).toHaveAttribute('aria-pressed',String(motion==='reduce'));
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();await page.locator('#start').click();
 await expect(page.locator('body')).not.toHaveClass(/at-start/);await page.bringToFront();
 report.renderer=await page.locator('#game').evaluate(canvas=>{
  const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())throw Error('Game WebGL2 context unavailable');
  const ext=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight};
 });
 assert.match(report.renderer.renderer,/Metal/i);assert(!/SwiftShader|llvmpipe|software/i.test(report.renderer.renderer));
 assert.equal(report.renderer.width,2560);assert.equal(report.renderer.height,1440);
 await settings();await expect(page.locator('#quality')).toHaveValue('high');await expect(page.locator('#fps')).toHaveValue('60');
 await expect(page.locator('#performance-probe-warning')).toHaveCount(0);
 await page.locator('#boerboel-enabled').check();
 if(await page.locator('#sky-cycle').isChecked())await page.locator('#sky-cycle').uncheck();
 await page.locator('#sky-preset').selectOption('12');
 await page.locator('[data-close="settings"]').click();await page.locator('#game').focus();
 await expect.poll(()=>page.evaluate(()=>!!window.__belleWildlifeEvidence?.()?.dog?.loaded)).toBe(true);
 await settings();const panel=page.locator('#ride-profile');if(!await panel.evaluate(node=>node.open))await panel.locator('summary').click();
 browserSession=await browser.newBrowserCDPSession();gameSession=await page.context().newCDPSession(page);
 allocationSampler=createWildlifeAllocationSampler({send:(method,params)=>gameSession.send(method,params),
  writeProfile:(file,bytes)=>writeFile(resolve(output,file),bytes),readProfile:file=>readFile(resolve(output,file))});
 report.allocation=allocationSampler.receipt;
 report.browser=await optional(browserSession,'Browser.getVersion');report.processesBefore=await optional(browserSession,'SystemInfo.getProcessInfo');
 const available=await optional(browserSession,'Tracing.getCategories');report.categories={requested:WILDLIFE_TRACE_CATEGORIES,available:available?.categories??null,enumerationAdvisory:true};
 report.target=await cdp(gameSession,'Target.getTargetInfo');assert.equal(report.target.targetInfo.type,'page');assert.equal(report.target.targetInfo.url,page.url());
 await cdp(gameSession,'Performance.enable');report.metricsBefore=await cdp(gameSession,'Performance.getMetrics');
 try{await cdp(browserSession,'Tracing.start',{transferMode:'ReturnAsStream',streamFormat:'json',streamCompression:'gzip',
  traceConfig:{recordMode:'recordUntilFull',traceBufferSizeInKb:WILDLIFE_TRACE_LIMITS.bufferKb,includedCategories:WILDLIFE_TRACE_CATEGORIES}});traceRecording=true;
 }catch(error){report.unsupported.push({method:'Tracing.start',error:errorText(error)});}
 try{await cdp(gameSession,'Profiler.enable');await cdp(gameSession,'Profiler.setSamplingInterval',{interval:1000});await cdp(gameSession,'Profiler.start');cpuRecording=true;
 }catch(error){report.unsupported.push({method:'Profiler.start',error:errorText(error)});}
 await panel.getByRole('button',{name:'Start 10-minute capture',exact:true}).click();
 await page.locator('[data-close="settings"]').click();await page.bringToFront();await page.locator('#game').focus();
 assert(await page.evaluate(()=>document.visibilityState==='visible'&&document.hasFocus()&&document.activeElement?.id==='game'),'Game input surface is not foreground focused');
 await allocationSampler.start();
 await page.keyboard.down('w');const began=performance.now();let reassertions=0;
 try{while(performance.now()-began<WILDLIFE_TRACE_LIMITS.durationMs){await page.waitForTimeout(450);await page.keyboard.down('w');reassertions++;}}
 finally{await page.keyboard.up('w');}
 report.hold={wallMs:performance.now()-began,reassertions};
 await allocationSampler.stop();
 report.pageEvidence=await page.evaluate(()=>window.__belleWildlifeTrace());
 // Stop sampling before menu/report serialization can allocate. The manual
 // capture can include allocation-export postlude latency; its diagnostic
 // timing is not primary acceptance. Native W markers isolate actual input.
 await settings();if(!await panel.evaluate(node=>node.open))await panel.locator('summary').click();
 await panel.getByRole('button',{name:'Stop and show report',exact:true}).click();
 report.profile=JSON.parse(await panel.locator('textarea').inputValue());await save('manual-ride-profile.json',report.profile);
 assert(wildlifeManualProfileBuildMatches(report.profile.buildAtStart,report.source),'Manual profile start provenance differs from the actual build marker');
 assert(wildlifeManualProfileBuildMatches(report.profile.build,report.source),'Manual profile finish provenance differs from the actual build marker');
 report.metricsAfter=await optional(gameSession,'Performance.getMetrics');report.processesAfter=await optional(browserSession,'SystemInfo.getProcessInfo');
 report.metricScope='CDP counters bracket the manual capture, allocation sampling/export, and menu/focus prelude/postlude. Only mapped native W markers define the 90-second input window; counters are not GPU execution time.';
 await endObservations();
 await Promise.allSettled([...responseTasks]);
 report.browserSourceVerified=report.browserScripts.some(x=>x.file==='index.html'&&x.sha256===indexSha256)&&report.browserScripts.some(x=>x.file.endsWith('.js'))&&
  report.browserScripts.some(x=>x.file==='__belle_test_build.json'&&x.sha256===report.source.manualBuildSha256)&&responseErrors.length===0;
}catch(error){fail(error);}
finally{
 await endObservations();
 await browser?.close().catch(fail);if(server)await new Promise(ok=>server.close(ok));
 await Promise.allSettled([...responseTasks]);
 report.errors.push(...responseErrors);if(responseErrors.length)report.browserSourceVerified=false;
 if(allocationSampler)try{await allocationSampler.qualifySources({pageUrl:report.target?.targetInfo?.url,
  source:report.source,browserSourceVerified:report.browserSourceVerified,browserScripts:report.browserScripts,
  readSource:file=>readFile(resolve(output,file))});}catch(error){fail(error);}
 try{
  if(report.cpu&&report.traceTransfer?.complete){
   report.trace=await summarizeWildlifeTrace(resolve(output,report.traceTransfer.decoded.file),report.pageEvidence,JSON.parse(await readFile(resolve(output,'renderer.cpuprofile'),'utf8')));
   assert.equal(report.trace.receipt.bytes,report.traceTransfer.decoded.bytes,'Decoded trace changed before its full event summary');
   assert.equal(report.trace.receipt.sha256,report.traceTransfer.decoded.sha256,'Decoded trace changed before its full event summary');
  }
 }catch(error){if(error.traceReceipt)report.traceValidation=error.traceReceipt;fail(error);}
 if(primaryBytes)try{assert.equal(digest(await readFile(resolve(game,'output/wildlife-evidence',motion,'report.json'))),digest(primaryBytes),'Primary failure report was modified during supplemental collection');report.primary.unchanged=true;}catch(error){fail(error);}
 report.collection=wildlifeAllocationCollection(wildlifeDiagnosticCollection(report),report.allocation);report.status=report.collection.collectionComplete?'collected':'incomplete';
 await save('report.json',report);
 console.log(JSON.stringify({diagnosticOnly:true,releaseAcceptance:false,status:report.status,source:report.source?.commit,
  motion,missing:report.collection.missing,primary:report.primary,instrumentedP95:report.profile?.metrics?.frameMs?.p95??null,
  allocation:{status:report.allocation?.status??'not-started',sha256:report.allocation?.raw?.sha256??null,errors:report.allocation?.errors??[]},errors:report.errors}));
 if(!report.collection.collectionComplete)process.exitCode=1;
}
