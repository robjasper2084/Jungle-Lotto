import type {Pad} from './coop/coop.ts';

export type SoloGamepadMode='play'|'menu'|'off';
export type SoloGamepadSnapshot={
 connected:boolean;armed:boolean;disconnected:boolean;
 steer:number;throttle:number;lookX:number;lookY:number;brake:number;
 held:number;pressed:number;released:number;
};
type PadSource=()=>ArrayLike<Pad|null>|undefined;
const browserPads:PadSource=()=>typeof navigator==='undefined'?undefined:navigator.getGamepads?.();

function axis(value:number,dead=.16){
 if(!Number.isFinite(value)||Math.abs(value)<=dead)return 0;
 return Math.sign(value)*(Math.min(1,Math.abs(value))-dead)/(1-dead);
}
function trigger(button:Pad['buttons'][number]|undefined){
 if(!button)return 0;
 if(button.value===0&&button.pressed)return 1;
 return axis(Math.max(0,button.value),.05);
}

/** Own one standard controller until it disconnects. The browser can return
 * fresh Gamepad objects on each poll, so track the slot and device ID. */
export class SoloGamepad{
 private readonly read:PadSource;
 private readonly view=typeof window==='undefined'?undefined:window;
 private readonly page=typeof document==='undefined'?undefined:document;
 private readonly frame:SoloGamepadSnapshot={
  connected:false,armed:false,disconnected:false,steer:0,throttle:0,lookX:0,lookY:0,brake:0,held:0,pressed:0,released:0
 };
 private mode:SoloGamepadMode='off';
 private index=-1;
 private id='';
 private focused=true;
 private disposed=false;
 private lost=false;
 private idle=0;
 constructor(source:PadSource=browserPads){
  this.read=source;
  this.focused=!this.page?.hidden&&(this.page?.hasFocus?.()??true);
  this.view?.addEventListener('blur',this.blur);
  this.view?.addEventListener('focus',this.focus);
  this.page?.addEventListener('visibilitychange',this.visibility);
  this.view?.addEventListener('gamepadconnected',this.wake);
  this.view?.addEventListener('gamepaddisconnected',this.disconnect);
 }
 private blur=()=>{this.focused=false;this.reset();};
 private focus=()=>{this.focused=!this.page?.hidden;this.reset();};
 private visibility=()=>{if(this.page?.hidden||this.page?.hasFocus?.()===false)this.blur();else this.focus();};
 private wake=()=>{this.idle=0;};
 private disconnect=(event:GamepadEvent)=>{
  // The same device can reconnect in the same slot between two samples.
  if(this.index>=0&&event.gamepad.index===this.index){this.reset();this.lost=true;}
 };
 private clearControls(){
  const f=this.frame;
  f.armed=false;
  f.steer=f.throttle=f.lookX=f.lookY=f.brake=f.held=f.pressed=f.released=0;
 }
 reset(){
  this.mode='off';this.index=-1;this.id='';this.idle=0;this.lost=false;
  this.frame.connected=this.frame.disconnected=false;this.clearControls();
 }
 /** Reuses the same snapshot. Button masks use 1 << standard button index.
  * A neutral sample arms the very next press, including in menus. */
 sample(mode:SoloGamepadMode):Readonly<SoloGamepadSnapshot>{
  const f=this.frame;
  if(this.disposed||!this.focused||mode==='off'){
   if(this.mode!=='off'||this.lost||f.disconnected)this.reset();
   return f;
  }
  if(this.lost){this.lost=false;f.disconnected=true;return f;}
  f.disconnected=false;
  if(this.mode!==mode){this.mode=mode;this.idle=0;this.clearControls();}
  if(this.idle>0){this.idle--;return f;}
  let pads:ReturnType<PadSource>;
  try{pads=this.read();}catch{/* Gamepad access can be blocked by browser policy. */}
  let pad:Pad|undefined;
  if(pads)for(let i=0;i<pads.length;i++){
   const p=pads[i];
   if(!p?.connected||p.mapping!=='standard'||!Number.isInteger(p.index)||p.index<0)continue;
   if(this.index<0||(p.index===this.index&&p.id===this.id)){pad=p;break;}
  }
  if(!pad){
   if(this.index>=0){this.reset();f.disconnected=true;}
   // Avoid a browser gamepad array on every empty frame. Hot-plug wakes us
   // immediately. Periodically retry for browsers that omit connection events.
   else if(this.read===browserPads)this.idle=29;
   return f;
  }
  this.index=pad.index;this.id=pad.id;f.connected=true;
  const {axes,buttons}=pad;
  const steer=axis(axes[0]),forward=axis(-axes[1]),lookX=axis(axes[2]),lookY=axis(axes[3]);
  const lt=trigger(buttons[6]),rt=trigger(buttons[7]);
  let held=0;
  for(let i=0;i<17&&i<buttons.length;i++){
   const button=buttons[i];
   if(button&&(button.pressed||(Number.isFinite(button.value)&&button.value>=.5)))held|=1<<i;
  }
  if(!f.armed){
   if(!held&&!steer&&!forward&&!lookX&&!lookY&&!lt&&!rt)f.armed=true;
   return f;
  }
  f.pressed=held&~f.held;f.released=f.held&~held;f.held=held;
  f.steer=steer;
  // In menus the left stick navigates and triggers never move the focus.
  // In play combine the strongest input per direction, preserving reverse.
  f.throttle=mode==='play'?Math.max(forward,rt)-Math.max(-forward,lt):forward;
  f.lookX=mode==='play'?lookX:0;
  f.lookY=mode==='play'?lookY:0;
  f.brake=mode==='play'?lt:0;
  return f;
 }
 dispose(){
  if(this.disposed)return;
  this.disposed=true;this.reset();
  this.view?.removeEventListener('blur',this.blur);
  this.view?.removeEventListener('focus',this.focus);
  this.page?.removeEventListener('visibilitychange',this.visibility);
  this.view?.removeEventListener('gamepadconnected',this.wake);
  this.view?.removeEventListener('gamepaddisconnected',this.disconnect);
 }
}
