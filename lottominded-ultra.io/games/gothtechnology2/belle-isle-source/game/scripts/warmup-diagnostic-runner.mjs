/** Native startup diagnostics only; never a sustained-performance acceptance driver. */
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {digest} from './warmup-diagnostic-source.mjs';
import {createCoopStaticServer} from './coop-static-server.mjs';

const game=resolve(import.meta.dirname,'..'),require=createRequire(resolve(game,'../../package.json'));
const {chromium}=require('@playwright/test');
const device=process.env.BELLE_WARMUP_DEVICE==='phone'?'phone':'desktop';
const revision=process.env.BELLE_WARMUP_REVISION;
if(!['baseline','candidate'].includes(revision))throw Error('Explicit baseline/candidate diagnostic revision required');
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};
const quality=device==='phone'?'smooth':'high';
const output=resolve(game,'output/warmup-diagnostic',revision,device),dist=resolve(game,'dist');
await mkdir(output,{recursive:true});
const report={diagnosticOnly:true,releaseAcceptance:false,sourceHead:null,revision,device,viewport,qualityRequested:quality,
 hardware:'Chrome '+process.platform+' '+process.arch+'; phone viewport is emulated',
 scope:'Instrumented initial startup views only. No 90-second gameplay, visual equivalence, physical-device certification, or GPU execution time measurement.',
 provenance:null,probeRenderer:null,actualGameBackendAfterCapture:null,nativeGameContextVerified:false,startupSucceeded:false,
 diagnosticCaptureComplete:false,state:null,loading:null,telemetry:null,settings:null,probe:null,errors:[],failedRequests:[],elapsedWallMs:null};
const server=createCoopStaticServer(dist);let browser,page,listening=false;
const started=Date.now();
try{
 if(process.platform!=='darwin')throw Error('Warmup diagnostic requires native macOS Chrome/Metal; no software fallback');
 const expected=process.env.BELLE_WARMUP_SOURCE_SHA;
 const provenance=JSON.parse(await readFile(resolve(dist,'warmup-diagnostic-source.json'),'utf8'));
 if(!/^[0-9a-f]{40}$/.test(expected??'')||provenance.sourceHead!==expected||!provenance.diagnosticOnly||provenance.releaseAcceptance!==false)
  throw Error('Diagnostic build provenance mismatch');
 if(digest(await readFile(resolve(dist,'index.html')))!==provenance.build.indexSha256)throw Error('Diagnostic index digest mismatch');
 for(const row of provenance.build.scripts){
  if(!row.path.startsWith('assets/')||row.path.includes('..')||digest(await readFile(resolve(dist,row.path)))!==row.sha256)
   throw Error('Diagnostic bundle digest mismatch: '+row.path);
 }
 const probePath=resolve(import.meta.dirname,'warmup-diagnostic-probe.js');
 if(digest(await readFile(probePath))!==provenance.probeSha256)throw Error('Diagnostic observer digest mismatch');
 report.provenance=provenance;report.sourceHead=expected;
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));listening=true;
 browser=await chromium.launch({channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']});
 const capability=await browser.newPage();
 report.probeRenderer=await capability.evaluate(()=>{
  const gl=document.createElement('canvas').getContext('webgl2');if(!gl)return null;
  const ext=gl.getExtension('WEBGL_debug_renderer_info');return String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));
 });
 await capability.close();
 const metal=value=>typeof value==='string'&&/ANGLE Metal Renderer:\s*Apple/i.test(value)&&!/SwiftShader|llvmpipe|software rasterizer/i.test(value);
 if(!metal(report.probeRenderer))throw Error('Native Metal capability not established: '+report.probeRenderer);
 page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'reduce'});
 await page.bringToFront();page.setDefaultTimeout(180000);
 await page.addInitScript(value=>localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:value,cap:60,antiAliasing:'automatic'})),quality);
 await page.addInitScript({path:probePath});
 page.on('pageerror',error=>{if(report.errors.length<64)report.errors.push(String(error.stack||error));});
 page.on('console',message=>{if(message.type()==='error'&&report.errors.length<64)report.errors.push(message.text());});
 page.on('requestfailed',request=>{if(report.failedRequests.length<64)report.failedRequests.push({url:request.url(),failure:request.failure()});});
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1&locationPerf=1',{waitUntil:'domcontentloaded',timeout:180000});
  await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('#welcome')?.dataset.state),{},{timeout:180000});
 }catch(error){report.errors.push(String(error.stack||error));}
 const snapshot=await page.evaluate(()=>({state:document.querySelector('#welcome')?.dataset.state,
  loading:document.querySelector('#loading')?.textContent,telemetry:window.__belleStartupProfile?.(),
  settings:localStorage.getItem('belle-graphics-v1'),probe:window.__belleWarmupProbe?.snapshot()}));
 Object.assign(report,snapshot);
 // These identity queries occur after capture. The probe refuses them while a view is active.
 report.actualGameBackendAfterCapture=await page.evaluate(()=>window.__belleWarmupProbe?.backendAfterCapture()??null);
 report.nativeGameContextVerified=metal(report.actualGameBackendAfterCapture?.renderer);
 report.startupSucceeded=report.state==='ready';
 report.diagnosticCaptureComplete=!!report.probe?.records?.length&&!report.probe.active&&!report.probe.errors.length;
 if(!report.nativeGameContextVerified)report.errors.push('Actual measured game-context Metal identity not established');
 if(!report.diagnosticCaptureComplete)report.errors.push('Warmup observation was incomplete or observer integrity failed');
 if(!report.startupSucceeded)report.errors.push('Startup did not reach ready; retained failure is diagnostic evidence');
}catch(error){report.errors.push(String(error.stack||error));}
finally{
 await browser?.close().catch(()=>{});
 if(listening)await new Promise(ok=>server.close(ok));
 report.elapsedWallMs=Date.now()-started;
 await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({diagnosticOnly:true,releaseAcceptance:false,sourceHead:report.sourceHead,revision,device,
  startupSucceeded:report.startupSucceeded,nativeGameContextVerified:report.nativeGameContextVerified,
  views:report.probe?.records?.length??0,errors:report.errors.slice(-4)}));
}
process.exitCode=report.startupSucceeded&&report.nativeGameContextVerified&&report.diagnosticCaptureComplete?0:1;
