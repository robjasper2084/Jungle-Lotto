/** Quest Touch / xr-standard controls. Every interruption requires neutral input
 * before re-arming, so a held trigger cannot activate a menu or restart a ride. */
export type VRSource={handedness:string;gamepad?:{mapping:string;axes:readonly number[];buttons:readonly {pressed:boolean;value:number}[]}|null};
export interface XRControlPreferences {
 handedness:'left'|'right';
 turn:'snap'|'smooth';
 snapDegrees:15|30|45;
 sensitivity:number;
 walkScale:number;
}
export const DEFAULT_XR_CONTROL_PREFERENCES:Readonly<XRControlPreferences>=Object.freeze({handedness:'right',turn:'snap',snapDegrees:30,sensitivity:1,walkScale:1});
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const sensitivityScale=(value:number)=>Number.isFinite(value)?clamp(value,.5,1.5):1;
export function normalizeXRControlPreferences(preferences:XRControlPreferences=DEFAULT_XR_CONTROL_PREFERENCES):XRControlPreferences {
 const {handedness,turn,snapDegrees,sensitivity,walkScale}=preferences;
 return {
  handedness:handedness==='left'?'left':'right',
  turn:turn==='smooth'?'smooth':'snap',
  snapDegrees:snapDegrees===15||snapDegrees===45?snapDegrees:30,
  sensitivity:sensitivityScale(sensitivity),
  walkScale:Number.isFinite(walkScale)?clamp(walkScale,.5,1.25):1,
 };
}
const samePreferences=(a:XRControlPreferences,b:XRControlPreferences)=>a.handedness===b.handedness&&a.turn===b.turn&&a.snapDegrees===b.snapDegrees&&a.sensitivity===b.sensitivity&&a.walkScale===b.walkScale;
export const neutralVR=()=>({ready:false,throttle:0,steer:0,brake:false,mount:false,hop:false,hopHeld:false,recover:false,menu:false,select:false,step:0,page:0,snap:0,recenter:false});
const axis=(n=0)=>Number.isFinite(n)&&Math.abs(n)>.18?Math.sign(n)*Math.min(1,(Math.abs(n)-.18)/.82):0;
export class BelleVRInput {
 private armed=false;
 private previous=new Map<string,boolean[]>();
 private heldTurn=false;private heldStep=false;private heldPage=false;
 private preferences:Readonly<XRControlPreferences>=DEFAULT_XR_CONTROL_PREFERENCES;
 reset(){this.armed=false;this.previous.clear();this.heldTurn=this.heldStep=this.heldPage=false;}
 sample(sources:readonly VRSource[],menuOpen=false,preferences:XRControlPreferences=DEFAULT_XR_CONTROL_PREFERENCES,dt=0){
  if(!samePreferences(preferences,this.preferences)){
   const next=normalizeXRControlPreferences(preferences),current=this.preferences;
   if(!samePreferences(next,current)){
    this.preferences=next;this.reset();
   }
  }
  const out=neutralVR(),pads=sources.filter(s=>s.gamepad?.mapping==='xr-standard'&&['left','right'].includes(s.handedness));
  const left=pads.find(s=>s.handedness==='left')?.gamepad,right=pads.find(s=>s.handedness==='right')?.gamepad;
  if(!left||!right){this.reset();return out;}
  if(!this.armed){
   if(pads.some(s=>s.gamepad!.buttons.some(b=>b.pressed||b.value>.2)||s.gamepad!.axes.some(a=>Math.abs(a)>.18)))return out;
   this.armed=true;
  }
  out.ready=true;
  const {handedness,turn,snapDegrees,sensitivity}=this.preferences;
  const turnPad=handedness==='left'?left:right,movePad=handedness==='left'?right:left;
  const moveHand=handedness==='left'?'right':'left';
  const pressed=(p:NonNullable<VRSource['gamepad']>,i:number)=>!!p.buttons[i]?.pressed;
  const edge=(hand:string,p:NonNullable<VRSource['gamepad']>,i:number)=>pressed(p,i)&&!this.previous.get(hand)?.[i];
  const steer=axis(movePad.axes[2]),move=axis(movePad.axes[3]),turnAxis=axis(turnPad.axes[2]);
  out.menu=edge(moveHand,movePad,5);out.recenter=edge(handedness,turnPad,3);
  if(menuOpen){
   out.select=edge(handedness,turnPad,0)||edge(handedness,turnPad,4);
   if(Math.abs(move)<.25)this.heldStep=false;
   if(Math.abs(move)>.6&&!this.heldStep){out.step=Math.sign(move);this.heldStep=true;}
   if(Math.abs(turnAxis)<.25)this.heldPage=false;
   if(Math.abs(turnAxis)>.6&&!this.heldPage){out.page=Math.sign(turnAxis);this.heldPage=true;}
  }else{
   out.throttle=-move;out.steer=clamp(steer*sensitivity,-1,1);out.brake=pressed(movePad,0);
   out.mount=edge(handedness,turnPad,4);out.hop=edge(handedness,turnPad,5);out.hopHeld=pressed(turnPad,5);out.recover=edge(moveHand,movePad,4);
   if(turn==='smooth'){
    // 90 degrees per second at default sensitivity. Limit motion after a stalled frame.
    if(Number.isFinite(dt)&&dt>0)out.snap=turnAxis*sensitivity*Math.PI/2*Math.min(dt,.05);
   }else{
    if(Math.abs(turnAxis)<.25)this.heldTurn=false;
    if(Math.abs(turnAxis)>.6&&!this.heldTurn){out.snap=Math.sign(turnAxis)*Math.PI/(180/snapDegrees);this.heldTurn=true;}
   }
  }
  for(const s of pads)this.previous.set(s.handedness,s.gamepad!.buttons.map(b=>b.pressed));
  return out;
 }
}

/** Braking must oppose the wheel's current motion, including reverse. */
export function comfortThrottle(demand:number,speed:number,brake:boolean,comfort:boolean){
 if(brake)return Math.abs(speed)<.08?0:-Math.sign(speed);
 if(comfort&&Math.abs(speed)>6)return -Math.sign(speed)*Math.min(.6,(Math.abs(speed)-6)*.6);
 return demand;
}
