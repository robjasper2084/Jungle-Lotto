import {environmentQuality,type EnvironmentQuality} from './environmentDetail.ts';

export type GraphicsQuality=EnvironmentQuality|'ultra';

/** Smooth mode keeps inexpensive grounded contact shadows, but avoids an
 * additional world-sized dynamic shadow-map render on software/low-end GPUs.
 * High and Automatic retain the original dynamic-lighting policy. */
export function dynamicShadowsEnabled(quality:GraphicsQuality):boolean{
 return quality!=='smooth';
}

/** Resolution can adapt without rebuilding unchanged detail pools. The dead
 * band keeps a recovering device from switching detail at every scale step. */
export class WorldQuality {
 requested:GraphicsQuality='automatic';
 get ultraActive(){return this.requested==='ultra'&&!this.softwareRasterizer;}
 effective:EnvironmentQuality='automatic';
 scale=1;
 private tabletFlight=false;
 private applied:EnvironmentQuality|undefined;
 private appliedUltra:boolean|undefined;
 private mappedLayout:boolean|undefined;
 private ratio=0;
 private nativeLimit:number|undefined;
 private nativeAppleTablet=false;
 private detail:(quality:EnvironmentQuality,mappedLayout:boolean,ultra:boolean)=>void;
 private pixels:(ratio:number)=>void;
 private deviceRatio:()=>number;
 private softwareRasterizer:boolean;
 private ultraPixelLimit:number;
 constructor(detail:(quality:EnvironmentQuality,mappedLayout:boolean,ultra:boolean)=>void,pixels:(ratio:number)=>void,deviceRatio=()=>devicePixelRatio,softwareRasterizer=false,ultraPixelLimit=2){
  this.detail=detail;this.pixels=pixels;this.deviceRatio=deviceRatio;this.softwareRasterizer=softwareRasterizer;this.ultraPixelLimit=Number.isFinite(ultraPixelLimit)?Math.max(1.25,Math.min(2,ultraPixelLimit)):1.5;
 }
 setQuality(value:string){
  this.requested=value==='ultra'?'ultra':environmentQuality(value);this.effective=this.requested==='ultra'?'high':this.requested;this.scale=1;this.apply();
 }
 /** Refresh DPR even for a fixed quality tier, without resetting adaptive detail. */
 setDisplayScale(mode:'preset'|'native',limit:number,appleTablet=false){
  this.nativeLimit=mode==='native'&&Number.isFinite(limit)&&limit>0?limit:undefined;
  this.nativeAppleTablet=appleTablet&&this.nativeLimit!==undefined;
  if(this.applied!==undefined)this.apply();
 }
 setTabletFlightView(active:boolean){
  if(this.tabletFlight===active)return;
  this.tabletFlight=active;
  this.apply();
 }
 setBudget(value:number){
  if(this.requested!=='automatic'||!Number.isFinite(value))return;
  this.scale=Math.max(.25,Math.min(1,value));
  if(this.effective==='smooth'){
   if(this.scale>=.85)this.effective='automatic';
  }else if(this.scale<=.75)this.effective='smooth';
  this.apply();
 }
 private apply(){
  const device=this.deviceRatio(),dpr=Number.isFinite(device)&&device>0?device:1;
  // Software WebGL has a smaller internal framebuffer budget; keep all High
  // scene materials and lighting. Tablet flight views use a bounded
  // framebuffer because the raised camera exposes much more of the world.
  const highPixelLimit=this.softwareRasterizer?.7:this.tabletFlight?.72:1.5;
  const ultra=this.ultraActive;
  const preset=ultra&&!this.tabletFlight?Math.min(Math.max(dpr,1.25),this.ultraPixelLimit):this.requested==='high'||this.requested==='ultra'?Math.min(dpr,highPixelLimit):this.requested==='smooth'?1:Math.min(dpr,this.softwareRasterizer?.85:1.25)*this.scale;
  // Native targets one output pixel per device pixel. Keep adaptive pressure,
  // software limits and tablet flight protection, including on preset changes.
  // The touch preset is 1.5x even on a 2x iPad. An explicit Native
  // selection on fixed High/Ultra still obeys the hardware and 4K limit.
  const nativeCap=this.nativeAppleTablet&&(this.requested==='high'||ultra)?2:this.ultraPixelLimit;
  const ratio=this.nativeLimit===undefined?preset:this.softwareRasterizer
   ?Math.min(dpr,preset,this.nativeLimit)
   :Math.min(dpr,this.nativeLimit,this.tabletFlight?.72:nativeCap)*this.scale;
  if(ratio!==this.ratio){this.ratio=ratio;this.pixels(ratio);}
  // Three includes the shadow layout in every lit material's program key.
  // Automatic can suspend shadow draws without relinking the entire view.
  const mappedLayout=dynamicShadowsEnabled(this.requested);
  if(this.effective!==this.applied||mappedLayout!==this.mappedLayout||ultra!==this.appliedUltra){
   this.applied=this.effective;this.mappedLayout=mappedLayout;this.appliedUltra=ultra;
   this.detail(this.effective,mappedLayout,ultra);
  }
 }
}
