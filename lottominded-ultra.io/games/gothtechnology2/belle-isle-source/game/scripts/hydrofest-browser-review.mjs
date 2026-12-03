// Diagnostic for the isolated dev preview. Never substitutes for the original
// Belle Isle full-game native or physical iPad release gates.
import {spawn,execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const game=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(resolve(game,'../../package.json'));
const {chromium}=require('@playwright/test');
const device=process.env.HYDROFEST_DEVICE||'desktop';if(!['desktop','phone','ipad'].includes(device))throw Error('Unknown device lane');
const viewport=device==='phone'?{width:390,height:844}:device==='ipad'?{width:1194,height:834}:{width:1440,height:900};
const zip=process.env.HYDROFEST_REVIEW_ZIP?resolve(process.env.HYDROFEST_REVIEW_ZIP):null;
const fleet=process.env.HYDROFEST_FLEET||'bundled';if(!['bundled','original'].includes(fleet))throw Error('Unknown fleet lane');
const fleetSource=zip?'supplied-review':fleet==='original'?'original':'bundled-review';
const reviewPack=fleetSource!=='original';
const software=process.env.HYDROFEST_SOFTWARE==='1';
const port=Number(process.env.HYDROFEST_PORT||8309);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local diagnostic port');
const out=resolve(game,'output/hydrofest-browser',device+'-'+fleetSource+'-'+new Date().toISOString().replace(/[:.]/g,'-'));
await mkdir(out,{recursive:true});
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim();
const report={sourceHead:head,device,viewport,reviewPack,fleetSource,scope:'Development preview only; phone and iPad are emulated viewport/input lanes, not physical-device certification',softwareRequested:software,passed:false,errors:[],pageErrors:[],consoleErrors:[],failedRequests:[],screenshots:[]};
if(process.env.HYDROFEST_SOURCE_SHA&&process.env.HYDROFEST_SOURCE_SHA!==head)throw Error('Expected source SHA mismatch');
let server,browser,page,log='';
const assert=(b,m)=>{if(!b)throw Error(m);};
const screenshot=async name=>{await page.screenshot({path:resolve(out,name+'.png'),fullPage:true});report.screenshots.push(name+'.png');};
const sceneReady=()=>page.waitForFunction(()=>{const d=window.__hydrofestPreviewDiagnostics();return d.sceneReady&&!d.preparationError&&!d.sceneryPending&&!d.waterfrontPending;},{},{timeout:120000});
const setup=async open=>{if(await page.locator('#setup-dialog').evaluate(el=>el.open)!==open)await page.locator(open?'#setup-toggle':'#setup-close').click();};
try{
 server=spawn(process.execPath,[resolve(game,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:game,env:process.env,stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',b=>log+=b.toString());server.stderr.on('data',b=>log+=b.toString());
 let ready=false;
 for(let n=0;n<120;n++){if(server.exitCode!==null)break;try{const r=await fetch('http://127.0.0.1:'+port+'/hydrofest-preview.html');if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}
 assert(ready,'Vite preview did not start');
 const native=process.platform==='darwin'?'metal':process.platform==='win32'?'d3d11':'gl';
 const args=software?['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:['--enable-gpu','--use-gl=angle','--use-angle='+native];
 browser=await chromium.launch({channel:'chrome',headless:process.platform!=='darwin',args});
 page=await browser.newPage({viewport,deviceScaleFactor:device==='desktop'?1:2,hasTouch:device!=='desktop',isMobile:device!=='desktop'});
 page.on('pageerror',e=>report.pageErrors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});
 page.on('requestfailed',r=>report.failedRequests.push({url:r.url(),failure:r.failure()}));
 await page.goto('http://127.0.0.1:'+port+'/hydrofest-preview.html?hydrofestDiagnostics=1'+(fleetSource==='original'?'&fleet=original':''),{waitUntil:'domcontentloaded',timeout:120000});
 await page.waitForFunction(()=>typeof window.__hydrofestPreviewDiagnostics==='function',{},{timeout:120000});
 report.renderer=await page.evaluate(()=>{const gl=document.createElement('canvas').getContext('webgl2');if(!gl)return null;const ext=gl.getExtension('WEBGL_debug_renderer_info');return String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));});
 assert(report.renderer,'WebGL2 unavailable');
 if(!software)assert(!/swiftshader|llvmpipe|softpipe|software/i.test(report.renderer),'Native lane fell back to software renderer');
 const snapshot=()=>page.evaluate(()=>window.__hydrofestPreviewDiagnostics());
 await sceneReady();await setup(true);
 await page.locator('#course').selectOption('detroit-map-candidate');
 await page.locator('#field').selectOption('5');await page.locator('#laps').selectOption('1');await page.locator('#team').selectOption('motor-city');await page.locator('#wakes').check();await page.locator('#wake-drill').check();
 await page.waitForFunction(()=>{const d=window.__hydrofestPreviewDiagnostics();return d.courseId==='detroit-map-candidate'&&d.boats.length===6&&d.festival?.spectators===320;});
 if(zip){
  await page.locator('#review-file').setInputFiles(zip);
  await page.waitForFunction(()=>window.__hydrofestPreviewDiagnostics().reviewFleet&&document.querySelector('#review-status').textContent.includes('Verified review fleet'),{},{timeout:120000});
 }
 await sceneReady();
 if(reviewPack){
  assert((await snapshot()).reviewFleet,'Detailed review fleet did not load');
  await page.locator('#review-file').setInputFiles({name:'invalid.zip',mimeType:'application/zip',buffer:Buffer.from('not a zip')});
  await page.waitForFunction(()=>document.querySelector('#review-status').textContent.includes('rejected'));
  assert((await snapshot()).reviewFleet,'Invalid ZIP removed valid fleet');
 }
 await setup(false);await sceneReady();
 report.initial=await snapshot();assert(report.initial.festival.crew===16&&report.initial.festival.equipment===10,'Festival crew/equipment missing');assert(report.initial.waterfront?.loaded.length===2&&!report.initial.waterfront.errors.length&&report.initial.waterfront.facades>=30,'Original waterfront asset import incomplete');assert(new Set(report.initial.teams.map(t=>t.number)).size===6,'Team numbers not unique');assert(report.initial.teams.every(t=>t.decals.every(n=>n===2)),'A sponson number decal is missing');
 assert(report.initial.scenery?.stats.bridge?.verified&&!report.initial.scenery.errors.length&&report.initial.scenery.stats.trees?.instances===4183,'Original bridge or mapped tree layer incomplete');
 assert(report.initial.environment?.normalMapLoaded&&!report.initial.environment.errors.length,'River normals or daylight environment unavailable');
 assert(report.initial.reviewFleet===reviewPack,'Displayed fleet does not match the requested lane');
 assert(report.initial.assets?.byteIdentityVerified&&report.initial.assets.verifiedFiles===13&&!report.initial.assets.errors.length,'Lossless scene assets were not verified');
 assert(report.initial.assets.retainedSourceBytes===0,'Decoded bundle source data was not released after loading');
 if(reviewPack)assert(report.initial.fleetTextureSharing?.sourcesBefore===8&&report.initial.fleetTextureSharing.sourcesAfter===3,'Identical fleet image sources were not shared');
 report.horizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
 assert(!report.horizontalOverflow,'Horizontal viewport overflow');
 await screenshot('ready-chase');
 for(const [mode,name] of [[1,'driver-eye'],[2,'aerial'],[3,'riverfront-spectator'],[4,'skyline'],[0,'chase-restored']]){
  await page.locator('#camera').click();await page.waitForFunction(m=>window.__hydrofestPreviewDiagnostics().cameraMode===m,mode);await page.waitForTimeout(150);await screenshot(name);
 }
 // Exercise compact layouts before the uninterrupted timing window.
 report.layouts=[];
 for(const size of [{width:320,height:568},{width:390,height:340}]){
  await page.setViewportSize(size);await page.waitForTimeout(150);
  const layout=await page.evaluate(()=>{const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right};};return{width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,controls:[...document.querySelectorAll('[data-key]')].map(rect),header:rect(document.querySelector('.race-header')),banner:rect(document.querySelector('#banner')),hud:rect(document.querySelector('.race-hud'))};});
  report.layouts.push(layout);assert(!layout.overflow,'Compact viewport overflow');assert(layout.controls.every(r=>r.width>=44&&r.height>=44&&r.x>=0&&r.right<=size.width+1&&r.bottom<=size.height+1),'Driving control clipped or below touch target');assert(layout.banner.y>=layout.header.bottom-1&&layout.hud.y>=layout.banner.bottom-1,'Compact HUD overlaps header/banner');
  await screenshot('layout-'+size.width+'x'+size.height);
  await setup(true);await page.locator('#setup-close').press('Escape');await page.waitForFunction(()=>!document.querySelector('#setup-dialog').open);assert(await page.locator('#setup-toggle').evaluate(el=>document.activeElement===el),'Setup did not restore keyboard focus');
 }
 await page.setViewportSize(viewport);await page.waitForTimeout(150);
 await setup(true);await page.locator('#festival-sound').click();await page.waitForFunction(()=>window.__hydrofestPreviewDiagnostics().soundEnabled,{},{timeout:10000});
 await page.locator('#festival-sound').click();assert(!(await snapshot()).soundEnabled,'Mute failed');
 await page.locator('#auto').check();await setup(false);await sceneReady();await page.locator('#start').click();
 await page.waitForFunction(()=>window.__hydrofestPreviewDiagnostics().clockMs>0);
 // Preserve every scheduled RAF interval over 90 wall-clock seconds. A large
 // gap, simulation pause or retirement is a failure, not a discarded sample.
 const frames=await page.evaluate(()=>new Promise(resolve=>{requestAnimationFrame(start=>{const samples=[];let last=start;function tick(now){samples.push(now-last);last=now;if(now-start>=90000)resolve({samples,wallMs:now-start});else requestAnimationFrame(tick);}requestAnimationFrame(tick);});}));
 report.frames=frames;const sorted=[...frames.samples].sort((a,b)=>a-b);
 report.p95Ms=sorted[Math.ceil(sorted.length*.95)-1];report.stallsAbove250Ms=sorted.filter(n=>n>250).length;report.meanFps=frames.samples.length/(frames.wallMs/1000);
 report.final=await snapshot();await screenshot('after-90-seconds');
 assert(report.final.clockMs-report.initial.clockMs>=85000,'Simulation did not sustain at least 85 seconds of progress');
 assert(report.final.boats.every(b=>!b.retired),'Boat retired during sustained preview');assert(report.final.wake?.affectedSamples>0,'No measured rival-wake contact samples');
 assert(report.final.state==='open'&&!report.final.paused,'Preview stopped or paused');
 assert(report.final.player.laps>=1||report.final.player.nextGate>=5,'Player did not reach late-course gates in the sustained preview');
 // The staggered wake drill takes about 111 seconds from countdown.
 // Continue the same race beyond the fixed measurement window for classification.
 await page.waitForFunction(()=>window.__hydrofestPreviewDiagnostics().state==='closed',{},{timeout:60000});
 report.completed=await snapshot();assert(report.completed.boats.length===6&&report.completed.boats.every(b=>b.status==='finished'&&!b.retired),'Six-boat race classification did not finish cleanly');await screenshot('checkered-flag');
 assert(!report.pageErrors.length&&!report.consoleErrors.length&&!report.failedRequests.length,'Browser errors or failed requests');
 assert(report.p95Ms<=50&&report.stallsAbove250Ms===0,'Original frame-time targets not met');if(device==='ipad')assert(report.meanFps>=30,'iPad viewport 30 FPS target not met');
 report.passed=true;
}catch(e){report.errors.push(String(e));if(page){try{report.failureSnapshot=await page.evaluate(()=>window.__hydrofestPreviewDiagnostics?.());await screenshot('failure');}catch{}}}
finally{if(browser)await browser.close().catch(()=>{});if(server)server.kill();await writeFile(resolve(out,'vite.log'),log);await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify({out,passed:report.passed,renderer:report.renderer,p95Ms:report.p95Ms,stalls:report.stallsAbove250Ms,errors:report.errors},null,2));
if(!report.passed)process.exitCode=1;
