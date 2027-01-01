import * as T from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {fromBridgeGrid} from './jeffersonBlocks.ts';
import {configureAssetDelivery} from './assetDelivery.ts';
import {assembleStudio} from './studioScene.ts';

const host=document.querySelector<HTMLElement>('#studio')!;
const waiting=document.getElementById('waiting')!;
const params=new URLSearchParams(location.search);
const $=<A extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as A;
async function open(){
 if(params.has('interior')){
  const {studioTour}=await import('./studioTour.ts');
  waiting.remove();await studioTour(host);return;
 }
 // The studio runs in its own document and never uses the game's skyline.
 configureAssetDelivery(false);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(40,innerWidth/innerHeight,.076,14500);
 const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(devicePixelRatio);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 // This document owns its own renderer. Match the source Medium High
 // Contrast look between AgX's display curve and its output transform.
 const chunks=T.ShaderChunk;
 const step='color = agxDefaultContrastApprox( color );';
 chunks.tonemapping_pars_fragment=chunks.tonemapping_pars_fragment.replace(step,
  step+'\n color=clamp((color-.42)*1.15+.42,0.,1.);');
 renderer.toneMapping=T.AgXToneMapping;renderer.toneMappingExposure=Math.pow(2,.35);
 const canvas=renderer.domElement;
 canvas.id='film';canvas.tabIndex=0;canvas.ariaLabel='Explore East Jefferson. Drag to look around. Use W A S D to move.';
 host.append(canvas);
 const [world,sky]=await Promise.all([assembleStudio(scene,cam),new HDRLoader().loadAsync('./belle/approach/Jefferson_Sky.hdr')]);
 sky.mapping=T.EquirectangularReflectionMapping;scene.background=scene.environment=sky;
 const views=['Bridge approach','Naval Armory','Meldrum','Over the river','Grand Boulevard','Jefferson rooftops','Waterfront','Gallery arrival'];
 host.insertAdjacentHTML('beforeend',`
 <div id="controls">
  <button class="again" id="info">Explore Detroit</button>
  <button class="hide" id="hide">Hide controls</button>
  <div class="help" id="hint" hidden>Drag to look · WASD or joystick to move</div>
  <div id="pad" hidden><i></i></div>
  <nav class="hud" aria-label="Scene controls">
   <button id="run">Play tour</button>
   <select id="shots" aria-label="Choose a camera"><option value="coffee">Detroit Coffee</option><option value="mural">River Flight</option>
   ${world.cuts.map((cut,i)=>'<option value="'+cut.frame+'">'+(i+1)+' · '+views[i]+'</option>').join('')}</select>
   <input id="timeline" type="range" min="1" max="${world.frames}" step="1" value="1" aria-label="Film frame">
   <button id="free" aria-pressed="false">Free camera</button>
   <a href="./blender.html?interior">Gallery</a><a href="./">Game</a>
  </nav>
 </div>
 <dialog class="credits" id="about">
  <h2>East Jefferson</h2><p>Explore the Blender set, play its eight camera shots, or enter Serengeti Galleries for a separate interior tour. Free camera can cross walls and rise over the island. Select Game to return to driving and walking.</p>
  <p>Drag on the view to turn. Use the joystick or WASD to fly, Q and E to change height, Shift to speed up. Tap the picture or press H to bring controls back.</p>
  <p>Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> under ODbL. Additional data from the City of Detroit. The buildings and businesses are artistic interpretations.</p>
  <p><a href="https://blendswap.com/blend/17174">1980s Cadillac</a> by scorpion81, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Paint, wheels, rigging and traffic animation adapted for the scene. Trees from Sapling with CC0 surfaces by Rico Cilliers and other Poly Haven contributors.</p>
  <form method="dialog"><button>Close</button></form>
 </dialog>`);
 const controls=$('controls'),pad=$('pad'),run=$('run'),free=$('free'),hint=$('hint'),shots=$<HTMLSelectElement>('shots'),time=$<HTMLInputElement>('timeline');
 const keys=new Set<string>(),stick=new T.Vector2(),euler=new T.Euler(0,0,0,'YXZ');
 let frame=1,playing=false,manual=false,dirty=true,previous=0;
 function orient(){
  euler.setFromQuaternion(cam.quaternion,'YXZ');euler.z=0;
 }
 function setFree(value:boolean){
  manual=value;orient();free.setAttribute('aria-pressed',String(value));pad.hidden=hint.hidden=!manual;
  keys.clear();stick.set(0,0);pad.firstElementChild!.removeAttribute('style');
 }
 function play(value:boolean){
  previous=0;playing=value;run.textContent=value?'Pause':'Play tour';dirty=true;
 }
 function select(name:string){
  setFree(false);play(false);
  if(name==='mural'||name==='coffee'){
   const mural=name==='mural';
   const [x,z]=mural?fromBridgeGrid(22,72.3):fromBridgeGrid(-558.5,30);
   const [tx,tz]=mural?fromBridgeGrid(36,85.6):fromBridgeGrid(-569.3,45.2);
   cam.position.set(x,mural?3.88:3.82,z);cam.lookAt(tx,mural?4.55:5.75,tz);
   cam.fov=mural?44.095895:40.425579;cam.updateProjectionMatrix();frame=1;setFree(true);hint.hidden=pad.hidden=true;
  }else frame=Number(name);
  shots.value=name;
 }
 function toggle(){
  if(!playing){setFree(false);if(frame>=world.frames)frame=1;}
  play(!playing);
 }
 function show(){controls.hidden=!controls.hidden;}
 run.onclick=toggle;shots.onchange=()=>select(shots.value);
 free.onclick=()=>{if(manual&&hint.hidden){hint.hidden=pad.hidden=false;return;}setFree(!manual);dirty=true;};
 time.oninput=()=>{play(false);setFree(false);frame=+time.value;};
 $('hide').onclick=show;$('info').onclick=()=>{play(false);$<HTMLDialogElement>('about').showModal();};
 window.addEventListener('keydown',e=>{
  if(e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement||$<HTMLDialogElement>('about').open)return;
  if(e.code==='KeyH'&&!e.repeat)show();
  if(e.code==='Space'&&!e.repeat&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();toggle();}
  if(/^Key[WASDQE]$/.test(e.code)&&!manual)setFree(true);
  keys.add(e.code);
 });
 window.addEventListener('keyup',e=>keys.delete(e.code));
 window.addEventListener('blur',()=>{keys.clear();stick.set(0,0);});
 let drag=-1,ox=0,oy=0,moved=false;
 canvas.onpointerdown=e=>{if(drag!==-1)return;drag=e.pointerId;ox=e.clientX;oy=e.clientY;moved=false;canvas.setPointerCapture(drag);};
 canvas.onpointermove=e=>{
  if(e.pointerId!==drag)return;
  const dx=e.clientX-ox,dy=e.clientY-oy;
  if(!moved&&Math.abs(dx)+Math.abs(dy)<4)return;
  if(!manual)setFree(true);
  if(e.pointerType!=='mouse')pad.hidden=false;
  euler.y-=dx*.004;euler.x=T.MathUtils.clamp(euler.x-dy*.004,-1.55,1.55);
  cam.quaternion.setFromEuler(euler);moved=dirty=true;ox=e.clientX;oy=e.clientY;
 };
 canvas.onlostpointercapture=()=>{drag=-1;};
 canvas.onpointerup=()=>{if(!moved&&controls.hidden)show();};
 function joystick(e:PointerEvent){
  if(!pad.hasPointerCapture(e.pointerId))return;
  const r=pad.getBoundingClientRect();
  stick.set(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2).multiplyScalar(1/40).clampLength(0,1);
  (pad.firstElementChild as HTMLElement).style.transform='translate('+stick.x*40+'px,'+stick.y*40+'px)';
 }
 pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);joystick(e);};
 pad.onpointermove=joystick;
 pad.onlostpointercapture=()=>{stick.set(0,0);pad.firstElementChild!.removeAttribute('style');};
 function size(){
  cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight,false);dirty=true;
 }
 window.addEventListener('resize',size);size();select(params.get('view')==='mural'?'mural':'coffee');
 const down=(c:string)=>Number(keys.has('Key'+c));
 function draw(ms:number){
  if(renderer.getContext().isContextLost()){requestAnimationFrame(draw);return;}
  const elapsed=previous?(ms-previous)/1000:0;previous=ms;
  const dt=Math.min(.1,elapsed);
  if(playing){
   frame=Math.min(world.frames,frame+elapsed*world.fps);dirty=true;
   if(frame===world.frames)play(false);
  }
  if(manual&&(keys.size||stick.lengthSq())){
   const step=dt*(keys.has('ShiftLeft')?22:4.2);
   cam.translateX((down('D')-down('A')+stick.x)*step);
   cam.translateZ((down('S')-down('W')+stick.y)*step);
   cam.position.y+=(down('E')-down('Q'))*step;dirty=true;
  }
  if(dirty){
   world.update(frame);
   if(!manual){
    world.shot(frame);
    for(const c of world.cuts)if(c.frame<=frame)shots.value=String(c.frame);
   }
   world.light(frame);time.value=String(Math.round(frame));
   renderer.render(scene,cam);dirty=false;
   if(waiting.isConnected)waiting.remove();
  }
  requestAnimationFrame(draw);
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false);});
 canvas.addEventListener('webglcontextrestored',()=>{dirty=true;});
 canvas.addEventListener('webglcontextlost',()=>{play(false);waiting.querySelector('p')!.textContent='Graphics interrupted. Reload this view to resume.';document.body.append(waiting);});
 draw(0);
}
void open().catch(error=>{
 console.error(error);waiting.querySelector('p')!.textContent='The scene could not load. '+String(error);
 document.body.append(waiting);
});
