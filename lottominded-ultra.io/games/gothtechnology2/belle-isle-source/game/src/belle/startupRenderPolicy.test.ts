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
 const run=new Function('softwareStartup','choice','active','vr','scenePreparing','fail','appleTablet',`
  return (async()=>{
   let resetFrameClock=false,held,called=0,error;
   const renderer={},camera={},photo={async prepareCarriedCamera(){
    await Promise.resolve();called++;held=scenePreparing;if(fail)throw Error('camera');
   }};
   try{${main.slice(start,end)}}catch(e){error=e.message;}
   return {held,scenePreparing,resetFrameClock,called,error};
  })();
 `);
 for(const fail of [false,true])for(const busy of [false,true]){
  assert.deepEqual(await run(false,{vehicle:'onewheel'},false,undefined,busy,fail,true),
   {held:true,scenePreparing:busy,resetFrameClock:true,called:1,error:fail?'camera':undefined});
  assert.deepEqual(await run(true,{vehicle:'onewheel'},false,undefined,busy,fail),
   {held:true,scenePreparing:busy,resetFrameClock:true,called:1,error:fail?'camera':undefined});
 }
 for(const [software,vehicle,water,active,xr] of [
  [false,'onewheel','',false,false],[true,'hoverbike','',false,false],[true,'onewheel','canoe',false,false],
  [true,'onewheel','',true,false],[true,'onewheel','',false,true]
 ] as const)assert.deepEqual(await run(software,{vehicle,water},active,{active:xr},false,false),
  {held:false,scenePreparing:false,resetFrameClock:false,called:1,error:undefined});
});

test('marking the default island ready preserves the painted revision until the view changes',()=>{
 const source=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 const a=source.indexOf('function sceneryMode('),b=source.indexOf('scenery.onclick=',a);
 assert.ok(a>0&&b>a);
 const make=new Function('screen','picker','scenery',`
  let sceneRevision=0;
  ${source.slice(a,b).replace('on:boolean','on').replace('<HTMLDetailsElement>','')}
  return (value)=>{sceneryMode(value);return sceneRevision;};
 `);
 const picker={open:true},events={open:true},button={textContent:''};
 const classes=new Set<string>();
 const mode=make({classList:{
  contains:(name:string)=>classes.has(name),
  toggle:(name:string,on:boolean)=>{if(on)classes.add(name);else classes.delete(name);}
 },querySelector:()=>events},picker,button);
 assert.equal(mode(false),0);
 assert.equal(mode(false),0);
 assert.equal(picker.open,true);
 assert.equal(mode(true),1);
 assert.equal(picker.open,false);
 assert.equal(events.open,false);
 assert.ok(classes.has('scenic'));
 assert.match(button.textContent,/Show menu/);
 picker.open=true;
 assert.equal(mode(true),1);
 assert.equal(picker.open,false);
 assert.equal(mode(false),2);
 assert.match(button.textContent,/Hide menu/);
 assert.equal(mode(false),2);
});

test('the frame policy reads the cached picker without searching the DOM',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const startup=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 const line=main.split('\n').find(value=>value.includes('if(softwareStartup&&pauseSoftwareStartupScene('));
 assert.ok(line?.includes('startup.pickerOpen'));
 assert.ok(!line?.includes('querySelector'));
 assert.ok(startup.includes('get pickerOpen(){return picker.open;}'));
});
