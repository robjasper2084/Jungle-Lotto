import {calmSurfaceByRiver} from './bridgeWaterPrograms.ts';
import {waveField,waveReadGL} from './waveField.ts';
import {coastalWash} from './coastalWash.ts';
import {attachBreakers} from './breakers.ts';
import {prepareOptics} from './islandOptics.mjs';
import {macArthurLampReflection} from './bridgeReflections.ts';
import {maskDistrictGround} from './detroitWaterMask.ts';
import {REFERENCE_STYLE} from './sunsetReferencePolicy.ts';
import {skyRadiance} from './volumetricSky.ts';
import {riverWaveGLSL,riverSwellSlopeGL} from './riverWaves.ts';
import {RIVER_BROAD_NORMALS,riverPhotoGlintGLSL} from './riverSurfaceDetail.ts';
import {cutClockRiver,flatRiverPatchIndex,trimRiverWaveRows,riverFarRing,RIVER_PATCH_SIZE,RIVER_PATCH_SEGMENTS} from './riverPatch.ts';
import {createFountainLighting,FOUNTAIN_COLOR_UNIFORMS} from './fountainLighting.ts';
import type {ShipWake} from './riverTraffic.ts';
import {scottLayout} from './fountainLayout.ts';
import {realisticWaterNormal} from './realisticMaterials.ts';
import {swimShelf} from './swimShelf.ts';
import {addShallowWater} from './shallowWater.ts';
import * as T from 'three';
import {KOI_POND_ID} from './waterFeatures.ts';
import {inside,type ParkMap,type Point,type ParkTerrain} from './terrain.ts';
import {islandRenderOrder} from './worldPerformancePolicy.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {getWorldWeather,installWaterWeather} from './weatherRegistry.ts';
import {DETROIT_RIVER_REALISM_ENABLED,updateDetroitRiverEnvironment,getDetroitRiverEnvironment,getDetroitRiverPresentation} from './detroitRiverEnvironment.ts';
import {attachDetroitRiverSurface} from './detroitRiverSurface.ts';
import {attachDetroitRiverFoam} from './detroitRiverBedFoam.ts';
export function waterLevel(map:ParkMap,x:number,z:number){return map.water.some(w=>inside(x,z,w.points)&&!w.holes.some(h=>inside(x,z,h)))?1.05:0;}
type Vehicle={x:number;y:number;z:number;speed:number;rpm:number}|null;
/** Geographic water surfaces with a bounded near-field mesh and vehicle displacement. */
export function createWater(scene:T.Scene,renderer:T.WebGLRenderer,map:ParkMap,terrain:ParkTerrain,polygon:(p:Point[],y:number,holes?:Point[][])=>T.BufferGeometry,islandOptics=false,riverRealism=DETROIT_RIVER_REALISM_ENABLED){
 const displayed=registerDisplayedWater(scene,map,terrain),waterEye=new T.Vector3();
 const fountainNight={value:0},fountain=scottLayout(map),fountainLighting=createFountainLighting();const reflectionTint={value:new T.Color(1,1,1)},skyLight={value:1};
 const bridge=map.bridge,bridgeLength=bridge?.length??0;
 const bridgeAxis={value:new T.Vector4()};
 if(bridgeLength>0)bridgeAxis.value.set(bridge.a[0],bridge.a[1],
  (bridge.b[0]-bridge.a[0])/bridgeLength,(bridge.b[1]-bridge.a[1])/bridgeLength);
 const riverSunDirection={value:new T.Vector3(0,1,0)},riverSunGlint={value:0};
 const time={value:0},centre={value:new T.Vector2()},vehicle={value:new T.Vector4(0,0,0,0)},ripples={value:Array.from({length:12},()=>new T.Vector4(0,0,-100,0))};const shipWake={value:Array.from({length:4},()=>new T.Vector4())},shipShape={value:Array.from({length:4},()=>new T.Vector4())};let active:Vehicle=null,lastRipple=0,cursor=0;
 const activeRipples={value:false};
 const pixels=new Uint8Array(128*128*4);const field=(x:number,y:number)=>Math.sin(x*.147+y*.196+1.7*Math.sin(y*.098))+Math.sin(x*.294-y*.245+.8*Math.sin(x*.098))*.45+Math.sin(x*.687+y*.54)*.18;
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){const i=(y*128+x)*4;pixels[i]=128+Math.round((field(x+1,y)-field(x-1,y))*70);pixels[i+1]=128+Math.round((field(x,y+1)-field(x,y-1))*70);pixels[i+2]=pixels[i+3]=255;}
 const normals=realisticWaterNormal()??new T.DataTexture(pixels,128,128);normals.wrapS=normals.wrapT=T.RepeatWrapping;normals.magFilter=T.LinearFilter;normals.minFilter=T.LinearMipmapLinearFilter;normals.generateMipmaps=true;normals.needsUpdate=true;
 if(riverRealism)getDetroitRiverEnvironment(scene).normalMap=normals;
 displayed.adaptive=islandOptics&&typeof renderer.setRenderTarget==='function';
 const heights=displayed.adaptive?waveField(renderer):null;
 const coastWash=heights?coastalWash(scene,map,heights,time,centre,skyLight,riverRealism):null;
 const breaks=heights?attachBreakers(scene,heights.texture,heights.gridScale,time,centre,skyLight,riverRealism):null;
 const optics=islandOptics?prepareOptics(scene,renderer,map,time,skyLight,riverSunDirection):null;
 if(optics)normals.anisotropy=optics.aniso;
 const uniformHeader='uniform sampler2D tracedSky;uniform float tracedSkyReady;'+FOUNTAIN_COLOR_UNIFORMS+'uniform float fountainNight;uniform vec2 fountainCentre;uniform vec3 riverSkyTint;uniform vec3 riverSunDirection;uniform float riverSunGlint;uniform float riverTime;uniform sampler2D riverNormals;uniform vec2 riverCentre;uniform vec4 hoverWash;uniform vec4 riverRipples[12];uniform bool activeRipples;uniform vec4 shipWake[4];uniform vec4 shipShape[4];varying vec3 riverWorld;';
 function material(kind:'near'|'far'|'lagoon'){
  const m=new T.MeshPhysicalMaterial({color:kind==='lagoon'?0x284b48:0x50859f,roughness:kind==='lagoon'?.12:.28,metalness:kind==='lagoon'?.08:.035,envMapIntensity:kind==='lagoon'?1.15:.85,clearcoat:kind==='lagoon'?.60:0,clearcoatRoughness:.15});
  if(REFERENCE_STYLE){m.color.setHex(kind==='lagoon'?0x335c61:0x2c5966);m.roughness=.20;m.metalness=.015;m.envMapIntensity=.9;m.clearcoat=kind==='lagoon'?.25:0;}
  m.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{tracedSky:skyRadiance.texture,tracedSkyReady:skyRadiance.ready,...fountainLighting.uniforms,fountainNight,fountainCentre:{value:new T.Vector2(fountain.x,fountain.z)},riverSkyTint:reflectionTint,riverSunDirection,riverSunGlint,riverTime:time,riverNormals:{value:normals},riverCentre:centre,hoverWash:vehicle,riverRipples:ripples,activeRipples,shipWake,shipShape});
   shader.vertexShader='uniform float riverTime;uniform vec2 riverCentre;varying vec3 riverWorld;\n'+shader.vertexShader;
   // Keep the original near shader text. Every far-ring vertex is at least
   // 200 m from the shared centre, beyond this unchanged 195 m wave fade.
   if(kind!=='lagoon')shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vec2 wp=(modelMatrix*vec4(transformed,1.)).xz;
float edge=1.-smoothstep(165.,195.,max(abs(wp.x-riverCentre.x),abs(wp.y-riverCentre.y)));
transformed.y+=(${riverWaveGLSL})*edge;
`);
   shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nriverWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
   if(heights&&kind!=='lagoon'){
    shader.uniforms.gridScale=heights.gridScale;shader.uniforms.heightBI={value:heights.texture};
    shader.vertexShader=shader.vertexShader.replace('uniform vec2 riverCentre;', 'uniform vec2 riverCentre;'+waveReadGL)
     .replace('('+riverWaveGLSL+')*edge','(edge>0.&&max(abs(wp.x-riverCentre.x),abs(wp.y-riverCentre.y))<195.*gridScale?vertexBI(gridBI(wp)):0.)');
   }
   shader.fragmentShader=uniformHeader+'\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',"#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=riverSkyTint;\nif(tracedSkyReady>.5){\n vec3 worldN=inverseTransformDirection(normal,viewMatrix);\n vec3 ray=reflect(normalize(riverWorld-cameraPosition),worldN);\n vec2 skyUV=vec2(atan(ray.z,ray.x)*.15915494+.5,asin(clamp(ray.y,-1.,1.))*.318309886+.5);\n vec3 sky=texture2D(tracedSky,skyUV).rgb;\n float fresnel=.025+.975*pow(1.-max(0.,dot(normalize(cameraPosition-riverWorld),worldN)),5.);\n reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,sky*fresnel,.82);\n}");
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
vec2 p=riverWorld.xz;float viewDistance=length(cameraPosition-riverWorld);
// Near and far geometry meet on shared boundary vertices; no fragment-cut seam.
${kind==='lagoon'?`vec2 r1=texture2D(riverNormals,p*.041+vec2(riverTime*.016,-riverTime*.011)).rg*2.-1.;
vec2 r2=texture2D(riverNormals,vec2(p.y,-p.x)*.089+vec2(-riverTime*.012,riverTime*.008)).rg*2.-1.;
`:`// Two existing normal samples, decorrelated in world space: no new samplers.
vec2 warp=vec2(sin(dot(p,vec2(.011,.023))),sin(dot(p,vec2(-.019,.013))+1.7))*.55;
vec2 r1=texture2D(riverNormals,mat2(.94,-.342,.342,.94)*p*.033+warp+vec2(riverTime*.016,-riverTime*.011)).rg*2.-1.;
vec2 r2=texture2D(riverNormals,mat2(.55,.835,-.835,.55)*p*.071+warp.yx*.7+r1*.08+vec2(-riverTime*.012,riverTime*.008)).rg*2.-1.;
`}
float micro=1.-smoothstep(35.,650.,viewDistance);
vec2 wave=(r1+r2*.48)*${kind==='lagoon'?'.065':'.15'}*(.18+.82*micro);
// Sheltered inland lakes retain fine ripples, not the river's rolling swell.
${riverSwellSlopeGL}
wave+=swellSlope*${kind==='lagoon'?'.22':'(.06+.34*(1.-smoothstep(35.,220.,viewDistance)))'};
${kind==='lagoon'?'':`// Filter subpixel normal detail instead of letting distant ripples form moire.
// World-space derivatives keep the same finish on both connected river meshes.
float riverFootprint=max(length(dFdx(p)),length(dFdy(p)));
float riverNormalVisibility=(.025+.975*(1.-smoothstep(45.,360.,viewDistance)))*(1.-smoothstep(.35,2.5,riverFootprint));
wave*=riverNormalVisibility;
${RIVER_BROAD_NORMALS}
${REFERENCE_STYLE?`float referenceNormalFade=(1.-smoothstep(140.,850.,viewDistance))*(1.-smoothstep(.2,2.,riverFootprint));wave+=(r1+r2*.48)*.035*referenceNormalFade;`:''}
`}
if(hoverWash.z!=0.){
 vec2 delta=p-hoverWash.xy;float radius=length(delta);float wash=hoverWash.z*exp(-radius*.42);
 wave+=delta/max(.1,radius)*sin(radius*6.-riverTime*9.)*wash*.22;
}
if(activeRipples)for(int i=0;i<12;i++){
 vec4 r=riverRipples[i];float age=riverTime-r.z;
 if(r.w!=0.&&age<5.){
  float dist=length(p-r.xy);float ring=dist-age*1.8;float envelope=exp(-abs(ring)*2.2)*max(0.,1.-age/5.)*r.w;
  wave+=(p-r.xy)/max(.1,dist)*cos(ring*8.)*envelope*.12;
 }
}
// Only the nearest four moving vessels affect water normals. Foam uses bounded meshes.
for(int j=0;j<4;j++){vec4 origin=shipWake[j],shape=shipShape[j];vec2 offset=p-origin.xy;float aft=-dot(offset,origin.zw),side=dot(offset,vec2(origin.w,-origin.z));
 if(shape.z>0.&&aft>0.&&aft<shape.x&&abs(side)<shape.y+aft*.32){float edge=abs(side)-shape.y*.42-aft*.22;float envelope=exp(-abs(edge)/max(1.,shape.y*.14))*(1.-aft/shape.x)*shape.z;wave+=vec2(origin.w,-origin.z)*sign(side)*cos(edge*1.3-riverTime*2.)*envelope*.10;}}
normal=normalize(mat3(viewMatrix)*vec3(wave.x,1.,wave.y));
`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float washFoam=0.;
if(hoverWash.z!=0.){
 vec2 washDelta=riverWorld.xz-hoverWash.xy;float washR=length(washDelta);
 washFoam=hoverWash.z*exp(-abs(washR-2.1)*1.1)*(.4+.6*texture2D(riverNormals,riverWorld.xz*.3+riverTime*.03).r);
}
float rippleFoam=0.;if(activeRipples)for(int i=0;i<12;i++){
 vec4 rr=riverRipples[i];float age=riverTime-rr.z;
 if(rr.w!=0.&&age<5.){
  float ring=length(riverWorld.xz-rr.xy)-age*1.8;
  rippleFoam+=exp(-abs(ring)*3.)*max(0.,1.-age/5.)*rr.w*.15;
 }
}
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.66,.65),clamp(washFoam*.4+rippleFoam,0.,.58));
`);
   if(kind!=='lagoon')shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 // Atmospheric photo glint: the actual sun, moving ripples and viewer reflection.
 // Uses the already-calculated water normal wave and no additional textures.
 vec3 riverSunReflection=reflect(-normalize(riverSunDirection),normalize(vec3(wave.x*.65,1.,wave.y*.65)));
 float riverSunAlignment=max(0.,dot(normalize(cameraPosition-riverWorld),riverSunReflection));
 float riverSunSparkle=.78+.22*clamp((r1.x+r2.y)*riverNormalVisibility,-1.,1.);
 ${riverPhotoGlintGLSL(REFERENCE_STYLE)}

`);
   if(kind!=='lagoon'&&bridgeLength>0){
    Object.assign(shader.uniforms,{bridgeAxis,bridgeLength:{value:bridgeLength}});
    shader.fragmentShader='uniform vec4 bridgeAxis;uniform float bridgeLength;\n'+shader.fragmentShader.replace(
     '#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+macArthurLampReflection);
   }
   if(kind==='lagoon')shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 // Reflected lamps lie on the sight line to virtual light sources beneath the water plane.
 vec3 lightReflection=vec3(0.);float localPool=1.-smoothstep(115.,150.,length(riverWorld.xz-fountainCentre));
 if(fountainNight!=0.&&localPool>0.)for(int j=0;j<8;j++){float a=float(j)*.785398;vec2 lightXZ=fountainCentre+vec2(sin(a),cos(a))*14.;
  float eyeHeight=max(.2,cameraPosition.y-riverWorld.y);float t=eyeHeight/(eyeHeight+5.);
  vec2 hit=mix(cameraPosition.xz,lightXZ,t),ray=normalize(lightXZ-cameraPosition.xz+vec2(.0001));
  vec2 d=riverWorld.xz-hit;float across=dot(d,vec2(-ray.y,ray.x)),along=dot(d,ray);
  float ripple=sin(riverWorld.x*6.+riverWorld.z*4.7-riverTime*1.8)*.18;
  float streak=exp(-pow((across+ripple)/1.5,2.)-abs(along)/12.);
  float glint=.3+.7*pow(.5+.5*sin(riverWorld.x*2.+riverWorld.z*5.2+riverTime*1.6),4.);
  vec3 c=mix(fountainPrimary,fountainSecondary,.5+.5*sin(a*2.+.9));lightReflection+=c*streak*glint*.65;
 }
 totalEmissiveRadiance+=lightReflection*fountainNight*localPool;
 `);
  };m.customProgramCacheKey=()=>kind==='lagoon'?'lagoon-reactive-water-multiscale-ring-v11':bridgeLength>0?'river-reactive-water-multiscale-ring-v14-bridge':'river-reactive-water-multiscale-ring-v13';optics?.attach(m,kind==='lagoon'?'lake':'river');return m;
 }
 const farGeometry=new T.BufferGeometry();
 // Smooth mode keeps the same visible river geometry without GPU-heavy
 // multiscale normal/reflection shaders at low-end software render rates.
 // High/Automatic retain the original reactive surfaces and water effects.
 const farShader=material('far'),nearShader=material('near');
 const calmWater=new T.MeshBasicMaterial({color:0x355f6b,depthWrite:true});
 optics?.attach(calmWater,'calm');
 const dryRows=maskDistrictGround([farShader,nearShader,calmWater],map);
 installWaterWeather(scene,farShader,'river');installWaterWeather(scene,nearShader,'river');installWaterWeather(scene,calmWater,'calm');
 attachDetroitRiverSurface(scene,farShader,map,riverRealism);attachDetroitRiverSurface(scene,nearShader,map,riverRealism);
 const far:T.Mesh=new T.Mesh(farGeometry,farShader);far.name='Detroit River distant water';scene.add(far);
 const near:T.Mesh=new T.Mesh(new T.PlaneGeometry(RIVER_PATCH_SIZE,RIVER_PATCH_SIZE,RIVER_PATCH_SEGMENTS,RIVER_PATCH_SEGMENTS).rotateX(-Math.PI/2),nearShader);near.name='Detroit River rolling waves';near.frustumCulled=false;scene.add(near);
 calmSurfaceByRiver.set(near,calmWater);
 trimRiverWaveRows(near,dryRows);
 const waveIndex=near.geometry.getIndex()!,flatIndex=new T.BufferAttribute(flatRiverPatchIndex(),1);
 // Both river materials are opaque. The deck can reject covered river samples,
 // then the visible river depth can reject covered sky samples.
 near.renderOrder=far.renderOrder=islandRenderOrder.river;
 const updateCut=cutClockRiver(near,far,map,dryRows);
 // The shoreline builder already supplies the far sheet. Allocate an
 // uncut fallback ring only if the map could not be clipped.
 const ring=updateCut?undefined:riverFarRing();
 if(ring){
  farGeometry.setAttribute('position',new T.Float32BufferAttribute(ring.positions,3));
  farGeometry.setAttribute('uv',new T.Float32BufferAttribute(ring.uv,2));
  farGeometry.setIndex(ring.indices);farGeometry.computeVertexNormals();
 }
 const lagoon=material('lagoon');const koiPond=map.waterSources?.find(w=>w.id===KOI_POND_ID);const isKoi=(w:ParkMap['water'][number])=>!!koiPond&&inside(1336,1149,w.points);const pond=material('lagoon');pond.transparent=true;pond.opacity=.42;pond.depthWrite=false;pond.color.set(0x75958a);pond.roughness=.18;
 installWaterWeather(scene,lagoon,'lagoon');installWaterWeather(scene,pond,'lagoon');
 for(const w of map.water){const koi=isKoi(w),mesh=new T.Mesh(polygon(w.points,1.05,w.holes),koi?pond:lagoon);mesh.name=koi?'Koi pond · clear surface':'Lagoon · '+w.name;scene.add(mesh);if(koi){const bed=new T.Mesh(polygon(w.points,.2,w.holes),new T.MeshStandardMaterial({color:0x685f47,roughness:.95}));bed.name='Koi pond gravel bed';scene.add(bed);}}

 const shelf=swimShelf(scene,terrain,nearShader,(x,z)=>waterLevel(map,x,z),riverRealism);
 const shallow=addShallowWater(scene,map,polygon);
 if(optics)for(const name of ['Koi pond gravel bed','Submerged lagoon sediment bed','Visible submerged lagoon stones']){
  const body=scene.getObjectByName(name) as T.Mesh|undefined;
  if(body){optics.attach(body.material,'bed');body.receiveShadow=true;}
 }
 // Separate shallow foam ribbons use the actual mapped shoreline, including islands in ponds.
 const positions:number[]=[],uv:number[]=[],indices:number[]=[];
 function shore(points:Point[],level:number,waterInside:boolean){
  let signed=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];signed+=a[0]*b[1]-b[0]*a[1];}const sign=Math.sign(signed)*(waterInside?-1:1);let distance=0;
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.02)continue;const nx=dz/len*sign,nz=-dx/len*sign,base=positions.length/3;
   positions.push(a[0]+nx*.08,level+.035,a[1]+nz*.08,b[0]+nx*.08,level+.035,b[1]+nz*.08,a[0]+nx*2.3,level+.035,a[1]+nz*2.3,b[0]+nx*2.3,level+.035,b[1]+nz*2.3);uv.push(distance,0,distance+len,0,distance,1,distance+len,1);indices.push(base,base+1,base+2,base+1,base+3,base+2);distance+=len;
  }
 }
 if(!coastWash){shore(map.island,0,false);for(const i of map.outerIslets||[])shore(i.points,0,false);}
 shore(map.mainland,0,false);for(const w of map.water){if(isKoi(w))continue;shore(w.points,1.05,true);for(const h of w.holes)shore(h,1.05,false);}
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);
 const foam=new T.Mesh(geo,new T.ShaderMaterial({uniforms:{time,skyLight},transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform float skyLight;uniform float time;varying vec2 vUv;void main(){float wave=sin(vUv.x*.63-time*.8)*.15+sin(vUv.x*1.77+time*.4)*.08;float band=exp(-pow((vUv.y-(.25+.13*sin(time*.9+vUv.x*.09)+wave))/.16,2.));float flecks=smoothstep(-.3,.7,sin(vUv.x*8.+sin(vUv.y*22.+time))*sin(vUv.x*3.1-vUv.y*15.-time));float alpha=band*flecks*.42*(1.-smoothstep(.7,1.,vUv.y));gl_FragColor=vec4(vec3(.64,.75,.72)*skyLight,alpha);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}));foam.name='Moving shoreline foam';scene.add(foam);
 attachDetroitRiverFoam(scene,foam.material,'vec3(.64,.75,.72)*skyLight','band*flecks*(1.-smoothstep(.28,.72,vUv.y))','skyLight',riverRealism);
 return {shallowStats:shallow.stats,setShipWakes(wakes:ShipWake[]){for(let i=0;i<4;i++){const w=wakes[i];if(w){shipWake.value[i].set(w.x,w.z,w.dx,w.dz);shipShape.value[i].set(w.length,w.width,w.power,0);}else shipShape.value[i].set(0,0,0,0);}},setFountainNight(n:number){fountainNight.value=n;},setLighting(tint:T.Color,light:number,sun?:T.Vector3,glint=0){reflectionTint.value.copy(tint);skyLight.value=light;
  if(sun&&sun.lengthSq()>.000001)riverSunDirection.value.copy(sun).normalize();
  riverSunGlint.value=Number.isFinite(glint)?T.MathUtils.clamp(glint,0,1)*(REFERENCE_STYLE?.35:1):0;
 },setVehicle(p:Vehicle){active=p;},setQuality(q:string){displayed.setQuality(q);const lightweight=q==='smooth';near.visible=true;foam.visible=!lightweight;shallow.setQuality(q);
   // Keep the same alpha shader. In Smooth the opaque pass writes alpha one
   // and depth with blending disabled, so no new lagoon program is needed.
   lagoon.blending=lightweight?T.NoBlending:T.NormalBlending;
   lagoon.transparent=!lightweight;lagoon.depthWrite=lightweight;lagoon.opacity=lightweight?1:.76;lagoon.needsUpdate=true;
   // The calm material leaves every vertex on one plane. The wave shader needs
   // the original interior grid to displace the surface.
   near.geometry.setIndex(lightweight?flatIndex:waveIndex);
   near.material=lightweight?calmWater:nearShader;
   far.material=lightweight?calmWater:farShader;updateCut?.();
  },update(t:number,camera:T.Camera){const weather=getWorldWeather(scene)?.getSnapshot(),presentation=riverRealism?getDetroitRiverPresentation(scene):undefined;if(riverRealism)updateDetroitRiverEnvironment(scene,weather);camera.getWorldPosition(waterEye);const frame=displayed.forView(t,waterEye.x,waterEye.z,weather?.visualTime??presentation?.time??t,weather?.running??presentation?.running??true,weather?.reducedMotion??presentation?.reducedMotion??false,waterEye.y);fountainLighting.update(t);t=frame.time;time.value=t;near.position.set(frame.centreX,0,frame.centreZ);far.position.copy(near.position);centre.value.set(near.position.x,near.position.z);const scale=frame.scale??1;
   if(near.scale.x!==scale){
    // Redistribute the fixed vertex budget towards the camera. The far
    // perimeter stays anchored; the inner ring follows every near edge.
    near.scale.set(scale,1,scale);
    if(ring){
     const pos=farGeometry.getAttribute('position') as T.BufferAttribute;
     for(let i=0;i<4*RIVER_PATCH_SEGMENTS;i++)pos.setXYZ(i,ring.positions[i*3]*scale,0,ring.positions[i*3+2]*scale);
     pos.needsUpdate=true;
    }
   }
   updateCut?.();
   shelf(waterEye,t,near.material===nearShader);heights?.update(frame);coastWash?.(frame,waterEye);breaks?.(frame,waterEye);shallow.update(waterEye.x,waterEye.z,t);
   if(active&&!terrain.land(active.x,active.z)){const level=waterLevel(map,active.x,active.z),power=active.rpm*Math.max(0,1-Math.max(0,active.y-level)/7);vehicle.value.set(active.x,active.z,power,level);if(power>.05&&t-lastRipple>.32){ripples.value[cursor].set(active.x,active.z,t,power);cursor=(cursor+1)%12;lastRipple=t;}}else vehicle.value.z=0;
   // Match the five-second lifetime in the shader, including on a clock reset.
   activeRipples.value=ripples.value.some(r=>r.w!==0&&t-r.z<5);
  }};
}
