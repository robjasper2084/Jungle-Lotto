import * as T from 'three';
import {skyRadiance} from './volumetricSky.ts';
import {riverSwellSlopeGL} from './riverWaves.ts';
import {DETROIT_RIVER_IOR,getDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';

export function createDetroitRiverUnderwater(scene:T.Scene){
 const environment=getDetroitRiverEnvironment(scene),{profile,current}=environment;
 const uniforms={riverSky:skyRadiance.texture,riverSkyReady:skyRadiance.ready,
  surveyLeft:{value:new T.Vector3()},surveyRight:{value:new T.Vector3()},surveyAxis:{value:new T.Vector3()},surveyPower:{value:0},
  riverRippleMap:{value:environment.normalMap??null},riverRippleStrength:{value:0},riverSunDirection:{value:environment.sunDirection},
  riverAbsorption:{value:profile.absorption},riverScattering:{value:profile.scattering},
  riverScatterColor:{value:profile.scatterColor},riverDeepColor:{value:profile.deepColor},
  riverTurbidity:{value:profile.turbidity},riverAmbient:{value:1},riverSunlight:{value:0},
  riverSunInWater:{value:new T.Vector3(0,1,0)},riverCurrent:{value:current}};
 return {uniforms,update(survey?:{left:T.Object3D,right:T.Object3D,body:T.Object3D,power:number}){
  uniforms.surveyPower.value=survey?.power??0;
  if(survey&&survey.power>0){
   survey.left.getWorldPosition(uniforms.surveyLeft.value);
   survey.right.getWorldPosition(uniforms.surveyRight.value);
   uniforms.surveyAxis.value.set(0,-2,7).transformDirection(survey.body.matrixWorld);
  }
  uniforms.riverRippleMap.value=environment.normalMap??null;
  uniforms.riverRippleStrength.value=environment.normalMap ? .52 : 0;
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
uniform sampler2D riverRippleMap,riverSky;
uniform float riverRippleStrength,riverSkyReady;
uniform vec3 riverSunDirection;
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

// The ray first meets the underside of the river. Use the same normal
// texture and long swells as the topside, tied to the world as the hull turns.
vec3 riverInterfaceNormal(vec2 hit,float reach){
 vec2 p=hit;
 float riverTime=waterTime;
 ${riverSwellSlopeGL}
 vec2 warp=vec2(sin(dot(p,vec2(.011,.023))),sin(dot(p,vec2(-.019,.013))+1.7))*.55;
 vec2 uv1=mat2(.94,-.342,.342,.94)*p*.033+warp+vec2(riverTime*.016,-riverTime*.011);
 float lod=max(0.,log2(max(1.,reach*.35)));
 vec2 r1=textureLod(riverRippleMap,uv1,lod).rg*2.-1.;
 vec2 uv2=mat2(.55,.835,-.835,.55)*p*.071+warp.yx*.7+r1*.08+vec2(-riverTime*.012,riverTime*.008);
 vec2 r2=textureLod(riverRippleMap,uv2,lod+.5).rg*2.-1.;
 // Short wind chop should break the edge of the sky into small moving slivers.
 vec2 chopUV=mat2(.82,.57,-.57,.82)*p*.265+r1*.056+r2*.03+vec2(.036,.018)*riverTime;
 vec2 chop=textureLod(riverRippleMap,chopUV,lod+1.).rg*2.-1.;
 vec2 slope=swellSlope+(r1+.67*r2+.61*chop)*riverRippleStrength;
 return normalize(vec3(slope.x,1.,slope.y));
}

vec3 riverCeiling(vec3 ray,float reach){
 vec3 hit=cameraWorld+ray*reach;
 vec3 n=riverInterfaceNormal(hit.xz,reach);
 float incident=clamp(dot(n,ray),.0,1.);
 // Snell's window. Steeper facets admit the sky, grazing facets mirror
 // the riverbed. Both directions use the same moving interface normal.
 vec3 air=refract(ray,-n,waterIOR);
 float cos2=1.-waterIOR*waterIOR*(1.-incident*incident);
 float transmitted=sqrt(max(0.,cos2));
 float s=(waterIOR*incident-transmitted)/max(.001,waterIOR*incident+transmitted);
 float p=(incident-waterIOR*transmitted)/max(.001,incident+waterIOR*transmitted);
 float through=smoothstep(0.,.080,cos2)*(1.-.5*(s*s+p*p));
 vec3 sky=vec3(0.);
 if(through>.001){
  vec2 skyUV=vec2(atan(air.z,air.x)*.15915494+.5,asin(clamp(air.y,0.,1.))*.318309886+.5);
  vec3 daylight=mix(vec3(1.02,1.22,1.27),vec3(.36,.68,1.02),max(0.,air.y))*riverAmbient;
  sky=mix(daylight,textureLod(riverSky,skyUV,0.).rgb,riverSkyReady);
  float alignment=clamp(dot(air,riverSunDirection),0.,1.);
  sky+=riverSunlight*vec3(1.,.97,.84)*(.64*pow(alignment,26.)+3.7*pow(alignment,420.));
  // The extra path through the bright surface film filters the sky and
  // the refracted sun breaks up into glints on wind-facing wavelets.
  float light=clamp(.72+dot(n.xz,vec2(1.15,-.83))+.36*air.y,.42,1.35);
  sky*=vec3(.40,.77,.92)*light;
  sky+=vec3(.17,.26,.26)*riverSunlight*pow(max(0.,dot(n,riverSunInWater)),12.);
 }
 vec3 reflected=reflect(ray,n);
 float down=clamp(-reflected.y,0.,1.);
 vec3 mirror=mix(vec3(.016,.17,.225),vec3(.004,.039,.061),smoothstep(.03,.78,down));
 // Project a point on the reflected ray into the existing sharp scene.
 // Reject air and near occluders. Outside the frame use the deep water tint.
 vec4 projected=sourceProjection*sourceView*vec4(hit+reflected*4.5,1.);
 if(projected.w>.01){
  vec2 uv=projected.xy/projected.w*.5+.5;
  vec2 margin=min(uv,1.-uv);
  float edge=smoothstep(.0,.13,min(margin.x,margin.y));
  if(edge>0.){
   vec3 sampleAt=worldPoint(uv,min(textureLod(waterDepth,uv,0.).r,.99999));
   float valid=smoothstep(.06,.55,hit.y-sampleAt.y)*smoothstep(-.1,.6,dot(sampleAt-hit,ray));
   vec3 bounced=textureLod(waterColor,uv,0.).rgb;
   mirror=mix(mirror,vec3(.008,.075,.092)+min(bounced,vec3(1.))*vec3(.11,.36,.39),edge*valid*.80);
  }
 }
 float glancing=1.-smoothstep(.01,.30,down);
 float rim=1.-smoothstep(.01,.24,abs(cos2));
 mirror+=glancing*vec3(.044,.18,.21)+rim*vec3(.025,.10,.12);
 return mix(mirror*riverAmbient,sky,through);
}

// The lamp cones use the refracted, depth-tested point. A constant light
// count keeps all island shader programs valid when a lamp dims or toggles.
uniform vec3 surveyLeft,surveyRight,surveyAxis;
uniform float surveyPower;
float surveyCone(vec3 delta){
 float d2=max(.001,dot(delta,delta));
 float cone=smoothstep(.936,.994,dot(delta,surveyAxis)*inversesqrt(d2));
 return cone*(1.-smoothstep(81.,169.,d2))/(1.+.11*d2);
}
vec3 detroitRiverUnderwater(vec3 color,vec3 delta,float path,float wet){
 if(path<=.005)return color;
 if(surveyPower>0.){
  vec3 hit=cameraWorld+delta;
  float beam=surveyCone(hit-surveyLeft)+surveyCone(hit-surveyRight);
  color+=(color+.055)*vec3(.74,1.,1.08)*beam*surveyPower;
 }
 vec3 ray=delta/max(.0001,length(delta));
 float slope=dot(waterNormal,ray);
 // Do not tilt the distant horizon with a single wave under the eye.
 // Only replace background rays. Keep fish and the hull in front of the surface.
 if(cameraDepth>0.){
  slope=ray.y;
  float reach=cameraDepth/max(.00001,slope);
  path=min(45.,length(delta));
  if(slope>.00001&&reach<path){
   path=reach;
   color=riverCeiling(ray,reach);
  }
 }
 float entry=cameraDepth<0.?cameraDepth/min(-.000001,slope):0.;
 vec3 origin=cameraWorld+ray*entry;
 float startDepth=max(0.,cameraDepth);
 // A broad, map-fixed variation layers over the weather-driven turbidity.
 vec2 reach=origin.xz+ray.xz*min(path*.5,3.);
 float silt=1.+.12*sin(dot(reach,vec2(.051,.037)));
 // Clear-water viewing profile for submerged rides. Keep surface reflections,
 // the wet-path depth test and the original weather response independent.
 float density=.115+.10*riverTurbidity;
 vec3 scattering=riverScattering*silt*density;
 vec3 extinction=riverAbsorption*vec3(1.26,.84,.55)*density+scattering;
 // Let distant geometry disappear behind the schools without fogging the hull.
 vec3 transmission=exp(-extinction*(path+max(0.,path-15.)*1.8));
 float meanDepth=max(0.,startDepth-slope*path*.5);
 float downwelling=exp(-meanDepth*.28);
 vec3 deep=mix(riverDeepColor,vec3(.012,.095,.17),.89);
 vec3 shallows=mix(riverScatterColor,vec3(.04,.285,.365),.90);
 vec3 ambient=mix(deep,shallows,downwelling)*riverAmbient;
 vec3 scattered=ambient*(scattering/extinction)*(1.-transmission)*(1.32+.38*riverSunlight);
 float sediment=riverSediment(origin,ray,path,extinction.g)*mix(.003,.016,riverTurbidity)*riverAmbient*(.28+.72*downwelling);
 scattered+=vec3(1.,.93,.69)*sediment;
 if(riverSunlight>.001)scattered+=riverShaft(origin,ray,slope,startDepth,path,extinction);
 return mix(color,color*transmission+scattered,wet);
}
`;
