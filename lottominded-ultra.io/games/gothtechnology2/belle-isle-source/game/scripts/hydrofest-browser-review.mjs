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
const software=process.env.HYDROFEST_SOFTWARE==='1';
const port=Number(process.env.HYDROFEST_PORT||8309);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local diagnostic port');
const out=resolve(game,'output/hydrofest-browser',device+'-'+(zip?'review':'baseline')+'-'+new Date().toISOString().replace(/[:.]/g,'-'));
await mkdir(out,{recursive:true});
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim();
const report={sourceHead:head,device,viewport,reviewPack:!!zip,scope:'Development preview only; phone and iPad are emulated viewport/input lanes, not physical-device certification',softwareRequested:software,championshipRequested:process.env.HYDROFEST_WEEKEND==='1',passed:false,errors:[],pageErrors:[],failedRequests:[],screenshots:[]};
if(process.env.HYDROFEST_SOURCE_SHA&&process.env.HYDROFEST_SOURCE_SHA!==head)throw Error('Expected source SHA mismatch');
async function reviewChampionship({page,snapshot,screenshot,report,assert}){
 const review={scope:'Real-time rendered six-boat championship, calm-water control; wake drill measured separately above',passed:false,sessions:[],startedAt:new Date().toISOString()};
 report.weekend=review;
 const phases=['qualifying','heat','heat','heat','heat','final'];
 const laps=[1,3,3,3,3,5];
 const labels=['Qualifying','Preliminary heat 1/4','Preliminary heat 2/4','Preliminary heat 3/4','Preliminary heat 4/4','Gold Cup final'];
 const ids=['player','rival-1','rival-2','rival-3','rival-4','rival-5'];
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const assertRoster=s=>assert(s.boats.length===6&&same(s.boats.map(b=>b.id).sort(),ids.slice().sort()),'Championship roster changed');
 const points=Object.fromEntries(ids.map(id=>[id,0]));
 await page.locator('#wakes').uncheck();
 await page.locator('#event-mode').selectOption('weekend');
 await page.locator('#auto').check();
 let nextSeeds=null;
 for(let i=0;i<phases.length;i++){
  const prefix='weekend-'+String(i+1).padStart(2,'0')+'-'+phases[i];
  await page.waitForFunction(({label})=>{
   const d=window.__hydrofestPreviewDiagnostics();
   return d.state==='open'&&d.clockMs===0&&d.paused&&d.weekend?.active&&
    !d.waterfrontPending&&document.querySelector('#weekend-status').textContent===label&&
    !document.querySelector('#start').disabled&&d.render.calls>0&&d.render.triangles>0;
  },{label:labels[i]},{timeout:120000});
  const ready=await snapshot();
  const entry={index:i+1,phase:phases[i],expectedLaps:laps[i],initial:ready,passed:false};
  review.sessions.push(entry);
  assertRoster(ready);
  assert(ready.courseId==='detroit-map-candidate'&&ready.wake===null,'Unexpected championship course or wake mode');
  assert(ready.weekend.phase===phases[i]&&ready.weekend.history.length===i&&!ready.weekend.canNext,'Incorrect starting stage');
  assert(ready.weekend.minQualifyingMph===100&&ready.weekend.previewRules===true,'Unexpected qualifying policy');
  assert(ready.cameraMode===0&&ready.boats[ready.playerIndex].id==='player','Chase camera/player identity changed');
  assert(ready.teams.length===6&&new Set(ready.teams.map(t=>t.number)).size===6&&ready.teams.every(t=>t.decals.every(n=>n===2)),'Team decals or identities changed');
  assert(ready.waterfront?.loaded.length===2&&!ready.waterfront.errors.length,'Waterfront assets unavailable');
  assert((await page.locator('#standing').textContent()).includes('Lap 0 / '+laps[i]),'HUD lap target mismatch');
  if(i===5)assert(same(ready.weekend.startingGrid,nextSeeds)&&same(ready.boats.map(b=>b.id),nextSeeds),'Final grid does not match preliminary seed order');
  await screenshot(prefix+'-ready');
  const started=Date.now();
  await page.locator('#start').click();
  await page.waitForFunction(()=>{const d=window.__hydrofestPreviewDiagnostics();return d.clockMs>0&&!d.paused;},{},{timeout:30000});
  // Do not accelerate time, skip gates, reset, or resume after a frame-gap pause.
  // Capture terminal evidence without adding screenshot/readback load mid-session.
  await page.waitForFunction(()=>{
   const d=window.__hydrofestPreviewDiagnostics();
   return d.state!=='open'||d.paused||d.boats.some(b=>b.retired);
  },{},{polling:1000,timeout:930000});
  const end=await snapshot();entry.completed=end;entry.wallMs=Date.now()-started;
  await screenshot(prefix+'-terminal');
  assertRoster(end);
  assert(end.state==='closed'&&end.paused&&end.boats.every(b=>b.status==='finished'&&!b.retired),'Session did not finish all six boats without a pause or retirement');
  assert(end.clockMs>0&&end.clockMs<=entry.wallMs+1000,'Session clock advanced faster than wall time');
  const w=end.weekend,h=w.history[i];
  assert(w.history.length===i+1&&h?.phase===phases[i]&&h.rows.length===6,'Missing or duplicated championship history');
  if(phases[i]==='heat')assert(h.round===i,'Wrong preliminary heat number');
  assert(same(h.rows.map(row=>row.id).sort(),ids.slice().sort()),'Results do not cover all six boats');
  const positionSet=h.rows.map(row=>row.position).sort((a,b)=>a-b);
  assert(same(positionSet,[1,2,3,4,5,6]),'Invalid finish positions');
  for(const row of h.rows){
   assert(row.status==='finished'&&row.laps===laps[i]+row.extraLaps&&Number.isSafeInteger(row.points)&&row.points>=0,'Invalid official row');
   if(i===0)assert(row.eligible&&row.bestLapMph>=100,'Boat failed the declared preview qualifying threshold');
   points[row.id]+=row.points;
  }
  assert(ids.every(id=>w.points[id]===points[id]),'Cumulative championship points mismatch');
  await page.waitForFunction(()=>document.querySelectorAll('#results li').length===6&&document.querySelectorAll('#weekend-points li').length===6,{},{timeout:10000});
  entry.hud={status:await page.locator('#weekend-status').textContent(),results:await page.locator('#results li').allTextContents(),points:await page.locator('#weekend-points li').allTextContents()};
  for(const row of h.rows){
   const team=end.teams.find(t=>t.boatId===row.id);
   assert(team&&entry.hud.results.some(line=>line.startsWith('U-'+team.number+' '+team.name+' · FINISHED')&&line.includes(' · '+row.points+' pts')),'HUD result missing or differs from official row');
   assert(entry.hud.points.includes('U-'+team.number+' '+team.name+' · '+points[row.id]+' pts'),'HUD cumulative points mismatch');
  }
  if(i<5){
   assert(w.canNext&&!w.playerEliminated,'Next championship session unavailable');
   await page.waitForFunction(()=>!document.querySelector('#next-session').disabled,{},{timeout:10000});
   if(i===4)nextSeeds=w.finalSeeds.slice();
   entry.passed=true;
   await page.locator('#next-session').click();
  }else{
   const winner=h.rows.find(row=>row.position===1)?.id,team=end.teams.find(t=>t.boatId===winner);
   assert(w.phase==='complete'&&w.winner===winner&&!w.canNext&&!!team,'Gold Cup winner mismatch');
   await page.waitForFunction(({name})=>document.querySelector('#next-session').disabled&&document.querySelector('#weekend-status').textContent==='Champion: '+name,{name:team.name},{timeout:10000});
   entry.passed=true;review.winner=winner;await screenshot('weekend-gold-cup-champion');
  }
 }
 assert(!report.pageErrors.length&&!report.failedRequests.length,'Browser errors during championship');
 review.passed=true;review.completedAt=new Date().toISOString();
}
let server,browser,page,log='';
const assert=(b,m)=>{if(!b)throw Error(m);};
const screenshot=async name=>{await page.screenshot({path:resolve(out,name+'.png'),fullPage:true});report.screenshots.push(name+'.png');};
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
 page.on('requestfailed',r=>report.failedRequests.push({url:r.url(),failure:r.failure()}));
 await page.goto('http://127.0.0.1:'+port+'/hydrofest-preview.html?hydrofestDiagnostics=1',{waitUntil:'domcontentloaded',timeout:120000});
 await page.waitForFunction(()=>typeof window.__hydrofestPreviewDiagnostics==='function',{},{timeout:120000});
 report.renderer=await page.evaluate(()=>{const gl=document.querySelector('#view > canvas')?.getContext('webgl2');if(!gl)return null;const ext=gl.getExtension('WEBGL_debug_renderer_info');return String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));});
 assert(report.renderer,'WebGL2 unavailable');
 if(!software)assert(!/swiftshader|llvmpipe|softpipe|software/i.test(report.renderer),'Native lane fell back to software renderer');
 const snapshot=()=>page.evaluate(()=>window.__hydrofestPreviewDiagnostics());
 await page.locator('#course').selectOption('detroit-map-candidate');
 await page.locator('#field').selectOption('5');await page.locator('#laps').selectOption('1');await page.locator('#team').selectOption('motor-city');await page.locator('#wakes').check();await page.locator('#wake-drill').check();
 await page.waitForFunction(()=>{const d=window.__hydrofestPreviewDiagnostics();return d.courseId==='detroit-map-candidate'&&d.boats.length===6&&d.festival?.spectators===320&&!d.waterfrontPending;});
 if(zip){
  await page.locator('#review-file').setInputFiles(zip);
  await page.waitForFunction(()=>window.__hydrofestPreviewDiagnostics().reviewFleet&&document.querySelector('#review-status').textContent.includes('Verified review fleet'),{},{timeout:120000});
  await page.locator('#review-file').setInputFiles({name:'invalid.zip',mimeType:'application/zip',buffer:Buffer.from('not a zip')});
  await page.waitForFunction(()=>document.querySelector('#review-status').textContent.includes('rejected'));
  assert((await snapshot()).reviewFleet,'Invalid ZIP removed valid fleet');
 }
 report.initial=await snapshot();assert(report.initial.festival.crew===16&&report.initial.festival.equipment===10,'Festival crew/equipment missing');assert(report.initial.waterfront?.loaded.length===2&&!report.initial.waterfront.errors.length&&report.initial.waterfront.facades>=30,'Original waterfront asset import incomplete');assert(new Set(report.initial.teams.map(t=>t.number)).size===6,'Team numbers not unique');assert(report.initial.teams.every(t=>t.decals.every(n=>n===2)),'A sponson number decal is missing');
 report.horizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
 assert(!report.horizontalOverflow,'Horizontal viewport overflow');
 await screenshot('ready-chase');
 for(const [mode,name] of [[1,'driver-eye'],[2,'aerial'],[3,'riverfront-spectator'],[0,'chase-restored']]){
  await page.locator('#camera').click();await page.waitForFunction(m=>window.__hydrofestPreviewDiagnostics().cameraMode===m,mode);await page.waitForTimeout(150);await screenshot(name);
 }
 await page.locator('#festival-sound').click();await page.waitForFunction(()=>window.__hydrofestPreviewDiagnostics().soundEnabled,{},{timeout:10000});
 await page.locator('#festival-sound').click();assert(!(await snapshot()).soundEnabled,'Mute failed');
 await page.locator('#auto').check();await page.locator('#start').click();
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
 assert(!report.pageErrors.length&&!report.failedRequests.length,'Browser errors or failed requests');
 assert(report.p95Ms<=50&&report.stallsAbove250Ms===0,'Original frame-time targets not met');if(device==='ipad')assert(report.meanFps>=30,'iPad viewport 30 FPS target not met');
 if(process.env.HYDROFEST_WEEKEND==='1')await reviewChampionship({page,snapshot,screenshot,report,assert});
 report.passed=true;
}catch(e){report.errors.push(String(e));if(page){try{report.failureSnapshot=await page.evaluate(()=>window.__hydrofestPreviewDiagnostics?.());await screenshot('failure');}catch{}}}
finally{if(browser)await browser.close().catch(()=>{});if(server)server.kill();await writeFile(resolve(out,'vite.log'),log);await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify({out,passed:report.passed,renderer:report.renderer,p95Ms:report.p95Ms,stalls:report.stallsAbove250Ms,errors:report.errors},null,2));
if(!report.passed)process.exitCode=1;
