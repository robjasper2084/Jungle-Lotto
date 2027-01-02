import type {RidePad} from './islandController.ts';
import {cameraFraming,type ThirdView} from './precisionCamera.ts';
import {cacheIdleVehicleMatrices} from './idleVehicleMatrices.ts';
import {HoverIdleMotion,idleHoverInputActive} from './hoverIdleMotion.ts';
import {circuitCameraOffset} from './skyCircuitMotion.ts';
import type {CircuitFlight} from './skyCircuitNetwork.ts';
import type {TrialPose} from './trialRules.ts';
import {stickAxes} from './mobileInput.ts';
import {REFERENCE_STYLE} from './sunsetReferencePolicy.ts';
import {animeRider,glowVehicle} from './referenceActors.ts';
import type {CockpitRadio} from './cockpitRadio.ts';
import {waitForRideModel} from './rideModelWait.ts';
import {installHoverPresentation} from './visualPolishHud.ts';
import {hoverHelpText} from './visualPolishPolicy.ts';
import {attachMichiganPlate} from './michiganPlate.ts';
import {speedMph} from './speedUnits.ts';
import {HoverFirstPerson} from './hoverFirstPerson.ts';


import {applyRealisticMaterials} from './realisticMaterials.ts';
import {invalidateAnimatedShadow} from '../../runtime/ride-core/src/shadowBudget.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HoverControls} from './hoverControls.ts';
import {DRIVE_GEARS,gearLabel,type DriveGear} from './hoverTransmission.ts';
import {CockpitLcd} from './cockpitLcd.ts';
import {HoverAudio} from './hoverAudio.ts';
import {HoverController,flightAxis,type FlightObstacle} from './hoverController.ts';
import {verticalFlightPreview,flightDensity} from './verticalFlightController.ts';
import {hoverV3Preview,hoverProfileForVehicle,previewWeatherWind} from './hoverThrustProfile.ts';
import {getWorldWeather} from './weatherRegistry.ts';
import {JasperAvionics} from './jasperAvionics.ts';
import {segment,type ParkTerrain} from './terrain.ts';
import './hover.css';
import {HoverLighting,LED_COLORS} from './hoverLighting.ts';
import {applyTrick} from './patrolTricks.ts';
import {jetsonStuntHeight,type PatrolTrick} from './patrolMoves.ts';
import {hoverPatrolControls} from './hoverPatrolControls.ts';
import {HoverRiderRig} from './hoverRiderMotion.ts';
import {bikeRider,type BikeRider} from './bikeRiderChoice.ts';
import {fitBikeRider} from './bikeRiderKit.ts';
import {createVehicleModel,type VehicleModel} from './vehicles/models.ts';
import {authoredChoice,authoredName,type AuthoredChoice} from './vehicles/choices.ts';
import {CorleoController} from './vehicles/corleoController.ts';
import type {RideChoice} from './rideChoice.ts';
import {VehicleHeadlamp} from './vehicles/headlamp.ts';
import {VehicleReadinessError,vehicleReadinessError,vehicleFailure,vehicleShaderPreparationError} from './vehicleReadiness.ts';
type Pose={x:number;y:number;z:number;headingY:number};
type Hooks={pose:()=>Pose;blocked:()=>boolean;entered:()=>void;exited:(p:{x:number;y:number;z:number;heading:number})=>void;touch:()=>boolean;compactDashboard?:boolean;nightAmount?:()=>number;obstacle?:FlightObstacle;vehicleLocked?:()=>boolean;verticalAllowed?:()=>boolean;restartTrial?:()=>void;prepareScene?:(model:T.Object3D,signal?:AbortSignal)=>Promise<void>};
const keyCodes=['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyE','KeyQ','Space','ShiftLeft','ShiftRight','KeyG','KeyJ','KeyF','KeyL','KeyH','KeyK','KeyR','KeyC','BracketLeft','BracketRight','KeyX','Minus','Equal'];
const trickActions=[['left','Roll left'],['right','Roll right'],['front','Front flip'],['back','Backflip']] as const;
export class HoverRide {
 tabletFlightView=false;
 sim:HoverController;
 private readonly thrustPreview=hoverV3Preview(window.location.search);
 private readonly verticalPreview=verticalFlightPreview(window.location.search);
 private authored?:VehicleModel;
 private jetsonExiting=false;
 private jetsonFloor=(x:number,z:number)=>this.sim.floor(x,z);
 private selected?:AuthoredChoice;
 private police=false;
 private patrol?:ReturnType<typeof hoverPatrolControls>;
 private patrolButtons:HTMLButtonElement[]=[];
 private readonly patrolPanel=document.createElement('div');
 private readonly performanceButton=document.createElement('button');
 private get advancedFlight(){return this.police||this.sim.jetsonHull;}
 private performanceAction(){
  if(!this.advancedFlight||!this.riding||this.hooks.blocked()||this.hooks.vehicleLocked?.())return;
  if(this.sim.patrolMoves.active){this.say('Finish the maneuver before changing modes.');return;}
  this.say(this.sim.togglePerformance()?(this.sim.jetsonHull?'High performance · Rolls and flips 1–4':'High performance · Patrol mode'):'Standard flight · 5 for high performance');
  this.refreshPatrol();
 }
 private flyTrick(move:PatrolTrick){
  if(!this.sim.jetsonHull||!this.riding||this.hooks.blocked()||this.hooks.vehicleLocked?.())return;
  if(!this.sim.highPerformance){this.say('Press 5 for high performance before a roll or flip.');return;}
  if(this.sim.patrolMoves.active)return;
  if(this.authored?.jetson&&this.authored.jetson.closure!==1){this.say('Wait for the cockpit to close.');return;}
  if(!this.sim.startTrick(move)){this.say('Climb to at least '+jetsonStuntHeight+' m and find clear, level air.');return;}
  this.hud.querySelector<HTMLDetailsElement>('.hover-lighting')!.open=false;
  this.say(trickActions.find(([id])=>id===move)![1]);
 }
 private patrolAction(action:'beacon'|'wail'|'yelp'){
  if(!this.patrol||!this.riding||this.hooks.blocked())return;
  this.patrol.action(action);this.refreshPatrol();
 }
 private refreshPatrol(){
  if(!this.advancedFlight)return;
  const high=this.sim.highPerformance;
  if(this.performanceButton.getAttribute('aria-pressed')!==String(high)){
   this.performanceButton.setAttribute('aria-pressed',String(high));
   this.performanceButton.textContent='High performance · '+(high?'On':'Off')+' · 5';
  }
  this.sportSteering.disabled=high;
  if(!this.patrol)return;
  const siren=this.patrol.siren;
  this.patrolButtons.forEach((button,i)=>{
   const on=String(i?siren===i:this.patrol!.lights);
   if(button.getAttribute('aria-pressed')!==on)button.setAttribute('aria-pressed',on);
  });
 }
 get vehicle(){return this.selected?.vehicle??'hoverbike';}
 private riderChoice:BikeRider='hero';
 private outfit?:ReturnType<typeof fitBikeRider>;
 get selection(){return this.selected?{...this.selected}:{vehicle:this.police?'patrol-hover' as const:'hoverbike' as const,bikeRider:this.riderChoice,pilot:undefined,livery:undefined};}
 get visualModel(){return this.authored?.root??this.model;}
 private get rideLabel(){return this.selected?authoredName(this.selected.vehicle):this.police?'DPD Hoverbike 517':'hoverbike';}
 async selectVehicle(choice:RideChoice,scene:T.Scene,signal?:AbortSignal){
  const selected=authoredChoice(choice),police=choice.vehicle==='patrol-hover';
  const rider=selected?'hero':bikeRider(choice.vehicle,choice.bikeRider);
  if(this.riderChoice===rider&&this.police===police&&JSON.stringify(selected)===JSON.stringify(this.selected))return;
  if(signal?.aborted)throw signal.reason;
  const next=await (async()=>{try{return selected?await createVehicleModel(selected,{signal,compactDashboard:this.hooks.compactDashboard}):undefined;}
   catch(error){throw vehicleReadinessError(error,'RESOURCE_NOT_READY');}})();
  if(signal?.aborted){next?.dispose();throw signal.reason;}
  this.leaveForTravel();this.patrol?.dispose();this.patrol=undefined;this.police=police;
  this.outfit?.dispose();this.outfit=undefined;this.riderChoice=rider;
  this.patrolPanel.hidden=!police&&selected?.vehicle!=='jetson';
  this.patrolPanel.setAttribute('aria-label',police?'Police flight and emergency equipment':'Jetson flight performance');
  for(const button of this.patrolButtons)button.hidden=!police;
  this.hud.querySelector('.hover-lighting summary')!.textContent=police?'Patrol, flight & lighting':'Flight & lighting';
  this.authored?.dispose();this.authored=next;this.selected=selected;
  if(next){next.root.visible=false;scene.add(next.root);}
  this.sim=selected?.vehicle==='corleo'?new CorleoController(this.terrain,this.terrain.map.spawn,this.hooks.obstacle):new HoverController(this.terrain,this.terrain.map.spawn,this.hooks.obstacle,hoverProfileForVehicle(selected?.vehicle??'hoverbike',this.thrustPreview),selected?.vehicle==='jetson');
  if(police)this.sim.setPatrolBike(true);
  this.patrolPanel.querySelectorAll<HTMLElement>('[data-trick], small').forEach(control=>control.hidden=!this.sim.jetsonHull);
  this.refreshPatrol();
  this.hud.dataset.vehicle=this.vehicle;this.hud.setAttribute('aria-label',this.rideLabel+' controls');this.hud.querySelector('.hover-title strong')!.textContent=this.rideLabel;
  this.hud.querySelector('.hover-energy label')!.textContent=this.vehicle==='corleo'?'DRIVE ENERGY':'FAN ENERGY';
  this.enterButton.textContent='Ride '+this.rideLabel+' · B';
 }
 riding=false;
 private fittedArms?:HoverFirstPerson;private radio?:CockpitRadio;private radioCanvas?:HTMLCanvasElement;
 setRadio(radio:CockpitRadio,canvas:HTMLCanvasElement){this.radio=radio;this.radioCanvas=canvas;this.cockpit?.connectRadio(radio,canvas);}
 private model:T.Group|undefined;private cockpit?:CockpitLcd;private controls?:HoverControls;private driveSelect!:HTMLSelectElement;
 /** Read-only lifetime LCD work counts for capture-boundary snapshots. */
 get cockpitDisplayDiagnostics(){return this.cockpit?.diagnostics??null;}
 private loading:Promise<void>|undefined;
 private mountGeneration=0;private mountAbort:AbortController|undefined;private savedDriveGear?:DriveGear;
 get mountPreparing(){return !!this.mountAbort;}
 private mountState(state:'idle'|'preparing'|'ready'|'blocked'|'failed'|'cancelled',stage:string,error?:unknown){
  this.hud.dataset.mountState=state;this.hud.dataset.mountStage=stage;
  const failure=error===undefined?null:vehicleFailure(error);
  if(failure){this.hud.dataset.mountErrorCode=failure.code;this.hud.dataset.mountErrorMessage=failure.message;}
  else{delete this.hud.dataset.mountErrorCode;delete this.hud.dataset.mountErrorMessage;}
  const detail={state,stage,vehicle:this.vehicle,ready:state==='ready',hudVisible:!this.hud.hidden,generation:this.mountGeneration,failure};
  this.hud.dispatchEvent(new CustomEvent('VehicleMountState',{bubbles:true,detail}));
  if(state==='ready')this.hud.dispatchEvent(new CustomEvent('VehicleReady',{bubbles:true,detail}));
 }
 private pressed=new Set<string>();
 private stick={x:0,y:0,id:-1,cx:0,cy:0};
 private circuitBoost=0;private circuitWind={x:0,z:0};private circuitTeammate:TrialPose|null=null;
 private readonly teamCameraOffset=new T.Vector3();private teamCameraBack=0;
 private rider:HoverRiderRig|undefined;
 private motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');
 private motionCheckbox=document.querySelector<HTMLInputElement>('#motion');
 private steerBlend=0;
 private readonly sportSteering=document.createElement('button');
 private idleHover=new HoverIdleMotion();private idleFirstPerson=true;
 private rotors:T.Object3D[]=[];
 private pods:{o:T.Object3D;q:T.Quaternion}[]=[];
 private gear:{o:T.Object3D;q:T.Quaternion}[]=[];
 private bars:T.Object3D|undefined;
 private barsRest=new T.Quaternion();
 private hero:T.Object3D|undefined;
 private cockpitHidden:T.Object3D[]=[];
 private fpvArms:T.Object3D|undefined;
 private lights:T.MeshStandardMaterial[]=[];
 private brakes:T.MeshStandardMaterial[]=[];
 private localRotation=new T.Quaternion();
 private localEuler=new T.Euler();private yAxis=new T.Vector3(0,1,0);private zAxis=new T.Vector3(0,0,1);
 private lightOn=true;private highBeam=false;private ledColor='#79dfff';private ledMode='solid';private lighting?:HoverLighting;private ledInput!:HTMLInputElement;private ledSelect!:HTMLSelectElement;
 private gearBlend=0;
 private messageUntil=0;
 private lastUI=0;
 private lastCockpitRefresh=0;
 private sound=new HoverAudio();
 private greetingPending=false;
 private readonly jasper:JasperAvionics;
 private jasperDisplay!:HTMLElement;
 private enterButton:HTMLButtonElement;
 private hud:HTMLElement;
 private notice:HTMLElement;
 private speed:HTMLElement;
 private altitude:HTMLElement;
 private mode:HTMLElement;
 private touchPad:HTMLElement;
 constructor(private readonly scene:T.Scene,readonly terrain:ParkTerrain,private hooks:Hooks,private readonly authoredHeadlamp=new VehicleHeadlamp(scene)){
  this.sim=new HoverController(terrain,terrain.map.spawn,hooks.obstacle,hoverProfileForVehicle('hoverbike',this.thrustPreview));
  // Reuses existing world geometry and traffic raycasts, sampled at most 4Hz.
  // No AI model, extra camera, network call, or startup work is introduced.
  this.jasper=new JasperAvionics({
   floor:(x,z)=>this.sim.floor(x,z),
   obstacle:(origin,direction,distance)=>{
    const terrainHit=this.terrain.raycastFlight(origin,direction,distance,1.02);
    const trafficHit=this.hooks.obstacle?.(origin,direction,distance,1.02);
    if(terrainHit===null)return trafficHit??null;
    return trafficHit===null||trafficHit===undefined?terrainHit:Math.min(terrainHit,trafficHit);
   }
  });
  this.enterButton=document.createElement('button');this.enterButton.id='hover-enter';this.enterButton.textContent='Ride hoverbike · B';
  document.querySelector('header nav')!.prepend(this.enterButton);this.enterButton.onclick=()=>{if(this.riding)this.exit();else void this.mount(scene);};
  this.hud=document.createElement('section');this.hud.id='hover-hud';this.hud.hidden=true;this.hud.dataset.mountState='idle';this.hud.dataset.mountStage='idle';this.hud.setAttribute('aria-label','Hoverbike controls');
  this.hud.innerHTML='<div class="hover-title"><span>SWOOP / 2084</span><strong>HOVERBIKE</strong></div><div class="hover-instruments"><div><b id="hover-speed">0</b><span>MPH</span></div><div><b id="hover-altitude">0.2</b><span>METRES AGL</span></div><output id="hover-mode">LANDED</output><output id="hover-drive" aria-label="Drive gear">AUTO</output><div class="hover-energy"><label for="hover-energy">FAN ENERGY</label><meter id="hover-energy" min="0" max="1" value="1"></meter><span id="hover-energy-text">100%</span></div></div><p id="hover-notice" role="status">Take off to ride.</p><div class="hover-actions"><button data-hold="ShiftLeft" id="hover-boost" aria-label="Hold for speed boost (Shift)" aria-pressed="false">BOOST · Shift</button><button data-hover="takeoff">Take off · G</button><button data-hover="lights" aria-pressed="true">Headlights · L</button><button data-hover="sound" aria-pressed="false">Sound off</button><button data-hover="reset">Recover · R</button><button data-hover="exit">Get off · F</button></div><div class="hover-cruise" role="group" aria-label="Cruise speed lock"><button data-hover="cruise" id="hover-cruise" aria-pressed="false" title="Lock current speed; brake to cancel">Lock speed · X</button><div id="hover-cruise-adjust" hidden><button data-hover="cruise-down" aria-label="Decrease cruise speed by 5 mph">−</button><output id="hover-cruise-target" aria-live="polite">Cruise off</output><button data-hover="cruise-up" aria-label="Increase cruise speed by 5 mph">+</button></div></div><details class="hover-lighting"><summary>Flight & lighting</summary><div><label>Drive gear<select id="hover-drive-gear"><option value="auto">Automatic</option><option value="0">Neutral</option><option value="1">1 · Precision</option><option value="2">2 · Cruise</option><option value="3">3 · Sport</option></select></label><p class="hover-drive-help">Hold clutch C to shift with [ / ]. Neutral cuts drive; hover stays active.</p><button data-hold="KeyC" aria-label="Hold clutch">Clutch · C</button><label>LED color<input type="color" id="hover-led-color" value="#79dfff"></label><label>LED effect<select id="hover-led-mode"><option value="solid">Solid color</option><option value="cycle">Slow color cycle</option><option value="off">LEDs off</option></select></label><button data-hover="color">Next color · K</button><button data-hover="beam" aria-pressed="false">High beam · H</button></div></details><p class="hover-help">W / S speed · A / D steer · E / Q up / down · Space brake · X lock speed · − / = adjust · Shift boost · V camera · drag to look</p><div class="hover-touch" aria-label="Hoverbike touch controls"><div id="hover-flight-stick" aria-label="Flight joystick" role="group"><span>MOVE</span><i></i></div><div class="hover-steer"><button data-hold="ArrowLeft" aria-label="Turn left">←</button><button data-hold="ArrowRight" aria-label="Turn right">→</button></div><div class="hover-lift"><button data-hold="KeyE" aria-label="Ascend">↑ UP</button><button data-hold="KeyQ" aria-label="Descend">↓ DOWN</button></div><div class="hover-pedals"><button data-hold="Space">BRAKE</button><button data-hold="KeyS">REVERSE</button><button data-hold="KeyW" class="hover-throttle">THROTTLE</button></div></div>';
  this.patrolPanel.className='hover-patrol';this.patrolPanel.hidden=true;
  this.patrolPanel.setAttribute('role','group');this.patrolPanel.setAttribute('aria-label','Police flight and emergency equipment');
  this.performanceButton.type='button';this.performanceButton.onclick=()=>this.performanceAction();
  this.patrolPanel.append(this.performanceButton);
  trickActions.forEach(([move,label],i)=>{
   const b=document.createElement('button');b.type='button';b.textContent=label+' · '+(i+1);
   b.dataset.trick=move;b.onclick=()=>this.flyTrick(move);this.patrolPanel.append(b);
  });
  for(const [action,title] of [['beacon','Beacons · B'],['wail','Wail · N'],['yelp','Yelp · Y']] as const){
   const button=document.createElement('button');button.type='button';button.textContent=title;
   button.dataset.hoverPatrol=action;button.setAttribute('aria-pressed','false');
   button.onclick=()=>this.patrolAction(action);
   this.patrolPanel.append(button);this.patrolButtons.push(button);
  }
  const instructions=document.createElement('small');
  instructions.textContent='Rolls and flips require high performance and '+jetsonStuntHeight+' m of clearance.';
  this.patrolPanel.append(instructions);this.hud.querySelector('.hover-lighting>div')!.prepend(this.patrolPanel);
  document.body.append(this.hud);
  this.jasperDisplay=document.createElement('aside');
  this.jasperDisplay.id='jasper-avionics';
  this.jasperDisplay.setAttribute('aria-label','JASPER flight avionics');
  this.jasperDisplay.innerHTML='<strong>JASPER</strong><output id="jasper-readiness" aria-label="JASPER readiness">STANDBY</output><output id="jasper-radar" aria-label="Forward hazard scan">RADAR STANDBY</output><span id="jasper-advice">Standing by</span><small id="jasper-context">SENSORS OFF</small>';
  this.hud.querySelector('.hover-instruments')!.after(this.jasperDisplay);
  this.notice=this.hud.querySelector('#hover-notice')!;this.speed=this.hud.querySelector('#hover-speed')!;this.altitude=this.hud.querySelector('#hover-altitude')!;this.mode=this.hud.querySelector('#hover-mode')!;this.touchPad=this.hud.querySelector('.hover-touch')!;
    this.soundButton();const voiceLabel=document.createElement('label'),voiceToggle=document.createElement('input');voiceLabel.textContent='Jasper voice and flight warnings';voiceToggle.type='checkbox';voiceToggle.checked=this.sound.voiceEnabled;voiceToggle.onchange=()=>this.sound.setVoice(voiceToggle.checked);voiceLabel.append(voiceToggle);this.hud.querySelector('.hover-lighting>div')!.append(voiceLabel);
installHoverPresentation(this.hud);
  this.sportSteering.type='button';
  this.sportSteering.textContent='Sport steering';
  this.sportSteering.onclick=()=>{
   if(this.sim.activeThrustProfile!=='jetson'||this.hooks.blocked())return;
   this.sim.jetsonSportSteering=!this.sim.jetsonSportSteering;
   this.refresh();
  };
  this.hud.querySelector('.hover-lighting>div')!.prepend(this.sportSteering);
  this.driveSelect=this.hud.querySelector('#hover-drive-gear')!;this.driveSelect.onchange=()=>this.selectGear(this.driveSelect.value==='auto'?'auto':Number(this.driveSelect.value) as DriveGear);

  const corleoControls=document.createElement('div');corleoControls.className='corleo-actions';corleoControls.innerHTML='<button type="button" data-hold="ShiftLeft">RUN · Shift</button><button type="button" data-hover="crawl" aria-pressed="false">CRAWL · C</button><button type="button" data-hover="jump">JUMP · J</button>';this.hud.querySelector('.hover-actions')?.append(corleoControls);
  this.bindFlightStick();
  this.ledInput=this.hud.querySelector('#hover-led-color')!;this.ledSelect=this.hud.querySelector('#hover-led-mode')!;
  try{const prefs=JSON.parse(localStorage.getItem('belle-hover-lighting')||'{}');if(/^#[0-9a-f]{6}$/i.test(prefs.color))this.ledColor=prefs.color;if(['solid','cycle','off'].includes(prefs.mode))this.ledMode=prefs.mode;}catch{}this.ledInput.value=this.ledColor;this.ledSelect.value=this.ledMode;
  this.ledInput.oninput=()=>{this.ledColor=this.ledInput.value;this.saveLighting();};this.ledSelect.onchange=()=>{this.ledMode=this.ledSelect.value;this.saveLighting();};
  this.hud.querySelectorAll<HTMLButtonElement>('[data-hover]').forEach(b=>b.onclick=()=>{
   if(b.dataset.hover==='reset'&&this.hooks.vehicleLocked?.()){this.hooks.restartTrial?.();return;}
   if(this.hooks.blocked())return;
   switch(b.dataset.hover){case'crawl':if(this.sim instanceof CorleoController)this.sim.toggleCrawl();break;case'jump':if(this.sim instanceof CorleoController)this.sim.launch();break;case'cruise':this.toggleCruise();break;case'cruise-down':this.sim.adjustCruise(-5);this.refresh();break;case'cruise-up':this.sim.adjustCruise(5);this.refresh();break;case'takeoff':this.toggleFlight();break;case'lights':this.toggleLights();break;case'beam':this.toggleBeam();break;case'color':this.nextColor();break;case'sound':this.toggleSound();break;case'reset':this.recover();break;case'exit':this.exit();break;}
  });
  this.hud.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach(b=>{
   const key=b.dataset.hold!;
   b.onpointerdown=e=>{if(this.hooks.blocked()||e.button!==0)return;e.preventDefault();b.setPointerCapture(e.pointerId);this.pressed.add(key);b.dataset.held='true';};
   const release=()=>{this.pressed.delete(key);delete b.dataset.held;};b.onpointerup=release;b.onpointercancel=release;b.onlostpointercapture=release;
  });
  window.addEventListener('keydown',e=>{
   if(e.defaultPrevented)return;
   if(e.code==='KeyB'&&!e.repeat&&!this.hooks.blocked()&&!(e.target as HTMLElement).matches('input,select,textarea')){
    e.preventDefault();if(this.riding&&this.police)this.patrolAction('beacon');else if(this.riding)this.exit();else void this.mount(scene);
   }
  });
 }
 private releaseStick(){this.stick.x=this.stick.y=0;this.stick.id=-1;const pad=this.hud.querySelector<HTMLElement>('#hover-flight-stick');if(pad){pad.classList.remove('is-active');pad.style.removeProperty('left');pad.style.removeProperty('top');pad.style.removeProperty('position');const knob=pad.querySelector<HTMLElement>('i');if(knob)knob.style.transform='translate(-50%,-50%)';}}
 private bindFlightStick(){
  const pad=this.hud.querySelector<HTMLElement>('#hover-flight-stick')!,knob=pad.querySelector<HTMLElement>('i')!,holder=document.createElement('div'),zone=document.createElement('div');holder.className='hover-stick-holder';zone.id='hover-move-zone';pad.replaceWith(holder);holder.append(zone);zone.append(pad);
  zone.onpointerdown=e=>{if(e.button!==0||this.hooks.blocked()||this.stick.id!==-1)return;e.preventDefault();const floating=document.body.dataset.joystickMode!=='fixed',r=pad.getBoundingClientRect(),z=zone.getBoundingClientRect();this.stick={x:0,y:0,id:e.pointerId,cx:floating?e.clientX:r.left+r.width/2,cy:floating?e.clientY:r.top+r.height/2};if(floating){pad.style.position='absolute';pad.style.left=(e.clientX-z.left-r.width/2)+'px';pad.style.top=(e.clientY-z.top-r.height/2)+'px';}pad.classList.add('is-active');zone.setPointerCapture(e.pointerId);move(e);};
  const move=(e:PointerEvent)=>{if(e.pointerId!==this.stick.id)return;if(this.hooks.blocked()){this.releaseStick();return;}e.preventDefault();const radius=pad.getBoundingClientRect().width*.37,axes=stickAxes(e.clientX-this.stick.cx,e.clientY-this.stick.cy,radius,'linear');this.stick.x=axes.steer;this.stick.y=axes.throttle;knob.style.transform='translate(calc(-50% + '+axes.steer*radius+'px),calc(-50% - '+axes.throttle*radius+'px))';};
  zone.onpointermove=move;const end=(e:PointerEvent)=>{if(e.pointerId!==this.stick.id)return;this.releaseStick();if(zone.hasPointerCapture(e.pointerId))zone.releasePointerCapture(e.pointerId);};zone.onpointerup=end;zone.onpointercancel=end;zone.onlostpointercapture=end;
 }
 get riderObject(){return this.authored?.rider??this.hero;}
 get vehicleTelemetry(){return {...(!this.selected?{bikeRider:this.riderChoice}:{}),...(this.patrol?{hoverPatrol:{beacon:this.patrol.lights,siren:this.patrol.siren}}:{}),...(this.sim.jetsonHull&&this.sim.patrolMoves.pose?{trick:{...this.sim.patrolMoves.pose}}:{}),lights:this.lightOn,brake:this.pressed.has('Space'),energy:this.sim.boostEnergy,...(this.sim instanceof CorleoController?{corleoAction:this.sim.pose.corleoAction,corleoTime:this.sim.pose.corleoTime,corleoPhase:this.sim.pose.corleoPhase}:{})};}
 get circuitFlight():CircuitFlight{return{speed:this.sim.pose.speed,airborne:this.riding&&this.sim.flying&&!this.sim.landed,requestBoost:false,brake:this.pressed.has('Space'),throttle:T.MathUtils.clamp(Number(this.pressed.has('KeyW')||this.pressed.has('ArrowUp'))-Number(this.pressed.has('KeyS')||this.pressed.has('ArrowDown'))+this.stick.y,-1,1),collision:this.sim.collision};}
 setCircuitAssistance(boost:number,wind:{x:number;z:number},teammate:TrialPose|null){
  this.circuitBoost=Number.isFinite(boost)?T.MathUtils.clamp(boost,0,1):0;
  this.circuitWind.x=Number.isFinite(wind.x)?wind.x:0;this.circuitWind.z=Number.isFinite(wind.z)?wind.z:0;
  this.circuitTeammate=teammate;
 }
 get previewVehicle(){return this.model?.getObjectByName('HoverBikeRoot');}
 async preparePreview(scene:T.Scene){await waitForRideModel(this.load(scene),20000);return this.previewVehicle;}
 captureAudio(){return this.sound.capture();}
 private async load(scene:T.Scene){
  if(this.model)return;
  if(!this.loading)this.loading=(async()=>{
   const gltf=await new GLTFLoader().loadAsync('./belle/vehicles/hero-hoverbike.glb');
   this.model=gltf.scene;this.model.name='Playable hero and hoverbike';
   const seated=gltf.animations.find(a=>a.name.includes('Ride_Steer'));if(seated){const mixer=new T.AnimationMixer(this.model);mixer.clipAction(seated).play();mixer.setTime(seated.duration*.5);}
   this.model.traverse(o=>{
    if(o.name.startsWith('Rotor_'))this.rotors.push(o);
    if(/^Pod_(FL|FR|RL|RR)$/.test(o.name))this.pods.push({o,q:o.quaternion.clone()});
    if(/^LandingGear_[LR]$/.test(o.name))this.gear.push({o,q:o.quaternion.clone()});
    if(o.name==='HandlebarPivot'){this.bars=o;this.barsRest.copy(o.quaternion);}
    if(o.name==='HeroRoot')this.hero=o;
    if(o.name==='Hero_FPVArms'){this.fpvArms=o;o.visible=false;}
    if(o.name==='Hero_Head'||o.name==='Hero_Dreadlocks'||o.name==='Hero_Body'||o.name==='Hero_UpperArms'||o.name==='Hero_Arms')this.cockpitHidden.push(o);
    if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true;
     for(const mat of Array.isArray(o.material)?o.material:[o.material])if(mat instanceof T.MeshStandardMaterial){
      if(mat.name==='Running_Light_Blue'&&!this.lights.includes(mat))this.lights.push(mat);
      if(mat.name==='Brake_Light_Red'&&!this.brakes.includes(mat))this.brakes.push(mat);
     }
    }
   });
   this.fittedArms=new HoverFirstPerson(this.model.getObjectByName('HoverBikeRoot')??this.model);this.rider=HoverRiderRig.create(this.model);this.controls=new HoverControls(this.model);
   applyRealisticMaterials(this.model);await attachMichiganPlate(this.model);this.cockpit=new CockpitLcd(this.model.getObjectByName('HoverBikeRoot')??this.model);if(this.radio&&this.radioCanvas)this.cockpit.connectRadio(this.radio,this.radioCanvas);this.lighting=new HoverLighting(this.model.getObjectByName('HoverBikeRoot')??this.model,this.lights);if(REFERENCE_STYLE){if(this.hero)animeRider(this.hero);glowVehicle(this.model.getObjectByName('HoverBikeRoot')??this.model,'hover');}this.model.visible=false;scene.add(this.model);
   cacheIdleVehicleMatrices(this.model,scene,()=>this.riding);

  })().catch(e=>{this.loading=undefined;throw e;});
  await this.loading;
 }
 private spawnNear(p:Pose){
  const roads=this.terrain.map.roads.filter(r=>!r.foot&&r.width>=4);
  const choices=roads.flatMap(r=>r.points.slice(1).map((b,i)=>{
   const a=r.points[i],s=segment(p.x,p.z,a,b),x=a[0]+(b[0]-a[0])*s.t,z=a[1]+(b[1]-a[1])*s.t;
   return{x,z,heading:Math.atan2(b[0]-a[0],b[1]-a[1]),d:s.d};
  })).sort((a,b)=>a.d-b.d);
  if(this.sim.jetsonHull){
    const site=choices.find(p=>this.sim.canPlaceJetson(p));
    if(site)return site;
    if(this.sim.canPlaceJetson(this.terrain.map.spawn))return this.terrain.map.spawn;
    throw new Error('Jetson needs clear ground and overhead space to board.');
  }
  const near=choices.find(p=>this.terrain.land(p.x,p.z)&&!this.terrain.obstructed(p.x,p.z,2));
  return near||this.terrain.map.spawn;
 }
 private comparisonBike?:Promise<void>;
 private async parkComparisonBike(scene:T.Scene){
  const source=await this.preparePreview(scene);
  if(!source)throw Error('Hoverbike comparison model unavailable');
  const bike=new T.Group(),x=21,z=94,h=-1.12;
  bike.name='Parked hoverbike';
  bike.add(source.clone());
  const floor=(x:number,z:number)=>this.terrain.height(x,z);
  const base=floor(x,z),bounds=new T.Box3().setFromObject(bike,true);
  const normal=new T.Vector3(floor(x-.5,z)-floor(x+.5,z),1,floor(x,z-.5)-floor(x,z+.5)).normalize();
  bike.position.set(x,base-bounds.min.y+.015,z);
  bike.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),normal);
  bike.rotateY(h);
  scene.add(bike);
  bounds.setFromObject(bike,true);
  this.terrain.boxes.push({minX:bounds.min.x,maxX:bounds.max.x,minZ:bounds.min.z,maxZ:bounds.max.z,
   base:bounds.min.y,height:bounds.max.y-bounds.min.y});
 }
 async prepare(scene:T.Scene,forRide=false,signal?:AbortSignal){
  if(forRide&&this.authored?.jetson&&new URLSearchParams(location.search).get('compare')==='hoverbike'){
   await (this.comparisonBike??=this.parkComparisonBike(scene).catch(error=>{
    this.comparisonBike=undefined;console.warn('Hoverbike comparison unavailable',error);
   }));
  }
  if(signal?.aborted)throw new DOMException('Ride preparation cancelled','AbortError');
  if(!this.authored)try{await waitForRideModel(this.load(scene),20000,signal);}catch(error){throw vehicleReadinessError(error,'RESOURCE_NOT_READY');}
  if(signal?.aborted)throw new DOMException('Ride preparation cancelled','AbortError');
  if(!this.authored&&this.model&&this.riderChoice!=='hero')this.outfit??=fitBikeRider(this.model,this.riderChoice);
  if(this.police&&this.model&&!this.patrol){
   this.patrol=hoverPatrolControls(this.model);this.refreshPatrol();
  }
  if(forRide&&this.visualModel){
   if(signal&&this.mountAbort?.signal===signal)this.mountState('preparing','shader-and-draw-readiness');
   try{await this.hooks.prepareScene?.(this.visualModel,signal);}
   catch(error){throw vehicleShaderPreparationError(error);}
  }
 }
 async mount(scene:T.Scene){
  if(this.hooks.blocked()||this.hooks.vehicleLocked?.()||this.enterButton.disabled||this.mountAbort)return;
  const generation=++this.mountGeneration;const preparation=this.mountAbort=new AbortController();
  void this.sound.unlock();this.enterButton.disabled=true;this.enterButton.textContent='Preparing '+this.rideLabel+'…';
  this.mountState('preparing','vehicle-assets');
  try{
   await this.prepare(scene,true,preparation.signal);
   if(generation!==this.mountGeneration||preparation.signal.aborted)return;
   if(this.hooks.blocked()||this.hooks.vehicleLocked?.()){
    this.mountState('blocked','mount-commit',new VehicleReadinessError('MOUNT_BLOCKED','Vehicle prepared but a modal or gameplay lock prevented mounting'));return;
   }
   const p=this.spawnNear(this.hooks.pose());this.sim.reset(p.x,p.z,p.heading);this.authored?.jetson?.board();this.resetRider();
   this.riding=true;this.visualModel!.visible=true;this.hero&&(this.hero.visible=true);
   document.body.classList.add('on-hoverbike');this.hud.hidden=false;this.hooks.entered();if(this.sim instanceof CorleoController)this.sim.beginMount();
   this.say(this.vehicle==='corleo'?'Mounting CORLEO · W/S move, Shift run, C crawl, J jump, Space brake.':'Press G to take off. E / Q changes height.');this.refresh();
   this.mountState('ready','mounted');
   this.greetingPending=this.vehicle!=='corleo';
  }catch(e){if(generation===this.mountGeneration&&!preparation.signal.aborted){
   this.mountState('failed',this.hud.dataset.mountStage??'mount',e);console.error('Hoverbike load failed',vehicleFailure(e),e);this.enterButton.textContent='Retry hoverbike';
  }}
  finally{if(generation===this.mountGeneration){this.mountAbort=undefined;this.enterButton.disabled=!!this.hooks.vehicleLocked?.();if(this.visualModel)this.enterButton.textContent=(this.riding?'Get off ':'Ride ')+this.rideLabel+(this.riding&&this.police?' · F':' · B');}}
 }
 /** prepare() loads assets first; this synchronous placement cannot outlive a cancelled start. */
 beginTrial(p:{x:number;y:number;z:number;heading:number}){
  if(!this.model||this.selected)return false;
  ++this.mountGeneration;this.clear();this.jasper.reset();
  if(!this.sim.startFlight(p))return false;
  this.sim.setRaceThrustLock(true);
  this.savedDriveGear??=this.sim.drive.gear;this.sim.drive.gear='auto';this.driveSelect.value='auto';this.resetRider();
  this.riding=true;this.model.visible=true;this.hero&&(this.hero.visible=true);
  document.body.classList.add('on-hoverbike');this.hud.hidden=false;this.hooks.entered();
  this.say('Sky Circuit · Follow the numbered rings.');this.refresh();this.mountState('ready','mounted');
  return true;
 }
 endTrial(){this.sim.setRaceThrustLock(false);if(this.savedDriveGear!==undefined){this.sim.drive.gear=this.savedDriveGear;this.driveSelect.value=String(this.savedDriveGear);this.savedDriveGear=undefined;}this.refresh();}
 clear(){this.patrol?.quiet();this.refreshPatrol();this.releaseStick();this.pressed.clear();this.setCircuitAssistance(0,{x:0,z:0},null);this.sim.stop();this.rider?.suspend();this.idleHover.suspend();this.hud.querySelectorAll('[data-held]').forEach(b=>b.removeAttribute('data-held'));this.sound.silence();}
 private resetRider(){
  this.idleHover.reset();
  this.teamCameraOffset.set(0,0,0);this.teamCameraBack=0;
  this.steerBlend=0;if(this.bars)this.bars.quaternion.copy(this.barsRest);
  const p=this.sim.pose;if(this.visualModel){this.visualModel.position.set(p.x,p.y,p.z);this.visualModel.rotation.set(p.pitch,p.heading,p.roll,'YXZ');}this.authored?.update(p,0,false,0,1);
  this.controls?.update(0,this.sim.drive,true);
  this.rider?.reset(p,this.sim.landed);
  this.fittedArms?.update(this.controls,this.rider);
 }
 key(e:KeyboardEvent){
  if(this.riding&&this.advancedFlight&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&/^(?:Digit|Numpad)[1-5]$/.test(e.code)&&(this.sim.jetsonHull||e.code.endsWith('5'))){
   e.preventDefault();
   if(!e.repeat){const n=Number(e.code.slice(-1));if(n===5)this.performanceAction();else this.flyTrick(trickActions[n-1][0]);}
   return true;
  }
  if(this.riding&&this.police&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&['KeyB','KeyN','KeyY'].includes(e.code)){
   e.preventDefault();if(!e.repeat)this.patrolAction(e.code==='KeyB'?'beacon':e.code==='KeyN'?'wail':'yelp');return true;
  }
  if(!this.riding||!keyCodes.includes(e.code))return false;e.preventDefault();this.pressed.add(e.code);
  if(!e.repeat)switch(e.code){case'KeyC':if(this.sim instanceof CorleoController)this.sim.toggleCrawl();break;case'KeyJ':if(this.sim instanceof CorleoController)this.sim.launch();break;case'KeyX':this.toggleCruise();break;case'Minus':this.sim.adjustCruise(-5);break;case'Equal':this.sim.adjustCruise(5);break;case'KeyG':this.toggleFlight();break;case'KeyF':this.exit();break;case'KeyL':this.toggleLights();break;case'KeyH':this.toggleBeam();break;case'KeyK':this.nextColor();break;case'KeyR':this.recover();break;case'BracketLeft':this.shiftGear(-1);break;case'BracketRight':this.shiftGear(1);break;}
  return true;
 }
 keyUp(code:string){this.pressed.delete(code);}
 private selectGear(gear:DriveGear){
  if(this.hooks.blocked()||this.hooks.vehicleLocked?.()){this.driveSelect.value=String(this.sim.drive.gear);return;}
  this.sim.drive.clutch=Number(this.pressed.has('KeyC'));
  if(!this.sim.drive.select(gear,this.sim.landed))this.say('Hold clutch · C while selecting a gear.');
  else this.say('Drive · '+gearLabel(gear));this.driveSelect.value=String(this.sim.drive.gear);this.refresh();
 }
 private shiftGear(direction:number){const i=DRIVE_GEARS.indexOf(this.sim.drive.gear);this.selectGear(DRIVE_GEARS[Math.max(0,Math.min(DRIVE_GEARS.length-1,i+direction))]);}
 private toggleFlight(){if(this.jetsonExiting||this.hooks.vehicleLocked?.()||this.vehicle==='corleo')return;void this.sound.unlock();if(this.sim.flying&&this.sim.clearance>.3){this.sim.land();this.say('Landing… wait for the skids to settle.');}else{this.sim.launch();this.say('Lift fans online. Ready to ride.');}}
 private toggleCruise(){const was=this.sim.cruiseSpeed!==null;this.sim.toggleCruise();this.say(this.sim.cruiseSpeed!==null?'Speed locked at '+speedMph(this.sim.cruiseSpeed)+' mph. Brake to cancel.':was?'Cruise off.':'Take off and ride above 5 mph to lock speed.');this.refresh();}
 private toggleLights(){this.lightOn=!this.lightOn;this.hud.querySelector('[data-hover="lights"]')!.setAttribute('aria-pressed',String(this.lightOn));}
 private saveLighting(){try{localStorage.setItem('belle-hover-lighting',JSON.stringify({color:this.ledColor,mode:this.ledMode}));}catch{}}
 private nextColor(){this.ledColor=LED_COLORS[(LED_COLORS.indexOf(this.ledColor)+1)%LED_COLORS.length];this.ledInput.value=this.ledColor;this.ledMode='solid';this.ledSelect.value='solid';this.saveLighting();}
 private toggleBeam(){this.highBeam=!this.highBeam;this.hud.querySelector('[data-hover="beam"]')!.setAttribute('aria-pressed',String(this.highBeam));}
 private soundButton(){const b=this.hud.querySelector('[data-hover="sound"]')!;b.textContent=this.sound.enabled?'Sound on':'Sound off';b.setAttribute('aria-pressed',String(this.sound.enabled));}
 private toggleSound(){this.sound.toggle();this.soundButton();}
 private recover(){if(this.hooks.vehicleLocked?.()){this.hooks.restartTrial?.();return;}this.clear();this.sim.reset();this.resetRider();this.say('Recovered to the last landing spot.');}
 exit(){
  if(this.hooks.vehicleLocked?.())return;
  if(this.sim instanceof CorleoController){if(this.sim.beginDismount())this.say('Dismounting CORLEO…');else this.say('Stop on clear ground before dismounting.');return;}
  const point=this.sim.exitPoint();
  if(!point){this.say('Land on clear ground before getting off. Press G to land.');return;}
  if(this.authored?.jetson){
   this.jetsonExiting=true;this.clear();this.say('Opening canopy…');return;
  }
  this.leaveForTravel();this.hooks.exited(point);
 }
 leaveForTravel(){this.greetingPending=false;const wasPreparing=this.mountPreparing;this.jetsonExiting=false;++this.mountGeneration;this.mountAbort?.abort();this.mountAbort=undefined;this.endTrial();this.clear();this.riding=false;this.authoredHeadlamp.off();this.idleHover.reset();this.sim.land();this.jasper.reset();this.hud.hidden=true;this.mountState(wasPreparing?'cancelled':'idle',wasPreparing?'mount-cancelled':'idle');if(this.visualModel)this.visualModel.visible=false;document.body.classList.remove('on-hoverbike');this.enterButton.disabled=!!this.hooks.vehicleLocked?.();this.enterButton.textContent='Ride '+this.rideLabel+' · B';}
 private say(message:string){this.notice.textContent=message;this.messageUntil=performance.now()+4500;}
 private refresh(refreshCockpit=true){
  this.sportSteering.hidden=this.sim.activeThrustProfile!=='jetson';
  this.sportSteering.setAttribute('aria-pressed',String(this.sim.jetsonSportSteering));
  const p=this.sim.pose,jasper=this.jasper.snapshot;
  this.jasperDisplay.dataset.status=jasper.status;
  this.jasperDisplay.dataset.intensity=jasper.intensity;
  this.jasperDisplay.querySelector('#jasper-readiness')!.textContent=jasper.status;
  this.jasperDisplay.querySelector('#jasper-radar')!.textContent=jasper.radarMeters===null?'RADAR CLEAR':'RADAR '+Math.round(jasper.radarMeters)+'m';
  this.jasperDisplay.querySelector('#jasper-advice')!.textContent=jasper.advice;
  this.jasperDisplay.querySelector('#jasper-context')!.textContent=jasper.signalLock?'SIGNAL LOCK · '+jasper.memoryCells+' ROUTE CELLS':'SENSORS STANDBY';
  if(refreshCockpit)this.cockpit?.update({speed:p.speed,height:p.y-this.sim.floor(p.x,p.z),heading:p.heading,landed:this.sim.landed,landing:this.sim.clearance<.3,boost:this.sim.boostActive,collision:this.sim.collision,lights:this.lightOn,cruiseSpeed:this.sim.cruiseSpeed,gear:this.sim.drive.gear,clutch:this.sim.drive.clutch,throttle:this.sim.drive.throttle,brake:this.sim.drive.brake,jasper:{...jasper,assistEnabled:this.jasper.assistEnabled}});
  this.hud.querySelector<HTMLMeterElement>('#hover-energy')!.value=this.sim.boostEnergy;this.hud.querySelector('#hover-energy-text')!.textContent=Math.round(this.sim.boostEnergy*100)+'%';this.hud.querySelector('#hover-boost')!.setAttribute('aria-pressed',String(this.sim.boostActive));
  this.speed.textContent=String(speedMph(p.speed));
  const locked=this.sim.cruiseSpeed!==null,lockButton=this.hud.querySelector<HTMLButtonElement>('#hover-cruise')!;
  lockButton.setAttribute('aria-pressed',String(locked));lockButton.textContent=locked?'Cruise on · X':'Lock speed · X';
  this.hud.querySelector<HTMLElement>('#hover-cruise-adjust')!.hidden=!locked;
  const target=this.hud.querySelector('#hover-cruise-target')!,label=locked?speedMph(this.sim.cruiseSpeed!)+' MPH':'Cruise off';if(target.textContent!==label)target.textContent=label;
  this.altitude.textContent=Math.max(0,p.y-this.sim.floor(p.x,p.z)).toFixed(1);
  this.mode.textContent=this.sim.landed?'LANDED':this.sim.clearance<.3?'LANDING':this.sim.boostActive?'BOOST':locked?'CRUISE':'IN FLIGHT';
  if(this.vehicle==='corleo'){this.mode.textContent=p.corleoAction??'IDLE';this.hud.dataset.corleoAction=p.corleoAction??'IDLE';this.hud.dataset.corleoTime=String(p.corleoTime??0);this.hud.querySelector('[data-hover="crawl"]')?.setAttribute('aria-pressed',String((this.sim as CorleoController).crawl));}
  if(this.thrustPreview)this.hud.dataset.flightPhysics=this.sim.activeThrustProfile;
  if(this.verticalPreview){this.hud.dataset.flightCeiling=String(this.sim.flightCeiling);this.hud.dataset.verticalSpeed=String(p.lift);this.hud.dataset.airDensity=String(flightDensity(Math.max(0,p.y-this.sim.floor(p.x,p.z))));}
  Object.assign(this.hud.dataset,{vehicle:this.vehicle,pilot:this.selected?.pilot??'sentinel',x:String(p.x),y:String(p.y),z:String(p.z),heading:String(p.heading),speed:String(p.speed)});
  const trialVehicleLocked=!!this.hooks.vehicleLocked?.();
  this.hud.querySelector<HTMLButtonElement>('[data-hover="takeoff"]')!.disabled=trialVehicleLocked;
  this.hud.querySelector<HTMLButtonElement>('[data-hover="exit"]')!.disabled=trialVehicleLocked;
  this.hud.querySelector('[data-hover="takeoff"]')!.textContent=this.sim.flying&&this.sim.clearance>.3?'Land · G':'Take off · G';
  this.touchPad.hidden=!this.hooks.touch();
  this.hud.querySelector('#hover-drive')!.textContent=(this.advancedFlight&&this.sim.highPerformance?'HI · ':'')+gearLabel(this.sim.drive.gear);
  // Read-only applied-pose telemetry supports real-input regression captures.
  // It does not expose controls or alter the player's scene or simulation.
  const rider=this.authored?undefined:this.rider?.diagnostics;this.hud.dataset.bikeRider=this.authored?'':this.riderChoice;this.hud.dataset.riderRig=this.authored?'authored':rider?.contacts===4?'anchored':'unavailable';
  this.hud.dataset.riderMotion=this.motionPreference.matches||this.motionCheckbox?.checked?'reduced':'reactive';
  this.hud.dataset.idleHoverY=this.idleHover.offsetY.toFixed(5);this.hud.dataset.idleHoverWeight=this.idleHover.strength.toFixed(4);this.hud.dataset.idleHoverEligible=String(this.idleHover.isIdle);
  if(rider){this.hud.dataset.riderLean=rider.lean.toFixed(4);this.hud.dataset.riderPitch=rider.pitch.toFixed(4);this.hud.dataset.riderCompression=rider.compression.toFixed(4);this.hud.dataset.riderHandError=rider.handError.toFixed(5);this.hud.dataset.riderFootError=rider.footError.toFixed(5);}else{for(const key of ['riderLean','riderPitch','riderCompression','riderHandError','riderFootError'])delete this.hud.dataset[key];}
   this.hud.querySelector('.hover-help')!.textContent=hoverHelpText(!this.touchPad.hidden);
  if(this.vehicle==='corleo')this.hud.querySelector('.hover-help')!.textContent='W/S move · A/D steer · Shift run · C crawl · J jump · Space brake · V camera · F dismount';
  if(performance.now()>this.messageUntil)this.notice.textContent=this.vehicle==='corleo'?(this.sim.collision?'Contact · brake and steer clear.':'CORLEO · Explore on foot or ride the island.'):this.sim.collision?'Contact — brake and steer clear.':this.sim.hazard?'Caution · obstacle ahead':this.sim.landed?'Ready for takeoff.':'Michigan 2084 · Explore the island';
 }
 padAction(action:'recover'|'mount'|'primary'){
  if(!this.riding||this.hooks.blocked())return;
  if(action==='recover')this.recover();
  else if(action==='mount')this.exit();
  else if(this.sim instanceof CorleoController)this.sim.launch();
  else this.toggleFlight();
 }
 update(dt:number,running:boolean,clock:number,pad?:RidePad){
  if(!this.riding||!this.visualModel)return;
  const has=(a:string,b?:string)=>this.pressed.has(a)||!!b&&this.pressed.has(b);
  const horizontal=Number(has('KeyD'))-Number(has('KeyA'))+this.stick.x+(pad?.steer??0);
  const steer=T.MathUtils.clamp(Number(has('ArrowRight'))-Number(has('ArrowLeft'))+horizontal,-1,1);
  const lift=Number(has('KeyE'))-Number(has('KeyQ'))+(pad?.lift??0);
  const reducedMotion=this.motionPreference.matches||this.motionCheckbox?.checked===true;
  this.patrol?.update(dt,true,!running,reducedMotion);
  this.sim.setVerticalExploration(this.verticalPreview&&this.hooks.verticalAllowed?.()===true&&!this.hooks.vehicleLocked?.());
  const mode=this.sim.activeThrustProfile;
  const throttle=Number(has('KeyW','ArrowUp'))-Number(has('KeyS','ArrowDown'))+this.stick.y+(pad?.throttle??0);
  const jetson=this.authored?.jetson;
  if(running&&!this.jetsonExiting&&(!jetson||jetson.closure===1)){
   const p=this.sim.pose;
   const wind=mode==='legacy'||this.hooks.vehicleLocked?.()?this.circuitWind:previewWeatherWind(mode,getWorldWeather(this.scene)?.getSnapshot(),p.x,p.y,p.z);
   this.sim.advance(dt,{throttle,steer,lift,brake:has('Space'),clutch:Number(has('KeyC')),boost:has('ShiftLeft','ShiftRight')||!!pad?.boost,wingmanBoost:this.circuitBoost,wind,reducedMotion});
  }
  if(this.sim instanceof CorleoController&&this.sim.dismountReady){const point=this.sim.exitPoint();if(point){this.leaveForTravel();this.hooks.exited(point);return;}}
  const p=this.sim.pose;
  const avionics=this.jasper.update({now:performance.now(),x:p.x,y:p.y,z:p.z,heading:p.heading,speed:p.speed,
   clearance:this.sim.clearance,flying:this.sim.flying,landed:this.sim.landed,collision:this.sim.collision,hazard:this.sim.hazard,
   mode:this.sim.mode,blocked:!running||this.hooks.blocked(),racing:!!this.hooks.vehicleLocked?.()});
  // Mounting can finish while the welcome screen still pauses the mixer.
  if(this.greetingPending&&running&&document.hasFocus()&&!this.jetsonExiting){
   this.greetingPending=false;
   this.sound.introduce();
  }
  if(running&&avionics.announcement)this.sound.announce(avionics.announcement.text,avionics.announcement.priority);
  // V3 heave is already reflected in the swept physics pose.
  const idleY=mode!=='legacy'?this.idleHover.reset():this.idleHover.update(dt,p,{
   flying:this.sim.flying,landed:this.sim.landed,landing:this.sim.clearance<=.3,
   collision:this.sim.collision,hazard:this.sim.hazard,racing:!!this.hooks.vehicleLocked?.(),
   running:running&&!this.hooks.blocked()&&!document.hidden&&document.hasFocus(),reducedMotion,
   inputActive:idleHoverInputActive(this.pressed,this.stick,lift,this.sim.cruiseSpeed!==null,this.sim.boostActive),
   height:this.sim.flying&&!this.sim.landed?p.y-this.sim.floor(p.x,p.z):0,firstPerson:this.idleFirstPerson,
  });
  // Move the entire render hierarchy (bike, rider, grips, LCD) from the authoritative pose.
  // Never accumulate onto the last render transform or feed visual Y back into simulation.
  this.visualModel.position.set(p.x,p.y+idleY,p.z);
  this.visualModel.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
  this.authored?.update(p,dt,running,this.sim.throttleDemand,this.sim.boostEnergy,this.lightOn,has('Space'),
   jetson?{open:this.jetsonExiting,throttle,steer,reduced:reducedMotion,floor:this.jetsonFloor}:undefined);
  if(this.sim.jetsonHull&&this.sim.patrolMoves.active)applyTrick(this.visualModel,this.sim.patrolMoves.pose,this.sim.jetsonHull);
  if(this.jetsonExiting&&jetson?.closure===0){
   this.jetsonExiting=false;
   const point=this.sim.exitPoint();
   if(point){this.leaveForTravel();this.hooks.exited(point);return;}
   this.say('Exit obstructed. Move to clear ground.');
  }
  if(this.authored)this.authoredHeadlamp.update(this.authored.root,this.vehicle==='corleo',this.lightOn,this.highBeam,this.hooks.nightAmount?.()??1);
  if(running&&!this.authored){
   this.steerBlend=T.MathUtils.damp(this.steerBlend,flightAxis(steer),7,dt);
   this.rotors.forEach((r,i)=>r.rotateY(dt*p.rpm*(i%2?-1:1)*32));
   this.pods.forEach(({o,q},i)=>o.quaternion.copy(q).multiply(this.localRotation.setFromEuler(this.localEuler.set(p.pitch*.4,0,this.steerBlend*.08*(i%2?-1:1)))));
   this.gearBlend=T.MathUtils.damp(this.gearBlend,this.sim.flying&&this.sim.clearance>.4?1:0,3,dt);
   this.gear.forEach(({o,q},i)=>o.quaternion.copy(q).multiply(this.localRotation.setFromAxisAngle(this.zAxis,this.gearBlend*(i?-.65:.65))));
   if(this.bars)this.bars.quaternion.copy(this.barsRest).multiply(this.localRotation.setFromAxisAngle(this.yAxis,-this.steerBlend*.18));
  }
  if(!this.authored){if(running)this.controls?.update(dt,this.sim.drive);
  this.rider?.update(dt,p,this.sim.landed,this.steerBlend,running,reducedMotion,this.controls?.pressure);
  this.fittedArms?.update(this.controls,this.rider);
  this.lighting?.update(dt,running,this.ledColor,this.ledMode,this.lightOn,this.highBeam,reducedMotion,this.hooks.nightAmount?.()??1);
  this.brakes.forEach(m=>m.emissiveIntensity=has('Space')?4:this.lightOn?.65:0);}
  if(running&&!this.tabletFlightView)invalidateAnimatedShadow(this.visualModel);
  if(running)this.sound.warn(this.sim.impactSpeed,this.sim.hazard);
  this.sound.update(p.rpm,p.speed,p.lift,this.sim.flying,this.sim.landed,has('Space'),running&&document.hasFocus(),this.vehicle==='jetson',jetson?.rotorRpm);
  if(clock-this.lastUI>.1){
   this.refreshPatrol();
   this.lastUI=clock;
   const refreshCockpit=!this.tabletFlightView||this.idleFirstPerson||clock-this.lastCockpitRefresh>=.2;
   if(refreshCockpit)this.lastCockpitRefresh=clock;
   this.refresh(refreshCockpit);
  }
 }
 camera(camera:T.PerspectiveCamera,first:boolean,yaw:number,pitch:number,dt:number,snap:boolean,photo=false,reduced=false,view:ThirdView='chase'){
  const framing=cameraFraming(first||photo?'chase':view,'flight');
  if(!this.riding)return;
  // Brief chase view keeps the horizon stable and the full maneuver visible.
  if(first&&this.sim.patrolMoves.active&&!photo){first=false;snap=true;}
  this.idleFirstPerson=first; // Camera remains anchored to physics; only model heave is attenuated.
  this.cockpit?.setVisible(!photo);this.cockpit?.setInteraction(camera,first&&!photo&&this.riding&&!this.hooks.blocked());
  const p=this.sim.pose;this.cockpitHidden.forEach(o=>o.visible=!first);this.outfit?.setFirstPerson(first);if(this.fpvArms)this.fpvArms.visible=false;this.fittedArms?.setVisible(first&&!photo);
  this.authored?.firstPerson(first&&!photo);
  const angle=p.heading+yaw,forward=new T.Vector3(Math.sin(angle),0,Math.cos(angle));
  const look=new T.Vector3(p.x,p.y+1.15,p.z),desired=new T.Vector3();
  const team=circuitCameraOffset(p,!first&&!photo&&!reduced?this.circuitTeammate:null),blend=1-Math.exp(-Math.max(0,Math.min(.1,dt))*3.5);
  this.teamCameraOffset.lerp(new T.Vector3(team.x,team.y,team.z),blend);this.teamCameraBack=T.MathUtils.lerp(this.teamCameraBack,team.back,blend);
  if(first){
   if(this.model&&this.fittedArms&&!this.authored&&!photo&&!reduced)this.fittedArms.eye(desired,p,this.model.quaternion);
   else desired.set(p.x-Math.sin(p.heading)*.40,p.y+1.58,p.z-Math.cos(p.heading)*.40);
   look.copy(desired).addScaledVector(forward,12);look.y-=Math.tan(Math.min(1.25,pitch+(photo?0:.12)))*12;
  }
  else{look.add(this.teamCameraOffset);desired.copy(look).addScaledVector(forward,(-5.4-this.teamCameraBack)*framing.distanceScale);desired.x+=Math.cos(angle)*framing.side;desired.z-=Math.sin(angle)*framing.side;desired.y+=2.2+pitch*3+this.teamCameraBack*.22+framing.heightDelta;desired.y=Math.max(desired.y,this.sim.floor(desired.x,desired.z)+.7);
   const dir=desired.clone().sub(look),length=dir.length();dir.normalize();const hit=this.terrain.raycastFlight(look,dir,length,.2);if(hit!==null)desired.copy(look).addScaledVector(dir,Math.max(.5,hit-.3));
  }
  if(this.authored){if(first){this.authored.eye(desired);desired.addScaledVector(new T.Vector3(Math.sin(p.heading),0,Math.cos(p.heading)),.1);look.copy(desired).addScaledVector(forward,12);look.y-=Math.tan(Math.min(1.25,pitch+(photo?0:this.vehicle==='corleo'?.35:.12)))*12;}else if(this.vehicle==='corleo'){look.y+=.15;desired.y+=.15;}}
  // A cockpit camera must move with the vehicle: chase lag moves it metres behind at road speed.
  camera.position.lerp(desired,first||snap?1:1-Math.exp(-dt*9));if(!first)look.y+=Math.max(0,-pitch-.25)*6;camera.lookAt(look);
  if(first&&!photo&&!reduced)camera.rotateZ(-p.roll*.18);
  if(this.thrustPreview&&!photo&&!reduced&&!snap&&!this.motionPreference.matches&&!this.motionCheckbox?.checked&&!this.hooks.blocked()&&!document.hidden&&document.hasFocus()){
   const vibration=this.sim.engineVibration;if(vibration!==0){camera.rotateZ(vibration);camera.rotateX(vibration*.55);}
  }
  const fov=(first?72:63+framing.fovDelta)+(!photo&&!reduced&&this.sim.boostActive?6:0),next=T.MathUtils.damp(camera.fov,fov,4,dt);
  if(Math.abs(camera.fov-fov)>.01){camera.fov=snap?fov:next;camera.updateProjectionMatrix();}
 }
}
