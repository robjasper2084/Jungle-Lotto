import * as T from 'three';

/** Preview-only continuous soil pigment over the existing material preparation.
 * Uses world-space coordinates, no parcel border or repeating line mask.
 * Existing loaded PBR skin preparation remains responsible for micro-relief.
 */
export function dressOrganicSoil(material:T.MeshStandardMaterial,woodland=false){
 const base=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.onBeforeCompile=(shader,renderer)=>{
  base(shader,renderer);
  shader.vertexShader='varying vec2 lifeSoilXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nlifeSoilXZ=(modelMatrix*vec4(transformed,1.)).xz;');
  const helpers='varying vec2 lifeSoilXZ;\n'+
   'float lifeSoilHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n'+
   'float lifeSoilNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(lifeSoilHash(i),lifeSoilHash(i+vec2(1.,0.)),f.x),mix(lifeSoilHash(i+vec2(0.,1.)),lifeSoilHash(i+1.),f.x),f.y);}\n';
  const body='\nvec2 lifeQ=lifeSoilXZ;\n'+
   'float lifeBroad=lifeSoilNoise(lifeQ*.11);\n'+
   'float lifePatch=lifeSoilNoise(lifeQ*.79+vec2(lifeBroad*4.));\n'+
   'float lifeDetail=1.-smoothstep(.02,.16,length(fwidth(lifeQ)));\n'+
   'float lifeFleck=lifeSoilNoise(lifeQ*13.+vec2(lifePatch));\n'+
   'diffuseColor.rgb*=mix(vec3(.72,.68,.57),vec3(1.16,1.09,.94),lifeBroad*.55+lifePatch*.45);\n'+
   'diffuseColor.rgb*=mix(1.,mix(.77,1.12,lifeFleck),lifeDetail);\n'+
   (woodland?'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.13,.075),smoothstep(.71,.89,lifeFleck)*lifeDetail*.31);\n':'');
  shader.fragmentShader=helpers+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>'+body);
 };
 material.customProgramCacheKey=()=>key+'-living-organic-soil-v1'+(woodland?'-woodland':'-garden');
 material.needsUpdate=true;
}
