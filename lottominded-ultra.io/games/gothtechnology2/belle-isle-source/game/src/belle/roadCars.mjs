import * as T from 'three';
import {loadChryslerCabin,chryslerCabin,partitionChrysler} from './chryslerCabin.mjs';
import {anchor,shadowFor} from './carShade.mjs';
import {armSiren,sirenSound,sirenMuted} from './patrolAudio.mjs';
import {styles,isPatrol} from './carNames.mjs';
import {playablePatrol} from './playablePatrol.mjs';
const cache={},pending={};
const bytes=async a=>new Response(new Blob([Uint8Array.from(atob(a),v=>v.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
const type=k=>isPatrol(k)?k:'chrysler';
const chryslerAxle=new T.Vector4(.389,1.655,-1.528,1);
// The dark discs behind the spokes share role 0 with the wheel-well liners.
// Tag just the 264 mm radius discs once, before player and traffic share the mesh.
export function tagChryslerWheelDiscs({position,role}){
 for(let i=0;i<position.count;i++){
  if(role.getX(i)!==0)continue;
  const x=Math.abs(position.getX(i));
  if(x<.918||x>.939)continue;
  const z=position.getZ(i),dy=position.getY(i)-chryslerAxle.x,dz=z-(z>0?chryslerAxle.y:chryslerAxle.z);
  if(dy*dy+dz*dz<=.265*.265)role.setX(i,7);
 }
}
export async function loadCar(id,player=false){
 if(isPatrol(id))return; // Procedural Detroit shell, cabin and livery.
 const [data,interior]=await Promise.all([loadShell(id),player?loadChryslerCabin():undefined]);
 if(interior&&!data.cabin){
  data.parts=partitionChrysler(data.g[0],data.ranges);
  data.cabin=interior;
 }
 return data;
}
function loadShell(id){
 const k=type(id);
 return pending[k]??=fetch(import.meta.env.VITE_REEL_BASE+'chrysler.json').then(r=>{if(!r.ok)throw Error('Car unavailable');return r.json()}).then(async data=>{
  const atlas=data.atlas?await new T.TextureLoader().loadAsync('data:image/jpeg;base64,'+data.atlas):null;
  if(atlas)atlas.colorSpace=T.SRGBColorSpace;
  const g=await Promise.all(data.levels.map(async ([p,i])=>{
   const geom=new T.BufferGeometry(),a=new T.InterleavedBuffer(new Float32Array(await bytes(p)),9);
   for(const [n,w,j]of [['position',3,0],['normal',3,3],['role',1,6],['uv',2,7]])geom.setAttribute(n,new T.InterleavedBufferAttribute(a,w,j));
   tagChryslerWheelDiscs(geom.attributes);
   geom.setIndex(new T.BufferAttribute(new Uint32Array(await bytes(i)),1));return geom
  }));
  return cache[k]={g,atlas,ranges:data.playerParts}
 }).catch(e=>{delete pending[k];throw e})
}
const vertex=`
attribute float role;
varying float part;
varying vec3 localP;
varying vec2 mapping;
uniform vec4 axle,motion;
vec3 rollWheel(vec3 v,bool point){
 if(role!=7.&&role!=8.&&role!=16.)return v;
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
uniform float parked;
`;
const coat=`
int k=int(part+0.5);
vec3 p=localP;
vec3 ink=vec3(.013,.016,.021);
vec3 light=vec3(0.);
if(k==1)ink=paint;
if(k==2)ink=vec3(.026,.048,.067);
if(k==3)ink=trim;
if(k==8)ink=mix(trim,vec3(.41,.44,.48),.7);
if(k==15)ink=vec3(.8,.83,.85);
if(k==14){
 vec2 diamond=vec2(p.x+p.y,p.x-p.y)*23.;
 vec2 aa=clamp(fwidth(diamond)*.5,.001,.34);
 vec2 coverage=1.-smoothstep(vec2(.09)-aa,vec2(.09)+aa,abs(fract(diamond)-.5));
 float fade=1.-smoothstep(.5,1.1,length(fwidth(diamond)));
 ink=vec3(.004,.005,.006)+vec3(.19)*mix(.24,max(coverage.x,coverage.y),fade);
}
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
if(k==5){
 float r=length(vec2((abs(p.x)-(abs(p.x)<.66?.594:.732))*1.08,p.y-.802))/.056;
 float ring=smoothstep(.70,.78,r)*(1.-smoothstep(.88,.97,r));
 float lens=.12+.68*ring+.26*(1.-smoothstep(.15,.57,r));
 light=vec3(.78,.92,1.)*(lens+motion.w);
}
if(k==6)ink=vec3(.36,.092,.001);
if((k==6||(k==4&&p.y>.87)||(k==5&&abs(p.x)>.76))&&(lamps.x*p.x>0.||lamps.x>1.5)&&motion.z<.50)light=vec3(2.2,.53,.003);
if(k==10||k==11){
 ink=k==10?vec3(.45,.004,.004):vec3(.008,.043,.42);
 if(lamps.w>.5&&(lamps.w>1.5||(motion.z<.50)==(k==10)))light=ink*7.;
}
diffuseColor.rgb=ink;
totalEmissiveRadiance+=light*(1.-parked);
`;
function shell(uniforms,player){
 const m=player?new T.MeshPhysicalMaterial({side:T.DoubleSide,clearcoat:.48,clearcoatRoughness:.19}):new T.MeshStandardMaterial({side:T.DoubleSide});
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,uniforms);
  s.vertexShader=vertex+s.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=rollWheel(objectNormal,false);').replace('#include <begin_vertex>','part=role;mapping=uv;localP=position;vec3 transformed=rollWheel(position,true);');
  s.fragmentShader=fragment+s.fragmentShader.replace('#include <color_fragment>',coat).replace('#include <roughnessmap_fragment>','float roughnessFactor=k==0||k==7||k==13||k==14?.79:k==2?.12:k==1?.285:.25;').replace('#include <metalnessmap_fragment>','float metalnessFactor=k==3||k==8||k==15?.64:k==1?.32:.08;');
  if(player)s.fragmentShader=s.fragmentShader.replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\nif(k!=1)material.clearcoat=0.;');
 };
 return m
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
export function trafficHeadlights(){return headbeam.clone();}
export function car(id,player=false){
 const police=isPatrol(id),gt=id==='patrol-mustang';
 const unit=police?playablePatrol(headbeam.clone(),gt):null;
 const {g,atlas,parts,cabin}=cache[type(id)]??{};
 const root=unit?.root??new T.Group(),door=unit?.door??new T.Group();
 const axle=unit?.axle??chryslerAxle;
 const motion=new T.Vector4(0,0,0,0),lamps=new T.Vector4(0,0,0,0);
 const u={axle:{value:axle},sheet:{value:atlas},paint:{value:new T.Color(styles[id][1])},trim:{value:new T.Color(styles[id][2])},motion:{value:motion},lamps:{value:lamps},parked:{value:0}};
 const mesh=unit?.exterior??new T.Mesh(player?parts[0]:g[0],shell(u,player));
 const beam=unit?.beam??headbeam.clone(),foot=unit?.contact??shadowFor(axle);
 if(!police){
  mesh.name='Chrysler '+styles[id][0]+' exterior';
  beam.visible=false;root.add(mesh,foot,beam);mesh.castShadow=false;
 }
 let cab,patch,tag,inside=false,beacon=false,indicator=0,tone=0;
 const flares=[];
 if(police&&player){
  for(const s of [-1,1]){
   const m=new T.ShaderMaterial({
    uniforms:{hue:{value:new T.Color(s>0?0x126dff:0xff0a18)}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 glow;void main(){glow=uv*2.-1.;vec4 pt=modelViewMatrix*vec4(0.,0.,0.,1.);pt.xy+=glow*vec2(.59,.29);gl_Position=projectionMatrix*pt;}',
    fragmentShader:'uniform vec3 hue;varying vec2 glow;void main(){float d=dot(glow,glow);float hot=exp(-80.*d);gl_FragColor=vec4(hue+vec3(hot*.52),.74*exp(-4.*d)+.23*hot);}'
   });
   const disk=new T.Mesh(quad,m);disk.name='Patrol flare';disk.position.set(gt?.28*s:.314*s,gt?1.49:1.68,gt?-.313:-.28);disk.visible=false;root.add(disk);flares.push(disk)
  }
 }
 if(player&&!police){
  tag=plate(id);root.add(tag);
  patch=new T.Mesh(parts[1],mesh.material);door.add(patch);root.add(door);
  door.position.set(.88,.87,.97);patch.position.copy(door.position).negate();
  cab=chryslerCabin(cabin,door,parts.slice(2));root.add(cab.root);
 }
 return {root,door,exterior:mesh,motion,lamps,contacts:unit?.contacts,
  get siren(){return sirenMuted()?0:tone},
  audio(on,remoteMode,dist=0){
   if(!police)return;
   if(sirenMuted())tone=0;
   sirenSound(root,on?(remoteMode??tone):0,dist,remoteMode!=null)
  },
  quiet(){
   tone=0;beacon=false;indicator=0;sirenSound(root,0);
   if(unit){
    motion.set(0,0,0,0);lamps.set(0,0,0,0);
    for(const disk of flares)disk.visible=false;
    unit.reset();
   }
  },
  action(key){if(key==='KeyB'&&police)beacon=!beacon;
   if(police&&(key==='KeyN'||key==='KeyY')){
    const value=key==='KeyN'?1:2;
    tone=tone===value&&!sirenMuted()?0:value;
    if(tone)armSiren();else sirenSound(root,0)
   }
   const v={BracketLeft:1,BracketRight:-1,Backslash:2}[key];if(v)indicator=indicator===v?0:v},
  interior(on,driverView=true){
   inside=on;cab?.interior(on);unit?.interior(on,driverView);
   if(tag)tag.visible=!on;
  },
  update(p,dt,night=0,brake=false,gear='D',angle=0,reduced=false,lod=0){
   if(!player&&!police)mesh.geometry=g[lod];
   foot.visible=lod<2;
   foot.userData.night=night;
   anchor(foot,root,p.groundPitch??p.pitch??root.rotation.x,p.groundRoll??p.roll??0);
   u.parked.value=p.parked?1:0;beam.visible=!p.parked&&night>.3&&lod<2;
   const clock=p.clock??(police?motion.z+dt:performance.now()*.001);
   motion.set((motion.x+dt*p.speed/axle.x)%(2*Math.PI),p.steering??0,clock%1,night);
   lamps.set(p.turn??(indicator||(Math.abs(p.steering)>.18?Math.sign(p.steering):0)),+!!brake,+(gear==='R'),(p.beacon??beacon)?(reduced?2:1):0);
   if(flares.length)for(const [i,disk]of flares.entries())disk.visible=!inside&&!!lamps.w&&(reduced||((motion.z<.50)===(i===1)));
   unit?.update(p,dt,gear,lamps,motion,reduced,angle,sirenMuted()?0:tone);
   cab?.update(p,dt,gear,lamps,motion,reduced);
  },
  dispose(){sirenSound(root,0);for(const o of flares)o.material.dispose();if(unit){unit.dispose();return}mesh.material.dispose();tag?.material.map.dispose();tag?.material.dispose();cab?.dispose()}
 }
}
