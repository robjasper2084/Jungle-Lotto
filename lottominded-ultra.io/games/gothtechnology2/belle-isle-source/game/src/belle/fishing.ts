import {RodBlank,bendAngle,FloatWake} from './fishingTackle.ts';
import {BankAngler} from './fishingMotion.ts';
import type {RidePose} from '../../runtime/ride-core/src/controller.ts';
import {fishingReel,caughtFish} from './fishingModels.ts';
import * as T from 'three';
import {CAST_SECONDS,fishingSpots,FISH,type FishingSpot} from './fishingPlan.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import type {ParkMap} from './terrain.ts';
import './fishing.css';
import {PaddleRide,type PaddleOptions} from './paddleRide.ts';
import {FishRunVisual} from './paddleFishVisual.ts';
import {CastRange,CatchLog,TackleControls} from './paddleTackle.ts';
import {paddleLaunches,PaddleFishingSession} from './paddleFishing.ts';
type Hooks={paddle:PaddleOptions;angler:BankAngler;travel:(spot?:FishingSpot)=>void;leave:()=>void;allowed:()=>boolean};
export class Fishing{
 readonly paddle:PaddleRide;
 readonly launches:ReturnType<typeof paddleLaunches>;
 active=false;session=new PaddleFishingSession();spots:FishingSpot[];spot?:FishingSpot;reeling=false;
 private readonly motionPreference=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion:reduce)'):undefined;
 private reelModel=fishingReel();private catchModel=caughtFish();private rod=new T.Group();private float=new T.Group();private fish=this.catchModel.group;private blank:RodBlank;private wake=new FloatWake();private line:T.Line;private tip=new T.Vector3();private ui=document.createElement('section');private dialog=document.createElement('dialog');private journal=new CatchLog();
 private controls:TackleControls;
 private target!:CastRange;
 private hold=-1;
 private run=new FishRunVisual(this.catchModel);
 private marker=new T.Mesh(new T.RingGeometry(.31,.345,48).rotateX(-Math.PI/2),
  new T.MeshBasicMaterial({color:0xffdb88,transparent:true,opacity:.88,depthWrite:false,side:T.DoubleSide}));
 private lastPhase='';private bob=new T.Vector3();private eye=new T.Vector3();
 constructor(scene:T.Scene,map:ParkMap,private hooks:Hooks){
  this.spots=fishingSpots(map);
  this.paddle=new PaddleRide(scene,hooks.paddle,{allowed:hooks.allowed,fish:()=>this.fishAboard(),leave:()=>this.stop()});
  const material=(name:string,color:number,roughness=.55,metalness=0)=>new T.MeshStandardMaterial({name,color,roughness,metalness});
  const carbon=material('Fishing rod graphite',0x48505a,.25,.28),cork=material('Fishing cork handle',0xb79761,.82),metal=material('Fishing reel alloy',0x89979a,.28,.7);
  const cylinder=(radius:number,length:number,m:T.Material,z:number)=>{const mesh=new T.Mesh(new T.CylinderGeometry(radius*.65,radius,length,12),m);mesh.rotation.x=Math.PI/2;mesh.position.z=z;this.rod.add(mesh);return mesh;};
  this.blank=new RodBlank(this.rod,carbon,metal);cylinder(.019,.36,cork,-.05);cylinder(.018,.08,metal,-.26);
  this.reelModel.group.position.set(0,-.13,-.20);this.rod.add(this.reelModel.group);
  const floatWhite=material('Fishing bobber painted white',0xf4f1df,.35),floatRed=material('Fishing bobber painted red',0xb9261c,.35);for(const [y,m]of [[.05,floatRed],[-.03,floatWhite]] as const){const ball=new T.Mesh(new T.SphereGeometry(.085,16,10),m);ball.scale.y=.7;ball.position.y=y;this.float.add(ball);}const mast=new T.Mesh(new T.CylinderGeometry(.008,.008,.22,6),floatRed);mast.position.y=.13;this.float.add(mast);
  this.float.scale.setScalar(.63);scene.add(this.wake.root);
  this.line=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:24},()=>new T.Vector3())),new T.LineBasicMaterial({color:0xd9e1cf,transparent:true,opacity:.65}));this.line.frustumCulled=false;
  for(const object of [this.rod,this.float,this.fish,this.line]){object.visible=false;scene.add(object);}applyRealisticMaterials(this.rod);applyRealisticMaterials(this.float);applyRealisticMaterials(this.fish);
  this.marker.visible=false;this.marker.name='Cast landing guide';scene.add(this.marker,this.run.root);
  this.ui.className='fishing-hud';this.ui.hidden=true;this.ui.innerHTML='<div class="fishing-copy"><small>CATCH & RELEASE</small><h2>At the water’s edge</h2><p role="status" aria-live="polite"></p></div><div class="fishing-meters"><label>Line tension <meter min="0" max="1" optimum=".4" low=".15" high=".8" value=".25"></meter></label><label>Reeled in <progress max="1" value="0"></progress></label></div><div class="fishing-actions"><button id="fish-action" type="button">Cast · Space</button><button id="fish-end" type="button">Put rod away · Esc</button></div><small class="fishing-help">Hold to reel. Let go to ease the line.</small>';document.body.append(this.ui);
  this.controls=new TackleControls(this.ui,()=>this.paddle.view(),hooks.allowed);
  this.dialog.className='fishing-dialog';this.dialog.innerHTML='<h2>Fishing &amp; paddling</h2><p>Choose a boat or fish from shore. Try a worm for panfish, a minnow for largemouth bass or a grub for smallmouth bass.</p><div class="fishing-spots"></div><p class="fishing-journal"></p><button type="button" class="fishing-close">Back to island</button>';document.body.append(this.dialog);this.dialog.querySelector('button')!.onclick=()=>this.dialog.close();
  const launches=this.launches=paddleLaunches(this.spots);
  const picker=document.createElement('div');
  picker.className='paddle-launch';
  picker.innerHTML='<label>Launch at <select aria-label="Launch at"></select></label><div><button type="button" data-launch="kayak">Fishing kayak</button><button type="button" data-launch="canoe">Touring canoe</button></div><output role="status"></output>';
  const select=picker.querySelector('select')!,notice=picker.querySelector('output')!;
  for(const launch of launches)select.add(new Option(launch.name));
  // A launch choice never rewrites the shore companion setting. An
  // explicit Sit, Stay or Lay order takes priority over a prior choice.
  const pet=hooks.paddle.dog;
  const label=document.createElement('label'),bring=document.createElement('input');
  label.className='paddle-dog';bring.type='checkbox';bring.dataset.bringDog='';
  label.append(bring,document.createTextNode('Bring your Boerboel'));
  if(pet)select.parentElement!.after(label);
  const buttons=picker.querySelectorAll<HTMLButtonElement>('[data-launch]');
  const busy=(value:boolean)=>{
   picker.setAttribute('aria-busy',String(value));select.disabled=value;
   for(const b of buttons)b.disabled=value;
  };
  let request=0;
  const preparePicker=()=>{
   request++;busy(false);
   const state=pet?.state();
   bring.checked=state==='follow';bring.disabled=state==='hold';
   notice.textContent=bring.disabled?'Your dog is staying ashore. Use Come before launching to bring your dog.':'';
  };
  bring.onchange=()=>{request++;busy(false);notice.textContent='';};
  this.dialog.addEventListener('close',()=>{if(!this.dialog.open){request++;busy(false);}});
  for(const kind of ['kayak','canoe'] as const){
   picker.querySelector<HTMLButtonElement>('[data-launch='+kind+']')!.onclick=async()=>{
    if(!hooks.paddle.available()){notice.textContent='Launch in solo exploration. If driving, park and exit your car first.';return;}
    const withDog=!!pet&&bring.checked;
    if(withDog){
     const token=++request;
     busy(true);notice.textContent='Getting your Boerboel ready…';
     try{await this.paddle.prepareDog();}
     catch{
      if(this.dialog.open&&token===request)notice.textContent='Dog unavailable. Try again or uncheck Bring your Boerboel to launch solo.';
      return;
     }finally{if(token===request)busy(false);}
     if(token!==request||!this.dialog.open)return;
     if(pet.state()==='hold'){preparePicker();return;}
    }
    this.dialog.close();
    if(!this.launchPaddle(kind,select.selectedIndex,withDog)){
     notice.textContent='Launch unavailable. Try another spot.';this.dialog.showModal();return;
    }
   };
  }
  this.dialog.querySelector('.fishing-spots')!.before(picker);
  for(const spot of this.spots){const b=document.createElement('button');b.textContent='Fish at '+spot.name;b.onclick=()=>{this.dialog.close();this.begin(spot);};this.dialog.querySelector('.fishing-spots')!.append(b);const card=document.createElement('article');card.className='landmark';card.dataset.kind='water';card.dataset.search=('fishing '+spot.name).toLowerCase();const title=document.createElement('h3');title.textContent=spot.name+' · fishing';const visit=document.createElement('button');visit.textContent='Fish here';visit.onclick=()=>{(document.getElementById('guide') as HTMLDialogElement).close();this.begin(spot);};card.append(title,visit);document.getElementById('landmarks')!.append(card);}
  const open=document.createElement('button');open.type='button';open.id='fishing-open';open.textContent='Fishing & paddling';open.onclick=()=>{if(!this.hooks.allowed())return;preparePicker();this.reeling=false;this.dialog.querySelector('.fishing-journal')!.textContent=this.journal.summary();this.dialog.showModal();};document.getElementById('friends-open')!.parentElement!.append(open);
  const action=this.ui.querySelector<HTMLButtonElement>('#fish-action')!;
  let pointer:number|undefined;
  action.onpointerdown=e=>{
   if(e.button!==0||pointer!==undefined)return;
   pointer=e.pointerId;action.setPointerCapture(pointer);this.act();
  };
  action.onpointerup=e=>{
   if(pointer!==e.pointerId)return;
   pointer=undefined;this.finish();
   document.getElementById('game')?.focus({preventScroll:true});
  };
  action.onpointercancel=action.onlostpointercapture=e=>{
   if(pointer===e.pointerId){pointer=undefined;this.clear();}
  };
  action.onkeydown=e=>{
   if(e.code!=='Space'&&e.code!=='Enter')return;
   e.preventDefault();e.stopPropagation();if(!e.repeat)this.act();
  };
  action.onkeyup=e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();this.finish();}};
  action.onblur=()=>{if(pointer===undefined)this.clear();};
  action.onclick=e=>{if(e.detail===0){this.act();this.finish();}};
  this.ui.querySelector<HTMLButtonElement>('#fish-end')!.onclick=()=>this.putAway();window.addEventListener('blur',()=>this.clear());document.addEventListener('visibilitychange',()=>this.clear());
 }
 private fishAboard(){
  const spot=this.paddle.fish();
  if(!spot)return;
  this.equip(spot,this.paddle.session!);
 }
 private equip(spot:FishingSpot,s:PaddleFishingSession){
  this.spot=spot;this.session=s;this.lastPhase='';this.hold=-1;
  this.target=new CastRange(spot,s,this.hooks.paddle.terrain);
  this.controls.open(s,this.paddle.afloat);
  this.ui.hidden=false;this.rod.visible=true;
  this.ui.querySelector('h2')!.textContent=spot.name;
  this.ui.querySelector('#fish-end')!.textContent=this.paddle.afloat?'Stow rod · Esc':'Put rod away · Esc';
  this.renderUI();
 }
 private hideRod(){
  this.marker.visible=false;this.run.root.visible=false;this.hold=-1;this.wake.root.visible=false;this.reeling=false;this.ui.hidden=true;this.spot=undefined;
  for(const o of [this.rod,this.float,this.fish,this.line])o.visible=false;
 }
 private putAway(){
  if(!this.paddle.afloat){this.stop();return;}
  this.hideRod();this.paddle.stow();
 }
 begin(spot:FishingSpot){
  if(!this.hooks.allowed())return;
  this.stop();this.hooks.travel(spot);this.active=true;
  document.body.classList.add('is-fishing');
  this.equip(spot,this.paddle.tackle(spot.level));
  document.getElementById('game')?.focus({preventScroll:true});
 }
 launchPaddle(kind:'kayak'|'canoe',index:number,withDog:boolean,firstPerson=false){
  const point=this.launches[index];
  if(!point||!this.paddle.launch(kind,point,withDog))return false;
  this.hooks.travel();
  this.active=true;this.spot=undefined;this.reeling=false;
  document.body.classList.add('is-fishing');
  if(firstPerson)this.paddle.view();
  return true;
 }
 stop(){if(!this.active)return;this.active=false;this.hideRod();this.paddle.leave();document.body.classList.remove('is-fishing');this.hooks.leave();}
 clear(){
  this.reeling=false;this.paddle.clear();
  if(this.hold>=0){this.hold=-1;this.renderUI();}
 }
 key(e:KeyboardEvent){
  if(!this.active)return false;
  if(this.paddle.afloat&&!this.spot){this.paddle.key(e);return true;}
  if(e.ctrlKey||e.metaKey||e.altKey)return true;
  const code=e.code;
  if(this.paddle.afloat){
   if(code==='KeyC'||code==='Minus'||code==='Equal'){this.paddle.key(e);return true;}
   if(code==='KeyA'||code==='KeyD'||code==='ArrowLeft'||code==='ArrowRight'){
    e.preventDefault();
    if(!e.repeat&&this.hooks.allowed())this.session.counter(code==='KeyA'||code==='ArrowLeft'?-1:1);
    return true;
   }
  }
  if(!['Escape','Space','KeyB','KeyV','BracketLeft','BracketRight'].includes(code))return true;
  e.preventDefault();if(e.repeat)return true;
  if(code==='Escape')this.putAway();
  else if(code==='Space')this.act();
  else if(code==='KeyV'){if(this.paddle.afloat)this.paddle.view();}
  else this.controls.adjust(code==='KeyB'?0:code==='BracketLeft'?-1:1);
  return true;
 }
 keyUp(code:string){this.paddle.keyUp(code);if(code==='Space')this.finish();}
 private finish(){
  this.reeling=false;
  if(this.hold<0)return;
  const distance=this.target.range(this.hold);
  this.hold=-1;
  if(!this.spot||!this.active||!this.hooks.allowed()){this.renderUI();return;}
  this.spot=this.target.target(distance);
  if(this.paddle.afloat){
   // Recheck on release. A lower lob and moving boat traffic can change clearance.
   const end=this.paddle.checkedCast(distance);
   if(!end){
    this.session.phase='lost';this.session.reason='Cast blocked. Wait for space or turn toward open water.';
    this.renderUI();return;
   }
   this.spot.cast=end;
  }
  this.session.distance=Math.hypot(this.spot.cast[0]-this.spot.stand[0],this.spot.cast[1]-this.spot.stand[1]);
  this.session.cast();
  this.renderUI();
 }
 private act(){
  if(!this.active||!this.spot||!this.hooks.allowed())return;
  const s=this.session;
  if(s.phase==='caught'){
   s.phase='ready';s.age=s.progress=0;s.tension=.25;
   this.lastPhase='';this.reeling=false;
  }else if(s.phase==='bite'){s.hook();this.reeling=true;}
  else if(s.phase==='waiting'&&s.paddlePlay)s.twitch();
  else if(s.phase==='reeling')this.reeling=true;
  else if(s.phase==='ready'||s.phase==='lost')this.hold=0;
  this.renderUI();
 }
 advance(dt:number,running:boolean){
  if(!this.active)return;
  if(!running){this.clear();return;}
  if(this.paddle.afloat)this.paddle.advance(dt,this.spot,this.reduced(),this.reeling);
  if(!this.spot)return;
  const s=this.session;
  if(this.hold>=0)this.hold+=Math.max(0,Math.min(dt,.05));
  s.tick(dt,this.reeling);
  if(s.phase!==this.lastPhase){
   if(s.phase==='caught')this.journal.add(s,this.spot.name);
   this.lastPhase=s.phase;this.renderUI();
  }else this.controls.update(s,this.target,this.hold);
  this.reelModel.update(dt,this.reeling&&s.phase==='reeling');
 }
 private reduced(){
  return !!this.motionPreference?.matches||document.documentElement.dataset.reducedMotion==='true';
 }
 pose(p:RidePose){
  return this.active&&this.spot?this.hooks.angler.pose(p,this.spot,this.session,this.reduced()):p;
 }
 present(camera:T.Camera,showRider:boolean){
  if(!this.active)return;
  if(this.paddle.afloat)this.paddle.present(this.rod,this.reelModel.knob,this.reduced());
  if(!this.spot)return;
  const s=this.session;
  const held=this.paddle.afloat||showRider&&this.spot.id==='fish-here'&&this.hooks.angler.grip(this.rod,this.reelModel.knob);
  if(!held){
   this.rod.position.set(.34,-.12,-.62).applyQuaternion(camera.quaternion).add(camera.position);
   this.rod.quaternion.copy(camera.quaternion);
   const flick=s.phase==='casting'?Math.sin(Math.min(1,s.age/CAST_SECONDS)*Math.PI)*.4:0;
   this.rod.rotateX(.16+(this.reduced()?0:flick+(s.phase==='reeling'?.04*Math.sin(s.age*8):0)));
   this.rod.updateMatrixWorld();
  }
  const spot=this.spot,quiet=this.reduced();
  this.tip.copy(this.blank.bend(bendAngle(s,quiet))).applyMatrix4(this.rod.matrixWorld);
  this.marker.visible=this.hold>=.18;
  if(this.marker.visible){
   const d=this.target.range(this.hold),a=this.target.heading;
   const x=spot.stand[0]+Math.sin(a)*d,z=spot.stand[1]+Math.cos(a)*d;
   this.marker.position.set(x,this.paddle.waterHeight(x,z)+.032,z);
  }
  const visible=s.phase!=='ready'&&s.phase!=='lost'&&s.phase!=='caught';
  this.rod.visible=s.phase!=='caught';
  this.float.visible=this.line.visible=visible;this.fish.visible=s.phase==='caught';
  this.bob.set(spot.cast[0],spot.level+.025+(quiet?0:Math.sin(s.elapsed*3)*.014),spot.cast[1]);
  const range=Math.hypot(spot.cast[0]-spot.stand[0],spot.cast[1]-spot.stand[1]);
  if(s.phase==='casting'){
   const t=this.paddle.afloat?this.paddle.flight:held?this.hooks.angler.flight:Math.min(1,s.age/CAST_SECONDS);
   this.bob.lerpVectors(this.tip,this.bob,t);
   this.bob.y+=4*t*(1-t)*(quiet?.35:Math.min(2.05,.16*range));
   if(t===0)this.float.visible=this.line.visible=false;
   this.bob.y+=t*(this.paddle.waterHeight(...spot.cast)-spot.level);
  }else if(visible){
   // Signed progress includes line paid out through the clutch. Keep the hook
   // between the checked landing point and the original splash point.
   const distance=Math.max(s.landingRange,s.lineOut-s.tackle.drift);
   this.bob.x=spot.stand[0]+(spot.cast[0]-spot.stand[0])*distance/range;
   this.bob.z=spot.stand[1]+(spot.cast[1]-spot.stand[1])*distance/range;
  }
  const level=visible?this.paddle.waterHeight(this.bob.x,this.bob.z):spot.level;
  if(visible&&s.phase!=='casting'){
   this.bob.y=level+(quiet?(s.phase==='bite'?-.065:.028):s.tackle.bobber.height-s.environment.waterLevel-.027);
  }
  if(!quiet&&s.paddlePlay&&visible){
   this.bob.y+=s.pop*.086-(s.attackWindow?.04*Math.abs(Math.sin(s.age*16)):0);
   this.paddle.floatContact(this.bob);
  }
  if(!quiet&&s.phase==='reeling')this.run.update(this.bob,level,this.target.heading,s.age,s.catchIndex,s.cm,s.running,s.progress,s.paddlePlay);
  else this.run.root.visible=false;
  this.float.position.copy(this.bob);
  this.wake.show(s,this.bob,level,quiet);
  const a=this.line.geometry.attributes.position as T.BufferAttribute;
  const sag=s.tackle.lineSag;
  if(this.line.visible){
   for(let i=0;i<a.count;i++){
    const t=i/(a.count-1);this.eye.lerpVectors(this.tip,this.bob,t);
    this.eye.y-=4*t*(1-t)*sag;a.setXYZ(i,this.eye.x,this.eye.y,this.eye.z);
   }
   a.needsUpdate=true;
  }
  if(s.phase==='caught'){
   const aspect=(camera as T.PerspectiveCamera).aspect||1;
   const size=s.cm/FISH[s.catchIndex].cm;
   this.fish.scale.setScalar(size*Math.min(1,aspect*.44/(s.cm/100)));
   this.fish.position.set(0,.06,-.72).applyQuaternion(camera.quaternion).add(camera.position);this.fish.quaternion.copy(camera.quaternion);
   const reduced=this.reduced();
   if(!reduced)this.fish.rotateY(.055*Math.sin(s.elapsed*2));
   this.catchModel.show(s.catchIndex);this.catchModel.update(reduced?0:s.elapsed);}
  this.ui.querySelector('meter')!.value=s.tension;this.ui.querySelector('progress')!.value=s.progress;
 }
 private renderUI(){
  const s=this.session,phase=s.phase;
  const messages={
   ready:'Tap for a long cast or hold and release to set distance.',
   casting:'Casting…',waiting:'Watch the float for a bite.',bite:'Strike now!',
   reeling:'Hold to reel. Release to ease tension.',
   caught:FISH[s.catchIndex].name+' · '+s.cm+' cm · '+s.kg.toFixed(2)+' kg'+(this.journal.best?' · Personal best':' · Logged'),
   lost:s.reason
  };
  if(s.paddlePlay&&phase==='caught')messages.caught+=' · '+s.points+' pts'+(s.streak>1?' · '+s.streak+' in a row':'');
  this.ui.dataset.phase=phase;
  this.ui.querySelector('p')!.textContent=messages[phase];
  const b=this.ui.querySelector<HTMLButtonElement>('#fish-action')!;
  b.textContent=phase==='bite'?'Strike · Space':phase==='reeling'?'Hold to reel · Space':phase==='caught'?'Release fish · Space':phase==='waiting'?(s.paddlePlay?'Twitch · Space':'Watching float…'):phase==='casting'?'Casting…':'Cast · Space';
  b.disabled=phase==='casting'||phase==='waiting'&&!s.paddlePlay;
  this.ui.querySelector<HTMLElement>('.fishing-meters')!.hidden=phase!=='reeling';
  this.ui.querySelector<HTMLElement>('.fishing-help')!.hidden=true;
  this.controls.update(s,this.target,this.hold,true);
 }
}
