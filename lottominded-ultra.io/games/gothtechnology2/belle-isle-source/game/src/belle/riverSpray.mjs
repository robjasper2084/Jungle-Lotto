import * as T from 'three';
import {getDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';

/** One fixed pool for the shoulder spray, stern jet and breach fan. Particles
 * inherit part of the hull velocity at release, then fall in world space. */
export function createRiverSpray(scene){
 const capacity=2048,geometry=new T.BufferGeometry(),environment=getDetroitRiverEnvironment(scene);
 const position=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
 const size=new T.BufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage);
 const velocity=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
 geometry.setAttribute('position',position);geometry.setAttribute('diameter',size);geometry.setAttribute('velocity',velocity);
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{tint:{value:new T.Color()},height:{value:1}},
  vertexShader:`attribute float diameter;attribute vec3 velocity;uniform float height;
  varying vec2 axis;
  void main(){
   vec4 eye=modelViewMatrix*vec4(position,1.);
   vec3 v=mat3(viewMatrix)*velocity;
   vec2 projected=v.xy-eye.xy*(v.z/min(-.01,eye.z));
   axis=projected*vec2(1.,-1.)/max(.001,length(projected));
   gl_Position=projectionMatrix*eye;
   gl_PointSize=clamp(diameter*height*projectionMatrix[1][1]/max(.15,-2.*eye.z),1.,72.);
  }`,
  fragmentShader:`uniform vec3 tint;varying vec2 axis;
  void main(){
   vec2 uv=gl_PointCoord*2.-1.;
   float along=dot(uv,axis),side=dot(uv,vec2(-axis.y,axis.x));
   vec3 grain=fract(gl_FragCoord.xyx*vec3(.1031,.103,.0973));
   grain+=dot(grain,grain.yzx+33.33);
   float mist=fract((grain.x+grain.y)*grain.z);
   float plume=1.-smoothstep(.0,1.,along*along+side*side*2.);
   float streak=1.-smoothstep(.0,.91,along*along+side*side*35.);
   gl_FragColor=vec4(tint,plume*(.035+.26*mist)+streak*(.24+.46*mist));
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`
 });
 const spray=new T.Points(geometry,material),viewport=new T.Vector2();
 spray.name='River hull spray';spray.frustumCulled=false;spray.visible=false;scene.add(spray);
 spray.onBeforeRender=renderer=>{material.uniforms.height.value=renderer.getDrawingBufferSize(viewport).y;};
 const drops=Array.from({length:capacity},()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,diameter:0,life:0}));
 let cursor=0,pending=0,serial=0,seed=7291;
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 const update=(p,dt,trigger,alt,pitch,level,flow,reduced)=>{
  if(reduced){
   if(spray.visible)for(const drop of drops)drop.life=0;
   spray.visible=false;pending=0;return;
  }
  dt=Math.max(0,Math.min(.1,dt));
  const fx=Math.sin(p.heading),fz=Math.cos(p.heading),speed=flow.speed;
  const strength=!alt&&p.depth<.55&&speed>1.4&&!flow.emergency?flow.sprayIntensity:0;
  const splash=trigger?(alt?.47:.42+.58*flow.impactIntensity):0;
  if(strength>.1)pending+=dt*strength*3100;
  else pending=0;
  const burst=Math.round(splash*820),count=burst+Math.floor(pending);
  pending-=Math.floor(pending);
  for(let i=0;i<count;i++){
   const drop=drops[cursor];cursor=(cursor+1)%capacity;
   const n=serial++,side=n%2?1:-1,impact=i<burst;
   const stern=!impact&&speed>4&&(n%8>=6);
   const load=impact?splash:strength*Math.max(.48,1-.63*side*flow.yawRate);
   const along=impact?(random()-.5)*3.8:stern?-2.1-random()*.24:.67-random()*2.25-.8*pitch;
   const lateral=side*(stern?.19*random():.42+.18*random());
   const jet=side*(stern?random()*1.12:.58+load*(1.1+random()*3.25));
   const forward=stern?-1-random()*3:speed*(.06+random()*.29)-random()*1.7;
   drop.x=p.x+fx*along+fz*lateral;drop.z=p.z+fz*along-fx*lateral;
   drop.y=level+.04+.12*random();
   drop.vx=fx*forward+fz*jet;drop.vz=fz*forward-fx*jet;
   drop.vy=.52+load*(impact?1.8+random()*5:stern?2.35+random()*2.9:.92+random()**1.65*3.86);
   drop.diameter=.035+random()**2*(impact?.32:stern?.28:.235)*load;
   drop.life=.08+drop.vy/4.905;
  }
  if(!count&&!spray.visible)return;
  let used=0;
  for(const drop of drops){
   if(drop.life<=0)continue;
   drop.life-=dt;
   drop.x+=drop.vx*dt;drop.z+=drop.vz*dt;
   drop.y+=(drop.vy-4.905*dt)*dt;drop.vy-=9.81*dt;
   if(drop.life<=0||drop.y<level-.08){drop.life=0;continue;}
   position.setXYZ(used,drop.x,drop.y,drop.z);
   velocity.setXYZ(used,drop.vx,drop.vy,drop.vz);
   size.setX(used++,drop.diameter*Math.min(1,drop.life*9));
  }
  spray.visible=used>0;geometry.setDrawRange(0,used);
  if(!used)return;
  const {profile,light}=environment;
  material.uniforms.tint.value.fromArray(profile.foamColor).multiplyScalar(1.37*light);
  position.needsUpdate=size.needsUpdate=velocity.needsUpdate=true;
 };
 update.dispose=()=>{spray.removeFromParent();geometry.dispose();material.dispose();};
 return update;
}
