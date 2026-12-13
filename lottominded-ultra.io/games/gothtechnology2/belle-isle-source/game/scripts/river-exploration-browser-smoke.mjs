/** Actual browser/asset/shader correctness. Software WebGL is not native release evidence. */
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'vite';
const game=resolve(import.meta.dirname,'..'),output=resolve(process.env.BELLE_RIVER_EXPLORATION_OUTPUT||'output/river-exploration');
await mkdir(output,{recursive:true});
const require=createRequire(process.env.BELLE_PLAYWRIGHT_PACKAGE||
 (process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'package.json'):resolve(game,'../../package.json')));
const {chromium}=require('playwright');
const report={scope:'Blender asset and canyon component correctness; software WebGL; not full-island native performance or physical M1 iPad verification',passed:false,cases:[],errors:[]};
const server=await createServer({
 configFile:false,root:game,base:'/',publicDir:'public',
 // This nested fixture bypasses vite.config.ts. Use a root-relative reel URL for zSkins.
 define:{'import.meta.env.VITE_REEL_BASE':JSON.stringify('/src/belle/loadingShots/')},
 resolve:{alias:{'@digital-static/ridecore':resolve(game,'runtime/ride-core/src/index.ts')}},
 server:{host:'127.0.0.1',port:0,watch:null,hmr:false,fs:{allow:[resolve(game,'../../..')]}}
});
let browser;
try{
 const executablePath=process.env.BELLE_BROWSER_EXECUTABLE||(existsSync('/usr/lib/chromium/chromium')?'/usr/lib/chromium/chromium':chromium.executablePath());
 await server.listen();browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1280,height:850},deviceScaleFactor:1,reducedMotion:'reduce'}),page=await context.newPage();
 page.on('pageerror',error=>report.errors.push(error.message));page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});
 await page.goto(server.resolvedUrls.local[0]+'scripts/fixtures/river-exploration.html?manual=1');
 await page.bringToFront();await page.waitForSelector('body[data-ready=true]',{timeout:60000});
 await page.waitForFunction(()=>window.riverExplorationFixture.skinStatus().every(s=>s.status!=='loading'));
 report.skins=await page.evaluate(()=>window.riverExplorationFixture.skinStatus());
 assert(report.skins.some(s=>s.name==='Perch'&&s.status==='ready'),'Perch texture must decode before capture');
 const call=(method,...args)=>page.evaluate(({method,args})=>window.riverExplorationFixture[method](...args),{method,args});
 const capture=async name=>{const url=await page.locator('#river').evaluate(canvas=>canvas.toDataURL());await writeFile(resolve(output,name),Buffer.from(url.split(',')[1],'base64'));};
 for(const site of [0,1,2]){
  const state=await call('setState',{site,surface:false,running:true,reduced:true});
  assert.equal(state.glError,0);assert.equal(state.contextLost,false);assert.equal(state.oldBedVisible,false);assert.equal(state.canyonBedVisible,true);assert.equal(state.pointLights,4);assert(state.floor>5.49);const active=state.localLights.filter(light=>light.intensity>0);assert.equal(active.length,3);for(const light of active){assert.equal(light.intensity,2.2);assert.equal(light.color,0x8aaa79);assert.equal(light.distance,12);assert(light.position.every(Number.isFinite));}
  await capture(`canyon-${site}-underwater.png`);report.cases.push({name:'underwater canyon '+site,state});
 }
 await call('setState',{site:1,surface:true});const surfaced=await call('read');assert.equal(surfaced.canyonBedVisible,false);assert.equal(surfaced.oldBedVisible,false);assert(surfaced.localLights.every(light=>light.intensity===0));
 report.cases.push({name:'both underwater beds retire above water',state:surfaced});
 await call('setState',{site:1,surface:false,reduced:false});
 await page.locator('#pause').focus();
 const sighting=await call('encounter');assert.equal(sighting.state.creature.state,'sighting');assert.equal(sighting.state.creature.sightings,1);assert(sighting.state.creature.visible);assert.equal(sighting.glError,0);
 await capture('river-monster-sighting.png');report.cases.push({name:'deterministic rare sighting with real terrain and asset',state:sighting});
 report.sightingPixels=await call('sightingPixels');
 assert(report.sightingPixels>100,'The creature must be visible in the rendered image');
 const paused=await call('setState',{running:false}),afterPause=await call('advance',40);assert.deepEqual(afterPause.state.creature.position,paused.state.creature.position);assert.equal(afterPause.state.creature.rolls,paused.state.creature.rolls);
 const reduced=await call('setState',{running:true,reduced:true}),afterReduced=await call('advance',40);assert.deepEqual(afterReduced.state.creature.position,reduced.state.creature.position);assert.equal(afterReduced.state.creature.rolls,reduced.state.creature.rolls);
 report.cases.push({name:'pause and reduced motion freeze simulation'});
 await page.setViewportSize({width:390,height:844});await call('draw');const phone=await call('read');assert.equal(phone.glError,0);assert.equal(phone.contextLost,false);await capture('river-canyon-phone-viewport.png');report.cases.push({name:'phone viewport correctness; emulation only',state:phone});
 report.browser=browser.version();report.gpu=phone.gpu;assert.deepEqual(report.errors,[]);report.passed=true;await context.close();
}catch(error){report.failure=String(error?.stack??error);throw error;}
finally{await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();await server.close();console.log(JSON.stringify({passed:report.passed,cases:report.cases.length,errors:report.errors,output,failure:report.failure}));}
