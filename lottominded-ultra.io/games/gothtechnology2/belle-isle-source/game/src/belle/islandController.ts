import {SoloGamepad,type SoloGamepadSnapshot} from './soloGamepad.ts';
import {GamepadMenu} from './gamepadMenu.ts';

export type RidePad={
 throttle:number;steer:number;lift:number;boost:boolean;primary:boolean;
};
export type ControllerAction='pause'|'menu'|'guide'|'view'|'center'|'recover'|'mount'|'primary'|'advancedView';
type Hooks={action:(action:ControllerAction)=>void;look:(yaw:number,pitch:number)=>void};
const south=1,east=2,west=4,north=8,lb=16,rb=32,select=256,start=512,leftClick=1024,rightClick=2048,up=4096,down=8192;
const clamp=(v:number)=>Math.max(-1,Math.min(1,v));

/** A separate input source. Never writes to the keyboard set, touch state or
 * trusted input recorder. No work is scheduled outside the game loop. */
export class IslandController{
 private readonly menu=new GamepadMenu();
 private readonly state:RidePad={throttle:0,steer:0,lift:0,boost:false,primary:false};
 private hooks:Hooks;
 private reader:SoloGamepad;
 private used=false;
 private live=false;
 private navigating=false;
 private hint?:HTMLElement;
 constructor(hooks:Hooks,reader=new SoloGamepad()){this.hooks=hooks;this.reader=reader;}
 private status(value:boolean){
  if(value===this.live)return;
  this.live=value;
  if(typeof document==='undefined')return;
  if(!this.hint){
   const menu=document.getElementById('ride-menu');
   if(!menu)return;
   this.hint=document.createElement('p');this.hint.className='gamepad-hint';
   this.hint.setAttribute('role','status');
   this.hint.textContent='Controller connected · D-pad to move · A / ✕ to choose · B / ○ to go back';
   menu.querySelector('nav')?.before(this.hint);
  }
  this.hint.hidden=!value;
 }
 private exitMenu(){
  if(this.navigating){this.menu.reset();this.navigating=false;}
 }
 clear(){this.reader.reset();this.exitMenu();this.used=false;}
 dispose(){this.clear();this.reader.dispose();this.hint?.remove();}
 suspend(){this.reader.sample('off');this.exitMenu();this.used=false;}
 navigate(now:number,dialog:boolean,paused:boolean){
  const pad=this.reader.sample('menu');
  this.used=false;this.status(pad.connected);
  if(!pad.connected||!pad.armed){this.exitMenu();return;}
  if(!dialog&&paused){
   this.exitMenu();
   if(pad.pressed&(start|south|east))this.hooks.action('pause');
   else if(pad.pressed&select)this.hooks.action('menu');
   return;
  }
  const root=dialog?(document.activeElement?.closest<HTMLDialogElement>('dialog[open]')??
   Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1)):document.getElementById('welcome');
  if(!root||root.hidden){this.exitMenu();return;}
  this.navigating=true;
  this.menu.update(pad,now,root,()=>{
   if(!(root instanceof HTMLDialogElement)||!root.open)return;
   const close=root.querySelector<HTMLButtonElement>('button[data-close],button.close');
   if(close&&!close.disabled)close.click();
   else if(typeof root.requestClose==='function')root.requestClose();
  });
 }
 drive(dt:number):RidePad|undefined{
  this.exitMenu();
  const pad=this.reader.sample('play');
  if(!pad.connected&&!this.live)return;
  this.status(pad.connected);
  if(pad.disconnected&&this.used){this.used=false;this.hooks.action('pause');return;}
  if(!pad.armed||!pad.connected)return;
  if(pad.pressed||pad.steer||pad.throttle||pad.lookX||pad.lookY||pad.brake)this.used=true;
  const action=pressedAction(pad);
  if(action)this.hooks.action(action);
  if(action==='pause'||action==='menu'||action==='guide'||action==='mount'||action==='recover')return;
  const step=Math.min(.05,Math.max(0,dt));
  if(pad.lookX||pad.lookY)this.hooks.look(-pad.lookX*step*2.6,pad.lookY*step*1.7);
  const f=this.state;
  f.steer=clamp(pad.steer);f.throttle=clamp(pad.throttle);
  f.lift=Number(!!(pad.held&rb))-Number(!!(pad.held&lb));
  f.boost=!!(pad.held&leftClick);f.primary=!!(pad.held&south);
  return f;
 }
}

function pressedAction(pad:Readonly<SoloGamepadSnapshot>):ControllerAction|undefined{
 const p=pad.pressed;
 if(p&start)return 'pause';
 if(p&select)return 'menu';
 if(p&up)return 'guide';
 if(p&west)return 'recover';
 if(p&east)return 'mount';
 if(p&north)return 'view';
 if(p&rightClick)return 'center';
 if(p&down)return 'advancedView';
 if(p&south)return 'primary';
}
