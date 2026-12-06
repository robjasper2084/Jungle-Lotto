import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import ts from 'typescript';import * as T from 'three';
import {NATURE_VIEW_REFRESH_METRES} from './natureViewSelection.ts';
const read=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8');

function mainShadowRouting({appleMetal=true,coarsePointer=false,quality='high',waitFirst,failAt=0,initiallyPreparing=false}={}){
 const source=ts.createSourceFile('main.ts',read('main.ts'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS),nodes=[];
 const visit=node=>{nodes.push(node);ts.forEachChild(node,visit);};visit(source);
 const declaration=nodes.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='prepareRideShadows');
 const calls=nodes.filter(node=>ts.isCallExpression(node)&&ts.isIdentifier(node.expression));
 const bootstrap=calls.find(node=>node.expression.text==='prepareInitialGraphics'&&node.arguments[1]?.text==='startup-shadow-views');
 const rideCalls=calls.filter(node=>node.expression.text==='prepareRideShadows');
 const gameplay=rideCalls.find(node=>node.arguments[3]&&ts.isObjectLiteralExpression(node.arguments[3])&&node.arguments[3].properties.some(property=>property.name?.getText(source)==='primeGameplay'));
 const hover=rideCalls.find(node=>node.arguments.length===3);
 assert(declaration&&bootstrap&&gameplay&&hover,'actual main preparation declaration and call sites are present');
 const renderer={},scene=new T.Scene(),hero={root:new T.Group()},model=new T.Group(),camera=new T.PerspectiveCamera(60,1.5,.08,22000);
 const pose={x:20,y:2,z:-50,headingY:.3},core={current:pose},draws=[],updates=[],stages=[],reason=Error('native preparation failed');let weatherCalls=0,api;
 const dependencies={renderer,scene,hero,model,camera,pose,core,appleMetal,aaDevice:{coarsePointer},softwareStartup:false,
  startup:{choice:{camera:'tpp'}},graphics:{value:quality},data:{bridge:{a:[0,0],b:[0,1000]}},terrain:{height:()=>2},clock:17,NATURE_VIEW_REFRESH_METRES,initiallyPreparing,
  world:{update(...args){updates.push(args);}},captureStartupContext:()=>({generation:7}),
  graphicsPreparationTrace:{async run(name,generation,work){assert.equal(generation,7);stages.push(name);return await work();}},
  async prepareInitialGraphics(work,stage){assert.equal(stage,'startup-shadow-views');return await work();},
  weather:{async prepare(r,v){assert.equal(r,renderer);assert.equal(v,camera);weatherCalls++;}},
  async warmRideShadows(r,s,rider,x,z,view,fullLaunchDraw,signal,prepareStage,options){
   assert.equal(r,renderer);assert.equal(s,scene);assert.equal(signal,undefined);assert.equal(api.state().scenePreparing,true);
   draws.push({rider,x,z,position:view.position.toArray(),fov:view.fov,aspect:view.aspect,near:view.near,far:view.far,fullLaunchDraw,options});
   await prepareStage('native-draw',async()=>{if(draws.length===1&&waitFirst)await waitFirst;if(draws.length===failAt)throw reason;});
  }};
 const compiled=ts.transpileModule(`const {${Object.keys(dependencies).join(',')}}=deps;
 let scenePreparing=initiallyPreparing,resetFrameClock=false;
 ${declaration.getText(source)}
 return {bootstrap:()=>${bootstrap.getText(source)},gameplay:()=>${gameplay.getText(source)},hover:()=>${hover.getText(source)},state:()=>({scenePreparing,resetFrameClock})};`,
  {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 api=new Function('T','deps',compiled)(T,dependencies);
 return {...api,draws,updates,stages,reason,hero,model,weatherCalls:()=>weatherCalls};
}

test('actual initial main call routes bounded launch preparation through every bootstrap view and preserves camera/full-draw choices',async()=>{
 for(const appleMetal of [true,false]){
  let release;const waitFirst=new Promise(resolve=>{release=resolve;}),f=mainShadowRouting({appleMetal,waitFirst});
  const preparing=f.bootstrap();
  assert.equal(f.draws.length,1);assert.equal(f.weatherCalls(),0);assert.deepEqual(f.state(),{scenePreparing:true,resetFrameClock:false});
  release();await preparing;
  assert.equal(f.draws.length,appleMetal?9:1);assert.equal(f.updates.length,appleMetal?9:0);
  assert(f.draws.every(draw=>draw.rider===f.hero.root&&draw.options?.prepareLaunchResources===true));
  assert(f.draws.every(draw=>draw.fov===60&&draw.aspect===1.5&&draw.near===.08&&draw.far===22000));
  assert.deepEqual(f.draws.map(draw=>draw.fullLaunchDraw),appleMetal?[false,false,false,true,true,true,true,false,false]:[false]);
  if(appleMetal){
   assert.deepEqual(f.draws.slice(0,7).map(draw=>[draw.x,draw.z]),[[0,340],[0,460],[0,500],[0,800],[0,940],[0,1055],[0,1285]]);
   assert.deepEqual(f.draws[0].position,[0,5.1,335.2]);
  }
  assert.deepEqual([f.draws.at(-1).x,f.draws.at(-1).z],[20,-50]);
  assert.deepEqual(f.stages,f.draws.flatMap((_,i)=>['shadow-view-'+i,'shadow-view-'+i+'-native-draw']));
  assert.equal(f.weatherCalls(),1);assert.deepEqual(f.state(),{scenePreparing:false,resetFrameClock:true});
 }
});

test('actual OneWheel and hover main call sites keep ordinary preparation without launch resource batches',async()=>{
 const gameplay=mainShadowRouting({coarsePointer:true,quality:'smooth'});await gameplay.gameplay();
 assert.equal(gameplay.draws.length,8);assert.equal(gameplay.updates.length,8);
 assert(gameplay.draws.every(draw=>draw.rider===gameplay.hero.root&&!draw.options?.prepareLaunchResources));
 assert.deepEqual(gameplay.draws.map(draw=>draw.fullLaunchDraw),[false,false,false,false,false,false,false,true]);
 assert.equal(gameplay.weatherCalls(),0);assert.deepEqual(gameplay.state(),{scenePreparing:false,resetFrameClock:true});
 const hover=mainShadowRouting();await hover.hover();
 assert.equal(hover.draws.length,1);assert.equal(hover.draws[0].rider,hover.model);assert.equal(Boolean(hover.draws[0].options?.prepareLaunchResources),false);
 assert.equal(hover.draws[0].fullLaunchDraw,false);assert.equal(hover.updates.length,0);assert.equal(hover.weatherCalls(),0);
});

test('actual bootstrap routing stops at a rejected native preparation and restores its previous preparation owner',async()=>{
 for(const initiallyPreparing of [false,true]){
  const f=mainShadowRouting({failAt:5,initiallyPreparing});
  await assert.rejects(f.bootstrap(),error=>error===f.reason);
  assert.equal(f.draws.length,5);assert.equal(f.updates.length,5);assert.equal(f.weatherCalls(),0);
  assert(f.draws.every(draw=>draw.options?.prepareLaunchResources===true));
  assert.deepEqual(f.state(),{scenePreparing:initiallyPreparing,resetFrameClock:true});
 }
});
test('combined game retains co-op and production canal infrastructure',()=>{const main=read('main.ts'),world=read('world.ts'),terrain=read('terrain.ts'),runner=read('../../run-tests.mjs');assert(main.includes('new CoopSession('));assert(main.includes('coop.render(renderer,world,clock)'));assert(world.includes('addSmallBridgesStaged(scene,terrain.smallBridges.plan)'));assert(terrain.includes('this.smallBridges.blocked'));for(const name of ['smallBridges.test.ts','mappedCrossings.test.ts','smallBridgeDrive.test','coop/coop.test.mjs','coop/simulation.test.mjs'])assert(runner.includes(name),name);});
test('reflection prime runs before shader preparation and initial-gameplay protection is explicit',()=>{const main=read('main.ts');const reflections=main.indexOf('await prepareInitialGraphics(()=>world.sky.prepareReflections('),shaders=main.indexOf('await prepareInitialGraphics(()=>prepareSceneLighting(),');assert(reflections>=0&&shaders>reflections,'context-safe reflection preparation precedes context-safe shader preparation');assert(main.includes("startupMetrics.begin('coop')"));assert(main.includes("startupMetrics.begin('solo')"));assert(main.includes('world.sky.protectStartup()'));assert(main.includes('world.sky.observeFrame(elapsed*1000'));});

test('the Metal OneWheel launch warms the selected gameplay scene on touch devices before releasing controls',()=>{
 const main=read('main.ts');
 const prepare=main.slice(main.indexOf('async function prepareRideShadows'),main.indexOf('const headlamp=new VehicleHeadlamp'));
 assert.match(prepare,/const prepareView=async\(x:number,y:number,z:number,heading:number,selectDrawPools=primeGameplay,fullLaunchDraw=false\)=>/);
 assert.match(prepare,/if\(selectDrawPools\)\{[\s\S]*?world\.update\(clock,x,z,view,false,false\);\s*\}\s*await warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw,undefined,/);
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
