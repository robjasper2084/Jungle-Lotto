import * as T from 'three';
import {fastback,fastbackDetails} from './mustangPatrol.mjs';

const black=0x121922,trim=0x28303a,white=0xf9fbff,chrome=0xc1ced4;
const sides=[-1,1],mix=T.MathUtils.lerp,clamp=T.MathUtils.clamp;
const steps=n=>Array.from({length:n+1},(_,i)=>i/n);

// Driver-controlled gasoline GT. The longer door, arched roof and hood use
// the fastback dimensions. The police fleet owns the shared rig and lights.
export function gasMustangBody(b,uv,{windows,privacy,lamps,doorSkin,doorGlass,reverse,mirrorLed}){
 const {grid,box,rail}=b;
 const {length:L,width:W,height:H,radius:R,axles,base,front,back,roofFront,roofBack,jamb,hinge,mirror:mirrorZ}=fastback;
 const split=f=>mix(jamb,-.548,f);
 const haunch=z=>Math.exp(-Math.pow((z+1.36)/.46,2));
 const width=z=>W-.038+.061*haunch(z)+.026*Math.exp(-Math.pow((z-1.4)/.44,2))-.127*(z/L)**10;
 const belt=z=>base-.012*z+.052*haunch(z)-.143*Math.max(0,z/L)**5-.052*Math.max(0,-z/L)**8;
 const panel=(z,y)=>width(z)-.06*Math.pow((y-.62)/.55,2)+.014*Math.cos((y-.76)*10);
 const arch=R+.039;
 const zs=[-L,L,back,front,0,...steps(32).map(t=>L*(t*2-1))];
 for(const z of axles){
  zs.push(z-arch-.02,z+arch+.02);
  for(const t of steps(18))zs.push(z+arch*Math.cos(Math.PI*t));
 }
 zs.push(jamb,hinge);
 const slices=[...new Set(zs)].sort((a,b)=>a-b);
 for(const s of sides){
  const moving=s===1;
  const skin=(draw,range)=>draw.grid(range,[0,.07,.22,.52,.81,.92,1],(z,t)=>{
   const dz=Math.min(...axles.map(a=>Math.abs(z-a)));
   const bottom=dz<=arch+1e-6?R+Math.sqrt(Math.max(0,arch*arch-dz*dz)):.195;
   const y=mix(bottom,belt(z),t);
   return [s*panel(z,y),y,z,...uv(clamp(512-509*s*z/L,3,1021),(s<0?256:0)+clamp((1.2-y)*212,2,253))];
  },0xffffff);
  if(moving){
   skin(b,slices.filter(z=>z<=jamb));
   skin(doorSkin,slices.filter(z=>z>=jamb&&z<=hinge));
   skin(b,slices.filter(z=>z>=hinge));
   for(const z of [jamb,hinge]){
    doorSkin.grid([0,1],steps(9),(u,t)=>{
     const y=mix(.24,belt(z),t);
     return [mix(.822,panel(z,y),u),y,z];
    },trim);
    rail([[.839,.235,z],[.839,belt(z),z]],.024,black);
   }
   doorSkin.box(.872,.269,(hinge+jamb)/2,.105,.058,hinge-jamb-.004,trim);
  }else skin(b,slices);
  for(const z of axles){
   // Rolled fender edge and dark wheel well behind the tire.
   const arc=steps(24);
   grid(arc,[0,1],(t,f)=>{
    const a=t*Math.PI,r=arch+.026*f,y=R+Math.sin(a)*r,d=z+Math.cos(a)*r;
    return [s*(panel(d,y)+.008),y,d];
   },trim);
   grid(arc,[0,1],(t,f)=>{
    const a=t*Math.PI,y=R+Math.sin(a)*arch,d=z+Math.cos(a)*arch;
    return [s*(panel(d,y)-.32*f),y,d];
   },black);
   grid(arc,[0,1],(t,f)=>[s*(W-.29),R+arch*f*Math.sin(t*Math.PI),z+arch*f*Math.cos(t*Math.PI)],0x07090c);
  }
  box(s*(W-.07),.222,0,.089,.065,1.923,black);
  box(s*(W-.051),.183,0,.094,.036,1.979,trim);
 }
 box(0,.35,0,1.39,.30,4.42,black);
 const cross=steps(16).map(t=>2*t-1);
 const deck=(t,z)=>{
  const scoop=z>front?.047*Math.sin(Math.PI*(z-front)/(L-front))*(1-T.MathUtils.smoothstep(Math.abs(t),.28,.62)):0;
  return [t*panel(z,belt(z)),belt(z)+.062*(1-t*t)+scoop,z];
 };
 grid(cross,slices.filter(z=>z>=front),deck,black);
 grid(cross,slices.filter(z=>z<=back),deck,black);
 grid(steps(24),steps(20),(u,v)=>{
  const p=deck((u-.5)*1.47,mix(front+.055,L-.07,v));p[1]+=.006;
  return [...p,...uv(3+u*499,523+v*236)];
 },0xffffff);
 for(const d of sides){
  grid(cross,[0,.12,.55,1],(t,f)=>{
   const z=d*L,y=mix(.205,belt(z),f);
   return [t*panel(z,y),y+.062*(1-t*t)*f,z];
  },black);
  grid(cross,[[.195,.001],[.226,.028],[.323,.042],[.372,.012]],(t,[y,offset])=>
   [t*(panel(d*L,y)+.011),y,d*(L+offset*(1-t*t))],black);
 }
 // Curved side glass and raked windscreens share their perimeter with the
 // roof and belt. Individual pillar edges follow the window angle.
 function windowPoint(t,z,f){
  const top=mix(roofBack,roofFront,(z-back)/(front-back));
  const edge=deck(t,z);
  const y=H-.055*t*t-.054*Math.pow((top-(roofFront+roofBack)/2)/((roofFront-roofBack)/2),4);
  return [mix(edge[0],t*(W-.212),f)+.035*t*Math.sin(f*Math.PI),
   mix(edge[1],y,f),mix(z,top,f)];
 }
 const rows=steps(6);
 for(const z of [front,back]){
  const pane=z===front?windows:privacy;
  pane.grid(cross,rows,(t,f)=>windowPoint(t,z,f),0xffffff);
  for(const f of [.017,.97])rail(cross.map(t=>windowPoint(t,z,f)),.023,black);
  for(const t of sides)rail(rows.map(f=>windowPoint(t,z,f)),.032,black);
  if(z===front){
   for(const s of sides){
    rail(steps(7).map(t=>windowPoint(.41*s-.31+.68*t,z,.071+.04*t)),.009,black);
    rail([windowPoint(.41*s+.37,z,.019),windowPoint(.41*s,z,.09)],.009,black);
   }
  }else{
   for(let i=1;i<9;i++)rail(cross.map(t=>windowPoint(t*.93,z,.08+i*.094)),.0019,trim);
  }
 }
 grid(cross,steps(12),(t,f)=>windowPoint(t,mix(back,front,f),1),black);
 for(const s of sides){
  const win=(z,f,extra=0)=>{
   const p=windowPoint(s,z,f);p[0]+=s*extra;return p;
  };
  const guide=(z,f,dx=0)=>{
   const min=mix(back,roofBack,f),max=mix(front,roofFront,f);
   return win(mix(back,front,(z-min)/(max-min)),f,dx);
  };
  privacy.grid(steps(10),rows,(t,f)=>guide(mix(mix(back,roofBack,f),split(f),t),f),0xffffff);
  if(s===1){
   const edge=f=>mix(hinge,roofFront-.068,f);
   doorGlass.grid(steps(10),rows,(t,f)=>guide(mix(split(f),edge(f),t),f),white);
   for(const fn of [split,edge])doorSkin.rail(rows.map(f=>guide(fn(f),f,.006)),.016,black);
   for(const f of [.03,.963]){
    rail(steps(9).map(t=>guide(mix(mix(back,roofBack,f),split(f),t),f,.008)),.019,black);
    doorSkin.rail(steps(8).map(t=>guide(mix(split(f),edge(f),t),f,.008)),.019,black);
   }
  }else windows.grid(steps(10),rows,(t,f)=>guide(mix(split(f),mix(front,roofFront,f),t),f),0xffffff);
  const pillar=(a,b,topA,topB,color)=>grid([0,1],rows,(t,f)=>{
   const u=mix(mix(a,b,t),mix(topA,topB,t),f);
   const depth=mix(back,roofBack,f),end=mix(front,roofFront,f);
   return win(mix(back,front,clamp((u-depth)/(end-depth),0,1)),f,.012);
  },color);
  pillar(jamb-.057,jamb-.013,-.596,-.548,black);
  rail(rows.map(f=>win(mix(back,front,(split(f)-mix(back,roofBack,f))/mix(front-back,roofFront-roofBack,f)),f,-.026)),.044,black);
  pillar(front-.095,front,roofFront-.069,roofFront,black);
  pillar(back,-1.166,roofBack,-.672,black);
  if(s!==1)for(const f of [.03,.963])rail(steps(14).map(t=>win(mix(back,front,t),f,.008)),.019,black);
  const handle=-.33,y=belt(handle)-.085;
  if(s===1)b.route(doorSkin);
  box(s*panel(handle,y),y,handle,.055,.042,.20,black);
  box(s*(W+.014),base+.067,mirrorZ-.011,.185,.067,.095,black);
  grid(steps(12),steps(6),(a,t)=>{
   const r=Math.sin(t*Math.PI);
   return [s*(W+.102+.14*Math.cos(a*2*Math.PI)*r),base+.112+.079*Math.cos(t*Math.PI),mirrorZ+.096*Math.sin(a*2*Math.PI)*r];
  },black);
  grid(steps(12),[0,1],(a,t)=>[s*(W+.103+.112*t*Math.cos(a*2*Math.PI)),base+.119+.06*t*Math.sin(a*2*Math.PI),mirrorZ-.069],chrome);
  b.route();
 }
 fastbackDetails(b,lamps,reverse,mirrorLed,deck,panel,uv);
 return b.finish();
}
