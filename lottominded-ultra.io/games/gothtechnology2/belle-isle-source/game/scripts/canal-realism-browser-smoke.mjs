/** WebGL component verification. This is not a native performance gate. */
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,relative} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
const game=resolve(import.meta.dirname,'..'),output=resolve(process.env.BELLE_CANAL_BROWSER_OUTPUT||resolve(game,'output/canal-realism'));
await mkdir(output,{recursive:true});
let playwright,playwrightVersion;
for(const path of [process.env.BELLE_PLAYWRIGHT_PACKAGE,resolve(game,'../../package.json'),process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES&&resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'package.json')].filter(Boolean)){
 const require=createRequire(path);for(const name of ['@playwright/test','playwright'])try{playwright=require(name);playwrightVersion=require(name+'/package.json').version;break;}catch{/* Try next runtime. */}
 if(playwright)break;
}
assert.ok(playwright,'Playwright must be available through BELLE_PLAYWRIGHT_PACKAGE or the primary runtime');
const root=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim();
const shoreFiles=['hf-bank-soil','hf-canal-sand','hf-limestone','hf-beach-sand'].map(name=>'src/belle/shoreTextures/'+name+'.webp');
const names=[...shoreFiles,'src/belle/shoreStone.ts','src/belle/canalEcology.ts','src/belle/canalRealism.ts','src/belle/jeffersonEcology.ts','src/belle/shallowWater.ts','src/belle/water.ts','src/belle/waterPreview.ts','src/belle/shoreStrata.ts','src/belle/woodsideBank.ts','src/belle/worldAtmosphere.ts','src/belle/canalFloraModels.ts','src/belle/canalEcologyPlacements.json','package.json','package-lock.json','scripts/fixtures/canal-realism.ts','scripts/fixtures/canal-realism.html','scripts/canal-realism-browser-smoke.mjs','src/belle/volumetricSky.ts','src/belle/shoreTextures/scree.webp','public/belle/beach-land.json','public/belle/map.json','public/belle/environment/kloppenheim-06-2k.hdr'];
const inputs=await Promise.all(names.map(async name=>{const bytes=await readFile(resolve(game,name));return {path:name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};}));
const hardware=process.env.BELLE_CANAL_NATIVE==='1';
const report={scope:'Actual mapped canal component constructors, Chromium WebGL correctness and screenshots only. No full island, native frame timing, physical iPad, production release or package acceptance.',head,passed:false,
 provenance:{dirtyTracked:execFileSync('git',['diff','--name-only','HEAD','--',relative(root,game)],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean),inputs},
 environment:{hardwareRequested:hardware,node:process.version,platform:process.platform,playwright:playwrightVersion},cases:[],errors:[]};
const server=await createServer({configFile:false,root:game,base:'/',optimizeDeps:{entries:['scripts/fixtures/canal-realism.html']},resolve:{alias:{'@digital-static/ridecore':resolve(game,'runtime/ride-core/src/index.ts')}},server:{host:'127.0.0.1',port:0,watch:null,hmr:false,fs:{strict:true,allow:[resolve(game,'../..')]}}});
let browser;
try{
 await server.listen();const origin=server.resolvedUrls.local[0];
 const executablePath=process.env.BELLE_BROWSER_EXECUTABLE||(existsSync('/usr/lib/chromium/chromium')?'/usr/lib/chromium/chromium':undefined);
 browser=await playwright.chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox','--disable-dev-shm-usage',...(hardware?['--enable-gpu']:['--use-angle=swiftshader','--enable-unsafe-swiftshader'])]});
 report.environment.browser=browser.version();
 for(const waterPath of ['standard','wildlife']){
  const context=await browser.newContext({viewport:{width:1100,height:760},deviceScaleFactor:1,reducedMotion:'reduce'}),page=await context.newPage();
  const call=(method,...args)=>page.evaluate(({method,args})=>window.canalRealismFixture[method](...args),{method,args});
  page.on('pageerror',error=>report.errors.push({waterPath,message:error.message}));
  page.on('console',message=>{if(message.type()==='error')report.errors.push({waterPath,message:message.text()});});
  await page.goto(`${origin}scripts/fixtures/canal-realism.html?water=${waterPath}`);await page.waitForSelector('body[data-component-ready=true]',{timeout:60000});
  // Save the preserved WebGL buffer before the compositor can switch back
  // buffers between the two hash checks. Keep the phone's UI screenshot below.
  async function capture(name){
   const url=await page.locator('#canal').evaluate(canvas=>canvas.toDataURL());
   await writeFile(resolve(output,name),Buffer.from(url.split(',')[1],'base64'));
  }
  const initial=await call('read');report.environment.gpu=initial.gpu;
  if(hardware)assert.doesNotMatch(initial.gpu,/swiftshader|llvmpipe|software|basic render/i);
  for(const view of [0,1,2,3,4]){
   await call('setState',{view,realism:false,quality:'high',seconds:4,reduced:true,running:true});
   const before=await call('read');await call('draw');assert.equal((await call('read')).hash,before.hash,'Repeated legacy frame remains exact');
   const comparison=await call('compare');assert.ok(comparison.changedPixels>0,`${waterPath} view ${view} must show actual enhanced pixels`);
   assert.equal(comparison.enhanced.colliders,comparison.baseline.colliders);assert.equal(comparison.enhanced.colliders,comparison.enhanced.colliderCount);
   assert.equal(comparison.enhanced.render.calls,comparison.baseline.render.calls,'Material finish adds no draw call');
   assert.equal(comparison.enhanced.render.triangles,comparison.baseline.render.triangles,'Material finish retains submitted geometry at pinned view');
   if(process.env.VITE_BELLE_CANAL_REALISM==='1')assert.equal(comparison.enhanced.ecology.realism.bank.extraTextures,3,'The three mapped canal textures are bound');
   assert.equal(comparison.enhanced.glError,0);assert.equal(comparison.enhanced.contextLost,false);
   assert.equal(comparison.baseline.hash,before.hash,'Comparison uses the original frame');
   assert.equal((await call('read')).hash,before.hash,'Switching back restores the original frame');
   if(waterPath==='wildlife')await capture(`canal-${view}-existing.png`);
   const again=await call('setState',{realism:true});
   assert.equal(again.hash,comparison.enhanced.hash,'Reusing a shader restores the same enhanced frame');
   if(waterPath==='wildlife')await capture(`canal-${view}-enhanced.png`);
   report.cases.push({name:`${waterPath} / ${view===3?'Woodside':view===4?'Loop Canal at water level':comparison.baseline.ecology.water.mode+' / canal '+view}`,comparison});
  }
  await call('setState',{view:1,realism:true,reduced:false,running:true,seconds:10});
  const active=await call('read');await call('setState',{seconds:14});const moved=await call('read');assert.notEqual(moved.hash,active.hash,'Visible water and plant animation changes rendered pixels');
  const reduced=await call('setState',{reduced:true,seconds:30});await call('setState',{seconds:60});assert.equal((await call('read')).hash,reduced.hash,'Reduced motion freezes the frame');
  const paused=await call('setState',{reduced:false,running:false,seconds:70});await call('setState',{seconds:90});assert.equal((await call('read')).hash,paused.hash,'Paused visual frame remains frozen');
  for(const quality of ['smooth','automatic','high']){const result=await call('setState',{quality});assert.equal(result.glError,0);assert.equal(result.contextLost,false);}
  report.cases.push({name:`${waterPath} / motion, pause and original quality paths`,activeHash:active.hash,movedHash:moved.hash,reducedHash:reduced.hash,pausedHash:paused.hash});
  await context.close();
 }
 const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,reducedMotion:'reduce',isMobile:true,hasTouch:true}),page=await mobile.newPage();
 page.on('pageerror',error=>report.errors.push({waterPath:'mobile',message:error.message}));
 page.on('console',message=>{if(message.type()==='error')report.errors.push({waterPath:'mobile',message:message.text()});});
 await page.goto(`${origin}scripts/fixtures/canal-realism.html?water=wildlife`);await page.waitForSelector('body[data-component-ready=true]',{timeout:60000});
 await page.selectOption('#finish','true');await page.selectOption('#view','1');
 const phone=await page.evaluate(()=>window.canalRealismFixture.read());assert.equal(phone.state.realism,true);assert.equal(phone.state.reduced,true);assert.equal(phone.dpr,2);assert.equal(phone.glError,0);
 await page.locator('#canal').screenshot({path:resolve(output,'canal-mobile-enhanced.png')});
 report.cases.push({name:'Mobile viewport, DPR 2, reduced motion (emulated)',state:phone});await mobile.close();
 assert.deepEqual(report.errors,[]);report.passed=true;
}catch(error){report.failure=String(error?.stack??error);throw error;}
finally{await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();await server.close();console.log(JSON.stringify({passed:report.passed,cases:report.cases.length,errors:report.errors.length,output,failure:report.failure}));}
