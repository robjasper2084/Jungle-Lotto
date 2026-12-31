import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {pauseSoftwareStartupScene} from './startupRenderPolicy.ts';

test('Ready keeps the painted paused frame until the scenery actually changes',()=>{
 const source=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 const begin=source.indexOf('function sceneryMode('),end=source.indexOf('scenery.onclick=',begin);
 assert.ok(begin>=0&&end>begin);
 const mode=stripTypeScriptTypes(source.slice(begin,end));
 const picker={open:false},menu={open:false},button={textContent:''};
 const classes=new Set<string>();
 const screen={querySelector:()=>menu,classList:{
  contains:(name:string)=>classes.has(name),
  toggle:(name:string,on:boolean)=>on?classes.add(name):classes.delete(name),
 }};
 const show=new Function('screen','picker','scenery',`
  let sceneRevision=3;
  ${mode}
  return on=>{sceneryMode(on);return sceneRevision};
 `)(screen,picker,button);
 const paused=(revision:number)=>pauseSoftwareStartupScene(true,true,false,false,false,revision===3);
 assert.equal(paused(show(false)),true);
 assert.equal(show(false),3);
 picker.open=menu.open=true;
 assert.equal(paused(show(true)),false);
 assert.equal(picker.open,false);assert.equal(menu.open,false);
 assert.equal(classes.has('scenic'),true);
 assert.equal(show(true),4);
 assert.equal(show(false),5);
 assert.equal(classes.has('scenic'),false);
});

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

test('Metal touch releases the hidden preview before launch but leaves desktop and other devices alone',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const condition=main.match(/const touchMetalLaunch=([^;]+);/)?.[1];
 assert.ok(condition);
 const touch=new Function('appleTablet','appleMetal','aaDevice','return '+condition);
 for(const [tablet,metal,coarse,expected] of [
  [true,false,true,true],[false,true,true,true],[false,true,false,false],[false,false,true,false],[false,false,false,false]
 ])assert.equal(touch(tablet,metal,{coarsePointer:coarse}),expected);
 const launch=main.slice(main.indexOf('start.onclick=async()=>'),main.indexOf('let savedFirst=false'));
 assert.match(launch,/startup\.preparing\(touchMetalLaunch\)[\s\S]+?await photo\?\.prepareCarriedCamera/);
});

test('software and touch Metal OneWheel camera preparation holds the painted title and releases on either outcome',async()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const start=main.indexOf('const holdWheelPreview='),end=main.indexOf('setWheelProfile(core,choice.wheelModel)',start);
 assert(start>0&&end>start);
 const run=new Function('softwareStartup','choice','active','vr','scenePreparing','fail','appleTablet','touchMetalLaunch=appleTablet','desktopMetal=false','desktopD3D11=false',`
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
  for(const metal of [true,false]){
   assert.deepEqual(await run(false,{vehicle:'onewheel'},false,undefined,busy,fail,false,false,metal,!metal),
    {held:busy,scenePreparing:busy,resetFrameClock:false,called:1,error:fail?'camera':undefined,walkerCalls:1,walkerHeld:busy});
  }
  assert.deepEqual(await run(true,{vehicle:'onewheel'},false,undefined,busy,fail),
   {held:true,scenePreparing:busy,resetFrameClock:true,called:1,error:fail?'camera':undefined,walkerCalls:0,walkerHeld:undefined});
 }
  for(const busy of [false,true])for(const fail of [false,true]){
   // ANGLE Metal plus a coarse pointer is not an iPad user-agent. Keep the
   // camera hold without triggering tablet-only walker preparation.
   assert.deepEqual(await run(false,{vehicle:'onewheel'},false,undefined,busy,fail,false,true),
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
