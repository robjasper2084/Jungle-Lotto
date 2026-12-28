import {RiverExpedition,RIVER_DOCK,RIVER_DOME,stationClear,serviceVessel} from './seabreacherZRiverStation.mjs';
import {createObservatory,nearbyFish} from './seabreacherZObservatory.mjs';
import {explorerPanel} from './seabreacherZExplorerPanel.mjs';
import {VehicleMirrors} from './liveMirrors.ts';
import {diveViews,installWaterViews,viewIndex} from './waterCamera.ts';
import * as T from 'three';
import {marineConsole} from './marineConsole.mjs';
import {waterBurst} from './waterBurst.mjs';
import {createRiverSpray} from './riverSpray.mjs';
import {RiverLeapInput} from './unifiedRiverHydro.mjs';
import {AcrobaticRiverHydro} from './acrobaticRiverHydro.mjs';
import {RiverHullMotion} from './riverHullMotion.mjs';
import {getDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';
import {aquaticCameraModes,aquaticCameraLabels,nextAquaticCamera,availableAquaticCamera} from './aquaticAttitude.mjs';
import {installAquaticGyro} from './aquaticGyro.mjs';
import {createUnifiedRiverVolume} from './unifiedRiverVolume.mjs';
import {createAuthoredRiverBed} from './authoredRiverBed.ts';
import {mappedExclusions,polygonTouchesRect} from './seabreacherZGeography.mjs';
import {swimOptics} from './swimOptics.ts';
import {skinStatus,retryFailedSkins} from './zSkins.mjs';
import {springFollow} from './zCameraSpring.mjs';
import {surfaced} from './zFloat.mjs';
import {createBoatPad} from './racePad.mjs';
import {createSeabreacherZVisual} from './seabreacherZVisual.mjs';
import {detailCraft} from './zDetail.mjs';
import {liveZ} from './zLive.mjs';
import {createZCockpit} from './seabreacherZInteriors.mjs';
import {getDisplayedWater,selectRiverHullView} from './displayedWater.ts';
export function afloat(terrain,p,q){
 const r=3;
 if(p.depth!==0||q.depth!==0||terrain.land(q.x,q.z,0))return false;
 for(let k=0;k<8;k++){
  const a=k*Math.PI/4;
  if(terrain.land(q.x+Math.sin(a)*r,q.z+Math.cos(a)*r,0))return false;
 }
 const dist=Math.hypot(q.x-p.x,q.z-p.z),d=dist>1e-8?
  {x:(q.x-p.x)/dist,y:0,z:(q.z-p.z)/dist}:{x:Math.sin(q.heading),y:0,z:Math.cos(q.heading)};
 for(const y of [.42,1.35])if(terrain.raycastFlight({x:p.x,y,z:p.z},d,dist+.01,r)!==null)return false;
 return true;
}

export function launchPoint(terrain,berth,kind){
 // Find the first open berth exit, never spawn on a pier or submerged.
 for(const dist of [0,4,9,14,19,25,35,50,67]){
  const {heading:h,x,z}=berth,p={x:x+dist*Math.sin(h),z:z+dist*Math.cos(h),heading:h,kind,depth:0};
  if(afloat(terrain,p,p))return p;
 }
}
export function riverPilot(host,p,home,exit){
 const {scene,world,terrain}=host,red=p.kind==='red',v=red?liveZ():createSeabreacherZVisual();
 if(!v)throw Error('Sea Creature model unavailable — retry asset preparation');
 const trim=red?null:detailCraft(v.root);
 const river=!!host.riverOptics;
 // Reuse the submarine's lamp mounts. The river pass projects both beams
 // without changing the island's light count. Keep the lab rig independent.
 if(river)v.root.traverse(o=>{if(o.isSpotLight)o.visible=false;});
 const survey={body:v.root.children[0],power:0,
  left:v.root.getObjectByName(red?'LampL':'Observation lamp -1'),
  right:v.root.getObjectByName(red?'LampR':'Observation lamp 1')};
 const h=river?new RiverHullMotion(p.x,p.z,p.heading,getDetroitRiverEnvironment(scene).current):
  new AcrobaticRiverHydro(p.x,p.z,p.heading,{surfaceSpeedLimit:8});
 const cam=new T.PerspectiveCamera(60,1,.04,20000),dash=createZCockpit(cam);
 const mirrors=new VehicleMirrors();
 scene.add(cam,v.root);scene.userData.helmedSub={...home};
 const dialog=document.createElement('dialog'),css=document.createElement('style');
 dialog.id='river-pilot';
 dialog.dataset.craft=red?'red':'silver';
 css.textContent=`#river-pilot{touch-action:none;position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;background:none;border:0;box-shadow:none;backdrop-filter:none}
 #river-pilot::backdrop{background:transparent;backdrop-filter:none}
 body:has(#river-pilot) > :not(#game,#river-pilot,.graphics-recovery,style,script){visibility:hidden}
 #river-pilot .river-center{position:absolute;right:12px;top:max(76px,9vh);min-height:44px;padding:8px;background:#103946ed;color:white;border:1px solid #72dbc9;border-radius:12px;touch-action:none}
 @media(max-width:580px) and (orientation:portrait){
  #river-pilot #r-pad.free #r-dial{top:146px;bottom:auto}
  #river-pilot .river-center{top:76px;max-width:27vw}
  #river-pilot>output{top:230px!important}
 }
 @media(max-height:560px){#river-pilot .river-center{top:12px;right:8px}}`;
 let active=true,first=!!host.first,clock=host.time(0),cameraMode=first?'cockpit':'chase',effectiveMode=cameraMode;
 let acrobatic=false,levelOnBreach=true,haptics=true,lookYaw=0,lookPitch=0,orbitAngle=.85,orbitElevation=.28,lastImpact=false;
 let manualOrbit=false,zoom=1,pan=0,tilt=0;
 const keys=new Set(),resetLook=()=>{lookYaw=lookPitch=pan=tilt=0;orbitAngle=.85;orbitElevation=.28;manualOrbit=false;zoom=1;};
 const recenter=()=>{resetLook();following=false;gyro.reset();if(cameraMode==='orbit'){manualOrbit=true;orbitAngle=p.heading+Math.PI;}};
 const toggle=()=>setCameraMode(nextAquaticCamera(cameraMode));
 const burst=river?createRiverSpray(scene):waterBurst(scene);
 const leapInput=new RiverLeapInput(),optics=river?null:swimOptics(scene),water=getDisplayedWater(scene);
 const bed=createAuthoredRiverBed(terrain,world.riverExploration?.bed),map=terrain.map;
 const exclusions=mappedExclusions({...map,outerIslets:map.outerIslets??[],landPolygons:map.landPolygons??[]});
 const excluded=b=>exclusions.some(({bounds,ring})=>bounds.minX<=b.maxX&&bounds.maxX>=b.minX&&bounds.minZ<=b.maxZ&&bounds.maxZ>=b.minZ&&polygonTouchesRect(ring,b));
 const wet=(x,z)=>!!water&&water.datum(x,z)===0&&!terrain.land(x,z,0);
 const surfaceSweep=(a,b)=>{
  if(!afloat(terrain,a,b))return false;
  const dist=Math.hypot(b.x-a.x,b.z-a.z),d=dist>1e-8?{x:(b.x-a.x)/dist,y:0,z:(b.z-a.z)/dist}:{x:Math.sin(b.heading),y:0,z:Math.cos(b.heading)};
  return world.trafficRay({x:a.x,y:1,z:a.z},d,dist+.01,3)==null;
 };
 const volume=createUnifiedRiverVolume({wet,bed,excluded,solidRay:terrain.raycastFlight.bind(terrain),trafficRay:world.trafficRay,surfaceSweep});
 const expedition=new RiverExpedition(volume);
 let station,lastFishCheck=-Infinity;
 const sample=(x,z)=>{
  const water=volume.sample(x,z);
  if(water&&expedition.observe)water.fishNear=expedition.fish;
  return water;
 };
 const dock=()=>expedition.available&&!h.collision?RIVER_DOCK:null;
 const electronics=marineConsole(cam,v.root.children[0],dialog,red,volume);
 let note='',noteUntil=0,heldLeap=false,deadMan=false,lastSkin='',lastSkinRead=-Infinity;
 const status=document.createElement('output');status.setAttribute('role','status');status.style.cssText='position:absolute;top:142px;left:50%;transform:translateX(-50%);max-width:80%;text-align:center;color:white;background:#103946ed;border-radius:8px;padding:6px;font:12px system-ui;pointer-events:none';status.hidden=true;
 const requestExit=()=>{if(expedition.walk){explorer.returnAboard();return;}if(h.alt>0){reset();note='Land before leaving the vessel.';noteUntil=clock+4;return;}if(h.pose.depth>.05){deadMan=true;reset();note='Surface before leaving the vessel.';noteUntil=clock+4;return;}dispose();};
 const pad=createBoatPad({kind:'river',camera:toggle,action:requestExit,
  mainMenu:host.mainMenu?()=>finish(host.mainMenu):undefined,
  allowed:()=>active&&!document.querySelector('.graphics-recovery[open]'),vibrate:()=>haptics});
 pad.d.hidden=false;pad.board.textContent=home.swimmer?'Swim':home.menu?'Island':'Berth';dialog.append(css,pad.d);document.body.append(dialog);
 dialog.oncancel=e=>{e.preventDefault();requestExit()};
 const skinReport=document.createElement('p'),retry=document.createElement('button');
 retry.type='button';retry.textContent='Retry missing skins';retry.hidden=true;retry.onclick=retryFailedSkins;
 pad.prefs.panel.querySelector('p').after(skinReport,retry);
 const options=document.createElement('fieldset');options.style.cssText='border:1px solid #63969f;border-radius:8px;margin:8px 0;padding:8px';
 options.innerHTML='<legend>Aquatic stunt & camera settings</legend><label><input type="checkbox" name="acro"> Acrobatic Mode · raw controls</label><label><input type="checkbox" name="level" checked> Level hull at breach</label><label><input type="checkbox" name="haptic" checked> Impact vibration</label><label>Camera <select name="camera"></select></label><p>Acrobatic Mode bypasses extra stabilization, but hull inertia and collision checks remain. Periscope is available only near the surface. Use C to recenter.</p>';
 pad.prefs.panel.querySelector('p').before(options);
 const opt=n=>options.querySelector('[name="'+n+'"]'),select=opt('camera'),cameraButton=pad.d.querySelector('#r-camera');
 for(const mode of aquaticCameraModes){const item=document.createElement('option');item.value=mode;item.textContent=aquaticCameraLabels[mode];select.append(item);}
 const showView=installWaterViews(pad.d,diveViews,mode=>{if(active&&!pad.prefs.panel.open)setCameraMode(mode);});
 function setCameraMode(mode){if(!aquaticCameraModes.includes(mode))return;cameraMode=mode;select.value=mode;resetLook();syncCameraLabel();}
 function syncCameraLabel(){showView(cameraMode);const label=aquaticCameraLabels[cameraMode];cameraButton.querySelector('span').textContent=cameraMode==='orbit'?'Orbit':cameraMode==='follow'?'Follow':label;cameraButton.setAttribute('aria-label','Current view '+label+'. Cycle aquatic camera (V).');}
 select.onchange=()=>setCameraMode(select.value);select.value=cameraMode;syncCameraLabel();
 try{const saved=JSON.parse(localStorage.getItem('belle-aquatic-stunts-v1')||'null');if(saved){acrobatic=saved.acrobatic===true;levelOnBreach=saved.levelOnBreach!==false;haptics=saved.haptics!==false;}}catch{}
 opt('acro').checked=acrobatic;opt('level').checked=levelOnBreach;opt('haptic').checked=haptics;
 const change=()=>{acrobatic=opt('acro').checked;levelOnBreach=opt('level').checked;haptics=opt('haptic').checked;reset();try{localStorage.setItem('belle-aquatic-stunts-v1',JSON.stringify({acrobatic,levelOnBreach,haptics}));}catch{}};
 opt('acro').onchange=opt('level').onchange=opt('haptic').onchange=change;
 const gyro=installAquaticGyro(pad.prefs.panel,()=>!active||pad.prefs.panel.open||!dialog.open||document.hidden||!!document.querySelector('.graphics-recovery[open]'),()=>acrobatic);
 const lookPad=document.createElement('button');lookPad.type='button';lookPad.className='river-center';
 lookPad.textContent='Recenter · C';lookPad.title='Drag the scene to look around. Scroll to zoom. Press C to recenter.';
 lookPad.onclick=recenter;dialog.append(lookPad);
 let lookPointer=null,lastLookX=0,lastLookY=0;
 const adjustLook=(x,y)=>{
  if(cameraMode==='orbit'){orbitAngle+=x;orbitElevation=T.MathUtils.clamp(orbitElevation+y,-.85,1.2);}
  else{lookYaw+=x;lookPitch=T.MathUtils.clamp(lookPitch+y,-1.1,1.1);}
 };
 // Capture only open water. Steering, throttle and buttons retain their own pointers.
 const openView=e=>e.target===dialog||e.target===pad.d;
 dialog.onpointerdown=e=>{
  if(!openView(e)||lookPointer!==null||e.button!==0||pad.prefs.panel.open)return;
  e.preventDefault();lookPointer=e.pointerId;lastLookX=e.clientX;lastLookY=e.clientY;dialog.setPointerCapture(e.pointerId);
 };
 dialog.onpointermove=e=>{
  if(e.pointerId!==lookPointer||pad.prefs.panel.open)return;
  const dx=(e.clientX-lastLookX)*Math.max(.0075,Math.PI/Math.max(240,dialog.clientWidth*.58));
  const dy=(e.clientY-lastLookY)*.006;
  lastLookX=e.clientX;lastLookY=e.clientY;
  if(effectiveMode==='chase'){
   pan-=dx;tilt=T.MathUtils.clamp(tilt+dy,-.78,1.04);following=false;
  }else if(effectiveMode==='orbit'){manualOrbit=true;adjustLook(-dx,dy);}
  else adjustLook(dx,-dy);
 };
 dialog.onpointerup=dialog.onpointercancel=dialog.onlostpointercapture=e=>{if(e.pointerId===lookPointer)lookPointer=null;};
 dialog.onwheel=e=>{
  if(e.ctrlKey||!openView(e)||pad.prefs.panel.open||!['orbit','chase'].includes(effectiveMode))return;
  e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(e.deltaY*(e.deltaMode?.035:.001)),.65,1.75);
 };
 lookPad.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code))return;
  e.preventDefault();manualOrbit=true;
  adjustLook(e.code==='ArrowLeft'?-.12:e.code==='ArrowRight'?.12:0,e.code==='ArrowUp'?-.10:e.code==='ArrowDown'?.10:0);
 };

 const jump=document.createElement('button');jump.type='button';jump.textContent='Leap · B';
 jump.title='At speed on the surface, press Leap. At 2.6 m depth or deeper, hold to power up and breach.';
 jump.style.cssText='position:absolute;left:50%;top:94px;transform:translateX(-50%);background:#103946ed;color:white;border:1px solid #72dbc9;border-radius:18px;padding:10px 18px;min-height:44px;font:bold 14px system-ui;pointer-events:auto;touch-action:none';
 jump.className='river-leap';dialog.append(jump,status);
 jump.onpointerdown=e=>{if(!active||pad.prefs.panel.open||e.button!==0)return;e.preventDefault();jump.setPointerCapture(e.pointerId);heldLeap=true;};
 jump.onpointerup=jump.onpointercancel=jump.onlostpointercapture=()=>{heldLeap=false;};
 jump.onkeydown=e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();heldLeap=true;}};
 jump.onkeyup=jump.onblur=()=>{heldLeap=false;};
 const reset=()=>{heldLeap=false;lookPointer=null;leapInput.reset();keys.clear();pad.reset();gyro.reset();};
 const explorer=explorerPanel(dialog,expedition,h,reset,()=>acrobatic);
 const suspendInput=()=>{reset();expedition.reset();if(h.pose.depth>.05)deadMan=true;};
 const listener=new AbortController();
 window.addEventListener('blur',suspendInput,{signal:listener.signal});
 window.addEventListener('pagehide',suspendInput,{signal:listener.signal});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)suspendInput()},{signal:listener.signal});
 window.addEventListener('keydown',e=>{
  if(e.target?.closest?.('#ride-radio')&&!['KeyW','KeyA','KeyS','KeyD'].includes(e.code))return;
  if(!active||!dialog.open||document.hidden||document.querySelector('.graphics-recovery[open]')||pad.prefs.panel.open||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.target?.closest?.('input,select,textarea,[contenteditable=true]'))return;
  if(e.code==='KeyH'){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)explorer.toggle();return;}
  if(expedition.walk&&!['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyG','KeyF'].includes(e.code))return;
  const index=viewIndex(e);
  if(index>=0){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)setCameraMode(diveViews[index]);return;}
  if(e.target===lookPad&&['Space','Enter','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code))return;
  if(e.code==='Space'&&e.target?.closest?.('button'))return;
  if(first&&e.code==='KeyN'){
   e.preventDefault();e.stopImmediatePropagation();
   if(!e.repeat)electronics.cycleRange();
   return;
  }
  if(!['KeyW','KeyS','KeyA','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyV','KeyF','KeyQ','KeyE','KeyI','KeyK','KeyJ','KeyL','KeyZ','KeyX','KeyB','KeyG','KeyC'].includes(e.code))return;
  e.preventDefault();e.stopImmediatePropagation();keys.add(e.code);
  if(!e.repeat&&e.code==='KeyV')toggle();if(!e.repeat&&e.code==='KeyC')recenter();if(!e.repeat&&e.code==='KeyF')requestExit();
 },{capture:true,signal:listener.signal});
 window.addEventListener('keyup',e=>keys.delete(e.code),{signal:listener.signal});
 dialog.showModal();
 // Ending the ride from Main menu must not reopen the marina or start swimming.
 function dispose(){finish(exit);}
 function finish(after){
  if(!active)return;active=false;reset();explorer.dispose();station?.dispose();mirrors.dispose();electronics.dispose();gyro.dispose();optics?.dispose();burst.dispose();listener.abort();dialog.close();pad.dispose();dialog.remove();
  host.boat?.endSubWake();world.riverExploration?.silence();
  scene.userData.waterHelm?.set(0,0,0,0);delete scene.userData.helmedSub;world.boatWake(null);scene.remove(v.root,cam);trim?.dispose();v.dispose();dash.dispose?.();after();
 }
 const down=(...k)=>Number(k.some(i=>keys.has(i)));
 const aim=new T.Vector3(),desired=new T.Vector3(),chaseAim=new T.Vector3();
 const chaseVelocity=new T.Vector3(),aimVelocity=new T.Vector3();
 let following=false,previousCamera='';
 const hullCenter=new T.Vector3(),camRay=new T.Vector3(),hullUp=new T.Vector3(),lookDirection=new T.Vector3(),headRotation=new T.Quaternion(),headEuler=new T.Euler(0,0,0,'YXZ');
 const clip=(origin,point)=>{camRay.copy(point).sub(origin);const length=camRay.length();if(length<.01)return;camRay.multiplyScalar(1/length);const a=terrain.raycastFlight(origin,camRay,length,.15),b=world.trafficRay(origin,camRay,length,.15),hit=Math.min(a??Infinity,b??Infinity);if(hit<length)point.copy(origin).addScaledVector(camRay,Math.max(.15,hit-.2));};
 const constrainBed=point=>{if(wet(point.x,point.z)){const floor=volume.bedAt(point.x,point.z);if(Number.isFinite(floor))point.y=Math.max(-floor+.35,point.y);}};
 return {get active(){return active},dispose,suspendInput,frame(r,dt,reduced){
  if(document.hidden||document.querySelector('.graphics-recovery[open]')){suspendInput();return;}
  if(performance.now()-lastSkinRead>500){lastSkinRead=performance.now();const skins=skinStatus(),skinText=skins.map(s=>s.name+' '+s.status).join(' · ');if(skinText!==lastSkin){lastSkin=skinText;skinReport.textContent='Skins: '+(skinText||'pending');retry.hidden=!skins.some(s=>s.status==='failed');dialog.dataset.skinStatus=JSON.stringify(skins);}}
  if(pad.prefs.panel.open){reset();return;}
  clock=host.time(dt);
  const pitch=down('KeyI')-down('KeyK');
  const command=pad.read({throttle:down('KeyW','ArrowUp')-down('KeyS','ArrowDown'),
   steer:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),brake:!!down('Space'),
   dive:down('KeyQ')-down('KeyE'),pitch:pitch||undefined,side:down('KeyL')-down('KeyJ'),roll:down('KeyX')-down('KeyZ'),emergency:!!down('KeyG')});
  const airborne=h.alt>0;
  const motion=gyro.read();adjustLook(motion.lookYaw,motion.lookPitch);
  const pilotGyro=acrobatic&&(airborne||h.pose.depth>=1.25),gyroYaw=pilotGyro?motion.yaw:0,gyroPitch=pilotGyro?motion.pitch:0;
  const demand={...command,throttle:command.brake?0:command.throttle,steer:Math.max(-1,Math.min(1,-command.steer+gyroYaw)),pitch:gyroPitch?Math.max(-1,Math.min(1,(command.pitch||0)+gyroPitch)):command.pitch,heave:command.dive,emergency:!airborne&&command.emergency,deadMan:!airborne&&deadMan,acrobatic,rawStunts:acrobatic,levelOnBreach};
  if(expedition.observe&&(clock-lastFishCheck>=.18||clock<lastFishCheck)){
   lastFishCheck=clock;expedition.fish=nearbyFish(world.aquaticPools,h.pose);
  }
  const snapshot=h.snapshot(),jumping=!h.docked&&(heldLeap||!!down('KeyB'));
  const helm=expedition.helm(snapshot,demand,dt,jumping);
  const leap=leapInput.apply(helm,snapshot,jumping);
  if(leap.surfaceLeap){
   note=h.speed<3?'Reach 7 mph':volume.breachClearance(h.pose,h.speed*1.7+1)?'':'Find clear water';
   noteUntil=clock+2;
   if(!note&&!h.emergency){
    if(river)h.surfaceLaunch(acrobatic);
    else{h.alt=.001;h.up=Math.min(10.5,Math.max(8.1,5.8+h.speed*.35));}
   }
  }
  // The same controller owns horizontal, vertical, lateral and airborne poses.
  // Use fixed 60 Hz-or-smaller steps and sweep the actual height of every step.
  let hit=false;
  const steps=Math.max(1,Math.ceil(Math.max(0,dt)*60)),step=Math.max(0,dt)/steps;
  for(let n=0;n<steps;n++){
   const previousAlt=h.alt;
   const env={sample,dock,breachClearance:volume.breachClearance,sweep:(a,b)=>
    (!expedition.available||stationClear(a,b,previousAlt,h.alt,h.pitch,h.sweepExtent))&&
    volume.sweep(a,b,previousAlt,h.alt,h.pitch,h.sweepExtent)};
   const state=h.advance(step,leap.input,env);hit||=state.collision;
   if(leap.input.brake&&!h.alt)h.speed*=Math.exp(-3*step);
   serviceVessel(h,step);
   if(hit)break;
  }
  p=h.pose;
  if(h.mode==='emergency-surface'&&!command.emergency&&!document.hidden&&(h.emergency==='manual'||h.emergency==='dead-man')){
   h.emergency=null;h.distress=false;h.mode='surface';deadMan=false;
  }
  if(river&&water)selectRiverHullView(scene,water,clock,p.x,p.z);
  else water?.forView(clock,p.x,p.z);
  const s=surfaced(h.snapshot(),h,dt,clock,(x,z)=>water?.height(x,z)||0);
  expedition.after(s,hit);explorer.update(s,clock);
  const visiting=!!expedition.walk;
  if(expedition.available){
   const near=Math.hypot(p.x-RIVER_DOME.x,p.z-RIVER_DOME.z)<110;
   if(near&&!station)station=createObservatory(scene);
   if(station)station.root.visible=near;
  }
  if(river)h.contact(s);
  const x=Math.sin(p.heading),z=Math.cos(p.heading);
  burst(p,dt,airborne!==!!s.alt,s.alt,s.pitch,water?.height(p.x,p.z)||0,s,reduced);
  jump.textContent=s.alt?'Air · '+s.alt.toFixed(1)+' m':h.recovery?'Splash':leapInput.armed?'Powered rise': 'Leap · B';
  effectiveMode=visiting?'station':availableAquaticCamera(cameraMode,p.depth,s.alt);
  if(effectiveMode==='periscope'){
   const height=(water?.height(p.x,p.z)??0)+.38,origin={x:p.x,y:s.heave-p.depth,z:p.z},distance=Math.max(0,height-origin.y),up={x:0,y:1,z:0};
   if(terrain.raycastFlight(origin,up,distance,.15)!=null||world.trafficRay(origin,up,distance,.15)!=null)effectiveMode='chase';
  }
  first=effectiveMode==='cockpit';
  const message=visiting?'':s.mode==='emergency-hold'?'Ascent blocked. Waiting for clearance.':
   s.mode==='emergency-surface'&&['battery','oxygen','co2'].includes(s.emergency)?'Restoring reserves at the surface.':
   leapInput.reason||note&&clock<noteUntil&&note||(command.dive>0&&s.depthLimit<=.05?'Diving unavailable here · move into clear water.':cameraMode!==effectiveMode?'Periscope needs shallow, unobstructed surface access · chase view temporarily active.':'');if(status.textContent!==message){status.textContent=message;status.hidden=!message;}
  v.apply(s,s.heave,dt,clock,first,false,leap.input);trim?.update();
  survey.power=s.light==='survey'?3:s.light==='dim'?.66:0;
  if(s.attitude){v.root.quaternion.fromArray(s.attitude);const body=v.root.children[0];body.rotation.x=0;body.rotation.z=0;}
  if(previousCamera!==effectiveMode){following=false;previousCamera=effectiveMode;}
  const impact=!!s.recovery;if(impact&&!lastImpact&&haptics&&!reduced){try{navigator.vibrate?.(s.impactIntensity>.6?[35,25,50]:25);}catch{}}lastImpact=impact;
  if(!red)v.root.visible=!first;dash.update(s,!red&&first);
  cam.up.set(0,1,0);cam.aspect=r.domElement.clientWidth/r.domElement.clientHeight;
  if(!red)dash.root.position.z=-Math.max(0,Math.min(.36,(.78-cam.aspect)*1.1));
  electronics.update(first,s,p,reduced);
  if(visiting){
   following=false;station.view(expedition.walk,cam,aim,s,clock);
  }else if(first){
   following=false;
   v.root.updateMatrixWorld(true);
   const chassis=v.root.children[0];chassis.localToWorld(cam.position.set(0,.30,red?.03:.65));
   chassis.localToWorld(aim.set(0,-.77,8.4));if(!reduced)cam.up.transformDirection(chassis.matrixWorld);cam.fov=72;
  }else if(effectiveMode==='follow'){
   following=false;v.root.updateMatrixWorld(true);const chassis=v.root.children[0];v.root.getWorldPosition(hullCenter);
   chassis.localToWorld(cam.position.set(0,1.35,-7.2));chassis.localToWorld(aim.set(0,.35,1.2));if(!reduced)cam.up.transformDirection(chassis.matrixWorld);
   constrainBed(cam.position);clip(hullCenter,cam.position);cam.fov=68;
  }else if(effectiveMode==='periscope'){
   following=false;v.root.getWorldPosition(hullCenter);cam.position.set(p.x,(water?.height(p.x,p.z)??0)+.38,p.z);
   clip(hullCenter,cam.position);const a=p.heading+lookYaw;aim.set(cam.position.x+Math.sin(a)*30,cam.position.y,cam.position.z+Math.cos(a)*30);cam.fov=54;
  }else if(effectiveMode==='orbit'){
   following=false;if(!reduced&&!manualOrbit)orbitAngle+=dt*.28;v.root.getWorldPosition(hullCenter);aim.copy(hullCenter);
   const radius=(p.depth>1.25?7.8:10.5)*zoom;cam.position.set(aim.x+Math.sin(orbitAngle)*Math.cos(orbitElevation)*radius,aim.y+Math.sin(orbitElevation)*radius,aim.z+Math.cos(orbitAngle)*Math.cos(orbitElevation)*radius);
   if(p.depth>1.25)cam.position.y=Math.min(cam.position.y,(water?.height(cam.position.x,cam.position.z)??0)-.23);
   constrainBed(cam.position);clip(hullCenter,cam.position);cam.fov=65;
  }else{
   aim.set(p.x,.31+s.heave-p.depth,p.z);
   const underwater=river?T.MathUtils.smoothstep(p.depth,.55,2.25):0;
   const distance=(7-2*underwater)*zoom,azimuth=p.heading+pan;
   const horizontal=distance*Math.cos(tilt);
   desired.set(p.x-Math.sin(azimuth)*horizontal,2.4-1.37*underwater+s.heave-p.depth+distance*Math.sin(tilt),p.z-Math.cos(azimuth)*horizontal);
   constrainBed(desired);
   if(p.depth>1.25){const floor=volume.bedAt(desired.x,desired.z);desired.y=Math.min((water?.height(desired.x,desired.z)??0)-.23,desired.y);if(Number.isFinite(floor))desired.y=Math.max(-floor+.35,desired.y);}
   const d=desired.clone().sub(aim),length=d.length();d.normalize();
   const contact=terrain.raycastFlight(aim,d,length,.15);
   if(contact!=null)desired.copy(aim).addScaledVector(d,Math.max(.25,contact-.2));
   if(!following){
    cam.position.copy(desired);chaseAim.copy(aim);
    chaseVelocity.set(0,0,0);aimVelocity.set(0,0,0);following=true;
   }else{
    springFollow(cam.position,desired,chaseVelocity,dt,.19,24);
    springFollow(chaseAim,aim,aimVelocity,dt,.15,24);
   }
   // Recheck the lagged camera against terrain; the spring itself must not
   // interpolate the camera through shoreline structures.
   const ray=cam.position.clone().sub(chaseAim),rayLength=ray.length();
   if(rayLength>.01){
    ray.multiplyScalar(1/rayLength);
    const obstruction=terrain.raycastFlight(chaseAim,ray,rayLength,.15);
    if(obstruction!=null)cam.position.copy(chaseAim).addScaledVector(ray,Math.max(.25,obstruction-.2));
   }
   cam.fov=58;
  }
  if(station?.root.visible&&!visiting&&!first){v.root.getWorldPosition(hullCenter);station.clip(hullCenter,cam.position);}
  const focus=effectiveMode==='chase'?chaseAim:aim;
  lookDirection.copy(focus).sub(cam.position).normalize();if(Math.abs(lookDirection.dot(cam.up))>.9995){hullUp.set(1,0,0);if(Math.abs(lookDirection.dot(hullUp))>.99)hullUp.set(0,0,1);cam.up.copy(hullUp);}
  cam.lookAt(focus);if(first||effectiveMode==='follow'||effectiveMode==='chase'){headEuler.set(lookPitch,lookYaw,0);headRotation.setFromEuler(headEuler);cam.quaternion.multiply(headRotation);}
  cam.updateProjectionMatrix();cam.updateMatrixWorld();
  const foam=river&&!reduced?Math.min(1,s.sprayIntensity):0;
  world.boatWake(s.alt||p.depth>.55?null:{x:p.x,z:p.z,dx:x,dz:z,width:1.7+.7*foam,length:9+8*foam,
   power:Math.min(1.2+.5*foam,Math.abs(h.speed)/h.surfaceSpeedLimit*
    (.8+.74*foam+.3*Math.abs(s.yawRate||0)+.25*Math.abs(s.pitch||0)))});
  scene.userData.waterHelm?.set(p.x,p.z,first&&p.depth<.5?x:0,first&&p.depth<.5?z:0);
  world.update(clock,p.x,p.z,cam);
  host.boat?.updateSubWake(dt,p,h.speed,s.alt,reduced,s.sprayIntensity,s.yawRate);
  mirrors.bind(red?v.root.children[0]:dash.root,red?'red':'silver');
  if(river)host.riverOptics.render(r,cam,()=>r.render(scene,cam),survey);
  else{
   const localSurface=water?.height(cam.position.x,cam.position.z)??0,under=cam.position.y<localSurface-.05&&wet(cam.position.x,cam.position.z);
   if(under)optics.begin(cam.position,reduced?0:clock,localSurface);
   try{r.render(scene,cam);}finally{if(under)optics.end();}
  }
  if(!visiting)mirrors.draw(r,scene,cam,{x:p.x,y:v.root.position.y,z:p.z,headingY:p.heading});
  dialog.wave={pan,tilt,zoom,orbitAngle,manualOrbit,alt:s.alt,mode:s.mode,y:s.heave,pitch:s.pitch,roll:s.roll,impact:s.slamLevel,speed:s.speed,depth:p.depth,x:p.x,z:p.z,first,attitude:s.attitude,angularVelocity:s.angularVelocity,inverted:s.inverted,camera:effectiveMode};
  Object.assign(dialog.wave,{docked:s.docked,light:s.light,emergency:s.emergency,hold:expedition.hover,trim:expedition.trim,walk:expedition.walk});
  pad.paint({speed:h.speed,max:h.surfaceSpeedLimit,title:s.emergency?'RECOVERY':hit?'CONTACT':s.docked?'DOCKED':s.alt?'AIR':h.recovery?'SPLASH':p.depth>.1?'DEPTH '+p.depth.toFixed(1)+' m':s.slamLevel>.28?'IMPACT':'SURFACE',danger:hit||!!s.emergency,
    info:(red?'Sea Creature':'Detroit Rise')+' · '+p.depth.toFixed(1)+' / '+s.depthLimit.toFixed(1)+' m depth · '+Math.round(Math.hypot(p.x-home.x,p.z-home.z))+' m from pier · '+(visiting?'Observatory':aquaticCameraLabels[effectiveMode])+(s.inverted?' · INVERTED':''),first});
  if(dialog.dataset.camera!==effectiveMode)dialog.dataset.camera=effectiveMode;if(dialog.dataset.acrobatic!==String(acrobatic))dialog.dataset.acrobatic=String(acrobatic);
  const mode=p.depth>.1?'submerged':s.alt?'airborne':'surface';if(dialog.dataset.waterMode!==mode)dialog.dataset.waterMode=mode;if(!dialog.dataset.depthSource)dialog.dataset.depthSource='authored-game-bed';
 }};
}
