import {LiveCloudMotion} from './liveCloudMotion.ts';
import {sampleLiveAtmosphere} from './liveAtmosphereProfile.ts';
import {REFERENCE_STYLE,SUNSET_REFERENCE} from './sunsetReferencePolicy.ts';
import {DetroitLiveClock,DetroitCloudObservations,cloudTransition} from './detroitLiveEarth.ts';
import {ART_STYLE_IDS,ART_DIRECTIONS,ART_STYLE_KEY,ART_ROAD_WETNESS,normalizeArtStyle,artStyleSkyPreset,type ArtStyleId} from './artDirection.ts';
import {VolumetricSky,skyRadiance} from './volumetricSky.ts';
import {dressDetroitSkyline} from './skylineMaterials.ts';
import {boundedSkyProbe} from './skyProbe.ts';
import {getWorldWeather} from './weatherRegistry.ts';
import {DETROIT_RIVER_REALISM_ENABLED,setDetroitRiverLighting} from './detroitRiverEnvironment.ts';

import * as T from 'three';
import {ShadowMapCadence,directionalShadowResolution,islandRenderOrder,softwareWebGLRenderer,type WorldPerformanceTier} from './worldPerformancePolicy.ts';
import {yieldStartupTask} from './startupWork.ts';
import {BroaderPresentation} from './broaderPresentation.ts';
import {defaultTracedSky,tracedSkyEnabled} from './presentationPolicy.ts';
import {sunsetPhotoGrade} from './photoReferenceGrade.ts';
import {DirectionalShadowPlacement} from './directionalShadowPlacement.ts';
import {livingSkyFragment,cloudLightFactor} from './skyAtmosphere.ts';
import {SkyLife} from './skyLife.ts';
import {skyFillIntensity} from './visualPolishPolicy.ts';
import {STARTUP_SKIES,startupSkyLook,startupSun} from './startupSky.ts';
import {moonDirection,meteorFrame} from './nightSky.ts';
import {riverSkyGL,dayClouds} from './riverDay.mjs';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {normalizeSky,skyKeyBlend,sunDirection,smooth,islandHazeDensity,SKY_KEYS,cloudShape,type CloudShape,type SkySettings} from './skyModel.ts';
import {SharedSkyEnvironment,type SkyEnvironment} from './skyEnvironment.ts';
import {CatalogStarField} from './catalogStarField.ts';
import {StarCalendar,detroitToday,detroitCivilToUtc} from './starCalendar.ts';
import {REAL_LOCATION_ORIGIN,REAL_LOCATION_METRES_PER_DEGREE} from './realLocation.ts';
import starCatalog from './data/nakedEyeStars.json' with {type:'json'};

// Lightweight cloud field remains available as an explicitly selected fallback.
function cloudTexture(){
 const size=512,pixels=new Uint8Array(size*size*4);
 const hash=(x:number,y:number)=>{let n=Math.imul(x,374761393)^Math.imul(y,668265263);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;};
 const noise=(x:number,y:number,n:number)=>{let ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;u=u*u*(3-2*u);v=v*v*(3-2*v);const h=(a:number,b:number)=>hash((a+n)%n,(b+n)%n);return T.MathUtils.lerp(T.MathUtils.lerp(h(ix,iy),h(ix+1,iy),u),T.MathUtils.lerp(h(ix,iy+1),h(ix+1,iy+1),u),v);};
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){let f=0,amp=.55;for(let o=0;o<5;o++){const n=8<<o;f+=noise(x/size*n,y/size*n,n)*amp;amp*=.5;}const i=(y*size+x)*4;pixels[i]=Math.round(f*255);pixels[i+1]=Math.round(noise(x/size*64,y/size*64,64)*255);pixels[i+2]=Math.round(noise(x/size*128,y/size*128,128)*255);pixels[i+3]=255;}
 const texture=new T.DataTexture(pixels,size,size);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;return texture;
}
const fragment=`
uniform vec3 zenith,horizon,warm,cloudColor,sunColor,sunDirection,moonDirection,meteorHead,meteorTail;
uniform sampler2D cloudNoise,volumeRadiance;
uniform float volumeReady;
uniform vec2 liveCloudOffset;
uniform float cloudTime,coverage,density,stretch,cloudScale,overcast,daylight,night,meteorOpacity,startupRipples,startupSunset,liveLunar,lunarIllumination;
varying vec3 skyDirection;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
 vec3 d=normalize(skyDirection);float h=max(0.,d.y),towardSun=pow(max(0.,dot(normalize(vec3(d.x,.001,d.z)),normalize(vec3(sunDirection.x,.001,sunDirection.z)))),3.);
 vec3 color=mix(horizon,zenith,pow(smoothstep(-.045,.85,d.y),.52));
 float dusk=1.-smoothstep(.04,.48,abs(sunDirection.y));
 color=mix(color,warm,towardSun*exp(-h*4.5)*(.18+.72*dusk));
 // Broad but bounded Mie scattering softens the solar horizon in the reference.
 // Reuses the existing sun vector; no new texture samples or fullscreen passes.
 float photoScatter=(1.-smoothstep(.11,.45,abs(sunDirection.y)))*smoothstep(-.055,.025,sunDirection.y);
 color+=sunColor*pow(max(0.,dot(d,sunDirection)),16.)*photoScatter*.12*exp(-h*2.8)*(1.-overcast*.55);
 // Photo-reference sunset: red at the skyline, amber above it, blue-grey overhead.
 if(startupSunset>.001){
  vec3 bands=mix(horizon,warm,smoothstep(.004,.055,h));
  bands=mix(bands,zenith,smoothstep(.055,.25,h));
  color=mix(color,bands,startupSunset);
 }
 float sunDot=dot(d,sunDirection),disc=smoothstep(cos(.0068),cos(.0057),sunDot)*smoothstep(-.04,.015,sunDirection.y);
 float halo=pow(max(0.,sunDot),80.)*.22+pow(max(0.,sunDot),900.)*.3;
 color+=sunColor*(halo+disc*5.)*smoothstep(-.05,.025,sunDirection.y);
 float cover=0.;

 if(volumeReady<.5&&d.y>-.02&&coverage>.001){
  // Perspective-compressed lower banks and a separate high cirrus layer.
  vec2 uv=d.xz/(max(.045,d.y)+.105)*.22*cloudScale;
  uv=mat2(.94,-.342,.342,.94)*uv;uv.x/=sqrt(stretch);
  vec2 drift=vec2(cloudTime*.00028,cloudTime*.00011);
  vec4 broad=texture2D(cloudNoise,uv*.44+drift*.55);
  vec4 n=texture2D(cloudNoise,uv+drift+vec2(broad.g,broad.b)*.055);
  vec4 detail=texture2D(cloudNoise,uv*3.17-drift*.4+vec2(.31,.62));
  float field=n.r*.73+broad.r*.18+detail.r*.09;
  float threshold=mix(.76,.34,coverage);
  float thickness=smoothstep(threshold-.055,threshold+.13,field);
  float horizonFade=smoothstep(.015,.10,d.y);
  cover=thickness*density*horizonFade;
  vec2 lightOffset=normalize(sunDirection.xz+vec2(.001))*.022;
  float litField=texture2D(cloudNoise,uv+drift+lightOffset).r;
  float edgeLight=clamp((n.r-litField)*8.+.50,0.,1.);
  float volume=clamp((field-threshold)*3.2+detail.g*.12,0.,1.);
  vec3 cloudShadow=mix(cloudColor*.47,vec3(.105,.135,.19),.23*daylight);
  vec3 cloudLight=cloudColor*(.92+edgeLight*.48);
  vec3 shade=mix(cloudShadow,cloudLight,clamp(edgeLight*.5+volume*.62,0.,1.));
  // Warm undersides and a narrow silver lining around sunlit cloud edges.
  float silver=pow(max(0.,sunDot),6.)*pow(1.-thickness,2.)*thickness*5.;
  shade+=sunColor*silver*(.25+.8*daylight);
  shade=mix(shade,warm*(.75+edgeLight*.45),towardSun*dusk*(.38+.25*edgeLight));
  color=mix(color,shade,cover);
  vec2 highUV=mat2(.86,-.50,.50,.86)*(d.xz/(max(.07,d.y)+.16));
  vec4 wisps=texture2D(cloudNoise,highUV*vec2(.075,.64)+drift*.24);
  float ripple=texture2D(cloudNoise,highUV*vec2(.32,1.7)+wisps.gb*.12).g;
  float veil=smoothstep(.43,.69,wisps.r+(.5-ripple)*.12)*(.13+.18*coverage)*density*horizonFade;
  vec3 highColor=mix(cloudColor,warm,towardSun*dusk*.6)*(.82+wisps.g*.35);
  color=mix(color,highColor,veil*(1.-cover*.7));
  cover=clamp(cover+veil*(1.-cover),0.,1.);
 }
 // Light shafts are a bounded analytic scattering approximation, not hardware ray tracing.
 if(volumeReady<.5&&dusk>.1&&d.y>0.&&sunDirection.y>-.035){
  vec3 right=normalize(cross(sunDirection,vec3(0.,1.,0.))),up=cross(right,sunDirection);
  float angle=atan(dot(d,up),dot(d,right));float streak=pow(max(0.,sin(angle*17.+texture2D(cloudNoise,vec2(angle*.13,cloudTime*.0001)).r*5.)),9.);
  color+=sunColor*streak*pow(max(0.,sunDot),22.)*dusk*(1.-cover)*.055;
 }
 if(volumeReady>.5){vec2 panorama=vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.318309886+.5);vec4 traced=texture2D(volumeRadiance,panorama);color=traced.rgb;cover=traced.a;}
 // Stars, lunar terrain and brief meteors share the cloud occlusion.
 if(night>.01&&d.y>0.){
  // The catalog point layer owns star positions and shares this cloud field.
  float moonDot=dot(d,moonDirection),radius=.009;
  float edge=max(fwidth(moonDot),.000001),moon=smoothstep(cos(radius)-edge,cos(radius)+edge,moonDot);
  vec3 moonRight=normalize(cross(moonDirection,vec3(0.,1.,0.))),moonUp=cross(moonRight,moonDirection);
  vec2 m=vec2(dot(d,moonRight),dot(d,moonUp))/radius;
  float terrain=texture2D(cloudNoise,m*.21+vec2(.31,.67)).r;
  float maria=smoothstep(.41,.59,terrain);
  float crater=texture2D(cloudNoise,m*.87+vec2(.62,.13)).g;
  float sphere=sqrt(max(0.,1.-dot(m,m))),phase=smoothstep(-.34,.15,m.x*.28+sphere*.86);
  if(liveLunar>.5){vec3 surface=moonRight*m.x+moonUp*m.y-moonDirection*sphere;phase=smoothstep(-.025,.025,dot(surface,sunDirection));}
  vec3 lunar=vec3(.82,.81,.76)*mix(.43,1.,maria)*(.87+.20*crater)*(.65+.35*sphere)*phase;
  float halo=pow(max(0.,moonDot),420.)*.025+pow(max(0.,moonDot),3500.)*.035;
  if(liveLunar>.5){moon*=smoothstep(-.005,.025,moonDirection.y);halo*=lunarIllumination*smoothstep(-.005,.025,moonDirection.y);}
  color+=(lunar*moon*1.55+vec3(.49,.55,.64)*halo)*night*(1.-cover);
  if(meteorOpacity>.001){
   vec3 segment=meteorHead-meteorTail;float t=clamp(dot(d-meteorTail,segment)/max(dot(segment,segment),.000001),0.,1.);
   float dist=length(d-normalize(meteorTail+segment*t)),aa=max(length(fwidth(d))*.6,.00015);
   float trail=(1.-smoothstep(.00025,.0006+aa,dist))*pow(t,1.5);
   float head=1.-smoothstep(.00035,.0011+aa,length(d-meteorHead));
   color+=vec3(.68,.78,1.)*(trail*.65+head)*meteorOpacity*(1.-cover);
  }
 }
 color=mix(color,horizon,(1.-smoothstep(-.13,0.,d.y)));
 gl_FragColor=vec4(max(color,vec3(0.)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export async function createIslandSky(scene:T.Scene,renderer:T.WebGLRenderer,status:(s:string)=>void){
 let settings=normalizeSky(null);try{settings=normalizeSky(JSON.parse(localStorage.getItem('belle-isle-sky-v1')||'null'));}catch{/* defaults */}
 let artStyle:ArtStyleId='authentic';try{artStyle=normalizeArtStyle(localStorage.getItem(ART_STYLE_KEY));}catch{/* defaults */}
 // Optional fixed Gold Cup look. User changes and shared sessions take precedence.
 let goldLight=new URLSearchParams(location.search).get('daylight')==='1';
 if(goldLight){artStyle='authentic';settings={...settings,hour:14,cycle:false,clouds:'scattered'};}
 const starCalendar=new StarCalendar(settings.date??detroitToday(),settings.hour,settings.utcMs);
 settings={...settings,date:starCalendar.date,hour:starCalendar.hour};
 let skyFrame=0,lastVolumeFrame=-1;let titlePreview=false,previewIndex=0;let hour=settings.hour,cloudClock=0,skyClock=0,reduceMotion=false,shadowQuality=true,quality='automatic';
 const sharedEnvironment=new SharedSkyEnvironment();
 const liveClock=new DetroitLiveClock(),liveWeather=new DetroitCloudObservations();
 const cloudMotion=new LiveCloudMotion(),volumeWindOffset=new T.Vector2();
 const observedWind:{speed:number|null;fromDegrees:number|null}={speed:null,fromDegrees:null};
 const liveProfile={daylight:0,night:0,solarIntensity:0,lunarIntensity:0,hazeDensity:0};
 let stationEnabled=true;
 const liveQuery=new URLSearchParams(location.search),liveAllowed=!SUNSET_REFERENCE&&!liveQuery.has('gds-photo');
 let liveSelected=liveAllowed&&liveQuery.get('liveEarth')==='1'&&!goldLight;
 let liveCloud:CloudShape|undefined,liveCloudTarget:CloudShape|undefined,liveCloudTime=-Infinity,liveCloudMode:SkySettings['clouds']|undefined;
 const liveAvailable=()=>liveSelected&&!goldLight&&!sharedEnvironment.active;
 const liveActive=()=>liveAvailable()&&!titlePreview;
 // The opt-in station fetch need not wait for the first playable frame.
 // Keep the authored title sky; the report is only applied in exploration.
 if(liveAvailable()&&!document.hidden)liveWeather.poll(Date.now());
 const clearLiveCloud=()=>{cloudMotion.reset();liveCloud=undefined;liveCloudTarget=undefined;liveCloudTime=-Infinity;liveCloudMode=undefined;if(scene.userData.detroitLiveMonth!==undefined){delete scene.userData.detroitLiveMonth;getWorldWeather(scene)?.clearLiveObservation();}};
 const setLiveEarth=(enabled:boolean)=>{liveSelected=enabled&&liveAllowed;if(liveSelected)goldLight=false;else{liveWeather.cancel();clearLiveCloud();}};
 const setLiveWeather=(enabled:boolean)=>{
  stationEnabled=enabled;
  if(!enabled){liveWeather.cancel();cloudMotion.reset();getWorldWeather(scene)?.clearLiveObservation();}
 };
 const liveStatus=()=>!liveAllowed?'Live Earth is disabled for the fixed reference review':liveSelected?(sharedEnvironment.active?'Room sky takes precedence':titlePreview?'Live Detroit sky begins when exploring':!stationEnabled?'Detroit time with manual weather':liveWeather.status(Date.now())+(getWorldWeather(scene)?'':' · full precipitation needs Live Earth reload')):'Cinematic time and weather';
 const dayProbe=scene.userData.dayProbe={islandDayHDR:{value:null as T.DataTexture|null},islandPhoto:{value:0}};
 const uniforms={...dayProbe,liveCloudOffset:{value:new T.Vector2()},cloudDetail:{value:null as T.Texture|null},cloudDetailReady:{value:0},volumeRadiance:skyRadiance.texture,volumeReady:skyRadiance.ready,startupRipples:{value:0},startupSunset:{value:0},zenith:{value:new T.Color()},horizon:{value:new T.Color()},warm:{value:new T.Color()},cloudColor:{value:new T.Color()},sunColor:{value:new T.Color()},sunDirection:{value:new T.Vector3()},moonDirection:{value:new T.Vector3()},liveLunar:{value:0},lunarIllumination:{value:1},meteorHead:{value:new T.Vector3()},meteorTail:{value:new T.Vector3()},meteorOpacity:{value:0},cloudNoise:{value:cloudTexture()},cloudTime:{value:0},coverage:{value:0},density:{value:0},stretch:{value:1},cloudScale:{value:1},overcast:{value:0},daylight:{value:1},night:{value:0}};
 const sky=new T.Mesh(new T.SphereGeometry(1,32,16),new T.ShaderMaterial({uniforms,side:T.BackSide,depthWrite:false,depthFunc:T.LessEqualDepth,vertexShader:'varying vec3 skyDirection;void main(){skyDirection=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',fragmentShader:'uniform sampler2D cloudDetail;uniform float cloudDetailReady;\n'+riverSkyGL+livingSkyFragment(fragment).replace('gl_FragColor=vec4(max(color',dayClouds+'gl_FragColor=vec4(max(color')}));sky.material.toneMapped=true;sky.name='Belle Isle changing sky';sky.scale.setScalar(9000);sky.frustumCulled=false;sky.renderOrder=islandRenderOrder.sky;scene.add(sky);scene.background=null;
 const catalogStars=new CatalogStarField(scene,renderer,uniforms,starCatalog.stars);

 const hemi=new T.HemisphereLight(0xd5e8f8,0x63513a,1.3),key=new T.DirectionalLight(0xffdfb0,2.1);key.castShadow=true;key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-55,right:55,top:55,bottom:-55,near:.1,far:450});key.shadow.bias=-.0003;key.shadow.normalBias=.035;scene.add(hemi,key,key.target);scene.fog=new T.FogExp2(0xb8c4c9,.00007);
 // The initial HDR remains a fallback; bounded sky-only probes follow live weather.
 try{
  status('Preparing sky reflections');const hdr=await new HDRLoader().setDataType(T.HalfFloatType).loadAsync('./belle/environment/kloppenheim-06-2k.hdr');
  let bounded:T.DataTexture|undefined,generator:T.PMREMGenerator|undefined;
  try{bounded=boundedSkyProbe(hdr);generator=new T.PMREMGenerator(renderer);scene.environment=generator.fromEquirectangular(bounded).texture;}
  finally{generator?.dispose();bounded?.dispose();hdr.wrapS=T.RepeatWrapping;dayProbe.islandDayHDR.value=hdr;}
 }catch(e){console.warn('Sky reflection probe unavailable',e);}
 key.userData.fixedShadowLayout=true;
 const broader=new BroaderPresentation(scene,renderer,sky.material,uniforms.cloudNoise.value,catalogStars.points);
 const volume=new VolumetricSky(renderer,scene,scene.userData.compactSkyPanorama===true?1024:2048);let tracedSelected=true,softwareShadow=false;
 try{
  const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=String(gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER)||'');
  softwareShadow=softwareWebGLRenderer(gpu);
  tracedSelected=defaultTracedSky(gpu,localStorage.getItem('belle-sky-renderer'));
 }catch{/* Preserve cinematic default if driver detection or storage fails */}
 // Smooth avoids traced panorama GPU passes; higher modes restore saved preference.
 const applyVolumePolicy=()=>{volume.enabled=tracedSelected&&quality!=='smooth';if(!volume.enabled)skyRadiance.ready.value=0;};
 applyVolumePolicy();
 const skyQuality=document.createElement('label');skyQuality.textContent='Sky rendering';const skySelect=document.createElement('select');skySelect.id='sky-renderer';skySelect.setAttribute('aria-label','Sky rendering');skySelect.add(new Option('Cinematic · traced cloud lighting','traced'));skySelect.add(new Option('Layered · lower GPU use','layered'));skySelect.value=tracedSelected?'traced':'layered';skyQuality.append(skySelect);document.getElementById('sky-clouds')?.closest('fieldset')?.append(skyQuality);if(!skyQuality.isConnected)document.getElementById('settings')?.append(skyQuality);skySelect.onchange=()=>{tracedSelected=skySelect.value==='traced';applyVolumePolicy();try{localStorage.setItem('belle-sky-renderer',skySelect.value);}catch{}};

 const paletteColors=new Map(SKY_KEYS.map(k=>[k,Object.fromEntries(['top','horizon','warm','cloud','sun'].map(p=>[p,new T.Color(k[p as 'top'])])) as Record<string,T.Color>]));
 const previewColors=STARTUP_SKIES.map(k=>Object.fromEntries(['top','horizon','warm','cloud','sun'].map(p=>[p,new T.Color(k[p as 'top'])])) as Record<string,T.Color>);
 // Shared, prebuilt colors; changing style does not create materials or GPU programs.
 const artColors=Object.fromEntries(ART_STYLE_IDS.map(id=>[id,Object.fromEntries(Object.entries(ART_DIRECTIONS[id].palette).map(([key,color])=>[key,new T.Color(color)]))])) as Record<ArtStyleId,Record<keyof typeof ART_DIRECTIONS.authentic.palette,T.Color>>;
 const lighting={reflection:new T.Color(),light:1,night:0,sun:new T.Vector3(),glint:0,golden:0};
 const daylightAmbient=new T.Color('#d8e8f5');
 const eye=new T.Vector3(),lightDirection=new T.Vector3(),tempColor=new T.Color(),fogColor=new T.Color(),reflectionTint=new T.Color();
 const shadowPlacement=new DirectionalShadowPlacement();
 const tabletShadowCadence=new ShadowMapCadence(.25);
 let tabletShadowActive=false;
 const referenceHorizon=new T.Color('#dcded7'),referenceZenith=new T.Color('#8daec2'),referenceFog=new T.Color('#d8d4c5');
 // Natural atmospheric colors; the anime materials elsewhere keep their own finish.
 const referenceColors={zenith:new T.Color('#397fb5'),horizon:new T.Color('#9dbdd1'),warm:new T.Color('#eed3ae'),cloudColor:new T.Color('#e5edf3'),sunColor:new T.Color('#fff1dc')};
 const nightUniform={value:0},skyLife=new SkyLife(scene);
 const liveHorizon={enabled:{value:0},color:{value:new T.Color()}};
 function dressSkyline(root:T.Object3D){dressDetroitSkyline(root,nightUniform,liveHorizon);}
 function configure(next:Partial<SkySettings>){
  const manualClock=liveActive()&&(next.date!==undefined||next.hour!==undefined)?liveClock.sample():null;
  setLiveEarth(false);goldLight=false;
  settings=normalizeSky({...settings,hour:manualClock?.hour??hour,date:manualClock?detroitToday(manualClock.timestamp):starCalendar.date,utcMs:manualClock?.timestamp??starCalendar.utcMs,...next});
  starCalendar.set(settings.date??starCalendar.date,settings.hour,settings.utcMs);hour=starCalendar.hour;
  settings={...settings,date:starCalendar.date,hour,utcMs:starCalendar.utcMs};
  try{localStorage.setItem('belle-isle-sky-v1',JSON.stringify(settings));}catch{/* storage may be unavailable */}
 }
 function setArtStyle(next:ArtStyleId,applyTime=true){artStyle=normalizeArtStyle(next);if(applyTime)configure(artStyleSkyPreset(artStyle));try{localStorage.setItem(ART_STYLE_KEY,artStyle);}catch{/* local-only */}}
 function tick(seconds:number,running:boolean,reduced:boolean){skyFrame++;broader.tick(seconds,running,reduced);sharedEnvironment.tick(seconds,running,reduced);reduceMotion=reduced;if(running&&!reduced)skyClock+=Math.min(Math.max(seconds,0),.1);starCalendar.tick(seconds,settings,running);hour=starCalendar.hour;
  const weatherAvailable=liveAvailable(),weatherNow=weatherAvailable&&!document.hidden?Date.now():null;
  // Continue the same bounded observation/retry while the selector is open,
  // rather than cancelling and restarting the request at the preview boundary.
  if(stationEnabled&&weatherNow!==null)liveWeather.poll(weatherNow);
  if(!titlePreview&&weatherNow!==null){
   const now=weatherNow,sample=liveClock.sample(now);
   const report=stationEnabled?liveWeather.fresh(now):null;
   observedWind.speed=report?.weather.windSpeed??null;observedWind.fromDegrees=report?.weather.windFrom??null;
   cloudMotion.tick(seconds,stationEnabled,running&&!reduced,report?observedWind:null);
   const observed=report?.clouds??settings.clouds;
   scene.userData.detroitLiveMonth=sample.month;getWorldWeather(scene)?.setLiveObservation(report?.weather??null);
   if(!liveCloudTarget||liveCloudMode!==observed||liveCloudTime!==sample.timestamp){liveCloudTarget=cloudShape(observed,sample.paletteHour);liveCloudTime=sample.timestamp;liveCloudMode=observed;}
   liveCloud??=cloudShape(settings.clouds,sample.paletteHour);
   cloudTransition(liveCloud,liveCloudTarget,seconds);
  }else if(!weatherAvailable||titlePreview){if(!weatherAvailable)liveWeather.cancel();clearLiveCloud();}
  if(running&&!reduced)cloudClock+=Math.min(Math.max(seconds,0),.1);}
 function synchronizeEnvironment(environment:SkyEnvironment|null){sharedEnvironment.synchronize(environment);lastVolumeFrame=-1;}
 function update(camera:T.Camera,x:number,z:number){
  const shared=sharedEnvironment.frame(hour,cloudClock,settings.clouds),look=titlePreview?startupSkyLook(previewIndex):goldLight&&!sharedEnvironment.active?startupSkyLook(0):null,live=liveActive()?liveClock.sample():null,visualHour=look?.hour??live?.paletteHour??shared.hour;
  const visualCloudClock=look?cloudClock:shared.cloudClock;
  camera.getWorldPosition(eye);sky.position.copy(eye);const shape=look?.clouds??(live?(liveCloud?{...liveCloud}:cloudShape(settings.clouds,visualHour)):shared.shape),blend=skyKeyBlend(visualHour),direction=look?startupSun(look):live?.direction??sunDirection(visualHour),day=smooth(-.08,.20,direction[1]),night=1-smooth(-.22,.04,direction[1]);
  const weather=getWorldWeather(scene),weatherFrame=weather?.getSnapshot();
  if(!look&&weatherFrame&&weatherFrame.rain>0){const amount=weatherFrame.rain,storm=weatherFrame.mode==='storm';shape.coverage=Math.max(shape.coverage,.72+amount*.25);shape.density=Math.max(shape.density,.8+amount*.2);shape.overcast=Math.max(shape.overcast,(storm?.55:.25)+amount*.35);}
  for(const [uniform,palette] of [['zenith','top'],['horizon','horizon'],['warm','warm'],['cloudColor','cloud'],['sunColor','sun']] as const){if(look)uniforms[uniform].value.copy(previewColors[STARTUP_SKIES.indexOf(look)][palette]);else uniforms[uniform].value.copy(paletteColors.get(blend.a)![palette]).lerp(paletteColors.get(blend.b)![palette],blend.t);}
  const photoLook=sunsetPhotoGrade(direction[1],shape.overcast,night);
  if(!look){
   uniforms.horizon.value.lerp(referenceHorizon,photoLook.haze*.42);
   uniforms.zenith.value.lerp(referenceZenith,photoLook.warmth*.28);
  }
  uniforms.startupRipples.value=look?.ripples??0;uniforms.startupSunset.value=look?.sunset??(.65*(1-smooth(.04,.28,Math.abs(direction[1]))));

  if(REFERENCE_STYLE&&!look){const strength=smooth(-.025,.18,direction[1])*(1-shape.overcast*.85);for(const key of ['zenith','horizon','warm','cloudColor','sunColor'] as const)uniforms[key].value.lerp(referenceColors[key],strength*.85);uniforms.startupSunset.value*=.20;}
  const chosenLook=ART_DIRECTIONS[artStyle];
  ART_ROAD_WETNESS.value=chosenLook.roadWetness;
  if(!look&&chosenLook.mix>0){const p=artColors[artStyle];for(const [key,color] of [['zenith','zenith'],['horizon','horizon'],['warm','warm'],['cloudColor','cloud'],['sunColor','sun']] as const)uniforms[key].value.lerp(p[color],chosenLook.mix);}
  const lunar=live?.moon.direction??moonDirection(visualHour),meteor=meteorFrame(skyClock,night,reduceMotion);uniforms.liveLunar.value=live?1:0;uniforms.lunarIllumination.value=live?.moon.illumination??1;uniforms.moonDirection.value.fromArray(lunar);uniforms.meteorHead.value.fromArray(meteor.head);uniforms.meteorTail.value.fromArray(meteor.tail);uniforms.meteorOpacity.value=meteor.opacity;
  uniforms.sunDirection.value.fromArray(direction);uniforms.daylight.value=day;uniforms.night.value=night;uniforms.coverage.value=shape.coverage;uniforms.density.value=shape.density;uniforms.stretch.value=shape.stretch;uniforms.cloudScale.value=shape.scale;uniforms.overcast.value=shape.overcast;uniforms.cloudTime.value=visualCloudClock;
  // Use the rendered observer's map position, not the device's GPS location.
  const latitude=REAL_LOCATION_ORIGIN[1]-eye.z/REAL_LOCATION_METRES_PER_DEGREE;
  const longitude=REAL_LOCATION_ORIGIN[0]+eye.x/(REAL_LOCATION_METRES_PER_DEGREE*Math.cos(REAL_LOCATION_ORIGIN[1]*Math.PI/180));
  // Older room hosts supply only a civil hour. Use that rendered hour on the
  // guest's fallback date rather than silently keeping the solo star rotation.
  const starInstant=look||sharedEnvironment.active&&shared.utcMs===undefined
   ?detroitCivilToUtc(starCalendar.date,visualHour):(live?.timestamp??shared.utcMs??starCalendar.utcMs);
  catalogStars.update(starInstant,latitude,longitude,skyClock,reduceMotion);
  if(live&&stationEnabled){
   uniforms.liveCloudOffset.value.set(cloudMotion.layered.x,cloudMotion.layered.z);
   volumeWindOffset.set(cloudMotion.volume.x,cloudMotion.volume.z);
  }else{uniforms.liveCloudOffset.value.set(0,0);volumeWindOffset.set(0,0);}
  const dim=1-shape.overcast*.58;uniforms.zenith.value.lerp(tempColor.set('#6e7d8b'),shape.overcast*.3*day);uniforms.warm.value.multiplyScalar(1-shape.overcast*.23);
  hemi.color.set('#c0cad7').lerp(tempColor.copy(uniforms.horizon.value).lerp(daylightAmbient,.55),day);hemi.groundColor.set('#727b83').lerp(tempColor.set('#665d4a'),day);hemi.intensity=skyFillIntensity(day,shape.overcast)*(1-photoLook.warmth*.20)*chosenLook.ambientScale;
  key.color.copy(uniforms.sunColor.value);key.intensity=.10+2.3*day*dim*smooth(-.01,.20,uniforms.sunDirection.value.y);lightDirection.copy(uniforms.sunDirection.value);if(lightDirection.y<0){lightDirection.fromArray(lunar);key.color.set('#c9dcf3');key.intensity=.72*night*(1-shape.overcast*.45);}
  // For live mode, fade the one existing directional source to zero at the
  // horizon before handing off to a visible, illuminated moon. No new light.
  if(live){
   sampleLiveAtmosphere(direction[1],lunar[1],shape.overcast,liveProfile,live.moon.illumination);
   key.intensity=direction[1]>=0?liveProfile.solarIntensity:liveProfile.lunarIntensity;
  }
  const cloudLighting=look||!sharedEnvironment.active
   ?cloudLightFactor(cloudClock,shape.coverage,shape.overcast,day,reduceMotion)
   :cloudLightFactor(visualCloudClock,shape.coverage,shape.overcast,day,reduceMotion);
  key.intensity*=cloudLighting*(1+photoLook.warmth*.48);
  const photoDay=dayProbe.islandDayHDR.value&&(look||artStyle==='authentic')
    ? smooth(.10,.30,direction[1])*(1-smooth(.15,.68,shape.overcast))*(look?1:settings.clouds==='clear'?.20:.84)*(1-(weather?.getSnapshot().rain??0)) : 0;
  dayProbe.islandPhoto.value=photoDay;
  hemi.intensity*=1-.23*photoDay;
  key.intensity*=chosenLook.sunScale*(1+.12*photoDay);
  const worldTier=quality as WorldPerformanceTier;
  const tabletFlight=camera.userData.tabletFlightView===true;
  const shadowSize=tabletFlight?768:directionalShadowResolution(worldTier,softwareShadow);
  if(shadowQuality&&key.shadow.mapSize.x!==shadowSize){
   key.shadow.mapSize.set(shadowSize,shadowSize);
   key.shadow.map?.setSize(shadowSize,shadowSize);
   key.shadow.needsUpdate=true;
  }
  shadowPlacement.update(key,lightDirection,x,z,eye.y,tabletFlight?55:undefined);
  // Keep the directional shader layout stable through dawn and dusk. A zero
  // shadow intensity preserves the unshadowed light without rendering a map.
  const shadowActive=shadowQuality&&key.intensity>.12;
 const pacedShadow=tabletFlight&&shadowActive;
 if(pacedShadow!==tabletShadowActive){tabletShadowActive=pacedShadow;tabletShadowCadence.reset();}
 if(pacedShadow){
  if(tabletShadowCadence.shouldRefresh(performance.now()/1000,x,z))key.shadow.needsUpdate=true;
 }else if(shadowActive&&!key.shadow.autoUpdate)key.shadow.needsUpdate=true;
 // The island's sun owns the mapped shadow pass. Keep the geometry batches
 // on their color-only path when the tablet is reusing the previous map.
 if(tabletFlight)renderer.shadowMap.needsUpdate=pacedShadow&&key.shadow.needsUpdate;
 key.shadow.intensity=shadowActive?1:0;key.shadow.autoUpdate=shadowActive&&!tabletFlight;
  scene.environmentIntensity=(1-.25*photoDay)*(.28+day*.31)*dim*(1-photoLook.warmth*.09)*chosenLook.environmentScale;fogColor.copy(uniforms.horizon.value).lerp(uniforms.warm.value,.10*(1-day));(scene.fog as T.FogExp2).color.copy(fogColor).lerp(referenceFog,photoLook.haze*.09).lerp(artColors[artStyle].fog,chosenLook.fogMix);(scene.fog as T.FogExp2).density=(live?liveProfile.hazeDensity:islandHazeDensity(shape.overcast,night))*chosenLook.hazeScale+(look?0:sharedEnvironment.circuitCloudDensity*.0006);
  if(weather){
   weather.prepareView(camera,quality);const conditions=weather.getSnapshot(),storm=conditions.rain*(conditions.mode==='storm'?.46:.22);
   (scene.fog as T.FogExp2).density=Math.max((scene.fog as T.FogExp2).density,conditions.fogDensity);
   uniforms.zenith.value.lerp(tempColor.set('#566a7a'),storm);uniforms.horizon.value.lerp(tempColor.set('#86979e'),storm*.45);
   key.intensity*=1-storm;hemi.intensity*=1-storm*.28;scene.environmentIntensity*=1-storm*.32;
   // One broad, low-amplitude pulse. Reduced motion supplies exactly zero.
   key.intensity+=conditions.lightning*.35;hemi.intensity+=conditions.lightning*.45;
   uniforms.zenith.value.addScalar(conditions.lightning*.06);uniforms.horizon.value.addScalar(conditions.lightning*.04);
  }
  liveHorizon.enabled.value=live?1:0;
  if(live)liveHorizon.color.value.copy((scene.fog as T.FogExp2).color);
  nightUniform.value=night;reflectionTint.copy(uniforms.horizon.value).lerp(uniforms.warm.value,.40*(1-smooth(.1,.65,uniforms.sunDirection.value.y))).multiplyScalar(1.8);reflectionTint.lerp(tempColor.setRGB(1,1,1),day*.25);reflectionTint.multiplyScalar(1/Math.max(.1,reflectionTint.r,reflectionTint.g,reflectionTint.b));
  // Smooth is the low-GPU tier: do not submit costly 64-step traced cloud
  // panoramas into the same GPU queue as the real starting-line frame.
  // The layered sky remains fully rendered; Automatic/High honor the user's
  // explicit traced-versus-layered setting, without changing render deadlines.
  const traced=tracedSkyEnabled(volume.enabled,quality);
  if(lastVolumeFrame!==skyFrame){
   lastVolumeFrame=skyFrame;
   skyLife.update(skyClock,day,!titlePreview&&!reduceMotion,shadowQuality);
   if(traced)volume.update({sun:uniforms.sunDirection.value,zenith:uniforms.zenith.value,horizon:uniforms.horizon.value,warm:uniforms.warm.value,sunColor:uniforms.sunColor.value,coverage:shape.coverage,density:shape.density,stretch:shape.stretch,scale:shape.scale,time:visualCloudClock,night,windOffset:volumeWindOffset});
   else skyRadiance.ready.value=0;
   broader.update(visualHour,shape.coverage,day,shape.overcast,uniforms.sunDirection.value,quality,titlePreview,traced);
  }
  lighting.reflection.copy(reflectionTint).lerp(artColors[artStyle].reflection,chosenLook.reflectionMix);lighting.light=.12+day*.88;lighting.night=night;
  lighting.sun.copy(uniforms.sunDirection.value);lighting.glint=photoLook.glint;lighting.golden=photoLook.foliage;
  if(DETROIT_RIVER_REALISM_ENABLED)setDetroitRiverLighting(scene,lighting.light,lighting.sun,day*(1-.85*shape.overcast)*cloudLighting);
  return lighting;
 }
 async function prepareReflections(camera:T.Camera,x:number,z:number){
  const preview=titlePreview;
  try{titlePreview=false;update(camera,x,z);await yieldStartupTask();if(!tracedSkyEnabled(volume.enabled,quality))broader.prepareReflections(liveActive()?liveClock.sample().paletteHour:sharedEnvironment.hour(hour),uniforms.coverage.value,quality);}
  finally{titlePreview=preview;update(camera,x,z);}

 }
 // Read-only local QA receipt. The observer cannot set time, weather or camera.
 if(liveQuery.has('gds-capture')&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
  Object.defineProperty(window,'__belleLiveEarth',{configurable:true,value:()=>{
   const active=liveActive(),sample=active?liveClock.sample():null,report=active&&stationEnabled?liveWeather.fresh(Date.now()):null,weather=getWorldWeather(scene);
   return {active,selected:liveSelected,clock:sample?.clock??null,timestamp:sample?.timestamp??null,month:scene.userData.detroitLiveMonth??null,
    observation:report?{observedAt:report.observedAt,description:report.description,weather:report.weather}:null,
     observationDiagnostic:liveWeather.diagnostics(Date.now()),
    calculatedSun:sample?.direction??null,renderedSun:uniforms.sunDirection.value.toArray(),renderedMoon:uniforms.moonDirection.value.toArray(),night:uniforms.night.value,
    visibilityFog:weather?.uniforms.belleWeatherFog.value??null,snowCover:weather?.uniforms.belleLiveSnowCover.value??null,fullWeather:!!weather?.liveEarthSurface};
  }});
 }
 return {setLiveEarth,setLiveWeather,get liveWeatherRequested(){return stationEnabled;},get liveTimeBlocked(){return sharedEnvironment.active;},get liveEarthSelected(){return liveSelected;},get liveEarthAllowed(){return liveAllowed;},get liveEarthFullWeather(){return !!getWorldWeather(scene)?.liveEarthSurface;},get liveEarthActive(){return liveActive();},get liveEarthStatus(){return liveStatus();},get liveEarthClock(){return liveClock.sample().clock;},synchronizeEnvironment,setCircuitCloudDensity:(density:number)=>sharedEnvironment.setCircuitCloudDensity(density),get cloudClock(){return cloudClock;},prepareMaterial:(...args:Parameters<BroaderPresentation['prepareMaterial']>)=>broader.prepareMaterial(...args),prepareReflections,protectStartup:()=>broader.protectStartup(),observeFrame:(ms:number,eligible:boolean)=>broader.observeFrame(ms,eligible),preview(value:boolean){titlePreview=value;},previewShot(index:number){previewIndex=index;},get renderHour(){return titlePreview?startupSkyLook(previewIndex).hour:liveActive()?liveClock.sample().lightingHour:sharedEnvironment.hour(hour);},get renderDate(){return liveActive()?detroitToday(liveClock.sample().timestamp):sharedEnvironment.date??starCalendar.date;},nightAmount:nightUniform,configure,setArtStyle,get artStyle(){return artStyle;},synchronize(next:SkySettings){settings=normalizeSky(next);starCalendar.set(settings.date??starCalendar.date,settings.hour,settings.utcMs);hour=starCalendar.hour;},tick,update,dressSkyline,setQuality(q:string,mappedLayout=q!=='smooth'){quality=q;shadowQuality=q!=='smooth';key.castShadow=mappedLayout;const resolution=softwareShadow?directionalShadowResolution(q as WorldPerformanceTier,true):directionalShadowResolution(q as WorldPerformanceTier);if(shadowQuality&&key.shadow.mapSize.x!==resolution){key.shadow.mapSize.set(resolution,resolution);key.shadow.map?.setSize(resolution,resolution);key.shadow.needsUpdate=true;}lastVolumeFrame=-1;applyVolumePolicy();skySelect.title=q==='smooth'?'Smooth uses layered clouds to keep GPU rendering responsive; choose Automatic or High for traced skies.':'';},get presentation(){return broader.stats;},dispose(){catalogStars.dispose();liveWeather.cancel();clearLiveCloud();if(liveQuery.has('gds-capture'))Reflect.deleteProperty(window,'__belleLiveEarth');volume.dispose();broader.dispose();},get settings(){return {...settings,hour,date:starCalendar.date,utcMs:starCalendar.utcMs};},get hour(){return liveActive()?liveClock.sample().hour:sharedEnvironment.hour(hour);}};
}
