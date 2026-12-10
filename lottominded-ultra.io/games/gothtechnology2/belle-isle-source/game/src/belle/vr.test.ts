import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {BelleVR} from './vr.ts';import {createPose} from '../../runtime/ride-core/src/controller.ts';

// Lifecycle/coordinate tests use real Three objects and simulated XR events.
// They cannot establish headset rendering, controller ergonomics or frame rate.
test('Belle Isle VR session lifecycle, tracked origin and interrupted inputs',async t=>{
 const names=['document','window','navigator','isSecureContext'] as const,originals=names.map(n=>Object.getOwnPropertyDescriptor(globalThis,n));
 const elements=new Map<string,any>();
 const context={clearRect(){},fillRect(){},fillText(){},font:'',fillStyle:''};
 const doc:any=new EventTarget();doc.createElement=()=>({width:0,height:0,getContext:()=>context});doc.getElementById=(id:string)=>{if(!elements.has(id))elements.set(id,{textContent:'',disabled:true,onclick:null});return elements.get(id);};
 const win=new EventTarget(),pose=createPose();Object.assign(pose,{x:10,y:2,z:30,headingY:.7});
 const pads=['left','right'].map(handedness=>({handedness,gamepad:{mapping:'xr-standard',axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}));
 const session:any=new EventTarget();session.visibilityState='visible';session.inputSources=pads;
 const grips=[new T.Group(),new T.Group()],rays=[new T.Group(),new T.Group()];
 const xr:any=new T.EventDispatcher();xr.isPresenting=false;xr.cameraAutoUpdate=true;xr.enabled=false;
 xr.setReferenceSpaceType=(s:string)=>assert.equal(s,'local-floor');xr.setFramebufferScaleFactor=()=>{};xr.setFoveation=()=>{};
 xr.getControllerGrip=(i:number)=>grips[i];xr.getController=(i:number)=>rays[i];xr.getSession=()=>session;xr.getReferenceSpace=()=>({});xr.updateCamera=()=>{};
 xr.setSession=async()=>{xr.isPresenting=true;};session.end=async()=>{xr.isPresenting=false;session.dispatchEvent(new Event('end'));xr.dispatchEvent({type:'sessionend'});};
 const nav:any={xr:{isSessionSupported:async()=>true,requestSession:async(mode:string,options:any)=>{assert.equal(mode,'immersive-vr');assert.deepEqual(options.requiredFeatures,['local-floor']);return session;},addEventListener(){}}};
 for(const [i,value]of [doc,win,nav,true].entries())Object.defineProperty(globalThis,names[i],{configurable:true,value});
 let enters=0,exits=0,clears=0,travel=0,blocked=false;
 const renderer:any={xr,shadowMap:{enabled:true}},scene=new T.Scene(),camera=new T.PerspectiveCamera();scene.add(camera);
 const terrain:any={raycastObstacle:()=>blocked?0:null};
 const vr=new BelleVR(renderer,scene,camera,terrain,{ready:()=>true,pose:()=>pose,enter:()=>enters++,exit:()=>exits++,clear:()=>clears++,places:()=>[{label:'Aquarium',go:()=>travel++}]});
 const frame:any={getViewerPose:()=>({transform:{position:{x:1,y:1.65,z:2},orientation:{x:0,y:0,z:0,w:1}}})};
 const press=(hand:number,key:number,on:boolean)=>pads[hand].gamepad.buttons[key]={pressed:on,value:+on};
 try{
  await Promise.resolve();
  await t.test('entry attaches a floor origin; exit restores camera, shadows and controls once',async()=>{
   await elements.get('enter-vr').onclick();assert(vr.active);assert.equal(enters,1);assert(camera.parent===vr.rig);assert.equal(renderer.shadowMap.enabled,false);assert.equal(xr.cameraAutoUpdate,false);
   vr.poll(frame);vr.update(pose,1/90);const head=new T.Vector3(1,1.65,2).applyMatrix4(vr.rig.matrixWorld);assert(Math.abs(head.x-pose.x)<1e-6);assert(Math.abs(head.z-pose.z)<1e-6);assert(Math.abs(head.y-3.65)<1e-6);
   pose.rollAngle=1;pose.groundPitch=.6;pose.airHeight=1;pose.y=3;vr.update(pose,1/90);assert.equal(vr.rig.rotation.x,0);assert.equal(vr.rig.rotation.z,0);assert.equal(vr.rig.position.y,2);
   await session.end();assert(!vr.active);assert.equal(exits,1);assert(camera.parent===scene);assert(renderer.shadowMap.enabled);assert(xr.cameraAutoUpdate);
  });
  Object.assign(pose,{y:2,airHeight:0,rollAngle:0,groundPitch:0});await elements.get('enter-vr').onclick();vr.poll(frame);
  await t.test('menu selection cannot inherit its held button and mount survives a zero-step frame',()=>{
   pads[0].gamepad.axes[3]=1;vr.poll(frame);pads[0].gamepad.axes[3]=0;vr.poll(frame); // select Mount
   press(1,4,true);vr.poll(frame);vr.consumed(1);assert.equal(vr.poll(frame).dismount,undefined); // Menu frame cannot consume an action it has not dispatched.
   press(1,4,false);let a=vr.poll(frame);assert(a.dismount);vr.consumed(0);assert(vr.poll(frame).dismount);vr.consumed(1);assert(!vr.poll(frame).dismount);
  });
  await t.test('focus loss pauses, discards queued actions and requires a fresh neutral sample',()=>{
   press(0,4,true);assert(vr.poll(frame).recover);win.dispatchEvent(new Event('blur'));assert(vr.suspended);assert.equal(vr.poll(frame).recover,undefined);press(0,4,false);vr.poll(frame);
   press(0,5,true);vr.poll(frame);press(0,5,false);assert(!vr.poll(frame).recover);assert(clears>0);
  });
  await t.test('walking follows tracked heading and snap turn without feeding heading back into the origin',()=>{
   pose.footMode=2;vr.poll(frame);const a=vr.poll(frame);assert(Math.abs(a.facingYaw!-.7)<1e-6);
   pads[1].gamepad.axes[2]=1;const b=vr.poll(frame);assert(Math.abs(b.facingYaw!-(.7-Math.PI/6))<1e-6);pose.headingY=b.facingYaw!;vr.update(pose,1/90);assert(Math.abs(vr.poll(frame).facingYaw!-b.facingYaw!)<1e-6);
   pads[1].gamepad.axes[2]=0;vr.poll(frame);
  });
  await t.test('physical head offset into a wall suspends movement; a recovered pose remains stable',()=>{
   frame.getViewerPose=()=>({transform:{position:{x:1.5,y:1.65,z:2},orientation:{x:0,y:0,z:0,w:1}}});blocked=true;assert.deepEqual(vr.poll(frame),{});assert(vr.suspended);blocked=false;assert(vr.poll(frame).facingYaw!==undefined);
  });
  await t.test('tracking loss opens the guide and source loss cannot leave movement held',()=>{
   const tracked=frame.getViewerPose;frame.getViewerPose=()=>null;assert.deepEqual(vr.poll(frame),{});assert(vr.suspended);frame.getViewerPose=tracked;vr.poll(frame);
   session.inputSources=[pads[0]];session.dispatchEvent(new Event('inputsourceschange'));vr.poll(frame);assert(vr.suspended);session.inputSources=pads;vr.poll(frame);
  });
  await session.end();
  await t.test('failed session setup restores the desktop state and offers a retry',async()=>{
   xr.setSession=async()=>{throw Error('XR layer rejected');};await elements.get('enter-vr').onclick();assert(!vr.active);assert(camera.parent===scene);assert(renderer.shadowMap.enabled);assert(xr.cameraAutoUpdate);assert.match(elements.get('vr-status').textContent,/XR layer rejected/);assert.equal(elements.get('enter-vr').disabled,false);
  });
  assert.equal(travel,0); // No travel action is accidentally dispatched by unrelated inputs.
 }finally{for(const [i,name]of names.entries()){const d=originals[i];if(d)Object.defineProperty(globalThis,name,d);else delete (globalThis as any)[name];}}
});

test('experimental Belle VR keeps session ownership and flat state across XR transitions', async t => {
 const names=['document','window','navigator','isSecureContext','location'] as const;
 const originals=names.map(name=>Object.getOwnPropertyDescriptor(globalThis,name));
 const elements=new Map<string,{textContent:string;disabled:boolean;onclick:()=>Promise<void>}>();
 const text:string[]=[];
 const context={clearRect(){text.length=0;},fillRect(){},fillText(line:string){text.push(line);},font:'',fillStyle:''};
 const doc=Object.assign(new EventTarget(),{
  createElement:()=>({width:0,height:0,getContext:()=>context}),
  getElementById:(id:string)=>{
   if(!elements.has(id))elements.set(id,{textContent:'',disabled:true,onclick:async()=>{}});
   return elements.get(id)!;
  },
 });
 const canvas=new EventTarget(),window=Object.assign(new EventTarget(),{innerWidth:1200,innerHeight:640});
 const scene=new T.Scene(),parent=new T.Group(),camera=new T.PerspectiveCamera(51,1.9,.27,257);
 scene.add(parent);parent.add(new T.Group(),camera,new T.Group());
 camera.position.set(2,3,4);camera.rotation.set(.1,.3,-.6,'ZYX');camera.scale.set(2,3,4);
 camera.zoom=1.35;camera.filmOffset=1.2;camera.setViewOffset(1280,720,100,80,1000,560);
 scene.updateMatrixWorld(true);
 camera.projectionMatrix.elements[8]+=.03;
 camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
 const original=new T.PerspectiveCamera().copy(camera,false),originalChildren=parent.children.slice();
 const pose=createPose();
 Object.assign(pose,{x:10,y:2,z:30,headingY:0});
 const rays=[new T.Group(),new T.Group()];
 const grips=[new T.Group(),new T.Group()];
 const sessionOptions:XRSessionInit[]=[];
 type TestSession=EventTarget&{inputSources:unknown[];visibilityState:string;frameRate:number;end:()=>Promise<void>};
 let current:TestSession|null=null;
 let latest:TestSession;
 let preflight:()=>void=()=>{};
 let start:()=>Promise<void>=async()=>{};
 let beforeEnd=()=>{};
 let deferEndEvent=false;
 const space=new EventTarget();
 const xr={
  isPresenting:false,enabled:false,cameraAutoUpdate:true,foveation:1,scale:.8,reference:'local-floor',
  getController:(i:number)=>rays[i],getControllerGrip:(i:number)=>grips[i],getReferenceSpace:()=>space,
  setReferenceSpaceType(value:string){this.reference=value;},setFramebufferScaleFactor(value:number){this.scale=value;},
  getSession:()=>current,setFoveation(value:number){this.foveation=value;},
  async setSession(session:TestSession){
   current=session;
   this.isPresenting=true;
   renderer.setPixelRatio(1);
   renderer.setSize(2160,2160);
   await start();
  },
  updateCamera(){
   camera.position.set(0,.25,0);camera.quaternion.identity();camera.scale.setScalar(1);
   camera.fov=82;camera.zoom=1;camera.updateProjectionMatrix();
  },
 };
 const hand={hand:{},targetRaySpace:{}};
 const navigator={xr:Object.assign(new EventTarget(),{
  isSessionSupported:async()=>true,
  async requestSession(mode:string,options:XRSessionInit){
   assert.equal(mode,'immersive-vr');
   sessionOptions.push(options);
   preflight();
   const session:TestSession=Object.assign(new EventTarget(),{
    inputSources:[hand],visibilityState:'visible',frameRate:72,
    async end(){
     beforeEnd();
     if(deferEndEvent)return;
     if(current===session){current=null;xr.isPresenting=false;}
     session.dispatchEvent(new Event('end'));
    },
   });
   latest=session;return session;
  },
 })};
 let pixelRatio=1.6;
 const size=new T.Vector2(1200,640);
 const renderer={xr,domElement:canvas,shadowMap:{enabled:false},
  getPixelRatio:()=>pixelRatio,setPixelRatio:(value:number)=>{pixelRatio=value;},
  getSize:(target:T.Vector2)=>target.copy(size),setSize:(width:number,height:number)=>size.set(width,height),
 };
 const location={protocol:'http:'};
 const values=[doc,window,navigator,true,location];
 for(const [i,value]of values.entries())Object.defineProperty(globalThis,names[i],{configurable:true,value});
 let reference:'seated'|'standing'='seated',preset:'high'|'extreme'='high';
 let ready=true,enters=0,exits=0,rollbacks=0,signal:AbortSignal|undefined;
 let blocked=false,viewerX=0,statsCalls=0;
 const applied:string[]=[];
 let warm:()=>Promise<void>=async()=>{};
 const terrain={raycastObstacle:()=>blocked?0:null};
 try {
  const vr=new BelleVR(renderer as any,scene,camera,terrain as any,{
   ready:()=>ready,pose:()=>pose,places:()=>[],enter:()=>enters++,clear:()=>{},
   exit:()=>{exits++;camera.fov=70;camera.updateProjectionMatrix();},
   experimental:{
    preset:()=>preset,reference:()=>reference,enteredPreset:id=>applied.push(id),
    frameStats:()=>{statsCalls++;return '48 app FPS · 72 Hz display';},
    async prepare(_id,abort){
     signal=abort;assert(!xr.isPresenting);assert.equal(camera.parent,parent);
     await warm();return ()=>{rollbacks++;};
    },
   },
  });
  await Promise.resolve();
  const click=()=>elements.get('enter-vr')!.onclick();
  await t.test('experimental entry requires HTTPS even on a browser-local secure origin',async()=>{
   assert.equal(elements.get('enter-vr')!.textContent,'VR needs HTTPS');
   await click();
   assert.equal(sessionOptions.length,0);
   location.protocol='https:';
   navigator.xr.dispatchEvent(new Event('devicechange'));await Promise.resolve();
   assert.equal(elements.get('enter-vr')!.textContent,'Enter VR');
  });
  function assertFlat(){
   assert.equal(camera.parent,parent);
   assert.deepEqual(parent.children,originalChildren);
   assert.deepEqual(camera.position,original.position);assert.deepEqual(camera.quaternion.toArray(),original.quaternion.toArray());
   assert.deepEqual(camera.scale,original.scale);assert.deepEqual(camera.view,original.view);
   assert.deepEqual(camera.projectionMatrix.elements,original.projectionMatrix.elements);
   assert.deepEqual(camera.projectionMatrixInverse.elements,original.projectionMatrixInverse.elements);
   assert.equal(camera.fov,original.fov);assert.equal(camera.zoom,original.zoom);
   assert.equal(renderer.shadowMap.enabled,false);assert.equal(xr.cameraAutoUpdate,true);
   assert.equal(pixelRatio,1.6);assert.deepEqual(size.toArray(),[1200,640]);
  }
  const frame={getViewerPose:()=>({transform:{position:{x:viewerX,y:.25,z:0},orientation:{x:0,y:0,z:0,w:1}}})};
  function selection(type:string,y:number){
   // Point at the center of a guide row from the reference-space origin.
   const transform={position:{x:0,y:.25+(.5-y/768)*1.0125,z:0},orientation:{x:0,y:0,z:0,w:1}};
   const event=Object.assign(new Event(type),{inputSource:hand,frame:{getPose:()=>({transform})}});
   latest.dispatchEvent(event);
  }
  await t.test('requests during the gesture, calibrates seated local height and lets a hand exit the guide',async()=>{
   const entry=click();
   assert.equal(sessionOptions.length,1);
   await entry;
   assert.deepEqual(sessionOptions[0],{requiredFeatures:['local'],optionalFeatures:['hand-tracking']});
   assert(vr.active);assert.equal(enters,1);assert.deepEqual(applied,['high']);
   assert.equal(xr.scale,.9);assert.equal(xr.foveation,.65);assert(renderer.shadowMap.enabled);
   vr.poll(frame as any);vr.update(pose,1/90);
   assert(Math.abs(vr.rig.position.y+.25-(pose.y+1.2))<1e-8);
   assert.equal(camera.parent,vr.rig);
   assert(text.includes('Exit VR'));assert(text.includes('Connect two stick controllers to walk or ride'));assert(vr.suspended);
   selection('select',210);assert(vr.active);
   selection('selectstart',210);selection('select',140);assert(vr.active);
   selection('selectstart',210);selection('select',210);
   await Promise.resolve();
   assert(!vr.active);assert.equal(exits,1);assert.equal(rollbacks,1);assert(signal?.aborted);
   assertFlat();
  });
  await t.test('uses the standing floor, falls back from extreme and ignores a stale end event',async()=>{
   const stale=latest;
   reference='standing';preset='extreme';
   await click();
   assert(vr.active);assert.deepEqual(applied,['high','comfort']);assert.equal(enters,2);
   assert.deepEqual(sessionOptions[1].requiredFeatures,['local-floor']);
   assert.equal(xr.scale,.8);assert.equal(xr.foveation,1);
   vr.poll(frame as any);vr.update(pose,1/90);
   assert.equal(vr.rig.position.y,pose.y);
   stale.dispatchEvent(new Event('end'));
   await Promise.resolve();assert(vr.active);assert.equal(exits,1);
   canvas.dispatchEvent(new Event('webglcontextlost'));
   await Promise.resolve();
   assert(!vr.active);assert.equal(exits,2);assert.equal(rollbacks,2);
   assert.equal(elements.get('enter-vr')!.disabled,true);assertFlat();
   canvas.dispatchEvent(new Event('webglcontextrestored'));await Promise.resolve();
  });
  await t.test('rejects a ride that becomes incompatible before preparation or after renderer startup',async()=>{
   preflight=()=>{ready=false;};
   await click();
   assert(!vr.active);assert.equal(enters,2);assert.equal(rollbacks,2);
   assert.match(elements.get('vr-status')!.textContent,/compatible solo exploration/);
   preflight=()=>{};ready=true;start=async()=>{ready=false;};
   await click();
   assert(!vr.active);assert.equal(enters,2);assert.equal(exits,2);assert.equal(rollbacks,3);
   assert.match(elements.get('vr-status')!.textContent,/compatible solo exploration/);
   assertFlat();ready=true;start=async()=>{};
  });
  await t.test('rolls preparation back once if it completes after the native session ends',async()=>{
   let finishWarm!:()=>void;
   warm=()=>new Promise(resolve=>{finishWarm=resolve;});
   const pending=click();
   await Promise.resolve();
   assert(vr.starting);assert(signal&&!signal.aborted);
   await latest.end();
   assert(signal?.aborted);
   finishWarm();await pending;
   assert.equal(enters,2);assert.equal(exits,2);assert.equal(rollbacks,4);assert(!vr.starting);
   assertFlat();
  });
  await t.test('cleans up when the browser renderer rejects layer creation',async()=>{
   warm=async()=>{};
   start=async()=>{throw Error('Layer creation denied');};
   await click();
   assert(!vr.active);assert.equal(enters,2);assert.equal(exits,2);assert.equal(rollbacks,5);
   assert.match(elements.get('vr-status')!.textContent,/Layer creation denied/);assertFlat();
  });
  await t.test('face-button choices and guide toggle respect fresh headset clearance',async()=>{
   start=async()=>{};
   await click();
   const pads=['left','right'].map(handedness=>({handedness,gamepad:{mapping:'xr-standard',axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}));
   latest.inputSources=pads;
   const poll=()=>vr.poll(frame as any);
   const press=(hand:number,key:number,on:boolean)=>{pads[hand].gamepad.buttons[key]={pressed:on,value:+on};poll();};
   poll();
   blocked=true;viewerX=.4;
   // A wall enters the clearance ray on this poll, before the draw/update phase.
   press(1,4,true);press(1,4,false);
   pads[0].gamepad.axes[3]=1;poll();pads[0].gamepad.axes[3]=0;poll();
   press(1,4,true);press(1,4,false);
   press(0,5,true);press(0,5,false);
   vr.update(pose,1/90);
   assert(text.includes('BELLE ISLE · VR ISLAND GUIDE'));
   assert(text.includes('Step back toward your starting spot'));
   blocked=false;viewerX=0;
   assert.deepEqual(poll(),{});
   vr.update(pose,1/90);
   assert(text.includes('BELLE ISLE · VR ISLAND GUIDE'));
   assert(vr.suspended);
   await latest.end();
   assertFlat();
  });
  await t.test('a rejected end leaves the live session paused with an explicit exit retry',async()=>{
   const exited=exits,rolledBack=rollbacks;
   let attempts=0;
   beforeEnd=()=>{if(++attempts===1)throw Error('Browser rejected end');};
   await click();
   await click();
   assert(vr.active);assert(vr.suspended);assert.equal(exits,exited);assert.equal(rollbacks,rolledBack);
   assert.equal(camera.parent,vr.rig);assert.equal(pixelRatio,1);
   assert.equal(elements.get('enter-vr')!.textContent,'Retry Exit VR');
   vr.poll(frame as any);vr.update(pose,1/90);
   assert(text.includes('Exit VR'));
   assert(text.includes('The headset is still presenting. Select Exit VR again.'));
   selection('selectstart',140);selection('select',140);
   await Promise.resolve();
   assert(!vr.active);assert.equal(attempts,2);assert.equal(exits,exited+1);assert.equal(rollbacks,rolledBack+1);
   assertFlat();
   beforeEnd=()=>{};
  });
  await t.test('a failed startup whose presentation remains live keeps ownership until native end',async()=>{
   const entered=enters,exited=exits,rolledBack=rollbacks;
   start=async()=>{ready=false;};
   beforeEnd=()=>{throw Error('Browser rejected end');};
   await click();
   assert(vr.active);assert(vr.suspended);assert.equal(camera.parent,vr.rig);
   assert.equal(elements.get('enter-vr')!.textContent,'Retry Exit VR');
   assert.equal(enters,entered);assert.equal(exits,exited);assert.equal(rollbacks,rolledBack);
   beforeEnd=()=>{};
   await latest.end();
   assert(!vr.active);assert.equal(enters,entered);assert.equal(exits,exited);assert.equal(rollbacks,rolledBack+1);
   assertFlat();
   start=async()=>{};ready=true;
  });
  await t.test('a resolved exit request waits for the renderer to release the session',async()=>{
   const exited=exits,rolledBack=rollbacks;
   await click();
   deferEndEvent=true;await click();
   assert(vr.active);assert(vr.suspended);assert.equal(exits,exited);assert.equal(camera.parent,vr.rig);
   assert.equal(rollbacks,rolledBack);
   deferEndEvent=false;await latest.end();
   assert(!vr.active);assert.equal(exits,exited+1);assert.equal(rollbacks,rolledBack+1);
   assertFlat();
  });
  await t.test('session measurements refresh at most twice per second while the guide is open',async testContext=>{
   let now=0;
   testContext.mock.method(performance,'now',()=>now);
   const baseline=statsCalls;
   await click();
   const pads=['left','right'].map(handedness=>({handedness,gamepad:{mapping:'xr-standard',axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}));
   latest.inputSources=pads;
   const render=()=>{vr.poll(frame as any);vr.update(pose,1/90);};
   render();assert.equal(statsCalls,baseline+1);assert(text.includes('48 app FPS · 72 Hz display'));
   now=499;render();assert.equal(statsCalls,baseline+1);
   now=500;render();assert.equal(statsCalls,baseline+2);
   pads[0].gamepad.buttons[5]={pressed:true,value:1};render();
   assert(!text.includes('BELLE ISLE · VR ISLAND GUIDE'));
   now=1500;render();assert.equal(statsCalls,baseline+2);
   await latest.end();
  });
  await t.test('window resize during immersive presentation changes the flat aspect only on exit',async()=>{
   await click();
   window.innerWidth=1000;window.innerHeight=750;
   assert.deepEqual(size.toArray(),[2160,2160]);
   await latest.end();
   assert(!vr.active);assert.equal(camera.parent,parent);
   assert.equal(pixelRatio,1.6);assert.deepEqual(size.toArray(),[1000,750]);
   assert.equal(camera.aspect,4/3);assert.equal(camera.fov,original.fov);assert.equal(camera.zoom,original.zoom);
   assert.notDeepEqual(camera.projectionMatrix.elements,original.projectionMatrix.elements);
  });
 }finally{
  for(const [i,name]of names.entries()){
   const descriptor=originals[i];
   if(descriptor)Object.defineProperty(globalThis,name,descriptor);
   else Reflect.deleteProperty(globalThis,name);
  }
 }
});
