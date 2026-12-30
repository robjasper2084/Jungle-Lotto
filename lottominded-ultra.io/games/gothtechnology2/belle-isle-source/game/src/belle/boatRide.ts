import type {RidePad} from './islandController.ts';
import {installOffshoreRig} from './offshoreRig.ts';
import {fitRiverFinish} from './riverFinish.ts';
import {installWaterViews,surfaceViews,viewIndex,type SurfaceView} from './waterCamera.ts';
import {cameraFraming,type ThirdView} from './precisionCamera.ts';
import {cacheIdleVehicleMatrices} from './idleVehicleMatrices.ts';
import {installLaps} from './circuit/view.mjs';
import {createBoatPad} from './racePad.mjs';
import {RIDE_BERTHS} from './rideBerths.ts';
import {clubWorld,clubLocal} from './boatClubPlan.ts';
import * as T from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {solveLimb} from '../../runtime/ride-core/src/limbIK.ts';
import {createSkiAnimation} from './jetSkiMotion.ts';
import {BoatController} from './boatController.ts';
import {fitBoatPilot} from './boatPilot.ts';
import {BoatPassenger} from './boatPassenger.ts';
import {boerboelModel} from './parkCompanion.ts';
import {BoatCockpit} from './boatCockpit.ts';
import {BoatSpray} from './boatHullSpray.ts';
import {BoatWake} from './boatWake.ts';
import {BoatJets} from './boatJets.ts';
import {smoothHelm} from './boatEffectsState.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import {hullWaterline,type BoatKind} from './boatProfiles.ts';
import {speedMph} from './speedUnits.ts';
import type {ParkTerrain} from './terrain.ts';
import type {FlightObstacle} from './hoverController.ts';
import {getDisplayedWater,newWaterPose,fixedWaterPose,observeDisplayedWaterView} from './displayedWater.ts';
import {getWorldWeather} from './weatherRegistry.ts';
import {installBoatMaritime} from './maritimePresentation.ts';
import {MaritimeHullAppearance} from './maritimeAppearance.ts';
import {loadBoatSkins,saveBoatSkins,resolveBoatSkin} from './boatSkinPreferences.ts';
import {installBoatSkinSettings} from './boatSkinSettings.ts';
import {parseSkyEnvironment,type SkyEnvironment} from './skyEnvironment.ts';
type Hooks={pilotClips?:T.AnimationClip[];companion?:()=>boolean;view?:(view:SurfaceView|'center')=>void;pad?:ReturnType<typeof createBoatPad>;allowed:()=>boolean;enter:()=>void;exit:()=>void;mainMenu?:()=>void;night:()=>number;prepareMaterial?:Parameters<typeof applyRealisticMaterials>[2]};
function prepareBoat(group:T.Object3D,hero:T.Object3D,prepareBase?:Parameters<typeof applyRealisticMaterials>[2],ski=false,clips:T.AnimationClip[]=[]){
 fitRiverFinish(group);
 const required=(name:string)=>{const node=group.getObjectByName(name);if(!node)throw Error('Boat asset is missing '+name);return node;};
 const eye=required('Driver_Eye'),hip=required('Driver_Hip'),wheel=required('Helm_Wheel'),panel=required('Cockpit_Display');if(!(panel instanceof T.Mesh))throw Error('Boat instrument panel must be a mesh');
 group.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true;for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof T.MeshStandardMaterial&&m.transparent){m.depthWrite=false;m.side=T.DoubleSide;}}});
 const rider=clone(hero);rider.position.set(0,0,0);rider.rotation.set(0,0,0);rider.scale.setScalar(ski?.94:.82);group.add(rider);group.updateMatrixWorld(true);
 const hips=rider.getObjectByName('Hips');
 const pilot=ski?undefined:fitBoatPilot(rider,hip,wheel,clips);
 if(ski&&hips){
  const target=hip.getWorldPosition(new T.Vector3());hips.position.copy(hips.parent!.worldToLocal(target.clone()));group.updateMatrixWorld(true);
  for(const [side,sign]of [['Left',1],['Right',-1]] as const){
   for(const arm of [false,true]){
    const upper=rider.getObjectByName(side+(arm?'Arm':'UpLeg')),knee=rider.getObjectByName(side+(arm?'ForeArm':'Leg')),foot=rider.getObjectByName(side+(arm?'Hand':'Foot'));
    if(!upper||!knee||!foot)continue;
    const end=arm?wheel.getWorldPosition(new T.Vector3()).add(new T.Vector3(sign*.292,.032,-.04)):target.clone().add(new T.Vector3(sign*.355,-.319,.055));
    solveLimb({upper,knee,foot},end,new T.Vector3(arm?sign:sign*.28,arm?-.4:.25,arm?-.2:1),undefined,.98);
   }
  }
 }
 group.updateMatrixWorld(true);group.visible=false;
 const arms=!ski?[]: (['Left','Right'] as const).flatMap((side,index)=>{
  const upper=rider.getObjectByName(side+'Arm'),knee=rider.getObjectByName(side+'ForeArm'),foot=rider.getObjectByName(side+'Hand');
  return upper&&knee&&foot?[{upper,knee,foot,sign:index===0?1:-1,upperRest:upper.quaternion.clone(),kneeRest:knee.quaternion.clone()}]:[];
 });
 const lamps=['Nav_Port','Nav_Starboard'].map(required),cockpit=new BoatCockpit(panel);applyRealisticMaterials(group,'boat',prepareBase);const jets=ski?null:new BoatJets(group),appearance=new MaritimeHullAppearance(group);const motion=ski?createSkiAnimation(group,rider,wheel):undefined;return{group,rider,wheel,eye,lamps,cockpit,pilot,arms,jets,appearance,motion};
}
type ClubBoat=ReturnType<typeof prepareBoat>&{sim:BoatController;sampleBerth:ReturnType<typeof fixedWaterPose>};
type ClubBoatAssets={offshore:T.Object3D;jetski?:T.Object3D};
type ClubKind=keyof ClubBoatAssets;
type ActiveKind=ClubKind|'race';

export class BoatRide{
 private offshore?:ReturnType<typeof installOffshoreRig>;
 private hatch=document.createElement('button');
 private racer?:import('./fleetChoice.mjs').Racer;
 // Hydrofest has its own controller and authored LODs. No spare hull at the dock.
 private readonly raceSim:BoatController;
 private passenger=new BoatPassenger(boerboelModel);
 get dogAboard(){return this.passenger.aboard;}
 get mirrorRoot():T.Object3D|undefined{
  if(!this.riding)return;
  return this.kind==='race'?this.racer?.root:this.vessel?.group;
 }
 get mirrorKind():ActiveKind{return this.kind;}
 async prepareRace(team='01'){
  this.racer??=await (await import('./fleetChoice.mjs')).prepareRacer(this.scene,team);
  this.racer.setTeam(team);
 }
 boardRace(){if(this.racer)this.launch('race');}
 laps?:ReturnType<typeof installLaps>;
 riding=false;private kind:ActiveKind='offshore';private readonly boats=new Map<ClubKind,ClubBoat>();
 private mooringLines=new Map<ClubKind,T.LineSegments>();private waterViewCleanup:()=>void;
 private scene:T.Scene;private maritime=new Map<ClubKind,ReturnType<typeof installBoatMaritime>>();private mooredContact=newWaterPose();private ropePoint=new T.Vector3();
 private showView?:(view:string)=>void;
 private lastView='';
 private pad:ReturnType<typeof createBoatPad>;
 private keys=new Set<string>();private hud=document.createElement('section');private info=document.createElement('output');private telemetry=document.createElement('div');private nextHud=0;private reduced=false;private spray:BoatSpray;private trail:BoatWake;
 private readonly skins=loadBoatSkins((()=>{try{return localStorage;}catch{return undefined;}})());
 private sharedSkins:SkyEnvironment|null=null;
 private skinSettings?:ReturnType<typeof installBoatSkinSettings>;
 get sim(){return this.kind==='race'?this.raceSim:this.boats.get(this.kind)!.sim;}
 private get vessel(){return this.kind==='race'?undefined:this.boats.get(this.kind)!;}
 private applySkin(kind:BoatKind){
  if(kind!=='offshore')return;
  const boat=this.boats.get(kind);
  if(!boat)return;
  const shared=this.sharedSkins;
  const selected=resolveBoatSkin(this.skins,kind,shared?.hulls[kind]??null,!!shared);
  if(kind==='offshore')this.offshore?.wrap.set(selected.source==='local'&&this.skins.get(kind).livery==='ghoulies',()=>boat.appearance.set(null));
  if(selected.source==='shared')boat.appearance.set(selected.appearance);
  else boat.appearance.setLocal(selected.appearance);
  if(kind===this.kind)this.refreshSkinHud();
 }
 private refreshSkinHud(){
  if(this.kind==='race'){this.hud.dataset.livery=this.racer!.name;this.hud.dataset.finish='team';return;}
  if(this.kind==='jetski'){this.hud.dataset.livery='garnet';this.hud.dataset.finish='sport';return;}
  const local=this.skins.get(this.kind);
  this.hud.dataset.livery=this.sharedSkins?.hulls[this.kind].livery??local.livery;
  this.hud.dataset.finish=this.sharedSkins?'shared':local.finish;
  this.boats.get(this.kind)!.cockpit.ghoulies=this.hud.dataset.livery==='ghoulies';
  if(this.riding)this.hud.querySelector('#boat-name')!.textContent=(this.boats.get(this.kind)!.cockpit.ghoulies?'GOTHTECH GHOULIES':'LOTTOMIND 2084')+' · '+this.sim.profile.name.toUpperCase();
 }
 setSharedEnvironment(environment:SkyEnvironment|null){this.sharedSkins=parseSkyEnvironment(environment);for(const kind of this.boats.keys())if(kind!=='jetski')this.applySkin(kind);this.skinSettings?.refresh(!!this.sharedSkins);}
 constructor(scene:T.Scene,terrain:ParkTerrain,hero:T.Object3D,private hooks:Hooks,assets:ClubBoatAssets,traffic?:FlightObstacle){
  this.scene=scene;const water=getDisplayedWater(scene);
  this.raceSim=new BoatController(terrain,traffic,'hydroplane',water);
  for(const kind of ['offshore','jetski'] as const){
   const asset=assets[kind];
   if(!asset)continue;
   const berth=RIDE_BERTHS[kind],sim=new BoatController(terrain,traffic,kind,water);
   // The dock probes stay put. Sample the live field for every view,
   // including weather updates and secondary cameras.
   const sampleBerth=fixedWaterPose(sim.water,berth.x,berth.z,berth.heading,sim.profile.length,sim.profile.beam);
   const boat={...prepareBoat(asset,hero,hooks.prepareMaterial,kind==='jetski',hooks.pilotClips),sim,sampleBerth};
   this.boats.set(kind,boat);
   if(kind==='offshore')this.offshore=installOffshoreRig(asset);
   const {group,rider}=boat;
   const u=clubLocal(berth.x,berth.z).u,pierU=kind==='offshore'?-22.2:22.2;
   const points:T.Vector3[]=[];
   for(const v of (kind==='jetski'?[27.85,30.15]:[20,28])){
    const b=clubWorld(u,v),p=clubWorld(pierU,v);
    points.push(new T.Vector3(b.x,.95,b.z),new T.Vector3(p.x,1,p.z));
   }
   const rope=new T.LineSegments(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0xc3b18a}));
   rope.name='Boat Club '+kind+' mooring ropes';
   this.mooringLines.set(kind,rope);
   group.userData.berth=berth;
   scene.add(group,rope);
   cacheIdleVehicleMatrices(rider,group,()=>this.riding&&kind===this.kind,true);
   if(kind!=='jetski'&&getWorldWeather(scene))this.maritime.set(kind,installBoatMaritime(group,scene,{kind,exclude:[rider]}));
   const c=Math.cos(berth.heading),s=Math.sin(berth.heading),position=rope.geometry.getAttribute('position');
   rope.userData.attachments=[0,2].map(i=>{
    if(kind==='jetski')return new T.Vector3(.415,.213,i===0?-1.1:1.02);
    const dx=position.getX(i)-berth.x,dz=position.getZ(i)-berth.z;
    return new T.Vector3(c*dx-s*dz,.9,s*dx+c*dz);
   });
  }
  this.pad=hooks.pad??createBoatPad({allowed:()=>this.riding&&this.hooks.allowed(),camera:()=>document.getElementById('view')?.click(),action:()=>this.exit(),mainMenu:hooks.mainMenu});
  if(hooks.view)this.showView=installWaterViews(this.pad.d,surfaceViews,view=>{
   if(this.riding&&this.hooks.allowed())hooks.view!(view);
  });
  this.spray=new BoatSpray(scene);this.trail=new BoatWake(scene);
  this.hud.id='boat-hud';this.hud.hidden=true;this.hud.innerHTML='<strong id="boat-name"></strong><p>W / S throttle · A / D steer · Space brake assist · V cockpit</p><div class="boat-buttons"><button data-boat="KeyA" aria-label="Steer boat left">←</button><button data-boat="KeyW">Throttle</button><button data-boat="KeyS">Reverse assist</button><button data-boat="KeyD" aria-label="Steer boat right">→</button><button data-boat="Space">Brake</button><button id="boat-exit">Return to shore · F</button></div>';this.telemetry.id='boat-telemetry';this.telemetry.setAttribute('aria-label','Live boat telemetry');this.hud.prepend(this.info,this.telemetry);document.body.append(this.hud);
  this.hud.querySelectorAll<HTMLButtonElement>('[data-boat]').forEach(b=>{b.onpointerdown=e=>{if(!this.hooks.allowed())return;e.preventDefault();b.setPointerCapture(e.pointerId);this.keys.add(b.dataset.boat!);};const up=()=>this.keys.delete(b.dataset.boat!);b.onpointerup=b.onpointercancel=b.onlostpointercapture=up;b.onkeydown=e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();e.stopPropagation();if(this.hooks.allowed())this.keys.add(b.dataset.boat!);}};b.onkeyup=e=>{e.stopPropagation();up();};b.onblur=up;});this.hud.querySelector<HTMLButtonElement>('#boat-exit')!.onclick=()=>this.exit();
  const available=['offshore'] as const;
  for(const [kind,boat] of this.boats){const button=document.createElement('button');button.id=kind==='jetski'?'jetski-enter':'speedboat-enter';button.textContent=boat.sim.profile.name+' · Boat Club dock';button.onclick=()=>{document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d=>d.close());this.board(kind);};document.querySelector('header nav')!.append(button);}
  if(!hooks.pad)this.laps=installLaps(scene,this,this.pad);
  if(typeof location!=='undefined'&&new URLSearchParams(location.search).get('skin')==='ghoulies')
   this.skins.set('offshore',{livery:'ghoulies',finish:'factory'});
  this.hatch.type='button';this.hatch.id='offshore-hatch';this.hatch.hidden=true;
  this.hatch.textContent='Hatch · J';this.hatch.onpointerdown=e=>e.preventDefault();this.hatch.setAttribute('aria-label','Open or close engine covers');
  this.hatch.onclick=()=>{if(this.riding&&this.kind==='offshore'&&this.hooks.allowed())this.offshore?.toggle(this.sim);};
  this.pad.d.append(this.hatch);
  this.skinSettings=installBoatSkinSettings(this.skins,(kind,livery,finish)=>{
   if(!this.sharedSkins&&this.skins.set(kind,{livery,finish})){this.applySkin(kind);try{saveBoatSkins(localStorage,this.skins);}catch{}}
   this.skinSettings?.refresh(!!this.sharedSkins);
  },available);
  for(const kind of available)this.applySkin(kind);
  this.dockBoats();this.waterViewCleanup=observeDisplayedWaterView(scene,()=>this.prepareMooredWaterView());
 }
 board(kind:ClubKind='offshore'){if(this.boats.has(kind))this.launch(kind);}
 private launch(kind:ActiveKind){
  if(!this.hooks.allowed())return;
  this.leave();this.kind=kind;this.laps?.reset();this.refreshSkinHud();this.hooks.enter();
  const berth=RIDE_BERTHS[kind==='race'?'hydroplane':kind];
  this.sim.reset(berth.x,berth.z,berth.heading);
  this.riding=true;this.pad.d.hidden=false;this.hud.hidden=false;
  this.hatch.hidden=kind!=='offshore';
  if(kind==='race'){
   this.racer!.show(this.sim,false,0);
   this.hud.querySelector('#boat-name')!.textContent=this.racer!.name;
  }else{
   const vessel=this.boats.get(kind)!;
   vessel.group.visible=true;vessel.rider.visible=true;
   this.mooringLines.get(kind)!.visible=false;
   this.hud.querySelector('#boat-name')!.textContent='LOTTOMIND 2084 · '+this.sim.profile.name.toUpperCase();
   this.refreshSkinHud();
   vessel.cockpit.update(this.sim,0,true);
  }
  document.body.classList.add('on-boat');document.body.dataset.boatKind=kind;
  this.nextHud=0;document.getElementById('game')?.focus();
 }
 key(e:KeyboardEvent){
  if(!this.riding)return false;
  if(this.kind==='offshore'&&e.code==='KeyJ'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){if(!e.repeat&&this.hooks.allowed())this.offshore?.toggle(this.sim);e.preventDefault();return true;}
  const index=viewIndex(e),center=e.code==='KeyC'&&!e.altKey&&!e.metaKey&&!e.ctrlKey;
  if(this.hooks.view&&(index>=0||center)){
   e.preventDefault();if(!e.repeat&&this.hooks.allowed())this.hooks.view(center?'center':surfaceViews[index]!);
   return true;
  }
  if(!['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyF','KeyR'].includes(e.code))return false;e.preventDefault();this.keys.add(e.code);if(e.code==='KeyF'&&!e.repeat)this.exit();if(e.code==='KeyR'&&!e.repeat){if(this.kind==='race')this.boardRace();else this.board(this.kind)};return true;}
 keyUp(code:string){this.keys.delete(code);}
 clear(){this.pad.reset();this.keys.clear();this.sim.stop();}
 leave(){this.hatch.hidden=true;this.offshore?.reset();this.passenger.dismount();if(this.racer)this.racer.root.visible=false;this.clear();if(this.kind==='race')this.kind='offshore';this.trail.break();this.riding=false;this.pad.d.hidden=true;this.hud.hidden=true;this.dockBoats();document.body.classList.remove('on-boat');delete document.body.dataset.boatKind;}
 private dockBoats(){for(const [kind,b] of this.boats){const p=RIDE_BERTHS[kind],sim=b.sim;sim.reset(p.x,p.z,p.heading);b.group.position.set(p.x,sim.pose.y+hullWaterline[kind],p.z);b.group.rotation.set(sim.pose.pitch,p.heading,sim.pose.roll,'YXZ');b.group.visible=true;b.rider.visible=false;b.wheel.rotation.z=0;b.pilot?.grip();b.motion?.reset();b.jets?.update(0,sim,false,true);this.mooringLines.get(kind)!.visible=true;this.updateMooring(kind);}}
 private updateMooring(kind:ClubKind){
  const b=this.boats.get(kind)!,line=this.mooringLines.get(kind)!,points=line.userData.attachments as T.Vector3[]|undefined;if(!points)return;
  b.group.updateWorldMatrix(true,false);const position=line.geometry.getAttribute('position');for(let i=0;i<points.length;i++){this.ropePoint.copy(points[i]).applyMatrix4(b.group.matrixWorld);position.setXYZ(i*2,this.ropePoint.x,this.ropePoint.y,this.ropePoint.z);}position.needsUpdate=true;
 }
 private exit(){if(!this.hooks.allowed())return;this.leave();this.hooks.exit();}
 private prepareMooredWaterView(){
  const weather=getWorldWeather(this.scene),frame=weather?.getSnapshot();
  for(const [kind,b] of this.boats){const moored=!this.riding||kind!==this.kind;
   if(moored){const p=RIDE_BERTHS[kind],contact=b.sampleBerth(b.sim.water.snapshot(),this.mooredContact);b.group.position.set(p.x,contact.height+hullWaterline[kind],p.z);b.group.rotation.set(contact.pitch,p.heading,contact.roll,'YXZ');this.updateMooring(kind);}
   if(frame&&moored)this.maritime.get(kind)?.update(frame,weather!.sample(b.group.position.x,b.group.position.y+1,b.group.position.z),{moored,night:this.hooks.night()});
   else if(moored)for(const lamp of b.lamps)lamp.traverse(o=>{if(o instanceof T.Mesh&&o.material instanceof T.MeshStandardMaterial){o.material.emissive.copy(o.material.color);o.material.emissiveIntensity=this.hooks.night()>.2?1.8:.15;}});
  }
 }
 updateSubWake(dt:number,pose:Parameters<BoatWake['updateSub']>[1],speed:number,altitude:number,reduced:boolean,load:number,yawRate=0){
  this.trail.updateSub(dt,pose,speed,altitude,1-this.hooks.night()*.7,reduced,load,yawRate);
 }
 endSubWake(){this.trail.endSub();}
 padAction(action:'recover'|'mount'){
  if(!this.riding||!this.hooks.allowed())return;
  if(action==='mount')this.exit();
  else if(this.kind==='race')this.boardRace();
  else this.board(this.kind);
 }
 update(dt:number,running:boolean,time:number,reduced=false,pad?:RidePad){
  this.reduced=reduced;
  const weather=getWorldWeather(this.scene),frame=weather?.getSnapshot();running=running&&(frame?.running??true);
  this.prepareMooredWaterView();
  if(!this.riding){this.trail.update(dt,undefined,running,time,1-this.hooks.night()*.7);this.spray.update(dt,undefined,running,reduced);return;}
  const has=(a:string,b:string)=>this.keys.has(a)||this.keys.has(b);
  this.pad.d.hidden=!running&&!this.pad.d.querySelector('.helm-panel[open]');
  const cmd=this.pad.read({throttle:Number(has('KeyW','ArrowUp'))-Number(has('KeyS','ArrowDown'))+(pad?.throttle??0),steer:Number(has('KeyD','ArrowRight'))-Number(has('KeyA','ArrowLeft'))+(pad?.steer??0),brake:this.keys.has('Space')||!!pad?.primary},running);
  if(running)this.sim.advance(dt,cmd.throttle,cmd.steer,cmd.brake,time);
  else if(frame?.running)this.sim.settleWater(dt);
  const p=this.sim.pose,t=this.sim.telemetry,v=this.vessel, ski=this.kind==='jetski';
  let angle=t.steer;
  if(v&&this.kind!=='race'){
   v.group.position.set(p.x,p.y+hullWaterline[this.kind],p.z);v.group.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
   if(frame)this.maritime.get(this.kind)?.update(frame,weather!.sample(p.x,p.y+1,p.z),{night:this.hooks.night()});
   if(this.kind==='offshore'&&this.hooks.companion?.()){
    this.passenger.update(v.group,'offshore',this.sim,running?dt:0,reduced);
   }else this.passenger.dismount();
   const axis=ski?'y':'z';
   angle=running?smoothHelm(v.wheel.rotation[axis],ski?t.steer*.49:t.steer,dt):v.wheel.rotation[axis];
  if(this.kind==='offshore'&&running&&this.offshore){
   const rig=this.offshore;rig.update(this.sim,dt);
   const state=rig.open?'Close hatch':Math.abs(p.speed)>.45?'Stop for hatch':'Hatch · J';
   if(this.hatch.textContent!==state)this.hatch.textContent=state;
   this.hatch.disabled=Math.abs(p.speed)>.45;this.hatch.setAttribute('aria-pressed',String(rig.open));
   this.hud.dataset.hatch=rig.lift.toFixed(2);this.hud.dataset.levers=rig.throttle.toFixed(2);
  }
   if(running)v.motion?.update(this.sim,dt,angle,reduced,cmd.brake);
   if((ski&&running)||Math.abs(angle-v.wheel.rotation[axis])>.00001){
    v.wheel.rotation[axis]=angle;v.group.updateMatrixWorld(true);v.pilot?.grip();
    for(const arm of v.arms){arm.upper.quaternion.copy(arm.upperRest);arm.knee.quaternion.copy(arm.kneeRest);const target=v.wheel.localToWorld(new T.Vector3(arm.sign*.292,.032,-.04)),hint=new T.Vector3(arm.sign,-.4,-.2).transformDirection(v.group.matrixWorld);solveLimb(arm,target,hint,undefined,.98);}
   }
   if(!frame)for(const lamp of v.lamps)lamp.traverse(o=>{if(o instanceof T.Mesh&&o.material instanceof T.MeshStandardMaterial){o.material.emissive.copy(o.material.color);o.material.emissiveIntensity=this.hooks.night()>.2?1.8:.15;}});
  }
  if(this.sim.collision)this.pad.reset();
  const circuit=this.laps?.update(running?dt:0);
  this.pad.paint({speed:p.speed,max:this.sim.profile.maxSpeed,danger:!!this.sim.collision,
    title:this.sim.collision?'CONTACT':cmd.brake?'BRAKE':p.speed<-.05?'ASTERN':t.planing>.6?'PLANING':'CRUISE',
    info:circuit||(ski?'JET SKI':this.kind==='race'?'HYDROFEST':'OFFSHORE')+'  ·  '+Math.round(t.rpm)+' RPM'});
  v?.cockpit.update(this.sim,time);
  this.spray.update(dt,this.sim,running,reduced);this.trail.update(dt,this.sim,running,time,1-this.hooks.night()*.7,reduced);v?.jets?.update(dt,this.sim,running,reduced);
  this.hud.dataset.helm=angle.toFixed(4);this.hud.dataset.jet=(v?.jets?.intensity??0).toFixed(3);this.hud.dataset.wake=String(this.trail.history.count);
  if(time>=this.nextHud){this.nextHud=time+.1;this.info.textContent=speedMph(p.speed)+' MPH · '+(this.sim.collision?'Hull contact — steer clear':t.planing>.8?'On plane':'Boat Club waterfront');this.telemetry.textContent=Math.abs(p.speed).toFixed(1)+' m/s · '+(this.kind==='race'?'N2 '+t.powerPercent.toFixed(0)+'%':Math.round(t.rpm)+' RPM')+' · Power '+t.powerPercent.toFixed(0)+'% · '+t.gForce.toFixed(2)+' G';this.hud.dataset.speed=p.speed.toFixed(3);this.hud.dataset.heading=p.heading.toFixed(4);this.hud.dataset.power=t.powerPercent.toFixed(1);this.hud.dataset.collision=String(this.sim.collision);}
 }
 camera(camera:T.PerspectiveCamera,first:boolean,yaw:number,pitch:number,dt:number,snap:boolean,view:ThirdView='chase'){
  const activeView=first?'fpp':view;
  if(activeView!==this.lastView){snap=true;this.lastView=activeView;this.showView?.(activeView);}
  const framing=cameraFraming(first?'chase':view,'boat');
  const p=this.sim.pose,v=this.vessel,lead=this.reduced?0:this.sim.telemetry.yawRate*.20,a=p.heading+yaw+lead,look=new T.Vector3(p.x,p.y+.9,p.z),at=look.clone();this.hud.dataset.view=first?'cockpit':view;
  camera.up.set(0,1,0);
  if(v){v.rider.visible=!first;v.group.updateMatrixWorld(true);}
  else this.racer!.show(this.sim,first,dt);
  if(first){(v?v.eye:this.racer!.eye).getWorldPosition(at);look.copy(at).add(new T.Vector3(Math.sin(a)*10,-Math.tan(pitch+(this.kind==='jetski'?.155:0)+(this.reduced?0:p.pitch))*10,Math.cos(a)*10));}
  else{const ski=this.kind==='jetski',follow=(ski?5.25:this.kind==='race'?12:10)*framing.distanceScale;at.add(new T.Vector3(-Math.sin(a)*follow+Math.cos(a)*framing.side,(ski?1.84:3.6)+pitch*3+framing.heightDelta,-Math.cos(a)*follow-Math.sin(a)*framing.side));const d=at.clone().sub(look),l=d.length();d.normalize();const h=this.sim.terrain.raycastCamera(look,d,l,.2);if(h!==null)at.copy(look).addScaledVector(d,Math.max(.3,h-.2));}
  if(v&&!first&&this.kind==='offshore'&&this.offshore&&this.offshore.lift>0){
   const t=T.MathUtils.smoothstep(this.offshore.lift,0,.86);
   const hinge=v.group.localToWorld(new T.Vector3(0,.71,-2.95));
   at.lerp(v.group.localToWorld(new T.Vector3(1.37,2.49,-1.66)),t);
   look.lerp(hinge,t);
  }
  camera.position.lerp(at,first||snap?1:1-Math.exp(-dt*14));camera.lookAt(look);const fov=first?68:60+framing.fovDelta;if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
 }
 get wake(){
  const p=this.sim.pose,t=this.sim.telemetry,heading=p.heading+(p.speed<0?Math.PI:0);
  if(!this.riding||this.sim.waveState.airborne)return null;
  const ski=this.kind==='jetski',hydro=this.kind==='race',load=this.reduced?0:t.planing;
  return {x:p.x,z:p.z,dx:Math.sin(heading),dz:Math.cos(heading),
   length:ski?12+22*t.planing:hydro?36+55*t.planing:24+15*t.planing,
   width:(ski?1.5:hydro?4.5:3)+.65*load,power:Math.min(.95,Math.abs(p.speed)/18)*(1+.52*load)};
 }
 diagnostics(){
  const root=this.kind==='race'?this.racer!.root:this.boats.get(this.kind)!.group;
  return{riding:this.riding,dogAboard:this.dogAboard,...this.sim.diagnostics(),renderPose:{x:root.position.x,y:root.position.y,z:root.position.z,pitch:root.rotation.x,roll:root.rotation.z},modelWaterlineOffset:this.kind==='race'?0:hullWaterline[this.kind],wake:this.trail.diagnostics(),spray:this.spray.diagnostics(),moored:[...this.boats].filter(([kind])=>!this.riding||kind!==this.kind).map(([kind,boat])=>({kind,y:boat.group.position.y,pitch:boat.group.rotation.x,roll:boat.group.rotation.z,ropeAttached:this.mooringLines.get(kind)!.visible}))};}
 dispose(){this.hatch.remove();this.offshore?.wrap.dispose();this.racer?.root.removeFromParent();this.passenger.dispose();this.pad.dispose();this.skinSettings?.dispose();this.waterViewCleanup();this.spray.dispose();this.trail.dispose();for(const boat of this.boats.values()){boat.pilot?.dispose();boat.appearance.dispose();}for(const value of this.maritime.values())value.dispose();for(const line of this.mooringLines.values()){line.removeFromParent();line.geometry.dispose();(line.material as T.Material).dispose();}this.hud.remove();}
}
