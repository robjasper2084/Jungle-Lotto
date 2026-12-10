import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8');
test('combined game retains co-op and production canal infrastructure',()=>{const main=read('main.ts'),world=read('world.ts'),terrain=read('terrain.ts'),runner=read('../../run-tests.mjs');assert(main.includes('new CoopSession('));assert(main.includes('coop.render(renderer,world,clock)'));assert(world.includes('addSmallBridgesStaged(scene,terrain.smallBridges.plan)'));assert(terrain.includes('this.smallBridges.blocked'));for(const name of ['smallBridges.test.ts','mappedCrossings.test.ts','smallBridgeDrive.test','coop/coop.test.mjs','coop/simulation.test.mjs'])assert(runner.includes(name),name);});
test('reflection prime runs before shader preparation and initial-gameplay protection is explicit',()=>{const main=read('main.ts');assert(main.indexOf('world.sky.prepareReflections(')<main.indexOf('await sceneWarmup.prepare();'));assert(main.includes("startupMetrics.begin('coop')"));assert(main.includes("startupMetrics.begin('solo')"));assert(main.includes('world.sky.protectStartup()'));assert(main.includes('world.sky.observeFrame(elapsed*1000'));});

test('the Metal OneWheel launch warms the selected gameplay scene on touch devices before releasing controls',()=>{
 const main=read('main.ts');
 const prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(prepare,/const prepareView=async\(x:number,y:number,z:number,heading:number,selectDrawPools=primeGameplay,fullLaunchDraw=false\)=>/);
 assert.match(prepare,/if\(selectDrawPools\)\{[\s\S]*?world\.update\(clock,x,z,view,false,false\);\s*\}\s*await warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw\)/);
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

test('Live Earth aerial warmup applies the actual calendar before full-quality draw pool preparation and restores preview',()=>{
 const main=read('main.ts');
 const prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 const aerial=prepare.slice(prepare.indexOf('if(aerialCrossing&&appleMetal){'),prepare.indexOf('if(primeGameplay&&appleMetal&&aaDevice.coarsePointer){'));
 assert.match(aerial,/world\.sky\.preview\(false\);\s*try\{[\s\S]*?world\.sky\.tick\(0,false,reduced\);[\s\S]*?withRideWarmupPose\(rider,\{x:stationX,y:stationY,z:stationZ,heading:launchHeading\},async\(\)=>\{\s*world\.update\(clock,stationX,stationZ,flightView,false,false\);\s*await warmRideShadows\(renderer,scene,rider,stationX,stationZ,flightView,true,true\);/);
 assert.match(aerial,/finally\{\s*world\.sky\.preview\(true\);\s*world\.sky\.tick\(0,false,reduced\);\s*await prepareView\(x,y,z,headingY,true,false\);/);
});

test('native Metal active hover mount uses the collision-qualified pose and verifies real color/depth draws before boarding',()=>{
 const main=read('main.ts'),hover=read('hover.ts');
 assert.match(main,/await sceneWarmup\.prepare\(model,signal\);if\(signal\?\.aborted\)return;if\(!active\)[\s\S]*?else if\(mountPose&&appleMetal\)await prepareActiveHoverDraw\(model,mountPose,signal\)/);
 assert.match(main,/await withRideWarmupPose\(model,pose,\(\)=>warmRideShadows\(renderer,scene,model,pose.x,pose.z,view,false,true\)\)/);
 assert.match(hover,/const p=signal&&this\.mountAbort\?\.signal===signal\?this\.spawnNear\(this\.hooks\.pose\(\)\):undefined/);
 assert.match(hover,/await this\.prepare\(scene,true,preparation\.signal\);[\s\S]*?this\.riding=true/);
});

test('Jetson startup waits for committed vehicle readiness before settings and disarms startup observation before flight',()=>{
 const main=read('main.ts'),hover=read('hover.ts'),evidence=read('../../scripts/live-earth-evidence.mjs');
 assert.match(main,/scenePreparing\|\|hover\?\.mountPreparing[\s\S]*?event\.stopImmediatePropagation\(\)/);
 // Keep the original measurement boundary and the existing GPU preparation lock.
 assert.match(main,/if\(scenePreparing\|\|\(document\.hidden&&!vr\?\.active\)\)/);
 assert.match(main,/const sceneWarmup=new SceneWarmup\(renderer,scene,camera,value=>\{scenePreparing=value;resetFrameClock=true;if\(value\)clear\(\);\}\)/);
 assert.match(main,/async function prepareActiveHoverDraw[\s\S]*?scenePreparing=true;resetFrameClock=true;clear\(\)/);
 assert.match(hover,/catch\(error\)\{throw vehicleShaderPreparationError\(error\);\}/);
 assert.match(hover,/this\.hud\.hidden=false;this\.hooks\.entered\(\);[\s\S]*?this\.mountState\('ready','mounted'\)/);
 assert.match(hover,/new CustomEvent\('VehicleReady'/);
 assert.match(hover,/this\.mountState\('blocked','mount-commit'/);
 assert.match(evidence,/if\(vehicle==='jetson'\)\{[\s\S]*?data-mount-state'\),'ready'[\s\S]*?await expect\(hud\)\.toBeVisible\(\);\s*\}\s*await openSettings\(p\)/);
 assert(evidence.indexOf('window.__liveEarthMountTrace?.stop()')<evidence.indexOf('const start=performance.now();let keyError'));
 assert.match(evidence,/\?profile=1&liveEarth=1&gds-capture=1/);
 assert.match(evidence,/page\.waitForTimeout\(90000\)/);
 assert.match(evidence,/p95<=50&&stats\.over250ms===0/);
});

test('preparation defers the latest control until both locks clear without replaying stale clicks',async()=>{
 const {createPreparationControlQueue}=await import('./preparationControlQueue.ts');
 let scene=true,mount=true;const callbacks=[],delivered=[];
 const queue=createPreparationControlQueue(()=>scene||mount,run=>callbacks.push(run),value=>delivered.push(value));
 queue.request('tools');queue.request('guide');assert.equal(callbacks.length,1);
 callbacks.shift()();assert.deepEqual(delivered,[]);assert.equal(callbacks.length,1);
 scene=false;callbacks.shift()();assert.deepEqual(delivered,[]);assert.equal(callbacks.length,1);
 mount=false;callbacks.shift()();assert.deepEqual(delivered,['guide']);assert.equal(callbacks.length,0);
 scene=true;queue.request('settings');queue.cancel();scene=false;callbacks.shift()();
 assert.deepEqual(delivered,['guide']);assert.equal(callbacks.length,0);
 const main=read('main.ts');
 assert.match(main,/createPreparationControlQueue<HTMLButtonElement>/);
 assert.match(main,/\(\)=>scenePreparing\|\|!!hover\?\.mountPreparing/);
 assert.match(main,/if\(button\)\{preparationControls\.request\(button\);event\.preventDefault\(\);event\.stopImmediatePropagation\(\);\}/);
 const deferred=main.slice(main.indexOf('const preparationControls='),main.indexOf("window.addEventListener('pagehide',()=>preparationControls.cancel())"));
 assert.match(deferred,/if\(!button\.isConnected\|\|button\.disabled\)return/);
 assert.match(deferred,/case 'tools-toggle':hud\?\.openMenu\(\)/);
 assert.match(deferred,/case 'map-open':hud\?\.closeMenu\(\);openRideDialog\('guide'\)/);
 assert.match(deferred,/case 'settings-open':hud\?\.closeMenu\(\);openRideDialog\('settings'\)/);
 assert.match(deferred,/case 'pause':toggleRidePause\(\)/);
 assert.doesNotMatch(deferred,/\.click\(|dispatchEvent\(|new MouseEvent/);
 assert.match(read('mobileHud.ts'),/toggle\.onclick=openMenu/);
 assert.match(read('mobileHud.ts'),/return \{clear,held,openMenu,closeMenu,/);
});

test('opted-in station prefetch survives title preview without applying live weather to it',()=>{
 const sky=read('islandSky.ts');
 assert.match(sky,/const liveAvailable=\(\)=>liveSelected&&!goldLight&&!sharedEnvironment\.active/);
 assert.match(sky,/if\(liveAvailable\(\)&&!document\.hidden\)liveWeather\.poll\(Date\.now\(\)\)/);
 assert(sky.indexOf('if(liveAvailable()&&!document.hidden)liveWeather.poll(Date.now())')<sky.indexOf('const uniforms='));
 assert.match(sky,/if\(weatherNow!==null\)liveWeather\.poll\(weatherNow\);\s*if\(!titlePreview&&weatherNow!==null\)\{[\s\S]*?getWorldWeather\(scene\)\?\.setLiveObservation/);
 assert.match(sky,/else if\(!weatherAvailable\|\|titlePreview\)\{if\(!weatherAvailable\)liveWeather\.cancel\(\);clearLiveCloud\(\);\}/);
 assert.match(sky,/else\{liveWeather\.cancel\(\);clearLiveCloud\(\);\}/);
});

test('native crossing prepares the same real berth before the existing view and preserves spotlight receipts',()=>{
 const main=read('main.ts'),host=read('zHost.mjs'),warm=read('rideShadowWarmup.ts'),evidence=read('../../scripts/live-earth-evidence.mjs');
 const crossing=main.slice(main.indexOf('if(warmApproach){'),main.indexOf('const {y,headingY}=core.current;'));
 assert.match(crossing,/berthHost\.ready\(\)[\s\S]*?for\(const \{fraction,fullScreen\} of stations\)\{[\s\S]*?await startupResource\(berthHost\.prepareBridgeDocks\(scene,stationX,stationZ\),3000,[\s\S]*?await prepareView\(stationX,terrain\.height\(stationX,stationZ\),stationZ,heading,true,fullScreen\)/);
 assert.match(host,/const dockPreparations=new WeakMap\(\)/);
 assert.match(host,/loadBerthSlot\(q,ready,\(\)=>\{[\s\S]*?installBerths\(group,q\.loc,map,[\s\S]*?if\(preparation\)group\.visible=false;[\s\S]*?scene\.add\(group\)/);
 assert.match(host,/slots\.filter\(q=>nearSlot\(q,x,z\)\)\.map\(q=>loadSlot\(q,true\)\)/);
 assert.match(host,/if\(q\.group\)\{q\.group\.visible=false/);
 assert.match(host,/if\(q\.group\)\{\s*q\.group\.visible=true;/);
 assert.match(warm,/recordSpotlights\('before-depth'\)[\s\S]*?recordSpotlights\('before-color-preparation'\)[\s\S]*?await prepareLaunchColorPrograms\([\s\S]*?recordSpotlights\('before-color-draw'\)[\s\S]*?recordSpotlights\('view-exit'\)/);
 assert.match(evidence,/phaseStartup\.spotlightPreparation\.push\(value\)/);
 assert.match(evidence,/spotlightPreparation\.push\(msg\.text\(\)\)/);
});

test('the original island loading stage owns real five-spotlight compilation and preserves the later strict draw',()=>{
 const main=read('main.ts'),host=read('zHost.mjs'),warm=read('sceneWarmup.ts'),ride=read('rideShadowWarmup.ts'),evidence=read('../../scripts/live-earth-evidence.mjs');
 const stage=main.indexOf('sceneWarmup.stageBridgeLighting(async()=>');
 assert(stage>main.indexOf('const sceneWarmup=new SceneWarmup')&&stage<main.indexOf('await sceneWarmup.prepare();'));
 assert.match(main,/if\(appleMetal&&renderer\.getContext\(\)\.getExtension\('KHR_parallel_shader_compile'\)\)/);
 assert.match(main,/stationX=a\[0\]\+\(b\[0\]-a\[0\]\)\*\.94,stationZ=a\[1\]\+\(b\[1\]-a\[1\]\)\*\.94/);
 assert.match(main,/stageBridgeLighting\(async\(\)=>\{[\s\S]*?startupResource\(host\.prepareBridgeDocks\(scene,stationX,stationZ\),3000/);
 assert.match(host,/return Promise\.all\(slots\.filter\(q=>nearSlot\(q,x,z\)\)\.map\(q=>loadSlot\(q,true\)\)\)/);
 assert.match(warm,/withPreparationVisibility\(hiddenGroups,\(\)=>renderer\.compile!\(root,camera,scene\)\)/);
 assert.match(warm,/for\(const entry of renderer\.info\.programs\)pending\.set\(entry\.program as WebGLProgram,entry\)/);
 assert.match(warm,/const started=performance\.now\(\),hardDeadline=started\+Math\.min\(90_000,2\*this\.timeoutMs\)/);
 assert.match(ride,/deadline=started\+3000/);
 assert.match(ride,/phase\('launch-render',\(\)=>renderer\.render\(scene,launchView\),true\)/);
 assert.match(ride,/gate\.pending\)throw new VehicleReadinessError\('GPU_FENCE_TIMEOUT'/);
 assert.match(evidence,/phaseStartup\.stagedBridgePreparation\.push\(value\)/);
 assert.match(evidence,/stagedBridgePreparation\.push\(msg\.text\(\)\)/);
});
