import type {MeshStandardMaterial} from 'three';

/** Reference-mode preview ONLY: relief without modifying authored geometry,
 * original vertex attributes, tree placement, alpha or shadow materials. */
const prepared=new WeakSet<MeshStandardMaterial>();
export function applyReferenceMapleLighting(material:MeshStandardMaterial){
 if(prepared.has(material))return;
 prepared.add(material);
 const previous=material.onBeforeCompile,identity=material.customProgramCacheKey();
 material.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  if(!shader.vertexShader.includes('#include <beginnormal_vertex>')||!shader.fragmentShader.includes('#include <color_fragment>'))
   throw Error('Reference maple shader chunks unavailable');
  shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
#ifdef USE_COLOR
 // Normal-only camber, no altered positions or silhouettes.
 float belleMapleLeaf=smoothstep(0.14,0.28,dot(color.rgb,vec3(0.2126,0.7152,0.0722)));
 objectNormal=normalize(objectNormal+belleMapleLeaf*vec3(uv.x*0.11,0.0,(uv.y-0.08)*0.08));
#endif
`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
#ifdef USE_COLOR
 // Keep every opaque crown-core triangle; brighten its near-black pigment
 // while retaining geometry-driven light and a stable vertical tonal gradient.
 float belleMapleCore=1.0-smoothstep(0.10,0.20,dot(vColor.rgb,vec3(0.2126,0.7152,0.0722)));
 float belleMapleRelief=1.90+0.35*clamp(localTreePos.y/17.0,0.0,1.0);
 diffuseColor.rgb*=mix(1.0,belleMapleRelief,belleMapleCore);
#endif
`);
 };
 material.customProgramCacheKey=()=>identity+'|belle-reference-maple-relief-v1';
 material.needsUpdate=true;
}
