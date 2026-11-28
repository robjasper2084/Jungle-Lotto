/** Diagnostic only. All timing trials are retained; no frame-time/release gate. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {serialize} from 'node:v8';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {game,sha256,fixtureSha256,reportSha256,verifyOriginalSource,createWorkloads,assertExactResult} from './workloads.mjs';
import {readEncodedStagedRoute,decodeStagedRoute} from './codec.mjs';

const rounds=4,transferDeadlineMs=60_000,producerEvidenceDeadlineMs=10_000,cleanupDeadlineMs=5_000;
export function bounded(promise,label,deadlineMs=transferDeadlineMs){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' exceeded the diagnostic '+deadlineMs+' ms deadline')),deadlineMs);})]).finally(()=>clearTimeout(timer));}

/** Retrieve retained instrumentation only. Never execute the producer again,
 * including when an original transfer failed or timed out. */
export async function retainProducerEvidence(page,row,{save,persist,deadlineMs=producerEvidenceDeadlineMs}){
 row.producerEvidence={complete:false,boundToCurrentWorkload:row.producerInstrumentationReset===true,deadlineMs,attemptedAt:new Date().toISOString()};await persist();
 try{
  const evidence=await bounded(page.evaluate(()=>({calls:globalThis.__routeProducerCalls,records:globalThis.__routeProducerRecords,lastInput:globalThis.__lastRouteInput})),'Retain original producer records',deadlineMs);
  row.originalProducerCalls=evidence.calls;row.originalProducerRecords=evidence.records;row.originalLastInput=await save(serialize(evidence.lastInput),'v8');
  row.producerEvidence.complete=true;
  if(row.originalBrowserPreflight)row.originalBrowserPreflight.producer=evidence.records[0]??null;
  for(const [i,trial]of row.trials.entries())trial.producer=evidence.records[i+1]??null;
  return evidence;
 }catch(error){row.producerEvidence.error=String(error?.stack||error);row.errors.push(row.producerEvidence.error);return null;}
 finally{await persist();}
}

/** Save the failed/successful diagnostic state before any cleanup, then retain
 * every bounded cleanup result. A stalled close cannot hide the original error. */
export async function finishDiagnostic(report,persist,{browser,server},deadlineMs=cleanupDeadlineMs){
 report.cleanup={deadlineMs,startedAt:new Date().toISOString(),operations:[]};await persist();
 for(const [name,target]of [['browser',browser],['server',server]])if(target){
  const operation={name,complete:false};report.cleanup.operations.push(operation);await persist();
  try{await bounded(Promise.resolve().then(()=>target.close()),'Close diagnostic '+name,deadlineMs);operation.complete=true;}
  catch(error){operation.error=String(error?.stack||error);report.errors.push(operation.error);report.passed=false;}
  finally{await persist();}
 }
 report.finishedAt=new Date().toISOString();await persist();
}

export async function run(){
 const out=resolve(process.env.BELLE_ROUTE_TRANSPORT_OUT||resolve(game,'output/route-transport-diagnostic'));await mkdir(resolve(out,'objects'),{recursive:true});
 const report={version:1,diagnosticOnly:true,releaseAcceptance:false,performanceAcceptance:false,passed:false,startedAt:new Date().toISOString(),source:null,node:process.version,platform:process.platform,fixtureSha256,originalFailedNativeReportSha256:reportSha256,
  scope:'Native Mac Chrome/Playwright producer-and-transport experiment. Both representations invoke the same unmodified source route sampler against one immutable source-reconstructed ParkTerrain state and identical retained requests. Original producer time and end-to-end time are recorded separately. No full game, native walking, screenshot, graphics-quality or 90-second performance acceptance. No source-output sample or field is omitted.',
  rounds,transferDeadlineMs,producerEvidenceDeadlineMs,cleanupDeadlineMs,workloads:[],browserControls:[],errors:[]};
 let browser,server;
 const saved=new Set();
 async function save(bytes,extension){const digest=sha256(bytes),name='objects/'+digest+'.'+extension;if(!saved.has(name)){await writeFile(resolve(out,name),bytes);saved.add(name);}return{file:name,bytes:bytes.length,sha256:digest};}
 async function persist(){await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');}
 try{
  assert.equal(process.platform,'darwin','This protocol diagnostic requires the original native Mac Chrome installation');
  assert.equal(Number(process.versions.node.split('.')[0]),24,'Retain original Node 24');
  report.source=verifyOriginalSource(process.env.BELLE_ROUTE_TRANSPORT_SOURCE_SHA);
  const helper=resolve(import.meta.dirname,'codec.mjs');report.transportHelperSha256=sha256(await readFile(helper));
  const {fixture,world,browserState,workloads}=await createWorkloads();report.nativeFixtureSource=fixture.source;report.world=world;
  report.originalGeometry=await save(serialize(browserState),'v8');
  const require=createRequire(resolve(game,'../../package.json')),{chromium}=require('@playwright/test');
  report.playwrightVersion=require('@playwright/test/package.json').version;assert.equal(report.playwrightVersion,'1.61.1','Retain original locked Playwright version');
  const gameRequire=createRequire(resolve(game,'package.json')),{createServer}=await import(pathToFileURL(gameRequire.resolve('vite'))),producerSource=await readFile(resolve(import.meta.dirname,'browser-producer.mjs'),'utf8');
  report.browserProducerSha256=sha256(producerSource);
  server=await createServer({root:game,configFile:false,publicDir:resolve(game,'public'),logLevel:'error',cacheDir:resolve(out,'vite-cache'),optimizeDeps:{noDiscovery:true,include:['three','fflate']},server:{host:'127.0.0.1',port:0,strictPort:false},plugins:[{
   name:'original-route-producer-diagnostic',configureServer(vite){vite.middlewares.use((request,response,next)=>{if(new URL(request.url,'http://fixture').pathname==='/'){response.setHeader('Content-Type','text/html');response.end('<!doctype html><meta charset="utf-8"><title>Original route producer diagnostic</title><link rel="icon" href="data:,">');}else next();});},
   resolveId(id){if(id==='/route-producer.mjs')return '\0route-producer.mjs';},load(id){if(id==='\0route-producer.mjs')return producerSource;},
  }]});await server.listen();
  const address=server.httpServer.address();assert(address&&typeof address==='object');const origin='http://127.0.0.1:'+address.port;
  browser=await chromium.launch({channel:'chrome',headless:false,args:['--use-angle=metal']});report.browser=browser.version();report.browserLaunch={channel:'chrome',headless:false,args:['--use-angle=metal']};
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage();page.setDefaultTimeout(90_000);
  page.on('pageerror',error=>report.errors.push(String(error)));page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});
  page.on('requestfailed',request=>report.errors.push('Request failed: '+request.url()+' '+request.failure()?.errorText));
  await page.goto(origin);
  report.gpu=await bounded(page.evaluate(()=>{const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2');if(!gl)throw Error('Original native WebGL2 context unavailable');const debug=gl.getExtension('WEBGL_debug_renderer_info'),renderer=gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),vendor=gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL??gl.VENDOR),version=gl.getParameter(gl.VERSION);gl.getExtension('WEBGL_lose_context')?.loseContext();return{renderer,vendor,version,probeOnly:true};}),'Observe native renderer');
  assert(/Metal/i.test(report.gpu.renderer)&&!/(?:SwiftShader|llvmpipe|software)/i.test(report.gpu.renderer),'Diagnostic browser did not expose the original native Metal renderer');
  report.browserTerrain=await bounded(page.evaluate(async state=>(await import('/route-producer.mjs')).installOriginalRouteProducer(state),browserState),'Install unchanged original browser producer');
  assert.equal(report.browserTerrain.solids,6085);assert.equal(report.browserTerrain.boulders,90);
  for(const workload of workloads){
   const request={method:workload.method,values:workload.values};
   const row={name:workload.name,method:workload.method,provenance:workload.provenance,inputRows:workload.values.length,outputRows:workload.result.length,samples:workload.method==='routeSweeps'?workload.result.reduce((n,r)=>n+r.samples.length,0):null,
    originalRequest:await save(serialize(request),'v8'),originalSourceOutput:await save(serialize(workload.result),'v8'),trials:[],errors:[]};report.workloads.push(row);await persist();
   let producerEvidence;row.producerInstrumentationReset=false;
   try{
   await bounded(page.evaluate(()=>{globalThis.__routeProducerCalls=0;globalThis.__routeProducerRecords=[];globalThis.__lastRouteInput=null;}),'Reset diagnostic producer instrumentation');
   row.producerInstrumentationReset=true;
   const preflightStart=performance.now();row.originalBrowserPreflight={elapsedMs:null,output:null};
   const browserOriginal=await bounded(page.evaluate(({method,values})=>globalThis.__stagedLandmarkProof[method](values),request),'Original browser producer/source binding');
   row.originalBrowserPreflight.elapsedMs=performance.now()-preflightStart;row.originalBrowserPreflight.output=await save(serialize(browserOriginal),'v8');
   assertExactResult(browserOriginal,workload.result);row.originalBrowserPreflight.exactHostSourceAndNativeFixtureBinding=true;
   for(let round=0;round<rounds;round++)for(const kind of round%2?['lossless-string','original-object']:['original-object','lossless-string']){
    const trial={round,kind,order:round%2?'string-first':'object-first',elapsedMs:null,output:null,error:null};row.trials.push(trial);
    const started=performance.now();let result,wire,hasResult=false;
    try{
     if(kind==='original-object')result=await bounded(workload.method==='routeGround'?page.evaluate(values=>globalThis.__stagedLandmarkProof.routeGround(values),workload.values):page.evaluate(values=>globalThis.__stagedLandmarkProof.routeSweeps(values),workload.values),'Original object transfer');
     else{wire=await bounded(page.evaluate(readEncodedStagedRoute,request),'Lossless string transfer');assert.equal(typeof wire,'string','Real source workload unexpectedly used protocol fallback');result=decodeStagedRoute(wire);}
     hasResult=true;
     trial.elapsedMs=performance.now()-started;
     trial.output=await save(serialize(result),'v8');
     if(wire!==undefined)trial.encodedWire=await save(Buffer.from(wire),'txt');
     assertExactResult(result,workload.result);trial.fullDeepEquality=true;trial.exactOwnershipAndKeyOrder=true;
    }catch(error){
     trial.elapsedMs??=performance.now()-started;
     if(hasResult&&!trial.output)trial.output=await save(serialize(result),'v8');
     if(wire!==undefined&&!trial.encodedWire)trial.encodedWire=typeof wire==='string'?await save(Buffer.from(wire),'txt'):await save(serialize(wire),'v8');
     trial.error=String(error?.stack||error);row.errors.push(trial.error);await persist();throw error;
    }
    await persist();
   }
   }catch(error){row.errors.push(String(error?.stack||error));await persist();throw error;}
   finally{producerEvidence=await retainProducerEvidence(page,row,{save,persist});}
   assert(producerEvidence,'Original producer records could not be retained');assert.equal(producerEvidence.calls,rounds*2+1);assert.deepEqual(producerEvidence.lastInput,workload.values);assert.equal(producerEvidence.records.length,producerEvidence.calls);
   for(const trial of row.trials){assert.equal(trial.producer.method,workload.method);assert.equal(trial.producer.inputRows,workload.values.length);assert.equal(trial.producer.error,null);}
   row.allOriginalArgumentsRetained=true;
   row.originalObjectMeanMs=row.trials.filter(t=>t.kind==='original-object').reduce((n,t)=>n+t.elapsedMs,0)/rounds;
   row.losslessStringMeanMs=row.trials.filter(t=>t.kind==='lossless-string').reduce((n,t)=>n+t.elapsedMs,0)/rounds;
   row.observedElapsedRatio=row.losslessStringMeanMs/row.originalObjectMeanMs;
   console.log(JSON.stringify({name:row.name,originalObjectMeanMs:row.originalObjectMeanMs,losslessStringMeanMs:row.losslessStringMeanMs,observedElapsedRatio:row.observedElapsedRatio,allTrialsRetained:true}));
  }
  // Explicit exceptional scalars are a codec contract fixture, not terrain data.
  await page.evaluate(()=>{globalThis.__routeProducerCalls=0;globalThis.__stagedLandmarkProof=Object.freeze({routeGround:()=>{globalThis.__routeProducerCalls++;return[{a:-0,b:NaN,c:Infinity,d:-Infinity,e:undefined,nested:{'':undefined},values:[undefined,-0,NaN]}];}});});
  const scalarBefore=await page.evaluate(()=>globalThis.__stagedLandmarkProof.routeGround([])),scalarWire=await page.evaluate(readEncodedStagedRoute,{method:'routeGround',values:[]}),scalarAfter=decodeStagedRoute(scalarWire);assert.deepEqual(scalarAfter,scalarBefore);assert.equal(await page.evaluate(()=>globalThis.__routeProducerCalls),2);
  report.browserControls.push({name:'all-exceptional-scalars',passed:true,original:await save(serialize(scalarBefore),'v8'),received:await save(serialize(scalarAfter),'v8'),wire:await save(Buffer.from(scalarWire),'txt')});
  for(const kind of ['marker-collision','shared-object','cycle']){
   await page.evaluate(kind=>{globalThis.__routeProducerCalls=0;globalThis.__stagedLandmarkProof=Object.freeze({routeGround:()=>{globalThis.__routeProducerCalls++;if(kind==='marker-collision')return[{__belleRouteScalar_v1__:'-0'}];const shared={x:1};if(kind==='cycle'){shared.self=shared;return[shared];}return[shared,shared];}});},kind);
   const before=await page.evaluate(()=>globalThis.__stagedLandmarkProof.routeGround([])),wire=await page.evaluate(readEncodedStagedRoute,{method:'routeGround',values:[]});assert.notEqual(typeof wire,'string');const after=decodeStagedRoute(wire);assert.deepEqual(after,before);if(kind==='shared-object')assert.equal(after[0],after[1]);if(kind==='cycle')assert.equal(after[0],after[0].self);assert.equal(await page.evaluate(()=>globalThis.__routeProducerCalls),2);
   report.browserControls.push({name:kind,passed:true,usedOriginalValueFallback:true,original:await save(serialize(before),'v8'),received:await save(serialize(after),'v8')});
  }
  await page.evaluate(()=>{globalThis.__routeProducerCalls=0;globalThis.__stagedLandmarkProof=Object.freeze({routeGround:()=>{globalThis.__routeProducerCalls++;throw Error('Retained original producer error');}});});
  const errors=[];for(const query of [()=>page.evaluate(()=>globalThis.__stagedLandmarkProof.routeGround([])),()=>page.evaluate(readEncodedStagedRoute,{method:'routeGround',values:[]})]){try{await query();assert.fail('Original error was swallowed');}catch(error){assert(String(error).includes('Retained original producer error'));errors.push(String(error));}}
  assert.equal(await page.evaluate(()=>globalThis.__routeProducerCalls),2);report.browserControls.push({name:'original-producer-error',passed:true,errors});
  assert.deepEqual(report.errors,[]);assert.deepEqual(verifyOriginalSource(process.env.BELLE_ROUTE_TRANSPORT_SOURCE_SHA),report.source);report.passed=true;
 }catch(error){report.errors.push(String(error?.stack||error));report.passed=false;await persist();}
 finally{await finishDiagnostic(report,persist,{browser,server});}
 console.log(JSON.stringify({passed:report.passed,diagnosticOnly:true,releaseAcceptance:false,source:report.source?.head,workloads:report.workloads.length,errors:report.errors}));if(!report.passed)process.exitCode=1;return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const report=await run();
 // The complete error report is already on disk. Do not let a timed-out close's
 // outstanding Node handles prevent the workflow's always-upload step.
 if(report.cleanup.operations.some(operation=>!operation.complete))process.exit(1);
}
