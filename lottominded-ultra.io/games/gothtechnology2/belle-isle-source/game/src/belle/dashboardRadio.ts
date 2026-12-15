import * as T from 'three';
import {CadillacSwitchBox} from './cadillacSwitches.ts';
import {DashboardReceiver,keys,transportKeys,radioKeyAt,dashboardSize} from './dashboardReceiver.ts';
import {stations} from './detroitRadio.ts';
import type {CadillacRide} from './cadillacRide.ts';
import type {RideRadio} from './rideRadio.ts';

const labels=['Volume down','Previous station','Play or pause','Next station','Volume up',
 ...stations.map(s=>s.call+' · '+s.frequency)];

// Keep the physical face installed. Reuse its live canvas in a nonmodal
// control panel, without a second texture, camera, or audio player.
export class DashboardRadio {
 private readonly canvas:HTMLCanvasElement;
 private readonly radio:RideRadio;
 private readonly camera:T.PerspectiveCamera;
 private readonly ray=new T.Raycaster();
 private readonly pointer=new T.Vector2();
 private readonly view=document.createElement('section');
 private readonly pad=document.createElement('div');
 private readonly status=document.createElement('output');
 private readonly buttons:HTMLButtonElement[]=[];
 private readonly events=new AbortController();
 private press?:PointerEvent;
 private keyDown=-1;
 private unit?:DashboardReceiver;
 private switches?:CadillacSwitchBox;
 private ride?:CadillacRide;
 private inside=false;
 private width=0;
 private height=0;
 private lastState='';
 get focused(){return !this.view.hidden;}

 constructor(canvas:HTMLCanvasElement,camera:T.PerspectiveCamera,radio:RideRadio){
  this.canvas=canvas;this.radio=radio;this.camera=camera;
  const {view,pad}=this,signal=this.events.signal;
  view.id='dashboard-radio';view.hidden=true;view.setAttribute('aria-label','Dashboard radio');
  pad.className='deck-keys';
  for(const [i,k] of keys.entries()){
   const button=document.createElement('button');
   button.type='button';button.setAttribute('aria-label',labels[i]);
   Object.assign(button.style,{left:k.x*100+'%',top:k.y*100+'%',width:k.w*100+'%',height:k.h*100+'%'});
   button.onclick=e=>{
    if(!this.focused||radio.libraryVisible)return;
    this.activate(i);
    // Leave Space on the brake after pointer input. Keyboard users
    // can keep tabbing through presets and activate with Space or Enter.
    if(e.detail)this.canvas.focus({preventScroll:true});
    else button.focus({preventScroll:true});
   };
   this.buttons.push(button);pad.append(button);
  }
  const bar=document.createElement('div');bar.className='deck-tools';
  const source=document.createElement('button'),back=document.createElement('button');
  source.type=back.type='button';source.textContent='Scanner & music';back.textContent='Close';back.setAttribute('aria-label','Close dashboard radio');
  back.setAttribute('aria-keyshortcuts','Escape');
  source.onclick=()=>radio.command('library');
  back.onclick=()=>this.close();
  bar.append(back,source);
  view.append(pad,this.status,bar);document.body.append(view);
  view.onclick=e=>e.stopPropagation();
  view.onpointerdown=e=>e.stopPropagation();
  // A second finger does not generate a compatibility click while the
  // first holds a pedal or joystick. Handle only that secondary tap.
  let secondary:{id:number;button:HTMLElement;x:number;y:number}|undefined;
  document.addEventListener('pointerdown',e=>{
   if(e.pointerType!=='touch'||e.isPrimary||!this.inside)return;
   const button=(e.target as Element).closest<HTMLElement>('#dashboard-radio button,#ride-radio.in-dash summary,#ride-radio.in-dash button');
   if(button)secondary={id:e.pointerId,button,x:e.clientX,y:e.clientY};
  },{capture:true,signal});
  document.addEventListener('pointerup',e=>{
   if(!secondary||secondary.id!==e.pointerId)return;
   const {button,x,y}=secondary;secondary=undefined;
   if(this.inside&&Math.hypot(e.clientX-x,e.clientY-y)<=10&&button.contains(document.elementFromPoint(e.clientX,e.clientY))){
    e.preventDefault();button.click();
   }
  },{capture:true,signal});
  document.addEventListener('pointercancel',e=>{if(secondary?.id===e.pointerId)secondary=undefined;},{capture:true,signal});
  window.addEventListener('keydown',e=>{
   if(!this.focused||e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.key==='Escape'){
    e.stopImmediatePropagation();e.preventDefault();
    if(radio.libraryVisible){radio.closeLibrary();source.focus();}else this.close();
   }
  },{capture:true,signal});
  let focusOnClick=false;
  const cancel=()=>{this.press=undefined;focusOnClick=false;};
  canvas.addEventListener('pointerdown',e=>{
   cancel();
   if(!this.inside||e.button!==0)return;
   const hit=this.hit(e);
   if(hit){this.press=e;this.keyDown=radioKeyAt(hit.x,hit.y);}
  },{signal});
  canvas.addEventListener('pointermove',e=>{
   if(this.press?.pointerId===e.pointerId&&Math.hypot(e.clientX-this.press.clientX,e.clientY-this.press.clientY)>7)cancel();
  },{signal});
  canvas.addEventListener('pointerup',e=>{
   const start=this.press;cancel();
   if(start?.pointerId!==e.pointerId||!this.inside||Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>7)return;
   const hit=this.hit(e);
   if(!hit)return;
   // A mouse can use the small switches in place while driving. Touch
   // always brings them within reach before any audio action.
   const index=radioKeyAt(hit.x,hit.y);
   if(e.pointerType==='mouse'&&index>=0&&this.keyDown===index)this.activate(index);
   else if(e.isPrimary)focusOnClick=true;
   else this.open();
  },{signal});
  // Wait for the completed click. Opening on pointerup lets the browser's
  // synthesized touch click land on a newly exposed preset.
  canvas.addEventListener('click',()=>{
   if(focusOnClick)this.open();
   cancel();
  },{signal});
  canvas.addEventListener('pointercancel',cancel,{signal});
  window.addEventListener('blur',cancel,{signal});
  window.addEventListener('pagehide',e=>{if(!e.persisted)this.dispose();},{signal});
 }
 private activate(index:number){
  if(index<transportKeys.length)this.radio.command(transportKeys[index]);
  else this.radio.tunePreset(index-transportKeys.length);
 }
 private hit(e:PointerEvent){
  if(!this.unit||this.focused||this.radio.libraryVisible)return;
  const r=this.canvas.getBoundingClientRect();
  this.pointer.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);
  this.ray.setFromCamera(this.pointer,this.camera);
  return this.ray.intersectObject(this.unit.mesh,false)[0]?.uv;
 }
 private open=()=>{
  if(!this.inside||!this.unit||this.focused)return;
  this.radio.closeLibrary();this.width=0;this.view.hidden=false;
  this.layout();
  document.body.classList.add('dashboard-tuning');
  if(document.activeElement?.matches('summary:focus-visible'))this.buttons[2].focus({preventScroll:true});
  else this.canvas.focus({preventScroll:true});
 };
 private close(){
  if(!this.focused)return;
  this.radio.closeLibrary();this.view.hidden=true;
  document.body.classList.remove('dashboard-tuning');
  if(this.view.contains(document.activeElement))this.canvas.focus({preventScroll:true});
 }
 sync(ride:CadillacRide|undefined,inside:boolean){
  if(this.ride!==ride){
   this.switches?.dispose();this.switches=undefined;
   this.close();this.unit?.dispose();this.unit=undefined;this.ride=ride;
   this.pad.querySelector('canvas')?.remove();
   this.width=0;this.lastState='';
  }
  const visible=!!ride?.riding&&inside&&!ride.exiting&&!ride.trunkView;
  if(visible&&!this.unit){
   this.unit=new DashboardReceiver(!!ride.road);
   this.unit.face.setAttribute('aria-hidden','true');
   this.pad.prepend(this.unit.face);
   ride.dashboardMount.add(this.unit.mesh);
   if(ride.switchHydraulics)this.switches=new CadillacSwitchBox(this.canvas,this.camera,ride.dashboardMount,
    ride.switchHydraulics,!!ride.hydraulics,this.view);
  }
  if(this.unit)this.unit.mesh.visible=visible;
  if(!visible){this.close();this.press=undefined;}
  this.switches?.sync(visible,this.focused,this.radio.libraryVisible);
  this.inside=visible;
  this.radio.setDashboard(visible?this.open:undefined);
 }
 update(now:number){
  if(!this.inside||!this.unit)return;
  const radio=this.radio;
  this.unit.update(radio,now);
  this.switches?.update();
  if(!this.focused)return;
  this.layout();
  const state=radio.trackName+' · '+radio.signal+' · Volume '+Math.round(radio.volumeLevel*100)+'%';
  if(state===this.lastState)return;
  this.status.value=this.lastState=state;
  this.buttons[2].setAttribute('aria-pressed',String(radio.playing));
  for(let i=0;i<stations.length;i++)this.buttons[i+5].setAttribute('aria-pressed',String(stations[i].call===radio.broadcast?.station.call));
 }
 private layout(){
  const w=window.innerWidth,h=window.innerHeight;
  if(w===this.width&&h===this.height)return;
  this.width=w;this.height=h;
  const size=dashboardSize(w,h);
  this.pad.style.width=size.width+'px';this.pad.style.height=size.height+'px';
  this.view.classList.toggle('short',size.short);
  this.view.classList.toggle('narrow',size.narrow);
 }
 dispose(){
  this.events.abort();this.close();this.radio.setDashboard();this.unit?.dispose();this.switches?.dispose();this.view.remove();
 }
}
