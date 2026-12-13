import * as T from 'three';
import {DETROIT_RIVER_F0,DETROIT_RIVER_IOR,DETROIT_RIVER_REALISM_ENABLED,getDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';

export function detroitRiverFoamUniforms(scene:T.Scene){
 const environment=getDetroitRiverEnvironment(scene);
 return {
  detroitFoamTint:{value:environment.profile.foamColor},
  detroitFoamTurbidity:{get value(){return environment.profile.turbidity;}},
  detroitFoamLight:{get value(){return environment.light;}}
 };
}

export const detroitRiverFoamGLSL=`
uniform vec3 detroitFoamTint;
uniform float detroitFoamTurbidity,detroitFoamLight;
vec3 detroitFoamColor(float freshness){
 vec3 settled=detroitFoamTint*mix(vec3(.87,.75,.62),vec3(.62,.49,.34),detroitFoamTurbidity);
 vec3 aerated=mix(detroitFoamTint,vec3(.94,.94,.90),.68);
 return mix(settled,aerated,clamp(freshness,0.,1.));
}
`;

/** Add sediment tint and freshly aerated highlights to an existing foam mask. */
export function attachDetroitRiverFoam(scene:T.Scene,material:T.ShaderMaterial,legacyColor:string,freshness:string,lighting:string,enabled=DETROIT_RIVER_REALISM_ENABLED){
 if(!enabled)return;
 Object.assign(material.uniforms,detroitRiverFoamUniforms(scene));
 material.fragmentShader=detroitRiverFoamGLSL+material.fragmentShader.replace(legacyColor,`detroitFoamColor(${freshness})*(${lighting})`);
 material.needsUpdate=true;
}

function bedWaterUniforms(scene:T.Scene){
 const {profile}=getDetroitRiverEnvironment(scene);
 return {
  detroitBedAbsorption:{value:profile.absorption},
  detroitBedScattering:{value:profile.scattering},
  detroitBedScatterColor:{value:profile.scatterColor}
 };
}

const bedWaterGLSL=`
uniform vec3 detroitBedAbsorption,detroitBedScattering,detroitBedScatterColor;
vec3 detroitBedTransmission(float pathLength){
 return exp(-(detroitBedAbsorption+detroitBedScattering)*pathLength);
}
float detroitBedRefractedCosine(float viewCos){
 return sqrt(1.-(1.-viewCos*viewCos)/${(DETROIT_RIVER_IOR**2).toFixed(6)});
}
float detroitBedFresnel(float viewCos){
 return ${DETROIT_RIVER_F0.toFixed(6)}+(1.-${DETROIT_RIVER_F0.toFixed(6)})*pow(1.-viewCos,5.);
}
`;

/** Wet silt and limestone detail on the authored shelf and its existing distant bed. */
export function attachDetroitRiverBed(scene:T.Scene,material:T.MeshLambertMaterial|T.MeshStandardMaterial,clock:{value:number},worldPosition?:string,authoredBaseColor=false){
 const environment=getDetroitRiverEnvironment(scene);
 const position=worldPosition??'detroitBedPosition';
 const uniforms={
  ...bedWaterUniforms(scene),detroitBedClock:clock,detroitBedSun:{value:environment.sunDirection},
  detroitBedSunlight:{get value(){return environment.profile.sunlight;}},
  detroitBedTurbidity:{get value(){return environment.profile.turbidity;}}
 };
 material.customProgramCacheKey=()=> authoredBaseColor?'detroit-river-bed-authored-v1':'detroit-river-bed-v1';
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  if(!worldPosition)shader.vertexShader='varying vec3 detroitBedPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\ndetroitBedPosition=(modelMatrix*vec4(position,1.)).xyz;');
  shader.fragmentShader=bedWaterGLSL+`
${worldPosition?'':'varying vec3 detroitBedPosition;'}
uniform vec3 detroitBedSun;
uniform float detroitBedClock,detroitBedSunlight,detroitBedTurbidity;
`+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 vec2 bedXZ=${position}.xz;
 float bedDepth=max(0.,-${position}.y);
 // Irregular exposed limestone among the lower-contrast silt drapes.
 float deposit=sin(dot(bedXZ,vec2(.52,.31)))+.61*sin(dot(bedXZ,vec2(-.33,.94)))+.29*cos(dot(bedXZ,vec2(1.4,.66)));
 float exposed=smoothstep(.40,1.00,deposit-.35*detroitBedTurbidity);
 vec2 gravelGrid=bedXZ*3.15;
 vec2 gravelCell=floor(gravelGrid);
 vec3 gravelHash=fract(vec3(gravelCell.xyx)*.1031);
 gravelHash+=dot(gravelHash,gravelHash.yzx+33.33);
 float grain=fract((gravelHash.x+gravelHash.y)*gravelHash.z);
 vec2 offset=abs(fract(gravelGrid)-.5-.21*(vec2(grain,fract(grain*11.9))-.5));
 float radius=.042+.23*grain;
 float stoneShape=max(offset.x+.42*offset.y,offset.y+.25*offset.x);
 float footprint=max(length(dFdx(gravelGrid)),length(dFdy(gravelGrid)));
 float gravel=(1.-smoothstep(radius-.022,radius+.028,stoneShape))*smoothstep(.41,.70,grain);
 gravel*=smoothstep(-.58,.68,deposit)*(1.-smoothstep(.22,.86,footprint));
 float ripple=cos(dot(bedXZ,vec2(14.,7.))+1.7*sin(dot(bedXZ,vec2(.87,-1.43))));
 float siltBands=1.+.095*ripple*(1.-smoothstep(.14,.48,footprint));
 vec3 silt=mix(vec3(.29,.231,.154),vec3(.24,.193,.137),detroitBedTurbidity)*siltBands;
 vec3 limestone=mix(vec3(.35,.35,.315),vec3(.47,.461,.411),grain);
 vec3 bedColor=mix(silt,limestone,max(.78*exposed,.94*gravel));
 float waterDensity=cameraPosition.y<0.?.13+.10*detroitBedTurbidity:1.;
 vec3 downwelling=detroitBedTransmission(waterDensity*bedDepth/max(.54,detroitBedSun.y));
 diffuseColor.rgb=${authoredBaseColor?'diffuseColor.rgb':'bedColor'}*mix(vec3(.11,.18,.16),vec3(1.),downwelling);
 `).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 if(detroitBedSunlight>.002){
  vec2 focus=bedXZ+detroitBedSun.xz*(bedDepth/max(.3,detroitBedSun.y));
  focus+=.28*sin(focus.yx*vec2(2.12,1.72)+detroitBedClock*vec2(.54,-.39)+sin(focus*1.21));
  float crossing=sin(dot(focus,vec2(5.4,3.2))-detroitBedClock*.92)+.72*cos(dot(focus,vec2(-2.7,4.8))+detroitBedClock*.68);
  float caustic=(1.-smoothstep(.015,.24,abs(crossing)))*(1.-smoothstep(.13,.48,footprint));
  float clarity=exp(-(.92+1.9*detroitBedTurbidity)*bedDepth*waterDensity)*(1.-.70*detroitBedTurbidity);
  totalEmissiveRadiance+=vec3(.093,.115,.095)*caustic*clarity*detroitBedSunlight;
 }
 `);
 };
}

export function applyDetroitRiverShelfOptics(scene:T.Scene,shader:T.WebGLProgramParametersWithUniforms){
 Object.assign(shader.uniforms,bedWaterUniforms(scene));
 shader.fragmentShader=bedWaterGLSL+shader.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
 if(shelfBounds.z>0.){
  vec2 shelfUv=(riverWorld.xz-shelfBounds.xy)/shelfBounds.zw;
  if(all(greaterThanEqual(shelfUv,vec2(0.)))&&all(lessThanEqual(shelfUv,vec2(1.)))){
   float d=texture2D(shelfMap,shelfUv).r;
   float shallow=1.-smoothstep(.02,.83,d);
   vec2 shelfEdge=min(shelfUv,1.-shelfUv)*shelfBounds.zw;
   float shelfBlend=shallow*smoothstep(0.,3.,min(shelfEdge.x,shelfEdge.y));
   float facing=clamp(abs(normalize(cameraPosition-riverWorld).y),0.,1.);
   if(cameraPosition.y>=riverWorld.y){
    float rayCos=detroitBedRefractedCosine(facing);
    vec3 transmission=detroitBedTransmission((5.5*d)/rayCos);
    float transmitted=dot(transmission,vec3(.2126,.7152,.0722));
    float fresnel=detroitBedFresnel(facing);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,detroitBedScatterColor,shelfBlend*(1.-fresnel)*(1.-transmitted)*.52);
    gl_FragColor.a=1.-shelfBlend*.84*(1.-fresnel)*transmitted;
   }else{
    gl_FragColor.a=1.-shallow*(.34+.42*facing);
   }
  }
 }
 `);
}

export function applyDetroitRiverBeachOptics(scene:T.Scene,shader:T.WebGLProgramParametersWithUniforms){
 const environment=getDetroitRiverEnvironment(scene);
 Object.assign(shader.uniforms,bedWaterUniforms(scene),{detroitBedLight:{get value(){return environment.light;}}});
 shader.fragmentShader=bedWaterGLSL+'uniform float detroitBedLight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
 float shoreBlend=1.-smoothstep(26.,36.,beachDepth.z);
 float viewCos=clamp(abs(normalize(cameraPosition-riverWorld).y),0.,1.);
 float shoreFresnel=detroitBedFresnel(viewCos);
 if(cameraPosition.y>=riverWorld.y){
  vec3 transmission=detroitBedTransmission(beachDepth.x/detroitBedRefractedCosine(viewCos));
  float transmitted=dot(transmission,vec3(.2126,.7152,.0722));
  float depthAlpha=1.-transmitted*(1.-shoreFresnel);
  diffuseColor.a=mix(1.,depthAlpha,shoreBlend);
  vec3 scatter=detroitBedScatterColor*(.08+.92*detroitBedLight);
  outgoingLight=mix(outgoingLight,scatter,shoreBlend*.6*(1.-shoreFresnel)*(1.-transmitted));
 }else{
  // Retain the submerged surface blend while the underwater view owns attenuation.
  float submergedCos=max(.15,viewCos);
  float depthAlpha=1.-exp(-.55*beachDepth.x/submergedCos)*(1.-detroitBedFresnel(submergedCos));
  diffuseColor.a=mix(1.,depthAlpha,shoreBlend);
 }
 #include <opaque_fragment>`);
}
