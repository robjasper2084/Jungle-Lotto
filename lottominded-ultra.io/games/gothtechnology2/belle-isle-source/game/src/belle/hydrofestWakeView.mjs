import * as T from 'three';
import {HYDRO_WAKE} from './hydrofestWake.mjs';
// A single bounded translucent crest batch, tied to the physical wake field.
// The underlying preview river remains a flat shader plane.
export function createHydroWakeView(scene){
 const cap=HYDRO_WAKE.maxPackets*2*6,positions=new Float32Array(cap*3),alpha=new Float32Array(cap);
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));geo.setAttribute('opacity',new T.BufferAttribute(alpha,1).setUsage(T.DynamicDrawUsage));geo.setDrawRange(0,0);
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:'attribute float opacity;varying float a;void main(){a=opacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float a;void main(){gl_FragColor=vec4(.72,.91,.96,a);}'});const mesh=new T.Mesh(geo,mat);mesh.name='Physical wake crest preview';mesh.frustumCulled=false;scene.add(mesh);
 let last=-1;
 function reset(){last=-1;geo.setDrawRange(0,0);mesh.visible=false;}
 return {reset,update(clock,readCrests){
  const tick=Math.floor(clock/100);if(tick===last)return;last=tick;let n=0;
  for(const p of readCrests().slice(0,HYDRO_WAKE.maxPackets*2)){
   if(p.height<.003)continue;const dx=Math.sin(p.heading),dz=Math.cos(p.heading),half=p.length/2,side=.60;
   for(const [u,v] of [[-1,-1],[1,-1],[-1,1],[-1,1],[1,-1],[1,1]]){positions[n*3]=p.x+dx*half*u+dz*side*v;positions[n*3+1]=p.height+.018;positions[n*3+2]=p.z+dz*half*u-dx*side*v;alpha[n]=Math.min(.45,p.height*3.5);n++;}
  }
  geo.setDrawRange(0,n);geo.attributes.position.needsUpdate=true;geo.attributes.opacity.needsUpdate=true;mesh.visible=n>0;
 }};
}
