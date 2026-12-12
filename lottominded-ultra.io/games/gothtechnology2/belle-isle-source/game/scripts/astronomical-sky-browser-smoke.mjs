/** Component-only WebGL evidence; never substitutes for native/gameplay release gates. */
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile,readFile,readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,relative} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
const game=resolve(import.meta.dirname,'..');
const output=resolve(process.env.BELLE_STAR_BROWSER_OUTPUT||resolve(game,'output/astronomical-sky'));
await mkdir(output,{recursive:true});
let playwright,playwrightVersion;
for(const path of [process.env.BELLE_PLAYWRIGHT_PACKAGE,resolve(game,'../../package.json'),process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES&&resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'package.json')].filter(Boolean)){
 const require=createRequire(path);for(const name of ['@playwright/test','playwright'])try{playwright=require(name);playwrightVersion=require(name+'/package.json').version;break;}catch{/* Try the next available runtime package. */}
 if(playwright)break;
}
assert.ok(playwright,'Playwright must be installed or provided by BELLE_PLAYWRIGHT_PACKAGE');
const scope='Controlled component fixture using actual createIslandSky/CatalogStarField and stored USNO references. Chromium SwiftShader screenshots and correctness/resource checks only. No full-island, native GPU frame-rate, physical iPad, release or package qualification.';
let source=null;try{source=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim();}catch{/* Source may be supplied as an archive. */}
const inputPaths=[];
async function collectInputs(directory){for(const entry of await readdir(directory,{withFileTypes:true})){const path=resolve(directory,entry.name);if(entry.isDirectory())await collectInputs(path);else if(/\.(?:ts|mjs|js|json|html)$/.test(entry.name))inputPaths.push(path);}}
for(const directory of [resolve(game,'src'),resolve(game,'runtime'),resolve(game,'../../greater-detroit-graphics/src')])await collectInputs(directory);
inputPaths.push(resolve(game,'package.json'),resolve(game,'package-lock.json'),resolve(game,'scripts/fixtures/astronomical-sky.ts'),resolve(game,'scripts/fixtures/astronomical-sky.html'),resolve(game,'scripts/astronomical-sky-browser-smoke.mjs'),resolve(game,'public/belle/environment/kloppenheim-06-2k.hdr'));
const inputManifest=[];for(const path of [...new Set(inputPaths)].sort()){const data=await readFile(path);inputManifest.push({path:relative(game,path),bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}
const manifestBytes=JSON.stringify(inputManifest,null,2);await writeFile(resolve(output,'input-manifest.json'),manifestBytes);
let dirtyTracked=[],untracked=[];
try{const root=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();const paths=[relative(root,game),relative(root,resolve(game,'../../greater-detroit-graphics/src'))];
 dirtyTracked=execFileSync('git',['diff','--name-only','HEAD','--',...paths],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean);
 untracked=execFileSync('git',['ls-files','--others','--exclude-standard','--',...paths],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean);
}catch{/* The deterministic manifest still identifies archive inputs. */}
const report={scope,source,provenance:{head:source,dirtyTracked,untracked,clean:!dirtyTracked.length&&!untracked.length,inputCount:inputManifest.length,inputManifest:'input-manifest.json',manifestSha256:createHash('sha256').update(manifestBytes).digest('hex')},passed:false,environment:{node:process.version,platform:process.platform,playwrightVersion},cases:[],errors:[]};
const server=await createServer({configFile:false,root:game,base:'/',resolve:{alias:{'@digital-static/ridecore':resolve(game,'runtime/ride-core/src/index.ts')}},server:{host:'127.0.0.1',port:0,watch:null,hmr:false,fs:{strict:true,allow:[resolve(game,'../..')]}}});
let browser,page;
const call=(method,...args)=>page.evaluate(({method,args})=>window.astronomicalSkyFixture[method](...args),{method,args});
const angularCheck=state=>{for(const [name,p] of Object.entries(state.projection))if(p.deltaFromUsnoDeg!==null)assert.ok(p.deltaFromUsnoDeg<.02,`${name} actual shader-matrix direction differs from USNO by ${p.deltaFromUsnoDeg}°`);};
const visible=(measurement,names)=>{for(const name of names){assert.ok(measurement.samples[name].inView,`${name} projects within the selected view`);assert.ok(measurement.samples[name].peak>3,`${name} has actual star pixels near its projected location`);}};
try{
 await server.listen();const origin=server.resolvedUrls.local[0];
 const executablePath=process.env.BELLE_BROWSER_EXECUTABLE||(existsSync('/usr/lib/chromium/chromium')?'/usr/lib/chromium/chromium':undefined);
 browser=await playwright.chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1280,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
 page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',error=>report.errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&/WebGL|shader|GL_INVALID|GL_OUT_OF_MEMORY/i.test(message.text()))report.errors.push(message.text());});
 await page.goto(`${origin}scripts/fixtures/astronomical-sky.html`);await page.waitForSelector('body[data-component-ready=true]',{timeout:60000});
 report.environment.browser=browser.version();report.environment.gpu=(await call('read')).gpu;
 const south=await call('setView',{mode:'island',azimuth:165,altitude:45,fov:62,date:'2026-12-12',hour:0,clouds:'clear',reduced:true});
 angularCheck(south);const southPixels=await call('measureStars');visible(southPixels,['Rigel','Betelgeuse','Alnilam']);assert.ok(southPixels.changedPixels>100);
 await page.locator('#sky').screenshot({path:resolve(output,'orion-south-actual-sky.png')});
 report.cases.push({name:'Actual island sky / Orion',state:south,pixels:southPixels,screenshot:'orion-south-actual-sky.png'});
 const north=await call('setView',{mode:'island',azimuth:0,altitude:38,fov:80});angularCheck(north);
 const northPixels=await call('measureStars');visible(northPixels,['Schedar','Polaris','Dubhe','Alioth','Alkaid']);
 await page.locator('#sky').screenshot({path:resolve(output,'cassiopeia-ursa-north-actual-sky.png')});
 report.cases.push({name:'Actual island sky / Cassiopeia and Ursa Major',state:north,pixels:northPixels,screenshot:'cassiopeia-ursa-north-actual-sky.png'});
 const beforePause=await call('read'),paused=await call('pausedTicks',500);assert.equal(paused.soloUtcMs,beforePause.soloUtcMs);assert.equal(paused.soloDate,beforePause.soloDate);
 const host=await call('joinHost','2026-03-21',0);assert.equal(host.inputDate,'2026-03-21');assert.equal(host.renderDate,'2026-03-21');assert.equal(host.soloDate,'2026-12-12');
 const solo=await call('leaveHost');assert.equal(solo.inputDate,'2026-12-12');assert.equal(solo.soloUtcMs,beforePause.soloUtcMs);
 const legacy=await call('joinLegacyHost',22);assert.equal(legacy.inputDate,'2026-12-12');assert.equal(legacy.soloUtcMs,beforePause.soloUtcMs);assert.ok(Math.abs(legacy.utcMs-Date.parse('2026-12-13T03:00:00Z'))<1,'Legacy shared hour drives the actual star uniform instant');await call('leaveHost');
 report.cases.push({name:'Actual game calendar UI and paused ticks',beforePause,paused,shared:host,restoredSolo:solo,legacySharedHour:legacy});
 await call('setView',{mode:'points',azimuth:165,altitude:45,fov:62,cloudMask:0,night:1,reduced:true,seconds:0});
 const clear=await call('measureStars');visible(clear,['Rigel','Betelgeuse','Alnilam']);
 await call('occlude','Rigel');const blocked=await call('measureStars');assert.equal(blocked.samples.Rigel.peak,0);assert.ok(blocked.energy<clear.energy);await call('occlude',null);
 await call('moonAt','Rigel');const moon=await call('measureStars');assert.equal(moon.samples.Rigel.peak,0);await call('moonAt',null);
 await call('setView',{cloudMask:1});const cloud=await call('measureStars');assert.equal(cloud.changedPixels,0);await call('setView',{cloudMask:0});
 report.cases.push({name:'Depth, lunar-disc and cloud-transmittance occlusion',clear,opaque:blocked,moon,opaqueCloud:cloud});
 const beforeTranslation=await call('hash');await call('translate',143,-20,-50);assert.equal(await call('hash'),beforeTranslation,'Camera translation must not add star parallax');
 const frozen=await call('hash');await call('setView',{seconds:40,reduced:true});assert.equal(await call('hash'),frozen,'Reduced motion removes scintillation');
 await call('setView',{reduced:false,seconds:5});const movingA=await call('hash');await call('setView',{seconds:9});assert.notEqual(await call('hash'),movingA,'Active scintillation changes actual star pixels');
 await call('setView',{reduced:true,seconds:0});
 const baseline=await call('read');
 for(let i=0;i<20;i++)await call('setView',{night:i%2,seconds:i,reduced:true});
 await call('setView',{night:1,seconds:0});const after=await call('read');
 assert.equal(after.geometry,baseline.geometry);assert.equal(after.material,baseline.material);assert.equal(after.materialVersion,baseline.materialVersion);
 assert.deepEqual(after.attributes,baseline.attributes);assert.deepEqual(after.programIds,baseline.programIds);
 assert.equal(after.uploads.created,baseline.uploads.created);assert.equal(after.uploads.data,baseline.uploads.data);assert.equal(after.uploads.subData,baseline.uploads.subData);
 report.cases.push({name:'Translation, motion and day/night GPU resource stability',baseline,after});
 const preRestoreHash=await call('hash');const restored=await call('restoreContext');assert.equal(await call('hash'),preRestoreHash);assert.ok(restored.maxPointSize>=1);
 report.cases.push({name:'WebGL context restoration',restored,identicalPixels:true});
 const probes=await call('probeEnergyCheck');assert.ok(probes.small.energy>0&&probes.large.energy>0);assert.equal(probes.dark.energy,0);assert.ok(probes.relativeDifference<.01,`32/64px integrated star radiance differs by ${probes.relativeDifference}`);
 assert.equal(probes.mainRatioBefore,2);assert.equal(probes.mainRatioAfter,2);assert.equal(probes.small.sourcePixelRatio,2);assert.equal(probes.large.sourcePixelRatio,2);
 report.cases.push({name:'Actual 32/64px PMREM angular-energy conservation',...probes});
 assert.deepEqual(report.errors,[]);
 await context.close();
 const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,reducedMotion:'reduce',isMobile:true,hasTouch:true});
 page=await mobile.newPage();page.setDefaultTimeout(20000);page.on('pageerror',error=>report.errors.push(error.message));
 await page.goto(`${origin}scripts/fixtures/astronomical-sky.html`);await page.waitForSelector('body[data-component-ready=true]',{timeout:60000});
 const phone=await call('setView',{mode:'island',azimuth:165,altitude:45,fov:70,reduced:true});angularCheck(phone);assert.equal(phone.dpr,2);assert.equal(phone.twinkle,0);
 const phonePixels=await call('measureStars');visible(phonePixels,['Rigel','Betelgeuse','Alnilam']);
 await page.locator('#sky').screenshot({path:resolve(output,'orion-mobile-dpr2-actual-sky.png')});
 report.cases.push({name:'Mobile viewport / DPR 2 / reduced motion (emulation)',state:phone,pixels:phonePixels,screenshot:'orion-mobile-dpr2-actual-sky.png'});
 assert.deepEqual(report.errors,[]);report.passed=true;
 console.log(JSON.stringify({passed:true,cases:report.cases.length,output,scope}));
}catch(error){report.failure=error.stack;process.exitCode=1;console.error(error);try{if(page&&!page.isClosed()){await page.screenshot({path:resolve(output,'failure.png'),timeout:5000});report.failureState=await call('read');}}catch{/* Preserve the original error. */}}
finally{await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2));await browser?.close();await server.close();}
