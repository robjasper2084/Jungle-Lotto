import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pauseSoftwareStartupScene} from './startupRenderPolicy.ts';

test('software rendering rests behind the chooser or a previously painted paused view',()=>{
 for(const [open,painted] of [[true,false],[false,true],[true,true]] as const)
  assert.equal(pauseSoftwareStartupScene(true,true,false,open,false,painted),true);
 for(const [software,ready,active,open,vr] of [
  [false,true,false,true,false],
  [true,false,false,true,false],
  [true,true,true,true,false],
  [true,true,false,false,false],
  [true,true,false,true,true],
 ] as const)assert.equal(pauseSoftwareStartupScene(software,ready,active,open,vr,false),false);
 for(const [software,ready,riding,vr] of [[false,true,false,false],[true,false,false,false],[true,true,true,false],[true,true,false,true]] as const)
  assert.equal(pauseSoftwareStartupScene(software,ready,riding,false,vr,true),false);
});

test('the real game still owns initial GPU readiness, hover choice, and resumed frame loop',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const startup=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 assert(main.includes("gpuDebug?.UNMASKED_RENDERER_WEBGL??gameGl.RENDERER"));
 assert(main.includes("pauseSoftwareStartupScene(softwareStartup,prepared,active||starting,startup.pickerOpen"));
 assert(main.includes("renderedPausedRevision===pausedRevision"));
 assert(main.includes("if(!prepared){graphicsGuard.presented(gameGl);prepared=true;startup.ready(destinations.length);graphicsGuard.ready();"));
 assert(main.includes("renderer.setAnimationLoop(frame)"));
 assert(startup.includes("setSoftwarePreview(value:boolean){softwarePreview=value;refreshPreview();}"));
 assert(startup.includes("rideSetup.classList.add('preview-static')"));
 assert(startup.includes("done.onclick=()=>{picker.open=false"));
 assert(startup.includes("if(!ready||leaving)return;leaving=true;preview?.dispose();"));
});

test('software OneWheel camera preparation holds the painted title and releases on either outcome',async()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const start=main.indexOf('const holdWheelPreview='),end=main.indexOf('setWheelProfile(core,choice.wheelModel)',start);
 assert(start>0&&end>start);
 const run=new Function('softwareStartup','choice','active','vr','scenePreparing','fail','appleTablet','desktopMetal','desktopD3D11',`
  return (async()=>{
   let resetFrameClock=false,held,called=0,error,walkerCalls=0,walkerHeld;
   const districtPeople={async preloadLaunch(){
    await Promise.resolve();walkerCalls++;walkerHeld=scenePreparing;
   }};
   const renderer={},camera={},photo={async prepareCarriedCamera(){
    await Promise.resolve();called++;held=scenePreparing;if(fail)throw Error('camera');
   }};
   try{${main.slice(start,end)}}catch(e){error=e.message;}
   return {held,scenePreparing,resetFrameClock,called,error,walkerCalls,walkerHeld};
  })();
 `);
 for(const fail of [false,true])for(const busy of [false,true]){
  assert.deepEqual(await run(false,{vehicle:'onewheel'},false,undefined,busy,fail,true),
   {held:true,scenePreparing:busy,resetFrameClock:true,called:1,error:fail?'camera':undefined,walkerCalls:1,walkerHeld:true});
  assert.deepEqual(await run(false,{vehicle:'onewheel'},false,undefined,busy,fail,false,true),
   {held:busy,scenePreparing:busy,resetFrameClock:false,called:1,error:fail?'camera':undefined,walkerCalls:1,walkerHeld:busy});
  assert.deepEqual(await run(false,{vehicle:'onewheel'},false,undefined,busy,fail,false,false,true),
   {held:busy,scenePreparing:busy,resetFrameClock:false,called:1,error:fail?'camera':undefined,walkerCalls:1,walkerHeld:busy});
  assert.deepEqual(await run(true,{vehicle:'onewheel'},false,undefined,busy,fail),
   {held:true,scenePreparing:busy,resetFrameClock:true,called:1,error:fail?'camera':undefined,walkerCalls:0,walkerHeld:undefined});
 }
 for(const [software,vehicle,water,active,xr] of [
  [false,'onewheel','',false,false],[true,'hoverbike','',false,false],[true,'onewheel','canoe',false,false],
  [true,'onewheel','',true,false],[true,'onewheel','',false,true]
 ] as const)assert.deepEqual(await run(software,{vehicle,water},active,{active:xr},false,false),
  {held:false,scenePreparing:false,resetFrameClock:false,called:1,error:undefined,walkerCalls:0,walkerHeld:undefined});
});

test('the frame policy reads the cached picker without searching the DOM',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const startup=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 const line=main.split('\n').find(value=>value.includes('if(softwareStartup&&pauseSoftwareStartupScene('));
 assert.ok(line?.includes('startup.pickerOpen'));
 assert.ok(!line?.includes('querySelector'));
 assert.ok(startup.includes('get pickerOpen(){return picker.open;}'));
});

function titleHandoff(){
 const source=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const part=(start:string,end:string)=>{
  const i=source.indexOf(start),j=source.indexOf(end,i);
  assert.ok(i>=0&&j>i,start);
  return source.slice(i,j);
 };
 const publish=part(' const publishWelcome=()=>{',' let fpsWindowFrames=');
 const resume=part('  if(!prepared&&pendingTitle){','  gyroGameplay=active');
 const submit=part('  if(!prepared){\n   const queue=softwareStartup','  if(eligibleFrame&&!blocked()');
 return new Function('softwareStartup','state',[
  'let prepared=false, pendingTitle, previous=0,lastMeasurementEligible=false,renderedPausedRevision=state.revision;',
  'const gameGl={},renderer={},destinations=[1],activities=null,trials=null,coop=null;',
  'const graphicsGuard={check:()=>state.valid,presented:()=>state.presented++,ready:()=>state.ready++};',
  'const startup={get pausedSceneRevision(){return state.revision},ready:()=>{state.enabled++;if(state.revision!==undefined)state.revision++}};',
  'const preparationEpoch=()=>state.epoch,gpuFramePacingDiagnostics=()=>state.queue;',
  publish,
  'return {submit(xrFrame){const pausedRevision=renderedPausedRevision=state.revision;',submit,'},',
  'resume(xrFrame){const now=400;',resume,'},revision(){return renderedPausedRevision}};'
 ].join('\n'));
}
function titleState(){
 return {epoch:{aborted:false},valid:true,revision:2,ready:0,enabled:0,presented:0,
  queue:{installed:true,mode:'fence',capacity:1,pendingCallbacks:0,completedCallbacks:7}};
}
test('the software menu waits for its own first island fence and only acknowledges the menu revision',()=>{
 const state=titleState(),title=titleHandoff()(true,state);
 title.submit();assert.equal(state.enabled,0);assert.equal(state.presented,0);
 state.queue.completedCallbacks++;title.resume();title.resume();
 assert.equal(state.enabled,1);assert.equal(state.presented,1);assert.equal(state.ready,1);
 assert.equal(title.revision(),3);assert.equal(title.revision(),state.revision);
 state.revision++;assert.notEqual(title.revision(),state.revision);
});
test('a failed or superseded software title cannot enable the ride',()=>{
 const create=titleHandoff();
 for(const invalidate of [
  (s:ReturnType<typeof titleState>)=>{s.queue.completedCallbacks--;},
  (s:ReturnType<typeof titleState>)=>{s.queue.pendingCallbacks=1;},
  (s:ReturnType<typeof titleState>)=>{s.queue.installed=false;},
  (s:ReturnType<typeof titleState>)=>{s.epoch.aborted=true;},
  (s:ReturnType<typeof titleState>)=>{s.epoch={aborted:false};},
  (s:ReturnType<typeof titleState>)=>{s.revision++;},
  (s:ReturnType<typeof titleState>)=>{s.valid=false;},
 ]){
  const s=titleState(),title=create(true,s);title.submit();s.queue.completedCallbacks++;invalidate(s);title.resume();
  assert.deepEqual([s.presented,s.enabled,s.ready],[0,0,0]);
  s.epoch={aborted:false};s.queue.pendingCallbacks=0;s.queue.installed=true;s.valid=true;
  title.submit();s.queue.completedCallbacks++;title.resume();assert.equal(s.ready,1);
 }
});
test('native title, browser pacing and XR continue to present directly after their render',()=>{
 const create=titleHandoff();
 for(const [software,xr,mode] of [[false,false,'fence'],[true,true,'fence'],[true,false,'browser']] as const){
  const s=titleState();s.queue.mode=mode;
  const title=create(software,s);title.submit(xr);assert.equal(s.ready,1);
 }
});
