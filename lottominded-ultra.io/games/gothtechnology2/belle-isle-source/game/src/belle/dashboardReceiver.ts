import * as T from 'three';
import {stations, type Broadcast, type Signal} from './detroitRadio.ts';

export interface ReceiverState {
 readonly broadcast:Broadcast|null;
 readonly signal:Signal;
 readonly trackName:string;
 readonly playing:boolean;
 readonly levels:Uint8Array;
 readonly volumeLevel:number;
}

// Fractions of the front plate, measured from its top left. Use the same
// cutouts for the raised keys, paint, and accessible touch targets.
export const transportKeys=['quieter','previous','toggle','next','louder'] as const;
export const keys=[...transportKeys,...stations.map(s=>s.call)].map((name,i)=>({
 name,x:.015+(i%5)*.194,y:i<5?.505:.744,w:.194,h:.239
}));
export function radioKeyAt(u:number,v:number){
 const y=1-v;
 return keys.findIndex(k=>u>=k.x&&u<k.x+k.w&&y>=k.y&&y<k.y+k.h);
}

// Leave room for the windshield above and the driving controls on each
// side. At phone sizes keep each of the ten keys at least 44px high.
export function dashboardSize(width:number,height:number){
 const narrow=width<660;
 const short=narrow||height<=560;
 const available=narrow?width-80:width-370;
 const keyHeight=Math.ceil(44/keys[0].h);
 const h=short?keyHeight:Math.max(keyHeight,Math.min(234,height*.31,available*.61));
 return {width:Math.min(available,Math.round(h*1.69)),height:h,short,narrow};
}
export const receiverFit={
 chrysler:{width:.202,height:.136,y:.742,z:.552,depth:.006},
 cadillac:{width:.239,height:.124,y:.843,z:.724,depth:.06}
};
type Fit=typeof receiverFit.chrysler;
const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Detroit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

// Build one mesh including the lip and all ten keycaps. The UVs follow
// the face, so the chrome and legends remain aligned from a side seat.
export function receiverGeometry(fit:Fit){
 const vertices:number[]=[],uv:number[]=[],indices:number[]=[];
 function ring(x:number,y:number,w:number,h:number,z:number){
  const start=vertices.length/3;
  for(const [u,v] of [[x,y],[x,y+h],[x+w,y+h],[x+w,y]]){
   vertices.push((u-.5)*fit.width,(.5-v)*fit.height,z);uv.push(u,1-v);
  }
  return start;
 }
 function edge(a:number,b:number){
  for(let i=0;i<4;i++){
   const j=(i+1)%4;indices.push(a+i,a+j,b+i,b+i,a+j,b+j);
  }
 }
 function cap(i:number){indices.push(i,i+1,i+2,i,i+2,i+3);}
 const back=ring(0,0,1,1,-fit.depth),rim=ring(0,0,1,1,-.002),face=ring(.007,.01,.986,.98,0);
 edge(back,rim);edge(rim,face);cap(face);
 for(const k of keys){
  const a=ring(k.x+.003,k.y+.006,k.w-.006,k.h-.012,0);
  const b=ring(k.x+.011,k.y+.02,k.w-.022,k.h-.04,.002);
  edge(a,b);cap(b);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
 return g;
}

export class DashboardReceiver {
 readonly mesh:T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
 readonly fit:Fit;
 private readonly c:CanvasRenderingContext2D;
 get face(){return this.c.canvas;}
 private readonly map:T.CanvasTexture;
 private lastBroadcast?:Broadcast|null;
 private lastName='';
 private lastSignal?:Signal;
 private lastVolume=-1;
 private lastMinute=-1;
 private lastPlaying=false;
 private meter=0;
 private next=0;
 private readonly classic:boolean;

 constructor(chrysler:boolean){
  this.classic=!chrysler;this.fit=chrysler?receiverFit.chrysler:receiverFit.cadillac;
  const face=document.createElement('canvas');face.width=800;face.height=chrysler?536:416;
  this.c=face.getContext('2d',{alpha:false})!;
  const map=this.map=new T.CanvasTexture(face);
  map.colorSpace=T.SRGBColorSpace;map.minFilter=T.LinearFilter;map.generateMipmaps=false;
  const material=new T.MeshBasicMaterial({map,toneMapped:false});
  this.mesh=new T.Mesh(receiverGeometry(this.fit),material);
  this.mesh.name=chrysler?'300C center display':'Fleetwood receiver';
  this.mesh.rotation.y=Math.PI;this.mesh.position.set(0,this.fit.y,this.fit.z);
 }
 update(r:ReceiverState,now:number){
  const minute=Math.floor(Date.now()/60000),st=r.broadcast?.station;
  const volume=Math.round(r.volumeLevel*100);
  if(r.broadcast!==this.lastBroadcast||r.trackName!==this.lastName||r.signal!==this.lastSignal||
    volume!==this.lastVolume||r.playing!==this.lastPlaying||minute!==this.lastMinute){
   this.lastBroadcast=r.broadcast;this.lastName=r.trackName;this.lastSignal=r.signal;
   this.lastVolume=volume;this.lastPlaying=r.playing;this.lastMinute=minute;
   this.paint(r,st?.call??'AUX',st?.frequency??'Music',volume,clock.format(new Date(minute*60000)));
   this.meter=-1;
  }else if(now<this.next)return;
  this.next=now+100;
  // Seven four-bit peaks fit in a single integer. Silence and reduced
  // motion never produce redundant texture uploads.
  let peaks=0;
  for(const level of r.levels)peaks=(peaks<<4)|(level>>4);
  if(peaks===this.meter)return;
  this.meter=peaks;
  const c=this.c,h=c.canvas.height,base=Math.round(h*.316);
  c.fillStyle=this.classic?'#191509':'#061b30';c.fillRect(602,Math.round(h*.157),156,Math.round(h*.166));
  for(let i=0;i<7;i++){
   const count=r.levels[i]>>4;
   for(let j=0;j<8;j++){
    c.fillStyle=j*2<count?this.ink:this.classic?'#3c2e19':'#123552';
    c.fillRect(611+i*20,Math.round(base-(j+1)*h*.018),14,Math.round(h*.012));
   }
  }
  this.map.needsUpdate=true;
 }
 private get ink(){return this.classic?'#ffc56d':'#78ddff';}
 private paint(r:ReceiverState,call:string,frequency:string,volume:number,time:string){
  const c=this.c,h=c.canvas.height,classic=this.classic,ink=this.ink;
  const gradient=(y:number,height:number,...colors:string[])=>{
   const g=c.createLinearGradient(0,y,0,y+height);
   colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
  };
  const box=(x:number,y:number,w:number,b:number,radius:number,paint:string|CanvasGradient)=>{
   c.fillStyle=paint;c.beginPath();c.roundRect(x,y,w,b,radius);c.fill();
  };
  const label=(s:string,x:number,y:number,size:number,color:string,align:CanvasTextAlign='center',font='Arial',max=760)=>{
   c.textAlign=align;c.textBaseline='middle';c.font='bold '+size+'px '+font;c.fillStyle=color;c.fillText(s,x,y,max);
  };
  c.fillStyle='#101217';c.fillRect(0,0,800,h);
  box(3,3,794,h-6,10,gradient(0,h,'#e0e6e7','#60646a','#171a1e','#83878a'));
  box(8,8,784,h-16,7,'#090c0f');
  const screen=classic?gradient(9,h*.48,'#392b1f','#17130d','#271d10'):gradient(9,h*.48,'#16426b','#071f3b','#071528');
  box(15,15,770,h*.49-15,6,screen);
  const lit=r.signal==='Live'||r.signal==='Playing',error=r.signal==='Signal lost'||r.signal==='File unavailable';
  const tint=error?'#ff917a':lit?'#89f8c6':ink;
  label(classic?'C A D I L L A C':'C H R Y S L E R',40,h*.093,21,ink,'left');
  label(r.signal.toUpperCase(),400,h*.093,23,tint);
  label(time,756,h*.093,24,ink,'right','Consolas, monospace');
  c.fillStyle=ink+'66';c.fillRect(39,Math.round(.137*h),720,2);
  label(call,36,h*.25,81,classic?'#ffe1a1':'#f2fbff','left','Arial',248);
  label(frequency,305,h*.26,49,ink,'left','Arial',270);
  const broadcast=r.broadcast;
  const desc=broadcast?(broadcast.identity===broadcast.station.id?broadcast.station.name:broadcast.identity):r.trackName;
  let short=desc.slice(0,45);
  c.font='bold 29px Arial';
  while(short.length>1&&c.measureText(short).width>480)short=short.slice(0,-1);
  label(short+(short===desc?'':'…'),40,h*.405,29,classic?'#ffeac9':'#d6efff','left');
  label('VOL',547,h*.405,20,ink,'left');
  for(let j=0;j<15;j++){
   c.fillStyle=j<Math.round(volume*.15)?ink:ink+'35';
   c.fillRect(611+j*9,h*.386,6,h*.036);
  }
  label(''+volume,772,h*.403,19,ink,'right','Consolas, monospace');
  for(const [i,k] of keys.entries()){
   const x=k.x*800,y=k.y*h,w=k.w*800,b=k.h*h,cx=x+w/2,cy=y+b/2;
   const selected=i>=5&&k.name===call;
   const edge=classic?['#e6e2cf','#757572','#353335','#aaa79b']:['#759bb5','#425671','#161e2d','#3b5369'];
   box(x+2,y+2,w-4,b-4,7,gradient(y,b,...edge));
   const colors=selected?(classic?['#ffda8e','#e3973b']:['#9fe8ff','#52b8ed']):
    classic?['#4d4946','#292829','#161618']:['#23496b','#102e4c','#0a1c34'];
   box(x+7,y+6,w-14,b-13,5,gradient(y,b,...colors));
   const fg=selected?'#081727':classic?'#ffebcb':'#e6f5ff';
   if(i>=5){
    label(k.name,cx,cy-1,35,fg);
   }else if(i===0||i===4){
    label(i===0?'−':'+',cx,cy-8,54,ink);
    label('VOL',cx,cy+23,18,fg);
   }else{
    c.save();c.translate(cx,cy);c.fillStyle=i===2?ink:fg;
    if(i===2&&r.playing){
     c.fillRect(-18,-21,12,42);c.fillRect(6,-21,12,42);
    }else{
     if(i===1)c.scale(-1,1);
     c.beginPath();c.moveTo(-15,-21);c.lineTo(17,0);c.lineTo(-15,21);c.closePath();c.fill();
     if(i!==2)c.fillRect(17,-20,6,40);
    }
    c.restore();
   }
  }
 }
 dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.map.dispose();}
}
