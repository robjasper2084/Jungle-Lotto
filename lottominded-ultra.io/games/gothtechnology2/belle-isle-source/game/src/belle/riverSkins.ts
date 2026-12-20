import * as T from 'three';
import type {VesselKind} from './riverTrafficPlan.ts';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';

// The four horizontal albedo strips share a single sRGB texture. Only UVs on
// the painted topsides sample it. Keep the original palette during loading
// and on failure, including when a CPU-only fixture has no image decoder.
const rows:Record<VesselKind,number>={freighter:0,tanker:1,excursion:2,fishing:3};
type Atlas={map:{value:T.Texture|null};ready:{value:number};users:number};
let shared:Atlas|undefined;
const owners=new WeakSet<T.Material>();
function acquire(){
 if(shared){shared.users++;return shared;}
 const atlas:Atlas={map:{value:null},ready:{value:0},users:1};shared=atlas;
 if(typeof Image!=='undefined'&&typeof document!=='undefined'){
  const url=new URL('./assets/river-hulls-4k.webp',import.meta.url).href;
  new T.TextureLoader().load(url,texture=>{
   if(!atlas.users){texture.dispose();return;}
   texture.name='Great Lakes hull paint · 4K';
   texture.colorSpace=T.SRGBColorSpace;
   texture.anisotropy=4;
   atlas.map.value=texture;
   atlas.ready.value=1;
  },undefined,()=>console.warn('River hull texture unavailable. Using the vessel paint colors.'));
 }
 return atlas;
}
export function applyRiverSkin(material:T.MeshStandardMaterial,kind:VesselKind){
 if(owners.has(material))return;
 owners.add(material);
 const atlas=acquire(),offset={value:(3-rows[kind])*.25};
 const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  if(shader.uniforms.riverHullPaint)return;
  Object.assign(shader.uniforms,{riverHullPaint:atlas.map,riverSkinReady:atlas.ready,riverSkinRow:offset});
  shader.vertexShader='attribute float riverPaint; varying vec3 vRiverSkin;\n'+shader.vertexShader.replace(
   '#include <begin_vertex>','#include <begin_vertex>\nvRiverSkin=vec3(uv,riverPaint);');
  shader.fragmentShader='uniform sampler2D riverHullPaint;uniform float riverSkinReady,riverSkinRow;varying vec3 vRiverSkin;\n'+shader.fragmentShader.replace(
   '#include <map_fragment>',`#include <map_fragment>
   #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
    // Keep the waterline and sheer just inside each painted band. At
    // distance, reduce texture contrast before mips reach adjacent bands.
    vec2 hullUV=vec2(.002+.996*vRiverSkin.x,riverSkinRow+.006+.238*vRiverSkin.y);
    vec2 hullDx=dFdx(hullUV),hullDy=dFdy(hullUV),hullFootprint=abs(hullDx)+abs(hullDy);
    float hullWeight=riverSkinReady*vRiverSkin.z*(1.-smoothstep(.018,.066,max(hullFootprint.x,hullFootprint.y)));
    if(hullWeight>.001){
     vec3 paint=textureGrad(riverHullPaint,hullUV,hullDx,hullDy).rgb;
     // Cancel only the base paint factor. Maritime tint, wetness, streaks,
     // light falloff and the original fade still run on the new albedo.
     diffuseColor.rgb*=mix(vec3(1.),paint/max(vColor.rgb,vec3(.001)),hullWeight);
    }
    // Apply the small-craft stripe only to the painted sides, never the deck.
    if(riverSkinRow<.01 && vRiverSkin.z>.5 && vRiverSkin.x>.05 && vRiverSkin.x<.93 && vRiverSkin.y>.793 && vRiverSkin.y<.871)
     diffuseColor.rgb*=vec3(.016,.058,.095)/max(vColor.rgb,vec3(.001));
    if(vRiverSkin.x>=128.){
     vec2 panel=vec2(mod(vRiverSkin.x,2.),vRiverSkin.y);
     if(vRiverSkin.x<130.){
      if(panel.y<.065) diffuseColor.rgb*=vec3(.20,.23,.25)/max(vColor.rgb,vec3(.001));
      else if(panel.y>.71) diffuseColor.rgb*=vec3(.087,.202,.258)/max(vColor.rgb,vec3(.001));
     }else if(vRiverSkin.x<134.){
      float radius=length(panel-.5);
      if(radius>.5 || (vRiverSkin.x<132. && radius<.313))discard;
     }else if(vRiverSkin.x<136.){
      if(panel.y>.813)diffuseColor.rgb*=vec3(.038,.053,.078);
     }else if(abs(panel.y-.49)<.096) diffuseColor.rgb*=vec3(.48,.041,.016)/max(vColor.rgb,vec3(.001));
    }
   #endif`);
 };
 registerSharedGeometryShader(material,previous);inheritAtmosphereProgram(material,previous);
 material.customProgramCacheKey=()=>key+'|great-lakes-hulls-v2';
 function release(){
  material.removeEventListener('dispose',release);
  if(!--atlas.users){atlas.map.value?.dispose();atlas.map.value=null;atlas.ready.value=0;shared=undefined;}
 }
 material.addEventListener('dispose',release);
}
