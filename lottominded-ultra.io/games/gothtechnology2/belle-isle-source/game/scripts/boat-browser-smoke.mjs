/** Actual built game, native UI/input; never seed player or renderer state. */
import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';import {resolve} from 'node:path';import {createRequire} from 'node:module';
import {createCoopStaticServer} from './coop-static-server.mjs';import {createNativeTouchSequence} from './native-touch-sequence.mjs';
const game=resolve(import.meta.dirname,'..'),out=resolve(game,process.env.BOAT_OUTPUT||'output/boat-review');await mkdir(out,{recursive:true});
const require=createRequire(resolve(game,'../../package.json')),{chromium,expect:baseExpect}=require('@playwright/test'),expect=baseExpect.configure({timeout:120000});
const server=createCoopStaticServer(resolve(game,'dist'));await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:process.env.BOAT_BROWSER_CHANNEL||'chrome',headless:true,args:['--use-angle='+(process.env.BOAT_GPU||'swiftshader'),'--enable-unsafe-swiftshader','--gpu-watchdog-timeout-seconds=60']});
const context=await browser.newContext({viewport:{width:1280,height:800},hasTouch:true,deviceScaleFactor:1,reducedMotion:process.env.BOAT_MOTION||'reduce'}),page=await context.newPage();page.setDefaultTimeout(120000);
const report={passed:false,checks:[],errors:[],requests:[],limitations:'Browser acceptance; not physical phone/headset FPS certification.'};
page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});page.on('requestfailed',r=>report.requests.push(r.failure()?.errorText+' '+r.url()));
const tap=s=>page.locator(s).click();
async function menu(){if(!await page.locator('#ride-menu').isVisible())await tap('#tools-toggle');}
async function settings(){await menu();await tap('#settings-open');await expect(page.locator('#settings')).toBeVisible();}
async function painted(){const n=Number(await page.locator('#profile').getAttribute('data-active-frames'));await page.waitForFunction(n=>Number(document.querySelector('#profile')?.dataset.activeFrames)>n,n,{timeout:120000});await page.evaluate(()=>new Promise((yes,no)=>{const gl=document.querySelector('#game').getContext('webgl2');if(!gl||gl.isContextLost())return no(Error('WebGL lost'));const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();const start=performance.now();function poll(){const state=gl.clientWaitSync(fence,0,0);if(state===gl.ALREADY_SIGNALED||state===gl.CONDITION_SATISFIED){gl.deleteSync(fence);requestAnimationFrame(()=>requestAnimationFrame(yes));}else if(state===gl.WAIT_FAILED||performance.now()-start>60000){gl.deleteSync(fence);no(Error('GPU frame not completed'));}else requestAnimationFrame(poll);}poll();}));}
async function capture(name){await painted();await page.screenshot({path:resolve(out,name+'.png'),timeout:120000});}
// The current production boat pad supersedes the legacy HUD's visible controls.
 // Keep the legacy element as the real simulation telemetry source; do not
 // change production CSS, physics, the speed thresholds or screenshot gates.
 const telemetry=page.locator('#boat-hud'),pad=page.locator('#r-pad');
 const speed=async()=>Number(await telemetry.getAttribute('data-speed'));
 async function assertBoatPad(kind){
  await expect(page.locator('body')).toHaveAttribute('data-boat-kind',kind);
  await expect(telemetry).toBeAttached();
  await expect(telemetry).not.toHaveAttribute('hidden','');
  await expect(telemetry).toHaveAttribute('data-speed',/^-?\d+(?:\.\d+)?$/);
  await expect(pad).toBeVisible();
  for(const selector of ['#r-dial','#r-zone','#r-gas','#r-camera','#r-board','[data-cmd="stop"]','[data-cmd="config"]'])
   await expect(pad.locator(selector)).toBeVisible();
 }
try{
 const url=new URL(process.env.BELLE_GAME_URL||'http://127.0.0.1:'+server.address().port+'/');url.searchParams.set('profile','1');await page.goto(url.href,{waitUntil:'domcontentloaded'});await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 if(await page.locator('#startup-motion').getAttribute('aria-pressed')!=='true')await tap('#startup-motion');
 await tap('.cinema-ride-picker > summary');
 const cards=page.locator('.ride-options'),crew=cards.locator('[name=startup-dog]');
 await expect(cards.locator('[data-marine="hydroplane"]')).toHaveCount(0);
 for(const hull of ['speed','race']){
  await cards.locator('label[data-marine="'+hull+'"]').click();
  await expect(cards.locator('[value="'+hull+'"]')).toBeChecked();
  if(hull==='speed'){
   await expect(crew).toBeVisible();
   await crew.uncheck();await expect(crew).not.toBeChecked();await crew.check();
  }else await expect(crew).toBeHidden();
 }
 const teams=cards.locator('[name=startup-team]');
 await expect(teams.locator('option')).toHaveCount(6);
 for(const number of ['01','07','12','24','55','84']){
  await teams.selectOption(number);
  await expect(cards.locator('[data-marine="race"] small')).toContainText('U-'+number);
 }
 await expect(crew).toBeHidden();
 await expect(cards.locator('label[data-road^="patrol"]')).toHaveCount(1);
 await expect(cards.locator('[value="patrol-mustang"]')).toHaveCount(0);
 for(const [id,model] of [['patrol','Mustang Mach-E GT'],['patrol-hover','Detroit Police Hoverbike']]){
  const police=cards.locator(id==='patrol'?'label[data-road="patrol"]':'label[data-patrol-bike]');
  await expect(police).toContainText(model);
  await police.click();
  await expect(cards.locator('[value="'+id+'"]')).toBeChecked();await expect(crew).toBeHidden();
 }
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();await page.getByRole('button',{name:'Use this ride',exact:true}).click();await tap('#start');
 await settings();await page.locator('#quality').selectOption(process.env.BOAT_QUALITY||'smooth');await page.locator('#fps').selectOption('30');await tap('[data-close="settings"]');
 await expect(page.locator('#boat-enter')).toHaveCount(0);
 await expect(page.locator('[data-skin-boat="hydroplane"]')).toHaveCount(0);
 await expect(page.locator('#speedboat-enter')).toHaveCount(1);
 await expect(page.locator('[data-skin-boat="offshore"]')).toHaveCount(1);
 assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(entry=>new URL(entry.name).pathname.endsWith('/speedboat.glb'))),true);
 report.checks.push({offshoreBoarding:true,offshoreSkin:true,offshoreAssetRequested:true});
 {
  const kind='offshore',selector='#speedboat-enter';
  console.log('Boarding',kind);await menu();await tap(selector);await assertBoatPad(kind);
  if(await page.locator('#boat-hud').getAttribute('data-view')==='cockpit')await page.keyboard.press('v');await capture(kind+'-chase');
  // Software WebGL may deliver fewer than two frames per second. The simulation
  // deliberately caps each frame's physics time, so allow bounded wall-clock
  // headroom while retaining the same speed threshold and real held-key input.
  const accelerationStart=Date.now();await page.keyboard.down('w');await expect.poll(speed,{timeout:240000}).toBeGreaterThan(8);report.checks.push({kind,accelerationWallMs:Date.now()-accelerationStart,speedAfterThrottle:await speed()});const before=Number(await page.locator('#boat-hud').getAttribute('data-heading'));await page.keyboard.down('d');await expect.poll(async()=>Math.abs(Number(await page.locator('#boat-hud').getAttribute('data-heading'))-before)).toBeGreaterThan(.015);assert(Math.abs(Number(await page.locator('#boat-hud').getAttribute('data-helm')))>.1);assert(Number(await page.locator('#boat-hud').getAttribute('data-jet'))>.1);assert(Number(await page.locator('#boat-hud').getAttribute('data-wake'))>4);await expect(page.locator('#boat-hud')).toHaveAttribute('data-livery','lottomind-2084');await page.keyboard.up('d');await capture(kind+'-running');await page.keyboard.up('w');await expect.poll(async()=>Number(await page.locator('#boat-hud').getAttribute('data-jet'))).toBe(0);
  assert(Number(await page.locator('#boat-hud').getAttribute('data-power'))>0);await page.keyboard.down('Space');await expect.poll(speed).toBeLessThan(.2);await page.keyboard.up('Space');
  await page.keyboard.press('v');await expect(page.locator('#boat-hud')).toHaveAttribute('data-view','cockpit');await capture(kind+'-cockpit');
  await tap('#pause');await expect(page.locator('#pause')).toHaveText('Resume');await expect.poll(speed).toBe(0);const stopped=await speed();await page.keyboard.down('w');await page.waitForTimeout(600);await page.keyboard.up('w');assert.equal(await speed(),stopped);await tap('#pause');
  await tap('#r-pad #r-board');await expect(page.locator('body')).not.toHaveClass(/on-boat/);await expect(pad).toBeHidden();report.checks.push({kind,throttle:true,steering:true,brake:true,cockpit:true,pause:true,shoreReturn:true});
 }
 await page.setViewportSize({width:390,height:844});await settings();await page.locator('#touch').check();await tap('[data-close="settings"]');await menu();await tap('#speedboat-enter');await assertBoatPad('offshore');
 const boxes=await pad.locator('button:visible').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{id:e.id,command:e.dataset.cmd,label:e.textContent,width:r.width,height:r.height,inBounds:r.x>=0&&r.y>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,hit:e===hit||e.contains(hit)};}));
 for(const id of ['r-gas','r-camera','r-board'])assert(boxes.some(b=>b.id===id),'Missing visible boat touch control: '+id);
 for(const command of ['stop','config'])assert(boxes.some(b=>b.command===command),'Missing visible helm control: '+command);
 for(const b of boxes)assert(b.width>=44&&b.height>=44&&b.inBounds&&b.hit,JSON.stringify(b));
 const client=await context.newCDPSession(page),touch=createNativeTouchSequence((m,p)=>client.send(m,p)),r=await pad.locator('#r-gas').boundingBox();await touch.dispatch('touchStart',[{id:1,x:r.x+r.width/2,y:r.y+r.height/2,radiusX:2,radiusY:2,force:1}]);await expect.poll(speed).toBeGreaterThan(.5);await touch.dispatch('touchEnd',[]);await page.keyboard.down('Space');await expect.poll(speed).toBeLessThan(.2);await page.keyboard.up('Space');await capture('offshore-phone');await tap('#r-pad #r-board');await expect(page.locator('body')).not.toHaveClass(/on-boat/);await expect(pad).toBeHidden();report.checks.push({phoneTargets:boxes,touchThrottle:true,reducedMotion:process.env.BOAT_MOTION||'reduce'});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.requests,[]);report.passed=true;
}catch(e){report.errors.push(e.stack||String(e));try{await page.screenshot({path:resolve(out,'failure.png'),timeout:30000});}catch{}}
finally{await browser.close();await new Promise(r=>server.close(r));await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;}
