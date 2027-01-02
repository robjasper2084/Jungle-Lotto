import * as T from 'three';

/**
 * Only for the ten unmodified, untextured, smooth, untangented LOD2 glass
 * meshes printed by the fixture, in r185 WebGL2. Receiver only, no caster.
 * Stock draw sequence for every pane is BackSide then FrontSide. Packed
 * triangles retain original winding and attributes, back copy then front
 * copy per pane, in the actual transparent render-list order. No materials
 * may interleave. The back copy has paneBack = 1 at all three vertices.
 */
export function orderedPaneShader(source:T.MeshStandardMaterial) {
 const compile=source.onBeforeCompile,key=source.customProgramCacheKey();
 const material=source.clone();
 material.side=T.DoubleSide;
 material.forceSinglePass=true;
 material.customProgramCacheKey=()=>key+'|ordered-pane-r185-v1';
 material.onBeforeCompile=(shader,renderer)=>{
  // Retain both the evening lights and the atmosphere uniforms by reference.
  compile.call(source,shader,renderer);
  const marker='#include <defaultnormal_vertex>';
  // Under FLIP_SIDED, stock r185 negates transformedNormal here, before
  // normal_vertex AND before the directional shadow normal bias is formed.
  shader.vertexShader='#undef DOUBLE_SIDED\nattribute float paneBack;\nflat out float vPaneBack;\n'+
   shader.vertexShader.replace(marker,marker+`
    vPaneBack = paneBack;
    if (paneBack > 0.5) transformedNormal = - transformedNormal;`);
  // Stock r185 culling labels surviving fragments front-facing in both
  // separate draws. For this material, faceDirection has no active user
  // when DOUBLE_SIDED is disabled. Preserve every derivative before discard.
  shader.fragmentShader='#undef DOUBLE_SIDED\nflat in float vPaneBack;\n'+
   shader.fragmentShader.replace(/}\s*$/, `
    if ((vPaneBack > 0.5) == gl_FrontFacing) discard;
   }`);
 };
 return material;
}
