import {hydraulicGroups} from './cadillacHydraulics.ts';
import {HeldControls,PointerTrack} from './mobileInput.ts';
import type {CadillacRide} from './cadillacRide.ts';
import {carSeats,type CarSeat} from './carSeats.ts';
import './cadillacDriveHud.css';

const touchModes=['joystick','wheel','buttons'] as const;
const preference='belle-cadillac-touch-steering';
const get=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E;
const makeButton=(label:string,accessibleLabel=label)=>{
 const button=document.createElement('button');
 button.type='button';button.textContent=label;button.setAttribute('aria-label',accessibleLabel);
 return button;
};

export function createCadillacDriveHud(current:()=>CadillacRide|undefined,blocked:()=>boolean,
 audio:{horn:(cadillac:boolean)=>void;readonly effectsEnabled:boolean;setVehicleEffects:(enabled:boolean,event:Event)=>void},
 camera:{inside:()=>boolean;enter:()=>void}){
 const seats=document.createElement('select');
 seats.id='car-seat';seats.hidden=true;seats.title='Seat camera · I to cycle';
 seats.setAttribute('aria-label','Seat camera');seats.setAttribute('aria-keyshortcuts','I');
 const outside=new Option('Seat','');outside.disabled=true;seats.add(outside);
 for(const {label} of carSeats)seats.add(new Option(label,label));
 const cabin=new Option('Cabin','Cabin');seats.add(cabin);
 get('view').after(seats);
 let seat:CarSeat='Driver';
 function pickSeat(next:CarSeat){
  const ride=current();
  if(!ride?.riding||blocked())return;
  ride.setSpringCamera();seat=next;camera.enter();seats.value=seat;
 }
 seats.onchange=()=>pickSeat(seats.value as CarSeat);
 seats.onkeydown=e=>e.stopPropagation();
 function cycleSeat(reverse:boolean){
  const ride=current();
  if(!ride?.riding||blocked())return;
  const count=carSeats.length+1;
  const i=camera.inside()&&!ride.trunkView&&!ride.springCamera?seats.selectedIndex-1:reverse?count:-1;
  pickSeat(seats.options[1+(i+(reverse?-1:1)+count)%count].value as CarSeat);
 }
 const panel=get('cadillac-hydraulic-panel'),hop=get('hop');
 const touchDrive=get('cadillac-touch-drive'),wheel=get('cadillac-touch-wheel'),arrows=get('cadillac-touch-arrows');
 const stickMode=get<HTMLSelectElement>('cadillac-steering-mode');
 const movement=new PointerTrack(),held=new HeldControls();
 const buttons=new Map<HTMLElement,string>(),captures=new Map<number,HTMLElement>();
 let steering=0,origin=0,keyboardSteering=0,owner:CadillacRide|undefined;
 const syncHeld=()=>{
  for(const [button,action] of buttons)button.classList.toggle('is-held',held.has(action));
 };
 const setSteering=(value:number)=>{
  steering=Math.max(-1,Math.min(1,value));
  wheel.style.setProperty('--cadillac-wheel-angle',`${steering*105}deg`);
  wheel.setAttribute('aria-valuenow',String(Math.round(steering*100)));
 };
 const release=(id:number)=>{
  const element=captures.get(id);
  captures.delete(id);
  if(element?.hasPointerCapture(id))element.releasePointerCapture(id);
 };
 const clear=()=>{
  owner?.setSpringCamera();
  held.clear();movement.clear();keyboardSteering=0;setSteering(0);syncHeld();
  for(const id of captures.keys())release(id);
 };
 const hold=(button:HTMLButtonElement,action:string)=>{
  buttons.set(button,action);
  const end=(e:PointerEvent)=>{held.release(e.pointerId);release(e.pointerId);syncHeld();};
  button.onpointerdown=e=>{
   if(e.button!==0||blocked()||!current()?.riding||!held.press(e.pointerId,action))return;
   e.preventDefault();button.setPointerCapture(e.pointerId);captures.set(e.pointerId,button);syncHeld();
  };
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=end;
  button.onkeydown=e=>{
   if(blocked()||!['Space','Enter'].includes(e.code))return;
   e.preventDefault();held.press(-1,action);syncHeld();
  };
  const endKey=()=>{held.release(-1);syncHeld();};
  button.onkeyup=e=>{if(['Space','Enter'].includes(e.code))endKey();};button.onblur=endKey;
 };
 const finishWheel=(e:PointerEvent)=>{
  if(movement.end(e.pointerId)){setSteering(0);release(e.pointerId);}
 };
 wheel.onpointerdown=e=>{
  if(e.button!==0||blocked()||!movement.begin(e.pointerId,e.clientX,e.clientY))return;
  e.preventDefault();origin=e.clientX;wheel.setPointerCapture(e.pointerId);captures.set(e.pointerId,wheel);
 };
 wheel.onpointermove=e=>{if(movement.id===e.pointerId)setSteering((e.clientX-origin)/Math.max(28,wheel.clientWidth*.52));};
 wheel.onpointerup=wheel.onpointercancel=wheel.onlostpointercapture=finishWheel;
 wheel.onkeydown=e=>{
  if(blocked()||!['ArrowLeft','ArrowRight'].includes(e.code))return;
  e.preventDefault();e.stopPropagation();keyboardSteering=e.code==='ArrowLeft'?-1:1;setSteering(keyboardSteering);
 };
 wheel.onkeyup=e=>{
  if((keyboardSteering<0&&e.code==='ArrowLeft')||(keyboardSteering>0&&e.code==='ArrowRight')){keyboardSteering=0;setSteering(0);}
 };
 wheel.onblur=()=>{if(keyboardSteering){keyboardSteering=0;setSteering(0);}};
 hold(get<HTMLButtonElement>('cadillac-steer-left'),'left');
 hold(get<HTMLButtonElement>('cadillac-steer-right'),'right');
 hold(get<HTMLButtonElement>('cadillac-accelerator'),'accelerator');
 hold(get<HTMLButtonElement>('cadillac-reverse'),'reverse');
 hold(get<HTMLButtonElement>('cadillac-raise'),'raise');
 hold(get<HTMLButtonElement>('cadillac-lower'),'lower');
 const targets=hydraulicGroups.map(group=>{
  const button=makeButton(group.short,group.label);
  button.onclick=()=>{const suspension=current()?.hydraulics;if(suspension&&!blocked()){suspension.select(group.key);refreshSelection();}};
  get('cadillac-hydraulic-targets').append(button);
  return {key:group.key,button};
 });
 const status=get('cadillac-hydraulic-status'),height=get('cadillac-hydraulic-height');
 const springCam=makeButton('Spring cam','Spring cam, inspect the front springs');
 springCam.id='cadillac-spring-cam';
 springCam.title='Stop to inspect the front springs, rear springs and then return to driving view.';
 // Let the focused button handle Space without also applying the handbrake.
 springCam.onkeydown=e=>{if(e.code==='Space')e.stopPropagation();};
 get('cadillac-rear-hop').after(springCam);
 springCam.onclick=()=>{
  const ride=current();if(!ride?.hydraulics||blocked())return;
  const next=ride.springCamera==='front'?'rear':ride.springCamera==='rear'?undefined:'front';
  ride.hydraulics.feedback=ride.setSpringCamera(next)?'':'Stop to use Spring cam.';
  refreshSelection();
 };
 const threeWheel=(['left','right'] as const).map(side=>{
  const button=get('cadillac-three-'+side);
  button.onclick=()=>{
   const ride=current();if(!ride?.hydraulics||blocked())return;
   ride.hydraulics.toggleThreeWheel(side);refreshSelection();
  };
  return {side,button};
 });
 const sound=get('cadillac-pump-sound');
 sound.onclick=event=>{
  if(blocked()||!current()?.hydraulics)return;
  audio.setVehicleEffects(!audio.effectsEnabled,event);refreshSelection();
 };
 function refreshSelection(){
  const ride=current(),hydraulics=ride?.hydraulics;
  if(!hydraulics||panel.hidden)return;
  const lens=ride.springCamera;
  const action=lens==='front'?'Rear cam':lens==='rear'?'Exit cam':'Spring cam';
  if(springCam.textContent!==action){
   panel.classList.toggle('spring-view',!!lens);
   springCam.textContent=action;
   springCam.setAttribute('aria-label',lens==='front'?'Rear cam, inspect the rear springs':lens==='rear'?'Exit cam, return to driving view':'Spring cam, inspect the front springs');
  }
  const cm=Math.round(hydraulics.selectedHeight*100);
  const label=hydraulics.threeWheel?'3-wheel · '+hydraulics.threeWheel:(cm>0?'+':'')+cm+' cm';
  if(height.textContent!==label)height.textContent=label;
  const hint=hydraulics.feedback||(lens?'Hold Raise or Lower to watch the coils move.':hydraulics.threeWheel?'Level all wheels before hopping.':'Tap the same hop again just before landing.');
  if(status.textContent!==hint)status.textContent=hint;
  for(const {side,button} of threeWheel){
   const pressed=String(hydraulics.threeWheel===side);
   if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
  }
  const name=audio.effectsEnabled?'Sound on':'Sound off';
  if(sound.textContent!==name)sound.textContent=name;
  if(sound.getAttribute('aria-pressed')!==String(audio.effectsEnabled))sound.setAttribute('aria-pressed',String(audio.effectsEnabled));
  for(const {key,button} of targets){
   const pressed=String(!hydraulics.threeWheel&&key===hydraulics.group);
   if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
  }
 }
 function show(open:boolean){
  panel.hidden=!open;
  if(current()?.hydraulics&&current()?.riding)hop.setAttribute('aria-expanded',String(open));
  if(open)refreshSelection();
  if(!open){
   current()?.setSpringCamera();
   for(const [id,button] of captures){
    if(panel.contains(button)){held.release(id);release(id);}
   }
   held.release(-1);syncHeld();
  }
 }
 function togglePanel(){
  if(!current()?.hydraulics||blocked())return;
  status.textContent='';show(panel.hidden);
 }
 get('cadillac-hydraulic-close').onclick=()=>show(false);
 get('cadillac-level').onclick=()=>{
  if(blocked())return;
  current()?.hydraulics?.stance('cruise');refreshSelection();
 };
 for(const [id,front] of [['cadillac-front-hop',true],['cadillac-rear-hop',false]] as const){
  get(id).onclick=()=>{
   const ride=current();
   if(!ride?.hydraulics||blocked())return;
   ride.hydraulics.hop(front,ride.sim.pose.speed);refreshSelection();
  };
 }
 try{
  const saved=localStorage.getItem(preference);
  if(touchModes.some(value=>value===saved))stickMode.value=saved!;
 }catch{/* Use the default when storage is unavailable. */}
 stickMode.onchange=()=>{
  clear();try{localStorage.setItem(preference,stickMode.value);}catch{/* Keep the selection for this ride. */}
  refresh();
 };
 get('reset-mobile').addEventListener('click',()=>{
  stickMode.value='joystick';stickMode.dispatchEvent(new Event('change'));
 });
 const lightBar=document.createElement('div');
 lightBar.style.cssText='pointer-events:auto;display:flex;gap:3px;margin-top:4px;flex-wrap:wrap;max-width:min(65vw,420px)';
 get('ride-mode').parentElement!.append(lightBar);
 const switches=[['◀','BracketLeft','Left indicator'],['△','Backslash','Hazards'],['▶','BracketRight','Right indicator'],['Lights','KeyB','Police lights'],['Wail','KeyN','Wail siren'],['Yelp','KeyY','Yelp siren']].map(([name,key,title])=>{
  const b=document.createElement('button');b.textContent=name;b.title=title+' · '+key.replace('Key','')+' · Tap again to turn off';b.setAttribute('aria-label',title);
  b.style.cssText='min-width:38px;height:38px;border:1px solid #a4c2db55;border-radius:12px;background:#0b2031df;font-size:13px';
  b.onclick=()=>{if(!blocked())current()?.road?.action(key);b.blur()};lightBar.append(b);return b;
 });
 const horn=makeButton('Horn','Sound car horn');
 horn.title='Horn · H';horn.setAttribute('aria-keyshortcuts','H');
 horn.style.cssText=switches[0].style.cssText;
 horn.onclick=()=>{const car=current();if(car?.riding&&!blocked())audio.horn(!car.road);horn.blur();};
 lightBar.append(horn);
 function refresh(){
  const ride=current(),active=ride?.riding?ride:undefined;
  if(owner!==active){clear();show(false);seat='Driver';}
  owner=active;
  if(seats.hidden===!!active)seats.hidden=!active;
  if(active){
   const value=camera.inside()&&!active.trunkView&&!active.springCamera?seat:'';
   if(seats.value!==value)seats.value=value;
  }
  const display=active?'flex':'none';if(lightBar.style.display!==display)lightBar.style.display=display;
  for(let i=0;i<switches.length;i++){
   const hidden=!active?.road||(i>=3&&active.variant!=='patrol');
   if(switches[i].hidden!==hidden)switches[i].hidden=hidden;
  }
  if(active?.road){
   const lamps=active.road.lamps;
   switches.forEach((b,i)=>{const on=i>3?active.road!.siren===i-3:i===3?lamps.w>0:lamps.x===[1,2,-1][i];if(b.getAttribute('aria-pressed')===String(on))return;b.style.color=on?'#ffc060':'#fff';b.setAttribute('aria-pressed',String(on))});
  }
  const alternate=!!active&&stickMode.value!=='joystick';
  document.body.classList.toggle('cadillac-alternate-steering',alternate);
  if(touchDrive.hidden===alternate)touchDrive.hidden=!alternate;
  const hideWheel=stickMode.value!=='wheel',hideArrows=stickMode.value!=='buttons';
  if(wheel.hidden!==hideWheel)wheel.hidden=hideWheel;
  if(arrows.hidden!==hideArrows)arrows.hidden=hideArrows;
  const hasHydraulics=!!active?.hydraulics;
  if(hasHydraulics){
   if(hop.getAttribute('aria-controls')!==panel.id)hop.setAttribute('aria-controls',panel.id);
   const expanded=String(!panel.hidden);
   if(hop.getAttribute('aria-expanded')!==expanded)hop.setAttribute('aria-expanded',expanded);
   if(!panel.hidden)refreshSelection();
  }else{
   if(!panel.hidden)show(false);
   hop.removeAttribute('aria-controls');hop.removeAttribute('aria-expanded');
  }
 }
 return {clear,refresh,togglePanel,refreshSelection,cycleSeat,get seat(){return seat;},
  get steering(){return steering+Number(held.has('right'))-Number(held.has('left'));},
  get throttle(){return Number(held.has('accelerator'))-Number(held.has('reverse'));},
  get hydraulicDirection(){return Number(held.has('raise'))-Number(held.has('lower'));},
 };
}
