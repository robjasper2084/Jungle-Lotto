/** Automatic mode adapts after sustained foreground pressure, including very slow frames. */
export class FrameBudget {
 scale=1;private sum=0;private count=0;private slow=0;private severe=0;private critical=0;private good=0;private warmup=2;
 private readonly softwareRasterizer:boolean;
 constructor(softwareRasterizer=false){this.softwareRasterizer=softwareRasterizer;}
 reset(){this.scale=1;this.sum=this.count=this.slow=this.severe=this.critical=this.good=0;this.warmup=2;}
 sample(dt:number,cap:number,eligible:boolean){
  // Menus, background time and the first resumed frame interrupt both pressure
  // and recovery streaks. They must not join separate bursts into a downgrade.
  if(!eligible||!Number.isFinite(dt)||dt<=0){this.sum=this.count=this.slow=this.severe=this.critical=this.good=0;return false;}
  // Several consecutive second-long foreground frames need relief before
  // warmup plus two ordinary windows can finish. A normal frame breaks this
  // separate streak, so one or two loading hitches cannot trigger the fallback.
  this.critical=dt>=1?this.critical+1:0;
  if(this.critical>=3){
   // If the software renderer still needs seconds per foreground frame at
   // ordinary minimum resolution, halve the remaining pixel work in steps.
   const next=this.softwareRasterizer&&this.scale<=.65
    ?Math.max(.35,Math.round(this.scale*.72*100)/100):.65;
   const changed=this.scale!==next;this.scale=next;
   this.sum=this.count=this.slow=this.severe=this.critical=this.good=this.warmup=0;
   return changed;
  }
  // A severe foreground stall is pressure, not missing data. Bound its weight
  // so one load hitch cannot consume the warmup or several evidence windows.
  const contribution=Math.min(dt,.5);
  if(this.warmup>0){this.warmup=Math.max(0,this.warmup-Math.min(dt,1));return false;}
  this.sum+=contribution;this.count++;if(this.sum<1.5||this.count<3)return false;
  const average=this.sum/this.count,target=1/Math.max(30,cap);this.sum=this.count=0;
  if(average>target*1.28){this.slow++;this.good=0;this.severe=average>target*3+1e-6?this.severe+1:0;}else if(average<target*1.08){this.good++;this.slow=this.severe=0;}else{this.slow=this.severe=this.good=0;}
  const old=this.scale;
  // Two separate severe windows justify the lightest tier immediately. A
  // single hitch or ordinary missed-frame pressure still cannot take this path.
  if(this.slow>=2){this.scale=Math.min(old,this.severe>=2?.65:Math.max(.65,Math.round((this.scale-.1)*100)/100));this.slow=this.severe=0;}
  if(this.good>=8){this.scale=Math.min(1,Math.round((this.scale+.05)*100)/100);this.good=0;}
  return old!==this.scale;
 }
}
export function sceneFrameCap(cap:number,active:boolean,overlay:boolean,focused:boolean){return !focused?5:overlay?10:active?cap:30;}

/** Return the scheduled slot for this paint. Carry small RAF timing errors
 * forward so a late callback does not delay the following on-time frame. */
export function rideFrameSlot(now:number,lastSlot:number,cap:number):number|null{
 const period=1000/cap;
 const slots=Math.floor((now-lastSlot+.8)/period);
 if(slots<1)return null;
 // After a long gap start a fresh cadence. Never replay missed frames.
 return slots>2?now:lastSlot+slots*period;
}
