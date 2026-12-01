/** Reproducible component integration. This does not replace the protected full-game smoke. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'vite';
const game=resolve(import.meta.dirname,'..');
const require=createRequire(process.env.BELLE_PLAYWRIGHT_PACKAGE||resolve(game,'../../package.json'));
const {chromium}=require('@playwright/test');
const output=resolve(process.env.BELLE_CIRCUIT_BROWSER_OUTPUT||resolve(game,'output/sky-circuit-component'));
await mkdir(output,{recursive:true});
const transportExpectation=process.env.BELLE_CIRCUIT_EXPECT_TRANSPORT||'direct';
assert.ok(['direct','relay-fallback'].includes(transportExpectation));
const report={source:process.env.GITHUB_SHA??null,run:process.env.GITHUB_RUN_ID??null,transportExpectation,scope:'Component fixture: actual race/lobby DOM, route WebGL, HoverController and SkyCircuitRace, with native RTC negotiation. Test transport expectation is explicit; room relay uses BroadcastChannel and lobby outage is simulated. No live Supabase, full-island, device or frame-rate certification.',passed:false,cases:[],errors:[]};
const server=await createServer({configFile:false,root:game,base:'/',resolve:{alias:{'@digital-static/ridecore':resolve(game,'runtime/ride-core/src/index.ts')}},server:{host:'127.0.0.1',port:0,watch:null,hmr:false,fs:{strict:true,allow:[game]}}});
let browser;let pages=[];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
 await server.listen();const origin=server.resolvedUrls.local[0];
 browser=await chromium.launch({headless:true,...(process.env.BELLE_BROWSER_EXECUTABLE?{executablePath:process.env.BELLE_BROWSER_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
 const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
 const host=await context.newPage(),guest=await context.newPage();pages=[host,guest];
 for(const page of [host,guest]){page.on('pageerror',e=>report.errors.push(e.message));page.setDefaultTimeout(20000);}
 const room=Date.now();
 await Promise.all([host.goto(`${origin}scripts/fixtures/sky-circuit.html?rider=host&room=${room}`),guest.goto(`${origin}scripts/fixtures/sky-circuit.html?rider=guest&room=${room}`)]);
 for(const page of [host,guest])await page.waitForSelector('body[data-component-ready=true]');
 await host.locator('#trials-open').click();
 await host.getByLabel('Sky Circuit laps',{exact:true}).selectOption('3');
 const card=host.locator('.trial-course').filter({has:host.getByRole('heading',{name:'Bridge Skyline · 3 Laps',exact:true})});
 await host.locator('#trial-practice > summary').click();
 await card.getByRole('button',{name:'Wingman race · online',exact:true}).click();
 await host.waitForFunction(()=>document.querySelector('#trial-hud .trial-state')?.textContent==='WAITING FOR WINGMAN');
 // Incoming offers must never move or auto-enrol the recipient.
 assert.equal(await guest.locator('#trial-hud').isVisible(),false);
 await guest.locator('#trials-open').click();
 await guest.getByRole('button',{name:'Join Wingman race',exact:true}).click();
 for(const page of [host,guest])await page.waitForFunction(()=>document.querySelector('#trial-hud .trial-state')?.textContent==='RACING');
 console.log('Both riders racing after explicit invitation acceptance');
 if(transportExpectation==='direct')for(const page of [host,guest])await page.waitForFunction(()=>window.skyCircuitComponent.read().connection==='direct',null,{timeout:20000});
 else for(const page of [host,guest])assert.ok((await page.evaluate(()=>window.skyCircuitComponent.read())).relayed>0,'room relay remains active while direct transport is unavailable');
 const read=page=>page.evaluate(()=>window.skyCircuitComponent.read());
 const baseline=await read(host);
 await host.locator('#game').focus();await host.keyboard.down('w');
 try{await host.waitForFunction(before=>{const p=window.skyCircuitComponent.read().pose;return Math.hypot(p.x-before.x,p.z-before.z)>.2;},baseline.pose,{timeout:10000});}finally{await host.keyboard.up('w');}
 const moved=await read(host);assert.ok(Math.hypot(moved.pose.x-baseline.pose.x,moved.pose.z-baseline.pose.z)>.2,'native W input advances the real hover controller');
 if(transportExpectation==='direct')assert.ok((await read(guest)).received>0,'a real RTC data channel delivered the peer telemetry');
 else assert.ok((await read(guest)).relayed>0,'fallback relays keep the shared race alive');
 console.log('Native movement and transport verified');
 await host.locator('#component-pause').click();
 for(const page of [host,guest])await page.waitForFunction(()=>document.querySelector('#trial-hud .trial-state')?.textContent==='PAUSED');
 const pausedTime=Number(await guest.locator('#trial-hud').getAttribute('data-elapsed'));await pause(350);
 assert.equal(Number(await guest.locator('#trial-hud').getAttribute('data-elapsed')),pausedTime,'one rider pauses the shared race clock');
 await host.locator('#component-pause').click();
 for(const page of [host,guest])await page.waitForFunction(()=>document.querySelector('#trial-hud .trial-state')?.textContent==='RACING');
 await host.locator('.trial-team-panel > summary').click();
 await host.emulateMedia({reducedMotion:'no-preference'});
 await host.getByRole('button',{name:'Team camera: off',exact:true}).click();
 await host.waitForFunction(()=>window.skyCircuitComponent.read().teamCamera);
 await host.locator('#game').focus();await host.keyboard.down('t');
 await host.waitForFunction(()=>document.querySelector('#trial-wingman-boost')?.getAttribute('aria-pressed')==='true');
 await host.keyboard.up('t');
 await host.waitForFunction(()=>document.querySelector('#trial-wingman-boost')?.getAttribute('aria-pressed')==='false');
 await host.emulateMedia({reducedMotion:'reduce'});
 await host.waitForFunction(()=>document.querySelector('.trial-team-panel button:last-child')?.disabled===true);
 await host.waitForFunction(()=>!window.skyCircuitComponent.read().teamCamera);
 console.log('Shared pause, team camera, reduced motion and keyboard hold/release verified');
 for(const viewport of [{width:1280,height:800},{width:390,height:844},{width:320,height:568},{width:390,height:340}]){
  await host.setViewportSize(viewport);await pause(100);
  const bounds=await host.locator('#trial-hud').evaluate(hud=>{const r=hud.getBoundingClientRect();const controls=[...hud.querySelectorAll('button,summary')].filter(e=>e.getClientRects().length).map(e=>({text:e.textContent,height:e.getBoundingClientRect().height}));return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight,scrollWidth:hud.scrollWidth,clientWidth:hud.clientWidth,controls};});
  assert.ok(bounds.left>=-1&&bounds.right<=bounds.width+1&&bounds.top>=-1&&bounds.bottom<=bounds.height+1,`HUD in bounds ${viewport.width}x${viewport.height}`);
  assert.ok(bounds.scrollWidth<=bounds.clientWidth+1,'no horizontal HUD overflow');
  assert.ok(bounds.controls.every(c=>c.height>=44),JSON.stringify(bounds.controls));
  const file=`hud-${viewport.width}x${viewport.height}.png`;await host.screenshot({path:resolve(output,file),timeout:15000});console.log('Verified HUD '+viewport.width+'x'+viewport.height);report.cases.push({viewport,bounds,screenshot:file});
 }
 await host.setViewportSize({width:1280,height:800});
 await guest.locator('#component-disconnect').click();
 await host.waitForSelector('#trial-results[open]');
 assert.match(await host.locator('#trial-results').textContent(),/left|connection|changed|disconnected/i);
 assert.equal((await read(host)).boost,0);
 const lobby=await context.newPage();pages.push(lobby);lobby.on('pageerror',e=>report.errors.push(e.message));
 await lobby.routeWebSocket('**/realtime/v1/**',socket=>socket.close({code:1008,reason:'Component outage test'}));
 await lobby.goto(`${origin}scripts/fixtures/sky-lobby.html`);await lobby.waitForSelector('body[data-component-ready=true]');
 await lobby.locator('#friends-open').click();
 await lobby.getByLabel('Invitation link or room code',{exact:true}).fill('invalid');
 await lobby.getByRole('button',{name:'Join room',exact:true}).click();
 assert.match(await lobby.locator('#online-room').textContent(),/32-character room code/);
 await lobby.locator('.room-browser > summary').click();
 await lobby.waitForFunction(()=>document.querySelector('.room-browser [role=status]')?.textContent?.includes('reconnecting'));
 assert.equal(await lobby.locator('[aria-label="Public Belle Isle rooms"] li').count(),0,'an unavailable backend cannot fabricate room counts');
 for(const viewport of [{width:1280,height:800},{width:320,height:568},{width:390,height:340}]){
  await lobby.setViewportSize(viewport);
  const bounds=await lobby.locator('#online-room').evaluate(dialog=>{const r=dialog.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight,overflow:dialog.scrollWidth-dialog.clientWidth,buttons:[...dialog.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>b.getBoundingClientRect().height)};});
  assert.ok(bounds.left>=-1&&bounds.right<=bounds.width+1&&bounds.top>=-1&&bounds.bottom<=bounds.height+1,'lobby within viewport');assert.ok(bounds.overflow<=1,'no horizontal lobby overflow');assert.ok(bounds.buttons.every(h=>h>=44));
  const file=`lobby-${viewport.width}x${viewport.height}.png`;await lobby.screenshot({path:resolve(output,file),timeout:15000});report.cases.push({kind:'lobby',viewport,bounds,screenshot:file});
 }
 await lobby.keyboard.press('Escape');assert.equal(await lobby.locator('#online-room').isVisible(),false);
 console.log('Public/private lobby, outage state and responsive keyboard controls verified');
 assert.deepEqual(report.errors,[]);
 report.host=await read(host);report.guest=await read(guest);report.passed=true;
 console.log(JSON.stringify({passed:true,cases:report.cases.length,host:report.host.connection,peerPackets:report.host.received,scope:report.scope}));
}catch(error){report.failure=error.stack;report.failurePages=await Promise.all(pages.map(async(page,index)=>{try{await page.screenshot({path:resolve(output,'failure-'+index+'.png'),timeout:5000});return await page.evaluate(()=>({body:document.body.innerText,hud:document.querySelector('#trial-hud')?.outerHTML,state:window.skyCircuitComponent?.read()}));}catch(e){return{error:String(e)};}}));console.error(error);console.error(JSON.stringify(report.failurePages));process.exitCode=1;}
finally{await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2));await browser?.close();await server.close();}
