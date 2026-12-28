import {PaddleWake} from './paddleWake.ts';
import {PaddleCamera} from './paddleCamera.ts';
import {PaddleAudio} from './paddleAudio.ts';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {PaddleDog} from './paddleDog.ts';
import * as T from 'three';
import type {ParkTerrain} from './terrain.ts';
import type {FlightObstacle} from './hoverController.ts';
import type {FishingSpot} from './fishingPlan.ts';
import {getWorldWeather} from './weatherRegistry.ts';
import {getDisplayedWater,type DisplayedWaterSurface} from './displayedWater.ts';
import {PaddlePhysics,type PaddleKind} from './paddlePhysics.ts';
import {paddleCast,PaddleFishingSession,type Launch} from './paddleFishing.ts';
import {fitPaddler,type PaddlerAsset} from './paddleRig.ts';
import './paddleRide.css';

export type PaddleOptions={
 effectsLevel?:()=>number;
 dog?:{state:()=>'off'|'hold'|'follow';load:()=>Promise<GLTF>};
 terrain:ParkTerrain;hero:PaddlerAsset;traffic?:FlightObstacle;
 prepare?:Parameters<typeof fitPaddler>[2];hour:()=>number;available:()=>boolean;
};
const names={kayak:'Fishing kayak',canoe:'Touring canoe'};
const moves:Record<string,string>={ArrowUp:'KeyW',ArrowDown:'KeyS',ArrowLeft:'KeyA',ArrowRight:'KeyD'};
const focusGame=()=>document.getElementById('game')?.focus({preventScroll:true});
type Craft={sim:PaddlePhysics;rig:ReturnType<typeof fitPaddler>};

export class PaddleRide{
 private readonly cache=new Map<PaddleKind,Craft>();
 private craft?:Craft;
 private passenger?:PaddleDog;
 private dogStep=0;
 get dogAboard(){return !!this.craft&&this.passenger?.root.parent===this.craft.rig.hull;}
 async prepareDog(){
  const provider=this.options.dog;
  if(!provider||this.passenger)return;
  const asset=await provider.load();
  this.passenger??=new PaddleDog(asset);
 }
 private wake?:PaddleWake;
 private water:DisplayedWaterSurface;
 private keys=new Set<string>();
 private touches=new Map<number,string>();
 private panel=document.createElement('section');
 private status:HTMLElement;
 private anchor:HTMLButtonElement;
 private motor:HTMLButtonElement;
 private forward:HTMLButtonElement;
 private nextHud=0;
 private warning=0;
 private wakeStep=0;
 private anchored=false;
 private priorAnchor=false;
 private lens:PaddleCamera;
 private audio:PaddleAudio;
 private soundOverride?:boolean;
 private soundLevel(){
  const level=this.options.effectsLevel?.()??0;
  return this.soundOverride===undefined?level:this.soundOverride?level||.65:0;
 }
 private showSound(){
  const button=this.panel.querySelector<HTMLButtonElement>('[data-paddle-audio]')!;
  const enabled=this.soundLevel()>0;
  button.setAttribute('aria-pressed',String(enabled));
  button.textContent=enabled?'Sound on':'Sound off';
 }
 private trigger=false;
 private lastSplash='';
 private lastRun=false;
 private location='';

 session?:PaddleFishingSession;
 get pose(){return this.craft?.sim.pose;}
 get flight(){return this.craft!.rig.flight;}
 get afloat(){return !!this.craft;}
 constructor(private scene:T.Scene,private options:PaddleOptions,private controls:{allowed:()=>boolean;fish:()=>void;leave:()=>void}){
  this.water=getDisplayedWater(scene)!;
  this.lens=new PaddleCamera(options.terrain,()=>this.afloat&&controls.allowed());
  this.audio=new PaddleAudio(()=>this.soundLevel());
  const useGameSound=()=>{this.soundOverride=undefined;this.showSound();this.audio.silence();};
  for(const id of ['belle-effects','belle-effects-volume','belle-audio-mute']){
   document.getElementById(id)?.addEventListener(id==='belle-audio-mute'?'click':'input',useGameSound);
  }
  const panel=this.panel;
  panel.className='paddle-hud';panel.hidden=true;panel.setAttribute('aria-label','Paddling');
  panel.innerHTML=`
   <div class="paddle-strip"><strong></strong><span></span>
    <button type="button" data-view aria-label="Change camera view">Chase</button>
    <button type="button" data-center aria-label="Recenter camera" title="Recenter camera (C)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/></svg></button><button type="button" data-return>Return</button>
   </div>
   <div class="paddle-orbit">Drag to orbit · Pinch to zoom</div>
   <div class="paddle-deck">
    <div class="paddle-grip"><button data-stroke="KeyA" aria-label="Turn left"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></button><button data-stroke="KeyD" aria-label="Turn right"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></button></div>
    <div class="paddle-tools"><button type="button" data-paddle-audio aria-label="Paddle sound effects">Sound</button><button type="button" data-motor aria-label="Electric motor" aria-pressed="false">Motor</button><button type="button" data-anchor>Anchor</button><button type="button" data-fish>Fish</button></div>
    <div class="paddle-grip"><button data-stroke="KeyS">Back</button><button data-stroke="KeyW">Paddle</button></div>
   </div>
   <div class="paddle-keys">W S paddle · A D steer · X anchor · Space fish · Drag orbit · Scroll zoom · V view · C center · Esc return</div>`;
  this.status=panel.querySelector('span')!;
  this.anchor=panel.querySelector('[data-anchor]')!;
  this.motor=panel.querySelector('[data-motor]')!;
  this.forward=panel.querySelector('[data-stroke=KeyW]')!;
  const bind=(button:HTMLButtonElement,run:()=>void)=>{
   button.onclick=()=>{if(this.craft&&controls.allowed()){run();focusGame();}};
  };
  bind(panel.querySelector('[data-paddle-audio]')!,()=>{
   this.soundOverride=!this.soundLevel();this.showSound();
   if(this.soundOverride)this.audio.enable();else this.audio.silence();
  });
  bind(this.motor,()=>this.toggleMotor());
  bind(this.anchor,()=>this.toggleAnchor());
  bind(panel.querySelector('[data-center]')!,()=>this.lens.reset());
  bind(panel.querySelector('[data-view]')!,()=>this.view());
  bind(panel.querySelector('[data-fish]')!,controls.fish);
  bind(panel.querySelector('[data-return]')!,controls.leave);
  panel.querySelectorAll<HTMLButtonElement>('[data-stroke]').forEach(b=>{
   const code=b.dataset.stroke!;
   b.onpointerdown=e=>{
    if(e.button||!controls.allowed()||!this.craft)return;
    e.preventDefault();b.setPointerCapture(e.pointerId);this.touches.set(e.pointerId,code);focusGame();
   };
   b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>this.touches.delete(e.pointerId);
   b.onkeydown=e=>{if(['Space','Enter'].includes(e.code)&&controls.allowed()){e.preventDefault();this.keys.add(code);}};
   b.onkeyup=b.onblur=()=>this.keys.delete(code);
  });
  document.body.append(panel);
 }
 launch(kind:PaddleKind,point:Launch,bringDog=false){
  if(bringDog&&(!this.passenger||this.options.dog?.state()==='hold'))return false;
  if(!this.water||!this.options.available()||!this.controls.allowed()||this.craft)return false;
  const o=this.options,known=this.cache.get(kind);
  const sim=known?.sim??new PaddlePhysics(kind,o.terrain,this.water,o.traffic);
  if(!sim.reset(point.x,point.z,point.heading,bringDog))return false;
  this.craft=known??{sim,rig:fitPaddler(sim,o.hero,o.prepare)};
  this.craft.rig.reset();
  this.dogStep=0;
  if(bringDog)this.passenger!.board(this.craft.rig.hull,kind);
  if(!known)this.cache.set(kind,this.craft);
  this.wake??=new PaddleWake();this.wake.clear();this.wakeStep=0;
  this.scene.add(this.craft.rig.hull,this.wake.mesh);
  this.lens.reset(0);this.updateView();this.anchored=false;this.soundOverride=undefined;this.showSound();this.audio.start();this.warning=0;
  this.location=point.name;
  this.panel.dataset.kind=kind;
  this.panel.dataset.dog=this.dogAboard?'aboard':'ashore';
  this.motor.hidden=kind!=='kayak';
  this.panel.querySelector('.paddle-keys')!.textContent='W S move · A D steer · '+(kind==='kayak'?'M motor · ':'')+'X anchor · Space fish · Drag orbit · Scroll zoom · V view · C center · Esc return';
  this.panel.querySelector('strong')!.textContent=names[kind]+(bringDog?' · Boerboel':'');
  this.panel.hidden=false;
  document.body.classList.add('is-paddling');
  this.refresh();focusGame();
  return true;
 }
 private updateView(){this.panel.querySelector('[data-view]')!.textContent=this.lens.name;}
 view(){this.lens.cycle();this.updateView();}
 private toggleMotor(){
  const sim=this.craft?.sim;
  if(!sim||sim.kind!=='kayak')return;
  sim.motor=!sim.motor;this.warning=0;this.clear();this.refresh();
 }
 private toggleAnchor(){this.anchored=!this.anchored;this.clear();this.refresh();}
 private refresh(){
  const sim=this.craft!.sim;
  const mode=sim.motor?'true':'false';
  if(this.motor.getAttribute('aria-pressed')!==mode){
   this.motor.setAttribute('aria-pressed',mode);
   this.motor.textContent=sim.motor?'Motor on':'Motor';
   this.forward.textContent=sim.motor?'Ahead':'Paddle';
  }
  this.anchor.textContent=this.anchored?'Lift anchor':'Anchor';
  this.anchor.setAttribute('aria-pressed',String(this.anchored));
  if(!this.warning)this.status.textContent=sim.collision?'Back away':sim.overhead>.1?'Low span':this.anchored?'Anchored':(Math.hypot(sim.velocityX,sim.velocityZ)*2.237).toFixed(1)+' mph';
  this.nextHud=.12;
 }
 private held(code:string){
  if(this.keys.has(code))return 1;
  for(const k of this.touches.values())if(k===code)return 1;
  return 0;
 }
 key(e:KeyboardEvent){
  const code=moves[e.code]??e.code;
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(!['KeyW','KeyS','KeyA','KeyD','KeyX','KeyM','KeyV','KeyC','Equal','Minus','Space','Escape'].includes(code))return;
  e.preventDefault();if(e.repeat)return;
  if(code==='Escape')this.controls.leave();
  else if(code==='KeyM')this.toggleMotor();
  else if(code==='KeyX')this.toggleAnchor();
  else if(code==='KeyV')this.view();
  else if(code==='KeyC')this.lens.reset();
  else if(code==='Equal'||code==='Minus')this.lens.scale(code==='Equal'?.85:1.18);
  else if(code==='Space')this.controls.fish();
  else this.keys.add(code);
 }
 keyUp(code:string){this.keys.delete(moves[code]??code);}
 clear(){this.keys.clear();this.touches.clear();this.lens.clear();this.audio.silence();this.trigger=false;}
 checkedCast(distance=15){
  if(this.craft)return paddleCast(this.craft.sim.pose,this.water,this.options.terrain,this.options.traffic,distance);
 }
 fish():FishingSpot|undefined{
  if(!this.craft||this.session)return;
  const p=this.craft.sim.pose;
  if(this.craft.sim.overhead>.02){this.status.textContent='Clear span first';this.warning=2;return;}
  const cast=this.checkedCast();
  this.clear();
  if(!cast){this.warning=3;this.status.textContent='Turn to open water';return;}
  this.priorAnchor=this.anchored;this.anchored=true;this.panel.hidden=true;
  const level=this.water.datum(p.x,p.z);
  this.session=this.tackle(level);
  this.session.environment.waterLevel=this.water.height(...cast);
  this.session.paddlePlay=true;this.lastSplash='';this.lastRun=false;
  return {id:'paddle',name:this.location+' · '+names[this.craft.sim.kind],stand:[p.x,p.z],cast,level};
 }
 tackle(level:number){
  const frame=getWorldWeather(this.scene)?.getSnapshot();
  return new PaddleFishingSession({hour:this.options.hour(),waterKind:level?'lake':'river',waterLevel:level,
   windSpeed:Math.hypot(frame?.windX??0,frame?.windZ??0),rain:frame?.rain});
 }
 stow(){
  this.clear();this.session=undefined;this.anchored=this.priorAnchor;
  this.panel.hidden=false;this.warning=0;this.refresh();focusGame();
 }
 leave(){
  if(!this.craft)return;
  this.audio.stop();this.passenger?.leave();this.dogStep=0;delete this.panel.dataset.dog;
  this.clear();this.craft.rig.hull.removeFromParent();this.wake!.mesh.removeFromParent();
  this.craft=undefined;this.session=undefined;this.panel.hidden=true;
  document.body.classList.remove('is-paddling');
 }
 advance(dt:number,spot:FishingSpot|undefined,reduced:boolean,reeling=false){
  this.trigger=reeling;
  const craft=this.craft!,frame=getWorldWeather(this.scene)?.getSnapshot();
  craft.sim.advance(dt,this.held('KeyW')-this.held('KeyS'),this.held('KeyD')-this.held('KeyA'),this.anchored,frame?.windX,frame?.windZ);
  if(this.session&&spot){
   const e=this.session.environment;
   e.windSpeed=Math.hypot(frame?.windX??0,frame?.windZ??0);e.rain=frame?.rain??0;
   e.waterLevel=this.water.height(...spot.cast);
  }
  this.warning=Math.max(0,this.warning-dt);this.nextHud-=dt;
  if(!this.session&&this.nextHud<=0)this.refresh();
  if(this.dogAboard)this.dogStep+=dt;
  this.wakeStep=dt;
 }
 waterHeight(x:number,z:number){return this.water.height(x,z);}
 present(rod:T.Group,knob:T.Object3D,reduced:boolean){
  this.craft!.rig.update(rod,knob,this.session,reduced);
  if(this.dogStep>0){
   this.passenger!.update(this.dogStep,this.craft!.sim,this.session,reduced);
   this.dogStep=0;
  }
  const {sim,rig}=this.craft!;
  const entry=this.wakeStep>0&&this.wake!.tick(this.wakeStep,sim,rig.blade,this.water,!!this.session,this.options.hour(),reduced);
  this.wakeStep=0;
  const side=(rig.blade.x-sim.pose.x)*Math.cos(sim.pose.heading)-(rig.blade.z-sim.pose.z)*Math.sin(sim.pose.heading);
  if(this.controls.allowed())this.audio.update(sim,entry,Math.sign(side),this.session,this.trigger);
  else this.audio.silence();
 }
 floatContact(bob:T.Vector3){
  const s=this.session;if(!s)return;
  if(s.phase!==this.lastSplash&&(s.phase==='waiting'||s.phase==='bite')||s.running&&!this.lastRun){
   this.wake!.splashAt(bob.x,bob.z,this.water,s.running?1.28:s.phase==='bite'?.92:.55);
  }
  this.lastSplash=s.phase;this.lastRun=s.running;
 }
 camera(camera:T.PerspectiveCamera,dt:number,snap:boolean){
  const {sim,rig}=this.craft!;
  rig.rider.visible=!this.lens.apply(camera,sim,dt,snap,this.dogAboard,this.session?.progress);
  if(this.dogAboard)this.passenger!.root.visible=!this.lens.underDeck;
 }
}
