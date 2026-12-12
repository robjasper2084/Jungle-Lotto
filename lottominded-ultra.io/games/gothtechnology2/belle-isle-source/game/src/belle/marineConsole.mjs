import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const mint='#66ffda',ice='#e6f8ff',gold='#ffbd60',muted='#8eb4c4';
const pct=v=>Math.round(Math.min(1,Math.max(0,v))*100);
export function sonarSection(volume,p,count=36){
 const x=Math.sin(p.heading),z=Math.cos(p.heading),bed=[];
 for(let i=0;i<count;i++){
  const d=24*i/(count-1),b=volume.bedAt(p.x+x*d,p.z+z*d);
  bed.push(Number.isFinite(b)&&b>=0?b:null);
 }
 return bed;
}
export function panelCommand(u,v){
 if(v>.32)return 'library';
 return ['previous','toggle','next','library'][Math.max(0,Math.min(3,Math.floor(u*4)))];
}

// The Z's fittings move with the hull. The silver boat's existing dash
// is a camera-local interior, so its instruments share that reference frame.
export function marineConsole(camera,chassis,dialog,red,volume){
 const group=new T.Group(),ray=new T.Raycaster(),pointer=new T.Vector2();
 group.name='Marine electronics';group.visible=false;
 if(red){
  chassis.add(group);group.position.set(0,.30,.03);
  group.rotation.set(-Math.atan2(1.07,8.37),Math.PI,0,'YXZ');
 }else camera.add(group);
 const shell=new T.MeshStandardMaterial({color:0x182730,metalness:.32,roughness:.57});
 const alloy=new T.MeshStandardMaterial({color:0x72838a,metalness:.64,roughness:.37});
 const bezel=new RoundedBoxGeometry(.585,.251,.047,2,.017);
 const rim=new RoundedBoxGeometry(.598,.265,.045,2,.02);
 const face=new T.PlaneGeometry(.546,.216);
 function panel(side){
  const frame=new T.Group();group.add(frame);
  frame.rotation.set(-.12,-side*.11,0,'YXZ');
  const housing=new T.Mesh(bezel,shell),trim=new T.Mesh(rim,alloy);
  trim.position.z=-.009;frame.add(housing,trim);
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=252;
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
  const mat=new T.MeshBasicMaterial({map,toneMapped:false});
  mat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=0.0;');};
  const screen=new T.Mesh(face,mat);screen.position.z=.024;frame.add(screen);
  const c=canvas.getContext('2d');
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  function label(text,x,y,size,color=ice,align='left'){
   c.textAlign=align;c.font='bold '+size+'px Consolas,monospace';c.fillStyle=color;c.fillText(text,x,y);
  }
  function start(title,status){
   rect(0,0,640,252,'#04151f');rect(0,0,640,42,red?'#103644':'#112f4e');
   label(title,15,30,24,mint);label(status,624,30,24,ice,'right');
   for(const x of [5,635])for(const y of [5,247])rect(x-2,y-2,4,4,muted);
  }
  return {frame,screen,c,map,rect,label,start,dispose(){map.dispose();mat.dispose();}};
 }
 const nav=panel(-1),com=panel(1);
 let next=0,range=12;
 function drawNav(s,p){
  const {start,rect,c,label}=nav;
  const bed=sonarSection(volume,p);
  const heading=(Math.round(180-p.heading*180/Math.PI)%360+360)%360;
  start('ECHO  /  '+range+' M  [N]',String(heading).padStart(3,'0')+'°   '+(Math.abs(s.speed)*1.94384).toFixed(1)+' KN');
  c.save();c.beginPath();c.rect(12,48,390,187);c.clip();
  for(let i=0;i<=5;i++)rect(12,48+i*36,390,2,'#204355');
  for(let i=0;i<7;i++)rect(12+i*64,48,2,182,'#204355');
  for(let i=0;i<bed.length;i++){
   if(bed[i]===null)continue;
   const y=48+180*bed[i]/range,x=12+i*11;
   rect(x,y,11,186,'#184e53');rect(x,y+6,11,10,'#26ab9c');rect(x,y,11,6,gold);
  }
  const depth=48+p.depth/range*180;
  for(let i=0;i<15;i++)rect(12+i*26,depth,15,3,ice);
  rect(12,depth-3,20,8,ice);c.restore();
  label('0',15,76,21);label('24 m ahead',391,220,22,ice,'right');
  label('DEPTH',422,76,22,muted);label(p.depth.toFixed(1)+' m',422,120,45);
  label('CLEARANCE',422,163,22,muted);
  const gap=bed[0]===null?null:Math.max(0,bed[0]-p.depth);
  label(gap===null?'—':gap.toFixed(1)+' m',422,210,41,gap!==null&&gap<1?gold:mint);
  nav.map.needsUpdate=true;
 }
 function drawCom(s){
  const {start,rect,label}=com,radio=dialog.vehicleRadio;
  const info=radio?.snapshot(),station=radio?.broadcast;
  start(red?'Z 21   /   AUDIO':'EXPLORER   /   AUDIO',station?.state??(info?.playing?'PLAYING':'READY'));
  label((info?.title||'DETROIT').slice(0,18),16,103,34);
  label('VOL  '+pct(info?.volume??0),16,149,24,mint);
  for(let i=0;i<16;i++)rect(141+i*12,132,8,17,i<16*(info?.volume??0)?mint:'#244a54');
  for(const [i,item] of [['BATT',s.battery],['O₂',s.oxygen],['HULL',s.hullIntegrity]].entries()){
   const y=70+36*i,val=pct(item[1]);label(item[0],398,y,22,muted);
   rect(465,y-15,88,13,'#214554');rect(465,y-15,.88*val,13,val<25?gold:mint);
   label(val+'%',625,y,22,ice,'right');
  }
  ['PREV',info?.playing?'PAUSE':'PLAY','NEXT','TUNE'].forEach((t,i)=>{
   rect(6+i*159,177,151,66,i===1?'#1a605d':'#163343');label(t,81+i*159,219,27,i===1?mint:ice,'center');
  });
  com.map.needsUpdate=true;
 }
 function cycleRange(){range=range===12?24:range===24?6:12;next=0;}
 function press(e){
  if(!group.visible||e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  pointer.set((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height);
  ray.setFromCamera(pointer,camera);
  const hit=ray.intersectObjects([nav.screen,com.screen],false)[0];if(!hit)return;
  if(hit.object===nav.screen)cycleRange();
  else dialog.vehicleRadio?.command(panelCommand(hit.uv.x,hit.uv.y));
  next=0;
 }
 dialog.addEventListener('click',press);
 return {
  cycleRange,
  update(visible,s,p,reduced){
   group.visible=visible;if(!visible)return;
   const narrow=camera.aspect<1.28;
   const d=red?.34:.52,scale=narrow?Math.min(.78,camera.aspect*.97):red?.92:1;
   for(let sign=-1;sign<=1;sign+=2){
    const node=sign<0?nav.frame:com.frame;
    node.scale.setScalar(scale*d);
    node.position.set(sign*d*(narrow?.36*scale:.646),-d*(narrow?(red?-.055:.124):red?.1:.14),-d);
   }
   const now=performance.now();if(now<next)return;
   next=now+(reduced?240:120);drawNav(s,p);drawCom(s);
  },
  dispose(){
   dialog.removeEventListener('click',press);group.removeFromParent();nav.dispose();com.dispose();
   for(const resource of [bezel,rim,face,shell,alloy])resource.dispose();
  }
 };
}
