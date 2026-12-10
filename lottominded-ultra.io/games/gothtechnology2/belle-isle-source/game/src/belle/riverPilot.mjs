import * as T from 'three';
import {waterBurst} from './waterBurst.mjs';
import {HydroZ} from './zHydro.mjs';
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
 const trim=red?null:detailCraft(v.root);
 // Faster open-river planing, without changing the confined training-basin profile.
 const h=new HydroZ(p.x,p.z,p.heading,{surfaceSpeedLimit:8});
 const cam=new T.PerspectiveCamera(60,1,.04,20000),dash=createZCockpit(cam);
 scene.add(cam,v.root);scene.userData.helmedSub={...home};
 const dialog=document.createElement('dialog'),css=document.createElement('style');
 dialog.id='river-pilot';
 css.textContent=`#river-pilot{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;background:none;border:0;box-shadow:none;backdrop-filter:none}
 #river-pilot::backdrop{background:transparent;backdrop-filter:none}
 body:has(#river-pilot) > :not(#game,#river-pilot,#seabreacher-review,.graphics-recovery,style,script){visibility:hidden}
 #river-pilot #r-dial{top:15px;bottom:auto}`;
 let active=true,first=!!host.first,clock=host.time(0);
 const keys=new Set(),toggle=()=>first=!first;
 const burst=waterBurst(scene);
 let lab,loading=false,leap=false,note='',noteUntil=0;
 const diveStatus=document.createElement('output');diveStatus.setAttribute('role','status');diveStatus.style.cssText='position:absolute;top:148px;left:50%;transform:translateX(-50%);max-width:80%;text-align:center;color:white;background:#103946ed;border-radius:8px;padding:6px;font:12px system-ui;pointer-events:none';
 const setDiveStatus=(state,message)=>{dialog.dataset.diveState=state;diveStatus.textContent=message;diveStatus.hidden=!message;};
 setDiveStatus('surface-only','');
 // The charted river supports surface travel only. Preflight the full
 // above-water arc, then retain the regular per-step horizontal sweep.
 function clearArc(){
  const d={x:Math.sin(p.heading),z:Math.cos(p.heading),y:0};
  const dist=h.speed*1.7+1;
  for(const y of [1,3,5,6.5]){
   const o={x:p.x,z:p.z,y};
   if(terrain.raycastFlight(o,d,dist,3)!=null||world.trafficRay(o,d,dist,3)!=null)return false;
  }
  for(let i=1;i<=Math.ceil(dist);i++)
   if(!afloat(terrain,p,{...p,x:p.x+i*d.x,z:p.z+i*d.z}))return false;
  return true;
 }
 async function dive(){
  if(lab||loading||!active)return;
  if(h.alt||h.recovery){setDiveStatus('waiting','Wait until the splash and landing finish, then try Dive basin.');return;}
  loading=true;reset();h.stopMotion();h.speed=h.verticalSpeed=0;
  const b=pad.d.querySelector('[data-cmd=basin]');b.disabled=true;b.textContent='Loading…';setDiveStatus('loading','Loading underwater training basin…');
  try{
   const {openSeabreacherReview}=await import('./seabreacherZReview.mjs');
   if(!active)return;
   dialog.close();
   lab=openSeabreacherReview({river:true,silver:!red,first,closed(){
    lab=undefined;reset();
    if(active){if(!dialog.open)dialog.showModal();pad.prefs.load();b.focus();setDiveStatus('surface-only','Returned to river · surface travel only.');}
   }});
   b.textContent='↓ Dive basin';setDiveStatus('basin','');
  }catch(err){
   console.error(err);if(active&&!dialog.open)dialog.showModal();b.textContent='Retry dive';setDiveStatus('error','Dive basin could not load. Try again; river position preserved.');
  }finally{loading=false;b.disabled=false}
 }
 const pad=createBoatPad({kind:'river',dive,camera:toggle,action:()=>dispose(),allowed:()=>active});
 pad.d.hidden=false;pad.board.textContent=home.swimmer?'Swim':home.menu?'Island':'Berth';dialog.append(css,pad.d);document.body.append(dialog);
 dialog.oncancel=e=>{e.preventDefault();dispose()};
 const jump=document.createElement('button');jump.textContent='Leap · E';
 jump.title='Leap in clear surface water at speed; use Dive basin for powered underwater breaching';
 jump.style.cssText='position:absolute;left:50%;top:94px;transform:translateX(-50%);background:#103946ed;color:white;border:1px solid #72dbc9;border-radius:18px;padding:10px 18px;min-height:42px;font:bold 14px system-ui;pointer-events:auto';
 dialog.append(jump,diveStatus);jump.onclick=()=>{if(active&&!loading&&!lab&&!pad.prefs.panel.open)leap=true};
 const reset=()=>{leap=false;keys.clear();pad.reset()};
 const listener=new AbortController();
 const suspendInput=()=>{reset();lab?.suspendInput?.();};
 window.addEventListener('blur',suspendInput,{signal:listener.signal});
 window.addEventListener('pagehide',suspendInput,{signal:listener.signal});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)suspendInput()},{signal:listener.signal});
 window.addEventListener('keydown',e=>{
  if(!active||lab||loading||!dialog.open||document.hidden||document.querySelector('.graphics-recovery[open]')||pad.prefs.panel.open||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='KeyE'){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)leap=true;return}
  if(e.code==='KeyQ'&&!e.repeat){e.preventDefault();e.stopImmediatePropagation();void dive();return}
  if(!['KeyW','KeyS','KeyA','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyV','KeyF'].includes(e.code))return;
  e.preventDefault();e.stopImmediatePropagation();keys.add(e.code);
  if(!e.repeat&&e.code==='KeyV')toggle();if(!e.repeat&&e.code==='KeyF')dispose();
 },{capture:true,signal:listener.signal});
 window.addEventListener('keyup',e=>keys.delete(e.code),{signal:listener.signal});
 dialog.showModal();
 function dispose(){
  if(!active)return;active=false;burst.dispose();lab?.dispose();listener.abort();dialog.close();pad.dispose();dialog.remove();
  scene.userData.waterHelm?.set(0,0,0,0);delete scene.userData.helmedSub;world.boatWake(null);scene.remove(v.root,cam);trim?.dispose();v.dispose();dash.dispose?.();exit()
 }
 const down=(...k)=>Number(k.some(i=>keys.has(i)));
 const aim=new T.Vector3(),desired=new T.Vector3(),chaseAim=new T.Vector3();
 const chaseVelocity=new T.Vector3(),aimVelocity=new T.Vector3();
 let following=false;
 const water=getDisplayedWater(scene);
 return {get active(){return active},dispose,suspendInput,frame(r,dt,reduced){
  if(document.hidden||document.querySelector('.graphics-recovery[open]')){suspendInput();return}
  if(lab){lab.frame(r,dt,reduced);return}
  if(loading||pad.prefs.panel.open){reset();return}
  clock=host.time(dt);
  const command=pad.read({throttle:down('KeyW','ArrowUp')-down('KeyS','ArrowDown'),
   steer:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),brake:!!down('Space')});
  const airborne=h.alt>0;
  // River mode has no vertical trim input. Explicit Leap/E is the surface stunt;
  // powered underwater rise belongs to the separate basin controller.
  if(leap&&!airborne&&!h.recovery){
   note=h.speed<3?'Reach 7 mph':clearArc()?'':'Find open water';
   noteUntil=clock+2;
   if(!note){h.alt=.001;h.up=Math.min(10.5,Math.max(8.1,5.8+h.speed*.35))}
  }
  leap=false;
  let hit=false;
  for(let n=0,steps=Math.ceil(dt*60);n<steps;n++){
   const t=dt/steps;h.depthLimit=0;
   const {heading}=h.freeMotion(t,{throttle:command.brake?0:command.throttle,steer:-command.steer});
   if(command.brake&&!h.alt)h.speed*=Math.exp(-3*t);
   const sign=Math.sign(h.speed)||1,d={x:sign*Math.sin(heading),z:sign*Math.cos(heading),y:0},dist=Math.abs(h.speed)*t;
   const next={...p,x:p.x+d.x*dist,z:p.z+d.z*dist,heading};
   if(Math.max(Math.abs(next.x),Math.abs(next.z))>7397||!afloat(terrain,p,next)||world.trafficRay({...p,y:1},d,dist+.01,3)!=null){
    h.speed=0;hit=true;
   }else{p=next;Object.assign(h.pose,p)}
  }
  water?.forView(clock,p.x,p.z);
  const s=surfaced(h.snapshot(),h,dt,clock,(x,z)=>water?.height(x,z)||0);
  const x=Math.sin(p.heading),z=Math.cos(p.heading);
  burst(p,dt,airborne!==!!s.alt,s.alt,s.pitch,water?.height(p.x,p.z)||0,s);
  jump.textContent=s.alt?'Air · '+s.alt.toFixed(1)+' m':h.recovery?'Splash':note&&clock<noteUntil?note:'Leap · E';
  v.apply(s,s.heave,dt,clock,first,false,{steer:-command.steer,throttle:command.throttle});trim?.update();
  if(!red)v.root.visible=!first;dash.update(s,!red&&first);
  cam.up.set(0,1,0);cam.aspect=r.domElement.clientWidth/r.domElement.clientHeight;
  if(first){
   following=false;
   v.root.updateMatrixWorld(true);
   const chassis=v.root.children[0];chassis.localToWorld(cam.position.set(0,.30,red?.03:.65));
   chassis.localToWorld(aim.set(0,-.77,8.4));if(!reduced)cam.up.transformDirection(chassis.matrixWorld);cam.fov=72;
  }else{
   aim.set(p.x,.31+s.heave,p.z);
   desired.set(p.x-x*7,2.4+s.heave,p.z-z*7);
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
  world.boatWake(s.alt?null:{x:p.x,z:p.z,dx:x,dz:z,width:1.7,length:9,
   power:Math.min(1.2,Math.abs(h.speed)/h.surfaceSpeedLimit*
    (.8+.3*Math.abs(s.yawRate||0)+.25*Math.abs(s.pitch||0)))});
  scene.userData.waterHelm?.set(p.x,p.z,first?x:0,first?z:0);
  world.update(clock,p.x,p.z,cam);r.render(scene,cam);
  dialog.wave={alt:s.alt,mode:s.mode,y:s.heave,pitch:s.pitch,roll:s.roll,impact:s.slamLevel,speed:s.speed,depth:p.depth,x:p.x,z:p.z,first};
  pad.paint({speed:h.speed,max:h.surfaceSpeedLimit,title:hit?'CONTACT':s.alt?'AIR':h.recovery?'SPLASH':s.slamLevel>.28?'IMPACT':'SURFACE',danger:hit,
    info:(red?'No. 21':'Silver sub')+' · '+Math.round(Math.hypot(p.x-home.x,p.z-home.z))+' m from pier',first});
 }};
}
