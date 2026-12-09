import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {flightRoutePreparationPlan} from './flightRoutePreparation.ts';
const read=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8');
test('combined game retains co-op and production canal infrastructure',()=>{const main=read('main.ts'),world=read('world.ts'),terrain=read('terrain.ts'),runner=read('../../run-tests.mjs');assert(main.includes('new CoopSession('));assert(main.includes('coop.render(renderer,world,clock)'));assert(world.includes('addSmallBridgesStaged(scene,terrain.smallBridges.plan)'));assert(terrain.includes('this.smallBridges.blocked'));for(const name of ['smallBridges.test.ts','mappedCrossings.test.ts','smallBridgeDrive.test','coop/coop.test.mjs','coop/simulation.test.mjs'])assert(runner.includes(name),name);});
test('reflection prime runs before shader preparation and initial-gameplay protection is explicit',()=>{const main=read('main.ts');const reflection=main.indexOf('await world.sky.prepareReflections('),shader=main.indexOf('await withPreparedAutonomousUnicyclist(scene,initialWarmupPose.x,initialWarmupPose.y,initialWarmupPose.z,initialWarmupPose.headingY,()=>sceneWarmup.prepare());');assert(reflection>=0&&shader>reflection,'await reflection priming before the actual island shader preparation');assert(main.includes("startupMetrics.begin('coop')"));assert(main.includes("startupMetrics.begin('solo')"));assert(main.includes('world.sky.protectStartup()'));assert(main.includes('world.sky.observeFrame(elapsed*1000'));});

test('the Metal OneWheel launch warms the selected gameplay scene on touch devices before releasing controls',()=>{
 const main=read('main.ts');
 const prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(prepare,/const prepareView=async\(x:number,y:number,z:number,heading:number,selectDrawPools=primeGameplay,fullLaunchDraw=false\)=>/);
 assert.match(prepare,/if\(selectDrawPools\)\{[\s\S]*?world\.update\(clock,x,z,view,false,false\);\s*\}\s*const draw=\(\)=>warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw\);\s*(?:\/\/[^\n]*\n\s*)*if\(warmCrossing\|\|primeGameplay\)await withPreparedAutonomousUnicyclist\(scene,x,y,z,heading,draw\);\s*else await draw\(\);/);
 const actor=read('autonomousUnicyclist.ts'),pose=read('autonomousUnicyclistWarmup.ts');
 assert.match(actor,/const actor=actorsByScene\.get\(scene\);\s*if\(actor\)await actor\.withPreparationView\(x,y,z,heading,prepare\);\s*else await prepare\(\);/);
 assert.match(actor,/async withPreparationView\([^{}]*\)\{\s*await this\.prepare\(\);[\s\S]*?if\(!this\.isLoaded\|\|this\.isDisposed\|\|!wheel\|\|!rider\)\{await prepare\(\);return;\}[\s\S]*?await withUnicyclistPreparationPose\(this\.group,this\.fallback,wheel,rider,[\s\S]*?,prepare\);/);
 assert.match(pose,/try\{[\s\S]*?await prepare\(\);\s*\}finally\{/);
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

test('selected native Metal and physical Apple GPU aircraft warm gameplay route before startup handoff',()=>{
 const main=read('main.ts'),hover=read('hover.ts'),dock=read('zHost.mjs'),shadow=read('rideShadowWarmup.ts');
 const launch=main.slice(main.indexOf('start.onclick=async()=>'),main.indexOf('let savedFirst=false'));
 assert.match(launch,/const flight=\(choice\.vehicle==='hoverbike'\|\|choice\.vehicle==='jetson'\)&&\(appleMetal\|\|appleTouchGpu\)/);
 assert.match(launch,/if\(flight\)world\.sky\.preview\(false\);\s*primeSelectedFlight=flight;\s*try\{await hover!\.prepare\(scene,true\);\}/);
 assert.match(launch,/catch\(error\)\{if\(flight\)world\.sky\.preview\(!SUNSET_REFERENCE\);throw error;\}\s*finally\{primeSelectedFlight=false;\}/);
 const route=main.slice(main.indexOf('async function prepareSelectedFlightRoute'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(route,/flightRoutePreparationPlan\(data\.bridge,pose\)/);
 assert.match(route,/await waitForRideModel\(Promise\.all\(stations\.map\(station=>prepareBridgeDocks\(scene,station\.x,station\.z\)\)\),20000,signal\)/);
 assert.match(route,/await warmObjectTextures\(renderer,scene,signal\)/);
 assert.match(route,/await hover!\.withStartupFlightView\(rider,view,station\.x,y,station\.z,station\.heading/);
 assert.match(route,/prepareDisplayedWaterFrame\(scene,view,clock\);[\s\S]*?world\.update\(clock,station\.x,station\.z,view,false,false\);/);
 assert.match(route,/try\{await warmRideShadows\(renderer,scene,rider,station\.x,station\.z,view,true,true\);\}/);
 assert.match(route,/view\.userData\.tabletFlightView=tabletFlight;scene\.userData\.tabletFlightView=tabletFlight/);
 assert.match(route,/webglcontextlost/);assert.match(route,/webglcontextrestored/);
 assert.match(route,/finally\{[\s\S]*?scenePreparing=wasPreparing;resetFrameClock=true;/);
 const view=hover.slice(hover.indexOf('async withStartupFlightView'),hover.indexOf('async mount(scene'));
 assert.match(view,/model!==this\.visualModel\|\|this\.riding/);
 assert.match(view,/finally\{\s*model\.position\.copy\(position\);model\.rotation\.copy\(rotation\);model\.visible=visible;model\.updateMatrixWorld\(true\);/);
 assert.doesNotMatch(view,/this\.sim\.(reset|step|advance)\(/);
 assert.match(dock,/if\(q\.loading\)return q\.loading/);
 assert.match(dock,/dockPreparations\.set\(scene,async\(x,z\)=>\{/);
 assert.match(shadow,/if\(requireCompletion&&\(gate\.completed!==1\|\|gl\.isContextLost\(\)\|\|performance\.now\(\)>deadline\)\)throw Error/);
});

test('flight route preparation targets the production stall clusters without duplicating a remote island load',()=>{
 const bridge={a:[0,0],b:[440,790]};
 const stations=flightRoutePreparationPlan(bridge,{x:0,z:0});
 assert.equal(stations.length,5);
 assert.deepEqual(stations.slice(1).map(s=>[s.x,s.z]),[[398.2663703470715,715.0722811412377],[440.4800711500331,791.256959171575],[438.0032641166871,884.9422550392809],[485.22451520209955,872.3949372291809]]);
 assert.ok(stations.every(s=>Number.isFinite(s.heading)&&s.clearance===1.4));
 assert.deepEqual(flightRoutePreparationPlan(bridge,{x:3500,z:0}),[]);
 assert.deepEqual(flightRoutePreparationPlan({a:[0,0],b:[0,0]},{x:0,z:0}),[]);
 assert.equal(flightRoutePreparationPlan(bridge,{x:485,z:875}).length,5);
});

test('native flight prepares registered existing maritime roots and completes the original full-screen fence at each selected view',()=>{
 const main=read('main.ts'),route=main.slice(main.indexOf('async function prepareSelectedFlightRoute'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(read('zHost.mjs'),/registerMaritimeRoot\(scene,group,'seabreacher-berths'\)/);
 assert.match(read('boatRide.ts'),/registerMaritimeRoot\(scene,value.group,kind==='offshore'\?'speedboat':'hydroplane'\)/);
 assert.match(read('coastGuard.ts'),/registerMaritimeRoot\(scene,root,'coast-guard'\)/);
 assert.match(read('boatClubScene.ts'),/registerMaritimeRoot\(scene,root,'boat-club'\)/);
 assert.match(route,/482\.8539504631966,z:878\.7352390953757/);
 assert.match(route,/world\.update\(clock,station.x,station.z,view,false,false\);[\s\S]*?const receipt=await warmMaritime\(view\);[\s\S]*?await warmRideShadows\(renderer,scene,rider,station.x,station.z,view,true,true\);[\s\S]*?gpuCompleted:true/);
 assert.match(main,/flightMaritimePreparation:flightMaritimePreparation.map/);
});

test('measured bridge and original patrol variants draw under gameplay lighting before launch',()=>{
 const main=read('main.ts');
 const prep=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(prep,/if\(primeGameplay&&\(appleMetal\|\|appleTouchGpu\)&&world\.quality\.effective!=='smooth'/);
 assert.match(prep,/x:224\.275709313592,z:405\.0949812205797/);
 assert.match(prep,/x:393\.8134252886268,z:711\.3201987409346/);
 assert.match(prep,/await prepareView\(station\.x,terrain\.height\(station\.x,station\.z\),station\.z,heading,true,true\)/);
 assert.match(prep,/if\(measuredGameplay\)\{[\s\S]*?withPreparedAutonomousUnicyclist\(scene,x,y,z,heading,\(\)=>\s*withPreparedAutonomousJetson\(scene,x,y,z,heading,\(\)=>\s*warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw,true\)\)\)/);
 const launch=main.slice(main.indexOf('start.onclick=async()=>'),main.indexOf('let savedFirst=false'));
 assert.match(launch,/else if\(choice\.vehicle==='onewheel'\)\{[\s\S]*?world\.sky\.preview\(false\);[\s\S]*?await prepareRideShadows\(hero\.root,pose\.x,pose\.z,\{primeGameplay:true\}\);[\s\S]*?startup\.leave\(/);
});
