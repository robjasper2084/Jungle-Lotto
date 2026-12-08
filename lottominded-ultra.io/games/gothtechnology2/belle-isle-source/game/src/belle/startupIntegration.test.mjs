import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8');
test('combined game retains co-op and production canal infrastructure',()=>{const main=read('main.ts'),world=read('world.ts'),terrain=read('terrain.ts'),runner=read('../../run-tests.mjs');assert(main.includes('new CoopSession('));assert(main.includes('coop.render(renderer,world,clock)'));assert(world.includes('addSmallBridgesStaged(scene,terrain.smallBridges.plan)'));assert(terrain.includes('this.smallBridges.blocked'));for(const name of ['smallBridges.test.ts','mappedCrossings.test.ts','smallBridgeDrive.test','coop/coop.test.mjs','coop/simulation.test.mjs'])assert(runner.includes(name),name);});
test('reflection prime runs before shader preparation and initial-gameplay protection is explicit',()=>{const main=read('main.ts');assert(main.indexOf('world.sky.prepareReflections(')<main.indexOf('await sceneWarmup.prepare();'));assert(main.includes("startupMetrics.begin('coop')"));assert(main.includes("startupMetrics.begin('solo')"));assert(main.includes('world.sky.protectStartup()'));assert(main.includes('world.sky.observeFrame(elapsed*1000'));});

test('the Metal OneWheel launch warms the selected gameplay scene on touch devices before releasing controls',()=>{
 const main=read('main.ts');
 const prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(prepare,/const prepareView=async\(x:number,y:number,z:number,heading:number,selectDrawPools=primeGameplay,fullLaunchDraw=false\)=>/);
 assert.match(prepare,/if\(selectDrawPools\)\{[\s\S]*?world\.update\(clock,x,z,view,false,false\);\s*\}\s*await warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot\)/);
 assert.match(prepare,/const warmApproach=warmCrossing&&appleMetal;\s*if\(warmApproach\)\{/);
 assert.match(prepare,/{fraction:\.8,fullScreen:true},{fraction:\.94,fullScreen:true},{fraction:1\+55\/Math\.hypot\(dx,dz\),fullScreen:true}/);
 assert.match(prepare,/graphics.value==='high'\?\[\{fraction:1\+285\/Math\.hypot\(dx,dz\),fullScreen:true\}\]/);
 assert.match(prepare,/for\(const \{fraction,fullScreen\} of stations\)\{[\s\S]*?await prepareView\(stationX,terrain\.height\(stationX,stationZ\),stationZ,heading,true,fullScreen\);/);
 assert.match(prepare,/if\(primeGameplay&&appleMetal&&aaDevice\.coarsePointer\)\{[\s\S]+?const distance=NATURE_VIEW_REFRESH_METRES\+1;[\s\S]+?await prepareView\(aheadX,terrain\.height\(aheadX,aheadZ,y\),aheadZ,headingY\);\s*\}\s*await prepareView\(x,y,z,headingY,primeGameplay\|\|warmApproach,primeGameplay&&appleMetal\)/);
 assert.match(read('nature.ts'),/Math\.hypot\(x-lastX,z-lastZ\)<NATURE_VIEW_REFRESH_METRES/);

 const launch=main.slice(main.indexOf('start.onclick=async()=>'),main.indexOf('let savedFirst=false'));
 assert.match(launch,/else if\(choice\.vehicle==='onewheel'\)\{[\s\S]+?world\.sky\.preview\(false\);[\s\S]+?await prepareRideShadows\(hero\.root,pose\.x,pose\.z,\{primeGameplay:true\}\);[\s\S]+?startup\.leave\(/);
 assert.match(launch,/catch\(error\)\{\s*world\.contactVehicle\(null\);\s*world\.sky\.preview\(!SUNSET_REFERENCE\);\s*throw error;/);
});

test('no background shader or geometry job is scheduled by the runtime after Ready',()=>{assert(!read('startupWork.ts').includes('requestIdleCallback'));assert(!read('smallBridgeScene.ts').includes('setInterval'));assert(read('world.ts').includes('await addSmallBridgesStaged'));});
test('texture phase is capped and skin textures are uploaded before publication to the scene',()=>{const s=read('realisticMaterials.ts');assert(s.includes('startupPool(Object.keys(profiles) as Surface[],3'));assert(s.indexOf('await warmTextureList(renderer,[color,detail]')<s.indexOf('staged.set(name'));assert(s.includes('for(const texture of owned)texture.dispose()'));});

test('beach visual pass is connected to the built world and real browser capture',()=>{
 const world=read('world.ts'),sand=read('beach.ts');
 const browser=fs.readFileSync(new URL('../../scripts/activity-browser-smoke.mjs',import.meta.url),'utf8');
 assert(world.includes('beachStats.setQuality(q)')&&world.includes('beachStats.update(x,z)'));
 assert(sand.includes('planBeachDetails(terrain.beaches,terrain'));
 assert(sand.includes('maxExtraDraws:3'));
 assert(browser.includes("screenshot('belle-isle-beach-waterline')"));
 assert(browser.includes("name: 'Belle Isle Beach'"));
});

test('loading UI paints before the expensive game bundle and error remains retryable',()=>{
 const entry=read('entry.ts');
 const html=fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8');
 assert(html.includes('src="/src/belle/entry.ts"'));
 assert(entry.includes("import('./main.ts')")&&entry.includes("requestAnimationFrame("));
 assert(entry.includes('location.reload()')&&entry.includes('document.hidden'));
 const css=read('startup.css');
 assert.doesNotMatch(css,/\bstroke-dashoffset\s*:|\.island-trace(?:-sweep)?\s*\{[^}]*\bfilter\s*:/);
 const ui=read('startup.ts');assert(ui.includes('lastShutter')&&ui.includes('lastProgress'));
 assert(ui.includes('setTimeout(finish,260)'));
});

test('Jetson bridge warmup submits the selected elevated full-quality views before gameplay and restores spawn',()=>{
 const main=read('main.ts');
 const prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 const aerial=prepare.slice(prepare.indexOf('if(aerialCrossing&&appleMetal&&!SUNSET_REFERENCE){'),prepare.indexOf('if(primeGameplay&&aaDevice.coarsePointer'));
 assert.match(aerial,/new T\.PerspectiveCamera\(fp\?72:63,camera\.aspect,\.08,22000\)/);
 assert.match(aerial,/for\(const offset of \[-28,0,14,32,190,250\]\)/);
 assert.match(aerial,/world\.sky\.preview\(false\);\s*try\{[\s\S]*?world\.sky\.tick\(0,false,reduced\);/);
 assert.match(aerial,/world\.update\(clock,stationX,stationZ,flightView,false,false\);[\s\S]*?await warmRideShadows\(renderer,scene,rider,stationX,stationZ,flightView,true,forceFlightRoot\);[\s\S]*?stations\.push/);
 assert.match(aerial,/finally\{\s*world\.sky\.preview\(!SUNSET_REFERENCE\);\s*world\.sky\.tick\(0,false,reduced\);[\s\S]*?await prepareView\(x,y,z,headingY,true,false\);/);
 assert.doesNotMatch(aerial,/core\.(?:reset|advance)|\.sim\.|setQuality\(|setBudget\(|setPixelRatio\(/);
 assert.match(main,/if\(!active&&!signal\?\.aborted\)await prepareRideShadows\(model,core\.current\.x,core\.current\.z,\{aerialCrossing:hover\?\.vehicle==='jetson',forceFlightRoot:verticalFlightPreview\(window\.location\.search\)&&\(hover\?\.vehicle==='jetson'\|\|hover\?\.vehicle==='hoverbike'\)\}\)/);
 assert.match(main,/world:world\.stats,jetsonBridgeWarmup,batchIndirectUpdates/);
});

test('bridge warmup prepares the same nearby berth models and authored rider before the first visible draw',()=>{
 const main=read('main.ts'),world=read('world.ts'),host=read('zHost.mjs'),actor=read('autonomousUnicyclist.ts');
 assert(main.indexOf('await world.preloadUnicyclist()')<main.indexOf('await sceneWarmup.prepare();'));
 assert.match(main,/for\(const \[sx,sz\] of \[\[223,406\],\[399,708\],\[472,871\],\[483,879\]\]\)/);
 assert.match(main,/await world\.prepareNearbyBerths\(x,z,view\);\s*world\.update\(clock,x,z,view,false,false\)/);
 assert.match(world,/await warmObjectTextures\(renderer,root\);\s*await warmLandmarkPrograms\(renderer,root,view,scene\)/);
 assert(host.indexOf('await prepare(group,view)')<host.indexOf('scene.add(group)'));
 assert.match(host,/Math\.hypot\(x-q\.loc\.center\[0\],z-q\.loc\.center\[1\]\)<265/);
 assert.match(actor,/if\(this\.loadTask\)return this\.loadTask/);
 assert.match(main,/warmRideShadows\(renderer,scene,authoredUnicyclistWarmRoot,483,879,view,false,true\)/);
});

test('automatic recovery is bounded until a replacement renderer presents a real frame',()=>{
 const main=read('main.ts'),guard=read('graphicsGuard.ts');
 assert.match(guard,/!creationFailed&&!sessionStorage\.getItem\(pendingKey\)/);
 assert.match(guard,/webglcontextcreationerror',\(\)=>lost\(true\)/);
 assert.match(guard,/if\(failed\|\|gl\.isContextLost\(\)\)return;\s*try\{sessionStorage\.removeItem\(pendingKey\)\}/);
 assert.match(main,/if\(!prepared&&!graphicsGuard\.check\(gameGl\)\)return;\s*if\(!prepared\)\{graphicsGuard\.presented\(gameGl\)/);
});

test('authored Flight V2 preparation is opt-in and the original ride preparation default is retained',()=>{
 const main=read('main.ts');
 assert.match(main, /import \{verticalFlightPreview\} from '\.\/verticalFlightController\.ts';/);
 assert.match(main, /\{warmCrossing=false,primeGameplay=false,aerialCrossing=false,forceFlightRoot=false\}=\{\}/);
 assert.match(main, /forceFlightRoot:verticalFlightPreview\(window\.location\.search\)&&\(hover\?\.vehicle==='jetson'\|\|hover\?\.vehicle==='hoverbike'\)/);
});
