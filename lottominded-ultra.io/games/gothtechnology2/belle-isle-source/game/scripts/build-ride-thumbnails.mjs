/** Build the splash thumbnails from the unchanged production 3D preview factory.
 * Requires the game's installed dependencies, Playwright, Chromium and Python/Pillow.
 * This is an asset-generation component fixture, not native gameplay acceptance.
 * Run: BELLE_BROWSER_PATH=/usr/bin/chromium node scripts/build-ride-thumbnails.mjs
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
const vehicles=['onewheel','hoverbike','jetson','corleo','cadillac','hydraulic-cadillac','chrysler-black'];
const manifest={width:1840,height:664,tileWidth:460,tileHeight:332,columns:4,rows:2,vehicles};
await mkdir(output,{recursive:true});await mkdir(assetDirectory,{recursive:true});
const sourcePaths=['src/belle/ridePreview.ts','src/belle/rideSetup.ts','src/belle/rideSetup.css','src/belle/cadillacRide.ts','src/belle/roadCars.mjs','src/belle/loadingShots/chrysler.json','src/belle/vehicles/models.ts','src/belle/wheelProfile.ts','../../swoop-source/src/detroit/electricVehicles.ts','package-lock.json'];
async function sourceHashes(){return Object.fromEntries(await Promise.all(sourcePaths.map(async path=>[path,hash(await readFile(resolve(game,path)))])));}
let revision=process.env.BELLE_THUMBNAIL_SOURCE_REVISION;
if(!revision)try{revision=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{revision=null;}
const receipt={schema:1,scope:'Seven static snapshots of actual production vehicle preview models. The unchanged preview factory supplies camera, scale, lighting, materials, stage and reduced-motion pose. No full-game or hardware-speed certification.',model:'GPT-6 Astra Pro',sourceRevision:revision,sourceHashes:await sourceHashes(),manifest,startedAt:new Date().toISOString(),passed:false,tiles:[],modelInputs:{},errors:[]};
const fixture=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Exact vehicle thumbnail generation</title></head><body><section id="welcome"><div class="cinema-actions"></div></section><script type="module" src="/thumbnail-fixture.mjs"></script></body></html>`;
const fixtureModule=`import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createRideSetup} from '/src/belle/rideSetup.ts';
import {createRidePreview} from '/src/belle/ridePreview.ts';
const screen=document.querySelector('#welcome');createRideSetup(screen);
const style=document.createElement('style');style.textContent='html,body{margin:0!important;padding:0!important;background:transparent!important}#welcome,.ride-setup,.ride-options{position:relative!important;width:460px!important;height:332px!important;min-height:0!important;padding:0!important;margin:0!important;border:0!important;background:none!important}.ride-options{display:block!important;gap:0!important}.ride-setup fieldset:not(.vehicle-choice),.ride-setup legend,.cinema-actions,.ride-options strong,.ride-options small,.ride-options input,.ride-options svg,.ride-options label>span:after,.ride-preview-slot:after{display:none!important}.ride-options label{display:none!important;width:460px!important;height:332px!important}.ride-options label.capture-target{display:block!important}.ride-options label>span{display:block!important;position:relative!important;width:460px!important;height:332px!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:none!important}.ride-options .ride-preview-slot{display:block!important;width:460px!important;height:332px!important;margin:0!important;padding:0!important;border:0!important;background:none!important}';document.head.append(style);
const loader=new GLTFLoader(),wheel=await loader.loadAsync('/exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb');
let bike;const loadBike=()=>bike??=loader.loadAsync('/belle/vehicles/hero-hoverbike.glb').then(asset=>asset.scene.getObjectByName('HoverBikeRoot')??asset.scene);
const host=screen.querySelector('.ride-setup'),preview=createRidePreview(host,wheel.scene,loadBike);
window.__thumbnail={select(vehicle){preview.setActive(false);for(const label of host.querySelectorAll('.ride-options label')){const selected=label.querySelector('input').value===vehicle;label.classList.toggle('capture-target',selected);label.querySelector('input').checked=selected;}preview.setActive(true);window.dispatchEvent(new Event('resize'));},dispose(){preview.dispose();}};
document.body.dataset.fixtureReady='true';
window.addEventListener('pagehide',()=>preview.dispose());`;
const server=await createServer({root:game,configFile:false,publicDir:resolve(game,'public'),logLevel:'error',define:{'import.meta.env.VITE_REEL_BASE':JSON.stringify('./src/belle/loadingShots/')},cacheDir:resolve(output,'vite-cache'),optimizeDeps:{noDiscovery:true,include:['three','fflate']},server:{host:'127.0.0.1',port:0,strictPort:false},plugins:[{name:'exact-ride-thumbnails',configureServer(server){server.middlewares.use((request,response,next)=>{if(new URL(request.url,'http://fixture').pathname==='/'){response.setHeader('Content-Type','text/html');response.end(fixture);}else next();});},resolveId(id){if(id==='/thumbnail-fixture.mjs')return '\0thumbnail-fixture.mjs';},load(id){if(id==='\0thumbnail-fixture.mjs')return fixtureModule;}}]});
if(process.argv.includes('--check-fixture-http')){
 const check={scope:'HTTP fixture and dependency transform only; no browser or image generation.',passed:false,files:[],errors:[]};
 try{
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
 for(const path of modelRequests){const bytes=await readFile(path.startsWith('/src/')?resolve(game,'.'+path):resolve(game,'public','.'+path));receipt.modelInputs[path]={bytes:bytes.length,sha256:hash(bytes)};}
 assert.deepEqual(await sourceHashes(),receipt.sourceHashes,'Preview sources changed during generation');
 await writeFile(resolve(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 const python=process.env.CODEX_PRIMARY_RUNTIME_PYTHON||'python3';
 const packed=JSON.parse(execFileSync(python,['-c',`
import json,sys,hashlib
from pathlib import Path
from PIL import Image
folder,target=map(Path,sys.argv[1:])
manifest=json.loads((folder/'manifest.json').read_text())
atlas=Image.new('RGBA',(manifest['width'],manifest['height']),(0,0,0,0))
tiles=[]
for index,vehicle in enumerate(manifest['vehicles']):
 image=Image.open(folder/(vehicle+'.png')).convert('RGBA')
 assert image.size==(manifest['tileWidth'],manifest['tileHeight'])
 alpha=image.getchannel('A'); bounds=alpha.getbbox()
 assert bounds and bounds[2]-bounds[0]>40 and bounds[3]-bounds[1]>40,vehicle+' is blank'
 position=((index%manifest['columns'])*manifest['tileWidth'],(index//manifest['columns'])*manifest['tileHeight'])
 atlas.paste(image,position)
 tiles.append({'vehicle':vehicle,'alphaBounds':bounds,'nontransparentPixels':sum(v>0 for v in alpha.getdata())})
target.parent.mkdir(parents=True,exist_ok=True)
atlas.save(target,format='WEBP',lossless=True,quality=100,method=6,exact=True)
decoded=Image.open(target).convert('RGBA')
assert decoded.size==atlas.size
assert decoded.tobytes()==atlas.tobytes(),'Lossless atlas pixels changed'
decoded.save(folder/'atlas-review.png')
print(json.dumps({'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'width':decoded.width,'height':decoded.height,'decodedRgbaBytes':decoded.width*decoded.height*4,'pixelExact':True,'tiles':tiles}))
`,output,resolve(assetDirectory,'ride-thumbnails.webp')],{encoding:'utf8'}));
 receipt.atlas=packed;
 await writeFile(resolve(assetDirectory,'ride-thumbnails.json'),JSON.stringify(manifest,null,2)+'\n');
 receipt.passed=true;
}catch(error){receipt.errors.push(error.stack||String(error));process.exitCode=1;}
finally{
 try{await browser?.close();}catch(error){receipt.errors.push(String(error));}
 try{await server.close();}catch(error){receipt.errors.push(String(error));}
 receipt.passed=receipt.passed&&!receipt.errors.length;receipt.finishedAt=new Date().toISOString();
 await writeFile(resolve(output,'generation-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
 console.log(JSON.stringify({passed:receipt.passed,tiles:receipt.tiles.length,atlas:receipt.atlas,errors:receipt.errors},null,2));
 if(!receipt.passed)process.exitCode=1;
}
