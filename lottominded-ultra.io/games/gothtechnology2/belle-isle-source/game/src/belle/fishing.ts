import {fishingReel,caughtFish} from './fishingModels.ts';
import * as T from 'three';
import {FishingSession,fishingSpots,FISH,type FishingSpot} from './fishingPlan.ts';
import type {FishingEnvironment} from './fishingPhysics.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import type {ParkMap} from './terrain.ts';
import './fishing.css';
type Hooks={travel:(spot:FishingSpot)=>void;leave:()=>void;allowed:()=>boolean;environment?:(spot:FishingSpot)=>Partial<FishingEnvironment>;reducedMotion?:()=>boolean};
export class Fishing{
 active=false;session=new FishingSession();spots:FishingSpot[];spot?:FishingSpot;reeling=false;
 private reelModel=fishingReel();private catchModel=caughtFish();private rod=new T.Group();private float=new T.Group();private fish=this.catchModel.group;private spool=new T.Group();private line:T.Line;private tip=new T.Vector3();private ui=document.createElement('section');private dialog=document.createElement('dialog');private journal:{name:string;cm:number;spot:string;date:string}[]=[];private lastPhase='';private bob=new T.Vector3();private eye=new T.Vector3();
 private readonly motionPreference=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion:reduce)'):undefined;
 constructor(scene:T.Scene,map:ParkMap,private hooks:Hooks){
  this.spots=fishingSpots(map);
  const material=(name:string,color:number,roughness=.55,metalness=0)=>new T.MeshStandardMaterial({name,color,roughness,metalness});
  const carbon=material('Fishing rod graphite',0x252b2e,.32),cork=material('Fishing cork handle',0xb79761,.82),metal=material('Fishing reel alloy',0x89979a,.28,.7);
  const cylinder=(radius:number,length:number,m:T.Material,z:number)=>{const mesh=new T.Mesh(new T.CylinderGeometry(radius*.65,radius,length,12),m);mesh.rotation.x=Math.PI/2;mesh.position.z=z;this.rod.add(mesh);return mesh;};
  cylinder(.0075,1.8,carbon,-.96);cylinder(.019,.36,cork,-.05);cylinder(.018,.08,metal,-.26);
  this.reelModel.group.position.set(0,-.13,-.20);this.rod.add(this.reelModel.group);
  for(let i=0;i<6;i++){const ring=new T.Mesh(new T.TorusGeometry(.018-i*.002,.003,5,12),metal);ring.position.set(0,-.018,-.45-i*.25);this.rod.add(ring);}
  const floatWhite=material('Fishing bobber painted white',0xf4f1df,.35),floatRed=material('Fishing bobber painted red',0xb9261c,.35);for(const [y,m]of [[.05,floatRed],[-.03,floatWhite]] as const){const ball=new T.Mesh(new T.SphereGeometry(.085,16,10),m);ball.scale.y=.7;ball.position.y=y;this.float.add(ball);}const mast=new T.Mesh(new T.CylinderGeometry(.008,.008,.22,6),floatRed);mast.position.y=.13;this.float.add(mast);
  this.line=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:24},()=>new T.Vector3())),new T.LineBasicMaterial({color:0xd9e1cf,transparent:true,opacity:.65}));this.line.frustumCulled=false;
  for(const object of [this.rod,this.float,this.fish,this.line]){object.visible=false;scene.add(object);}applyRealisticMaterials(this.rod);applyRealisticMaterials(this.float);applyRealisticMaterials(this.fish);
  try{const saved=JSON.parse(localStorage.getItem('belle-fishing-journal-v1')||'[]');if(Array.isArray(saved))this.journal=saved.filter(v=>typeof v?.name==='string'&&Number.isFinite(v.cm)&&typeof v.spot==='string'&&typeof v.date==='string').slice(-20);}catch{}
  this.ui.className='fishing-hud';this.ui.hidden=true;this.ui.innerHTML='<div class="fishing-copy"><small>CATCH & RELEASE</small><h2>At the water’s edge</h2><p role="status" aria-live="polite"></p></div><div class="fishing-meters"><label>Line tension <meter min="0" max="1" optimum=".4" low=".15" high=".8" value=".25"></meter></label><label>Reeled in <progress max="1" value="0"></progress></label></div><div class="fishing-actions"><button id="fish-action" type="button">Cast · Space</button><button id="fish-end" type="button">Put rod away · Esc</button></div><small class="fishing-help">Hold to reel. Release briefly to ease tension without letting the line go slack.</small>';document.body.append(this.ui);
  this.dialog.className='fishing-dialog';this.dialog.innerHTML='<h2>A quiet moment by the water</h2><p>Choose a shoreline. Cast, watch the float, then hook the bite. Ease the line before the tension reaches red.</p><div class="fishing-spots"></div><p class="fishing-journal"></p><button type="button" class="fishing-close">Back to island</button>';document.body.append(this.dialog);this.dialog.querySelector('button')!.onclick=()=>this.dialog.close();
  for(const spot of this.spots){const b=document.createElement('button');b.textContent='Fish at '+spot.name;b.onclick=()=>{this.dialog.close();this.begin(spot);};this.dialog.querySelector('.fishing-spots')!.append(b);const card=document.createElement('article');card.className='landmark';card.dataset.kind='water';card.dataset.search=('fishing '+spot.name).toLowerCase();const title=document.createElement('h3');title.textContent=spot.name+' · fishing';const visit=document.createElement('button');visit.textContent='Fish here';visit.onclick=()=>{(document.getElementById('guide') as HTMLDialogElement).close();this.begin(spot);};card.append(title,visit);document.getElementById('landmarks')!.append(card);}
  const open=document.createElement('button');open.type='button';open.id='fishing-open';open.textContent='Fishing';open.onclick=()=>{if(!this.hooks.allowed())return;this.reeling=false;this.dialog.querySelector('.fishing-journal')!.textContent=this.journal.length?'Recent catches: '+this.journal.slice(-3).map(f=>f.name+' · '+f.cm+' cm').join(' / '):'Your catch journal will appear here. All fish are released.';this.dialog.showModal();};document.getElementById('friends-open')!.parentElement!.append(open);
  const action=this.ui.querySelector<HTMLButtonElement>('#fish-action')!;
  action.onpointerdown=e=>{if(e.button!==0)return;action.setPointerCapture(e.pointerId);this.act();};
  action.onpointerup=action.onpointercancel=action.onlostpointercapture=()=>this.clear();
  action.onkeydown=e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();if(!e.repeat)this.act();}else if(e.code==='Escape'){e.preventDefault();this.stop();}};
  action.onkeyup=e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();this.clear();}};
  action.onblur=()=>this.clear();
  action.onclick=e=>{if(e.detail===0){if(this.session.phase==='reeling'){this.reeling=!this.reeling;this.renderUI();}else this.act();}};
  this.ui.querySelector<HTMLButtonElement>('#fish-end')!.onclick=()=>this.stop();window.addEventListener('blur',()=>this.clear());document.addEventListener('visibilitychange',()=>this.clear());
 }
 private environment(){const spot=this.spot;return spot?{waterLevel:spot.level,waterKind:spot.level===0?'river' as const:'lake' as const,...this.hooks.environment?.(spot)}:{};}
 begin(spot:FishingSpot){if(!this.hooks.allowed())return;this.stop();this.hooks.travel(spot);this.spot=spot;this.active=true;this.session=new FishingSession(this.environment());this.lastPhase='';this.ui.hidden=false;document.body.classList.add('is-fishing');this.rod.visible=true;this.ui.querySelector('h2')!.textContent=spot.name;this.renderUI();}
 stop(){if(!this.active)return;this.active=false;this.reeling=false;this.ui.hidden=true;for(const o of [this.rod,this.float,this.fish,this.line])o.visible=false;document.body.classList.remove('is-fishing');this.hooks.leave();}
 clear(){this.reeling=false;if(this.active&&this.session.phase==='reeling')this.ui.querySelector<HTMLButtonElement>('#fish-action')?.setAttribute('aria-pressed','false');}
 key(e:KeyboardEvent){if(!this.active)return false;if(e.code==='Escape'){e.preventDefault();this.stop();return true;}if(e.code==='Space'){e.preventDefault();if(!e.repeat)this.act();}return true;}
 keyUp(code:string){if(code==='Space'||code==='Enter')this.clear();}
 private act(){if(!this.active||!this.hooks.allowed())return;const s=this.session;if(s.phase==='caught'){this.reeling=false;this.session=new FishingSession(this.environment());this.lastPhase='';}else if(s.phase==='bite'){s.hook();this.reeling=true;}else if(s.phase==='reeling')this.reeling=true;else if(s.phase==='ready'||s.phase==='lost'){this.reeling=false;s.cast(Math.random(),this.environment());}this.renderUI();}
 update(dt:number,camera:T.Camera,running:boolean){if(!this.active||!this.spot)return;if(!running||document.hidden||!this.hooks.allowed()){this.clear();return;}const s=this.session;s.tick(dt,this.reeling,this.environment());if(s.phase!==this.lastPhase){if(s.phase==='caught'){const f=FISH[s.catchIndex];this.journal.push({name:f.name,cm:f.cm,spot:this.spot.name,date:new Date().toISOString()});this.journal=this.journal.slice(-20);try{localStorage.setItem('belle-fishing-journal-v1',JSON.stringify(this.journal));}catch{}}if(s.phase==='caught'||s.phase==='lost')this.reeling=false;this.lastPhase=s.phase;this.renderUI();}
  const reduced=this.hooks.reducedMotion?.()??this.motionPreference?.matches??false;
  this.rod.position.set(.34,-.12,-.62).applyQuaternion(camera.quaternion).add(camera.position);this.rod.quaternion.copy(camera.quaternion);this.rod.rotateX(.16+(s.phase==='casting'?Math.sin(Math.min(1,s.age/.9)*Math.PI)*(reduced?.12:.4):0)+(s.phase==='reeling'?.08*s.tension+(reduced?0:.018*s.physics.pull*Math.sin(s.age*8)):0));this.rod.updateMatrixWorld();this.tip.set(0,0,-1.86).applyMatrix4(this.rod.matrixWorld);this.reelModel.update(Math.max(0,Math.min(.05,Number.isFinite(dt)?dt:0)),this.reeling);
  const visible=!['ready','lost','caught'].includes(s.phase);this.float.visible=this.line.visible=visible;this.fish.visible=s.phase==='caught';const spot=this.spot;
  if(visible){
   this.bob.set(spot.cast[0],s.physics.bobber.height,spot.cast[1]);
   if(s.phase==='casting'){const t=Math.min(1,s.age/.9);this.bob.lerpVectors(this.tip,this.bob,t);this.bob.y+=Math.sin(t*Math.PI)*(reduced?.6:2);}
   else{
    const distance=Math.hypot(spot.cast[0]-spot.stand[0],spot.cast[1]-spot.stand[1]);
    const along=Math.min(.78,(s.phase==='reeling'?s.progress*.78:0)+s.physics.drift/Math.max(1,distance));
    this.eye.set(spot.stand[0],this.bob.y,spot.stand[1]);this.bob.lerp(this.eye,along);
   }
   this.float.position.copy(this.bob);this.float.rotation.z=reduced?0:Math.max(-.16,Math.min(.16,s.physics.bobber.velocity*.07));
   const a=this.line.geometry.attributes.position as T.BufferAttribute;
   for(let i=0;i<a.count;i++){const t=i/(a.count-1);this.eye.lerpVectors(this.tip,this.bob,t);this.eye.y-=Math.sin(Math.PI*t)*s.physics.lineSag;a.setXYZ(i,this.eye.x,this.eye.y,this.eye.z);}a.needsUpdate=true;
  }
  if(s.phase==='caught'){this.fish.position.set(-.09,-.04,-.62).applyQuaternion(camera.quaternion).add(camera.position);this.fish.quaternion.copy(camera.quaternion);this.catchModel.show(s.catchIndex);this.catchModel.update(s.elapsed);}
  this.ui.querySelector('meter')!.value=s.tension;this.ui.querySelector('progress')!.value=s.progress;
 }
 private renderUI(){const s=this.session,f=FISH[s.catchIndex],phase=s.phase;const messages={ready:'Cast into the open water.',casting:'Casting…',waiting:'Watch the float. Wait for a bite.',bite:'A bite! Hook it now.',reeling:'Hold to reel. Release briefly to ease tension.',caught:f.name+' · '+f.cm+' cm — added to your journal.',lost:s.reason};this.ui.querySelector('p')!.textContent=messages[phase];const b=this.ui.querySelector<HTMLButtonElement>('#fish-action')!;b.textContent=phase==='bite'?'Hook fish · Space':phase==='reeling'?'Hold to reel · Space':phase==='caught'?'Release fish · Space':phase==='waiting'?'Waiting for a bite…':phase==='casting'?'Casting…':'Cast · Space';b.disabled=phase==='casting'||phase==='waiting';if(phase==='reeling')b.setAttribute('aria-pressed',String(this.reeling));else b.removeAttribute('aria-pressed');this.ui.querySelector<HTMLElement>('.fishing-meters')!.hidden=phase!=='reeling';this.ui.querySelector<HTMLElement>('.fishing-help')!.hidden=phase!=='reeling';}
}
