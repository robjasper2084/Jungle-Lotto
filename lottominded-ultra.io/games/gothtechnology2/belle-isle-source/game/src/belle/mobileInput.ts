/** Pointer ownership is independent for steering, looking and held buttons. */
// Leave a narrow outer rim inert on larger buttons. Small targets keep their
// full hit area, and a held action stays owned even after the thumb slides out.
export function insideAction(x:number,y:number,width:number,height:number){
 const inset=Math.max(0,Math.min(3,(Math.min(width,height)-44)/2));
 return x>=inset&&x<=width-inset&&y>=inset&&y<=height-inset;
}

export class PointerTrack {
 id:number|null=null;x=0;y=0;
 begin(id:number,x:number,y:number){if(this.id!==null)return false;this.id=id;this.x=x;this.y=y;return true;}
 delta(id:number,x:number,y:number){if(this.id!==id)return null;const d={x:x-this.x,y:y-this.y};this.x=x;this.y=y;return d;}
 end(id:number){if(this.id!==id)return false;this.id=null;return true;}
 clear(){this.id=null;}
}
export function stickAxes(x:number,y:number,radius=45,response:'progressive'|'linear'='progressive'){
 if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(radius)||radius<=0)return {steer:0,throttle:0};
 const d=Math.hypot(x,y),dead=radius*.10;
 if(d<=dead)return {steer:0,throttle:0};
 // Remap continuously from the deadzone; small movements must not be amplified.
 // Hover applies its own cubic response in physics, so it uses the linear option.
 const amount=Math.min(1,(d-dead)/(radius-dead));
 const strength=response==='linear'?amount:amount*(.8+.2*amount);
 return {steer:x/d*strength,throttle:-y/d*strength};
}
export function brakeThrottle(speed:number){return Math.abs(speed)<.12?0:-Math.sign(speed);}
export class HeldControls {
 private owners=new Map<number,string>();
 press(id:number,action:string){if(this.owners.has(id))return false;this.owners.set(id,action);return true;}
 release(id:number){return this.owners.delete(id);}
 has(action:string){return [...this.owners.values()].includes(action);}
 clear(){this.owners.clear();}
}
