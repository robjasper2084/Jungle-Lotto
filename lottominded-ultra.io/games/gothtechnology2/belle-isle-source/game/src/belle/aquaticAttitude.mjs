// Quaternion attitude, integrated local body rates and rotational inertia.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
const norm=q=>{const l=Math.hypot(...q);return l>1e-12?q.map(v=>v/l):[0,0,0,1];};
export const multiplyQ=(a,b)=>[
 a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
 a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
 a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
 a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const axisQ=(i,a)=>{const q=[0,0,0,Math.cos(a/2)];q[i]=Math.sin(a/2);return q;};
export const attitudeFromHeading=(heading,pitch=0,roll=0)=>norm(multiplyQ(multiplyQ(axisQ(1,heading),axisQ(0,-pitch)),axisQ(2,roll)));
export function rotateVector(q,v){
 const [x,y,z,w]=q,[a,b,c]=v,tx=2*(y*c-z*b),ty=2*(z*a-x*c),tz=2*(x*b-y*a);
 return [a+w*tx+y*tz-z*ty,b+w*ty+z*tx-x*tz,c+w*tz+x*ty-y*tx];
}
export function blendAttitude(a,b,t){
 let dot=a.reduce((s,v,i)=>s+v*b[i],0),end=b;
 if(dot<0){dot=-dot;end=b.map(v=>-v);}dot=clamp(dot,-1,1);t=clamp(t,0,1);
 if(dot>.9995)return norm(a.map((v,i)=>v+(end[i]-v)*t));
 const theta=Math.acos(dot),sin=Math.sin(theta),p=Math.sin((1-t)*theta)/sin,q=Math.sin(t*theta)/sin;
 return norm(a.map((v,i)=>p*v+q*end[i]));
}
export function attitudeTelemetry(q,previousHeading=0){
 const forward=rotateVector(q,[0,0,1]),up=rotateVector(q,[0,1,0]),right=rotateVector(q,[1,0,0]);
 const horizontal=Math.hypot(forward[0],forward[2]),heading=horizontal>.001?Math.atan2(forward[0],forward[2]):previousHeading;
 return {forward,up,right,heading,pitch:Math.atan2(forward[1],horizontal),roll:Math.atan2(right[1],up[1]),inverted:up[1]<0};
}
export function hullVerticalExtent(q){const y=Math.abs(rotateVector(q,[0,0,1])[1]);return Math.max(1.5,2.55*y+1.35*Math.sqrt(Math.max(0,1-y*y)));}
export class AquaticAttitude{
 constructor(){this.reset(0);}
 reset(heading,pitch=0,roll=0){this.q=attitudeFromHeading(heading,pitch,roll);this.rates=[0,0,0];this.delta=0;}
 step(dt,axes,air=false,raw=false){
  dt=clamp(dt,0,.05);const max=air?[4.2,3.7,5.4]:[2.8,2.5,4.0];
  const tau=air?(raw?.22:.34):(raw?.34:.49),a=-Math.expm1(-dt/tau),old=this.rates.slice();
  const target=axes.map((v,i)=>clamp(v,-1,1)*max[i]);
  this.rates=this.rates.map((v,i)=>v+(target[i]-v)*a);
  const d=target.map((v,i)=>v*dt+(old[i]-v)*tau*a),angle=Math.hypot(...d);this.delta=angle;
  if(angle>1e-12){const k=Math.sin(angle/2)/angle;this.q=norm(multiplyQ(this.q,[d[0]*k,d[1]*k,d[2]*k,Math.cos(angle/2)]));}
  return this.q;
 }
 level(heading){this.reset(heading);}
 settle(dt,heading,pitch=0,roll=0){
  const before=this.q;this.q=blendAttitude(this.q,attitudeFromHeading(heading,pitch,roll),-Math.expm1(-dt*6));
  this.rates=this.rates.map(v=>v*Math.exp(-dt*8));this.delta=2*Math.acos(clamp(Math.abs(before.reduce((s,v,i)=>s+v*this.q[i],0)),0,1));
 }
 snapshot(){return {q:this.q.slice(),rates:this.rates.slice(),delta:this.delta};}
 restore(s){this.q=s.q.slice();this.rates=s.rates.slice();this.delta=s.delta;}
}
export const aquaticCameraModes=['cockpit','chase','follow','periscope','orbit'];
export const aquaticCameraLabels={cockpit:'Cockpit',chase:'Chase',follow:'Deep follow',periscope:'Periscope',orbit:'Cinematic orbit'};
export function nextAquaticCamera(mode){return aquaticCameraModes[(aquaticCameraModes.indexOf(mode)+1)%aquaticCameraModes.length];}
export function availableAquaticCamera(mode,depth,alt){return mode==='periscope'&&(depth>1.35||alt>.05)?'chase':mode;}
