import * as T from 'three';
import {anchor,shadowFor} from './carShade.mjs';
import {armSiren,sirenSound,sirenMuted} from './patrolAudio.mjs';
import {styles} from './carNames.mjs';
const cache={},pending={};
const bytes=async a=>new Response(new Blob([Uint8Array.from(atob(a),v=>v.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
const type=k=>k==='patrol'?k:'chrysler';
export function loadCar(id){
 const k=type(id);
 if(k==='patrol')throw Error('Unsupported car');
 return pending[k]??=fetch(import.meta.env.VITE_REEL_BASE+'chrysler.json').then(r=>{if(!r.ok)throw Error('Car unavailable');return r.json()}).then(async data=>{
  const atlas=data.atlas?await new T.TextureLoader().loadAsync('data:image/jpeg;base64,'+data.atlas):null;
  if(atlas)atlas.colorSpace=T.SRGBColorSpace;
  const g=await Promise.all(data.levels.map(async ([p,i])=>{
   const geom=new T.BufferGeometry(),a=new T.InterleavedBuffer(new Float32Array(await bytes(p)),9);
   for(const [n,w,j]of [['position',3,0],['normal',3,3],['role',1,6],['uv',2,7]])geom.setAttribute(n,new T.InterleavedBufferAttribute(a,w,j));
   geom.setIndex(new T.BufferAttribute(new Uint32Array(await bytes(i)),1));return geom
  }));
  return cache[k]={g,atlas}
 }).catch(e=>{delete pending[k];throw e})
}
const vertex=`
attribute float role;
varying float part;
varying vec3 localP;
varying vec2 mapping;
uniform vec4 axle,motion;
vec3 rollWheel(vec3 v,bool point){
 if(role!=7.&&role!=8.&&!(axle.w>0. && role==0.&&abs(position.x)>.918&&abs(position.x)<.939&&position.y<.66))return v;
 bool front=position.z>0.;
 vec3 hub=vec3(.788*sign(position.x),axle.x,front?axle.y:axle.z);
 if(point)v-=hub;
 float a=motion.x;
 v.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*v.yz;
 a=front?motion.y:0.;
 v.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*v.xz;
 return point?v+hub:v;
}
`;
const fragment=`
varying float part;
varying vec3 localP;
varying vec2 mapping;
uniform vec4 lamps,motion,axle;
uniform vec3 paint,trim;
uniform sampler2D sheet;
uniform float splitDoor,openDoor,parked;
`;
const coat=`
int k=int(part+0.5);
vec3 p=localP;
bool panel=p.x>.55&&p.z>-.25&&p.z<.97&&p.y>.30&&p.y<1.48&&k!=7&&k!=8;
if(openDoor>.001&&(panel!=(splitDoor>.5)))discard;
vec3 ink=vec3(.013,.016,.021);
vec3 light=vec3(0.);
if(k==1)ink=paint;
if(k==2)ink=vec3(.026,.048,.067);
if(k==3||k==8)ink=trim;
if(k==9){
 vec2 st=mapping;
 if(st.y<0.)st.y+=.333333;
 if(p.z< -2.02){
   st=vec2(.75-.26*p.x,.351+clamp((p.y-.4)*.47,0.,.295));
   if(abs(p.x)<.186&&p.y>.515&&p.y<.675)st=vec2(.75-1.29*p.x,.012+1.90*(p.y-.515));
 }
 if(abs(p.x)>.65&&p.y<1.115&&abs(p.z)<2.03){
   st.x=(p.x<0.?1.:0.)*.5+(.46-p.z/4.71)*.5;
   st.y=.667+.332*clamp((p.y-.18)/1.77,0.,1.);
 }
 ink=texture2D(sheet,st).rgb;
 if(p.z>1.06&&abs(p.x)<.68){
   ink=vec3(.92);
   if(p.y>.78&&p.z>1.15&&p.z<1.88&&abs(p.x)<.54)ink=texture2D(sheet,vec2(.25+p.x*.448,.346+(1.88-p.z)*.427)).rgb;
 }
}
if(k==12)ink=vec3(.84);
if(k==4){
 ink=vec3(.32,.009,.006);
 light=vec3(1.,.014,.009)*(.15+.29*motion.w+1.9*lamps.y);
 if(lamps.z>.5 && p.y>.69&&p.y<.79) light=vec3(1.5);
}
if(k==5)light=vec3(.78,.92,1.)*(.73+motion.w);
if(k==6)ink=vec3(.36,.092,.001);
if((k==6||(k==4&&p.y>.87)||(k==5&&abs(p.x)>.76))&&(lamps.x*p.x>0.||lamps.x>1.5)&&motion.z<.50)light=vec3(2.2,.53,.003);
if(k==10||k==11){
 ink=k==10?vec3(.45,.004,.004):vec3(.008,.043,.42);
 if(lamps.w>.5&&(lamps.w>1.5||(motion.z<.50)==(k==10)))light=ink*7.;
}
diffuseColor.rgb=ink;
totalEmissiveRadiance+=light*(1.-parked);
`;
function shell(uniforms,door){
 const m=new T.MeshStandardMaterial({side:T.DoubleSide});
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,uniforms,{splitDoor:{value:+door}});
  s.vertexShader=vertex+s.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=rollWheel(objectNormal,false);').replace('#include <begin_vertex>','part=role;mapping=uv;localP=position;vec3 transformed=rollWheel(position,true);');
  s.fragmentShader=fragment+s.fragmentShader.replace('#include <color_fragment>',coat).replace('#include <roughnessmap_fragment>','float roughnessFactor=k==0||k==7?.79:k==2?.12:.25;').replace('#include <metalnessmap_fragment>','float metalnessFactor=k==3||k==8?.57:k==1?.27:.08;')
 };
 return m
}
function cockpit(id){
 const root=new T.Group(),wheel=new T.Group(),mats=new Set(),geo=new Set();
 const mat=(color,metalness=.05)=>new T.MeshStandardMaterial({color,metalness,roughness:.41});
 const soft=mat(0x151924),hide=mat(0x282a32),alloy=mat(0x919dae,.58);
 function piece(parent,g,m,x,y,z){
  const o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);geo.add(g);mats.add(m);return o
 }
 function box(parent,m,x,y,z,w,h,d){return piece(parent,new T.BoxGeometry(w,h,d),m,x,y,z)}
 box(root,soft,0,.76,.92,1.72,.24,.5);
 box(root,mat(styles[id][1],.34),0,.799,1.57,1.48,.075,1.34).rotation.x=.08;
 box(root,alloy,0,.789,.661,1.71,.012,.012);
 for(const s of [-1,1]){
  box(root,soft,.82*s,.65,.0,.06,.50,2.26);
  const post=box(root,hide,.76*s,1.18,.63,.076,.056,.985);post.rotation.set(.68,s*.12,0);
 }
 box(root,soft,0,1.52,-.4,1.5,.06,1.35);
 root.add(wheel);wheel.position.set(.39,.854,.36);wheel.rotation.order='XYZ';wheel.rotation.x=.24;
 piece(wheel,new T.TorusGeometry(.192,.019,10,64),hide,0,0,0);
 box(wheel,alloy,0,0,0,.36,.042,.022);
 box(wheel,alloy,0,-.108,0,.038,.16,.025);
 piece(wheel,new T.SphereGeometry(.093,24,14),soft,0,-.019,-.015).scale.set(1.22,.82,.43);
 box(wheel,alloy,0,0,-.056,.096,.006,.003);
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=350;
 const c=canvas.getContext('2d'),tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
 const dash=piece(root,new T.PlaneGeometry(.421,.144),new T.MeshBasicMaterial({map:tex}),.39,.88,.632);dash.rotation.y=Math.PI;
 box(root,soft,.39,.866,.694,.54,.194,.115);
 for(const x of [-.52,-.26,.76])for(let i=0;i<4;i++)box(root,hide,x,.803+i*.012,.662,.135,.005,.01);
 const text=(t,x,y,size,color='#edfaff')=>{c.font='bold '+size+'px Arial';c.fillStyle=color;c.textAlign='center';c.fillText(t,x,y)};
 let prev='';
 return {root,update(p,gear,l,m){
  wheel.rotation.z=-p.steering*7;
  const mph=Math.round(Math.abs(p.speed)*2.237),sign=m.z<.5?l.x:0,key=[gear,mph,sign,l.w,l.y].join();
  if(key===prev)return;prev=key;
  c.fillStyle='#101821';c.fillRect(0,0,1024,350);
  for(const [x,max,val,label]of [[182,80,mph,'MPH'],[842,8,.75+mph*.069,'×1000 RPM']]){
   c.beginPath();c.arc(x,176,161,0,7);c.lineWidth=8;c.strokeStyle='#8195a1';c.stroke();
   const at=(t,r)=>[x+r*Math.cos((.75+1.5*t)*Math.PI),176+r*Math.sin((.75+1.5*t)*Math.PI)];
   for(let j=0;j<=40;j++){
    c.beginPath();c.moveTo(...at(j/40,150));c.lineTo(...at(j/40,j%5?141:129));c.strokeStyle=j>33?'#ed5555':'#69caff';c.lineWidth=5;c.stroke();
    if(!(j%5)){const [a,b]=at(j/40,106);text(j*max/40,a,b+8,25)}
   }
   c.beginPath();c.moveTo(x,176);c.lineTo(...at(val/max,128));c.lineWidth=8;c.strokeStyle='#f75335';c.stroke();text(label,x,273,22)
  }
  text(id==='patrol'?'DETROIT  POLICE':'C H R Y S L E R',512,66,28);
  text(mph,512,202,111);text(gear+'   /   MPH',512,256,28,'#83deff');
  if(sign>0)text('◀',389,163,40,'#65ff9f');
  if(sign<0||sign===2)text('▶',638,163,40,'#65ff9f');
  if(l.w||l.y)text(l.w?'PATROL':'BRAKE',512,316,24,'#fd775f');
  tex.needsUpdate=true;
 },dispose(){tex.dispose();for(const m of [...geo,...mats])m.dispose()}}
}
function plate(id){
 const canvas=document.createElement('canvas');canvas.width=384;canvas.height=174;
 const c=canvas.getContext('2d');c.textAlign='center';
 c.fillStyle='#eff4ed';c.fillRect(0,0,384,174);c.fillStyle='#193c69';c.fillRect(0,0,384,41);
 c.font='bold 72px Arial';c.fillText(id==='patrol'?'D  ·  2084':'ISLE 300',192,112);
 c.font='bold 22px Arial';c.fillText(id==='patrol'?'MUNICIPAL':'DETROIT',192,155);
 c.fillStyle='white';c.font='bold 28px Arial';c.fillText('M I C H I G A N',192,31);
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
 const o=new T.Mesh(quad,new T.MeshStandardMaterial({map:texture}));o.rotation.y=Math.PI;o.scale.set(.334,.145,1);o.position.set(0,id==='patrol'?.59:.71,id==='patrol'?-2.29:-2.538);
 return o
}
const quad=new T.PlaneGeometry(1,1);
function pool(beam){
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,blending:beam?T.AdditiveBlending:T.NormalBlending,
 vertexShader:'varying vec2 q;void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'varying vec2 q;void main(){'+(beam?'float t=(1.-q.y)*.5;float f=max(0.,1.-abs(abs(q.x)-.18)/(.10+t*.68));gl_FragColor=vec4(.88,.91,1.,f*(1.-t)*.31);':'gl_FragColor=vec4(.014,.018,.025,.77*(1.-smoothstep(.48,1.,length(q*q))));')+'}'});
 const o=new T.Mesh(quad,m);o.rotation.x=-Math.PI/2;o.position.set(0,.13,beam?10.8:0);o.scale.set(beam?8:2.56,beam?17:5.8,1);return o
}
const headbeam=pool(true);
export function car(id,player=false){
 const {g,atlas}=cache[type(id)],police=id==='patrol',root=new T.Group(),door=new T.Group();
 const axle=police?new T.Vector4(.3564,1.363,-1.322,0):new T.Vector4(.389,1.655,-1.528,1);
 const motion=new T.Vector4(0,0,0,0),lamps=new T.Vector4(0,0,0,0);
 const u={axle:{value:axle},sheet:{value:atlas},paint:{value:new T.Color(styles[id][1])},trim:{value:new T.Color(styles[id][2])},motion:{value:motion},lamps:{value:lamps},parked:{value:0},openDoor:{value:0}};
 const mesh=new T.Mesh(g[0],shell(u,false)),beam=headbeam.clone(),foot=shadowFor(axle);
 mesh.name='Chrysler '+styles[id][0]+' exterior';
 beam.visible=false;root.add(mesh,foot,beam);mesh.castShadow=false;
 let cab,patch,tag,inside=false,beacon=false,indicator=0,tone=0;
 const flares=[];
 if(police&&player){
  for(const s of [-1,1]){
   const m=new T.ShaderMaterial({
    uniforms:{hue:{value:new T.Color(s>0?0xff0a18:0x126dff)}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 glow;void main(){glow=uv*2.-1.;vec4 pt=modelViewMatrix*vec4(0.,0.,0.,1.);pt.xy+=glow*vec2(.59,.29);gl_Position=projectionMatrix*pt;}',
    fragmentShader:'uniform vec3 hue;varying vec2 glow;void main(){float d=dot(glow,glow);float hot=exp(-80.*d);gl_FragColor=vec4(hue+vec3(hot*.52),.74*exp(-4.*d)+.23*hot);}'
   });
   const disk=new T.Mesh(quad,m);disk.position.set(.34*s,1.63,-.385);disk.visible=false;root.add(disk);flares.push(disk)
  }
 }
 if(player){
  tag=plate(id);root.add(tag);
  patch=new T.Mesh(g[0],shell(u,true));door.add(patch);root.add(door);
  door.position.set(.88,.87,.97);patch.position.copy(door.position).negate();door.visible=false;
 }
 return {root,door,exterior:mesh,motion,lamps,
  get siren(){return sirenMuted()?0:tone},
  audio(on,remoteMode,dist=0){
   if(!police)return;
   if(sirenMuted())tone=0;
   sirenSound(root,on?(remoteMode??tone):0,dist,remoteMode!=null)
  },
  quiet(){tone=0;beacon=false;sirenSound(root,0)},
  action(key){if(key==='KeyB'&&police)beacon=!beacon;
   if(police&&(key==='KeyN'||key==='KeyY')){
    const value=key==='KeyN'?1:2;
    tone=tone===value&&!sirenMuted()?0:value;
    if(tone)armSiren();else sirenSound(root,0)
   }
   const v={BracketLeft:1,BracketRight:-1,Backslash:2}[key];if(v)indicator=indicator===v?0:v},
  interior(on){
   inside=on;if(on&&!cab){cab=cockpit(id);root.add(cab.root)}
   if(cab)cab.root.visible=on;
   mesh.visible=!on;if(tag)tag.visible=!on;door.visible=!on&&u.openDoor.value>.001;
  },
  update(p,dt,night=0,brake=false,gear='D',angle=0,reduced=false,lod=0){
   mesh.geometry=g[lod];foot.visible=lod<2;
   foot.userData.night=night;
   anchor(foot,root,p.groundPitch??p.pitch??root.rotation.x,p.groundRoll??p.roll??0);
   u.parked.value=p.parked?1:0;beam.visible=!p.parked&&night>.3&&lod<2;
   motion.set((motion.x+dt*p.speed/axle.x)%(2*Math.PI),p.steering??0,(p.clock??performance.now()*.001)%1,night);
   lamps.set(p.turn??(indicator||(Math.abs(p.steering)>.18?Math.sign(p.steering):0)),+!!brake,+(gear==='R'),(p.beacon??beacon)?(reduced?2:1):0);
   if(flares.length)for(const [i,disk]of flares.entries())disk.visible=!inside&&!!lamps.w&&(reduced||((motion.z<.50)===(i===1)));
   u.openDoor.value=angle;door.visible=!inside&&angle>.001;
   if(cab&&inside)cab.update(p,gear,lamps,motion);
  },
  dispose(){sirenSound(root,0);for(const o of flares)o.material.dispose();mesh.material.dispose();tag?.material.map.dispose();tag?.material.dispose();patch?.material.dispose();cab?.dispose()}
 }
}
