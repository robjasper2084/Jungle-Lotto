import * as T from 'three';
import type {ParkMap} from './terrain.ts';
import {DETROIT_RIVER_REALISM_ENABLED,DETROIT_RIVER_IOR,DETROIT_RIVER_F0,getDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';

type Shader=Parameters<T.Material['onBeforeCompile']>[0];
const installed=new WeakSet<T.Material>();
const f0=DETROIT_RIVER_F0.toFixed(9),f1=(1-DETROIT_RIVER_F0).toFixed(9);

/** One nearest mapped pier, independent of pier count. This is an authored
 * visual wake, not CFD or a modification to the boat/collision current. */
export const DETROIT_PIER_BOIL_GLSL=`
uniform vec2 detroitCurrent,detroitBridgeSpan;
uniform vec4 detroitBridgeAxis;
uniform vec3 detroitAbsorption,detroitScattering,detroitScatterColor,detroitFoamTint;
uniform float detroitTurbidity,detroitDirectSun;
vec3 detroitPierBoil(vec2 position,float clock,float pixelFootprint){
 if(detroitBridgeSpan.x<=0.||detroitBridgeSpan.y<2.)return vec3(0.);
 vec2 axis=detroitBridgeAxis.zw,rel=position-detroitBridgeAxis.xy;
 float along=dot(rel,axis),across=dot(rel,vec2(-axis.y,axis.x));
 if(along<0.||along>detroitBridgeSpan.x*detroitBridgeSpan.y||abs(across)>65.)return vec3(0.);
 float pier=clamp(floor(along/detroitBridgeSpan.x+.5),1.,detroitBridgeSpan.y-1.);
 vec2 flow=detroitCurrent/max(.001,length(detroitCurrent));
 vec2 side=vec2(-axis.y,axis.x);
 vec2 nose=detroitBridgeAxis.xy+axis*pier*detroitBridgeSpan.x+side*sign(dot(flow,side))*12.42;
 vec2 delta=position-nose;
 float downstream=dot(delta,flow),crossflow=dot(delta,vec2(-flow.y,flow.x));
 if(downstream<-.8||downstream>34.||abs(crossflow)>13.)return vec3(0.);
 float life=fract(clock*.058+fract(pier*.618));
 float centre=3.+life*23.;
 vec2 q=vec2(crossflow,downstream-centre);
 float radius=length(q),envelope=exp(-radius*radius/30.)*pow(sin(life*3.14159265),2.);
 float phase=radius*1.45-clock*1.2;
 float phaseWidth=1.45*pixelFootprint;
 float filtered=exp(-.25*phaseWidth*phaseWidth);
 vec2 radial=q/max(.35,radius),curl=vec2(-radial.y,radial.x);
 vec2 slope=(radial*cos(phase)+curl*.33)*envelope*.042*filtered;
 vec2 worldSlope=vec2(-flow.y,flow.x)*slope.x+flow*slope.y;
 float lace=smoothstep(.56,.92,sin(phase))*envelope*.19*filtered;
 return vec3(worldSlope,lace);
}
`;

const capillaryGLSL=`
// Capillary bands are normals only; the displayed wave/boat surface is intact.
vec2 detroitFlowP=p-detroitCurrent*riverTime;
// Short wind chop at sqrt(g * |k|) rad/s, riding through slower gust fronts.
// Advect the phase and envelope in the same frame as the pier wakes.
float detroitGroup=.78+.22*sin(dot(detroitFlowP,vec2(.71,.46))-riverTime*.87+r2.y);
float detroitCapA=dot(detroitFlowP,vec2(22.,9.))+r1.x*1.7-riverTime*15.27;
float detroitCapB=dot(detroitFlowP,vec2(-13.,31.))+r2.y*1.2-riverTime*18.16;
vec2 detroitFootprint=vec2(fwidth(detroitCapA),fwidth(detroitCapB));
vec2 detroitFilter=detroitGroup*exp(-.25*detroitFootprint*detroitFootprint);
wave+=vec2(.010,.004)*cos(detroitCapA)*detroitFilter.x
     +vec2(-.003,.008)*cos(detroitCapB)*detroitFilter.y;
wave+=detroitLocalBoil.xy;
`;

function replaceRequired(source:string,from:string,to:string){
 if(!source.includes(from))throw Error('Detroit River shader hook missing: '+from.slice(0,64));
 return source.replace(from,to);
}

/** Wrap the existing PBR/sky/bridge/weather program. No new texture, target,
 * geometry, draw, displacement, or reflection cadence is introduced. */
export function attachDetroitRiverSurface(scene:T.Scene,material:T.MeshPhysicalMaterial,map:Pick<ParkMap,'bridge'>,enabled=DETROIT_RIVER_REALISM_ENABLED){
 if(!enabled||installed.has(material))return;installed.add(material);
 const state=getDetroitRiverEnvironment(scene),b=map.bridge;
 const axis=new T.Vector4(),span=new T.Vector2();
 if(b&&b.length>0&&[...b.a,...b.b,b.length].every(Number.isFinite)){
  const length=Math.hypot(b.b[0]-b.a[0],b.b[1]-b.a[1]),count=Math.max(1,Math.floor(b.arches??19));
  if(length>0){axis.set(b.a[0],b.a[1],(b.b[0]-b.a[0])/length,(b.b[1]-b.a[1])/length);span.set(b.length/count,count);}
 }
 const uniforms={detroitCurrent:{value:state.current},detroitBridgeAxis:{value:axis},detroitBridgeSpan:{value:span},
  detroitAbsorption:{value:state.profile.absorption},detroitScattering:{value:state.profile.scattering},detroitScatterColor:{value:state.profile.scatterColor},detroitFoamTint:{value:state.profile.foamColor},
  detroitTurbidity:{get value(){return state.profile.turbidity;}},detroitDirectSun:{get value(){return state.profile.sunlight;}}};
 const compile=material.onBeforeCompile,key=material.customProgramCacheKey.call(material);
 material.ior=DETROIT_RIVER_IOR;material.metalness=0;material.specularIntensity=1;
 material.customProgramCacheKey=()=>key+'/detroit-river-swell-v2';
 material.onBeforeCompile=function(shader:Shader,renderer:T.WebGLRenderer){
  compile.call(this,shader,renderer);Object.assign(shader.uniforms,uniforms);
  let f=shader.fragmentShader;
  // The ship-wake normal kernel is shared by the near and far surfaces.
  // Its shape.z > 0 guard excludes zero-power slots. Derive the loop end
  // once per uniform upload, preserving gaps and the original addition order.
  const shape=shader.uniforms.shipShape;
  const loop='for(int j=0;j<4;j++){vec4 origin=shipWake[j],shape=shipShape[j];';
  if(shape&&f.includes(loop)&&f.includes('if(shape.z>0.&&aft>0.&&aft<shape.x&&abs(side)<shape.y+aft*.32)')){
   shader.uniforms.detroitShipSlots={get value(){
    const slots=shape.value;
    if(!Array.isArray(slots)||slots.length!==4)return 4;
    let end=4;
    while(end&&slots[end-1] instanceof T.Vector4&&slots[end-1].z===0)end--;
    return end;
   }};
   f='uniform int detroitShipSlots;\n'+f.replace(loop,loop.replace('j<4','j<detroitShipSlots'));
  }
  // Preserve the shared normal samplers and their original derivatives. Drift
  // their lookup coordinates downstream; geometry and wake positions stay put.
  f=f.replace('mat2(.94,-.342,.342,.94)*p*.033','mat2(.94,-.342,.342,.94)*(p-detroitCurrent*riverTime)*.033')
     .replace('mat2(.55,.835,-.835,.55)*p*.071','mat2(.55,.835,-.835,.55)*(p-detroitCurrent*riverTime)*.071')
     .replace('vec2 driftBI0=p+2.17*gustBI','vec2 driftBI0=p-detroitCurrent*biClock+2.17*gustBI')
     .replace('vec2 chopPBI=p+.78*gustBI','vec2 chopPBI=p-detroitCurrent*biClock+.78*gustBI')
     .replace('vec2 capPBI=p+.30*crossBI','vec2 capPBI=p-detroitCurrent*biClock+.30*crossBI');
  f=replaceRequired(f,'#include <color_fragment>',`#include <color_fragment>
float detroitPixelFootprint=max(length(dFdx(riverWorld.xz)),length(dFdy(riverWorld.xz)));
vec3 detroitLocalBoil=detroitPierBoil(riverWorld.xz,riverTime,detroitPixelFootprint);
// Retain the blue island body color. Sediment is strongest near the bank
// and below the waterline, leaving open-water reflections clear.
diffuseColor.rgb=mix(diffuseColor.rgb,detroitScatterColor,.14*detroitTurbidity);
diffuseColor.rgb=mix(diffuseColor.rgb,detroitFoamTint,detroitLocalBoil.z);
`);
  f=replaceRequired(f,'normal=normalize(mat3(viewMatrix)*vec3(wave.x,1.,wave.y));',capillaryGLSL+'\nnormal=normalize(mat3(viewMatrix)*vec3(wave.x,1.,wave.y));');
  f=f.replace('vec3(.5,.66,.65),clamp(washFoam','detroitFoamTint,clamp(washFoam');
  f=replaceRequired(f,'float fresnel=.025+.975*pow(',`float fresnel=${f0}+${f1}*pow(`);
  // Existing HDR photographic reflection must share the physical interface.
  f=f.replace('float f=pow(1.-clamp(dot(-incident,N),0.,1.),4.);',`float f=${f0}+${f1}*pow(1.-clamp(dot(-incident,N),0.,1.),5.);`)
    .replace('env*.56,.045+.76*f','env*.56,f')
    .replace('c+=vec3(3.8,3.1,2.2)*glint;','c+=vec3(3.8,3.1,2.2)*glint*detroitDirectSun;')
    .replace('.04+.74*angleWeight*angleWeight',`${f0}+${f1}*pow(clamp(angleWeight,0.,1.),2.5)`);
  shader.fragmentShader=DETROIT_PIER_BOIL_GLSL+f;
 };
 material.userData.detroitRiverRealism={ior:DETROIT_RIVER_IOR,f0:DETROIT_RIVER_F0,current:'authored',additionalPasses:0};
 material.needsUpdate=true;
}

/** CPU reference used for locality checks, never per-pixel/particle updates. */
export function nearestDetroitPier(map:Pick<ParkMap,'bridge'>,x:number,z:number){
 const b=map.bridge;if(!b||!Number.isFinite(x)||!Number.isFinite(z)||!(b.length>0))return null;
 const dx=b.b[0]-b.a[0],dz=b.b[1]-b.a[1],length=Math.hypot(dx,dz),n=Math.max(1,Math.floor(b.arches??19));
 if(!length||n<2)return null;
 const ax=dx/length,az=dz/length,along=(x-b.a[0])*ax+(z-b.a[1])*az,across=-(x-b.a[0])*az+(z-b.a[1])*ax;
 if(along<0||along>b.length||Math.abs(across)>65)return null;
 const index=Math.max(1,Math.min(n-1,Math.floor(along/(b.length/n)+.5)));
 return {index,x:b.a[0]+ax*index*b.length/n,z:b.a[1]+az*index*b.length/n};
}
