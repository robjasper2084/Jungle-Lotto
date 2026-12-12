import * as T from 'three';
import {DETROIT_RIVER_IOR,getDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';

export function createDetroitRiverUnderwater(scene:T.Scene){
 const environment=getDetroitRiverEnvironment(scene),{profile,current}=environment;
 const uniforms={riverAbsorption:{value:profile.absorption},riverScattering:{value:profile.scattering},
  riverScatterColor:{value:profile.scatterColor},riverDeepColor:{value:profile.deepColor},
  riverTurbidity:{value:profile.turbidity},riverAmbient:{value:1},riverSunlight:{value:0},
  riverSunInWater:{value:new T.Vector3(0,1,0)},riverCurrent:{value:current}};
 return {uniforms,update(){
  const {x,z}=environment.sunDirection;
  const sx=x/DETROIT_RIVER_IOR,sz=z/DETROIT_RIVER_IOR;
  // Snell refraction through the mean water plane. Direction points to the sun.
  uniforms.riverSunInWater.value.set(sx,Math.sqrt(Math.max(0,1-sx*sx-sz*sz)),sz);
  uniforms.riverTurbidity.value=profile.turbidity;
  uniforms.riverAmbient.value=.16+.84*environment.light;
  uniforms.riverSunlight.value=profile.sunlight;
 }};
}

export const DETROIT_RIVER_UNDERWATER_GLSL=`
uniform vec3 riverAbsorption,riverScattering,riverScatterColor,riverDeepColor,riverSunInWater;
uniform vec2 riverCurrent;
uniform float riverTurbidity,riverAmbient,riverSunlight;

vec3 riverSedimentHash(vec3 cell){
 vec3 p=fract(cell*vec3(.1031,.1030,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.xxy+p.yxx)*p.zyx);
}

// Visit at most three world-space cells. The grain centers move with the
// current and stay independent of the eye, ray origin and screen coordinates.
float riverSediment(vec3 origin,vec3 ray,float path,float extinction){
 const float cellWidth=.80;
 float limit=min(path,2.4);
 vec3 p=origin-vec3(riverCurrent.x,0.,riverCurrent.y)*waterTime*.35;
 vec3 cell=floor(p/cellWidth),raySign=sign(ray);
 vec3 inv=1./max(abs(ray),vec3(.0001)),stride=cellWidth*inv;
 vec3 edge=(cell+step(vec3(0.),ray))*cellWidth;
 vec3 boundary=mix(vec3(10000.),abs(edge-p)*inv,step(vec3(.0001),abs(ray)));
 float light=0.;
 for(int i=0;i<3;i++){
  vec3 hash=riverSedimentHash(cell);
  vec3 offset=(cell+.12+.76*hash)*cellWidth-p;
  float t=dot(offset,ray),radius=mix(.009,.024,hash.y);
  vec3 closest=offset-ray*t;
  float cover=1.-smoothstep(.12,1.,dot(closest,closest)/(radius*radius));
  float fade=smoothstep(.06,.20,t)*smoothstep(0.,.09,limit-t);
  light+=cover*fade*(.38+.62*hash.z)/(1.+extinction*t*t);
  float next=min(boundary.x,min(boundary.y,boundary.z));
  if(next>=limit)break;
  vec3 axis=step(boundary,vec3(next));
  cell+=axis*raySign;
  boundary+=axis*stride;
 }
 return min(light,1.);
}

vec3 riverShaft(vec3 origin,vec3 ray,float slope,float startDepth,float path,vec3 extinction){
 float reach=min(path,3.2),t=reach*.42;
 float depth=max(0.,startDepth-slope*t);
 if(depth>=3.2)return vec3(0.);
 float toSurface=depth/max(.20,dot(waterNormal,riverSunInWater));
 vec2 surface=(origin+ray*t+riverSunInWater*toSurface).xz;
 surface-=riverCurrent*waterTime*.20;
 float folds=sin(dot(surface,vec2(2.13,.83))+waterTime*.38)*sin(dot(surface,vec2(-.61,2.62))-waterTime*.29);
 float ribbon=smoothstep(.40,.91,folds);
 float facing=.35+.65*pow(max(0.,dot(ray,riverSunInWater)),4.);
 float fade=(1.-smoothstep(.65,3.2,depth))*(1.-exp(-reach));
 return vec3(.092,.091,.065)*exp(-extinction*(toSurface+t))*ribbon*facing*fade*riverSunlight;
}

vec3 detroitRiverUnderwater(vec3 color,vec3 delta,float path,float wet){
 if(path<=.005)return color;
 vec3 ray=delta/max(.0001,length(delta));
 float slope=dot(waterNormal,ray);
 // Above the critical angle, the underside reflects the river instead of
 // transmitting a second skyline. Only replace rays that actually exit.
 if(cameraDepth>0.&&slope>0.&&slope*length(delta)>cameraDepth){
  vec2 hit=(cameraWorld+ray*(cameraDepth/slope)).xz-riverCurrent*waterTime;
  float fold=sin(dot(hit,vec2(3.1,2.7))+waterTime*1.4)+.52*cos(dot(hit,vec2(5.6,-4.3))-waterTime*2.1);
  float critical=sqrt(1.-1./(waterIOR*waterIOR));
  float reflection=1.-smoothstep(critical-.04,critical+.04,slope+.055*fold);
  vec3 underside=riverScatterColor*riverAmbient*(.81+.17*fold);
  color=mix(color,underside,reflection);
 }
 float entry=cameraDepth<0.?cameraDepth/min(-.000001,slope):0.;
 vec3 origin=cameraWorld+ray*entry;
 float startDepth=max(0.,cameraDepth);
 // A broad, map-fixed variation layers over the weather-driven turbidity.
 vec2 reach=origin.xz+ray.xz*min(path*.5,3.);
 float silt=1.+.12*sin(dot(reach,vec2(.051,.037)));
 vec3 scattering=riverScattering*silt;
 vec3 extinction=riverAbsorption+scattering;
 vec3 transmission=exp(-extinction*path);
 float meanDepth=max(0.,startDepth-slope*path*.5);
 float downwelling=exp(-meanDepth*.65);
 vec3 ambient=mix(riverDeepColor,riverScatterColor,downwelling)*riverAmbient;
 vec3 scattered=ambient*(scattering/extinction)*(1.-transmission)*(1.32+.38*riverSunlight);
 float sediment=riverSediment(origin,ray,path,extinction.g)*mix(.025,.055,riverTurbidity)*riverAmbient*(.28+.72*downwelling);
 scattered+=vec3(1.,.93,.69)*sediment;
 if(riverSunlight>.001)scattered+=riverShaft(origin,ray,slope,startDepth,path,extinction);
 return mix(color,color*transmission+scattered,wet);
}
`;
