/** Exact-built candidate, normal UI input; no pose injection or quality reduction. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {createNativeTouchSequence} from './native-touch-sequence.mjs';
const game=resolve(import.meta.dirname,'..'),device=process.env.Z_DEVICE==='phone'?'phone':'desktop',out=resolve(game,'output/seabreacher-review',device);
await mkdir(out,{recursive:true});
const report={passed:false,commit:process.env.Z_SHA,device,checks:[],errors:[],requests:[],captures:[],limitations:'Native Chrome browser UI/visual review, not sustained native performance acceptance or physical device certification.'};
let server,browser,page;
try{
 const receipt=JSON.parse(await readFile(resolve(game,'dist/seabreacher-build.json'),'utf8'));
 assert.equal(receipt.commit,process.env.Z_SHA);
 assert.equal(receipt.indexSha256,createHash('sha256').update(await readFile(resolve(game,'dist/index.html'))).digest('hex'));
 const require=createRequire(resolve(game,'../../package.json')),{chromium,expect:baseExpect}=require('@playwright/test'),expect=baseExpect.configure({timeout:120000});
 server=createCoopStaticServer(resolve(game,'dist'));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=metal']});
 const context=await browser.newContext({viewport:device==='phone'?{width:390,height:844}:{width:1280,height:800},hasTouch:device==='phone',deviceScaleFactor:1,reducedMotion:'no-preference'});
 page=await context.newPage();page.setDefaultTimeout(120000);
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});
 page.on('requestfailed',r=>report.requests.push(r.failure()?.errorText+' '+r.url()));
 const tap=s=>page.locator(s).click();
 const url=new URL('http://127.0.0.1:'+server.address().port+'/');url.searchParams.set('seabreacher-review','1');url.searchParams.set('profile','1');
 await page.goto(url.href,{waitUntil:'domcontentloaded'});await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 await tap('.cinema-ride-picker > summary');await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();await page.getByRole('button',{name:'Use this ride',exact:true}).click();await tap('#start');
 const gpu=await page.evaluate(()=>{const gl=document.querySelector('#game').getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):'';});
 report.gpu=gpu;assert.match(gpu,/metal/i);assert.doesNotMatch(gpu,/swiftshader|software/i);
 await tap('#tools-toggle');await tap('#settings-open');await expect(page.locator('#settings')).toBeVisible();await page.locator('#quality').selectOption('high');await page.locator('#fps').selectOption(device==='phone'?'30':'60');await tap('[data-close="settings"]');
 if(!await page.locator('#ride-menu').isVisible())await tap('#tools-toggle');await tap('#seabreacher-review-enter');
 const hud=page.locator('#seabreacher-review');await expect(hud).toBeVisible();await expect(hud).toHaveAttribute('data-view','chase');
 const number=async key=>Number(await hud.getAttribute('data-'+key));
 async function capture(name){
  const last=await number('frames');await expect.poll(()=>number('frames')).toBeGreaterThan(last);
  await page.screenshot({path:resolve(out,name+'.png'),timeout:120000});
  report.captures.push({name,depth:await number('depth'),mode:await hud.getAttribute('data-mode'),view:await hud.getAttribute('data-view'),hudUpdate:await number('frames')});
 }
 await capture('01-surface-chase');
 if(device==='phone'){
  const button=hud.locator('[data-hold="KeyQ"]'),r=await button.boundingBox();assert.ok(r&&r.width>=44&&r.height>=44&&r.x>=0&&r.y>=0&&r.x+r.width<=390&&r.y+r.height<=844,'dive touch target');
  const client=await context.newCDPSession(page),touch=createNativeTouchSequence((m,p)=>client.send(m,p));
  await touch.dispatch('touchStart',[{id:1,x:r.x+r.width/2,y:r.y+r.height/2,radiusX:2,radiusY:2,force:1}]);
  try{await expect.poll(()=>number('depth')).toBeGreaterThan(2.5);}finally{await touch.dispatch('touchEnd',[]);}
 }else{await page.keyboard.down('q');try{await expect.poll(()=>number('depth')).toBeGreaterThan(2.5);}finally{await page.keyboard.up('q');}}
 await expect(hud).toHaveAttribute('data-mode','hover');await capture('02-submerged-hover');
 await tap('#z-view');await expect(hud).toHaveAttribute('data-view','cockpit');await capture('03-submerged-cockpit');
 await tap('#z-observe');await expect(page.locator('#z-observe')).toHaveAttribute('aria-pressed','true');
 await tap('#z-emergency');await expect(hud).toHaveAttribute('data-emergency','manual');await expect.poll(()=>number('depth')).toBeLessThan(.009);await expect(hud).toHaveAttribute('data-mode','emergency-surface');await capture('04-emergency-surface');
 await tap('#z-exit');await expect(hud).toHaveCount(0);const initial=Number(await page.locator('#profile').getAttribute('data-active-frames'));await expect.poll(async()=>Number(await page.locator('#profile').getAttribute('data-active-frames'))).toBeGreaterThan(initial);
 report.checks.push('normal menu entry','native held dive input','hover','cockpit switch','observation control','emergency surface','main scene resumes after exit');
 if(!await page.locator('#ride-menu').isVisible())await tap('#tools-toggle');await tap('#seabreacher-geographic-enter');
 const geo=page.locator('#seabreacher-geographic-review');await expect(geo).toBeVisible();await expect(page.locator('#z-geo-pilot')).toBeDisabled();await expect(page.locator('#z-geo-status')).toContainText('No survey loaded');
 await tap('#z-geo-load');await expect(page.locator('#z-geo-status')).toContainText('Select both');await expect(page.locator('#z-geo-pilot')).toBeDisabled();
 await tap('#z-geo-exit');await expect(geo).toHaveCount(0);report.checks.push('geographic review entry/exit; no pack means no pilot');
 url.searchParams.delete('seabreacher-review');await page.goto(url.href,{waitUntil:'domcontentloaded'});await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');await expect(page.locator('#seabreacher-review-enter')).toHaveCount(0);await expect(page.locator('#seabreacher-geographic-enter')).toHaveCount(0);report.checks.push('no review entry without opt-in');
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.requests,[]);report.passed=true;
}catch(e){
 report.errors.push(e.stack||String(e));
 if(page){
  // Read only after retaining the original assertion failure; never accept an
  // incomplete startup as success or alter the 120-second wait and UI sequence.
  try{
   report.startupDiagnostic=await Promise.race([
    page.evaluate(()=>{
     const trace=window.__belleShadowWarmupTrace;
     const profile=window.__belleStartupProfile;
     return {welcome:document.getElementById('welcome')?.dataset.state??null,
      status:document.getElementById('loading')?.textContent??null,
      shadow:typeof trace==='function'?trace():null,
      startup:typeof profile==='function'?profile():null};
    }),
    new Promise(resolve=>setTimeout(()=>resolve({unavailable:'Diagnostic snapshot exceeded 8-second bound'}),8000)),
   ]);
  }catch(error){report.startupDiagnostic={error:String(error)};}
  try{await page.screenshot({path:resolve(out,'failure.png'),timeout:30000});}catch{}
 }
}
finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;}
