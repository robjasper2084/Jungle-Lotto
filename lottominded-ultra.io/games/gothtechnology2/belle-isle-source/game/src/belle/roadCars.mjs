import {chryslerBody} from './chryslerBody.mjs';
import {bridgePlate} from './bridgePlate.ts';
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
  return cache[k]={g,atlas,ranges:data.sportParts??data.playerParts}
 }).catch(e=>{delete pending[k];throw e})
}
const vertex=`
attribute float role;
varying float part;
varying vec3 localP;
varying vec2 mapping;
uniform vec4 axle,motion;
uniform float rearSpin;
vec3 rollWheel(vec3 v,bool point){
 if(role!=7.&&role!=8.&&role!=16.)return v;
 bool front=position.z>0.;
 vec3 hub=vec3(.788*sign(position.x),axle.x,front?axle.y:axle.z);
 if(point)v-=hub;
 float a=front?motion.x:rearSpin;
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
if(k==1||k==20)ink=paint;
if(k==23)ink=vec3(.011,.017,.021);
if(k==2)ink=vec3(.012,.017,.022);
if(k==3)ink=trim;
if(k==7){
 // The tyre grooves and sidewall ridges are tied to the unrolled local
 // position so they stay aligned as both front wheels steer.
 vec2 spoke=p.yz-vec2(axle.x,p.z>0.?axle.y:axle.z);
 float r=length(spoke);
 float tread=abs(p.x)-.788;
 float groove=1.-smoothstep(.002,.004+fwidth(tread),abs(abs(tread)-.055));
 float rib=1.-smoothstep(.001,.0025+fwidth(r),abs(r-.306));
 float sidewall=.0095+.0025*max(0.,sin((r-.31)*135.))+.005*rib;
 ink=vec3(.97,.99,1.)*mix(.007,sidewall,step(.266,r))*(1.-.44*groove);
}
if(k==8){
 ink=vec3(.75,.77,.785);
 if(mapping.x<1.5){
   float width=abs(mapping.y);
   float edge=clamp(fwidth(mapping.y)*.51,.012,.65);
   float r=length(p.yz-vec2(axle.x,p.z>0.?axle.y:axle.z));
   float groove=.28*smoothstep(.079,.116,r)*(1.-smoothstep(.248,.273,r));
   float slot=1.-smoothstep(groove-edge,groove+edge,width);
   float bevel=smoothstep(.82-edge,.96+edge,width);
   ink=mix(ink,vec3(.045,.052,.063),bevel);
   ink=mix(ink,vec3(.006,.008,.012),slot);
 }
 if(mapping.x>2.5)ink=vec3(.24,.253,.274);
}
if(k==16)ink=abs(mapping.x-1.)<.25?vec3(.044,.046,.049):vec3(.005,.006,.008);
if(k==15)ink=mix(paint,vec3(.046,.049,.054),smoothstep(2.457,2.483,p.z));
if(k==14){
 // Deep diamond weave with two alternating, rolled gunmetal ribs. Blend
 // to the mean wire coverage as the cell pitch approaches a single pixel.
 vec2 g=vec2(p.x+1.06*p.y,p.x-1.06*p.y)*26.;
 vec2 w=clamp(.48*fwidth(g),.002,.42);
 vec2 d=fract(g)-.5;
 vec2 ribs=1.-smoothstep(vec2(.096)-w,vec2(.096)+w,abs(d));
 vec2 bevel=1.-smoothstep(vec2(.035)-w,vec2(.035)+w,abs(d-vec2(.043,-.044)));
 float fade=1.-smoothstep(.54,1.22,length(fwidth(g)));
 float shade=.52+.48*smoothstep(.475,.87,p.y);
 float weave=.061*max(ribs.x,ribs.y)+.244*max(bevel.x,bevel.y)+.055*min(ribs.x,ribs.y);
 ink=vec3(.0025,.003,.004)+shade*vec3(.98,.99,1.)*mix(.043,weave,fade);
}
if(k==17)ink=vec3(.38,.4,.425);
if(k==18){
 float r=length(mapping);
 float edge=1.-smoothstep(.026,.06,abs(r-.66));
 float core=(1.-smoothstep(.12,.155,abs(mapping.y)))*(1.-smoothstep(.46,.55,abs(mapping.x)));
 float engraving=smoothstep(.55,.72,abs(sin(mapping.x*45.)))*(1.-smoothstep(.046,.066,abs(mapping.y)));
 float ring=smoothstep(.31,.36,r)*(1.-smoothstep(.388,.43,r));
 ink=mix(vec3(.01,.011,.012),vec3(.052,.05,.047),max(max(edge,ring),core*(1.-engraving)));
}
if(k==21){
 float lower=1.-smoothstep(.01,.064,abs(mapping.y+.728));
 float flash=1.-smoothstep(.014,.084,abs(mapping.y-.57+.055*mapping.x));
 ink=vec3(.035,.041,.047)+vec3(.85,.94,1.)*(lower*.39+flash*.185+.069*max(mapping.y,0.));
}
if(k==22){
 vec2 uv=mapping;
 float stripes=pow(.5+.5*cos(uv.x*42.),2.);
 float rib=1.-smoothstep(.015,.066,abs(uv.y+.059));
 float bowl=1.-smoothstep(.3,.73,length(uv*vec2(.84,1.)));
 float spec=.22+.24*stripes+.53*max(0.,-uv.y)+.43*rib;
 ink=vec3(.86,.92,.97)*mix(spec,.082+.17*stripes,bowl);
 light=vec3(.87,.939,1.)*(.052+motion.w*.64);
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
if(k==12)ink=p.z>2.43?vec3(.031,.033,.036):vec3(.64,.65,.67);
if(k==4){
 ink=vec3(.32,.009,.006);
 light=vec3(1.,.014,.009)*(.15+.29*motion.w+1.9*lamps.y);
 if(lamps.z>.5 && p.y>.69&&p.y<.79) light=vec3(1.5);
}
if(k==5||k==19){
 vec2 uv=mapping;
 float r=length(uv);
 float bowl=smoothstep(.285,.41,r)*(1.-smoothstep(.7,.825,r));
 float spot=1.-smoothstep(.0,.157,length(uv-vec2(-.156,.143)));
 float lens=1.-smoothstep(.28,.38,r);
 float halo=1.-smoothstep(.026,.06,abs(r-.39));
 float edge=1.-smoothstep(.029,.091,abs(r-.731));
 float projector=1.-smoothstep(.015,.092,abs(r-.254));
 float strip=1.-smoothstep(.035,.165,abs(uv.y+.124*uv.x-.16));
 float facet=.052*pow(.5+.5*cos(atan(uv.y,uv.x+.00001)*19.),2.);
 float reflecting=pow(max(0.,1.-abs(uv.y+.14)),4.);
 float lower=pow(clamp(-uv.y+.37,0.,1.),3.);
 ink=vec3(.012,.014,.018)+vec3(.86,.91,.958)*((.027+.34*reflecting+.39*lower+facet)*bowl+.234*halo+.40*edge+.094*projector+.56*spot+.14*strip);
 light=vec3(.95,.976,1.)*(.47*spot+.047*edge+.051*strip+motion.w*(k==5?1.14:.54)*(.1+.73*lens+.33*bowl));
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
 const m=player?new T.MeshPhysicalMaterial({side:T.DoubleSide,clearcoat:.62,clearcoatRoughness:.145}):new T.MeshStandardMaterial({side:T.DoubleSide});
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,uniforms);
  s.vertexShader=vertex+s.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=rollWheel(objectNormal,false);').replace('#include <begin_vertex>','part=role;mapping=uv;localP=position;vec3 transformed=rollWheel(position,true);');
  s.fragmentShader=fragment+s.fragmentShader.replace('#include <color_fragment>',coat).replace('#include <roughnessmap_fragment>','float roughnessFactor=k==0||k==7||k==13?.73:k==14?.43:k==15||k==12?.145:k==8?.205:k==2?.12:k==1||k==20?.204:.25;').replace('#include <metalnessmap_fragment>','float metalnessFactor=k==15||k==12?.89:k==3||k==8||k==17?.62:k==1||k==20?.3:k==14?.49:.08;');
  if(player)s.fragmentShader=s.fragmentShader.replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\nif(k!=1&&k!=20)material.clearcoat=0.;');
 };
 return m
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
 const police=isPatrol(id);
 const unit=police?playablePatrol(headbeam.clone()):null;
 const {g,atlas,parts,cabin}=cache[type(id)]??{};
 const root=unit?.root??new T.Group(),door=unit?.door??new T.Group();
 const axle=unit?.axle??chryslerAxle;
 const motion=new T.Vector4(0,0,0,0),lamps=new T.Vector4(0,0,0,0);
 const u={rearSpin:{value:0},axle:{value:axle},sheet:{value:atlas},paint:{value:new T.Color(styles[id][1])},trim:{value:new T.Color(styles[id][2])},motion:{value:motion},lamps:{value:lamps},parked:{value:0}};
 const mesh=unit?.exterior??new T.Mesh(player?parts[0]:g[0],shell(u,player));
 const beam=unit?.beam??headbeam.clone(),foot=unit?.contact??shadowFor(axle);
 if(!police){
  mesh.name='Chrysler '+styles[id][0]+' exterior';
  beam.visible=false;root.add(mesh,foot,beam);mesh.castShadow=false;
 }
 let cab,panels,patch,tag,inside=false,beacon=false,indicator=0,tone=0;
 const flares=[];
 if(police&&player){
  for(const s of [-1,1]){
   const m=new T.ShaderMaterial({
    uniforms:{hue:{value:new T.Color(s>0?0x126dff:0xff0a18)}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 glow;void main(){glow=uv*2.-1.;vec4 pt=modelViewMatrix*vec4(0.,0.,0.,1.);pt.xy+=glow*vec2(.59,.29);gl_Position=projectionMatrix*pt;}',
    fragmentShader:'uniform vec3 hue;varying vec2 glow;void main(){float d=dot(glow,glow);float hot=exp(-80.*d);gl_FragColor=vec4(hue+vec3(hot*.52),.74*exp(-4.*d)+.23*hot);}'
   });
   const disk=new T.Mesh(quad,m);disk.name='Patrol flare';disk.position.set(.314*s,1.68,-.28);disk.visible=false;root.add(disk);flares.push(disk)
  }
 }
 if(!police)tag=bridgePlate('chrysler');if(tag)root.add(tag);
 if(player&&!police){
  patch=new T.Mesh(parts[1],mesh.material);door.add(patch);root.add(door);
  door.position.set(.88,.87,.97);patch.position.copy(door.position).negate();
  cab=chryslerCabin(cabin,door,parts.slice(2,4));root.add(cab.root);
  if(parts.length===12)panels=chryslerBody(root,parts,mesh.material,cab.root);
 }
 return {root,door,panels,contacts:unit?.contacts,exterior:mesh,motion,lamps,get rearSpin(){return u.rearSpin.value;},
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
   inside=on;cab?.interior(on);panels?.interior(on);unit?.interior(on,driverView);
   if(tag)tag.visible=!on;
  },
  update(p,dt,night=0,brake=false,gear='D',angle=0,reduced=false,lod=0){
   if(!player&&!police){mesh.geometry=g[lod];if(tag)tag.visible=lod===0;}
   foot.visible=lod<2;
   foot.userData.night=night;
   anchor(foot,root,p.groundPitch??p.pitch??root.rotation.x,p.groundRoll??p.roll??0);
   u.parked.value=p.parked?1:0;beam.visible=!p.parked&&night>.3&&lod<2;
   u.rearSpin.value=(u.rearSpin.value+dt*(p.rearSpeed??p.speed)/axle.x)%(2*Math.PI);
   const clock=p.clock??(police?motion.z+dt:performance.now()*.001);
   motion.set((motion.x+dt*p.speed/axle.x)%(2*Math.PI),p.steering??0,clock%1,night);
   lamps.set(p.turn??(indicator||(Math.abs(p.steering)>.18?Math.sign(p.steering):0)),+!!brake,+(gear==='R'),(p.beacon??beacon)?(reduced?2:1):0);
   if(flares.length)for(const [i,disk]of flares.entries())disk.visible=!inside&&!!lamps.w&&(reduced||((motion.z<.50)===(i===1)));
   panels?.update(dt,reduced);
   unit?.update(p,dt,gear,lamps,motion,reduced,angle,sirenMuted()?0:tone);
   cab?.update(p,dt,gear,lamps,motion,reduced);
  },
  dispose(){sirenSound(root,0);for(const o of flares)o.material.dispose();if(unit){unit.dispose();return}mesh.material.dispose();tag?.removeFromParent();cab?.dispose()}
 }
}
