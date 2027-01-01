import './startup.css';
import {loadingFilm,entryDissolve} from './loadingFilm.ts';
import type {Object3D} from 'three';
import type {createRidePreview} from './ridePreview.ts';
import {createRideSetup} from './rideSetup.ts';
import {installRideFilters} from './rideFilters.ts';
import {installRideThumbnails} from './rideThumbnails.ts';
import {sampleFlyover,FLYOVER_SHOT_SECONDS,FLYOVER_SHOTS} from './flyover.ts';

// Entry and the island use the same controller. Rebuilding the radio controls
// here would reset the player's early choice to the default hoverbike.
let session:ReturnType<typeof createStartup>|undefined;
export function startupScreen(){
 return session??=createStartup();
}

export function createStartup(){
 const screen=document.getElementById('welcome')!;
 const film=loadingFilm(screen),entry=entryDissolve();
 const setup=createRideSetup(screen);
 const picker=document.createElement('details');picker.className='cinema-ride-picker';picker.innerHTML='<summary>Choose your ride &amp; view</summary>';
 const rideSetup=screen.querySelector<HTMLElement>('.ride-setup')!;rideSetup.before(picker);picker.append(rideSetup);
 // Only the interactive menu needs filters. Keep the model capture stage at its native origin.
 installRideFilters(rideSetup,picker);
 void installRideThumbnails(rideSetup);
 picker.addEventListener('toggle',()=>{
  if(picker.open&&rideSetup.dataset.rideThumbnails==='unavailable')void installRideThumbnails(rideSetup);
 });
 const showRide=()=>{picker.querySelector('summary')!.textContent='Choose your ride & view'+((setup.choice.water||/chrysler|patrol/.test(setup.choice.vehicle))?' · '+setup.name:'');};
 picker.addEventListener('change',showRide);showRide();
 const toolbar=screen.querySelector<HTMLElement>('.cinema-top')!;
 const fitPicker=()=>{
  if(!picker.open)return;
  // Compact landscape uses the title's in-flow scroller. On other screens the
  // chooser opens upward from the title, with the flyover controls above it.
  if(getComputedStyle(picker).position!=='absolute'){picker.style.removeProperty('max-height');return;}
  const available=picker.getBoundingClientRect().bottom-toolbar.getBoundingClientRect().bottom-12;
  picker.style.maxHeight=Math.max(0,Math.floor(available))+'px';
 };
 const resize=new ResizeObserver(fitPicker);resize.observe(screen);resize.observe(toolbar);
 picker.addEventListener('toggle',fitPicker);
 screen.querySelector('.cinema-title')!.addEventListener('animationend',fitPicker);
 const done=document.createElement('button');done.type='button';done.className='ride-picker-done';done.textContent='Use this ride';rideSetup.append(done);done.onclick=()=>{picker.open=false;if(!ready)film.skip();picker.querySelector('summary')?.focus();};
 let preview:ReturnType<typeof createRidePreview>|undefined,sources:{wheel:Object3D,bike:()=>Promise<Object3D>,create:typeof createRidePreview}|undefined;
 let softwarePreview=false,previewEnabled=false;
 const refreshPreview=()=>{
  if(softwarePreview){
   preview?.dispose();preview=undefined;
   // Existing accessible radio cards + authored vehicle icon SVGs remain;
   // never allocate a second SwiftShader context for decorative 3D models.
   rideSetup.classList.add('preview-static');
   rideSetup.querySelectorAll('.ride-preview-slot').forEach(slot=>slot.setAttribute('data-status',''));
   return;
  }
  rideSetup.classList.remove('preview-static');
  // The thumbnail cards remain usable while the island owns GPU preparation.
  // A second renderer must not compete with startup or selected-ride readiness.
  if(!previewEnabled||screen.hidden){preview?.setActive(false);return;}
  if(picker.open&&sources&&!preview){try{preview=sources.create(rideSetup,sources.wheel,sources.bike);rideSetup.classList.remove('preview-unavailable');}catch{rideSetup.classList.add('preview-unavailable');rideSetup.querySelectorAll('.ride-preview-slot').forEach(slot=>slot.setAttribute('data-status','Preview unavailable'));}}
  preview?.setActive(picker.open);
 };
 picker.addEventListener('toggle',refreshPreview);
 const indicators=screen.querySelector('.cinema-views')!;indicators.innerHTML=FLYOVER_SHOTS.map((_,i)=>'<i'+(i===0?' class="is-current"':'')+'></i>').join('');
 const friends=document.getElementById('welcome-friends') as HTMLButtonElement;let friendsDisabled=true;
 const start=document.getElementById('start') as HTMLButtonElement;
 const label=document.getElementById('start-label')!;
 const loading=document.getElementById('loading')!;
 const count=document.getElementById('startup-count')!;
 const hint=document.getElementById('start-hint')!;
 const motion=document.getElementById('startup-motion') as HTMLButtonElement;
 const next=document.getElementById('startup-next') as HTMLButtonElement;
 const media=window.matchMedia('(prefers-reduced-motion: reduce)');
 // Legacy shoreline links also start on the bridge. A QA camera must
 // explicitly opt into the water diagnostics and cannot persist a setting.
 const query=new URLSearchParams(location.search);
 const shoreId=query.has('water-check')?query.get('shore'):null;
 const shoreView=shoreId==='1'||shoreId==='2'||shoreId==='3';
 let holdBridge=true;
 let motionOff=media.matches,stage=0,ready=false,leaving=false,seconds=1,lastScene=-1,lastShutter=NaN,lastProgress=NaN;
 // A paused flyover still draws once after changing views or resizing.
 let sceneRevision=0;
 const scenery=document.createElement('button');scenery.id='startup-scenery';scenery.type='button';scenery.textContent='Hide menu · H';
 count.after(scenery);
 function sceneryMode(on:boolean){
  if(on){picker.open=false;const menu=screen.querySelector<HTMLDetailsElement>('#river-events');if(menu)menu.open=false;}
  // Ready reapplies the menu state after the first island frame. Preserve
  // that painted view on a paused flyover unless the state actually changed.
  if(screen.classList.contains('scenic')!==on)sceneRevision++;
  screen.classList.toggle('scenic',on);
  scenery.textContent=on?'Show menu · H':'Hide menu · H';
 }
 scenery.onclick=()=>sceneryMode(!screen.classList.contains('scenic'));
 window.addEventListener('resize',()=>{sceneRevision++;});
 let leaveTimer:ReturnType<typeof setTimeout>|undefined;
 const items=Array.from(screen.querySelectorAll<HTMLElement>('[data-stage]'));
 const views=Array.from(screen.querySelectorAll<HTMLElement>('.cinema-views i'));
 const updateStages=()=>{
  for(const [i,item]of items.entries()){
   item.classList.toggle('is-complete',i<stage||ready);
   item.classList.toggle('is-current',i===stage&&!ready);
   if(i===stage&&!ready)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
  }
  count.textContent=ready?'READY':String(stage+1).padStart(2,'0')+' / 06';
 };
 const setMotion=(value:boolean)=>{
  film.motion(value);sceneRevision++;motionOff=value;screen.classList.toggle('motion-off',value);
  motion.setAttribute('aria-pressed',String(value));
  motion.innerHTML=value?'Resume flyover <span aria-hidden="true">▷</span>':'Pause flyover <span aria-hidden="true">Ⅱ</span>';
 };
 motion.onclick=()=>setMotion(!motionOff);
 media.addEventListener('change',e=>setMotion(e.matches));
 next.onclick=()=>{if(holdBridge){holdBridge=false;seconds=1;}sceneRevision++;seconds=(Math.floor(seconds/FLYOVER_SHOT_SECONDS)+1)*FLYOVER_SHOT_SECONDS+(motionOff?1:0);};
 const controls=document.getElementById('startup-controls') as HTMLButtonElement;
 const panel=document.getElementById('startup-controls-panel')!;
 const closeControls=()=>{panel.hidden=true;controls.setAttribute('aria-expanded','false');controls.focus();};
 controls.onclick=()=>{panel.hidden=!panel.hidden;controls.setAttribute('aria-expanded',String(!panel.hidden));};
 document.getElementById('startup-controls-close')!.onclick=closeControls;
 document.addEventListener('keydown',e=>{
  if(screen.hidden||leaving||document.querySelector('dialog[open]'))return;
  if(ready&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!(e.target as HTMLElement)?.closest?.('input,select,textarea')&&(e.code==='KeyH'||(e.code==='Escape'&&screen.classList.contains('scenic')))){
   scenery.click();e.preventDefault();return;
  }
  if(e.code==='Escape'&&picker.open){picker.open=false;picker.querySelector('summary')?.focus();return;}
  if(e.code==='Escape'&&!panel.hidden){closeControls();return;}
  if(!ready||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
  const target=e.target as HTMLElement|null;
  if(e.code==='Enter'&&(!target||target===document.body||target.id==='game')){e.preventDefault();start.click();}
 });
 updateStages();setMotion(motionOff);
 return {
  islandAssembled:film.islandAssembled,
  prepareGraphics(){
   // Fetch only the posters during the reel. Release its decoder before
   // starting menu motion. Neither menu video gates graphics or controls.
   const handoff=film.prepareGraphics();
   void import('./openingScenes.ts').then(m=>m.installOpeningScenes(screen,handoff)).catch(()=>{});
   return handoff;
  },
  get choice(){return setup.choice;},
  get pickerOpen(){return picker.open;},
  get pausedSceneRevision(){return motionOff?sceneRevision:undefined;},
  bindVehicles(wheel:Object3D,bike:()=>Promise<Object3D>,create:typeof createRidePreview){sources={wheel,bike,create};refreshPreview();},
  setSoftwarePreview(value:boolean){softwarePreview=value;refreshPreview();},
  setCamera:setup.setCamera,
  preparing(retirePreview=false){
   previewEnabled=false;refreshPreview();
   // Once a ride is selected the cards are covered. Release the optional
   // WebGL context before the tablet allocates its gameplay pipelines.
   // A retry can create the same 3D cards again via refreshPreview.
   if(retirePreview){preview?.dispose();preview=undefined;}
   sceneryMode(false);friendsDisabled=friends.disabled;friends.disabled=true;setup.disable(true);start.disabled=true;label.textContent='Preparing '+setup.name.toLowerCase()+'…';loading.textContent='Getting your selected ride ready.';},
  retryRide(message:string){friends.disabled=friendsDisabled;setup.disable(false);start.disabled=false;label.textContent='Try starting again';loading.textContent=message;previewEnabled=true;refreshPreview();},
  status(message:string){
   loading.textContent=message;
   const nextStage=/first frame|shaders/i.test(message)?5:/rider/i.test(message)?4:/trees|rocks|flowers|gardens/i.test(message)?3:/landmark/i.test(message)?2:/sky|road|skyline/i.test(message)?1:0;
   stage=Math.max(stage,nextStage);updateStages();
  },
  presented(canvas:HTMLCanvasElement){if(leaving&&!motionOff)entry.draw(canvas,!screen.hidden)},
  ready(destinations:number){
   film.finish();
   ready=true;sceneryMode(new URLSearchParams(location.search).has('scenic'));stage=5;screen.dataset.state='ready';loading.textContent='Island ready · '+destinations+' places to explore';
   label.textContent='Start exploring';hint.innerHTML='<kbd>ENTER</kbd> to begin · <kbd>V</kbd> switches FPP / TPP';
   start.disabled=false;next.disabled=false;updateStages();previewEnabled=true;refreshPreview();
  },
  camera(dt:number,aspect=16/9){
   if(!holdBridge&&!motionOff&&!leaving&&ready)seconds+=dt;
   const shot=sampleFlyover(holdBridge?8:seconds,aspect);
   if(holdBridge&&shoreView){
    if(shoreId==='2'){shot.position=[1137,1.24,584.8];shot.target=[1126,.22,586.83];}
    else if(shoreId==='3'){shot.position=[3838,1.32,-288];shot.target=[3827,.20,-281.1];}
    else{shot.position=[389,1.26,761];shot.target=[397,.02,758.62];}
   }
   // Avoid two style invalidations per 3D preview frame for subpixel changes.
   const shutter=Math.round((motionOff?0:shot.shutter)*100)/100;
   const progress=Math.round(shot.progress*100)/100;
   if(shutter!==lastShutter){lastShutter=shutter;screen.style.setProperty('--shot-shutter',String(shutter));}
   if(progress!==lastProgress){lastProgress=progress;screen.style.setProperty('--shot-progress',String(progress));}
   if(lastScene!==shot.index){lastScene=shot.index;document.getElementById('startup-scene')!.textContent=holdBridge&&shoreView?'BELLE ISLE · RIVERBANK':shot.name;views.forEach((v,i)=>v.classList.toggle('is-current',i===shot.index));}
   return shot;
  },
  leave(onComplete:()=>void){
   if(!ready||leaving)return;leaving=true;preview?.dispose();previewEnabled=false;preview=undefined;picker.open=false;setup.disable(true);screen.dataset.state='leaving';start.disabled=true;next.disabled=true;clearTimeout(leaveTimer);
   const finish=()=>{
    screen.hidden=true;document.body.classList.remove('at-start');
    // The snapshot already dissolves over the live game. Arming the fallback
    // as well would fade the game from transparent when the snapshot leaves.
    if(motionOff)entry.remove();
    else if(!document.body.classList.contains('entry-dissolve')){
     document.body.classList.add('entering-ride');
     leaveTimer=setTimeout(()=>document.body.classList.remove('entering-ride'),1000);
    }
    onComplete();
   };
   if(motionOff)finish();else leaveTimer=setTimeout(finish,260);
  },
  show(){
   entry.remove();
   sceneRevision++;clearTimeout(leaveTimer);leaving=false;screen.hidden=false;screen.dataset.state='ready';
   document.body.classList.remove('entering-ride');document.body.classList.add('at-start');
   setup.disable(false);start.disabled=false;next.disabled=false;friends.disabled=friendsDisabled;
   label.textContent='Start exploring';loading.textContent='Choose your next ride.';previewEnabled=true;refreshPreview();start.focus();
  },
  error(message:string){
   previewEnabled=false;refreshPreview();film.finish(false);entry.remove();
   screen.dataset.state='error';loading.textContent='Island could not load. '+message;
   label.textContent='Try again';hint.textContent='Reload the island and try once more.';start.disabled=false;
   start.onclick=()=>location.reload();
  }
 };
}
