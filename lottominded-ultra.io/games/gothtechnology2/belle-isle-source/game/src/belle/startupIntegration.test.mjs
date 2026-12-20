import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {TabletHighCrossing,bridgeGameplayWarmupPlan,stageBridgeWarmupRider,stageBridgeWarmupCarriedCamera,stageBridgeWarmupActor} from './bridgeGameplayWarmupPlan.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';
import {vehicleShaderPreparationError,vehicleFailure} from './vehicleReadiness.ts';
import {prepareDisplayedWaterFrame,registerDisplayedWater} from './displayedWater.ts';
import {ScenePreparationQueue} from './worldPerformancePolicy.ts';
import {ScenePreparationOwners} from './scenePreparationOwners.ts';
import * as T from 'three';
import {Group,Vector3} from 'three';
const read=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8');
test('combined game retains co-op and production canal infrastructure',()=>{const main=read('main.ts'),world=read('world.ts'),terrain=read('terrain.ts'),runner=read('../../run-tests.mjs');assert(main.includes('new CoopSession('));assert(main.includes('coop.render(renderer,world,clock)'));assert(world.includes('addSmallBridgesStaged(scene,terrain.smallBridges.plan)'));assert(terrain.includes('this.smallBridges.blocked'));for(const name of ['smallBridges.test.ts','mappedCrossings.test.ts','smallBridgeDrive.test','coop/coop.test.mjs','coop/simulation.test.mjs'])assert(runner.includes(name),name);});
test('reflection prime runs before shader preparation and initial-gameplay protection is explicit',()=>{const main=read('main.ts');assert(main.indexOf('world.sky.prepareReflections(')<main.indexOf('await sceneWarmup.prepare();'));assert(main.includes("startupMetrics.begin('coop')"));assert(main.includes("startupMetrics.begin('solo')"));assert(main.includes('world.sky.protectStartup()'));assert(main.includes('world.sky.observeFrame(elapsed*1000'));});

test('OneWheel prepares the current High bridge only after an iPad quality change',async()=>{
 const main=read('main.ts'),calls=[],hero={root:{}},renderer={domElement:new EventTarget()};
 const graphics={value:'automatic'},world={quality:{requested:'automatic'},setQuality(value){this.quality.requested=value;}};
 const handler=main.slice(main.indexOf('const tabletHighCrossing='),main.indexOf('world.setQuality(graphics.value);if(world.quality.ultraActive)'));
 const wrapper=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('async function prepareRideViews'));
 const run=(appleTablet,SUNSET_REFERENCE=false)=>{
  const context={TabletHighCrossing,preparationEpoch,hero,renderer,graphics,world,appleTablet,SUNSET_REFERENCE,
   frameBudget:{reset(){}},saveGraphics(){},prepareUltraSelection(){},
   async prepareRideViews(root,x,z,options){calls.push([!!options.warmCrossing,!!options.primeGameplay]);}};
  const source=stripTypeScriptTypes(handler+wrapper,{mode:'strip'});
  return new Function(...Object.keys(context),source+'\nreturn prepareRideShadows;')(...Object.values(context));
 };
 const prepare=run(true);
 const select=value=>{graphics.value=value;graphics.onchange();};
 const start=()=>prepare(hero.root,0,0,{primeGameplay:true});
 await prepare(hero.root,0,0,{warmCrossing:true});
 select('high');await start();
 select('high');await start();
 select('automatic');select('high');await start();
 select('ultra');await start();
 assert.deepEqual(calls.splice(0),[[true,false],[true,true],[false,true],[true,true],[false,true]]);
 select('high');
 for(const next of [run(false),run(true,true)])await next(hero.root,0,0,{primeGameplay:true});
 const high=run(true);
 await high(hero.root,0,0,{warmCrossing:true});
 await high(hero.root,0,0,{primeGameplay:true});
 assert.deepEqual(calls,[[false,true],[false,true],[true,false],[false,true]]);
});

test('failed or superseded High preparation cannot cover the next start',async()=>{
 const plan=new TabletHighCrossing(),epoch=new AbortController().signal;
 await assert.rejects(plan.prepare(epoch,async()=>{throw Error('GPU timeout');}),/GPU timeout/);
 await assert.rejects(plan.prepare(epoch,async crossing=>{
  assert.equal(crossing,true);
  plan.invalidate();
 }),/Graphics changed/);
 await plan.prepare(epoch,async crossing=>assert.equal(crossing,true));
});

test('a lost or restored iPad GPU cannot reuse an old bridge pass',async()=>{
 const plan=new TabletHighCrossing(),renderer={domElement:new EventTarget()};
 const first=preparationEpoch(renderer);
 await plan.prepare(first,async crossing=>assert.equal(crossing,true));
 await assert.rejects(plan.prepare(first,async crossing=>{
  assert.equal(crossing,false);
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
  renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
 }),/context lost/);
 await assert.rejects(plan.prepare(first,async()=>assert.fail('draw on lost context')),/context lost/);
 await plan.prepare(preparationEpoch(renderer),async crossing=>assert.equal(crossing,true));
});

test('the Metal OneWheel launch warms the selected gameplay scene on touch devices before releasing controls',()=>{
 const main=read('main.ts');
 const prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(prepare,/const prepareView=async\(x:number,y:number,z:number,heading:number,selectDrawPools=primeGameplay,fullLaunchDraw=false,stageBoatClub=false\)=>/);
 assert.match(prepare,/if\(selectDrawPools\)\{[\s\S]*?world\.update\(clock,x,z,view,false,false\);[\s\S]*?if\(touchLanding\|\|\(primeGameplay&&appleMetal&&fullLaunchDraw\)\)restoreUnicyclist=stageBridgeUnicyclist\(scene,x,z,heading\);\s*\}\s*await warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot,softwareStartup,desktopMetal\)/);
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

test('mapped late-bridge preparation is bounded, uses gameplay lighting and restores spawn before input',()=>{
 const a=[94.62,161.41],b=[433.59,773.67],plan=bridgeGameplayWarmupPlan(a,b,[0,0],26);
 assert.equal(plan.length,4);
 const expected=[[349,630],[394,712],[399,721],[438,791]];
 for(const [i,station] of plan.entries()){
  assert(Math.hypot(station.x-expected[i][0],station.z-expected[i][1])<2,'mapped station '+i);
  assert.equal(station.heading,Math.atan2(b[0]-a[0],b[1]-a[1]));
 }
 assert.throws(()=>bridgeGameplayWarmupPlan(a,a,[0,0],26),/Invalid bridge/);
 const far=bridgeGameplayWarmupPlan(a,b,[10000,-10000],26);
 const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
 for(const station of far)assert(Math.abs((station.x-a[0])*dz/length-(station.z-a[1])*dx/length)<=6.500001);
 const main=read('main.ts'),prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(prepare,/if\(primeGameplay\|\|aerialCrossing\)prepareDisplayedWaterFrame\(scene,view,clock\);\s*world\.update\(clock,x,z,view,false,false\);/);
 assert.match(prepare,/if\(primeGameplay&&appleMetal\)\{[\s\S]+?for\(const station of bridgeGameplayWarmupPlan\(data\.bridge\.a,data\.bridge\.b,\[x,z\],data\.bridge\.width\)\)\{\s*await prepareView\(station\.x,terrain\.height\(station\.x,station\.z\),station\.z,station\.heading,true,true\);/);
 assert(prepare.indexOf('bridgeGameplayWarmupPlan(data.bridge.a,data.bridge.b,[x,z],data.bridge.width)')<prepare.lastIndexOf('await prepareView(x,y,z,headingY,primeGameplay||warmApproach,primeGameplay&&appleMetal)'));
 assert.match(prepare,/const releasePreparation=scenePreparationOwners\.acquire\(\);/);
 assert.match(prepare,/finally\{releasePreparation\(\);\}/);
});

test('native bridge warmup awaits the real berth publication before selecting the original light topology',()=>{
 const main=read('main.ts'),world=read('world.ts'),host=read('zHost.mjs');
 const view=main.slice(main.indexOf('const prepareView=async'),main.indexOf('const warmApproach='));
 assert.match(view,/if\(primeGameplay&&appleMetal\)await \(await import\('\.\/zHost\.mjs'\)\)\.prepareBridgeDocks\(scene,x,z,view\);\s*else await world\.prepareNearbyBerths\(x,z,view\);\s*await world\.prepareDetroitArt\(x,z,view\);\s*\}\s*await world\.prepareScene\(async\(\)=>\{/);
 assert.match(view,/if\(primeGameplay\|\|aerialCrossing\)prepareDisplayedWaterFrame\(scene,view,clock\);\s*world\.update\(clock,x,z,view,false,false\);[\s\S]*?await warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot,softwareStartup,desktopMetal\)/);
 assert.match(world,/const docks=\(await import\('\.\/zHost\.mjs'\)\)\.dockWorld\(scene,data,\(root,view\)=>gpuPreparation\.run/);
 assert.match(host,/const dockPreparations=new WeakMap\(\)/);
 assert.match(host,/const prepare=dockPreparations\.get\(scene\);\s*if\(!prepare\)throw Error\('Bridge berth preparation has no registered world'\);\s*await prepare\(x,z,view\)/);
 assert.match(host,/dockPreparations\.set\(scene,async\(x,z,view\)=>\{[\s\S]*?\}\);\s*update\.prepareNear=\(x,z,view\)=>prepareBridgeDocks\(scene,x,z,view\);\s*return update;/);
 assert.match(host,/Math\.hypot\(x-q\.loc\.center\[0\],z-q\.loc\.center\[1\]\)<265/);
 assert.match(host,/if\(q\.loading\)return q\.loading/);
 assert.match(host,/dock=installBerths\(group,q\.loc,map,\(x,z\)=>getDisplayedWater\(scene\)\?\.height\(x,z\)\|\|0\);\s*await prepare\(group,view\);\s*group\.visible=!!q\.near;scene\.add\(group\)/);
 assert.match(host,/if\(!nearSlot\(q,x,z\)\)/);
 assert.match(host,/Promise\.all\(slots\.filter\(q=>nearSlot\(q,x,z\)\)\.map\(q=>loadSlot\(q,view\)\)\)/);
 const plan=bridgeGameplayWarmupPlan([94.62,161.41],[433.59,773.67],[0,0],26);
 const isNear=p=>Math.hypot(p.x-657.085,p.z-737.947)<265;
 assert(!isNear(plan[0]));assert(isNear(plan[1]));assert(isNear(plan[2]));
});

test('the native gameplay bridge view stages the real render root and restores it without changing child pose or simulation',()=>{
 const root=new Group(),child=new Group();root.add(child);
 root.position.set(3,2,4);root.rotation.set(.03,.6,-.07);child.position.set(.5,1,.25);
 root.updateMatrixWorld(true);
 const position=root.position.toArray(),quaternion=root.quaternion.toArray(),matrix=root.matrixWorld.toArray(),childMatrix=child.matrixWorld.toArray(),childLocal=child.position.toArray();
 const restore=stageBridgeWarmupRider(root,394,12,712,.51);
 assert.deepEqual(root.position.toArray(),[394,12,712]);
 assert.deepEqual(root.getWorldPosition(new Vector3()).toArray(),[394,12,712]);
 assert.deepEqual(child.position.toArray(),childLocal);
 assert.notDeepEqual(child.matrixWorld.toArray(),childMatrix);
 restore();
 assert.deepEqual(root.position.toArray(),position);
 assert.deepEqual(root.quaternion.toArray(),quaternion);
 assert.deepEqual(root.matrixWorld.toArray(),matrix);
 assert.deepEqual(child.matrixWorld.toArray(),childMatrix);
 const main=read('main.ts'),view=main.slice(main.indexOf('const prepareView=async'),main.indexOf('const warmApproach='));
 assert.match(view,/const restoreRider=touchLanding\|\|touchBerth\|\|\(primeGameplay&&appleMetal&&fullLaunchDraw\)\|\|stageBoatClub\?stageBridgeWarmupRider\(rider,x,y,z,heading\):undefined;\s*let restoreCarried:\(\(\)=>void\)\|undefined;\s*try\{[\s\S]*?await warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot,softwareStartup,desktopMetal\);\s*\}finally\{try\{restoreUnicyclist\?\.\(\);\}finally\{try\{restoreCarried\?\.\(\);\}finally\{try\{restoreRider\?\.\(\);\}finally\{if\(stageBoatClub\)rider\.visible=riderVisible;\}\}\}\}/);
 assert.doesNotMatch(view,/core\.(?:reset|advance)\(/);
});

test('the real carried camera follows the staged gameplay hand and restores its independent scene transform and visibility',()=>{
 const root=new Group(),actor=new Group(),hand=new Group(),carried=new Group(),mesh=new Group();
 root.add(actor);actor.add(hand);hand.name='RightHand';hand.position.set(.32,1.25,.24);actor.rotation.y=.17;
 carried.add(mesh);mesh.position.set(.02,.03,.04);carried.position.set(9,7,3);carried.rotation.set(.12,.5,-.2);carried.scale.setScalar(.72);carried.visible=false;
 root.updateMatrixWorld(true);carried.updateMatrixWorld(true);
 const pos=carried.position.toArray(),quat=carried.quaternion.toArray(),matrix=carried.matrixWorld.toArray(),childMatrix=mesh.matrixWorld.toArray(),scale=carried.scale.toArray();
 const restoreRider=stageBridgeWarmupRider(root,394,12,712,.51);
 const expected=hand.getWorldPosition(new Vector3());expected.y-=.08;
 const restoreCamera=stageBridgeWarmupCarriedCamera(carried,actor);
 assert(restoreCamera);assert.deepEqual(carried.position.toArray(),expected.toArray());
 assert(Math.abs(carried.quaternion.dot(actor.getWorldQuaternion(carried.quaternion.clone())))>1-1e-12);
 assert.equal(carried.visible,true);assert.deepEqual(carried.scale.toArray(),scale);assert.equal(carried.children[0],mesh);
 restoreCamera();restoreRider();
 assert.deepEqual(carried.position.toArray(),pos);assert.deepEqual(carried.quaternion.toArray(),quat);
 assert.deepEqual(carried.matrixWorld.toArray(),matrix);assert.deepEqual(mesh.matrixWorld.toArray(),childMatrix);assert.equal(carried.visible,false);
 assert.equal(stageBridgeWarmupCarriedCamera(new Group(),actor),undefined);
 assert.equal(stageBridgeWarmupCarriedCamera(carried,new Group()),undefined);
 const main=read('main.ts'),view=main.slice(main.indexOf('const prepareView=async'),main.indexOf('const warmApproach='));
 assert(view.indexOf('stageBridgeWarmupRider(rider,x,y,z,heading)')<view.indexOf('stageBridgeWarmupCarriedCamera(photo.carried,hero.rider)'));
 assert(view.indexOf('stageBridgeWarmupCarriedCamera(photo.carried,hero.rider)')<view.indexOf('await warmRideShadows(renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot,softwareStartup,desktopMetal)'));
 assert.match(view,/if\(restoreRider&&rider===hero\.root&&photo&&!photo\.active\)restoreCarried=stageBridgeWarmupCarriedCamera\(photo\.carried,hero\.rider\)/);
});

test('existing native bridge views prepare the original deferred unicyclist and restore all render state',()=>{
 const group=new Group(),wheel=new Group(),hoodie=new Group(),fallback=new Group(),bone=new Group();
 group.add(wheel,hoodie,fallback);hoodie.add(bone);bone.position.set(.03,.7,.09);
 group.position.set(22,1,18);group.rotation.set(.04,.6,.02);group.visible=false;wheel.visible=false;hoodie.visible=false;fallback.visible=true;group.updateMatrixWorld(true);
 const parts=[group,wheel,hoodie,fallback,bone],snapshot=()=>parts.map(p=>({position:p.position.toArray(),quaternion:p.quaternion.toArray(),matrix:p.matrixWorld.toArray(),visible:p.visible,parent:p.parent}));
 const before=snapshot(),restore=stageBridgeWarmupActor(group,[wheel,hoodie],fallback,398,8,716,.51);
 assert.deepEqual(group.position.toArray(),[398,8,716]);
 assert.equal(group.visible,true);assert.equal(wheel.visible,true);assert.equal(hoodie.visible,true);assert.equal(fallback.visible,false);
 assert.deepEqual(bone.position.toArray(),before[4].position);assert.equal(bone.parent,hoodie);
 restore();assert.deepEqual(snapshot(),before);
 const main=read('main.ts'),source=read('autonomousUnicyclist.ts');
 const view=main.slice(main.indexOf('const prepareView=async'),main.indexOf('const warmApproach='));
 assert(view.indexOf('world.update(clock,x,z,view,false,false)')<view.indexOf('stageBridgeUnicyclist(scene,x,z,heading)'));
 assert(view.indexOf('stageBridgeUnicyclist(scene,x,z,heading)')<view.indexOf('await warmRideShadows(renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot,softwareStartup,desktopMetal)'));
 assert(main.includes("appleMetal&&!choice.water&&choice.vehicle==='onewheel'?preloadBridgeUnicyclist(scene):undefined"));
 assert(main.indexOf('await bridgeUnicyclist;')<main.indexOf('await prepareRideShadows(hero.root,pose.x,pose.z,{primeGameplay:true})'));
 assert(source.includes('if(this.preparation)return this.preparation;'));
 assert(source.includes('this.wheel.visible=false;this.rider.root.visible=false;'));
 assert(source.includes('this.explorer.diagnostics.started||!this.isLoaded'));
 assert(source.includes('const near=distance<180,mid=distance<540;'));
 assert(source.includes('this.group.add(this.wheel,this.rider.root)'));
});

test('Jetson holds paused Metal title through asset load and nested warmup, releasing before mount or retry',async()=>{
 const main=read('main.ts'),start=main.indexOf('const jetsonStart='),end=main.indexOf('startup.leave(()=>',start);
 assert(start>0&&end>start);
 const source=stripTypeScriptTypes('async function prepare(){'+main.slice(start,end)+'}finally{}}',{mode:'strip'});
 const run=new Function('ScenePreparationOwners','options',`
  return (async()=>{
   const {appleMetal=true,appleTablet=false,softwareStartup=false,active=false,vr,vehicle='jetson',paused=true,failure,otherOwner}=options;
   const transitions=[],stages=[];
   const scenePreparationOwners=new ScenePreparationOwners(value=>transitions.push(value));
   const other=otherOwner?scenePreparationOwners.acquire():undefined;
   const startup={pausedSceneRevision:paused?0:undefined,preparing(value){stages.push(['preparing',value]);}};
   const choice={vehicle},deferRiver=true,scene={},renderer={},camera={},core={};
   const stage=async name=>{await Promise.resolve();stages.push([name,scenePreparationOwners.busy]);if(failure===name)throw Error(name);};
   const isCadillacVariant=()=>false,status=()=>{},setWheelProfile=()=>{};
   const ensureRiverOptics=()=>stage('river'),photo={prepareCarriedCamera:()=>stage('camera')};
   const hover={selectVehicle:()=>stage('model'),async prepare(selected,forRide){
    if(selected!==scene||!forRide)throw Error('wrong model warmup');
    const release=scenePreparationOwners.acquire();
    try{await stage('warmup');}finally{release();}
    await stage('handoff');
   }};
   ${source}
   let error;
   try{await prepare();}catch(e){error=e.message;}
   const busy=scenePreparationOwners.busy;other?.();
   return {stages,busy,transitions,error};
  })();
 `);
 const checkpoints=['river','camera','model','warmup','handoff'];
 for(const failure of [undefined,...checkpoints])for(const otherOwner of [false,true]){
  const actual=await run(ScenePreparationOwners,{failure,otherOwner});
  const rows=checkpoints.slice(0,failure?checkpoints.indexOf(failure)+1:undefined);
  assert.deepEqual(actual,{stages:[['preparing',true],...rows.map(name=>[name,true])],busy:otherOwner,transitions:[true,false],error:failure});
 }
 const tablet=await run(ScenePreparationOwners,{appleMetal:false,appleTablet:true});
 assert.deepEqual(tablet,{stages:[['preparing',true],...checkpoints.map(name=>[name,true])],busy:false,transitions:[true,false],error:undefined});
 for(const options of [{appleMetal:false},{softwareStartup:true},{active:true},{vr:{active:true}},{vehicle:'hoverbike'},{vehicle:'corleo'},{paused:false}]){
  const {stages,busy,error}=await run(ScenePreparationOwners,options);
  assert.equal(error,undefined);assert.equal(busy,false);
  assert.deepEqual(stages,[['preparing',options.paused===false],...checkpoints.map(name=>[name,name==='warmup'])]);
 }
});

test('vehicle preparation preserves GPU failure types, cancellation and original causes',()=>{
 for(const [message,code,name] of [
  ['Graphics warmup GPU completion timed out','GPU_FENCE_TIMEOUT','GpuDriverTimeoutException'],
  ['WebGL context lost during GPU preparation','GPU_CONTEXT_LOST','GpuReadinessException'],
  ['WebGL context lost during GPU preparation while uploading scene textures','GPU_CONTEXT_LOST','GpuReadinessException'],
  ['WebGL context lost during GPU preparation while submitting island shader batch 1/1 without shadows','GPU_CONTEXT_LOST','GpuReadinessException'],
  ['Graphics context lost before warmup submission','GPU_CONTEXT_LOST','GpuReadinessException'],
  ['Frame GPU fence failed.','GPU_FENCE_FAILED','GpuReadinessException'],
  ['Frame GPU fence unavailable.','GPU_FENCE_FAILED','GpuReadinessException'],
  ['Frame GPU fence unavailable after failure.','GPU_FENCE_FAILED','GpuReadinessException'],
  ['Unexpected mounting error','MOUNT_FAILED','VehicleMountException']
 ]){
  const cause=Error(message),classified=vehicleShaderPreparationError(cause);
  assert.deepEqual(vehicleFailure(classified),{code,name,message});
  assert.equal(classified.cause,cause);
  assert.equal(vehicleShaderPreparationError(classified),classified);
 }
 const aborted=new DOMException('cancelled','AbortError');
 assert.equal(vehicleShaderPreparationError(aborted),aborted);
});

// Execute the real flight and return paths. Only the renderer and world are fixtures.
for(const desktopMetal of [true,false])for(const cameraMode of ['fpp','tpp'])test('Jetson awaits each Metal view and exactly one spawn fence in '+cameraMode+(desktopMetal?' on desktop':' on touch'),async()=>{
 const main=read('main.ts');
 const source=stripTypeScriptTypes(main.slice(main.indexOf('async function prepareRideViews'),main.indexOf('const headlamp=new VehicleHeadlamp')),{mode:'strip'});
 const owners=new ScenePreparationOwners(()=>{}),model=new Group(),draws=[],updates=[],lights=[];
 const scene=new T.Scene(),water=registerDisplayedWater(scene,{water:[]});
 water.adaptive=true;
 // The title camera prepared this very same clock tick before the launch lock.
 water.prepare(3,-400,-600,3,false,true,90);
 const failure=Error('Graphics warmup GPU completion timed out');
 let failAt=0,returnFence,queuedView;
 const context={T,camera:{aspect:1.6},startup:{choice:{camera:cameraMode}},scenePreparationOwners:owners,
  renderer:{},scene,prepareDisplayedWaterFrame,appleMetal:true,desktopMetal,appleTablet:false,softwareStartup:false,SUNSET_REFERENCE:false,
  reduced:cameraMode==='tpp',graphics:{value:'high'},gameGl:{isContextLost:()=>false},clock:3,
  data:{spawn:{x:0,z:0}},core:{current:{y:1,headingY:.51}},terrain:{height:()=>1},status(){},
  cadillac:null,world:{sky:{preview(value){lights.push(value);},tick(){}},
   async prepareNearbyBerths(){},async prepareDetroitArt(){},prepareScene:work=>work(),
   update(time,x,z,view){
    assert.equal(time,3);
    const eye=view.position,frame=water.forView(time,eye.x,eye.z,time,false,true,eye.y);
    assert.equal(frame.time,3);
    assert.deepEqual([frame.centreX,frame.centreZ],[Math.round(eye.x/2)*2,Math.round(eye.z/2)*2]);
    assert.equal(frame.scale,.64+.36*T.MathUtils.smoothstep(eye.y,5,40));
    updates.push([x,z]);
   }},
  queueLaunchPrelink(view,cold=false){
   assert(owners.busy);assert.equal(cold,false);assert.equal(queuedView,undefined);
   assert.deepEqual(updates.at(-1),[421,628]);queuedView=view;
  },
  async warmRideShadows(renderer,scene,rider,x,z,view,full,force,software,desktop){
   assert(owners.busy);assert.equal(rider,model);assert.equal(force,true);
   assert.equal(software,false);assert.equal(desktop,desktopMetal);
   assert.equal(queuedView,desktopMetal&&full&&x===421&&z===628?view:undefined);
   queuedView=undefined;
   draws.push([x,z,view.fov,full]);
   if(draws.length===failAt)throw failure;
   if(!full&&returnFence){returnFence.entered.resolve();await returnFence.done.promise;}
  }};
 const prepare=new Function(...Object.keys(context),'let jetsonBridgeWarmup;\n'+source+'\nreturn prepareRideViews;')(...Object.values(context));
 const launch=()=>prepare(model,0,0,{aerialCrossing:true,forceFlightRoot:true});
 for(failAt of [2,3,7]){
  await assert.rejects(launch(),error=>error===failure);
  assert.equal(owners.busy,false);
  assert.equal(draws.length,Math.min(failAt+1,7));
  assert.deepEqual(draws.at(-1),[0,0,60,false]);
  assert.deepEqual(lights,[false,true]);
  draws.length=updates.length=lights.length=0;
 }
 failAt=0;returnFence={entered:deferred(),done:deferred()};
 const pending=launch();await returnFence.entered.promise;
 assert(owners.busy);returnFence.done.resolve();await pending;
 assert.equal(owners.busy,false);assert.deepEqual(lights,[false,true]);
 assert.equal(draws.length,7);assert.deepEqual(updates,draws.map(([x,z])=>[x,z]));
 assert.deepEqual(draws.at(-1),[0,0,60,false]);
 const length=Math.hypot(421,628);
 assert.deepEqual(draws.slice(0,6).map(([x,z,fov,full])=>{
  assert(full);assert.equal(fov,cameraMode==='fpp'?72:63);
  return Math.round(Math.hypot(x,z)-length);
 }),[-28,0,14,32,190,250]);
});

test('Jetson bridge warmup submits the selected elevated full-quality views before gameplay and restores spawn',()=>{
 const main=read('main.ts');
 const prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 const aerial=prepare.slice(prepare.indexOf('if(aerialCrossing&&appleMetal&&!SUNSET_REFERENCE){'),prepare.indexOf('if(primeGameplay&&aaDevice.coarsePointer'));
 assert.match(aerial,/new T\.PerspectiveCamera\(fp\?72:63,camera\.aspect,\.08,22000\)/);
 assert.match(aerial,/for\(const offset of \[-28,0,14,32,190,250\]\)/);
 assert.match(aerial,/world\.sky\.preview\(false\);\s*try\{[\s\S]*?world\.sky\.tick\(0,false,reduced\);/);
 assert.match(aerial,/world\.update\(clock,stationX,stationZ,flightView,false,false\);[\s\S]*?await warmRideShadows\(renderer,scene,rider,stationX,stationZ,flightView,true,forceFlightRoot,softwareStartup,desktopMetal\);[\s\S]*?stations\.push/);
 assert.match(aerial,/finally\{\s*world\.sky\.preview\(!SUNSET_REFERENCE\);\s*world\.sky\.tick\(0,false,reduced\);[\s\S]*?await prepareView\(x,y,z,headingY,true,false\);/);
 assert.doesNotMatch(aerial,/core\.(?:reset|advance)|\.sim\.|setQuality\(|setBudget\(|setPixelRatio\(/);
 assert.match(main,/if\(!active&&!signal\?\.aborted\)await prepareRideShadows\(model,core\.current\.x,core\.current\.z,\{aerialCrossing:hover\?\.vehicle==='jetson',forceFlightRoot:verticalFlightPreview\(window\.location\.search\)&&\(hover\?\.vehicle==='jetson'\|\|hover\?\.vehicle==='hoverbike'\)\}\)/);
 assert.match(main,/world:world\.stats,jetsonBridgeWarmup,batchIndirectUpdates/);
});

test('bridge warmup prepares the same nearby berth models and authored rider before the first visible draw',()=>{
 const main=read('main.ts'),world=read('world.ts'),host=read('zHost.mjs'),actor=read('autonomousUnicyclist.ts');
 assert(main.indexOf('await world.preloadUnicyclist()')<main.indexOf('await sceneWarmup.prepare();'));
 assert.match(main,/const stations=\[\[223,406\],\[399,708\],\[472,871\],\[483,879\]\];\s*if\(ipad&&appleTouchGpu&&graphics.value==='high'\)stations.push\(\[505,912\]\);\s*for\(const \[sx,sz\] of stations\)/);
 assert.match(main,/await world\.prepareNearbyBerths\(x,z,view\);\s*await world\.prepareDetroitArt\(x,z,view\);\s*\}\s*await world\.prepareScene\(async\(\)=>\{/);
 assert.match(main,/if\(primeGameplay\|\|aerialCrossing\)prepareDisplayedWaterFrame\(scene,view,clock\);\s*world\.update\(clock,x,z,view,false,false\)/);
 assert.match(world,/await warmObjectTextures\(renderer,root\);\s*await warmLandmarkPrograms\(renderer,root,view,scene\)/);
 assert(host.indexOf('await prepare(group,view)')<host.indexOf('scene.add(group)'));
 assert.match(host,/Math\.hypot\(x-q\.loc\.center\[0\],z-q\.loc\.center\[1\]\)<265/);
 assert.match(actor,/if\(this\.preparation\)return this\.preparation/);
 assert.match(main,/const authoredRoot=authoredUnicyclistWarmRoot;\s*await world\.prepareScene\(async\(\)=>\{\s*const restore=stageBridgeUnicyclist\(scene,483,879,heading\);\s*try\{await warmRideShadows\(renderer,scene,authoredRoot,483,879,view,false,true,false,desktopMetal\);\}\s*finally\{restore\?\.\(\);\}/);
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

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function preparationViewFixture({quality="high",car=false,appleMetal=true,boatClubWarmup,warmCrossing=false,ipad=false,appleTouchGpu=false,softwareStartup=false,active=false,primeMetalStation=false,primeGameplay=true}={}){
 const main=read('main.ts');
 let source=main.slice(main.indexOf('const prepareView=async'),main.indexOf('const warmApproach='));
 // Execute the production closure. Only its dynamic module import is replaced
 // by an injected berth dependency; camera/staging/queue/finally code is intact.
 const hostImport="import('./zHost.mjs')";
 assert.equal(source.split(hostImport).length-1,1);
 source=stripTypeScriptTypes(source.replace(hostImport,'Promise.resolve(berthHost)'),{mode:'strip'});
 const scene=new T.Scene(),rider=new Group(),actor=new Group(),hand=new Group(),carried=new Group();
 rider.position.set(3,2,4);rider.rotation.set(.03,.6,-.07);rider.visible=false;
 hand.name='RightHand';hand.position.set(.32,1.25,.24);actor.add(hand);rider.add(actor);
 carried.add(new Group());carried.position.set(9,7,3);carried.rotation.set(.12,.5,-.2);carried.visible=false;
 const unicyclist=new Group(),wheel=new Group(),hoodie=new Group(),fallback=new Group(),aircraft=new Group(),plumage=new T.Mesh();
 aircraft.visible=false;
 unicyclist.add(wheel,hoodie,fallback);unicyclist.position.set(22,1,18);unicyclist.visible=false;wheel.visible=false;hoodie.visible=false;
 scene.add(rider,carried,unicyclist,aircraft);scene.updateMatrixWorld(true);
 const objects=[rider,actor,hand,carried,unicyclist,wheel,hoodie,fallback,aircraft];
 const snapshot=()=>objects.map(object=>({position:object.position.toArray(),quaternion:object.quaternion.toArray(),matrix:object.matrixWorld.toArray(),visible:object.visible,parent:object.parent}));
 const original=snapshot(),events=[],queue=new ScenePreparationQueue(),enteredWarmup=deferred();
 let owner=null,warmup=async()=>{};
 const owned=(name,work)=>queue.run(async()=>{
  assert.equal(owner,null,'GPU preparation owners cannot overlap');owner=name;events.push(name+':start');
  try{return await work();}finally{events.push(name+':end');owner=null;}
 });
 const prerequisite=name=>async()=>{
  assert.notEqual(owner,'view','A view cannot await another job on its own lane');
  events.push(name+':request');await owned(name,async()=>{});
 };
 const view=new T.PerspectiveCamera(60,1,.08,22000),renderer={shadowMap:{enabled:true}};
 const world={prepareNearbyBerths:prerequisite('berths'),prepareDetroitArt:prerequisite('detroit'),prepareScene:work=>owned('view',work),
  update(_clock,_x,_z,camera,running,allowDeferred){assert.equal(owner,'view');assert.equal(camera,view);assert.equal(running,false);assert.equal(allowDeferred,false);events.push('world');},
  async preloadUnicyclist(){assert.equal(owner,'view');events.push('hoodie');return unicyclist;}};
 const context={T,view,renderer,scene,rider,hero:{root:car?new Group():rider,rider:actor},photo:{carried,active:false},world,
  primeGameplay,aerialCrossing:false,appleMetal,desktopMetal:appleMetal&&!ipad,warmCrossing,ipad,appleTouchGpu,active,primeMetalStation,forceFlightRoot:false,softwareStartup,startup:{choice:{camera:'tpp'}},clock:7,
  boatClubWarmup,trafficDraws:undefined,stagedJetson:undefined,berthHost:{prepareBridgeDocks:(_scene,...args)=>{assert.equal(_scene,scene);return world.prepareNearbyBerths(...args);}},
  stageBridgeWarmupRider,stageBridgeWarmupCarriedCamera,
  stageBridgeUnicyclist:(_scene,x,z,heading)=>{assert.equal(owner,'view');events.push('stage-unicyclist');return stageBridgeWarmupActor(unicyclist,[wheel,hoodie],fallback,x+5,8,z+5,heading);},
  prepareDisplayedWaterFrame:()=>{assert.equal(owner,'view');events.push('water');},
  sceneWarmup:{primeIsland(){assert.equal(owner,'view');events.push('prime');}},
  async preloadBridgePatrol(){assert.equal(owner,'view');events.push('patrol');return aircraft;},
  async preloadBridgeCadillac(){assert.equal(owner,'view');events.push('cadillac');},
  bridgeTrafficDraws:()=>[],bridgeChryslerExteriors:()=>[],graphics:{value:quality},desktopPatrolReturnPending:false,
  bridgePatrolPrograms(s){assert.equal(owner,'view');assert.equal(s,scene);events.push('road-patrol');return [actor];},
  async warmTrafficPrograms(){assert.equal(owner,'view');events.push('traffic-programs');},
  queuePatrolDraw(camera,root){assert.equal(owner,'view');assert.equal(camera,view);assert.equal(root,aircraft);events.push('queue-patrol');},
  async prepareCoveredLaunchPrograms(r,s,root,camera){assert.equal(owner,'view');assert.equal(r,renderer);assert.equal(s,scene);assert.equal(root,rider);assert.equal(camera,view);events.push('covered-software');},
  waterfowlWarmupBody(s){assert.equal(owner,'view');assert.equal(s,scene);events.push('waterfowl');return plumage;},
  async warmRideShadows(...args){
   assert.equal(owner,'view');assert.equal(args[0],renderer);assert.equal(args[1],scene);assert.equal(args[2],rider);assert.equal(args[5],view);
   events.push('warmup');enteredWarmup.resolve(args);await warmup(args);events.push('fence-complete');
  }};
 const prepare=new Function(...Object.keys(context),source+'\nreturn prepareView;')(...Object.values(context));
 return {prepare,owned,events,enteredWarmup,rider,carried,unicyclist,view,setWarmup:fn=>warmup=fn,assertRestored:()=>assert.deepEqual(snapshot(),original)};
}

test('actual prepareView awaits prerequisites before staging and owns the lane through fence completion and restoration',async()=>{
 const f=preparationViewFixture(),previous=deferred(),previousStarted=deferred(),fence=deferred();
 f.setWarmup(()=>fence.promise);
 const preceding=f.owned('previous',async()=>{previousStarted.resolve();await previous.promise;f.assertRestored();});
 await previousStarted.promise;
 const view=f.prepare(394,12,712,.51,true,true);
 await Promise.resolve();f.assertRestored();assert(!f.events.includes('view:start'));
 previous.resolve();await preceding;
 const args=await f.enteredWarmup.promise;
 assert.deepEqual(f.rider.position.toArray(),[394,12,712]);assert.equal(f.carried.visible,true);assert.equal(f.unicyclist.visible,true);
 assert.deepEqual(args.slice(6),[true,false,false,true]);
 assert(f.events.indexOf('berths:end')<f.events.indexOf('detroit:start'));
 assert(f.events.indexOf('detroit:end')<f.events.indexOf('view:start'));
 assert(f.events.indexOf('view:start')<f.events.indexOf('water'));assert(f.events.indexOf('water')<f.events.indexOf('world'));
 const decoded=deferred();let uploaded=false;
 const lateUpload=decoded.promise.then(()=>f.owned('late-upload',async()=>{f.assertRestored();uploaded=true;}));
 decoded.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(uploaded,false,'A decode resolving during the fence cannot start GPU work');
 fence.resolve();await view;await lateUpload;
 assert.equal(uploaded,true);f.assertRestored();
 assert(f.events.indexOf('fence-complete')<f.events.indexOf('view:end'));
 assert(f.events.indexOf('view:end')<f.events.indexOf('late-upload:start'));
});

test('actual prepareView restores every staged root and releases its lane after warmup rejection',async()=>{
 const f=preparationViewFixture(),fence=deferred(),failure=Error('Actual warmup failed');
 f.setWarmup(()=>fence.promise);
 const view=f.prepare(394,12,712,.51,true,true),rejected=assert.rejects(view,error=>error===failure);
 await f.enteredWarmup.promise;
 let nextRan=false;
 const next=f.owned('after-failure',async()=>{f.assertRestored();nextRan=true;});
 fence.reject(failure);await rejected;await next;
 assert.equal(nextRan,true);f.assertRestored();
 assert(!f.events.includes('fence-complete'));
 assert(f.events.indexOf('view:end')<f.events.indexOf('after-failure:start'));
});

test('iPad car warms the covered five-light view under the GPU lock and restores the rig on failure',async()=>{
 const f=preparationViewFixture({appleMetal:false,primeGameplay:false,ipad:true,appleTouchGpu:true,car:true});
 const fence=deferred();
 f.setWarmup(()=>fence.promise);
 const pending=f.prepare(399,12,708,.51,true,false,true);
 const args=await f.enteredWarmup.promise;
 assert.deepEqual(f.rider.position.toArray(),[399,12,708]);assert.equal(f.rider.visible,true);
 assert.equal(f.carried.visible,false);assert.deepEqual(args.slice(6),[false,false,false,false]);
 assert(f.events.indexOf('berths:end')<f.events.indexOf('view:start'));
 assert(f.events.indexOf('world')<f.events.indexOf('warmup'));
 assert(!f.events.includes('traffic-programs'));assert(!f.events.includes('covered-software'));
 fence.reject(Error('lost context'));await assert.rejects(pending,/lost context/);f.assertRestored();
});

test('Direct3D boat-club staging is inside the same lane and retains the original partial-view/traffic preparation',async()=>{
 const f=preparationViewFixture({appleMetal:false,boatClubWarmup:{x:472,z:871}}),previous=deferred(),started=deferred(),fence=deferred();
 f.setWarmup(()=>fence.promise);
 const preceding=f.owned('previous',async()=>{started.resolve();await previous.promise;f.assertRestored();});
 await started.promise;
 const view=f.prepare(472,10,871,.51,true,false,true);
 await Promise.resolve();f.assertRestored();
 previous.resolve();await preceding;
 const args=await f.enteredWarmup.promise;
 assert.deepEqual(f.rider.position.toArray(),[472,10,871]);assert.equal(f.rider.visible,true);assert.equal(f.carried.visible,true);
 assert.deepEqual(args.slice(6),[false,false,false,false]);
 assert(f.events.indexOf('world')<f.events.indexOf('prime'));
 for(const name of ['patrol','cadillac','hoodie'])assert(f.events.indexOf(name)<f.events.indexOf('traffic-programs'));
 assert(f.events.indexOf('traffic-programs')<f.events.indexOf('warmup'));assert(!f.events.includes('stage-unicyclist'));
 fence.resolve();await view;f.assertRestored();
});

test('iPad crossing prepares the actual rider and shared plumage in the existing five-light view',()=>{
 const main=read('main.ts'),view=main.slice(main.indexOf('const prepareView=async'),main.indexOf('const warmApproach='));
 const select=view.indexOf('const touchBerth=warmCrossing&&ipad&&appleTouchGpu&&fullLaunchDraw&&rider===hero.root&&x===399&&z===708;');
 assert(view.includes('const touchLanding=warmCrossing&&ipad&&appleTouchGpu&&fullLaunchDraw&&rider===hero.root&&x===505&&z===912;'));
 const dock=view.indexOf('await world.prepareNearbyBerths(x,z,view)');
 const update=view.indexOf('world.update(clock,x,z,view,false,false)');
 const compile=view.indexOf('if(touchBerth||(primeMetalStation&&fullLaunchDraw))await warmTrafficPrograms(renderer,[waterfowlWarmupBody(scene)],view,scene)');
 const submit=view.indexOf('await warmRideShadows(renderer,scene,rider');
 assert(select>=0&&select<dock&&dock<update&&update<compile&&compile<submit);
 assert.equal(view.split('waterfowlWarmupBody(scene)').length,2);
 assert(view.slice(submit).includes('restoreRider?.()'));
 assert(read('waterfowl.ts').includes('warmupBodies.set(scene,birds[0].body)'));
});

test('native Metal station preparation retains patrol coverage and full draws without the longer software preflight',()=>{
 const main=read('main.ts'),start=main.indexOf('const warmApproach=warmCrossing&&appleMetal;');
 const end=main.indexOf('const {y,headingY}=core.current;',start);
 assert(start>0&&end>start);
 const approach=main.slice(start,end);
 const prime=approach.indexOf('primeMetalStation=needsBridgePreflight(fraction);');
 const draw=approach.indexOf('await prepareView(stationX,terrain.height(stationX,stationZ),stationZ,heading,true,fullScreen);');
 const release=approach.indexOf('primeMetalStation=false;',draw);
 assert(prime>=0&&prime<draw&&draw<release);
 const view=main.slice(main.indexOf('const prepareView=async'),start);
 const preflight=view.indexOf('if(softwareLaunch)await prepareCoveredLaunchPrograms(renderer,scene,rider,view);');
 assert(preflight>0&&preflight<view.indexOf('await warmRideShadows(renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot,softwareStartup,desktopMetal)'));
 assert.equal(view.split('prepareCoveredLaunchPrograms(').length,2);
 assert.doesNotMatch(view,/if\(softwareLaunch\|\|primeMetalStation\)/);
 assert.match(view,/if\(primeMetalStation\|\|\(warmCrossing&&ipad&&appleTouchGpu&&\(\(x===223&&z===406\)\|\|touchBerth\)\)\)\{\s*const aircraft=await preloadBridgePatrol\(scene,clock\);\s*if\(aircraft\)await warmTrafficPrograms\(renderer,bridgeTrafficDraws\(aircraft\),view,scene\);\s*if\(primeMetalStation\)stagedJetson=aircraft;/);
 assert.match(view,/if\(stagedJetson&&\(primeMetalStation\|\|\(boatClubWarmup&&!fullLaunchDraw\)\)\)queuePatrolDraw\(view,stagedJetson\);/);
 assert.equal(main.split('primeMetalStation=needsBridgePreflight').length,2);
});

for(const fullLaunchDraw of [false,true])test(`actual native Metal station retains patrol preparation and ${fullLaunchDraw?'full':'partial'} draw under one owner without software preflight`,async()=>{
 const f=preparationViewFixture({warmCrossing:true,primeMetalStation:true}),fence=deferred();
 f.setWarmup(()=>fence.promise);
 const preparation=f.prepare(209.8698,4,369.5784,.51,true,fullLaunchDraw);
 const args=await f.enteredWarmup.promise;
 assert.deepEqual(args.slice(6),[fullLaunchDraw,false,false,true]);
 for(const name of ['patrol','traffic-programs','queue-patrol']){
  assert(f.events.indexOf('view:start')<f.events.indexOf(name),name+' requires the acquired GPU owner');
  assert(f.events.indexOf(name)<f.events.indexOf('warmup'),name+' precedes the original warmup gate');
 }
 assert.equal(f.events.includes('waterfowl'),fullLaunchDraw);
 assert(!f.events.includes('covered-software'),'native Metal cannot enter a helper with fresh per-batch GPU deadlines');
 assert(!f.events.includes('view:end'),'the owner remains held while the original fence is pending');
 fence.resolve();await preparation;f.assertRestored();
 assert(f.events.indexOf('fence-complete')<f.events.indexOf('view:end'));
});

test('actual software launch retains its covered preparation within the GPU owner',async()=>{
 const f=preparationViewFixture({appleMetal:false,primeGameplay:false,warmCrossing:true,softwareStartup:true});
 await f.prepare(209.8698,4,369.5784,.51,false,false);
 assert(f.events.indexOf('berths:end')<f.events.indexOf('detroit:start'));
 assert(f.events.indexOf('detroit:end')<f.events.indexOf('view:start'));
 assert(f.events.indexOf('world')<f.events.indexOf('covered-software'));
 assert(f.events.indexOf('covered-software')<f.events.indexOf('warmup'));
 assert(f.events.indexOf('fence-complete')<f.events.indexOf('view:end'));
 assert.deepEqual((await f.enteredWarmup.promise).slice(6),[false,false,true,false]);
 f.assertRestored();
});

for(const [x,z,landing] of [[399,708,false],[505,912,true]])test(`actual iPad ${landing?'landing':'berth'} view retains staging and coverage inside the GPU owner`,async()=>{
 const f=preparationViewFixture({appleMetal:false,primeGameplay:false,warmCrossing:true,ipad:true,appleTouchGpu:true}),fence=deferred();
 f.setWarmup(()=>fence.promise);
 const preparation=f.prepare(x,12,z,.51,true,true);
 await f.enteredWarmup.promise;
 assert.deepEqual(f.rider.position.toArray(),[x,12,z]);assert.equal(f.carried.visible,true);
 assert.equal(f.events.includes('stage-unicyclist'),landing);
 assert.equal(f.events.includes('waterfowl'),!landing);
 assert.equal(f.events.includes('patrol'),!landing);
 assert(!f.events.includes('covered-software'));
 assert(f.events.indexOf('detroit:end')<f.events.indexOf('view:start'));
 fence.resolve();await preparation;f.assertRestored();
});

for(const quality of ['automatic','smooth','high','ultra'])test('iPad '+quality+' title fences spawn once after all MacArthur Bridge views',async()=>{
 const main=read('main.ts');
 const start=main.indexOf('const warmApproach=warmCrossing');
 const body=main.slice(start,main.lastIndexOf('}',main.indexOf('finally{releasePreparation();}',start)));
 const f=preparationViewFixture({quality,appleMetal:false,primeGameplay:false,warmCrossing:true,ipad:true,appleTouchGpu:true});
 let lost=false;
 const gameGl={isContextLost:()=>lost},renderer={domElement:new EventTarget(),getContext:()=>gameGl};
 const draws=[],lights=[],fence=deferred(),entered=deferred();
 const context={appleTablet:true,appleMetal:false,appleTouchGpu:true,ipad:true,warmCrossing:true,primeGameplay:false,
  aerialCrossing:false,SUNSET_REFERENCE:false,softwareStartup:false,aaDevice:{coarsePointer:true},boatClubWarmup:undefined,
  renderer,preparationEpoch,assertPreparationEpoch,gameGl,graphics:{value:quality},
  hero:{root:f.rider},rider:f.rider,cadillac:null,view:f.view,authoredUnicyclistWarmRoot:undefined,
  data:{bridge:{a:[0,0],b:[500,900]}},core:{current:{y:1,headingY:.51}},terrain:{height:()=>1},
  x:0,z:0,reduced:false,queueLaunchPrelink(){},world:{sky:{preview(value){lights.push(value);},tick(){}}},prepareView:f.prepare};
 const run=new Function(...Object.keys(context),stripTypeScriptTypes('async function prepare(){'+body+'}',{mode:'strip'})+';return prepare;')(...Object.values(context));
 f.setWarmup(async ([,,,x,z,,full])=>{
  draws.push([x,z,full]);
  if(!full){entered.resolve();await fence.promise;}
 });
 const stations=[[223,406,true],[399,708,true],[472,871,true],[483,879,true]];
 if(quality==='high')stations.push([505,912,true]);
 const expected=[...stations,[0,0,false]];
 let resolved=false;
 const pending=run().then(()=>{resolved=true;});
 await entered.promise;assert.equal(resolved,false);assert.deepEqual(draws,expected);
 fence.resolve();await pending;
 assert.deepEqual(draws,expected);assert.deepEqual(lights,[false,true]);f.assertRestored();
 const timeout=Error('Graphics warmup GPU completion timed out');
 f.setWarmup(async ([,,,,,,full])=>{if(!full)throw timeout;});
 await assert.rejects(run(),error=>error===timeout);
 f.setWarmup(async ([,,,,,,full])=>{if(full)return;
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
  renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
 });
 await assert.rejects(run(),/context lost/);f.assertRestored();
 let covered=0;
 f.setWarmup(async ([,,,,,,full])=>{assert(full);lost=++covered===stations.length;});
 await assert.rejects(run(),/context lost/);assert.equal(covered,stations.length);f.assertRestored();
});

test('iPad High prepares patrol programs on return from berth after the model loads',async()=>{
 for(const quality of ['high','smooth']){
  const f=preparationViewFixture({quality,appleMetal:false,primeGameplay:false,warmCrossing:true,ipad:true,appleTouchGpu:true});
  await f.prepare(223,12,406,.51,true,true);
  assert(!f.events.includes('road-patrol'));
  for(const [x,z,full] of [[399,708,true],[0,0,false]]){
   const start=f.events.length;
   await f.prepare(x,12,z,.51,true,full);
   const steps=f.events.slice(start);
   if(quality==='high'){
    const selection=steps.indexOf('road-patrol'),compile=steps.indexOf('traffic-programs',selection);
    assert(selection>steps.indexOf('world')&&compile>selection&&compile<steps.indexOf('warmup'));
   }else assert(!steps.includes('road-patrol'));
   f.assertRestored();
  }
 }
});

test('native desktop High prepares the live road patrol at the covered berth and launch return',async()=>{
 for(const options of [
  {quality:'high',appleMetal:true,warmCrossing:true,primeGameplay:false},
  {quality:'smooth',appleMetal:true,warmCrossing:true,primeGameplay:false},
  {quality:'ultra',appleMetal:true,warmCrossing:true,primeGameplay:false},
  {quality:'automatic',appleMetal:true,warmCrossing:true,primeGameplay:false},
  {quality:'high',appleMetal:false,warmCrossing:true,primeGameplay:false},
  {quality:'high',appleMetal:true,warmCrossing:false,primeGameplay:false},
  {quality:'high',appleMetal:true,warmCrossing:true,primeGameplay:false,softwareStartup:true},
  {quality:'high',appleMetal:true,warmCrossing:true,primeGameplay:false,active:true},
  {quality:'high',appleMetal:true,warmCrossing:true,primeGameplay:false,car:true}
 ]){
  const f=preparationViewFixture(options);
  const expected=options.quality==='high'&&options.appleMetal&&options.warmCrossing&&!options.softwareStartup&&!options.active&&!options.car;
  // The Metal approach includes partial views before the berth, then the
  // welcome camera is restored twice. Only the first restore changes lights.
  for(const [x,z,full,patrolView] of [
   [210,370,false,false],[251,443,false,false],[264,468,false,false],[6,10,false,false],
   [223,406,true,false],[399,708,true,true],[472,871,true,false],[483,879,true,false],
   [0,0,false,true],[0,0,false,false]
  ]){
   const start=f.events.length;
   await f.prepare(x,12,z,.51,true,full);
   const steps=f.events.slice(start);
   if(expected&&patrolView){
    const select=steps.indexOf('road-patrol'),compile=steps.indexOf('traffic-programs',select);
    assert(select>steps.indexOf('world')&&compile>select&&compile<steps.indexOf('warmup'));
    assert.equal(steps.filter(e=>e==='road-patrol').length,1);
   }else assert(!steps.includes('road-patrol'));
   assert.equal(steps.filter(e=>e==='warmup').length,1);
   assert(steps.indexOf('fence-complete')<steps.indexOf('view:end'));
   f.assertRestored();
  }
  assert.equal(f.events.filter(e=>e==='road-patrol').length,expected?2:0);
  assert.equal(f.events.filter(e=>e==='traffic-programs').length,expected?2:0);
 }
});
