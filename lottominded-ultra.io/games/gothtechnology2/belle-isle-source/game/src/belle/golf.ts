import * as T from 'three';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import {GolfRound,GOLF_HOLES} from './golfPlan.ts';
import type {GolfHole,GolfSupport} from './golfPlan.ts';
import {GOLF_PHYSICS,golfStrikePose} from './golfPhysics.ts';
import './golf.css';
type Hooks=GolfSupport&{allowed:()=>boolean;travel:(hole:GolfHole)=>void;leave:()=>void;playable:(x:number,z:number)=>boolean};
/** All golf motion runs on the game's existing clock; menus and pause freeze it. */
export class Golf {
 active=false;round=new GolfRound();private group=new T.Group();private ball:T.Mesh;private club=new T.Group();private marker:T.Mesh;private line:T.Line;private panel=document.createElement('section');private prompt=document.createElement('button');private menu=document.createElement('button');private status:HTMLElement;private power:HTMLInputElement;private aim:HTMLInputElement;private contact:HTMLInputElement;private clubSelect:HTMLSelectElement;private hit:HTMLButtonElement;private nextButton:HTMLButtonElement;private result:HTMLElement;private scoreText:HTMLElement;private originAim=0;private previousPhase='';private previousNotice='';private snapCamera=true;private reducedMotion=false;private cameraDirection=new T.Vector3();private cameraDesired=new T.Vector3();private cameraTarget=new T.Vector3();
 constructor(scene:T.Scene,private hooks:Hooks){
  this.group.name='Six-hole chip and putt';scene.add(this.group);
  const grass=new T.MeshStandardMaterial({name:'Golf green turf',color:0x527540,roughness:1});const fringe=new T.MeshStandardMaterial({name:'Golf fringe grass',color:0x355b2c,roughness:1});const sand=new T.MeshStandardMaterial({name:'Golf bunker sand',color:0xb6a57d,roughness:1});
  const turf=document.createElement('canvas');turf.width=turf.height=256;const tc=turf.getContext('2d')!;const pixels=tc.createImageData(256,256);let seed=2084;for(let i=0;i<256*256;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const v=205+(seed%42);pixels.data.set([v,v,v,255],i*4);}tc.putImageData(pixels,0,0);const texture=new T.CanvasTexture(turf);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(26,26);texture.anisotropy=4;grass.map=texture;grass.bumpMap=texture;grass.bumpScale=.002;fringe.map=texture;sand.map=texture;
  for(const [i,h]of GOLF_HOLES.entries()){
   for(const [radius,mat,y]of [[h.green+1.2,fringe,2.025],[h.green,grass,2.035],[3.5,sand,2.04]] as const){const g=new T.CircleGeometry(radius,64);g.rotateX(-Math.PI/2);const m=new T.Mesh(g,mat);m.position.set(...(mat===sand?[h.sand[0],y,h.sand[1]]:[h.cup[0],y,h.cup[1]]) as [number,number,number]);m.receiveShadow=true;this.group.add(m);}
   const cup=new T.Mesh(new T.CylinderGeometry(.055,.055,.015,24),new T.MeshBasicMaterial({color:0x111a12}));cup.position.set(h.cup[0],2.048,h.cup[1]);this.group.add(cup);
   const pole=new T.Mesh(new T.CylinderGeometry(.012,.012,1.8,8),new T.MeshStandardMaterial({name:'Golf painted pole',color:0xece9d6}));pole.position.set(h.cup[0],2.95,h.cup[1]);this.group.add(pole);
   const flag=new T.Mesh(new T.PlaneGeometry(.45,.26),new T.MeshStandardMaterial({name:'Golf flag cloth',color:0xd4ae66,side:T.DoubleSide}));flag.position.set(h.cup[0]+.225,3.7,h.cup[1]);this.group.add(flag);
   const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;const c=canvas.getContext('2d')!;c.fillStyle='#16372c';c.fillRect(0,0,128,128);c.fillStyle='#eee8d5';c.font='bold 72px system-ui';c.textAlign='center';c.fillText(String(i+1),64,92);const label=new T.Mesh(new T.PlaneGeometry(.48,.48),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),side:T.DoubleSide}));label.position.set(h.tee[0]+1.5,2.5,h.tee[1]);this.group.add(label);
  }
  this.ball=new T.Mesh(new T.SphereGeometry(.024,24,16),new T.MeshStandardMaterial({name:'Golf ball molded cover',color:0xf3efe0,roughness:.4}));this.ball.castShadow=true;this.group.add(this.ball);
  const shaft=new T.Mesh(new T.CylinderGeometry(.008,.009,.85,8),new T.MeshStandardMaterial({color:0xa1aaad,metalness:.8,roughness:.2}));shaft.position.y=.45;shaft.rotation.z=-.18;this.club.add(shaft);const head=new T.Mesh(new T.BoxGeometry(.18,.045,.055),new T.MeshStandardMaterial({color:0x657075,metalness:.8,roughness:.3}));head.position.y=.025;this.club.add(head);this.group.add(this.club);
  this.marker=new T.Mesh(new T.RingGeometry(.15,.19,32),new T.MeshBasicMaterial({color:0xf6db9f,side:T.DoubleSide,depthWrite:false}));this.marker.rotation.x=-Math.PI/2;this.group.add(this.marker);
  this.line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3()]),new T.LineDashedMaterial({color:0xf1d49a,dashSize:.15,gapSize:.1}));this.group.add(this.line);
  this.panel.className='golf-panel';this.panel.hidden=true;this.panel.setAttribute('aria-label','Chip and putt controls');this.panel.innerHTML=`<header><div><small>BELLE ISLE · SHORT GAME</small><h2>Chip & putt</h2></div><button data-action="exit" aria-label="Leave golf">Exit · Esc</button></header><p class="golf-status" aria-live="polite"></p><div class="golf-controls"><label>Club<select aria-label="Golf club"><option value="putter">Putter · rolling shot</option><option value="wedge">Wedge · chip shot</option></select></label><label>Aim <output class="golf-angle">0°</output><input aria-label="Golf aim" type="range" min="-180" max="180" step="0.5" value="0"></label><label>Power <output class="golf-power">45%</output><input aria-label="Shot power" type="range" min="3" max="100" step="1" value="45"></label><label>Contact offset <output class="golf-contact">Centered</output><input aria-label="Golf contact offset" aria-valuetext="Centered contact" type="range" min="-100" max="100" step="5" value="0"></label></div><div class="golf-actions"><button data-action="hit">Hit ball · Space</button><button data-action="next" hidden>Next hole</button></div><p class="golf-result" role="status"></p><p class="golf-score"></p><small class="golf-help">← → aim · ↑ ↓ power · C club · [ ] contact. Contact is centered by default; offset it to practice mishits. Wind affects chips; slope and lie affect roll.</small>`;document.body.append(this.panel);
  this.status=this.panel.querySelector('.golf-status')!;this.power=this.panel.querySelector('[aria-label="Shot power"]')!;this.aim=this.panel.querySelector('[aria-label="Golf aim"]')!;this.contact=this.panel.querySelector('[aria-label="Golf contact offset"]')!;this.clubSelect=this.panel.querySelector('select')!;this.hit=this.panel.querySelector('[data-action="hit"]')!;this.nextButton=this.panel.querySelector('[data-action="next"]')!;this.result=this.panel.querySelector('.golf-result')!;this.scoreText=this.panel.querySelector('.golf-score')!;
  this.panel.querySelector<HTMLButtonElement>('[data-action="exit"]')!.onclick=()=>this.stop();this.hit.onclick=()=>this.strike();this.nextButton.onclick=()=>{if(!this.hooks.allowed())return;if(this.round.finished){this.round=new GolfRound(this.hooks.playable,this.hooks);}else this.round.next();this.hooks.travel(this.round.hole);this.address();};
  this.contact.oninput=()=>{this.round.contact=Number(this.contact.value)/100;this.refresh();};this.power.oninput=()=>{this.round.power=Number(this.power.value)/100;this.refresh();};this.aim.oninput=()=>{this.round.aim=this.originAim+Number(this.aim.value)*Math.PI/180;this.refresh();};this.clubSelect.onchange=()=>{this.round.club=this.clubSelect.value as 'putter'|'wedge';this.refresh();};
  this.menu.textContent='Chip & putt';this.menu.id='golf-open';this.menu.onclick=()=>{document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d=>d.close());this.begin();};document.getElementById('friends-open')?.parentElement?.append(this.menu);
  this.prompt.className='golf-prompt';this.prompt.textContent='Play chip & putt · G';this.prompt.hidden=true;this.prompt.onclick=()=>this.begin();document.body.append(this.prompt);this.group.visible=false;applyRealisticMaterials(this.group);
 }
 get nearby(){return !this.prompt.hidden;}
 begin(){if(!this.hooks.allowed()||this.active)return;this.round=new GolfRound(this.hooks.playable,this.hooks);this.hooks.travel(this.round.hole);this.active=true;document.body.classList.add('golf-active');this.panel.hidden=false;this.prompt.hidden=true;this.address();this.hit.focus();}
 stop(){if(!this.active)return;this.active=false;this.panel.hidden=true;document.body.classList.remove('golf-active');this.hooks.leave();document.getElementById('game')?.focus();}
 private address(){this.snapCamera=true;this.originAim=this.round.aim;this.aim.value='0';this.contact.value=String(Math.round(this.round.contact*100));this.power.value=String(Math.round(this.round.power*100));this.clubSelect.value=this.round.club;this.previousPhase=this.round.phase;this.refresh();}
 private strike(){if(!this.hooks.allowed()||!this.active)return;if(this.round.strike())this.refresh();}
 key(e:KeyboardEvent){
  if(e.code==='Escape'){e.preventDefault();this.stop();return;}
  if(!this.hooks.allowed())return;
  // Native range/select controls and Tab retain their browser keyboard behavior.
  if((e.target as HTMLElement)?.closest('input,select,textarea,[contenteditable=true]'))return;
  if((e.target as HTMLElement)?.closest('button')&&['Space','Enter'].includes(e.code)&&e.target!==this.hit)return;
  if(!['Space','KeyC','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','BracketLeft','BracketRight'].includes(e.code))return;
  e.preventDefault();if(e.repeat&&['Space','KeyC'].includes(e.code)||this.round.phase!=='aim')return;
  if(e.code==='Space')this.strike();
  if(e.code==='KeyC'){this.round.club=this.round.club==='putter'?'wedge':'putter';this.clubSelect.value=this.round.club;}
  if(e.code==='ArrowLeft'||e.code==='ArrowRight'){this.aim.value=String(Math.max(-180,Math.min(180,Number(this.aim.value)+(e.code==='ArrowLeft'?1:-1))));this.round.aim=this.originAim+Number(this.aim.value)*Math.PI/180;}
  if(e.code==='ArrowUp'||e.code==='ArrowDown'){this.power.value=String(Math.max(3,Math.min(100,Number(this.power.value)+(e.code==='ArrowUp'?1:-1))));this.round.power=Number(this.power.value)/100;}
  if(e.code==='BracketLeft'||e.code==='BracketRight'){this.contact.value=String(Math.max(-100,Math.min(100,Number(this.contact.value)+(e.code==='BracketLeft'?-5:5))));this.round.contact=Number(this.contact.value)/100;}
  this.refresh();
 }
 proximity(x:number,z:number,available:boolean){
  this.prompt.hidden=!available||this.active||Math.hypot(x-3199,z+68)>45;this.group.visible=this.active||Math.hypot(x-3100,z+210)<450;
  const r=this.round,cue=golfStrikePose(r.elapsed,r.shot.power,r.shot.contact,this.reducedMotion);
  this.ball.visible=this.active;this.club.visible=this.active&&(r.phase==='aim'||r.shot.active&&cue.active);
  this.marker.visible=this.active&&(r.phase==='aim'||r.shot.active&&cue.ringVisible);this.line.visible=this.active&&r.phase==='aim';
 }
 update(dt:number,camera:T.PerspectiveCamera,running:boolean){
  if(!this.active)return;const r=this.round,before=r.elapsed;r.tick(dt,running);
  this.reducedMotion=this.hooks.environment?.().reducedMotion??(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  const frame=running?Math.max(0,Math.min(GOLF_PHYSICS.maxFrame,Number.isFinite(dt)?dt:0)):0;
  if(this.previousPhase!==r.phase){if(r.phase==='aim')this.address();else this.refresh();this.previousPhase=r.phase;}
  if(this.previousNotice!==r.notice){this.previousNotice=r.notice;this.refresh();}
  const cue=golfStrikePose(r.elapsed,r.shot.power,r.shot.contact,this.reducedMotion),swing=r.shot.active&&cue.active;
  this.ball.position.set(r.x,r.worldY,r.z);
  if(r.grounded&&running)this.ball.rotation.x+=Math.hypot(r.vx,r.vz)*Math.max(0,r.elapsed-before)/GOLF_PHYSICS.radius;
  const markerX=r.phase==='aim'?r.x:r.shot.x,markerZ=r.phase==='aim'?r.z:r.shot.z,markerY=r.phase==='aim'?r.groundHeight:r.shot.height;
  this.marker.position.set(markerX,markerY+.015,markerZ);this.marker.scale.setScalar(swing&&cue.ringVisible?cue.ringScale:1);
  this.marker.visible=r.phase==='aim'||swing&&cue.ringVisible;this.line.visible=r.phase==='aim';
  if(r.phase==='aim'){
   const p=this.line.geometry.attributes.position as T.BufferAttribute;p.setXYZ(0,r.x,r.groundHeight+.03,r.z);p.setXYZ(1,r.x+Math.sin(r.aim)*2.5,r.groundHeight+.03,r.z+Math.cos(r.aim)*2.5);p.needsUpdate=true;this.line.computeLineDistances();
  }
  const aim=swing?r.shot.aim:r.aim,along=swing?cue.along:-.13,side=swing?cue.lateral:r.contact*.024;
  const clubX=swing?r.shot.x:r.x,clubZ=swing?r.shot.z:r.z,clubY=swing?r.shot.height:r.groundHeight;
  this.club.visible=r.phase==='aim'||swing;this.club.position.set(clubX+Math.sin(aim)*along+Math.cos(aim)*side,clubY+Math.abs(swing?cue.pitch:0)*.08,clubZ+Math.cos(aim)*along-Math.sin(aim)*side);
  this.club.rotation.set(swing?cue.pitch:0,aim+(swing?cue.yaw:r.contact*.08),0);
  const dir=this.cameraDirection.set(Math.sin(r.aim),0,Math.cos(r.aim));
  const height=r.phase==='moving'?3.2+Math.min(3,Math.max(0,r.y)*.45):1.5,back=r.phase==='moving'?5:2.4;
  const desired=this.cameraDesired.set(r.x,r.groundHeight+height,r.z).addScaledVector(dir,-back);
  if(this.snapCamera||this.reducedMotion){camera.position.copy(desired);this.snapCamera=false;}else if(running)camera.position.lerp(desired,1-Math.exp(-frame*7));
  camera.lookAt(this.cameraTarget.set(r.x+dir.x*.4,r.groundHeight+.1+Math.max(0,r.y)*.4,r.z+dir.z*.4));if(camera.fov!==50){camera.fov=50;camera.updateProjectionMatrix();}
  if(r.phase==='moving')this.status.textContent=`Hole ${r.holeIndex+1} / 6 · Par ${r.hole.par} · Stroke ${r.strokes} · ${r.distance.toFixed(1)} m to cup`;
 }
 private refresh(){const r=this.round,done=['holed','limit'].includes(r.phase);this.status.textContent=`Hole ${r.holeIndex+1} / 6 · ${r.hole.name} · Par ${r.hole.par} · ${r.strokes} strokes · ${r.distance.toFixed(1)} m · ${r.lie}`;this.panel.querySelector('.golf-angle')!.textContent=this.aim.value+'°';this.panel.querySelector('.golf-power')!.textContent=this.power.value+'%';const contactText=Number(this.contact.value)===0?'Centered':Math.abs(Number(this.contact.value))+'% '+(Number(this.contact.value)<0?'left':'right');this.panel.querySelector('.golf-contact')!.textContent=contactText;this.contact.setAttribute('aria-valuetext',contactText+' contact');this.hit.hidden=done;this.hit.disabled=r.phase!=='aim';this.nextButton.hidden=!done;this.nextButton.textContent=r.finished?'Play another round':'Next hole';this.power.disabled=this.aim.disabled=this.contact.disabled=this.clubSelect.disabled=r.phase!=='aim';this.result.textContent=r.notice;this.scoreText.textContent=r.score.length?'Scorecard · '+r.score.map((s,i)=>`${i+1}: ${s}`).join('  ·  ')+(r.finished?` · Total ${r.score.reduce((a,b)=>a+b,0)} / par 15`:''):'';if(r.finished){try{const total=r.score.reduce((a,b)=>a+b,0),old=Number(localStorage.getItem('belle-golf-best')||999);localStorage.setItem('belle-golf-best',String(Math.min(old,total)));this.scoreText.textContent+=` · Best ${Math.min(old,total)}`;}catch{}}
 }
}
