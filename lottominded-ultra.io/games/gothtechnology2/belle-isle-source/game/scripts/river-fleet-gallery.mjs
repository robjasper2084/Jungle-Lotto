/** Exact built-game fleet gallery. Camera-only QA path, no forced vessel/player poses. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {launchGalleryBrowser,galleryRenderer} from './gallery-renderer.mjs';
const game=resolve(import.meta.dirname,'..'),require=createRequire(resolve(game,'../../package.json'));
const {chromium,expect:rawExpect}=require('@playwright/test'),expect=rawExpect.configure({timeout:150000});
const conditions={daylight:{hour:'12',weather:'clear',clouds:'clear'},rain:{hour:'12',weather:'rain',clouds:'overcast'},night:{hour:'22',weather:'clear',clouds:'clear'}};
const mode=process.env.RIVER_GALLERY_CONDITION||'daylight',device=process.env.ENV_GALLERY_DEVICE||'desktop';
assert(Object.hasOwn(conditions,mode));assert(['desktop','phone'].includes(device));
const condition=conditions[mode],viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};
const out=resolve(game,'output/river-fleet-gallery',device,mode);await mkdir(out,{recursive:true});
const report={source:process.env.RIVER_GALLERY_SHA||null,device,mode,condition,viewport,renderer:null,passed:false,images:[],errors:[],manualVisualReviewRequired:true,scope:'Actual built game; moving-vessel-relative camera, no physics/route override; not native ride performance or physical device certification'};
const server=createCoopStaticServer(resolve(game,'dist'));let browser,page;
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function gpuFence(){
 return page.locator('#game').evaluate(canvas=>new Promise((yes,no)=>{
  const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())return no(Error('WebGL context lost'));
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0),begin=performance.now();if(!fence)return no(Error('GPU fence unavailable'));gl.flush();
  const poll=()=>{const status=gl.clientWaitSync(fence,0,0);if(status===gl.CONDITION_SATISFIED||status===gl.ALREADY_SIGNALED){gl.deleteSync(fence);requestAnimationFrame(()=>yes({elapsedMs:performance.now()-begin}));}else if(status===gl.WAIT_FAILED||performance.now()-begin>60000){gl.deleteSync(fence);no(Error('GPU fence timeout'));}else requestAnimationFrame(poll);};poll();
 }));
}
try{
 const marker=JSON.parse(await readFile(resolve(game,'dist/river-gallery-build.json'),'utf8'));
 assert.match(report.source??'',/^[a-f0-9]{40}$/);assert.equal(marker.commit,report.source);assert.equal(marker.indexSha256,sha(await readFile(resolve(game,'dist/index.html'))));
 browser=await launchGalleryBrowser(chromium,'chromium');page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'no-preference'});
 page.setDefaultTimeout(150000);await page.bringToFront();
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1&gds-capture=1&riverGallery=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');report.renderer=await galleryRenderer(page);
 await page.locator('.cinema-ride-picker > summary').click();await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();await page.locator('#start').click();await expect(page.locator('body')).not.toHaveClass(/at-start/);
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();await page.locator('#settings-open').click();
 await page.locator('#quality').selectOption('high');await page.locator('#fps').selectOption('30');
 if(await page.locator('#sky-cycle').isChecked())await page.locator('#sky-cycle').uncheck();
 await page.locator('#sky-hour').fill(condition.hour);await page.locator('#sky-clouds').selectOption(condition.clouds);
 await page.locator('#weather-mode').selectOption(condition.weather);
 if(await page.locator('#motion').isChecked())await page.locator('#motion').uncheck();
 await page.locator('[data-close="settings"]').click();await page.locator('#game').focus();
 await page.waitForFunction(()=>window.__belleRiverGallery&&window.__belleMaritime&&window.__belleWeather);
 const ids=await page.evaluate(()=>window.__belleRiverGallery.ids());
 assert.equal(ids.length,12,'Original complete fleet is required');
 const models=await page.evaluate(()=>window.__belleMaritime().vessels.models.filter(m=>String(m.kind).startsWith('river-')));
 for(const id of ids){const m=models.find(m=>m.id===id);assert(m?.realism?.enabled,'New hull rejected for '+id+': '+JSON.stringify(m?.realism));}
 report.fleet=models.map(m=>({id:m.id,kind:m.kind,realism:m.realism}));
 const wanted=['lake-freighter-west','river-tanker-east','boblo-inspired-scenic',ids.find(id=>id.startsWith('fishing-'))];
 for(const id of wanted){
  assert(ids.includes(id));await page.evaluate(id=>window.__belleRiverGallery.select(id),id);
  const read=()=>page.evaluate(()=>({camera:window.__belleRiverGallery.read(),weather:window.__belleWeather(),vessel:window.__belleMaritime().vessels.models.find(m=>m.id===window.__belleRiverGallery.read()?.id)}));
  await expect.poll(async()=>{const s=await read();return !!(s.camera?.id===id&&s.camera.frame>=4&&s.camera.inside&&s.camera.visible&&s.vessel?.realism?.enabled);}).toBe(true);
  if(mode==='rain')await expect.poll(async()=>{const s=await read();return s.weather.state.mode==='rain'&&s.weather.state.wetness>=.5&&s.weather.render.rain.active>0&&s.weather.render.rain.submitted&&s.vessel?.surface?.wetness>0;}).toBe(true);
  else await expect.poll(async()=>{const s=await read();return s.weather.state.mode==='clear'&&(mode==='night'?s.weather.state.night>.65&&s.vessel?.navigation?.mode>0:s.weather.state.night<.15);}).toBe(true);
  const fence=await gpuFence(),before=await read(),file=id+'.png';
  const image=await page.screenshot({path:resolve(out,file),timeout:120000});
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const after=await read();assert.equal(after.camera.id,id);assert(after.camera.inside&&after.camera.visible);
  report.images.push({id,file,sha256:sha(image),bytes:image.length,width:image.readUInt32BE(16),height:image.readUInt32BE(20),fence,before,after});
  await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));
 }
 assert.equal(report.images.length,4);assert.deepEqual(report.errors,[]);report.passed=true;
}catch(e){report.errors.push(String(e?.stack||e));if(page)await page.screenshot({path:resolve(out,'failure.png'),timeout:15000}).catch(()=>{});}
finally{await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));await browser?.close().catch(()=>{});server.closeAllConnections();server.close();}
console.log(JSON.stringify({passed:report.passed,source:report.source,mode,device,images:report.images.map(i=>i.file),errors:report.errors}));
if(!report.passed)process.exitCode=1;
