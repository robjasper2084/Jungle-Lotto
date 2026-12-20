/**
 * Actual startup UI, thumbnails and loading media; never imports the main world.
 * Run after generating the real atlas: node scripts/startup-menu-browser-smoke.mjs
 * Optional: --warm-cache. Transform-only: --check-fixture-http (no browser).
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'vite';

const game=resolve(import.meta.dirname,'..');
const output=resolve(game,process.env.BELLE_STARTUP_MENU_OUTPUT||'output/startup-menu');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const transformOnly=process.argv.includes('--check-fixture-http');
const warmCache=process.argv.includes('--warm-cache');
const atlasPath='src/belle/assets/ride-thumbnails.webp',manifestPath='src/belle/assets/ride-thumbnails.json';
const manifest=JSON.parse(await readFile(resolve(game,manifestPath),'utf8'));
const expectedVehicles=['onewheel','hoverbike','jetson','corleo','cadillac','hydraulic-cadillac','chrysler-black'];
assert.deepEqual(manifest.vehicles,expectedVehicles,'Verify every original atlas vehicle');
assert.equal(manifest.width,manifest.tileWidth*manifest.columns);
assert.equal(manifest.height,manifest.tileHeight*manifest.rows);
const atlasBytes=await readFile(resolve(game,atlasPath));
assert.ok(atlasBytes.length>0,'Generate the actual model atlas before running this fixture');
const sourcePaths=['index.html','src/belle/entry.ts','src/belle/style.css','src/belle/startup.ts','src/belle/startup.css',
 'src/belle/loadingFilm.ts','src/belle/loadingFilm.css','src/belle/loadingWorker.js',
 'src/belle/rideSetup.ts','src/belle/rideSetup.css','src/belle/ridePreview.ts',
 'src/belle/rideThumbnails.ts','src/belle/rideThumbnails.css',
 manifestPath,atlasPath,'scripts/startup-menu-browser-smoke.mjs','package-lock.json'];
async function sourceHashes(){return Object.fromEntries(await Promise.all(sourcePaths.map(async path=>[path,hash(await readFile(resolve(game,path)))])));}
const index=await readFile(resolve(game,'index.html'),'utf8');
const entryScript=/<script\b[^>]*\bsrc=(["'])\/src\/belle\/entry\.ts\1[^>]*>\s*<\/script>/g;
assert.equal([...index.matchAll(entryScript)].length,1,'Expected exactly the original entry module');
const fixture=index.replace(entryScript,'')
 .replace('</head>','<link rel="icon" href="data:,"></head>')
 .replace('</body>','<script type="module" src="/startup-menu-fixture.mjs"></script></body>');
const fixtureModule=[
 "import '/src/belle/style.css';",
 "import {createStartup} from '/src/belle/startup.ts';",
 "import {prepareRideThumbnails} from '/src/belle/rideThumbnails.ts';",
 "const startedAt=performance.now(),preparation=prepareRideThumbnails(),controller=createStartup();",
 "const state={startedAt,thumbnailPrepared:false,thumbnailPreparedAt:null,gameReady:false,graphicsHandoff:false,handoffAt:null,readyAt:null,events:[]};",
 "void preparation.then(ok=>{state.thumbnailPrepared=ok;state.thumbnailPreparedAt=performance.now();});",
 "window.__startupMenuFixture={controller,state,",
 " ready(){controller.ready(40);state.gameReady=true;state.readyAt=performance.now();},",
 " snapshot(){return {...state,choice:controller.choice,thumbnailState:document.querySelector('.ride-setup')?.dataset.rideThumbnails,",
 " loadingState:document.querySelector('#welcome')?.dataset.state,startDisabled:document.querySelector('#start')?.disabled,",
 " filmVisible:document.querySelector('#welcome')?.classList.contains('film-visible'),videoCount:document.querySelectorAll('.loading-film').length};}};",
 "for(const type of ['click','keydown'])document.addEventListener(type,event=>{",
 " const target=event.target,card=target?.closest?.('.ride-options label');",
 " if(target?.closest?.('.cinema-ride-picker'))state.events.push({type,trusted:event.isTrusted,key:event.key??null,",
 " vehicle:card?.querySelector('input')?.value??null,target:target.tagName,at:performance.now()});});",
 "void controller.prepareGraphics().then(()=>{state.graphicsHandoff=true;state.handoffAt=performance.now();});",
 "document.body.dataset.fixtureReady='true';",
].join('\n');
const server=await createServer({
 root:game,configFile:false,publicDir:resolve(game,'public'),logLevel:'error',
 define:{'import.meta.env.VITE_REEL_BASE':JSON.stringify('./src/belle/loadingShots/')},
 cacheDir:resolve(output,'vite-cache'),optimizeDeps:{noDiscovery:true,include:['three','fflate']},
 server:{host:'127.0.0.1',port:0,strictPort:false,hmr:false,fs:{allow:[resolve(game,'../..')]}},
 plugins:[{name:'real-startup-menu-fixture',configureServer(server){
  server.middlewares.use((request,response,next)=>{
   if(new URL(request.url,'http://fixture').pathname==='/'){response.setHeader('Content-Type','text/html');response.end(fixture);}else next();
  });
 },resolveId(id){if(id==='/startup-menu-fixture.mjs')return '\0startup-menu-fixture.mjs';},
 load(id){if(id==='\0startup-menu-fixture.mjs')return fixtureModule;}}],
});
await mkdir(output,{recursive:true});
// A later CI step regenerates the sheet. Keep the exact committed image and
// manifest used by this browser report alongside its screenshots.
await writeFile(resolve(output,'tested-ride-thumbnails.webp'),atlasBytes);
await writeFile(resolve(output,'tested-ride-thumbnails.json'),JSON.stringify(manifest,null,2)+'\n');
let revision=null;try{revision=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}
const report={
 schema:1,scope:transformOnly?'HTTP fixture/dependency transform only; no browser verification.':
 'Actual startup/menu component, actual generated vehicle atlas, native browser input and loading media. No world, full gameplay, native-GPU performance, physical-device or release qualification. Cache headers describe this local Vite fixture, not production hosting.',
 sourceRevision:revision,sourceHashes:await sourceHashes(),environment:{node:process.version,platform:process.platform},
 manifest,atlas:{bytes:atlasBytes.length,sha256:hash(atlasBytes)},startedAt:new Date().toISOString(),passed:false,cases:[],errors:[],
};
const isAtlas=url=>/\/ride-thumbnails(?:-[^/.]+)?\.webp$/.test(new URL(url).pathname);
const isModel=url=>/\.(?:glb|gltf)(?:\.gz)?$/.test(new URL(url).pathname);
// GitHub redirects the movie to an extensionless signed URL. Classify the
// request by its public source and keep the signed URL out of failure logs.
function sourceUrl(request){
 while(request.redirectedFrom())request=request.redirectedFrom();
 return request.url();
}
const isMedia=url=>/\.(?:mp4|webm)$/.test(new URL(url).pathname);
const relativeUrl=(url,origin)=>{try{const value=new URL(url);return value.origin===origin?value.pathname+value.search:value.protocol==='data:'?'data:embedded':url;}catch{return String(url);}};
// Vite also requests the .webp?import&url JavaScript module. It is not an image
// transfer; compare resource timing to the exact URL observed by Image.decode().
const atlasDecodes=state=>state.probe.decodes.filter(item=>isAtlas(item.url));
const atlasImageTimings=state=>{
 const urls=new Set(atlasDecodes(state).map(item=>item.url));
 return state.resources.filter(item=>urls.has(item.name));
};
const transferredAtlasBytes=state=>atlasImageTimings(state).reduce((sum,item)=>sum+item.transferSize,0);
function browserProbe(){
 const clean=url=>{try{const parsed=new URL(url,document.baseURI);return parsed.protocol==='data:'?'data:embedded':parsed.href;}catch{return String(url);}};
 const probe=window.__startupMenuProbe={contexts:[],decodes:[],workers:{created:0,terminated:0}};
 for(const prototype of [HTMLCanvasElement.prototype,typeof OffscreenCanvas==='undefined'?null:OffscreenCanvas.prototype]){
  if(!prototype)continue;const original=prototype.getContext;
  prototype.getContext=function(type,...args){if(/^(webgl|webgl2|experimental-webgl)$/.test(type))probe.contexts.push({type,at:performance.now()});return original.call(this,type,...args);};
 }
 const decode=HTMLImageElement.prototype.decode;
 if(decode)HTMLImageElement.prototype.decode=function(...args){
  const image=this,entry={url:clean(image.currentSrc||image.src),startedAt:performance.now(),finishedAt:null,width:0,height:0,error:null};
  probe.decodes.push(entry);
  return decode.apply(this,args).then(value=>{entry.finishedAt=performance.now();entry.width=image.naturalWidth;entry.height=image.naturalHeight;return value;},error=>{entry.finishedAt=performance.now();entry.error=String(error);throw error;});
 };
 if(typeof Worker!=='undefined'){
  const OriginalWorker=Worker;
  window.Worker=class extends OriginalWorker{
   constructor(...args){super(...args);probe.workers.created++;}
   terminate(){probe.workers.terminated++;return super.terminate();}
  };
 }
}
async function waitMenu(page){
 await page.waitForFunction(()=>document.body.dataset.fixtureReady==='true');
 await page.waitForFunction(()=>{
  const value=document.querySelector('.ride-setup')?.dataset.rideThumbnails;
  if(value==='unavailable')throw Error('The real ride thumbnail atlas failed to load or decode');
  return value==='ready'&&window.__startupMenuFixture.state.thumbnailPrepared;
 });
}
async function snapshot(page){
 return page.evaluate(()=>({
  controller:window.__startupMenuFixture.snapshot(),probe:window.__startupMenuProbe,
  resources:performance.getEntriesByType('resource').filter(item=>/ride-thumbnails.*\.webp(?:\?|$)/.test(item.name)).map(item=>({
   name:item.name,initiatorType:item.initiatorType,startTime:item.startTime,duration:item.duration,
   transferSize:item.transferSize,encodedBodySize:item.encodedBodySize,decodedBodySize:item.decodedBodySize,
  })),
 }));
}
async function cells(page){
 return page.locator('svg.ride-thumbnail').evaluateAll(nodes=>nodes.map(svg=>{
  const image=svg.querySelector('image'),clip=svg.querySelector('clipPath'),rect=clip?.querySelector('rect');
  const view=svg.viewBox.baseVal,style=getComputedStyle(svg),input=svg.closest('label')?.querySelector('input'),slot=svg.closest('.ride-preview-slot');
  return {vehicle:svg.dataset.vehicle,viewBox:[view.x,view.y,view.width,view.height],
   overflowX:style.overflowX,overflowY:style.overflowY,hidden:svg.getAttribute('aria-hidden'),
   clip:clip&&rect?{id:clip.id,units:clip.getAttribute('clipPathUnits'),rect:['x','y','width','height'].map(key=>Number(rect.getAttribute(key)||0))}:null,
   image:image?{href:image.getAttribute('href')||image.getAttribute('xlink:href'),clip:image.getAttribute('clip-path'),box:['x','y','width','height'].map(key=>Number(image.getAttribute(key)||0))}:null,
   radio:input?{type:input.type,name:input.name,value:input.value,disabled:input.disabled}:null,
   fallbackIcons:slot?.querySelectorAll('svg:not(.ride-thumbnail)').length??0,
   slotHidden:slot?.getAttribute('aria-hidden')??null,thumbnailReady:slot?.dataset.thumbnailReady};
 }));
}
function assertCells(records){
 assert.equal(records.length,7);assert.deepEqual(records.map(item=>item.vehicle).sort(),[...expectedVehicles].sort());
 assert.equal(new Set(records.map(item=>item.clip?.id)).size,7,'each atlas cell has its own clipping identity');
 for(const item of records){
  const index=manifest.vehicles.indexOf(item.vehicle);
  assert.deepEqual(item.viewBox,[0,0,manifest.tileWidth,manifest.tileHeight]);
  assert.ok(['hidden','clip'].includes(item.overflowX)&&['hidden','clip'].includes(item.overflowY),item.vehicle+' must clip its viewport');
  assert.equal(item.hidden,'true');assert.equal(item.slotHidden,'true');assert.equal(item.thumbnailReady,'true');
  assert.ok(item.fallbackIcons>=1,'the original inline SVG icon is retained');
  assert.deepEqual(item.radio,{type:'radio',name:'startup-vehicle',value:item.vehicle,disabled:false});
  assert.ok(item.clip&&item.image);assert.equal(item.clip.units,'userSpaceOnUse');
  assert.deepEqual(item.clip.rect,[0,0,manifest.tileWidth,manifest.tileHeight],'letterboxing cannot reveal neighboring cells');
  assert.equal(item.image.clip,'url(#'+item.clip.id+')');
  assert.ok(isAtlas(new URL(item.image.href,'http://fixture').href));
  assert.deepEqual(item.image.box,[-(index%manifest.columns)*manifest.tileWidth||0,-Math.floor(index/manifest.columns)*manifest.tileHeight||0,manifest.width,manifest.height]);
 }
}
async function capture(page,record,label){
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const filename=record.name+'-'+label+'.png',bytes=await page.screenshot({path:resolve(output,filename)});
 record.screenshots.push({filename,bytes:bytes.length,sha256:hash(bytes)});
}
let browser,origin;
async function runCase({name,viewport,mobile,reducedMotion}){
 const context=await browser.newContext({viewport,deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,reducedMotion,serviceWorkers:'block'});
 await context.addInitScript(browserProbe);
 const page=await context.newPage();page.setDefaultTimeout(30000);
 const record={name,viewport,mobile,reducedMotion,scope:mobile?'Mobile viewport/touch emulation; not a physical phone or iPad.':'Desktop browser component.',passed:false,screenshots:[],requests:[],runtimeModules:[],atlasResponses:[],failedRequests:[],errors:[]};
 report.cases.push(record);
 const responseJobs=[];let allowMediaAbort=false,closing=false,phase='cold';
 page.on('pageerror',error=>record.errors.push(error.stack||error.message));
 page.on('console',message=>{if(message.type()==='error')record.errors.push(message.text());});
 page.on('request',request=>{
  if(isAtlas(request.url())||isModel(request.url()))record.requests.push({phase,url:relativeUrl(request.url(),origin),kind:isAtlas(request.url())?'atlas':'model',resourceType:request.resourceType()});
  if(/\/src\/belle\/(?:main|world)\.ts$/.test(new URL(request.url()).pathname))record.runtimeModules.push(relativeUrl(request.url(),origin));
 });
 page.on('response',response=>{
  if(response.status()>=400)record.errors.push('HTTP '+response.status()+' '+relativeUrl(sourceUrl(response.request()),origin));
  if(isAtlas(response.url())){
   const responsePhase=phase;
   responseJobs.push(response.allHeaders().then(headers=>record.atlasResponses.push({phase:responsePhase,url:relativeUrl(response.url(),origin),resourceType:response.request().resourceType(),status:response.status(),
    headers:Object.fromEntries(['cache-control','etag','last-modified','content-type','content-length','vary'].filter(key=>headers[key]!==undefined).map(key=>[key,headers[key]]))})).catch(error=>record.errors.push(String(error))));
  }
 });
 page.on('requestfailed',request=>{
  const message=request.failure()?.errorText||'unknown',expected=closing||(allowMediaAbort&&isMedia(sourceUrl(request))&&/ABORT/i.test(message));
  record.failedRequests.push({phase,url:relativeUrl(sourceUrl(request),origin),message,expected});
 });
 const summary=page.locator('.cinema-ride-picker > summary');
 const activate=async locator=>{if(mobile)await locator.tap();else await locator.press('Enter');};
 try{
  await page.goto(origin,{waitUntil:'domcontentloaded'});await waitMenu(page);
  if(reducedMotion==='no-preference'){
   await page.waitForSelector('#welcome.film-visible .loading-film',{state:'visible',timeout:30000});
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('.cinema-title')).opacity==='1');
   await page.waitForFunction(()=>{
    const film=document.querySelector('video.loading-film.race-day-master');
    return film?.currentTime>0&&!film.paused&&film.muted&&!film.error&&film.duration===355;
   });
  }
  assert.equal(await summary.isVisible(),true,'the chooser summary is visible during loading media');
  record.beforeReady=await snapshot(page);
  assert.equal(record.beforeReady.controller.gameReady,false);assert.equal(record.beforeReady.controller.startDisabled,true);
  assert.equal(record.beforeReady.controller.loadingState,'loading');assert.deepEqual(record.beforeReady.probe.contexts,[]);
  if(reducedMotion==='no-preference')assert.equal(record.beforeReady.controller.filmVisible,true);
  await activate(summary);await page.waitForFunction(()=>document.querySelector('.cinema-ride-picker').open);
  record.cells=await cells(page);assertCells(record.cells);await capture(page,record,'loading-chooser');
  const selection=page.locator('input[name="startup-vehicle"][value="cadillac"]'),card=selection.locator('..');
  // Tap the visible label text rather than the center of a tall, partly clipped
  // card. Label activation still uses the actual native radio control.
  if(mobile){const title=card.locator('strong');await title.scrollIntoViewIfNeeded();await title.tap();}
  else{await card.scrollIntoViewIfNeeded();await selection.press('Space');}
  assert.equal(await selection.isChecked(),true);
  assert.equal(await page.locator('input[name="startup-vehicle"]:checked').count(),1);
  assert.equal((await snapshot(page)).controller.choice.vehicle,'cadillac');
  await capture(page,record,'selected-cadillac');
  const beforeReopen=await snapshot(page),imageRequestsBeforeReopen=record.requests.filter(item=>item.kind==='atlas'&&item.resourceType==='image').length;
  await activate(summary);await page.waitForFunction(()=>!document.querySelector('.cinema-ride-picker').open);
  await activate(summary);await page.waitForFunction(()=>document.querySelector('.cinema-ride-picker').open);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const afterReopen=await snapshot(page);
  record.reopening={beforeImageRequests:imageRequestsBeforeReopen,afterImageRequests:record.requests.filter(item=>item.kind==='atlas'&&item.resourceType==='image').length,
   beforeTransfers:atlasImageTimings(beforeReopen),afterTransfers:atlasImageTimings(afterReopen)};
  assert.equal(transferredAtlasBytes(afterReopen),transferredAtlasBytes(beforeReopen),'reopening must not transfer the image again');
  assert.equal(atlasDecodes(afterReopen).length,atlasDecodes(beforeReopen).length,'reopening reuses the shared decode');
  assert.equal(await selection.isChecked(),true,'the native radio choice survives reopening');
  if(reducedMotion==='no-preference')assert.equal((await snapshot(page)).controller.filmVisible,true,'Use this ride must hand off the playing film in this case');
  allowMediaAbort=true;await activate(page.locator('.ride-picker-done'));
  await page.waitForFunction(()=>window.__startupMenuFixture.state.graphicsHandoff);
  record.handoff=await snapshot(page);
  assert.equal(record.handoff.controller.gameReady,false);assert.equal(record.handoff.controller.startDisabled,true);
  assert.equal(record.handoff.controller.videoCount,0);assert.equal(record.handoff.controller.filmVisible,false);
  assert.equal(record.handoff.probe.workers.terminated,record.handoff.probe.workers.created,'release every optional media worker');
  assert.equal(await page.locator('.cinema-ride-picker').getAttribute('open'),null);
  await page.evaluate(()=>window.__startupMenuFixture.ready());assert.equal(await page.locator('#start').isDisabled(),false);
  await activate(summary);await capture(page,record,'ready-chooser');await activate(page.locator('.ride-picker-done'));
  record.final=await snapshot(page);
  assert.equal(record.final.controller.gameReady,true);assert.equal(record.final.controller.loadingState,'ready');
  assert.deepEqual(record.final.probe.contexts,[],'thumbnail-only startup never allocates WebGL');
  assert.deepEqual(record.runtimeModules,[],'the fixture must not import the main runtime or world');
  assert.ok(record.requests.every(item=>item.kind==='atlas'),'the lightweight menu must not download 3D vehicle models');
  assert.ok(record.final.controller.events.length>0&&record.final.controller.events.every(event=>event.trusted),'native keyboard/touch input only');
  const decodes=atlasDecodes(record.final),imageTimings=atlasImageTimings(record.final);
  record.atlasLoading={decodeCalls:decodes.length,imageRequests:record.requests.filter(item=>item.kind==='atlas'&&item.resourceType==='image'),
   resourceTimings:imageTimings,transferredResources:imageTimings.filter(item=>item.transferSize>0)};
  assert.equal(decodes.length,1,'entry preparation and all seven slots share one asynchronous Image.decode()');
  for(const decode of decodes){assert.equal(decode.error,null);assert.equal(decode.width,manifest.width);assert.equal(decode.height,manifest.height);assert.ok(decode.finishedAt>=decode.startedAt);}
  assert.ok(record.atlasLoading.imageRequests.length>0,'the browser must request the actual image');
  assert.equal(record.atlasLoading.transferredResources.length,1,'one cold image transfer supplies the seven slots; SVG memory-cache requests are recorded separately');
  if(warmCache&&name==='desktop'){
   phase='warm-reload';await page.reload({waitUntil:'domcontentloaded'});await waitMenu(page);
   record.warmReload=await snapshot(page);assert.deepEqual(record.warmReload.probe.contexts,[]);assert.equal(record.warmReload.controller.gameReady,false);
  }
  await Promise.all(responseJobs);assert.deepEqual(record.errors,[]);assert.deepEqual(record.failedRequests.filter(request=>!request.expected),[]);
  record.passed=true;
 }catch(error){
  record.failure=error.stack||String(error);
  try{await capture(page,record,'failure');record.failureState=await snapshot(page);}catch(captureError){record.captureFailure=String(captureError);}
  throw error;
 }finally{
  closing=true;try{await context.close();}catch(error){record.errors.push('Context cleanup: '+String(error));}
  await Promise.all(responseJobs);record.passed=record.passed&&!record.errors.length&&!record.failedRequests.some(request=>!request.expected);
 }
 assert.equal(record.passed,true,name+' must remain clean through cleanup');
}
try{
 await server.listen();origin='http://127.0.0.1:'+server.httpServer.address().port;
 if(transformOnly){
  const files=[];
  for(const path of ['/','/startup-menu-fixture.mjs','/src/belle/startup.ts','/src/belle/rideThumbnails.ts','/src/belle/loadingFilm.ts','/'+manifestPath,'/'+atlasPath]){
   const response=await fetch(origin+path),bytes=Buffer.from(await response.arrayBuffer());assert.equal(response.status,200,path+' must serve/transform');
   if(path==='/')assert.doesNotMatch(bytes.toString('utf8'),entryScript,'fixture must not run the main entry');
   if(path.endsWith('.webp'))assert.equal(hash(bytes),report.atlas.sha256,'serve the exact generated atlas');
   if(path.endsWith('.ts')||path.endsWith('.mjs')){
    const javascript=bytes.toString('utf8').replace(/^\/\/# sourceMappingURL=.*$/gm,'');
    assert.doesNotMatch(javascript,/from ['"]three(?:\/|['"])/,path+' must use browser-resolved dependencies');
   }
   files.push({path,status:response.status,bytes:bytes.length});
  }
  report.http=files;report.passed=true;
 }else{
  let playwright;
  for(const packagePath of [process.env.BELLE_PLAYWRIGHT_PACKAGE,resolve(game,'package.json'),resolve(game,'../../package.json'),process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES&&resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'package.json')].filter(Boolean)){
   const require=createRequire(packagePath);
   for(const name of ['playwright','@playwright/test'])try{playwright=require(name);report.environment.playwright=require(name+'/package.json').version;break;}catch{}
   if(playwright)break;
  }
  assert.ok(playwright,'Install Playwright or provide BELLE_PLAYWRIGHT_PACKAGE');
  browser=await playwright.chromium.launch({headless:true,...(process.env.BELLE_BROWSER_PATH?{executablePath:process.env.BELLE_BROWSER_PATH}:{channel:'chrome'}),args:['--no-sandbox','--disable-dev-shm-usage']});
  report.environment.browser=browser.version();
  for(const options of [
   {name:'desktop',viewport:{width:1100,height:800},mobile:false,reducedMotion:'no-preference'},
   {name:'phone',viewport:{width:390,height:844},mobile:true,reducedMotion:'reduce'},
   {name:'phone-landscape',viewport:{width:844,height:390},mobile:true,reducedMotion:'reduce'},
  ]){console.log('Startup menu component: '+options.name);await runCase(options);}
  assert.equal(report.cases.length,3);assert.ok(report.cases.every(item=>item.passed));report.passed=true;
 }
 assert.deepEqual(await sourceHashes(),report.sourceHashes,'startup inputs changed during verification');
}catch(error){report.errors.push(error.stack||String(error));process.exitCode=1;}
finally{
 try{await browser?.close();}catch(error){report.errors.push('Browser cleanup: '+String(error));}
 try{await server.close();}catch(error){report.errors.push('Server cleanup: '+String(error));}
 report.passed=report.passed&&!report.errors.length;report.finishedAt=new Date().toISOString();
 await writeFile(resolve(output,transformOnly?'fixture-http-receipt.json':'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,scope:report.scope,output,cases:report.cases.map(({name,passed,failure})=>({name,passed,failure})),errors:report.errors},null,2));
 if(!report.passed)process.exitCode=1;
}
