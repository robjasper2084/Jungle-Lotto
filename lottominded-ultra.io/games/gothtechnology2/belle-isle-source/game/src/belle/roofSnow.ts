/** Only roof-exclusive material names verified in JeffersonBuildings and CoastGuard.
 * Never infer a roof from generic stone, glass, copper or shared material names.
 */
export const LIVE_ROOF_SNOW_KEY='belle-live-roof-snow-v1';
const names=new Set(['Jefferson slate roof shingles','Station roof membrane']);
export function supportsRoofSnow(name:string){return names.has(name);}
/** Bound into the existing atmosphere shader after its world position is available.
 * Geometric view-space normal projected onto world up excludes walls and undersides.
 * Snow changes appearance only: original vertex positions, silhouettes and alpha stay put.
 */
export const ROOF_SNOW_GLSL=`
 if(belleRoofSnowCoverage>0.0 && gl_FrontFacing){
  float roofSnowUp=dot(nonPerturbedNormal,viewMatrix[1].xyz);
  float roofSnowSlope=smoothstep(.25,.8,roofSnowUp);
  vec2 roofSnowXZ=belleAtmosphereWorld.xz;
  float roofSnowPatch=.5+.25*sin(roofSnowXZ.x*.82+sin(roofSnowXZ.y*.63))+.25*sin(roofSnowXZ.y*1.16);
  float roofSnowAmount=smoothstep(roofSnowPatch*.66,roofSnowPatch*.66+.26,belleRoofSnowCoverage)*roofSnowSlope;
  if(roofSnowAmount>0.0){
   float roofSnowLuma=clamp(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)),0.,1.);
   vec3 roofSnowTint=vec3(.81,.87,.94)*(.82+.18*roofSnowLuma);
   diffuseColor.rgb=mix(diffuseColor.rgb,roofSnowTint,roofSnowAmount*.94);
   roughnessFactor=mix(roughnessFactor,.91,roofSnowAmount);
   metalnessFactor=mix(metalnessFactor,0.,roofSnowAmount);
  }
 }
`;
export function roofSnowShader(fragment:string):string{
 if(fragment.includes('uniform float belleRoofSnowCoverage;'))return fragment;
 const anchor='#include <normal_fragment_maps>';
 if(!fragment.includes('varying vec3 belleAtmosphereWorld;')||fragment.split(anchor).length!==2)return fragment;
 return 'uniform float belleRoofSnowCoverage;\n'+fragment.replace(anchor,anchor+ROOF_SNOW_GLSL);
}
export function roofSnowProgramKey(key:string,enabled:boolean){return !enabled||key.split('|').includes(LIVE_ROOF_SNOW_KEY)?key:key+'|'+LIVE_ROOF_SNOW_KEY;}
