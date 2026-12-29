import {impact,friction} from './waveContact.mjs';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// The same external swell as the dive lab shader. Exclude the craft's own wake.
export const labHeight=(x,z,t)=>.075*Math.sin(.8*x+.32*z-1.21*t)+.042*Math.sin(-.56*x+1.25*z-1.6*t);
const L=1.92,B=.48,M=900;
const rays=[[L,0,.27],[-L,0,.27],[0,0,.10],[0,B,.18],[0,-B,.18]];
export class SurfaceFloat{
 constructor(){this.reset()}
 reset(){this.y=this.pitch=this.roll=this.v=this.p=this.r=this.slam=0;this.prev=[];this.last=null}
 step(p,speed,seconds,time,height=labHeight){
  const fade=clamp(p.depth/1.2,0,1),weight=1-fade*fade*(3-2*fade);
  if(!weight){this.reset();return {heave:0,pitch:0,roll:0,velocity:0,speed,slamLevel:0,dragScale:1,weight}}
  const duration=clamp(seconds,0,.1),n=Math.ceil(duration*90),dt=duration/n;
  if(this.last&&(time<this.last.time||time-this.last.time>.3||Math.hypot(this.last.x-p.x,this.last.z-p.z)>2))this.reset();
  const prev=this.last||p;
  let resistance=1;
  for(let k=1;k<=n;k++){
   const f=k/n,x=prev.x+f*(p.x-prev.x),z=prev.z+f*(p.z-prev.z),h=p.heading,s=Math.sin(h),c=Math.cos(h);
   const heights=rays.map(([a,b])=>height(x+a*s+b*c,z+a*c-b*s,time-duration+dt*k));
   if(!this.prev.length)this.y=heights[2];
   let sum=0,pitch=0,roll=0,forward=0,wet=0,slam=0,compression=0;
   for(let i=0;i<5;i++){
    const [a,b,share]=rays[i],old=this.prev[i],H=heights[i],m=share*M;
    const gx=a?(H-heights[2])/a:(heights[0]-heights[1])/(2*L);
    const gz=b?(H-heights[2])/b:(heights[3]-heights[4])/(2*B);
    const d=H+.17-this.y-a*this.pitch-b*this.roll;
    const v=(old?(H-old.H)/dt:0)-this.v-a*this.p-b*this.r;
    const q=impact(d,v,gx,gz,9.81*m/.17,m*9.2,m,dt,old);
    this.prev[i]={...q,H};sum+=q.load;pitch+=q.load*a;roll+=q.load*b;
    forward+=q.forward;compression+=share*Math.max(d,0);wet+=share*q.patch;slam+=q.impulse;
   }
   this.v+=dt*(sum/M-9.81);this.y+=dt*this.v;
   this.p+=dt*(pitch/(M*L*L*.57)-1.7*this.p);this.pitch+=dt*this.p;
   this.r+=dt*(roll/(M*B*B*.74)-2*this.r);this.roll+=dt*this.r;
   resistance=friction(compression,wet);
   this.slam=Math.max(this.slam*Math.exp(-4*dt),Math.min(1,slam/80));
   if(Math.abs(speed)>.02){
    const extra=(resistance-1)*(184+88*Math.abs(speed))*speed;
    const penalty=.24*slam*Math.sign(speed);
    const change=weight*(dt*(forward-extra)-penalty)/M;
    speed+=clamp(change,-Math.abs(speed),Math.abs(speed));
   }
  }
  this.last={x:p.x,z:p.z,time};
  return {heave:weight*clamp(this.y,-.23,.23),pitch:weight*clamp(this.pitch,-.096,.096),
   roll:weight*clamp(this.roll,-.13,.13),velocity:weight*this.v,speed,weight,slamLevel:weight*this.slam,dragScale:1+weight*(resistance-1)};
 }
}
export function surfaced(s,sim,dt,time,height){
 if(s.alt>0){
  sim.float?.reset();s.heave=s.alt;s.verticalSpeed=-s.up;
  s.slamLevel=0;s.dragScale=0;return s;
 }
 const f=(sim.float??=new SurfaceFloat()).step(s.pose,s.speed,dt,time,height);
 if(!s.emergency&&!s.collision&&!s.docked){
  const limit=Math.max(4,sim.surfaceSpeedLimit||4);
  sim.speed=s.speed=clamp(f.speed,-limit,limit);
 }
 s.heave=f.heave;s.verticalSpeed-=f.velocity;
 s.pitch=clamp(s.pitch+f.pitch,-1.3,1.3);
 // Keep the dynamic bank from the carving controller; the wave solver adds
 // its small roll perturbation rather than flattening it to seven degrees.
 s.roll=clamp((s.roll||0)+f.roll,-.52,.52);
 s.slamLevel=f.slamLevel;s.dragScale=f.dragScale;
 return s;
}
