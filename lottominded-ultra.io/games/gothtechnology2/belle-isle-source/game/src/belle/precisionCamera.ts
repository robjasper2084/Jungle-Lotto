// Camera-only motion input. No movement, aiming assist, or simulation state.
export const cameraViews=['fpp','chase','shoulder-right','shoulder-left','low','wide','elevated'] as const;
export type CameraView=typeof cameraViews[number];
export type ThirdView=Exclude<CameraView,'fpp'>;
export const cameraViewLabels:Record<CameraView,string>={fpp:'FPP',chase:'TPP', 'shoulder-right':'Right shoulder','shoulder-left':'Left shoulder',low:'Low profile',wide:'Wide',elevated:'Elevated'};
export function nextCameraView(current:CameraView,expanded:boolean):CameraView{
 const views:readonly CameraView[]=expanded?cameraViews:['fpp','chase'];
 return views[(views.indexOf(current)+1)%views.length]!;
}
type Framing=Readonly<{distanceScale:number;heightDelta:number;side:number;fovDelta:number}>;
const chase:Framing={distanceScale:1,heightDelta:0,side:0,fovDelta:0};
const views:Record<ThirdView,Framing>={
 chase,
 'shoulder-right':{distanceScale:.74,heightDelta:-.15,side:.72,fovDelta:0},
 'shoulder-left':{distanceScale:.74,heightDelta:-.15,side:-.72,fovDelta:0},
 low:{distanceScale:.9,heightDelta:-1,side:0,fovDelta:4},
 wide:{distanceScale:1.42,heightDelta:1.1,side:0,fovDelta:12},
 elevated:{distanceScale:1.55,heightDelta:4,side:0,fovDelta:8}
};
export function cameraFraming(view:ThirdView,mode:'ground'|'car'|'boat'|'flight'='ground'):Framing{
 if(view==='chase')return chase;
 const v=views[view];
 const scale=mode==='ground'?1:mode==='car'?1.6:mode==='boat'?1.8:1.4;
 return {distanceScale:v.distanceScale,heightDelta:v.heightDelta*scale,side:v.side*scale,fovDelta:v.fovDelta};
}
export type Stabilization='off'|'standard'|'high'|'extra-high';
export type GyroSettings={x:number;y:number;stabilization:Stabilization;invertX:boolean;invertY:boolean};
export const defaultGyroSettings:Readonly<GyroSettings>={x:100,y:100,stabilization:'standard',invertX:false,invertY:false};
const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,x));
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
export function readGyroSettings(value:unknown):GyroSettings{
 const o=(value&&typeof value==='object'?value:{}) as Partial<GyroSettings>;
 return {x:finite(o.x)?clamp(o.x,25,400):100,y:finite(o.y)?clamp(o.y,25,400):100,
 stabilization:o.stabilization==='off'||o.stabilization==='high'||o.stabilization==='extra-high'?o.stabilization:'standard',invertX:o.invertX===true,invertY:o.invertY===true};
}
export type GyroSample={beta:number|null;gamma:number|null;timestamp:number;screenAngle:number};
export type GyroDelta={yaw:number;pitch:number};
const zero:Readonly<GyroDelta>={yaw:0,pitch:0};
export class GyroIntegrator{
 private timestamp:number|null=null;
 private angle:number|null=null;
 private x=0;private y=0;
 reset(){this.timestamp=null;this.angle=null;this.x=this.y=0;}
 sample(s:GyroSample,settings:GyroSettings):Readonly<GyroDelta>{
  if(!finite(s.beta)||!finite(s.gamma)||!finite(s.timestamp)||!finite(s.screenAngle)){this.reset();return zero;}
  const angle=((s.screenAngle%360)+360)%360,previous=this.timestamp;
  if(previous===null||angle!==this.angle||s.timestamp<=previous||s.timestamp-previous>150){
   this.reset();this.timestamp=s.timestamp;this.angle=angle;return zero;
  }
  const dt=(s.timestamp-previous)/1000;this.timestamp=s.timestamp;
  // Rotation-rate beta/gamma are degrees/sec around the device X/Y axes.
  // Remap into the current screen axes, never use absolute compass heading.
  const a=angle*Math.PI/180,c=Math.cos(a),sn=Math.sin(a);
  const horizontal=clamp(-s.beta*sn+s.gamma*c,-720,720),vertical=clamp(s.beta*c+s.gamma*sn,-720,720);
  const level=settings.stabilization;
  const threshold=level==='extra-high'?.9:level==='high'?.5:level==='standard'?.2:0;
  const filter=(raw:number,last:number)=>{
   if(Math.abs(raw)<=threshold)return 0;
   const v=Math.sign(raw)*(Math.abs(raw)-threshold);
   if(level==='off')return v;
   const slow=level==='extra-high'?.078:level==='high'?.04:.018;
   // Fast intentional turns get a much shorter time constant than micro-motion.
   const tau=slow+(0.009-slow)*clamp(Math.abs(v)/150,0,1);
   return last+(v-last)*(1-Math.exp(-dt/tau));
  };
  this.x=filter(horizontal,this.x);this.y=filter(vertical,this.y);
  const k=Math.PI/180*dt;
  return {yaw:this.x*k*settings.x/100*(settings.invertX?-1:1),pitch:this.y*k*settings.y/100*(settings.invertY?-1:1)};
 }
}
