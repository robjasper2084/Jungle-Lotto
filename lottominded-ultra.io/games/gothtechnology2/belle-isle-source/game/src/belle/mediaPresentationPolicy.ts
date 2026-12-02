export type OutputMode='stereo'|'surround';
export const SPEAKER_CHANNELS=['Front left','Front right','Center','LFE','Rear left','Rear right','Side left','Side right'] as const;
export type AudioPoint={x:number;y:number;z:number};
export type ListenerPose=AudioPoint&{forward:AudioPoint;up:AudioPoint};
export function outputMode(value:unknown):OutputMode{return value==='surround'?'surround':'stereo';}
export function outputChannelCount(mode:OutputMode,maximum:number){return mode==='surround'&&Number.isFinite(maximum)&&maximum>=8?8:2;}
const speakers=[[-150,4],[-90,6],[-30,0],[0,2],[30,1],[90,7],[150,5],[210,4]] as const;
/** Horizontal equal-power interpolation. No automatic LFE feed. */
export function surroundWeights(listener:ListenerPose,source:AudioPoint){
 const out=new Array<number>(8).fill(0),dx=source.x-listener.x,dz=source.z-listener.z;
 const length=Math.hypot(listener.forward.x,listener.forward.z);
 if(![dx,dz,length].every(Number.isFinite)||Math.hypot(dx,dz)<1e-6||length<1e-6){out[2]=1;return out;}
 const fx=listener.forward.x/length,fz=listener.forward.z/length;
 let angle=Math.atan2(dx*-fz+dz*fx,dx*fx+dz*fz)*180/Math.PI;
 if(angle< -150)angle+=360;
 for(let i=1;i<speakers.length;i++){
  const [a,l]=speakers[i-1],[b,r]=speakers[i];
  if(angle<=b){const t=(angle-a)/(b-a)*Math.PI/2;out[l]=Math.cos(t);out[r]=Math.sin(t);break;}
 }
 return out;
}
export type CameraMode='follow'|'driver'|'orbit';
export const SCENIC_CAMERA_IDS=new Set(['4894381950','9146545','368854132','32613819','macarthur-overlook']);
export function cameraFov(value:unknown,fallback=60){return typeof value==='number'&&Number.isFinite(value)?Math.max(45,Math.min(100,value)):fallback;}
export function resolveCameraFov(base:number,override:number|undefined,portraitCockpit=false){return override===undefined?base:Math.max(portraitCockpit?base:45,cameraFov(override,base));}
export class CameraMotion {
 private phase=0;private blend=0;private lastSite='';private remaining=0;
 reset(){this.phase=0;this.blend=0;this.lastSite='';this.remaining=0;}
 sample(input:{mode:CameraMode;allowed:boolean;running:boolean;first:boolean;reduced:boolean;auto:boolean;dt:number;speed:number;site:string;distance:number}){
  if(!input.allowed||input.first||input.reduced){this.reset();return {yaw:0,pitch:undefined as number|undefined};}
  const dt=input.running&&Number.isFinite(input.dt)?Math.max(0,Math.min(.1,input.dt)):0;
  if(input.mode==='orbit'){
   this.remaining=0;this.phase=(this.phase+dt*.24)%(Math.PI*2);this.blend=1;
   return {yaw:this.phase,pitch:undefined as number|undefined};
  }
  this.phase=0;
  const near=input.auto&&SCENIC_CAMERA_IDS.has(input.site)&&input.distance<=22;
  if(!near||input.distance>35){this.lastSite='';this.remaining=0;}
  if(near&&input.site!==this.lastSite&&Math.abs(input.speed)<2.5&&input.running){this.lastSite=input.site;this.remaining=4;}
  if(Math.abs(input.speed)>=4||!input.auto)this.remaining=0;
  this.remaining=Math.max(0,this.remaining-dt);
  this.blend+=(Number(this.remaining>0)-this.blend)*(1-Math.exp(-dt*4));
  return {yaw:.85*this.blend,pitch:this.blend>.01?-.33*this.blend:undefined};
 }
}
