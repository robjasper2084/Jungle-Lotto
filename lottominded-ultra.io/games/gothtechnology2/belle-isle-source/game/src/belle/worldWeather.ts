import {allocatePrecipitation,type PrecipitationAllocation} from './snowPrecipitation.ts';
import * as T from 'three';
import type {ParkTerrain} from './terrain.ts';
import {WeatherAudio} from './weatherAudio.ts';
import {observationSettings,visibilityFog,snowIntensity,evolveSnow,type ObservedWeather} from './detroitObservedWeather.ts';
import {getWorldWeather,registerWorldWeather,unregisterWorldWeather} from './weatherRegistry.ts';
export {getWorldWeather,installWaterWeather} from './weatherRegistry.ts';
import {WeatherState,normalizeWeather,WEATHER_STORAGE_KEY,WEATHER_FIELD_GLSL,WEATHER_WIND_GLSL,type WeatherQuality,type WeatherSample,type WeatherSettings,type WeatherSnapshot,type WeatherUpdate} from './weatherState.ts';

type Shader=Parameters<T.Material['onBeforeCompile']>[0];
export function installWorldWeather(scene:T.Scene,terrain:ParkTerrain,liveEarthSurface=false):WorldWeather{
 const installed=getWorldWeather(scene);if(installed)return installed;
 const controller=new WorldWeather(scene,terrain,liveEarthSurface);registerWorldWeather(scene,controller);return controller;
}
const rainVertex=`
attribute vec4 weatherSeed;uniform vec3 weatherOrigin;uniform vec2 weatherWind;uniform float weatherTime,weatherRainCount,weatherSnowStrength;
varying vec2 rainUv;varying vec3 rainWorld;varying float precipitationSnow,snowFade;
${WEATHER_WIND_GLSL}
void main(){
 rainUv=uv;precipitationSnow=0.;snowFade=1.;
 // Snow takes the tail of the already allocated instance range; WebGL2
 // instanced draws supply gl_InstanceID. The rain branch retains its math.
 if(weatherSnowStrength>0.&&float(gl_InstanceID)>=weatherRainCount){
  precipitationSnow=1.;
  float fallRate=.06+weatherSeed.w*.04,age=fract(weatherSeed.y-weatherTime*fallRate);
  vec3 p=weatherOrigin+vec3(0.,age*25.-5.,0.);
  vec2 drift=weatherWindAtHeight(p.y)*(1.-age)/fallRate;
  vec2 local=mod((weatherSeed.xz-.5)*56.+drift+28.,56.)-28.;
  p.xz+=local+vec2(sin(weatherTime*1.3+weatherSeed.x*19.),cos(weatherTime*.9+weatherSeed.z*17.))*.16;
  float size=.035+.065*weatherSeed.w;
  vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  p+=(right*position.x+up*position.y)*size;
  snowFade=smoothstep(0.,.08,age)*(1.-smoothstep(.92,1.,age))*(1.-smoothstep(24.,28.,max(abs(local.x),abs(local.y))));
  rainWorld=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);return;
 }
 float age=fract(weatherSeed.y-weatherTime*(.72+weatherSeed.w*.25));
 vec3 p=weatherOrigin+vec3((weatherSeed.x-.5)*56.,age*25.-5.,(weatherSeed.z-.5)*56.);
 vec2 windHere=weatherWindAtHeight(p.y);p.xz+=windHere*(1.-age)*.55;
 vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
 p+=right*position.x*.025; p.y+=position.y*(.62+weatherSeed.w*.42);p.xz+=windHere*position.y*.025;
 rainWorld=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const rainFragment=`
uniform float belleWeatherRain,weatherNight,weatherFog,weatherSnowStrength;varying vec2 rainUv;varying vec3 rainWorld;varying float precipitationSnow,snowFade;
${WEATHER_FIELD_GLSL}
void main(){float d=length(rainWorld-cameraPosition);
 if(precipitationSnow>.5){
  vec2 q=rainUv*2.-1.;float r=dot(q,q);
  float alpha=(1.-smoothstep(.15,1.,r))*snowFade*mix(.48,.88,weatherSnowStrength)*(1.-smoothstep(16.,33.,d))*exp(-weatherFog*d);
  if(alpha<.008)discard;
  gl_FragColor=vec4(mix(vec3(.93,.96,1.),vec3(.42,.52,.66),weatherNight),alpha);
 }else{
  float alpha=(1.-abs(rainUv.x*2.-1.))*(1.-abs(rainUv.y*2.-1.));
  alpha*=belleWeatherRainAt(rainWorld.xz)*.42*(1.-smoothstep(16.,33.,d))*exp(-weatherFog*d);
  if(alpha<.008)discard;gl_FragColor=vec4(mix(vec3(.69,.79,.85),vec3(.36,.48,.61),weatherNight),alpha);
 }
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const airVertex=`
attribute vec4 weatherSeed;uniform vec3 weatherOrigin;uniform vec2 weatherWind;uniform float weatherTime,weatherAirborne;
varying vec2 mistUv;
${WEATHER_WIND_GLSL}
void main(){mistUv=uv;
 vec2 localWind=weatherWindAtHeight(weatherOrigin.y);float speed=length(localWind);vec2 direction=localWind/max(speed,.01);
 vec2 offset=fract(weatherSeed.xz+direction*weatherTime*(.006+weatherSeed.w*.004))*28.-14.;
 vec3 p=vec3(weatherOrigin.x+offset.x,weatherOrigin.y+mix(weatherSeed.y*2.1+.2,weatherSeed.y*8.-3.,weatherAirborne)+sin(weatherTime*.8+weatherSeed.w*19.)*.12,weatherOrigin.z+offset.y);
 float a=weatherSeed.w*6.283+weatherTime*(.35+speed*.04);vec2 local=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy;
 vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
 p+=right*local.x*.018+up*local.y*.018;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const airFragment=`varying vec2 mistUv;uniform float weatherNight;
void main(){vec2 q=mistUv*2.-1.;if(dot(q,q)>1.)discard;
 vec3 color=vec3(.65,.69,.68);color*=1.-weatherNight*.58;
 gl_FragColor=vec4(color,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
function seeds(count:number){const values=new Float32Array(count*4);let state=84377;for(let i=0;i<values.length;i++){state=(Math.imul(state,1664525)+1013904223)>>>0;values[i]=(state+.5)/4294967296;}return values;}
function poolGeometry(capacity:number){const plane=new T.PlaneGeometry(1,1),geometry=new T.InstancedBufferGeometry();geometry.index=plane.index;for(const[name,attribute]of Object.entries(plane.attributes))geometry.setAttribute(name,attribute);geometry.setAttribute('weatherSeed',new T.InstancedBufferAttribute(seeds(capacity),4));geometry.instanceCount=0;return geometry;}

export class WorldWeather{
 private scene:T.Scene;private terrain:ParkTerrain;
 private state:WeatherState;private frame:WeatherSnapshot;private manual:WeatherSettings;private observed:ObservedWeather|null=null;private snowCover=0;private disposed=false;private quality:WeatherQuality='automatic';private xr=false;
 private rain:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;private air:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;private bolt:T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
 private origin=new T.Vector3();private forward=new T.Vector3(0,0,-1);private airOrigin=new T.Vector3();private wind=new T.Vector2();private lastBolt=0;private prepared=false;
 private rainSubmitted=-1;private airSubmitted=-1;private boltSubmitted=-1;private coverageChecks=0;private lastExposure={x:Infinity,y:Infinity,z:Infinity,time:-Infinity,value:1};
 private lastAirGround={x:Infinity,z:Infinity,y:0};
 private waterHooks=new Map<T.Material,{compile:T.Material['onBeforeCompile'];key:T.Material['customProgramCacheKey'];hook:T.Material['onBeforeCompile']}>();
 readonly uniforms={belleWeatherRain:{value:0},belleRainRoadWetness:{value:0},belleWeatherFog:{value:0},belleWeatherMist:{value:0},belleWeatherTime:{value:0},belleWeatherDetail:{value:1},belleWeatherWind:{value:new T.Vector2()},belleWeatherFlash:{value:0},belleLiveSnowCover:{value:0}};
 private airborne={value:0};
 private snowRate={value:0};
 private precipitation:PrecipitationAllocation={rain:0,snow:0,total:0};
 private common={weatherRainCount:{value:0},weatherSnowStrength:this.snowRate,weatherOrigin:{value:this.origin},weatherWind:{value:this.wind},weatherTime:{value:0},weatherNight:{value:0},weatherFog:{value:0},belleWeatherRain:this.uniforms.belleWeatherRain};
 readonly liveEarthSurface:boolean;
 constructor(scene:T.Scene,terrain:ParkTerrain,liveEarthSurface=false){
  this.scene=scene;this.terrain=terrain;this.liveEarthSurface=liveEarthSurface;
  let saved:Partial<WeatherSettings>|null=null;try{if(typeof localStorage!=='undefined')saved=JSON.parse(localStorage.getItem(WEATHER_STORAGE_KEY)||'null');}catch{/* Defaults are usable without storage. */}
  this.state=new WeatherState(saved);this.manual=this.state.getSettings();this.frame=this.state.getSnapshot();
  this.rain=new T.Mesh(poolGeometry(720),new T.ShaderMaterial({uniforms:this.common,vertexShader:rainVertex,fragmentShader:rainFragment,transparent:true,depthWrite:false,side:T.DoubleSide}));
  this.air=new T.Mesh(poolGeometry(64),new T.ShaderMaterial({uniforms:{...this.common,weatherOrigin:{value:this.airOrigin},weatherAirborne:this.airborne},vertexShader:airVertex,fragmentShader:airFragment,depthWrite:true,side:T.DoubleSide}));
  const boltGeometry=new T.BufferGeometry();boltGeometry.setAttribute('position',new T.BufferAttribute(new Float32Array(13*4*3),3).setUsage(T.DynamicDrawUsage));
  const boltIndices:number[]=[];for(let segment=0;segment<12;segment++)for(let side=0;side<4;side++){const a=segment*4+side,b=segment*4+(side+1)%4;boltIndices.push(a,b,a+4,b,b+4,a+4);}boltGeometry.setIndex(boltIndices);
  this.bolt=new T.Mesh(boltGeometry,new T.MeshBasicMaterial({color:0xc6d7e9,transparent:true,opacity:0,depthWrite:false,toneMapped:true,side:T.DoubleSide}));
  for(const [mesh,name]of [[this.rain,'Localized weather rain'],[this.air,'Windborne mist particles'],[this.bolt,'Distant weather lightning']] as const){mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=20;scene.add(mesh);}
  this.rain.onBeforeRender=(_r,_s,camera)=>{camera.getWorldPosition(this.origin);this.rainSubmitted=this.frame.sequence;};
  this.air.onBeforeRender=()=>{this.airSubmitted=this.frame.sequence;};this.bolt.onBeforeRender=()=>{this.boltSubmitted=this.frame.sequence;};
  if(typeof window!=='undefined')window.addEventListener('pagehide',this.pagehide);
  this.syncUniforms();
 }
 private pagehide=(event:PageTransitionEvent)=>{if(!event.persisted)this.dispose();};
 configure(next:Partial<WeatherSettings>){if(this.disposed)return;this.manual=normalizeWeather({...this.manual,...next});this.applyEffective();try{if(typeof localStorage!=='undefined')localStorage.setItem(WEATHER_STORAGE_KEY,JSON.stringify(this.manual));}catch{/* Local preferences are optional. */}}
 private applyEffective(){this.state.configure({...this.manual,...(this.observed?observationSettings(this.observed):{})});this.frame=this.state.getSnapshot();this.syncUniforms();}
 setLiveObservation(next:ObservedWeather|null){if(this.disposed||this.observed===next)return;this.observed=next;this.applyEffective();}
 clearLiveObservation(){if(this.disposed||(!this.observed&&this.snowCover===0))return;this.observed=null;this.snowCover=0;this.applyEffective();}
 getSettings(){return this.state.getSettings();}
 getSnapshot():WeatherSnapshot{return {...this.frame};}
 createAudio(context:AudioContext,noise:AudioBuffer){return new WeatherAudio(context,noise);}
 getListener(){return{x:this.origin.x,y:this.origin.y,z:this.origin.z,forwardX:this.forward.x,forwardZ:this.forward.z};}
 update(dt:number,input:WeatherUpdate){
  if(this.disposed)return;
  const foreground=typeof document==='undefined'||(!document.hidden&&document.hasFocus()&&!document.querySelector('dialog[open]'));
  this.quality=input.quality;this.xr=!!input.xr;
  this.frame=this.state.update(dt,{...input,running:input.running&&foreground});if(this.frame.running&&this.liveEarthSurface)this.snowCover=evolveSnow(this.snowCover,this.observed,dt);this.syncUniforms();
  if(!this.frame.running||this.frame.reducedMotion||this.xr){this.rain.visible=false;this.air.visible=false;this.bolt.visible=false;}
 }
 private syncUniforms(){
  const f=this.frame;this.uniforms.belleWeatherRain.value=f.rain;this.uniforms.belleRainRoadWetness.value=f.wetness;
  this.uniforms.belleWeatherFog.value=Math.max(f.fogDensity,visibilityFog(this.observed?.visibility??null)??0);this.uniforms.belleLiveSnowCover.value=this.snowCover;this.snowRate.value=this.liveEarthSurface?snowIntensity(this.observed):0;this.uniforms.belleWeatherMist.value=f.mist;this.uniforms.belleWeatherTime.value=f.visualTime;this.uniforms.belleWeatherDetail.value=this.quality==='smooth'||this.xr?0:1;
  // A frozen visual clock must also retain its wind coefficient: gusts continue
  // in the physical sample under reduced motion but must not move mist/rigging.
  if(f.running&&!f.reducedMotion)this.uniforms.belleWeatherWind.value.set(f.windX,f.windZ);
  this.uniforms.belleWeatherFlash.value=f.lightning;
  this.wind.copy(this.uniforms.belleWeatherWind.value);this.common.weatherTime.value=f.visualTime;this.common.weatherNight.value=f.night;this.common.weatherFog.value=this.uniforms.belleWeatherFog.value;
 }
 sample(x:number,y:number,z:number,out?:WeatherSample):WeatherSample{return sampleWeatherLocal(this.frame,x,y,z,out);}
 /** One bounded overhead query near the camera, cached between view movements. */
 private exposure(x:number,y:number,z:number){
  const old=this.lastExposure,t=this.frame.simulationTime;
  if(Math.hypot(x-old.x,z-old.z)<2&&Math.abs(y-old.y)<1&&t-old.time<.5)return old.value;
  let value=1;
  if(typeof this.terrain.raycastFlight==='function'){this.coverageChecks++;const hit=this.terrain.raycastFlight({x,y:y+.15,z},{x:0,y:1,z:0},35,.08);if(hit!==null)value=0;}
  this.lastExposure={x,y,z,time:t,value};return value;
 }
 prepareView(camera:T.Camera,quality:string=this.quality){
  if(this.disposed)return;this.quality=quality==='smooth'?'smooth':quality==='high'?'high':'automatic';this.syncUniforms();
  camera.getWorldPosition(this.origin);camera.getWorldDirection(this.forward);const local=this.sample(this.origin.x,this.origin.y,this.origin.z),exposure=this.exposure(this.origin.x,this.origin.y,this.origin.z);
  const active=this.frame.running&&!this.frame.reducedMotion&&!this.xr,settings=this.state.getSettings();
  const counts=allocatePrecipitation(local.rain,this.snowRate.value,this.quality,active&&exposure>0,this.precipitation);
  this.common.weatherRainCount.value=counts.rain;
  this.rain.geometry.instanceCount=counts.total;this.rain.visible=counts.total>0;
  const ground=this.lastAirGround;if(Math.hypot(this.origin.x-ground.x,this.origin.z-ground.z)>5){ground.x=this.origin.x;ground.z=this.origin.z;ground.y=this.terrain.height?.(ground.x,ground.z)??0;}
  const onLand=typeof this.terrain.land!=='function'||this.terrain.land(this.origin.x,this.origin.z,0);
  this.airborne.value=this.origin.y-ground.y>=9||!onLand?1:0;this.airOrigin.set(this.origin.x,this.airborne.value?this.origin.y:ground.y,this.origin.z);
  const airCount=active&&settings.particles&&exposure>0&&(onLand||this.airborne.value>0)&&settings.windSpeed>.25?(this.quality==='smooth'?18:64)*(this.airborne.value?1:0.5):0;
  this.air.geometry.instanceCount=airCount;this.air.visible=airCount>0;
  this.bolt.visible=active&&this.frame.lightning>.002;this.bolt.material.opacity=this.frame.lightning*.8;
  if(this.frame.lightningEventId!==this.lastBolt){
   this.lastBolt=this.frame.lightningEventId;const f=this.frame,array=this.bolt.geometry.getAttribute('position') as T.BufferAttribute;
   for(let j=0;j<=12;j++)for(let side=0;side<4;side++){const t=j/12,radius=2.2*(1-t)+.25,angle=side*Math.PI/2;array.setXYZ(j*4+side,f.lightningX+Math.sin(j*2.17+this.lastBolt)*9*Math.sin(t*Math.PI)+Math.cos(angle)*radius,f.lightningY*(1-t)+3*t,f.lightningZ+Math.cos(j*1.71+this.lastBolt)*7*Math.sin(t*Math.PI)+Math.sin(angle)*radius);}array.needsUpdate=true;
  }
 }
 /** Compile fixed effect programs before active evidence. No render target or render. */
 async prepare(renderer:T.WebGLRenderer,camera:T.Camera){
  if(this.prepared||this.disposed)return;this.prepared=true;
  const effects=new T.Group();effects.name='Weather program preparation';
  // Compile only the three new owners against the existing scene's lighting.
  // Clones share their materials without reparenting or changing live pools.
  for(const mesh of [this.rain,this.air,this.bolt]){const clone=mesh.clone(false);clone.visible=true;effects.add(clone);}
  try{await renderer.compileAsync(effects,camera,this.scene);}
  catch(error){this.prepared=false;throw error;}
  finally{effects.clear();}
 }
 getDiagnostics(){const f=this.frame,r=this.rain.visible?this.rain.geometry.instanceCount:0,a=this.air.visible?this.air.geometry.instanceCount:0,b=this.bolt.visible?12:0;return{sequence:f.sequence,quality:this.quality,rain:{capacity:720,active:r?this.precipitation.rain:0,draws:r&&this.precipitation.rain?1:0,maxDraws:1,submitted:this.rainSubmitted===f.sequence},snow:{active:r?this.precipitation.snow:0,estimatedStrength:this.snowRate.value,sharedDraw:true},precipitation:{capacity:720,active:r,draws:r?1:0,maxDraws:1,submitted:this.rainSubmitted===f.sequence},air:{capacity:64,active:a,leaves:0,aerosols:a,altitude:this.origin.y,draws:a?1:0,maxDraws:1,submitted:this.airSubmitted===f.sequence},lightning:{capacity:12,active:b,triangles:b?96:0,draws:b?1:0,maxDraws:1,submitted:this.boltSubmitted===f.sequence},draws:Number(r>0)+Number(a>0)+Number(b>0),maxDraws:3,triangles:(r+a)*2+(b?96:0),waterMaterials:this.waterHooks.size,coverageChecks:this.coverageChecks,reflectionTargets:0,prepared:this.prepared,disposed:this.disposed};}
 installWater(material:T.Material,kind:'river'|'lagoon'|'calm'){
  if(this.disposed||this.waterHooks.has(material))return;
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey,identity=key.call(material),owner=this;
  const hook:T.Material['onBeforeCompile']=function(this:T.Material,shader,renderer){compile.call(this,shader,renderer);owner.waterShader(shader,kind);};
  material.onBeforeCompile=hook;material.customProgramCacheKey=()=>identity+'|local-weather-water-v1-'+kind;material.needsUpdate=true;
  this.waterHooks.set(material,{compile,key,hook});
 }
 private waterShader(shader:Shader,kind:'river'|'lagoon'|'calm'){
  Object.assign(shader.uniforms,this.uniforms);
  if(shader.fragmentShader.includes('vec2 belleRainRipple('))return;
  const position=kind==='calm'?'belleWeatherWaterWorld':'riverWorld';
  if(kind==='calm'){
   shader.vertexShader='varying vec3 belleWeatherWaterWorld;\n'+shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nbelleWeatherWaterWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
   shader.fragmentShader='varying vec3 belleWeatherWaterWorld;\n'+shader.fragmentShader;
  }
  shader.fragmentShader=`uniform float belleWeatherRain,belleWeatherTime,belleWeatherDetail,belleWeatherFog,belleWeatherMist;\n${WEATHER_FIELD_GLSL}\n${RAIN_RIPPLE_GLSL}\n`+shader.fragmentShader;
  if(kind!=='calm')shader.fragmentShader=shader.fragmentShader.replace('normal=normalize(mat3(viewMatrix)*vec3(wave.x,1.,wave.y));','wave+=belleRainRipple(riverWorld.xz,length(cameraPosition-riverWorld));\nnormal=normalize(mat3(viewMatrix)*vec3(wave.x,1.,wave.y));');
  else{
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>\nfloat belleRainRing=length(belleRainRipple(${position}.xz,length(cameraPosition-${position})));\ndiffuseColor.rgb+=vec3(.10,.13,.13)*min(.20,belleRainRing*1.7);`);
   // Smooth's unlit water does not pass through WorldAtmosphere. Compose its
   // existing fog in place so Authentic's legacy density override cannot erase it.
   shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`#ifdef USE_FOG
    #ifdef FOG_EXP2
     float weatherWaterDistance=length(cameraPosition-belleWeatherWaterWorld);
     float weatherWaterColumn=.24+.76*(exp(-max(0.,cameraPosition.y)/140.)+4.*exp(-(max(0.,cameraPosition.y)+max(0.,belleWeatherWaterWorld.y))/280.)+exp(-max(0.,belleWeatherWaterWorld.y)/140.))/6.;
     float weatherWaterOptical=max(fogDensity,belleWeatherFog)*weatherWaterDistance*weatherWaterColumn;
     float weatherWaterFog=1.-exp(-weatherWaterOptical*weatherWaterOptical);
    #else
     float weatherWaterFog=smoothstep(fogNear,fogFar,vFogDepth);
    #endif
    gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,weatherWaterFog);
   #endif`);
  }
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;if(typeof window!=='undefined')window.removeEventListener('pagehide',this.pagehide);
  for(const mesh of[this.rain,this.air,this.bolt]){this.scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
  for(const[material,old]of this.waterHooks)if(material.onBeforeCompile===old.hook){material.onBeforeCompile=old.compile;material.customProgramCacheKey=old.key;material.needsUpdate=true;}
  this.waterHooks.clear();unregisterWorldWeather(this.scene,this);
 }
}
// Kept outside the controller so material and vessel samples have exactly one field.
import {sampleWeather as sampleWeatherLocal} from './weatherState.ts';
const RAIN_RIPPLE_GLSL=`
vec2 belleRainRipple(vec2 p,float distanceToEye){
 if(belleWeatherRain<.001||distanceToEye>72.)return vec2(0.);
 float intensity=belleWeatherRainAt(p);if(intensity<.001)return vec2(0.);
 vec2 cell=floor(p*1.2),uv=fract(p*1.2)-.5;
 float seed=fract(sin(dot(cell,vec2(12.91,78.23)))*43758.54);
 float age=fract(belleWeatherTime*(.7+intensity*.9)+seed),radius=length(uv);
 float ring=radius-age*.43,envelope=exp(-abs(ring)*48.)*(1.-age)*(1.-smoothstep(.30,.48,radius));
 return uv/max(.025,radius)*sin(ring*80.)*envelope*intensity*.055*(1.-smoothstep(24.,72.,distanceToEye));
}`;
