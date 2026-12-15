/** Genuine in-game matched-quality receipt. Does not replace the existing 90 s acceptance tests. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {launchGalleryBrowser,galleryRenderer,galleryNeedsMetal} from './gallery-renderer.mjs';
const windowsNative=process.platform==='win32'&&!galleryNeedsMetal;
const game=resolve(import.meta.dirname,'..'),require=createRequire(resolve(game,'../../package.json'));
const {chromium,expect:rawExpect}=require('@playwright/test'),expect=rawExpect.configure({timeout:150000});
const device=process.env.BELLE_ULTRA_LAYOUT==='tablet'?'tablet':'desktop',tablet=device==='tablet';
const viewport=tablet?{width:834,height:1194}:{width:1440,height:900};
const out=resolve(game,'output/ultra-quality-gallery',device);
await mkdir(out,{recursive:true});
const report={sourceSha:process.env.ULTRA_SOURCE_SHA??null,device,viewport,realGame:true,renderer:null,samples:[],requests:[],errors:[],passed:false,
 limitations:['Tablet layout uses a desktop browser with touch emulation.','Sustained riding and cross-commit High parity require separate runs.']};
const server=createCoopStaticServer(resolve(game,'dist'));await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try{
 const build=JSON.parse(await readFile(resolve(game,'dist/ultra-build-receipt.json'),'utf8'));
 assert.equal(build.sourceSha,report.sourceSha,'exact build source mismatch');
 assert.equal(createHash('sha256').update(await readFile(resolve(game,'dist/index.html'))).digest('hex'),build.indexSha256);
 for(const item of build.textures){
  const bytes=await readFile(resolve(game,'dist',item.path));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
 }
 report.build=build;
 browser=windowsNative
  ? await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-gl=angle','--use-angle=d3d11']})
  : await launchGalleryBrowser(chromium,undefined);
 const page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:tablet,hasTouch:tablet,reducedMotion:'reduce'});
 page.setDefaultTimeout(150000);
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('console',msg=>{if(msg.type()==='error')report.errors.push(msg.text());});
 page.on('requestfailed',req=>report.errors.push((req.failure()?.errorText??'request failed')+' '+req.url()));
 page.on('response',res=>{if(res.url().includes('/belle/ultra-skins/'))report.requests.push({url:res.url(),status:res.status()});});
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1&gds-capture=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 report.renderer=await galleryRenderer(page);
 if(windowsNative)assert(/Direct3D11|D3D11/i.test(report.renderer)&&!/SwiftShader|llvmpipe|software|basic render/i.test(report.renderer),'Expected hardware D3D11');
 const motion=page.locator('#startup-motion');if(await motion.getAttribute('aria-pressed')!=='true')await motion.click();
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();await page.locator('#start').click();
 await expect(page.locator('body')).not.toHaveClass(/at-start/);
 const openMenu=async()=>{if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();};
 await openMenu();await page.locator('#map-open').click();
 const card=page.locator('#landmarks .landmark').filter({has:page.locator('h3').filter({hasText:'MacArthur Bridge · cinematic arrival'})}).first();
 await expect(card).toBeVisible();await card.getByRole('button',{name:/Travel/}).click();
 await expect(page.locator('#guide')).not.toBeVisible();
 const quality=()=>page.evaluate(()=>window.__gdsUltraQuality?.()??null);
 const camera=()=>page.evaluate(()=>window.__gdsCamera?.()??null);
 const frames=async()=>Number(await page.locator('#profile').getAttribute('data-active-frames'));
 let reference;
 for(const mode of ['high','ultra','high-restored']){
  const selection=mode==='ultra'?'ultra':'high';
  await openMenu();await page.locator('#settings-open').click();await expect(page.locator('#settings')).toBeVisible();
  if(!reference){
   await page.locator('#art-style').selectOption('authentic');
   if(await page.locator('#sky-cycle').isChecked())await page.locator('#sky-cycle').uncheck();
   await page.locator('#sky-preset').selectOption('12');
   await page.locator('#sky-clouds').selectOption('clear');
  }
  await page.locator('#quality').selectOption(selection);
  await expect.poll(async()=>{const q=await quality();return !!q&&q.requested===selection&&!q.texturePreparing&&!q.architecture.pending;}).toBe(true);
  const state=await quality();assert.equal(state.effective,'high');assert.equal(state.skyCycle,false);
  if(selection==='ultra'){
   assert.equal(state.ultraActive,true);assert.deepEqual([...state.architecture.resident].sort(),['brick','concrete','limestone']);
   assert(state.architecture.compressedBytes>0&&state.architecture.compressedBytes<=(tablet?48:96)*1024*1024);
   assert.equal(state.architecture.gpuFormats.length,3);
   assert.equal(new Set(report.requests.filter(x=>x.status===200).map(x=>x.url)).size,3,'missing actual KTX2 responses');
  }else{
   assert.equal(state.ultraActive,false);assert.deepEqual(state.architecture.resident,[]);assert.equal(state.architecture.compressedBytes,0);
   if(!reference)assert.equal(report.requests.length,0,'High fetched Ultra-only textures');
  }
  await page.locator('#settings .close').click();await expect(page.locator('#settings')).not.toBeVisible();
  // Settings is a nested modal opened from the ride menu; closing it alone
  // can leave the simulation paused and the menu over the actual game.
  if(await page.locator('#ride-menu').isVisible())await page.locator('#ride-menu [data-close="ride-menu"]').click();
  await expect(page.locator('#ride-menu')).not.toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const before=await frames();await expect.poll(frames).toBeGreaterThan(before+12);
  const fence=await page.locator('#game').evaluate(()=>new Promise((ok,fail)=>{
   const gl=document.querySelector('#game')?.getContext('webgl2');
   if(!gl||gl.isContextLost())return fail(Error('Missing active WebGL2'));
   const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0),since=performance.now();
   if(!sync)return fail(Error('GPU fence allocation failed'));
   gl.flush();const poll=()=>{const status=gl.clientWaitSync(sync,0,0);
    if(status===gl.CONDITION_SATISFIED||status===gl.ALREADY_SIGNALED){gl.deleteSync(sync);requestAnimationFrame(()=>requestAnimationFrame(()=>ok({complete:true,ms:performance.now()-since})));return;}
    if(status===gl.WAIT_FAILED||performance.now()-since>60000){gl.deleteSync(sync);fail(Error('GPU fence did not complete'));return;}requestAnimationFrame(poll);
   };poll();
  }));
  const view=await camera();assert(view&&Array.isArray(view.position)&&Array.isArray(view.direction));
  assert(view.position[0]>=300&&view.position[0]<=520&&view.position[2]>=600&&view.position[2]<=850,'not the original mapped bridge viewpoint');
  if(!reference)reference={view,state};
  const movement=Math.hypot(...view.position.map((v,i)=>v-reference.view.position[i]));
  const directionDelta=Math.hypot(...view.direction.map((v,i)=>v-reference.view.direction[i]));
  assert(movement<=.5&&directionDelta<=.02,'camera drift exceeds matched-quality tolerance');
  assert(Math.abs(state.skyHour-reference.state.skyHour)<.01&&state.artStyle===reference.state.artStyle&&view.fovDegrees===reference.view.fovDegrees,'lighting or FOV mismatch');
  const filename=mode+'-'+device+'.png',bytes=await page.screenshot({path:resolve(out,filename),timeout:180000});
  assert(bytes.length>=12000&&bytes.readUInt32BE(16)===viewport.width&&bytes.readUInt32BE(20)===viewport.height,'invalid capture');
  report.samples.push({mode,selection,state,view,movement,directionDelta,fence,filename,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),frames:await frames()});
 }
 report.passed=report.samples.length===3&&!report.errors.length;
}catch(error){report.errors.push(error?.stack||String(error));}
finally{await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');await browser?.close().catch(()=>{});await new Promise(done=>server.close(done));}
console.log(JSON.stringify({passed:report.passed,renderer:report.renderer,device,samples:report.samples.map(s=>({mode:s.mode,filename:s.filename,bytes:s.bytes})),errors:report.errors.slice(0,3)}));
if(!report.passed)process.exitCode=1;
