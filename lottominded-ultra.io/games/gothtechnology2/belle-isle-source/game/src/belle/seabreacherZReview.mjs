import {skinMix,skinsReady} from './zSkins.mjs';
import {addPad} from './zPad.mjs';
import {liveZ} from './zLive.mjs';
import {waterRenderer} from './zWater.mjs';
import {prepareActualRenderPasses} from './actualRenderPassReadiness.ts';
import {yieldStartupTask} from './startupWork.ts';
// Opt-in in-game training scene. Reuses the host renderer; no second WebGL context.
import * as T from 'three';
import {swimFish} from './swimFish.ts';
import {waterBurst} from './waterBurst.mjs';
import {surfaced} from './zFloat.mjs';
import {HydroZ, tourFlight} from './zHydro.mjs';
import {springFollow} from './zCameraSpring.mjs';
import {createSeabreacherZVisual,createSeabreacherZHabitatVisual} from './seabreacherZVisual.mjs';
import {SEABREACHER_TRAINING_BASIN as B,createTrainingBasin} from './seabreacherZTrainingBasin.mjs';
import {createZCockpit,furnishZHabitat} from './seabreacherZInteriors.mjs';
import {advanceStationWalk,stationEntryAllowed} from './seabreacherZStationWalk.mjs';
const mat=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.8,...extra});
function box(scene,name,size,position,material){
 const m=new T.Mesh(new T.BoxGeometry(...size),material);m.name=name;m.position.set(...position);scene.add(m);return m;
}
function addBasin(scene){
 const bed=mat(0x686e54),wall=mat(0x384f4c);
 box(scene,'Training basin bed',[2*B.halfWidth,.3,2*B.halfLength],[0,-B.floorDepth-.15,0],bed);
 for(const sign of [-1,1]){
  box(scene,'Basin sidewall',[.4,B.floorDepth,2*B.halfLength],[sign*(B.halfWidth+.2),-B.floorDepth/2,0],wall);
  box(scene,'Basin endwall',[2*B.halfWidth,B.floorDepth,.4],[0,-B.floorDepth/2,sign*(B.halfLength+.2)],wall);
 }
 const surface=new T.Mesh(new T.PlaneGeometry(2*B.halfWidth,2*B.halfLength),new T.MeshStandardMaterial({color:0x507e8a,transparent:true,opacity:.36,depthWrite:false,side:T.DoubleSide,roughness:.24,metalness:.08}));
 surface.name='Training water surface';surface.rotation.x=-Math.PI/2;scene.add(surface);
 const habitat=createSeabreacherZHabitatVisual();habitat.root.position.set(B.habitatX,-B.habitatDepth-.72,B.habitatZ);scene.add(habitat.root);furnishZHabitat(habitat.root);
 const support=mat(0x566b70);
 for(const x of [-1.35,1.35])for(const z of [-1.35,1.35])box(scene,'Habitat foundation support',[.22,5.28,.22],[B.habitatX+x,-11.36,B.habitatZ+z],support);
 const target=new T.Mesh(new T.TorusGeometry(.7,.035,8,32),mat(0x5ae8c5,{emissive:0x3abfa6,emissiveIntensity:.7,transparent:true,opacity:.75,depthWrite:false}));
 target.name='Non-solid docking alignment marker';target.position.set(B.dock.x,-B.dock.depth,B.dock.z);scene.add(target);
 const guide=new T.Mesh(new T.RingGeometry(.95,1.0,32),new T.MeshBasicMaterial({color:0x68dfc7,transparent:true,opacity:.55,side:T.DoubleSide,depthWrite:false}));
 guide.name='Station standoff marker';guide.rotation.x=-Math.PI/2;guide.position.set(B.dock.x,-B.floorDepth+.02,B.dock.z);scene.add(guide);
 return {surface,habitat};
}
import {addShoal as addFish} from './zShoal.mjs';
function destroyScene(scene){
 const g=new Set(),m=new Set();scene.traverse(o=>{if(o.isMesh){g.add(o.geometry);for(const x of Array.isArray(o.material)?o.material:[o.material])m.add(x);if(o.isInstancedMesh)o.dispose();}});
 for(const x of g)x.dispose();for(const x of m)x.dispose();scene.clear();
}
const buttonStyle='padding:.48rem .66rem;border:1px solid #527980;border-radius:7px;color:#e2faf4;background:#19383c;font:inherit;touch-action:none;white-space:normal;';
export function openSeabreacherReview(hooks){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.06,180),env=createTrainingBasin(),sim=new HydroZ(0,-14,0);
 scene.add(camera);const cockpit=createZCockpit(camera);
 scene.background=new T.Color(0x91bcc7);scene.fog=new T.FogExp2(0x315e64,.032);
 scene.add(new T.HemisphereLight(0xb0e4ed,0x4a594d,1.05));const sun=new T.DirectionalLight(0xfff0da,3.35);sun.position.set(-15,35,-4);scene.add(sun);
 const burst=waterBurst(scene),schools=swimFish(scene);
 const fishSites=[{x:2,z:-7,y:-4,kind:2,seed:3},{x:-2,z:13,y:-3,kind:1,seed:1},
    {x:3,z:20,y:-6,kind:3,seed:5},{x:-3,z:5,y:-9,kind:0,seed:6}];
 schools(0,fishSites);
 const basin=addBasin(scene),red=liveZ(),silver=createSeabreacherZVisual();
 let vessel=red??silver,live=!!red,hatch=false,tour=-1,look=0;
 scene.add(vessel.root);const fish=addFish(scene);
 let optics,portrait=Boolean(hooks.preview),orbit=1.08;
 basin.surface.visible=false;
 if(hooks.preview){
  const start={...sim.pose,depth:8};
  if(env.sweep(sim.pose,start)){sim.pose=start;sim.targetDepth=8}
 }
 let visiting=false,walk={x:0,z:0,heading:0};
 let t=0,disposed=false,preparing=false,first=false,observe=false,emergency=false,deadMan=false,dock=false,releaseDock=false,lastHud=-1;
 const pressed=new Set(),pointers=new Map(),dialog=document.createElement('dialog'),style=document.createElement('style');
 style.textContent='#seabreacher-review::backdrop{background:transparent} #seabreacher-review button:focus-visible{outline:2px solid #b4ffee;outline-offset:2px}';
 dialog.id='seabreacher-review';dialog.setAttribute('aria-labelledby','seabreacher-title');dialog.style.cssText='position:fixed;inset:auto 0 max(8px,env(safe-area-inset-bottom)) 0;margin:0 auto;width:min(730px,calc(100vw - 18px));max-height:48dvh;overflow:auto;box-sizing:border-box;background:#081f26ed;color:#def8f3;border:1px solid #508f94;border-radius:12px;padding:10px;font:13px system-ui;';
 dialog.innerHTML='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><strong id="seabreacher-title">SEABREACHER Z · DIVE LAB</strong><span style="color:#a7d9d2">Training basin · Below 4 m, hold full forward + rise (W + E) to leap</span><button id="z-exit" style="margin-left:auto">Return to Belle Isle</button></div><output id="z-telemetry" style="display:block;line-height:1.5;font-variant-numeric:tabular-nums;margin:5px 0" aria-label="Submarine telemetry"></output><p id="z-status" role="status" style="margin:4px 0;color:#ffdba3"></p><div style="display:flex;flex-wrap:wrap;gap:4px"><button data-hold="KeyW">Forward W</button><button data-hold="KeyS">Reverse S</button><button data-hold="KeyA">Left A</button><button data-hold="KeyD">Right D</button><button data-hold="KeyQ">Dive Q</button><button data-hold="KeyE">Rise E</button><button data-hold="KeyZ">Trim bow Z</button><button data-hold="KeyX">Trim stern X</button><button id="z-observe" aria-pressed="false">Observe L</button><button id="z-dock">Dock / release F</button><button id="z-view" aria-pressed="false">Cockpit V</button><button id="z-visit" disabled>Enter station</button><button id="z-emergency">Emergency surface</button><button id="z-reset">Reset simulation</button></div>';
 const angles=document.createElement('button');
 angles.id='side';angles.textContent=portrait?'Chase':'Side view';
 angles.onclick=()=>{observing=false;if(first)toggleView();portrait=!portrait;angles.textContent=portrait?'Chase':'Side view'};
 dialog.querySelector('#z-view').after(angles);
 const door=document.createElement('button');door.id='door';door.hidden=!live;door.textContent='Open canopy';door.onclick=()=>{hatch=!hatch};angles.after(door);
 const up=document.createElement('button');up.textContent='Look up';up.onclick=()=>{if(!first)toggleView();look=look?0:.88;up.textContent=look?'Look forward':'Look up'};door.after(up);
 let observing=false;
 const shoal=document.createElement('button');shoal.id='fish-cam';shoal.textContent='Fish camera';
 const skins=document.createElement('button');skins.id='hf-skins';
 const skinLabel=()=>{skins.textContent=skinMix.value?'Skins on':'Skins off';skins.setAttribute('aria-pressed',String(!!skinMix.value))};
 skins.onclick=()=>{skinMix.value=skinMix.value?0:1;skinLabel()};skinLabel();
 angles.after(shoal,skins);
 shoal.onclick=()=>{if(first)toggleView();tour=-1;observing=!observing};
 const swap=document.createElement('button');swap.id='z-swap';swap.hidden=!red;
 swap.textContent='Pilot silver sub';angles.before(swap);
 function switchPilot(){
  observing=false;pad.reset();pressed.clear();pointers.clear();tour=-1;hatch=false;look=0;up.textContent='Look up';
  vessel.root.removeFromParent();live=!live;vessel=live?red:silver;scene.add(vessel.root);
  swap.textContent=live?'Pilot silver sub':'Pilot red No. 21';door.hidden=!live;
  dialog.querySelector('#seabreacher-title').textContent=(live?'SEABREACHER Z':'SILVER SUB')+' · DIVE LAB';
  dialog.rig=null;dialog.dataset.craft=live?'red':'silver';
 }
 swap.onclick=switchPilot;
 const output=dialog.querySelector('#z-telemetry'),status=dialog.querySelector('#z-status'),ob=dialog.querySelector('#z-observe'),view=dialog.querySelector('#z-view'),visit=dialog.querySelector('#z-visit');
 for(const b of dialog.querySelectorAll('button')){b.type='button';b.style.cssText+=buttonStyle;b.style.minHeight='44px';b.style.minWidth='44px';}
 const codes=new Set(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','KeyZ','KeyX','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyL','KeyF','KeyV']);
 let pad;
 const signal=()=>{pad?.reset();tour=-1;hatch=false;if(sim.snapshot().pose.depth>.05)deadMan=true;pressed.clear();pointers.clear();};
 const toggleObserve=()=>{observe=!observe;ob.setAttribute('aria-pressed',String(observe));};
 const toggleView=()=>{if(visiting)return;observing=false;first=!first;view.setAttribute('aria-pressed',String(first));view.textContent=first?'Chase V':'Cockpit V';};
 const leaveStation=()=>{visiting=false;pressed.clear();pointers.clear();visit.textContent='Enter station';};
 const requestDock=()=>{if(visiting){leaveStation();return;}if(sim.snapshot().docked)releaseDock=true;else dock=true;};
 visit.onclick=()=>{if(visiting){leaveStation();return;}if(!stationEntryAllowed(sim.snapshot()))return;pressed.clear();pointers.clear();walk={x:0,z:0,heading:0};visiting=true;visit.textContent='Return to Z';};
 function keydown(e){if(dialog.querySelector(".helm-panel[open]")||!dialog.open||!codes.has(e.code)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();if(preparing)return;
  if(e.code==='KeyL'){if(!e.repeat)toggleObserve();return;}if(e.code==='KeyV'){if(!e.repeat)toggleView();return;}if(e.code==='KeyF'){if(!e.repeat)requestDock();return;}pressed.add(e.code);}
 function keyup(e){pressed.delete(e.code);}
 function hidden(){if(document.hidden)signal();}
 for(const b of dialog.querySelectorAll('[data-hold]')){
  const code=b.dataset.hold;
  b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);pointers.set(e.pointerId,code);};
  const up=e=>pointers.delete(e.pointerId);b.onpointerup=b.onpointercancel=b.onlostpointercapture=up;
  b.onkeydown=e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();pressed.add(code);}};
  b.onkeyup=e=>{if(e.code==='Space'||e.code==='Enter')pressed.delete(code);};b.onblur=()=>pressed.delete(code);
 }
 dialog.querySelector('#z-exit').onclick=()=>dialog.close();
 ob.onclick=toggleObserve;view.onclick=toggleView;dialog.querySelector('#z-dock').onclick=requestDock;
 dialog.querySelector('#z-emergency').onclick=()=>{emergency=true;pad.reset();pressed.clear();pointers.clear();};
 dialog.querySelector('#z-reset').onclick=()=>{signal();observing=false;leaveStation();sim.reset(0,-14,0);emergency=deadMan=dock=releaseDock=false;observe=false;ob.setAttribute('aria-pressed','false');lastHud=-1;};
 pad=addPad(dialog,style,{
  env,river:hooks.river,neutral:()=>{pressed.clear();pointers.clear()},
  manual:()=>{observing=false;tour=-1;look=0;up.textContent='Look up';portrait=false;angles.textContent='Side view'},
  camera:toggleView
 });
 if(hooks.silver&&live)switchPilot();
 if(hooks.first)toggleView();
 const held=(...values)=>values.some(k=>pressed.has(k)||[...pointers.values()].includes(k));
 const dispose=()=>{if(disposed)return;disposed=true;pad.dispose();pressed.clear();pointers.clear();window.removeEventListener('keydown',keydown,true);window.removeEventListener('keyup',keyup,true);window.removeEventListener('blur',signal);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',pagehide);if(dialog.open)dialog.close();dialog.remove();style.remove();optics?.dispose();red?.dispose();silver.dispose();destroyScene(scene);hooks.closed();};
 const pagehide=e=>{if(e.persisted)signal();else dispose();};
 dialog.addEventListener('close',dispose,{once:true});
 document.head.append(style);document.body.append(dialog);
 try{dialog.showModal();}catch(e){dispose();throw e;}
 window.addEventListener('keydown',keydown,true);window.addEventListener('keyup',keyup,true);window.addEventListener('blur',signal);document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',pagehide);
 const point=new T.Vector3(),focus=new T.Vector3(),chaseFocus=new T.Vector3();
 const chaseVelocity=new T.Vector3(),focusVelocity=new T.Vector3();
 let chasing=false;
 // Render the same presentation for gameplay and a loading-screen warmup.
 // The physics/controller and all input remain exclusively in frame().
 function present(renderer,s,input,duration,reduced,submit=draw=>draw()){
  const p=s.pose,h=p.heading,sin=Math.sin(h),cos=Math.cos(h);
  const anim=vessel.apply(s,s.heave,duration,t,first&&!visiting,hatch,input);
  vessel.root.visible=live||visiting||!first;
  if(live){dialog.rig=anim;dialog.tour=tour}
  cockpit.update(s,!live&&first&&!visiting);
  const y=s.heave-p.depth;
  if(visiting){walk=advanceStationWalk(walk,{forward:pad.walk().forward||Number(held('KeyW','ArrowUp'))-Number(held('KeyS','ArrowDown')),turn:pad.walk().turn||Number(held('KeyD','ArrowRight'))-Number(held('KeyA','ArrowLeft'))},duration);point.set(B.habitatX+walk.x,-B.habitatDepth-.72+1.50,B.habitatZ+walk.z);focus.set(point.x+Math.sin(walk.heading)*8,point.y,point.z+Math.cos(walk.heading)*8);}
  else if(first&&live){vessel.root.updateMatrixWorld(true);const chassis=vessel.root.children[0];point.set(0,.30,.03);focus.set(0,.18+look,1.04);chassis.localToWorld(point);chassis.localToWorld(focus)}
  else if(first){point.set(p.x+sin*.65,y+.35,p.z+cos*.65);point.y+=.65*Math.sin(s.pitch);focus.set(p.x+sin*10,y-.05+10*(Math.tan(s.pitch)+look),p.z+cos*10);}
  else if(observing)fish.closeup(point,focus);
  else if(portrait){
   const a=h+orbit+.10*Math.sin(t*.12);
   point.set(p.x+Math.sin(a)*6.05,y+1.22,p.z+Math.cos(a)*6.05);
   focus.set(p.x+sin*.22,y,p.z+cos*.22);
  }
  else{point.set(p.x-sin*6.4,y+2.0,p.z-cos*6.4);focus.set(p.x+sin*1.1,y,p.z+cos*1.1);}
  camera.fov=observing?24:portrait&&!first&&!visiting?35:62;
  const chase=!first&&!visiting&&!observing;
  if(chase){
   if(!chasing){
    camera.position.copy(point);chaseFocus.copy(focus);
    chaseVelocity.set(0,0,0);focusVelocity.set(0,0,0);
   }else{
    springFollow(camera.position,point,chaseVelocity,duration,.2,20);
    springFollow(chaseFocus,focus,focusVelocity,duration,.15,20);
   }
  }else camera.position.copy(point);
  chasing=chase;camera.up.set(0,1,0);
  if(first&&!visiting&&!reduced){vessel.root.updateMatrixWorld(true);camera.up.transformDirection(vessel.root.children[0].matrixWorld)}
  camera.lookAt(chase?chaseFocus:focus);
  const aspect=renderer.domElement.clientWidth/Math.max(1,renderer.domElement.clientHeight);if(aspect>0&&camera.aspect!==aspect){camera.aspect=aspect;camera.updateProjectionMatrix();}
  optics??=waterRenderer(renderer,scene,sun,dialog,true);
  return submit(()=>optics.frame(camera,t,vessel.root,s,first&&!visiting&&!vessel.open));
 }
 async function prepare(renderer,reduced){
  if(disposed||preparing||!dialog.open)throw Error('Dive lab is not available for shader preparation');
  preparing=true;const inert=dialog.inert,selectedFirst=first,started=performance.now();dialog.inert=true;
  const assertActive=()=>{if(disposed||!dialog.open||!preparing)throw Error('Dive lab shader preparation cancelled');};
  let programs=0,complete=false;
  try{
   status.textContent='Preparing actual underwater render passes…';await yieldStartupTask();assertActive();
   const initial={...sim.snapshot(),heave:0,slamLevel:0};
   const submerged={...initial,pose:{...initial.pose,depth:B.dock.depth},mode:'dive'};
   if(!env.sweep(initial.pose,submerged.pose))throw Error('Training basin shader view is outside the valid hull volume');
   // These are render-only snapshots of the selected craft; do not touch
   // the controller, float solver, ballast, time, station walk or input.
   const neutral={throttle:0,steer:0,dive:0,trim:0};
   for(const [snapshot,fp] of [[submerged,false],[submerged,true],[initial,selectedFirst]]){
    assertActive();first=fp;chasing=false;
    programs+=await present(renderer,snapshot,neutral,0,reduced,draw=>prepareActualRenderPasses(renderer,draw,assertActive));
    assertActive();
   }
   complete=true;
  }finally{
   first=selectedFirst;chasing=false;chaseVelocity.set(0,0,0);focusVelocity.set(0,0,0);preparing=false;
   if(!disposed){dialog.inert=inert;dialog.dataset.shaderPreparation=JSON.stringify({complete,programs,wallMs:performance.now()-started,scope:'selected normal dive-lab craft, chase/cockpit and restored initial view'});}
  }
 }
 function frame(renderer,dt,reduced){
  if(disposed||preparing||!dialog.open||dialog.querySelector(".helm-panel[open]"))return;
  const duration=Math.max(0,Math.min(.05,Number.isFinite(dt)?dt:0));
  let input={throttle:visiting?0:Number(held('KeyW','ArrowUp'))-Number(held('KeyS','ArrowDown')),steer:visiting?0:Number(held('KeyD','ArrowRight'))-Number(held('KeyA','ArrowLeft')),dive:visiting?0:Number(held('KeyQ'))-Number(held('KeyE')),trim:visiting?0:Number(held('KeyZ'))-Number(held('KeyX')),observe,dock,releaseDock,emergency,deadMan};
  if(!visiting)input=pad.input(input);
  if(tour>=0){
   tour+=duration;
   if(emergency||deadMan||pressed.size||pointers.size||tour>36)tour=-1;
   else{
    hatch=tour<2;
    Object.assign(input,tourFlight(tour));
    const cabin=tour>6&&tour<12||tour>19&&tour<24||tour>30&&tour<33;
    if(first!==cabin)toggleView();
    portrait=true;orbit=.63+tour*.22;look=tour>30&&tour<33?.91:0;
   }
  }
  const prior=sim.snapshot(),safe=prior.pose.depth===0&&Math.abs(prior.speed)<.001&&!prior.emergency&&!emergency;
  if(!safe||input.throttle||input.dive||input.trim||input.steer||input.dock)hatch=false;
  swap.disabled=visiting||!!(prior.docked||prior.emergency||vessel.open||hatch);
  door.disabled=!safe;door.textContent=hatch?'Close canopy':'Open canopy';
  if(vessel.open||hatch)input={...input,dive:0,throttle:0,trim:0,steer:0,dock:false};
  const s=surfaced(sim.advance(duration,input,env),sim,duration,t+duration);
  burst(s.pose,duration,(!prior.alt&&s.alt)||(s.mode==='impact'&&prior.mode!=='impact'),
   s.alt,s.pitch,0,s);
  dialog.wave={heave:s.heave,roll:s.roll,pitch:s.pitch,impact:s.slamLevel};
  dock=releaseDock=false;t+=duration;if(!reduced){fish(t);schools(t,fishSites)}
  dialog.controlInput={steer:input.steer,dive:input.dive,trim:input.trim,throttle:input.throttle};
  if(visiting||first||s.emergency||s.collision||input.throttle||input.steer||input.dive||tour>=0)observing=false;
  shoal.disabled=visiting||!!s.emergency;
  shoal.textContent=observing?'Return to vessel':'Fish camera';
  pad.update(s,input,first,visiting,tour>=0);
  const p=s.pose,h=p.heading,sin=Math.sin(h),cos=Math.cos(h);
  if(visiting&&!stationEntryAllowed(s))leaveStation();
  visit.disabled=!visiting&&!stationEntryAllowed(s);view.disabled=visiting;
  present(renderer,s,input,duration,reduced);
  if(lastHud<0||t-lastHud>=.12){lastHud=t;Object.assign(dialog.dataset,{depth:String(p.depth),mode:s.mode,docked:s.docked??'',tiles:skinsReady(),view:observing?'fish':visiting?'station':first?'cockpit':'chase',emergency:s.emergency??'',speed:String(s.speed),frames:String(Number(dialog.dataset.frames??0)+1)});const range=Math.hypot(p.x-B.dock.x,p.z-B.dock.z,p.depth-B.dock.depth);
   output.textContent=(s.alt?'Air '+s.alt.toFixed(1)+' m · ':'')+'Motion '+s.hydroPhase+' · Depth '+p.depth.toFixed(1)+' / '+s.depthLimit.toFixed(1)+' m · Speed '+Math.abs(s.speed).toFixed(1)+' m/s · Ballast '+Math.round(s.foreBallast*100)+' / '+Math.round(s.aftBallast*100)+'% · Battery '+Math.round(s.battery*100)+'% · O₂ '+Math.round(s.oxygen*100)+'% · CO₂ '+Math.round(s.co2*100)+'% · Station '+range.toFixed(1)+' m · Heading '+Math.round(h*180/Math.PI)+'°';
   const message=visiting?'Observation station · W/S walk, A/D turn · Return to Z':s.emergency?'Emergency '+s.emergency+' · '+s.mode+(s.mode==='emergency-hold'?' · Obstructed path — reset simulation to recover':''):s.docked?'Station standoff secured':s.collision?'Clearance boundary — turn away':s.mode+' · '+(s.fishDetected?'Fish nearby · passive observation':'Station target: X 8 / Z 14 / 8 m depth / 0°');
   if(status.textContent!==message)status.textContent=message;
  }
 }
 return {demo(){
   if(tour>=0){tour=-1;hatch=false;look=0;return}
   dialog.querySelector('#z-reset').click();if(red&&!live)switchPilot();toggleObserve();tour=0;
  },get active(){return !disposed&&dialog.open;},prepare,frame,dispose};
}
