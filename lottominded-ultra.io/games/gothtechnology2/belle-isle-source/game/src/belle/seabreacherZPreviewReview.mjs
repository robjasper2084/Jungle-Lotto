// Experimental wildlife/explicit-review entry only; production keeps seabreacherZReview.mjs.
// Opt-in in-game training scene. Reuses the host renderer; no second WebGL context.
import * as T from 'three';
import {SeabreacherZController} from './seabreacherZController.mjs';
import {createSeabreacherZVisual,createSeabreacherZHabitatVisual,createSeabreacherBreachEffects} from './seabreacherZVisual.mjs';
import {SEABREACHER_TRAINING_BASIN as B,createTrainingBasin} from './seabreacherZTrainingBasin.mjs';
import {createZCockpit,furnishZHabitat} from './seabreacherZInteriors.mjs';
import {advanceStationWalk,stationEntryAllowed} from './seabreacherZStationWalk.mjs';
import {installSeabreacherReviewChrome} from './seabreacherZReviewChrome.mjs';
import {createSeabreacherCinematic} from './seabreacherZCinematic.mjs';
import {installZCinematicControls} from './seabreacherZCinematicControls.mjs';
import {zSurfaceState} from './seabreacherZSurface.mjs';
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
function addFish(scene){
 const fish=new T.InstancedMesh(new T.SphereGeometry(1,12,8),mat(0xa9b58b,{metalness:.2}),24);
 fish.name='Illustrative freshwater fish shoal';fish.instanceMatrix.setUsage(T.DynamicDrawUsage);fish.frustumCulled=false;scene.add(fish);
 const dummy=new T.Object3D();
 function update(t){for(let i=0;i<fish.count;i++){const a=i*.91+t*.18,r=2.3+(i%5)*.65;
  dummy.position.set(-9+Math.cos(a)*r,-5-(i%4)*.6+Math.sin(t*.6+i)*.14,4+Math.sin(a)*r);
  dummy.rotation.set(0,-a,0);dummy.scale.set(.36+(i%3)*.09,.12,.085);dummy.updateMatrix();fish.setMatrixAt(i,dummy.matrix);
 }fish.instanceMatrix.needsUpdate=true;}
 update(0);return update;
}
function destroyScene(scene){
 const g=new Set(),m=new Set();scene.traverse(o=>{if(o.isMesh){g.add(o.geometry);for(const x of Array.isArray(o.material)?o.material:[o.material])m.add(x);if(o.isInstancedMesh)o.dispose();}});
 for(const x of g)x.dispose();for(const x of m)x.dispose();scene.clear();
}
const buttonStyle='padding:.48rem .66rem;border:1px solid #527980;border-radius:7px;color:#e2faf4;background:#19383c;font:inherit;touch-action:none;white-space:normal;';
export function openSeabreacherReview(hooks){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.06,180),env=createTrainingBasin(),sim=new SeabreacherZController(0,-14,0,{porpoising:true});
 scene.add(camera);const cockpit=createZCockpit(camera);
 scene.background=new T.Color(0x91bcc7);scene.fog=new T.FogExp2(0x315e64,.032);
 scene.add(new T.HemisphereLight(0xb0e4ed,0x4a594d,2.1));const sun=new T.DirectionalLight(0xe3f1ed,2.2);sun.position.set(-18,35,12);scene.add(sun);
 const basin=addBasin(scene),vessel=createSeabreacherZVisual({hullSheet:false});scene.add(vessel.root);const fish=addFish(scene),breachEffects=createSeabreacherBreachEffects(scene);
 let visiting=false,walk={x:0,z:0,heading:0};
 let t=0,waterTime=0,disposed=false,first=false,observe=false,emergency=false,deadMan=false,dock=false,releaseDock=false,lastHud=-1;
 const pressed=new Set(),pointers=new Map(),dialog=document.createElement('dialog');
 dialog.id='seabreacher-review';dialog.setAttribute('aria-labelledby','seabreacher-title');dialog.style.cssText='position:fixed;inset:auto 0 max(8px,env(safe-area-inset-bottom)) 0;margin:0 auto;width:min(730px,calc(100vw - 18px));max-height:48dvh;overflow:auto;box-sizing:border-box;background:#081f26ed;color:#def8f3;border:1px solid #508f94;border-radius:12px;padding:10px;font:13px system-ui;';
 dialog.innerHTML='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><strong id="seabreacher-title">SEABREACHER Z · DIVE LAB</strong><span style="color:#a7d9d2">Fictional training basin</span><button id="z-exit" style="margin-left:auto">Return to Belle Isle</button></div><output id="z-telemetry" style="display:block;line-height:1.5;font-variant-numeric:tabular-nums;margin:5px 0" aria-label="Submarine telemetry"></output><p id="z-status" role="status" style="margin:4px 0;color:#ffdba3"></p><output id="z-optics-status" style="display:block;color:#b2e4dc;font-size:12px" aria-live="polite"></output><div style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0"><button id="z-compact" aria-expanded="true" aria-controls="z-control-buttons">View scene</button><button id="z-emergency">Emergency surface</button></div><div id="z-control-buttons" style="display:flex;flex-wrap:wrap;gap:4px"><button data-hold="KeyW">Forward W</button><button data-hold="KeyS">Reverse S</button><button data-hold="KeyA">Left A</button><button data-hold="KeyD">Right D</button><button data-hold="KeyQ">Dive Q</button><button data-hold="KeyE">Rise E</button><button data-hold="KeyB" aria-label="Hold B to breach after diving to eight metres">Hold Breach B</button><button data-hold="KeyZ">Trim bow Z</button><button data-hold="KeyX">Trim stern X</button><button id="z-observe" aria-pressed="false">Observe L</button><button id="z-dock">Dock / release F</button><button id="z-view" aria-pressed="false">Cockpit V</button><button id="z-visit" disabled>Enter station</button><button id="z-reset">Reset simulation</button><button id="z-cinematic" aria-pressed="false">Cinematic water</button><button id="z-4k" aria-pressed="false">Force 4K HDR</button></div>';
 const removeChrome=installSeabreacherReviewChrome(dialog);
 const output=dialog.querySelector('#z-telemetry'),status=dialog.querySelector('#z-status'),ob=dialog.querySelector('#z-observe'),view=dialog.querySelector('#z-view'),visit=dialog.querySelector('#z-visit');
 for(const b of dialog.querySelectorAll('button')){b.type='button';b.style.cssText+=buttonStyle;b.style.minHeight='44px';b.style.minWidth='44px';}
 const cinematic=installZCinematicControls(dialog,'z',()=>createSeabreacherCinematic({scene,camera,sun,beds:[scene.getObjectByName('Training basin bed')],bounds:{minX:-B.halfWidth,maxX:B.halfWidth,minZ:-B.halfLength,maxZ:B.halfLength,minimumDepth:B.floorDepth},originalSurface:basin.surface,vessel,cockpit}));
 const codes=new Set(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','KeyB','KeyZ','KeyX','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyL','KeyF','KeyV']);
 const signal=()=>{if(sim.snapshot().pose.depth>.05||sim.snapshot().porpoising?.state==='Airborne')deadMan=true;pressed.clear();pointers.clear();};
 const toggleObserve=()=>{observe=!observe;ob.setAttribute('aria-pressed',String(observe));};
 const toggleView=()=>{if(visiting)return;first=!first;view.setAttribute('aria-pressed',String(first));view.textContent=first?'Chase V':'Cockpit V';};
 const leaveStation=()=>{visiting=false;pressed.clear();pointers.clear();visit.textContent='Enter station';};
 const requestDock=()=>{if(visiting){leaveStation();return;}if(sim.snapshot().docked)releaseDock=true;else dock=true;};
 visit.onclick=()=>{if(visiting){leaveStation();return;}if(!stationEntryAllowed(sim.snapshot()))return;pressed.clear();pointers.clear();walk={x:0,z:0,heading:0};visiting=true;visit.textContent='Return to Z';};
 function keydown(e){if(!dialog.open||!codes.has(e.code)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();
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
 const compact=dialog.querySelector('#z-compact'),controlButtons=dialog.querySelector('#z-control-buttons');
 compact.onclick=()=>{pressed.clear();pointers.clear();controlButtons.hidden=!controlButtons.hidden;compact.setAttribute('aria-expanded',String(!controlButtons.hidden));compact.textContent=controlButtons.hidden?'Show controls':'View scene';};
 dialog.querySelector('#z-exit').onclick=()=>dialog.close();
 ob.onclick=toggleObserve;view.onclick=toggleView;dialog.querySelector('#z-dock').onclick=requestDock;
 dialog.querySelector('#z-emergency').onclick=()=>{emergency=true;pressed.clear();pointers.clear();};
 dialog.querySelector('#z-reset').onclick=()=>{signal();leaveStation();sim.reset(0,-14,0);waterTime=0;env.setSurfaceState(null);emergency=deadMan=dock=releaseDock=false;observe=false;ob.setAttribute('aria-pressed','false');lastHud=-1;};
 const held=(...values)=>values.some(k=>pressed.has(k)||[...pointers.values()].includes(k));
 const dispose=()=>{if(disposed)return;disposed=true;pressed.clear();pointers.clear();window.removeEventListener('keydown',keydown,true);window.removeEventListener('keyup',keyup,true);window.removeEventListener('blur',signal);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',pagehide);if(dialog.open)dialog.close();cinematic.dispose();breachEffects.dispose();cockpit.dispose();dialog.remove();removeChrome();destroyScene(scene);hooks.closed();};
 const pagehide=e=>{if(e.persisted)signal();else dispose();};
 dialog.addEventListener('close',dispose,{once:true});
 document.body.append(dialog);
 try{dialog.showModal();}catch(e){dispose();throw e;}
 window.addEventListener('keydown',keydown,true);window.addEventListener('keyup',keyup,true);window.addEventListener('blur',signal);document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',pagehide);
 const point=new T.Vector3(),focus=new T.Vector3();
 function frame(renderer,dt,reduced){
  if(disposed||!dialog.open)return;
  const duration=Math.max(0,Math.min(.05,Number.isFinite(dt)?dt:0));
  const before=sim.snapshot(),surfaceState={...zSurfaceState(waterTime,before),enabled:cinematic.active,simulationTime:before.porpoising.clock,reduced};
  env.setSurfaceState(surfaceState);
  const s=sim.advance(duration,{breach:!visiting&&held('KeyB'),throttle:visiting?0:Number(held('KeyW','ArrowUp'))-Number(held('KeyS','ArrowDown')),steer:visiting?0:Number(held('KeyD','ArrowRight'))-Number(held('KeyA','ArrowLeft')),dive:visiting?0:Number(held('KeyQ'))-Number(held('KeyE')),trim:visiting?0:Number(held('KeyZ'))-Number(held('KeyX')),observe,dock,releaseDock,emergency,deadMan},env);
  dock=releaseDock=false;t+=duration;if(!reduced){fish(t);waterTime+=duration;}
  surfaceState.time=waterTime;surfaceState.simulationTime=s.porpoising.clock;env.setSurfaceState(surfaceState);breachEffects.update(s,reduced);
  const p=s.pose,h=p.heading,sin=Math.sin(h),cos=Math.cos(h);
  if(visiting&&!stationEntryAllowed(s))leaveStation();
  visit.disabled=!visiting&&!stationEntryAllowed(s);view.disabled=visiting;
  const waterHeight=env.surface(p.x,p.z)?.height??0;
  vessel.apply(s,waterHeight);vessel.root.visible=visiting||!first;
  cockpit.update(s,first&&!visiting);
  const y=s.porpoising.state==='Airborne'?s.porpoising.worldHeight:waterHeight-p.depth;
  if(visiting){walk=advanceStationWalk(walk,{forward:Number(held('KeyW','ArrowUp'))-Number(held('KeyS','ArrowDown')),turn:Number(held('KeyD','ArrowRight'))-Number(held('KeyA','ArrowLeft'))},duration);point.set(B.habitatX+walk.x,-B.habitatDepth-.72+1.50,B.habitatZ+walk.z);focus.set(point.x+Math.sin(walk.heading)*8,point.y,point.z+Math.cos(walk.heading)*8);}
  else if(first){point.set(p.x+sin*.65,y+.35,p.z+cos*.65);focus.set(p.x+sin*Math.cos(s.pitch)*10,y+.35+Math.sin(s.pitch)*10,p.z+cos*Math.cos(s.pitch)*10);}
  else{point.set(p.x-sin*6.4,y+2.0,p.z-cos*6.4);focus.set(p.x+sin*1.1,y,p.z+cos*1.1);}
  camera.position.copy(point);camera.lookAt(focus);
  const aspect=renderer.domElement.clientWidth/Math.max(1,renderer.domElement.clientHeight);if(aspect>0&&camera.aspect!==aspect){camera.aspect=aspect;camera.updateProjectionMatrix();}
  cinematic.frame(renderer,{dt:duration,reduced,snapshot:s,surfaceState},()=>{
   const under=camera.position.y<-.05;scene.background.set(under?0x315e64:0x91bcc7);scene.fog.color.set(under?0x315e64:0x91bcc7);scene.fog.density=under?.032:.009;basin.surface.material.opacity=under?.25:.42;
   renderer.render(scene,camera);
  });
  if(lastHud<0||t-lastHud>=.12){lastHud=t;Object.assign(dialog.dataset,{depth:String(p.depth),mode:s.mode,docked:s.docked??'',view:visiting?'station':first?'cockpit':'chase',emergency:s.emergency??'',speed:String(s.speed),motionState:s.porpoising.state,altitude:String(s.porpoising.altitude),breaches:String(s.porpoising.breaches),impacts:String(s.porpoising.impacts),porpoisingReceipt:JSON.stringify({motion:s.porpoising,effects:breachEffects.snapshot()}),frames:String(Number(dialog.dataset.frames??0)+1)});const range=Math.hypot(p.x-B.dock.x,p.z-B.dock.z,p.depth-B.dock.depth);
   output.textContent=s.porpoising.state+' · Altitude '+s.porpoising.altitude.toFixed(1)+' m · Depth '+p.depth.toFixed(1)+' / '+s.depthLimit.toFixed(1)+' m · Speed '+Math.abs(s.speed).toFixed(1)+' m/s · Ballast '+Math.round(s.foreBallast*100)+' / '+Math.round(s.aftBallast*100)+'% · Battery '+Math.round(s.battery*100)+'% · O₂ '+Math.round(s.oxygen*100)+'% · CO₂ '+Math.round(s.co2*100)+'% · Station '+range.toFixed(1)+' m · Heading '+Math.round(h*180/Math.PI)+'°';
   const message=visiting?'Observation station · W/S walk, A/D turn · Return to Z':s.emergency?'Emergency '+s.emergency+' · '+s.mode+(s.mode==='emergency-hold'?' · Obstructed path — reset simulation to recover':''):s.docked?'Station standoff secured':s.collision?'Clearance boundary — turn away':s.mode+' · '+(s.porpoising.blockedReason||'Dive Q to 8 m, then hold Breach B')+' · '+(s.fishDetected?'Fish nearby · passive observation':'Station target: X 8 / Z 14 / 8 m depth / 0°');
   if(status.textContent!==message)status.textContent=message;
  }
 }
 return {get active(){return !disposed&&dialog.open;},frame,dispose,suspendInput:signal,evidenceSnapshot(){const snapshot=sim.snapshot();return {snapshot,effects:breachEffects.snapshot(),surface:env.surface(snapshot.pose.x,snapshot.pose.z),camera:{x:camera.position.x,y:camera.position.y,z:camera.position.z},cinematic:cinematic.mode};}};
}
