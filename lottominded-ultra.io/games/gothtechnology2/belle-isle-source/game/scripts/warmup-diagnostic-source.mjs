/** Diagnostic-copy authoring only. Never edits the source checkout or a hashed bundle. */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,readdir,realpath} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const gamePath='lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game';
const marker='warmup-diagnostic-source.json';
export const digest=content=>createHash('sha256').update(content).digest('hex');
const prefix='const warmupDiagnostic=(globalThis as any).__belleWarmupProbe;\n';

function once(source,original,replacement){
 const count=source.split(original).length-1;
 if(count!==1)throw Error(`Diagnostic source anchor must occur once (${count}): ${original}`);
 return source.replace(original,replacement);
}
function fresh(source){
 if(source.includes('__belleWarmupProbe')||source.includes('warmupDiagnostic'))throw Error('Source already contains diagnostic instrumentation');
 return source;
}

// The baseline has no receipt. Keep both versions fail-closed if their
// instrumentation points are missing, duplicated or mixed.
function observeOne(source,variants){
 const matches=variants.filter(([anchor])=>source.includes(anchor));
 if(matches.length!==1)throw Error('Expected one recognized diagnostic source anchor');
 return once(source,...matches[0]);
}

export function instrumentWarmup(source){
 source=fresh(source);
 const desktopMetal=source.includes('softwareStartup=false,desktopMetal=false){');
 const declaration='export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,forceAuthoredRoot=false,softwareStartup=false';
 const signature=declaration+(desktopMetal?',desktopMetal=false':'')+'){';
 source=once(source,signature,signature.replace('export async function warmRideShadows','async function warmRideShadowsObserved'));
 const depthViews=['camera','launchView??camera'].filter(view=>source.includes('renderer.render(scene,'+view+');'));
 if(depthViews.length!==1)throw Error('Unrecognized diagnostic depth preparation view');
 const depthView=depthViews[0];
 source=once(source,'renderer.render(scene,'+depthView+');','warmupDiagnostic.measure("depthPreparationRender",()=>renderer.render(scene,'+depthView+'),'+depthView+');');
 const colorCalls=['renderer.render(scene,launchView)','renderCoveredScreenWarmup(renderer,scene,launchView)'];
 const colors=colorCalls.map(call=>({call,count:source.split(call).length-1})).filter(({count})=>count);
 if(colors.length!==1||colors[0].count!==1)throw Error('Diagnostic color preparation call must occur once in one recognized shape');
 const colorCall=colors[0].call;
 source=once(source,'else '+colorCall+';','else warmupDiagnostic.measure(fullLaunchDraw?"fullScreenRender":"scissoredScreenRender",()=>'+colorCall.replace('launchView)','launchView!)')+',launchView);');
 // Observe the constructor and the existing bind separately. Binding can
 // submit framebuffer/attachment allocations; neither CPU timing proves retirement.
 source=once(source,'const target=light?new WebGLRenderTarget(1,1):undefined;',
  'const target=light?warmupDiagnostic.measure("scratchTargetCreate",()=>new WebGLRenderTarget(1,1)):undefined;');
 source=once(source,'renderer.setRenderTarget(target);',
  'warmupDiagnostic.measure("scratchTargetBind",()=>renderer.setRenderTarget(target));');
 source=once(source,'renderer.setRenderTarget(previousTarget,cube,mip);','warmupDiagnostic.measure("restoreRenderTarget",()=>renderer.setRenderTarget(previousTarget,cube,mip));');
 source=once(source,'target?.dispose();','warmupDiagnostic.measure("disposeScratchTarget",()=>target?.dispose());');
 source=observeOne(source,['',',receipt.programs'].map(extra=>{
  const call='verifyWarmDrawPrograms(renderer,epoch'+extra+')';
  return ['await '+call+';','await warmupDiagnostic.measureAsync("programVerification",()=>'+call+');'];
 }));
 source=once(source,'const startedAt=performance.now(),deadline=startedAt+3000;','const startedAt=performance.now(),deadline=startedAt+3000;\n warmupDiagnostic.fenceWindow(deadline);');
 source=observeOne(source,['if(!gate.submitted())','const submitted=gate.submitted();'].map(anchor=>
  [anchor,anchor.replace('gate.submitted()','warmupDiagnostic.measure("fenceSubmission",()=>gate.submitted())')]));
 source=once(source,'const complete=gate.ready();','const complete=warmupDiagnostic.measure("fencePoll",()=>gate.ready());');
 const cleanup='if(epoch.aborted||gl.isContextLost())gate.forgetLostContext();else gate.clear();';
 source=once(source,cleanup,'warmupDiagnostic.fenceDone();'+cleanup);
 const args='renderer,scene,rider,x,z,launchView,fullLaunchDraw,forceAuthoredRoot,softwareStartup'+(desktopMetal?',desktopMetal':'');
 return prefix+source+'\n'+signature+'\n return warmupDiagnostic.capture(['+args+'],()=>warmRideShadowsObserved('+args+'),"draw");\n}\n';
}

// The original baseline predates native early bridge priming. Recognize its
// adjacent unicyclist/lighting boundary rather than silently skipping a
// malformed or partially removed candidate prepass.
const legacyBridgeBoundary=" if(appleMetal||appleTouchGpu){status('Preparing the original Detroit unicyclist');authoredUnicyclistWarmRoot=await world.preloadUnicyclist();}\n status('Warming up island lighting');await sceneWarmup.prepare();";
const bridgePrepass=` if(appleMetal&&!softwareStartup){
  status('Preparing bridge materials');
  await world.prepareScene(async()=>{
   const {a,b}=data.bridge,dx=b[0]-a[0],dz=b[1]-a[1],heading=Math.atan2(dx,dz);
   const x=a[0]+dx*.34,z=a[1]+dz*.34,y=terrain.height(x,z);
   const bridgeView=new T.PerspectiveCamera(60,camera.aspect,.08,22000);
   bridgeView.position.set(x-4.8*Math.sin(heading),y+3.1,z-4.8*Math.cos(heading));
   bridgeView.lookAt(x,y+1.4,z);
   world.update(clock,x,z,bridgeView,false,false);
   const patrol=await preloadBridgePatrol(scene,clock);
   const restorePatrol=stagePatrolForView(patrol,bridgeView);
   try{
    const restoreCyclist=stageBridgeUnicyclist(scene,x,z,heading);
    try{primeMetalPipelines(renderer,scene,bridgeView);}
    finally{restoreCyclist?.();}
   }finally{restorePatrol?.();}
  });
 }`;
export function instrumentBridgePrepass(source){
 const hasMarker=source.includes('primeMetalPipelines')||source.includes('Preparing bridge materials');
 if(!hasMarker){
  if(source.split(legacyBridgeBoundary).length!==2)throw Error('Unrecognized diagnostic bridge preparation anchor');
  return source;
 }
 const instrumented=bridgePrepass
  .replace('   world.update(clock,x,z,bridgeView,false,false);',
   '   return warmupDiagnostic.capture([renderer,scene,hero.root,x,z,bridgeView,false,false],async()=>{\n   warmupDiagnostic.measure("bridgeSelectionAndReflection",()=>world.update(clock,x,z,bridgeView,false,false),bridgeView);')
  .replace('await preloadBridgePatrol(scene,clock)','await warmupDiagnostic.measureAsync("bridgePatrolPreload",()=>preloadBridgePatrol(scene,clock))')
  .replace('stagePatrolForView(patrol,bridgeView)','warmupDiagnostic.measure("bridgePatrolStage",()=>stagePatrolForView(patrol,bridgeView))')
  .replace('stageBridgeUnicyclist(scene,x,z,heading)','warmupDiagnostic.measure("bridgeCyclistStage",()=>stageBridgeUnicyclist(scene,x,z,heading))')
  .replace('try{primeMetalPipelines(renderer,scene,bridgeView);}','try{warmupDiagnostic.measure("bridgePipelinePrime",()=>primeMetalPipelines(renderer,scene,bridgeView),bridgeView);}')
  .replace('finally{restoreCyclist?.();}','finally{warmupDiagnostic.measure("bridgeCyclistRestore",()=>restoreCyclist?.());}')
  .replace('}finally{restorePatrol?.();}\n  });','}finally{warmupDiagnostic.measure("bridgePatrolRestore",()=>restorePatrol?.());}\n   },"bridgePrepass");\n  });');
 return once(source,bridgePrepass,instrumented);
}

export function instrumentMain(source){
 source=instrumentBridgePrepass(fresh(source));
 const starts=['','stageBoatClub=false'].map(extra=>'const prepareView=async(x:number,y:number,z:number,heading:number,selectDrawPools=primeGameplay,fullLaunchDraw=false'+(extra?','+extra:'')+')=>{').filter(begin=>source.includes(begin));
 if(starts.length!==1)throw Error('Unrecognized diagnostic prepareView source anchor');
 const begin=starts[0];
 source=once(source,begin,begin.slice(0,-1)+'warmupDiagnostic.capture([renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot],async()=>{');
 const berth='else await world.prepareNearbyBerths(x,z,view);';
 source=once(source,berth,berth);
 const berthObserved='else await warmupDiagnostic.measureAsync("nearbyBerths",()=>world.prepareNearbyBerths(x,z,view));';
 // Historical source loads the nearby berths directly in the selected view.
 // Current source completes both asset loaders before acquiring its GPU lane.
 const legacyBerth=berth+'\n     if(primeGameplay)prepareDisplayedWaterFrame(scene,view,clock);';
 const queuedBerth=berth+'\n     await world.prepareDetroitArt(x,z,view);\n    }\n    await world.prepareScene(async()=>{';
 const art='await world.prepareDetroitArt(x,z,view);';
 if(source.includes(queuedBerth))source=once(source,art,art);
 else if(source.includes(art))throw Error('Unrecognized diagnostic art preparation anchor');
 source=observeOne(source,[
  [legacyBerth,legacyBerth.replace(berth,berthObserved)],
  [queuedBerth,queuedBerth.replace(berth,berthObserved).replace('await world.prepareDetroitArt(x,z,view);',
   'await warmupDiagnostic.measureAsync("detroitArt",()=>world.prepareDetroitArt(x,z,view));')],
 ]);
 source=once(source,'if(primeGameplay)prepareDisplayedWaterFrame(scene,view,clock);',
  'if(primeGameplay)warmupDiagnostic.measure("displayedWaterSelection",()=>prepareDisplayedWaterFrame(scene,view,clock));');
 // Only the original covered software OneWheel path owns the renderer during
 // this asynchronous stage. Other rides and native devices remain unchanged.
 const heldCamera='  if(holdWheelPreview)scenePreparing=true;\n  try{await photo?.prepareCarriedCamera(renderer,camera);}' +
  '\n  finally{if(holdWheelPreview){scenePreparing=wasPreparing;resetFrameClock=true;}}';
 source=once(source,'const holdWheelPreview=softwareStartup&&!choice.water&&choice.vehicle===\'onewheel\'&&!active&&!vr?.active;',
  'const holdWheelPreview=softwareStartup&&!choice.water&&choice.vehicle===\'onewheel\'&&!active&&!vr?.active;');
 source=once(source,heldCamera,heldCamera.replace('try{await photo?.prepareCarriedCamera(renderer,camera);}',
  'try{if(holdWheelPreview)await warmupDiagnostic.capture([renderer,scene,hero.root,core.current.x,core.current.z,camera,false,false],()=>photo?.prepareCarriedCamera(renderer,camera),"carriedCamera");else await photo?.prepareCarriedCamera(renderer,camera);}'));
 source=once(source,'world.update(clock,x,z,view,false,false);',
  'warmupDiagnostic.measure("viewSelectionAndReflection",()=>world.update(clock,x,z,view,false,false),view);');
 source=once(source,'   };\n   const warmApproach=warmCrossing&&appleMetal;',
  '   },"view");\n   const warmApproach=warmCrossing&&appleMetal;');
 return prefix+source;
}

export function instrumentPrograms(source){
 source=fresh(source);
 source=observeOne(source,['reflect.call(entry)',"timed(metrics,'reflectionCpuMs',()=>reflect.call(entry))"].map(call=>{
  const anchor=call+';checkEntry(entry,receipt);';
  return [anchor,anchor.replace('reflect.call(entry)','warmupDiagnostic.measure("explicitReflection",()=>reflect.call(entry))')];
 }));
 return prefix+source;
}

export function instrumentStartupWork(source){
 source=fresh(source);
 const begin='export async function warmObjectTextures(renderer:TextureInitializer,root:Object3D,signal?:AbortSignal){\n if(!renderer.initTexture)return 0;';
 source=once(source,begin,begin+'\n warmupDiagnostic.registerTextureOwners(renderer,root);');
 return prefix+source;
}

export function instrumentDetroitAssets(source){
 source=fresh(source);
 const upload='     await warmObjectTextures(renderer,stage,epoch);';
 source=once(source,upload,'     warmupDiagnostic.labelTextureOwner(renderer,stage,{assetUrl:url,caller:"streamDetroitArt.load"});\n'+upload);
 return prefix+source;
}

const transformations={
 'src/belle/rideShadowWarmup.ts':instrumentWarmup,
 'src/belle/main.ts':instrumentMain,
 'src/belle/landmarkPrograms.ts':instrumentPrograms,
 'src/belle/startupWork.ts':instrumentStartupWork,
 'src/belle/detroitAssets.ts':instrumentDetroitAssets,
};

async function checkedCopy(directory,expected){
 const original=await realpath(resolve(import.meta.dirname,'..'));
 const root=await realpath(directory),game=await realpath(resolve(root,gamePath));
 if(game===original)throw Error('Diagnostic authoring requires a separate worktree; refusing source checkout');
 const head=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
 if(!/^[0-9a-f]{40}$/.test(expected??'')||head!==expected)throw Error('Diagnostic copy commit does not match the requested source SHA');
 return {root,game,head};
}

export async function prepare(directory,expected){
 const {root,game,head}=await checkedCopy(directory,expected);
 const originals=await Promise.all(Object.entries(transformations).map(async([path,transform])=>{
  const content=await readFile(resolve(game,path),'utf8');
  const tracked=execFileSync('git',['-C',root,'show',head+':'+gamePath+'/'+path],{encoding:'utf8',maxBuffer:8*1024*1024});
  if(content!==tracked)throw Error('Diagnostic source copy is dirty: '+path);
  return {path,original:content,transformed:transform(content)};
 }));
 const provenance={diagnosticOnly:true,releaseAcceptance:false,sourceHead:head,
  scope:'Guarded source transforms in an isolated worktree, including existing early native bridge prepass when present, covered software carried-camera preparation and scratch target requests. Original graphics, simulation, bridge policy and completion deadlines retained. Texture attribution uses CPU material ownership and native upload forwarding. Instrumentation adds CPU overhead.',
  files:originals.map(({path,original,transformed})=>({path,originalSha256:digest(original),transformedSha256:digest(transformed)})),
  depthPreparationView:originals[0].original.includes('renderer.render(scene,launchView??camera);')?'launchView??camera':'camera',
  authoringHead:execFileSync('git',['-C',resolve(import.meta.dirname,'..'),'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  probeSha256:digest(await readFile(resolve(import.meta.dirname,'warmup-diagnostic-probe.js'))),
  invariant:{fenceWindowMs:3000,forceBridge:false,qualityOverride:false,additionalGpuCommandsDuringCapture:false}};
 // All anchors and source identities were validated before the first write.
 for(const {path,transformed} of originals)await writeFile(resolve(game,path),transformed);
 await writeFile(resolve(game,marker),JSON.stringify(provenance,null,2)+'\n');
 return provenance;
}

export async function seal(directory,expected){
 const {game,head}=await checkedCopy(directory,expected);
 const provenance=JSON.parse(await readFile(resolve(game,marker),'utf8'));
 if(provenance.sourceHead!==head)throw Error('Diagnostic provenance source changed');
 for(const row of provenance.files){
  if(digest(await readFile(resolve(game,row.path)))!==row.transformedSha256)throw Error('Transformed source changed before sealing: '+row.path);
 }
 const dist=resolve(game,'dist');
 const scripts=[];
 async function walk(directory){
  for(const item of await readdir(directory,{withFileTypes:true})){
   const path=resolve(directory,item.name);
   if(item.isDirectory())await walk(path);
   else if(item.isFile()&&item.name.endsWith('.js'))scripts.push({path:relative(dist,path).split('\\').join('/'),sha256:digest(await readFile(path))});
  }
 }
 await walk(resolve(dist,'assets'));
 if(!scripts.length)throw Error('Diagnostic build contains no JavaScript assets');
 provenance.build={indexSha256:digest(await readFile(resolve(dist,'index.html'))),scripts:scripts.sort((a,b)=>a.path.localeCompare(b.path))};
 await writeFile(resolve(dist,marker),JSON.stringify(provenance,null,2)+'\n');
 return provenance;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [mode,directory,expected]=process.argv.slice(2);
 if(!['prepare','seal'].includes(mode)||!directory||!expected)throw Error('Usage: warmup-diagnostic-source.mjs prepare|seal WORKTREE SOURCE_SHA');
 const result=await (mode==='prepare'?prepare:seal)(directory,expected);
 console.log(JSON.stringify({diagnosticOnly:true,stage:mode,sourceHead:result.sourceHead,files:result.files}));
}
