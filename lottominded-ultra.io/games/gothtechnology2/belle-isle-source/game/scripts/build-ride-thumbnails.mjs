/** Build the splash thumbnails from the unchanged production 3D preview factory.
 * Requires the game's installed dependencies, Playwright, Chromium and Python/Pillow.
 * This is an asset-generation component fixture, not native gameplay acceptance.
 * Run: BELLE_BROWSER_PATH=/usr/bin/chromium node scripts/build-ride-thumbnails.mjs
 * Repack verified CI PNGs without starting Vite or a browser:
 * node scripts/build-ride-thumbnails.mjs --pack-captures /path/to/ride-thumbnails
 * Optional evidence pins: BELLE_THUMBNAIL_SOURCE_REVISION,
 * BELLE_THUMBNAIL_CAPTURE_RECEIPT_SHA256, BELLE_THUMBNAIL_CAPTURE_ARCHIVE,
 * BELLE_THUMBNAIL_CAPTURE_ARCHIVE_SHA256, BELLE_THUMBNAIL_CI_RUN,
 * BELLE_THUMBNAIL_CI_ARTIFACT. The original failed receipt is retained verbatim.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createServer} from 'vite';

const game=resolve(import.meta.dirname,'..');
const output=resolve(game,process.env.BELLE_THUMBNAIL_OUTPUT||'output/ride-thumbnails');
const assetDirectory=resolve(game,'src/belle/assets');
const require=createRequire(import.meta.url);
function dependency(name){
 try{return require(name);}catch(error){
  if(!process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES)throw error;
  return createRequire(resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'package.json'))(name);
 }
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const packArgument=process.argv.indexOf('--pack-captures');
const captureDirectory=packArgument<0?null:resolve(process.argv[packArgument+1]||'');
if(packArgument>=0)assert(process.argv[packArgument+1]&&!process.argv[packArgument+1].startsWith('--'),'--pack-captures requires an input directory');
const vehicles=['onewheel','hoverbike','jetson','corleo','cadillac','hydraulic-cadillac','chrysler-black'];
const manifest={width:1840,height:664,tileWidth:460,tileHeight:332,columns:4,rows:2,vehicles};
if(captureDirectory)assert.notEqual(captureDirectory,output,'Recovery output must not overwrite the capture evidence');
await mkdir(output,{recursive:true});await mkdir(assetDirectory,{recursive:true});
const sourcePaths=['src/belle/ridePreview.ts','src/belle/rideSetup.ts','src/belle/rideSetup.css','src/belle/cadillacRide.ts','src/belle/roadCars.mjs','src/belle/loadingShots/chrysler.json','src/belle/vehicles/models.ts','src/belle/wheelProfile.ts','../../swoop-source/src/detroit/electricVehicles.ts','package-lock.json'];
async function sourceHashes(){return Object.fromEntries(await Promise.all(sourcePaths.map(async path=>[path,hash(await readFile(resolve(game,path)))])));}
let revision=process.env.BELLE_THUMBNAIL_SOURCE_REVISION;
if(!revision)try{revision=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{revision=null;}
const receipt={schema:1,scope:'Seven static snapshots of actual production vehicle preview models. The unchanged preview factory supplies camera, scale, lighting, materials, stage and reduced-motion pose. No full-game or hardware-speed certification.',model:process.env.BELLE_THUMBNAIL_MODEL||'GPT-6 Codex',generatorSha256:hash(await readFile(import.meta.filename)),sourceRevision:revision,sourceHashes:await sourceHashes(),manifest,startedAt:new Date().toISOString(),passed:false,tiles:[],modelInputs:{},errors:[]};

// Vite serves both /public/name (a source import) and /name (a public URL).
// Keep their provenance paths distinct so /public/name is never prefixed twice.
function modelInputPath(path){
 const decoded=decodeURIComponent(path);
 assert(decoded.startsWith('/')&&!/[\\?#\0]/.test(decoded)&&!decoded.split('/').some(part=>part==='.'||part==='..'),'Invalid local model request: '+path);
 return decoded.startsWith('/src/')||decoded.startsWith('/public/')?resolve(game,'.'+decoded):resolve(game,'public','.'+decoded);
}

async function packTiles(folder,tiles){
 const python=process.env.CODEX_PRIMARY_RUNTIME_PYTHON||'python3';
 const packed=JSON.parse(execFileSync(python,['-c',`
import io,json,sys,hashlib
from pathlib import Path
from PIL import Image
folder,output=map(Path,sys.argv[1:3])
manifest,expected=json.loads(sys.argv[3]),json.loads(sys.argv[4])
atlas=Image.new('RGBA',(manifest['width'],manifest['height']),(0,0,0,0))
tiles=[]
for index,vehicle in enumerate(manifest['vehicles']):
 source=(folder/(vehicle+'.png')).read_bytes()
 assert len(source)==expected[index]['bytes'],vehicle+' PNG size changed'
 assert hashlib.sha256(source).hexdigest()==expected[index]['sha256'],vehicle+' PNG hash changed'
 image=Image.open(io.BytesIO(source)); assert image.format=='PNG',vehicle+' is not PNG'
 image=image.convert('RGBA')
 assert image.size==(manifest['tileWidth'],manifest['tileHeight']),vehicle+' has the wrong dimensions'
 alpha=image.getchannel('A'); bounds=alpha.getbbox()
 assert bounds and bounds[2]-bounds[0]>40 and bounds[3]-bounds[1]>40,vehicle+' is blank'
 position=((index%manifest['columns'])*manifest['tileWidth'],(index//manifest['columns'])*manifest['tileHeight'])
 atlas.paste(image,position)
 tiles.append({'vehicle':vehicle,'alphaBounds':bounds,'nontransparentPixels':sum(alpha.histogram()[1:])})
target=output/'ride-thumbnails.webp'
atlas.save(target,format='WEBP',lossless=True,quality=100,method=6,exact=True)
decoded=Image.open(target).convert('RGBA')
assert decoded.size==atlas.size
assert decoded.tobytes()==atlas.tobytes(),'Lossless atlas pixels changed'
decoded.save(output/'atlas-review.png')
print(json.dumps({'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'width':decoded.width,'height':decoded.height,'decodedRgbaBytes':decoded.width*decoded.height*4,'pixelExact':True,'tiles':tiles}))
`,folder,output,JSON.stringify(manifest),JSON.stringify(tiles)],{encoding:'utf8'}));
 assert(packed.decodedRgbaBytes<=5*1024*1024,'Atlas exceeds the decoded-memory budget');
 return packed;
}

async function publishAtlas(provenance){
 const bytes=await readFile(resolve(output,'ride-thumbnails.webp'));
 assert.equal(hash(bytes),provenance.atlas.sha256,'Packed atlas changed before publication');
 await writeFile(resolve(assetDirectory,'ride-thumbnails.webp'),bytes);
 await writeFile(resolve(assetDirectory,'ride-thumbnails.json'),JSON.stringify(manifest,null,2)+'\n');
 await writeFile(resolve(assetDirectory,'ride-thumbnails.provenance.json'),JSON.stringify(provenance,null,2)+'\n');
}

if(captureDirectory){
 const recovered={...receipt,schema:2,mode:'verified-capture-repack',scope:receipt.scope+' This run only verifies and packs existing PNGs; it does not rerun GPU rendering.'};
 try{
  const originalBytes=await readFile(resolve(captureDirectory,'generation-receipt.json'));
  const originalHash=hash(originalBytes),capture=JSON.parse(originalBytes.toString('utf8'));
  if(process.env.BELLE_THUMBNAIL_CAPTURE_RECEIPT_SHA256)assert.equal(originalHash,process.env.BELLE_THUMBNAIL_CAPTURE_RECEIPT_SHA256,'Capture receipt hash differs from the supplied evidence pin');
  assert.equal(capture.schema,1,'Unsupported capture receipt schema');
  assert.match(capture.sourceRevision,/^[a-f0-9]{40}$/,'Capture must identify its exact source revision');
  if(process.env.BELLE_THUMBNAIL_SOURCE_REVISION)assert.equal(capture.sourceRevision,process.env.BELLE_THUMBNAIL_SOURCE_REVISION,'Captured source revision differs from the supplied evidence pin');
  assert.deepEqual(capture.manifest,manifest,'Captured tile layout/order differs from this generator');
  assert.deepEqual(capture.sourceHashes,receipt.sourceHashes,'Current preview sources differ from the captured sources');
  assert(Array.isArray(capture.errors),'Capture must include an error log');
  const knownMappingFailure=capture.passed===false&&capture.errors.length===1&&/ENOENT[^\n]*\/public\/public\/belle\/vehicles\/corleo\/manifest\.json/.test(capture.errors[0]);
  assert(capture.passed===true&&capture.errors.length===0||knownMappingFailure,'Capture has a rendering or unsupported failure; it must be rerun');
  assert.equal(capture.tiles?.length,vehicles.length,'Every expected vehicle must have a captured tile');
  for(const[index,vehicle]of vehicles.entries()){
   const tile=capture.tiles[index];assert.equal(tile.vehicle,vehicle);assert.equal(tile.index,index);assert.equal(tile.filename,vehicle+'.png');
   assert(Number.isSafeInteger(tile.bytes)&&tile.bytes>0,'Invalid PNG byte count');assert.match(tile.sha256,/^[a-f0-9]{64}$/,'Invalid PNG hash');
   const bytes=await readFile(resolve(captureDirectory,tile.filename));assert.equal(bytes.length,tile.bytes,vehicle+' PNG byte count differs');assert.equal(hash(bytes),tile.sha256,vehicle+' PNG hash differs');
   assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a',vehicle+' is not a PNG');
   assert(typeof tile.gpu?.renderer==='string'&&tile.gpu.renderer.length>0,'Missing renderer evidence');
   assert(Number.isFinite(tile.gpu.submittedAt)&&Number.isFinite(tile.gpu.completedAt)&&tile.gpu.completedAt>=tile.gpu.submittedAt,'Missing GPU completion evidence');
   assert.equal(tile.gpu.paintOpportunities,2,'Capture must follow two paint opportunities');
  }
  assert(capture.modelInputs&&typeof capture.modelInputs==='object'&&!Array.isArray(capture.modelInputs),'Missing model-input evidence');
  for(const[path,input]of Object.entries(capture.modelInputs)){
   const bytes=await readFile(modelInputPath(path));assert.equal(bytes.length,input.bytes,path+' model-input byte count differs');assert.equal(hash(bytes),input.sha256,path+' model-input hash differs');
  }
  let archive;
  if(process.env.BELLE_THUMBNAIL_CAPTURE_ARCHIVE){
   assert(process.env.BELLE_THUMBNAIL_CAPTURE_ARCHIVE_SHA256,'An archive path requires an expected SHA-256');
   const bytes=await readFile(process.env.BELLE_THUMBNAIL_CAPTURE_ARCHIVE);
   assert.equal(hash(bytes),process.env.BELLE_THUMBNAIL_CAPTURE_ARCHIVE_SHA256,'Capture archive differs from the supplied evidence pin');
   archive={bytes:bytes.length,sha256:hash(bytes)};
  }else assert(!process.env.BELLE_THUMBNAIL_CAPTURE_ARCHIVE_SHA256,'An archive SHA-256 requires its file');
  recovered.sourceRevision=capture.sourceRevision;recovered.tiles=capture.tiles;recovered.modelInputs=capture.modelInputs;
  recovered.capture={receiptSha256:originalHash,receiptBytes:originalBytes.length,originalPassed:capture.passed,originalErrors:capture.errors,browser:capture.browser,startedAt:capture.startedAt,finishedAt:capture.finishedAt,archive,ciRun:process.env.BELLE_THUMBNAIL_CI_RUN||null,ciArtifact:process.env.BELLE_THUMBNAIL_CI_ARTIFACT||null};
  recovered.verification={sourceFiles:Object.keys(capture.sourceHashes).length,pngFiles:vehicles.length,recordedModelInputs:Object.keys(capture.modelInputs).length,sourceHashesMatch:true,pngHashesMatch:true,recordedModelInputsMatch:true,originalCaptureReceiptPreserved:true,modelInputCoverage:knownMappingFailure?'Partial: the CI run stopped hashing model inputs at the duplicated public/public CORLEO manifest path. Unrecorded model hashes are not inferred.':'All model inputs recorded by the original successful run.',recoveredFailure:knownMappingFailure?'Post-capture model-input path mapping failed; all seven PNG captures and GPU completion records are present.':null};
  await writeFile(resolve(output,'capture-generation-receipt.json'),originalBytes);
  recovered.atlas=await packTiles(captureDirectory,capture.tiles);
  assert.deepEqual(await sourceHashes(),capture.sourceHashes,'Preview sources changed during recovery');
  recovered.passed=true;recovered.finishedAt=new Date().toISOString();
  await publishAtlas(recovered);
  await writeFile(resolve(assetDirectory,'ride-thumbnails.capture-receipt.json'),originalBytes);
 }catch(error){recovered.errors.push(error.stack||String(error));recovered.passed=false;recovered.finishedAt=new Date().toISOString();}
 await writeFile(resolve(output,'packing-recovery-receipt.json'),JSON.stringify(recovered,null,2)+'\n');
 console.log(JSON.stringify({passed:recovered.passed,mode:recovered.mode,tiles:recovered.tiles.length,atlas:recovered.atlas,errors:recovered.errors},null,2));
 process.exit(recovered.passed?0:1);
}
const fixture=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Exact vehicle thumbnail generation</title></head><body><section id="welcome"><div class="cinema-actions"></div></section><script type="module" src="/thumbnail-fixture.mjs"></script></body></html>`;
const fixtureModule=`import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createRideSetup} from '/src/belle/rideSetup.ts';
import {createRidePreview} from '/src/belle/ridePreview.ts';
const screen=document.querySelector('#welcome');createRideSetup(screen);
const style=document.createElement('style');style.textContent='html,body{margin:0!important;padding:0!important;background:transparent!important}#welcome,.ride-setup,.ride-options{position:relative!important;width:460px!important;height:332px!important;min-height:0!important;padding:0!important;margin:0!important;border:0!important;background:none!important}.ride-options{display:block!important;gap:0!important}.ride-setup fieldset:not(.vehicle-choice),.ride-setup legend,.cinema-actions,.ride-options strong,.ride-options small,.ride-options input,.ride-options svg,.ride-options label>span:after,.ride-preview-slot:after{display:none!important}.ride-options label{display:none!important;width:460px!important;height:332px!important}.ride-options label.capture-target{display:block!important}.ride-options label>span{display:block!important;position:relative!important;width:460px!important;height:332px!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:none!important}.ride-options .ride-preview-slot{display:block!important;width:460px!important;height:332px!important;margin:0!important;padding:0!important;border:0!important;background:none!important}';document.head.append(style);
const loader=new GLTFLoader(),wheel=await loader.loadAsync('/exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb');
let bike;const loadBike=()=>bike??=loader.loadAsync('/belle/vehicles/hero-hoverbike.glb').then(asset=>asset.scene.getObjectByName('HoverBikeRoot')??asset.scene);
const host=screen.querySelector('.ride-setup'),preview=createRidePreview(host,wheel.scene,loadBike);
window.__thumbnail={select(vehicle){preview.setActive(false);for(const label of host.querySelectorAll('.ride-options > label')){const selected=label.querySelector('input').value===vehicle;label.classList.toggle('capture-target',selected);label.querySelector('input').checked=selected;}preview.setActive(true);window.dispatchEvent(new Event('resize'));},dispose(){preview.dispose();}};
document.body.dataset.fixtureReady='true';
window.addEventListener('pagehide',()=>preview.dispose());`;
const server=await createServer({root:game,configFile:false,publicDir:resolve(game,'public'),logLevel:'error',define:{'import.meta.env.VITE_REEL_BASE':JSON.stringify('./src/belle/loadingShots/')},cacheDir:resolve(output,'vite-cache'),optimizeDeps:{noDiscovery:true,include:['three','fflate']},server:{host:'127.0.0.1',port:0,strictPort:false},plugins:[{name:'exact-ride-thumbnails',configureServer(server){server.middlewares.use((request,response,next)=>{if(new URL(request.url,'http://fixture').pathname==='/'){response.setHeader('Content-Type','text/html');response.end(fixture);}else next();});},resolveId(id){if(id==='/thumbnail-fixture.mjs')return '\0thumbnail-fixture.mjs';},load(id){if(id==='\0thumbnail-fixture.mjs')return fixtureModule;}}]});
if(process.argv.includes('--check-fixture-http')){
 const check={scope:'HTTP fixture and dependency transform only; no browser or image generation.',passed:false,files:[],modelPathMappings:[],errors:[]};
 try{
  for(const path of ['/public/belle/vehicles/corleo/manifest.json','/belle/vehicles/corleo/manifest.json']){
   const file=modelInputPath(path);assert.equal(file,resolve(game,'public/belle/vehicles/corleo/manifest.json'));
   check.modelPathMappings.push({path,sha256:hash(await readFile(file))});
  }
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
  const wheelDependency='/@fs/'+resolve(game,'../../swoop-source/src/detroit/electricVehicles.ts').replaceAll('\\','/');
  for(const path of ['/thumbnail-fixture.mjs','/src/belle/ridePreview.ts','/src/belle/wheelProfile.ts',wheelDependency,'/src/belle/roadCars.mjs','/src/belle/loadingShots/chrysler.json']){
   const response=await fetch(origin+path),source=await response.text();assert.equal(response.status,200,path+' must compile/serve');
   if(path.endsWith('.json'))assert.equal(hash(Buffer.from(source)),receipt.sourceHashes['src/belle/loadingShots/chrysler.json'],'Chrysler JSON must retain its exact source bytes');
   else{
    const javascript=source.replace(/^\/\/# sourceMappingURL=.*$/gm,'');
    assert(!/from ['"]three(?:\/|['"])/.test(javascript),path+' must have Vite-transformed browser imports');
    if(path.endsWith('roadCars.mjs')){assert(source.includes('./src/belle/loadingShots/'),'Chrysler data base must match the original authoring config');const environment=javascript.match(/^import\.meta\.env = (\{.*?\});/m);assert(environment,'Vite must expose the fixture environment');assert.equal(JSON.parse(environment[1]).VITE_REEL_BASE,'./src/belle/loadingShots/','Reel base must have the exact dev value');}
   }
   check.files.push({path,status:response.status,transformedBytes:Buffer.byteLength(source)});
  }
  check.passed=true;
 }catch(error){check.errors.push(error.stack||String(error));}
 finally{await server.close();await writeFile(resolve(output,'fixture-http-receipt.json'),JSON.stringify(check,null,2)+'\n');}
 console.log(JSON.stringify(check,null,2));process.exit(check.passed?0:1);
}

function completedFrame(canvas){
 const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost()||canvas.width!==460||canvas.height!==332)throw Error('Expected a live 460×332 preview canvas');
 const extension=gl.getExtension('WEBGL_debug_renderer_info'),renderer=gl.getParameter(extension?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
 const submittedAt=performance.now();
 return new Promise((resolve,reject)=>{
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!sync){reject(Error('Thumbnail GPU fence unavailable'));return;}
  let timer,deadline,finished=false;
  const finish=(error,completedAt)=>{if(finished)return;finished=true;clearTimeout(timer);clearTimeout(deadline);gl.deleteSync(sync);if(error||gl.isContextLost())reject(error??Error('Thumbnail context lost'));else resolve({renderer,submittedAt,completedAt,paintOpportunities:2});};
  const poll=()=>{if(gl.isContextLost()){finish(Error('Thumbnail context lost'));return;}const state=gl.clientWaitSync(sync,0,0);if(state===gl.TIMEOUT_EXPIRED){timer=setTimeout(poll,16);return;}if(state!==gl.ALREADY_SIGNALED&&state!==gl.CONDITION_SATISFIED){finish(Error('Thumbnail fence failed'));return;}const completedAt=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>finish(null,completedAt)));};
  deadline=setTimeout(()=>finish(Error('Thumbnail completion exceeded 45 seconds')),45000);gl.flush();poll();
 });
}
let browser;
const modelRequests=new Set();
try{
 await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
 let chromium;try{({chromium}=dependency('playwright'));}catch{({chromium}=dependency('@playwright/test'));}
 browser=await chromium.launch({...(process.env.BELLE_BROWSER_PATH?{executablePath:process.env.BELLE_BROWSER_PATH}:{channel:'chrome'}),headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--gpu-watchdog-timeout-seconds=60']});
 receipt.browser=browser.version();const context=await browser.newContext({viewport:{width:460,height:332},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});const page=await context.newPage();page.setDefaultTimeout(60000);
 page.on('pageerror',error=>receipt.errors.push(error.stack||error.message));
 page.on('console',message=>{if(message.type()==='error')receipt.errors.push(message.text());});
 page.on('request',request=>{const url=new URL(request.url());if(url.origin===origin&&/\.(?:glb|bin|json)(?:$)/.test(url.pathname))modelRequests.add(url.pathname);});
 page.on('requestfailed',request=>receipt.errors.push(request.url()+': '+request.failure()?.errorText));
 page.on('response',response=>{if(response.status()>=400)receipt.errors.push('HTTP '+response.status()+' '+response.url());});
 await page.goto(origin,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.body.dataset.fixtureReady==='true');
 for(const [index,vehicle]of vehicles.entries()){
  await page.evaluate(vehicle=>window.__thumbnail.select(vehicle),vehicle);
  await page.waitForFunction(vehicle=>document.querySelector('input[value="'+vehicle+'"]')?.closest('label').classList.contains('preview-ready'),vehicle);
  // The wheel is prepared synchronously; wait for its first actual draw before
  // checking canvas dimensions and GPU completion. No fixed-time sleep is used.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const gpu=await page.locator('.ride-preview-canvas').evaluate(completedFrame);
  const bounds=await page.locator('.capture-target .ride-preview-slot').boundingBox();assert.deepEqual(bounds,{x:0,y:0,width:460,height:332});
  const filename=vehicle+'.png',bytes=await page.screenshot({path:resolve(output,filename),omitBackground:true,clip:bounds});
  receipt.tiles.push({vehicle,index,filename,bytes:bytes.length,sha256:hash(bytes),gpu});console.log('Captured '+vehicle+' ('+bytes.length+' bytes)');
 }
 await page.evaluate(()=>window.__thumbnail.dispose());await context.close();
 assert.deepEqual(receipt.errors,[],'All original-model tiles must render cleanly');
 receipt.requestedModelInputs=[...modelRequests].sort();
 for(const path of receipt.requestedModelInputs){const bytes=await readFile(modelInputPath(path));receipt.modelInputs[path]={bytes:bytes.length,sha256:hash(bytes)};}
 receipt.atlas=await packTiles(output,receipt.tiles);
 assert.deepEqual(await sourceHashes(),receipt.sourceHashes,'Preview sources changed during generation');
 receipt.passed=true;
}catch(error){receipt.errors.push(error.stack||String(error));process.exitCode=1;}
finally{
 try{await browser?.close();}catch(error){receipt.errors.push(String(error));}
 try{await server.close();}catch(error){receipt.errors.push(String(error));}
 receipt.passed=receipt.passed&&!receipt.errors.length;receipt.finishedAt=new Date().toISOString();
 if(receipt.passed)try{await publishAtlas(receipt);}catch(error){receipt.errors.push(error.stack||String(error));receipt.passed=false;}
 await writeFile(resolve(output,'generation-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
 console.log(JSON.stringify({passed:receipt.passed,tiles:receipt.tiles.length,atlas:receipt.atlas,errors:receipt.errors},null,2));
 if(!receipt.passed)process.exitCode=1;
}
