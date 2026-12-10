import * as T from 'three';
import {waterBurst} from './waterBurst.mjs';
import {UnifiedRiverHydro,RiverLeapInput} from './unifiedRiverHydro.mjs';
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
import {getDisplayedWater} from './displayedWater.ts';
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
 if(!v)throw Error('Seabreacher model unavailable — retry asset preparation');
 const trim=red?null:detailCraft(v.root);
 // Faster open-river planing, without changing the confined training-basin profile.
 const h=new UnifiedRiverHydro(p.x,p.z,p.heading,{surfaceSpeedLimit:8});
 const cam=new T.PerspectiveCamera(60,1,.04,20000),dash=createZCockpit(cam);
 scene.add(cam,v.root);scene.userData.helmedSub={...home};
 const dialog=document.createElement('dialog'),css=document.createElement('style');
 dialog.id='river-pilot';
 css.textContent=`#river-pilot{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;background:none;border:0;box-shadow:none;backdrop-filter:none}
 #river-pilot::backdrop{background:transparent;backdrop-filter:none}
 body:has(#river-pilot) > :not(#game,#river-pilot,.graphics-recovery,style,script){visibility:hidden}
 #river-pilot #r-dial{top:15px;bottom:auto}`;
 let active=true,first=!!host.first,clock=host.time(0);
 const keys=new Set(),toggle=()=>first=!first;
 const burst=waterBurst(scene);
 const leapInput=new RiverLeapInput(),optics=swimOptics(scene),water=getDisplayedWater(scene);
 const bed=createAuthoredRiverBed(terrain),map=terrain.map;
 const exclusions=mappedExclusions({...map,outerIslets:map.outerIslets??[],landPolygons:map.landPolygons??[]});
 const excluded=b=>exclusions.some(({bounds,ring})=>bounds.minX<=b.maxX&&bounds.maxX>=b.minX&&bounds.minZ<=b.maxZ&&bounds.maxZ>=b.minZ&&polygonTouchesRect(ring,b));
 const wet=(x,z)=>!!water&&water.datum(x,z)===0&&!terrain.land(x,z,0);
 const surfaceSweep=(a,b)=>{
  if(!afloat(terrain,a,b))return false;
  const dist=Math.hypot(b.x-a.x,b.z-a.z),d=dist>1e-8?{x:(b.x-a.x)/dist,y:0,z:(b.z-a.z)/dist}:{x:Math.sin(b.heading),y:0,z:Math.cos(b.heading)};
  return world.trafficRay({x:a.x,y:1,z:a.z},d,dist+.01,3)==null;
 };
 const volume=createUnifiedRiverVolume({wet,bed,excluded,solidRay:terrain.raycastFlight.bind(terrain),trafficRay:world.trafficRay,surfaceSweep});
 let note='',noteUntil=0,heldLeap=false,deadMan=false,lastSkin='',lastSkinRead=-Infinity;
 const status=document.createElement('output');status.setAttribute('role','status');status.style.cssText='position:absolute;top:142px;left:50%;transform:translateX(-50%);max-width:80%;text-align:center;color:white;background:#103946ed;border-radius:8px;padding:6px;font:12px system-ui;pointer-events:none';status.hidden=true;
 const requestExit=()=>{if(h.alt>0){reset();note='Land before leaving the vessel.';noteUntil=clock+4;return;}if(h.pose.depth>.05){deadMan=true;reset();note='Surface before leaving the vessel.';noteUntil=clock+4;return;}dispose();};
 const pad=createBoatPad({kind:'river',camera:toggle,action:requestExit,allowed:()=>active&&!document.querySelector('.graphics-recovery[open]')});
 pad.d.hidden=false;pad.board.textContent=home.swimmer?'Swim':home.menu?'Island':'Berth';dialog.append(css,pad.d);document.body.append(dialog);
 dialog.oncancel=e=>{e.preventDefault();requestExit()};
 const skinReport=document.createElement('p'),retry=document.createElement('button');
 retry.type='button';retry.textContent='Retry missing skins';retry.hidden=true;retry.onclick=retryFailedSkins;
 pad.prefs.panel.querySelector('p').after(skinReport,retry);
 const jump=document.createElement('button');jump.type='button';jump.textContent='Leap · B';
 jump.title='At speed on the surface, press Leap. At 2.6 m depth or deeper, hold to power up and breach.';
 jump.style.cssText='position:absolute;left:50%;top:94px;transform:translateX(-50%);background:#103946ed;color:white;border:1px solid #72dbc9;border-radius:18px;padding:10px 18px;min-height:44px;font:bold 14px system-ui;pointer-events:auto;touch-action:none';
 dialog.append(jump,status);
 jump.onpointerdown=e=>{if(!active||pad.prefs.panel.open||e.button!==0)return;e.preventDefault();jump.setPointerCapture(e.pointerId);heldLeap=true;};
 jump.onpointerup=jump.onpointercancel=jump.onlostpointercapture=()=>{heldLeap=false;};
 jump.onkeydown=e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();heldLeap=true;}};
 jump.onkeyup=jump.onblur=()=>{heldLeap=false;};
 const reset=()=>{heldLeap=false;leapInput.reset();keys.clear();pad.reset();};
 const suspendInput=()=>{reset();if(h.pose.depth>.05)deadMan=true;};
 const listener=new AbortController();
 window.addEventListener('blur',suspendInput,{signal:listener.signal});
 window.addEventListener('pagehide',suspendInput,{signal:listener.signal});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)suspendInput()},{signal:listener.signal});
 window.addEventListener('keydown',e=>{
  if(!active||!dialog.open||document.hidden||document.querySelector('.graphics-recovery[open]')||pad.prefs.panel.open||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Space'&&e.target?.closest?.('button'))return;
  if(!['KeyW','KeyS','KeyA','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyV','KeyF','KeyQ','KeyE','KeyI','KeyK','KeyJ','KeyL','KeyZ','KeyX','KeyB','KeyG'].includes(e.code))return;
  e.preventDefault();e.stopImmediatePropagation();keys.add(e.code);
  if(!e.repeat&&e.code==='KeyV')toggle();if(!e.repeat&&e.code==='KeyF')requestExit();
 },{capture:true,signal:listener.signal});
 window.addEventListener('keyup',e=>keys.delete(e.code),{signal:listener.signal});
 dialog.showModal();
 function dispose(){
  if(!active)return;active=false;reset();optics.dispose();burst.dispose();listener.abort();dialog.close();pad.dispose();dialog.remove();
  scene.userData.waterHelm?.set(0,0,0,0);delete scene.userData.helmedSub;world.boatWake(null);scene.remove(v.root,cam);trim?.dispose();v.dispose();dash.dispose?.();exit();
 }
 const down=(...k)=>Number(k.some(i=>keys.has(i)));
 const aim=new T.Vector3(),desired=new T.Vector3(),chaseAim=new T.Vector3();
 const chaseVelocity=new T.Vector3(),aimVelocity=new T.Vector3();
 let following=false;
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
  const demand={...command,throttle:command.brake?0:command.throttle,steer:-command.steer,heave:command.dive,emergency:!airborne&&command.emergency,deadMan:!airborne&&deadMan};
  const leap=leapInput.apply(demand,h.snapshot(),heldLeap||!!down('KeyB'));
  if(leap.surfaceLeap){
   note=h.speed<3?'Reach 7 mph':volume.breachClearance(h.pose,h.speed*1.7+1)?'':'Find clear water';
   noteUntil=clock+2;if(!note&&!h.emergency){h.alt=.001;h.up=Math.min(10.5,Math.max(8.1,5.8+h.speed*.35));}
  }
  // The same controller owns horizontal, vertical, lateral and airborne poses.
  // Use fixed 60 Hz-or-smaller steps and sweep the actual height of every step.
  let hit=false;
  const steps=Math.max(1,Math.ceil(Math.max(0,dt)*60)),step=Math.max(0,dt)/steps;
  for(let n=0;n<steps;n++){
   const previousAlt=h.alt;
   const env={sample:volume.sample,breachClearance:volume.breachClearance,sweep:(a,b)=>volume.sweep(a,b,previousAlt,h.alt,h.pitch)};
   const state=h.advance(step,leap.input,env);hit||=state.collision;
   if(command.brake&&!h.alt)h.speed*=Math.exp(-3*step);
   if(hit)break;
  }
  p=h.pose;
  if(h.mode==='emergency-surface'&&!command.emergency&&!document.hidden&&(h.emergency==='manual'||h.emergency==='dead-man')){
   h.emergency=null;h.distress=false;h.mode='surface';deadMan=false;
  }
  water?.forView(clock,p.x,p.z);
  const s=surfaced(h.snapshot(),h,dt,clock,(x,z)=>water?.height(x,z)||0);
  const x=Math.sin(p.heading),z=Math.cos(p.heading);
  burst(p,dt,airborne!==!!s.alt,s.alt,s.pitch,water?.height(p.x,p.z)||0,s);
  jump.textContent=s.alt?'Air · '+s.alt.toFixed(1)+' m':h.recovery?'Splash':leapInput.armed?'Powered rise': 'Leap · B';
  const message=leapInput.reason||note&&clock<noteUntil&&note||(command.dive>0&&s.depthLimit<=.05?'Diving unavailable here · move into clear water.':'');if(status.textContent!==message){status.textContent=message;status.hidden=!message;}
  v.apply(s,s.heave,dt,clock,first,false,leap.input);trim?.update();
  if(!red)v.root.visible=!first;dash.update(s,!red&&first);
  cam.up.set(0,1,0);cam.aspect=r.domElement.clientWidth/r.domElement.clientHeight;
  if(first){
   following=false;
   v.root.updateMatrixWorld(true);
   const chassis=v.root.children[0];chassis.localToWorld(cam.position.set(0,.30,red?.03:.65));
   chassis.localToWorld(aim.set(0,-.77,8.4));if(!reduced)cam.up.transformDirection(chassis.matrixWorld);cam.fov=72;
  }else{
   aim.set(p.x,.31+s.heave-p.depth,p.z);
   desired.set(p.x-x*7,2.4+s.heave-p.depth,p.z-z*7);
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
  cam.lookAt(first?aim:chaseAim);cam.updateProjectionMatrix();cam.updateMatrixWorld();
  world.boatWake(s.alt||p.depth>.55?null:{x:p.x,z:p.z,dx:x,dz:z,width:1.7,length:9,
   power:Math.min(1.2,Math.abs(h.speed)/h.surfaceSpeedLimit*
    (.8+.3*Math.abs(s.yawRate||0)+.25*Math.abs(s.pitch||0)))});
  scene.userData.waterHelm?.set(p.x,p.z,first&&p.depth<.5?x:0,first&&p.depth<.5?z:0);
  world.update(clock,p.x,p.z,cam);
  const localSurface=water?.height(cam.position.x,cam.position.z)??0,under=cam.position.y<localSurface-.05&&wet(cam.position.x,cam.position.z);
  if(under)optics.begin(cam.position,reduced?0:clock,localSurface);
  try{r.render(scene,cam);}finally{if(under)optics.end();}
  dialog.wave={alt:s.alt,mode:s.mode,y:s.heave,pitch:s.pitch,roll:s.roll,impact:s.slamLevel,speed:s.speed,depth:p.depth,x:p.x,z:p.z,first};
  pad.paint({speed:h.speed,max:h.surfaceSpeedLimit,title:s.emergency?'RECOVERY':hit?'CONTACT':s.alt?'AIR':h.recovery?'SPLASH':p.depth>.1?'DEPTH '+p.depth.toFixed(1)+' m':s.slamLevel>.28?'IMPACT':'SURFACE',danger:hit||!!s.emergency,
    info:(red?'No. 21':'Silver sub')+' · '+p.depth.toFixed(1)+' / '+s.depthLimit.toFixed(1)+' m depth · '+Math.round(Math.hypot(p.x-home.x,p.z-home.z))+' m from pier',first});
  const mode=p.depth>.1?'submerged':s.alt?'airborne':'surface';if(dialog.dataset.waterMode!==mode)dialog.dataset.waterMode=mode;if(!dialog.dataset.depthSource)dialog.dataset.depthSource='authored-game-bed';
 }};
}
