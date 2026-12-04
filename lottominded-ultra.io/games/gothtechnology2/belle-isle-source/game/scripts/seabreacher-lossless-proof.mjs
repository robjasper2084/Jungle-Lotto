/** Isolated native 4K ABBA comparison. Never substitutes for full-world acceptance. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile,open,readdir} from 'node:fs/promises';
import {resolve,relative,basename,extname,sep} from 'node:path';
import {build,version as esbuildVersion} from 'esbuild';
import {SEABREACHER_LOSSLESS_BASELINE,BLOCK_DURATION_MS,BLOCK_SEQUENCE,PARITY_CASES,
 analyzeLosslessTiming,evaluateLosslessProof,validateLosslessWarmup} from './seabreacher-lossless-proof-support.mjs';

const game=resolve(import.meta.dirname,'..'),motion=process.env.BELLE_WILDLIFE_MOTION??'no-preference';
const compileOnly=process.env.SEABREACHER_LOSSLESS_COMPILE_ONLY==='1';
const output=resolve(game,'output/seabreacher-lossless-proof',motion==='reduce'?'reduce':'no-preference');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const errorText=error=>String(error?.stack??error);
const report={schema:1,compileOnly,releaseAcceptance:false,passed:false,status:'starting',platform:process.platform,motion,
 baselineCommit:SEABREACHER_LOSSLESS_BASELINE,sourceHead:null,sourceVerified:false,browserSourceVerified:false,
 source:null,info:null,warmup:null,warmupRecords:[],timingBlocks:[],parityRows:[],guardRows:[],restoration:null,images:[],browserSources:[],servedAssets:[],errors:[],
 timing:null,result:null,records:{file:'records.ndjson',count:0,sha256:null,bytes:0},
 scope:'One actual Seabreacher WebGL2 context. Exact pinned effect versus candidate, ABBA native 4K timing and pixel/state parity. Full-world acceptance remains independent.'};
await mkdir(output,{recursive:true});
const save=(name,value)=>writeFile(resolve(output,name),JSON.stringify(value,null,2)+'\n');
const checkpoint=()=>save('report.json',report);
const fail=error=>report.errors.push(errorText(error));
let repo,head,server,browser,page,recordsFile,javascript,html;
const records=[],recordBytes=new Map(),responseTasks=new Set(),expectedResponses=new Map(),sourceFiles=new Map(),servedAssets=new Map();
let recoveredErrors=0;

function gitBytes(revision,file){
 const path=relative(repo,file).split(sep).join('/');
 assert(path&&!path.startsWith('../'),'Proof source is outside the checkout');
 return execFileSync('git',['show',revision+':'+path],{cwd:repo,maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']});
}
async function recordSource(file,{pinned=false}={}){
 const bytes=await readFile(file),path=relative(repo,file).split(sep).join('/');
 const row={path,bytes:bytes.length,sha256:digest(bytes),headExact:false,baselineExact:null};
 let committed;
 try{committed=gitBytes(head,file);}catch(error){if(!compileOnly)throw error;}
 row.headExact=!!committed&&Buffer.compare(bytes,committed)===0;
 if(!compileOnly)assert.equal(row.headExact,true,'Working source differs from checked-out HEAD: '+path);
 if(pinned){assert.deepEqual(bytes,gitBytes(SEABREACHER_LOSSLESS_BASELINE,file),'Shared source differs from the pinned baseline: '+path);row.baselineExact=true;}
 const previous=sourceFiles.get(path);if(previous)assert.equal(previous.sha256,row.sha256,'Source changed while bundling: '+path);
 sourceFiles.set(path,row);return bytes;
}
async function installedThreeManifest(){
 const root=resolve(game,'node_modules/three'),files=[];
 async function walk(directory){
  for(const entry of (await readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   const file=resolve(directory,entry.name);
   if(entry.isDirectory())await walk(file);
   else{assert(entry.isFile(),'Unexpected linked installed Three file');const bytes=await readFile(file);files.push({path:relative(root,file).split(sep).join('/'),bytes:bytes.length,sha256:digest(bytes)});}
  }
 }
 await walk(root);files.sort((a,b)=>a.path.localeCompare(b.path));
 const packageJson=JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));
 const lock=JSON.parse(await readFile(resolve(game,'package-lock.json'),'utf8')).packages['node_modules/three'];
 assert.equal(packageJson.version,lock.version,'Installed Three version differs from the pinned lockfile');
 const result={name:packageJson.name,version:packageJson.version,lockIntegrity:lock.integrity,manifestSha256:digest(Buffer.from(JSON.stringify(files))),files};
 await save('installed-three-manifest.json',result);return {...result,files:files.length,manifestFile:'installed-three-manifest.json'};
}
async function retainRecords(rows){
 assert(Array.isArray(rows),'Browser phase omitted its scheduled records');
 const fresh=[];
 for(const row of rows){
  assert.equal(typeof row?.id,'string','Browser records must carry stable string IDs');assert(row.id.length>0,'Empty browser record ID');
  const bytes=JSON.stringify(row),previous=recordBytes.get(row.id);
  if(previous!==undefined){assert.equal(bytes,previous,'A retained browser record was mutated: '+row.id);continue;}
  recordBytes.set(row.id,bytes);records.push(row);fresh.push(bytes);
 }
 if(fresh.length){const chunk=fresh.join('\n')+'\n';await recordsFile.writeFile(chunk);await recordsFile.sync();report.records.bytes+=Buffer.byteLength(chunk);report.records.count=records.length;}
}
async function api(method,args,timeoutMs=90000){
 let timeout;
 try{return await Promise.race([page.evaluate(async({method,args})=>{
  const proof=window.__seabreacherLosslessProof;if(!proof||typeof proof[method]!=='function')throw Error('Missing proof API '+method);
  return await proof[method](args);
 },{method,args}),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Proof API '+method+' exceeded '+timeoutMs+' ms')),timeoutMs);})]);}
 finally{clearTimeout(timeout);}
}
async function recover(){
 if(!page||!recordsFile)return;
 try{
  const available=await page.evaluate(()=>typeof window.__seabreacherLosslessProof?.recover==='function');if(!available)return;
  const result=await api('recover',undefined,15000);await retainRecords(result.records);
  assert(Array.isArray(result.errors),'Recovery omitted browser errors');
  for(const error of result.errors.slice(recoveredErrors))fail(Error('Browser fixture: '+error));recoveredErrors=result.errors.length;
 }catch(error){fail(error);}
}
async function retainImages(id,images){
 assert(Array.isArray(images),'Parity phase omitted its images');
 for(const image of images){
  assert(typeof image.name==='string'&&/^[a-z0-9-]+$/.test(image.name)&&image.name.startsWith(id+'-'),'Unsafe or misattributed image name');
  assert(typeof image.png==='string'&&image.png.startsWith('data:image/png;base64,'),'Expected original browser PNG data');
  const bytes=Buffer.from(image.png.slice('data:image/png;base64,'.length),'base64');
  const file=image.name+'.png';await writeFile(resolve(output,file),bytes);
  const receipt={case:id,file,bytes:bytes.length,sha256:digest(bytes),width:bytes.length>=24?bytes.readUInt32BE(16):null,height:bytes.length>=24?bytes.readUInt32BE(20):null};
  report.images.push(receipt);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Invalid PNG signature');
  const portrait=id==='portrait-cockpit-4k';assert.equal(receipt.width,portrait?2160:3840);assert.equal(receipt.height,portrait?3840:2160);
 }
}

try{
 assert(['reduce','no-preference'].includes(motion),'Unexpected requested motion setting');
 repo=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();
 head=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim();
 if(!compileOnly){assert.equal(process.platform,'darwin','This proof requires native macOS Chrome Metal; no software/headless fallback');assert.equal(head,process.env.BELLE_WILDLIFE_SHA,'Native proof must use the requested exact source HEAD');}
 const effect=resolve(game,'src/belle/seabreacherZCinematic.mjs'),builders=resolve(game,'src/belle/seabreacherZReview.mjs');
 const fixture=resolve(game,'scripts/seabreacher-lossless-proof-browser.ts');
 const baselineBytes=gitBytes(SEABREACHER_LOSSLESS_BASELINE,effect);
 if(!compileOnly)assert.notDeepEqual(await readFile(effect),baselineBytes,'no active optimization candidate; cache reverted after native rejection');
 const buildersBytes=await recordSource(builders,{pinned:true}),buildersExport='\nexport {addBasin,addFish,destroyScene};\n';
 for(const file of [effect,fixture,resolve(game,'scripts/seabreacher-lossless-proof.mjs'),resolve(game,'scripts/seabreacher-lossless-proof-support.mjs'),resolve(game,'scripts/seabreacher-lossless-proof-support.test.mjs')])await recordSource(file);
 await recordSource(resolve(game,'package-lock.json'),{pinned:true});
 await mkdir(resolve(output,'source'),{recursive:true});
 await writeFile(resolve(output,'source/baseline-effect.mjs'),baselineBytes);
 await writeFile(resolve(output,'source/review-builders.mjs'),Buffer.concat([buildersBytes,Buffer.from(buildersExport)]));
 const compiled=await build({absWorkingDir:game,entryPoints:[fixture],bundle:true,format:'esm',target:'es2022',platform:'browser',write:false,metafile:true,logLevel:'error',outfile:resolve(output,'proof.js'),
  plugins:[{name:'exact-seabreacher-baseline',setup(build){
   build.onResolve({filter:/^seabreacher-proof:(baseline|builders)$/},args=>({path:args.path,namespace:'seabreacher-proof-virtual'}));
   build.onLoad({filter:/.*/,namespace:'seabreacher-proof-virtual'},args=>({loader:'js',resolveDir:resolve(game,'src/belle'),
    contents:args.path==='seabreacher-proof:baseline'?baselineBytes.toString('utf8'):buildersBytes.toString('utf8')+buildersExport}));
  }}]});
 javascript=Buffer.from(compiled.outputFiles[0].contents);
 const inputs=Object.keys(compiled.metafile.inputs).sort();
 for(const input of inputs){
  if(input.startsWith('seabreacher-proof-virtual:'))continue;
  const file=resolve(game,input);if(file.includes(sep+'node_modules'+sep))continue;
  await recordSource(file,{pinned:file!==effect&&(/^seabreacherZ.*\.mjs$/.test(basename(file))||['frameBudget.ts','shadowMatrixCache.ts'].includes(basename(file)))});
 }
 const three=await installedThreeManifest();
 html=Buffer.from('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Seabreacher native 4K comparison</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%;outline:none}</style></head><body><canvas id="proof" tabindex="0" aria-label="Seabreacher native 4K comparison"></canvas><script type="module" src="/proof.js"></script></body></html>');
 await writeFile(resolve(output,'proof.js'),javascript);await writeFile(resolve(output,'index.html'),html);await save('bundle-metafile.json',compiled.metafile);
 report.sourceHead=compileOnly?null:head;
 report.source={head,tree:execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:game,encoding:'utf8'}).trim(),baseline:SEABREACHER_LOSSLESS_BASELINE,
  baselineEffect:{sha256:digest(baselineBytes),bytes:baselineBytes.length},builders:{originalSha256:digest(buildersBytes),appendedExport:buildersExport,virtualSha256:digest(Buffer.concat([buildersBytes,Buffer.from(buildersExport)]))},
  files:[...sourceFiles.values()],three,compiler:{name:'esbuild',version:esbuildVersion},bundle:{sha256:digest(javascript),bytes:javascript.length},html:{sha256:digest(html),bytes:html.length},inputs,
  compileOnly,scope:compileOnly?'Compilation only; working edits permitted. No browser, native parity, or performance acceptance.':'Every bundled shared Seabreacher module matches the pinned baseline; candidate and proof sources match checked-out HEAD.'};
 await save('source-receipt.json',report.source);report.sourceVerified=!compileOnly;report.status='compiled';await checkpoint();
 if(!compileOnly){
  recordsFile=await open(resolve(output,'records.ndjson'),'w');
  expectedResponses.set('/',html);expectedResponses.set('/proof.js',javascript);
  const publicRoot=resolve(game,'public');
  server=createServer(async(req,res)=>{
   try{
    const pathname=new URL(req.url,'http://127.0.0.1').pathname;let bytes=expectedResponses.get(pathname);
    if(!bytes){
     const file=resolve(publicRoot,'.'+decodeURIComponent(pathname));assert(file.startsWith(publicRoot+sep),'Unexpected proof resource path');
     bytes=await readFile(file);assert.deepEqual(bytes,gitBytes(head,file),'Served asset differs from checked-out HEAD');
     expectedResponses.set(pathname,bytes);servedAssets.set(pathname,{path:pathname,bytes:bytes.length,sha256:digest(bytes)});
    }
    const types={'.js':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.glb':'model/gltf-binary'};
    res.writeHead(200,{'Content-Type':pathname==='/'?'text/html':types[extname(pathname)]??'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-cache, max-age=0, must-revalidate'});res.end(bytes);
   }catch(error){fail(error);res.writeHead(404);res.end();}
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const require=createRequire(resolve(game,'../../package.json')),{chromium}=require('@playwright/test');
  browser=await chromium.launch({channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']});
  page=await browser.newPage({viewport:{width:3840,height:2160},deviceScaleFactor:1,reducedMotion:motion});page.setDefaultTimeout(90000);
  page.on('pageerror',fail);page.on('console',message=>{if(message.type()==='error')fail(Error('Browser console: '+message.text()));});
  page.on('requestfailed',request=>fail(Error('Request failed: '+request.url()+' '+request.failure()?.errorText)));
  page.on('response',response=>{
   const url=new URL(response.url());if(url.hostname!=='127.0.0.1'){fail(Error('Unexpected external proof response '+response.url()));return;}
   const task=(async()=>{
    assert(response.status()<400,'Proof HTTP failure '+response.status()+' '+url.pathname);
    const bytes=await response.body(),expected=expectedResponses.get(url.pathname);assert(expected,'Unexpected browser-consumed source');assert.deepEqual(bytes,expected,'Browser-consumed bytes differ from verified source '+url.pathname);
    const hash=digest(bytes),file='browser-source/'+hash+(url.pathname==='/'?'.html':extname(url.pathname));
    await mkdir(resolve(output,'browser-source'),{recursive:true});await writeFile(resolve(output,file),bytes);
    report.browserSources.push({path:url.pathname,file,bytes:bytes.length,sha256:hash});
   })().catch(fail);responseTasks.add(task);task.finally(()=>responseTasks.delete(task));
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
  await page.waitForFunction(()=>typeof window.__seabreacherLosslessProof?.timingBlock==='function');
  await page.bringToFront();await page.locator('#proof').focus();
  report.info=await api('info');
  assert.match(report.info.gpu,/Metal/i);assert(!/SwiftShader|llvmpipe|software/i.test(report.info.gpu),'Software renderer is not native evidence');
  assert.deepEqual(report.info.viewport,{width:3840,height:2160,dpr:1});assert.deepEqual(report.info.drawingBuffer,{width:3840,height:2160});assert.deepEqual(report.info.canvasDisplay,{width:3840,height:2160});
  assert.equal(report.info.contextAttributes.preserveDrawingBuffer,false);assert.equal(report.info.motion,motion);
  await Promise.allSettled([...responseTasks]);
  report.browserSourceVerified=report.browserSources.some(row=>row.path==='/'&&row.sha256===digest(html))&&report.browserSources.some(row=>row.path==='/proof.js'&&row.sha256===digest(javascript));
  assert.equal(report.browserSourceVerified,true);assert.equal(report.errors.length,0,'Browser/source errors before timing');
  report.status='warmup';await checkpoint();
  const warmup=await api('warmup');await retainRecords(warmup.records);report.warmup=warmup.row;report.warmupRecords=warmup.records;
  report.warmupValidation=validateLosslessWarmup(warmup.row,warmup.records);
  await save('equal-warmup.json',{row:warmup.row,recordIds:warmup.records.map(row=>row.id),validation:report.warmupValidation});await checkpoint();
  assert.equal(report.warmupValidation.passed,true,'Equal retained initialization failed before the warmed comparison');
  report.status='timing';await checkpoint();
  for(const [blockIndex,variant]of BLOCK_SEQUENCE.entries()){
   const phase=await api('timingBlock',{variant,blockIndex,durationMs:BLOCK_DURATION_MS});await retainRecords(phase.records);
   report.timingBlocks.push(phase.block);await save('timing-block-'+blockIndex+'.json',{block:phase.block,recordIds:phase.records.map(row=>row.id)});
   await checkpoint();console.log(JSON.stringify({phase:'timing',blockIndex,variant,scheduled:phase.block.scheduledRecords,rendered:phase.block.renderedRecords}));
  }
  report.timing=analyzeLosslessTiming(report.timingBlocks,records);await save('timing-analysis.json',report.timing);
  report.status='parity';await checkpoint();
  for(const id of PARITY_CASES){
   const portrait=id==='portrait-cockpit-4k';await page.setViewportSize({width:portrait?2160:3840,height:portrait?3840:2160});
   await page.bringToFront();await page.locator('#proof').focus();
   if(id==='restored-cockpit-4k'){
    const phase=await api('restoreContext');await retainRecords(phase.records);report.restoration=phase.row;
    await save('context-restoration.json',{row:phase.row,recordIds:phase.records.map(row=>row.id)});await checkpoint();
   }
   const phase=await api('parityCase',id);await retainRecords(phase.records);report.parityRows.push(phase.row);
   await save(id+'.json',{row:phase.row,recordIds:phase.records.map(row=>row.id)});await retainImages(id,phase.images);
   assert(phase.row.caseRecords?.every(recordId=>recordBytes.has(recordId)),'Parity references missing scheduled records');
   for(const role of ['baseline','candidate','feature-hidden-control'])assert(report.images.some(image=>image.file===id+'-'+role+'.png'),'Parity image missing: '+id+'-'+role);
   await checkpoint();console.log(JSON.stringify({phase:'parity',id,passed:phase.row.passed,changedPixels:phase.row.changedPixels}));
  }
  report.status='guards';await checkpoint();
  const guards=await api('guardControls');await retainRecords(guards.records);report.guardRows=guards.rows;
  await save('guard-controls.json',{rows:guards.rows,recordIds:guards.records.map(row=>row.id)});
  await recover();report.infoAfter=await api('info');await checkpoint();
 }
}catch(error){fail(error);}
finally{
 if(!compileOnly)await recover();
 if(page)try{await api('dispose',undefined,15000);}catch(error){fail(error);}
 if(!compileOnly)await recover();
 await Promise.allSettled([...responseTasks]);
 if(browser)try{await browser.close();}catch(error){fail(error);}
 if(server)await new Promise(ok=>server.close(ok));
 if(recordsFile){await recordsFile.close();report.records.sha256=digest(await readFile(resolve(output,'records.ndjson')));}
 report.servedAssets=[...servedAssets.values()];
 if(!compileOnly){
  for(const record of records)if(record.error&&record.expectedError!==true)fail(Error('Unexpected render record '+record.id+': '+record.error));
  report.timing=analyzeLosslessTiming(report.timingBlocks,records);report.result=evaluateLosslessProof(report);
  report.passed=report.result.technicalParity&&report.result.usefulGain;
  report.status=report.result.technicalParity?'complete':'incomplete';
  await save('timing-analysis.json',report.timing);
 }else report.status=report.errors.length?'compile-failed':'compiled';
 await checkpoint();
 console.log(JSON.stringify({compileOnly,sourceHead:report.sourceHead,status:report.status,passed:report.passed,
  technicalParity:report.result?.technicalParity??false,usefulGain:report.result?.usefulGain??false,classification:report.result?.classification??'not-measured',
  records:report.records.count,missing:report.result?.missing??[],errors:report.errors}));
 // A complete unfavorable measurement is still retained as evidence. The
 // provisional candidate passes this job only with the declared useful gain.
 if(report.errors.length||(!compileOnly&&!report.passed))process.exitCode=1;
}
