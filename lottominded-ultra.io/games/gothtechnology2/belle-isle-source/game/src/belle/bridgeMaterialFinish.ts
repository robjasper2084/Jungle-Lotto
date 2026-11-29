import * as T from 'three';
/** World-space bridge weathering. PBR/geometry unchanged; no AO fullscreen pass,
 * network textures or added draw calls. CC0 texture atlases remain an authoring
 * candidate until offline bake and screenshot review pass. */
export type BridgeFinish='aged-concrete'|'weathered-red-iron'|'rusted-steel';
export function bridgeFinishFragment(type:BridgeFinish):string{
 const common='{\nfloat belleBridgePitted=.5+.25*sin(bridgeWorld.x*2.13+bridgeWorld.z*.71)+.25*sin(bridgeWorld.z*1.72-bridgeWorld.y*2.32);\n'
  +'float belleBridgeGrain=fract(sin(dot(floor(bridgeWorld.xz*9.),vec2(12.9898,78.233)))*43758.5453);\n'
  +'float belleBridgeAA=1.-smoothstep(.3,1.8,length(fwidth(bridgeWorld.xz))*9.);\n';
 if(type==='aged-concrete')return common+
  'float waterStain=1.-smoothstep(.2,2.3,bridgeWorld.y);\n'
  +'float chalk=smoothstep(.5,.83,belleBridgePitted);\n'
  +'float belleMineralStreak=smoothstep(.68,.94,.5+.5*sin(bridgeWorld.x*.73+sin(bridgeWorld.z*.21)*1.9))*(1.-smoothstep(3.,9.,bridgeWorld.y));\n'
  +'diffuseColor.rgb*=vec3(.93,.95,.93)*(.88+.16*belleBridgePitted-.09*waterStain-.08*(1.-smoothstep(1.2,5.8,bridgeWorld.y))-.055*belleMineralStreak);\n'
  +'diffuseColor.rgb*=1.+(belleBridgeGrain-.5)*.05*belleBridgeAA;\n'
  +`// Dark pier shoes, a mineral tide mark and horizontal concrete lift joints.
#ifdef USE_MAP
// The inherited masonry atlas contains brick courses. These spans are poured concrete.
diffuseColor.rgb=mix(vec3(.46,.445,.404)*diffuse,diffuseColor.rgb,.19);
#endif
float waterEdge=1.04+.12*(belleBridgePitted-.5);
float pierFoot=1.-smoothstep(waterEdge-.08,waterEdge+.16,bridgeWorld.y);
float tideLine=1.-smoothstep(.035,.13+fwidth(bridgeWorld.y),abs(bridgeWorld.y-waterEdge));
float lift=abs(fract(bridgeWorld.y/1.24+.17)-.5)*1.24;
float joint=(1.-smoothstep(.01,.033+fwidth(bridgeWorld.y),lift))*belleBridgeAA;
diffuseColor.rgb*=mix(vec3(1.),vec3(.53,.57,.55),pierFoot)*(1.-joint*.12);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.54,.56,.52),chalk*.08+tideLine*.16);
}
`;
 if(type==='weathered-red-iron')return common+
  'float ironOxide=smoothstep(.61,.90,belleBridgePitted)*.15;\n'
  +'diffuseColor.rgb*=.91+.12*belleBridgePitted;\n'
  +'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.21,.085,.049),ironOxide);\n}\n';
 return common+
  'float rust=smoothstep(.47,.79,belleBridgePitted)*.30;\n'
  +'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.15,.09),rust);\n'
  +'diffuseColor.rgb*=.94+.09*(belleBridgeGrain-.5)*belleBridgeAA;\n}\n';
}
export function finishBridgeMaterial(material:T.MeshStandardMaterial,type:BridgeFinish){
 const oldCompile=material.onBeforeCompile,oldKey=material.customProgramCacheKey();
 material.onBeforeCompile=(shader,renderer)=>{
  oldCompile(shader,renderer);
  shader.vertexShader='varying vec3 bridgeWorld;\n'+shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nbridgeWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader='varying vec3 bridgeWorld;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+bridgeFinishFragment(type));
 };
 material.customProgramCacheKey=()=>oldKey+'-belle-bridge-weather-v3-'+type;
 material.roughness=type==='aged-concrete'?.91:type==='weathered-red-iron'?.75:.82;
 material.needsUpdate=true;
 return material;
}
