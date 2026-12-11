/** Optional scene material art shading. No global ShaderChunk mutation. */
export const ART_SCENE_MODE = {value: 0};
export const ART_SCENE_KEY = '|belle-alternate-material-art-v1';
export type ArtShader = {vertexShader:string; fragmentShader:string; uniforms:Record<string,{value:unknown}>};
const marker = 'varying vec3 belleArtRestPosition;';
const vertexAnchor = '#include <begin_vertex>';
const fragmentAnchor = '#include <opaque_fragment>';

/** Rest-space coordinates stay attached to rigid models and skinned vertices.
 * Continuous functions and derivative attenuation reduce brush aliasing.
 * There is no frame counter, random seed, time uniform or extra render pass.
 * This only targets standard/physical color shaders with the expected contract.
 */
export const ART_SCENE_FRAGMENT = `
if (belleArtSceneMode > .5 && belleArtSceneMode < 1.5) {
  // Band the actual direct diffuse irradiance, not final screen RGB.
  // Leave specular, indirect illumination, emissive and alpha paths intact.
  float belleArtAlbedo = max(dot(diffuseColor.rgb, vec3(.2126,.7152,.0722)), .025);
  float belleArtDirect = dot(reflectedLight.directDiffuse, vec3(.2126,.7152,.0722));
  float belleArtSteps = 4.0 * belleArtDirect / belleArtAlbedo;
  float belleArtWidth = clamp(fwidth(belleArtSteps), .025, .49);
  float belleArtBand = floor(belleArtSteps) + smoothstep(.5-belleArtWidth,.5+belleArtWidth,fract(belleArtSteps));
  if (belleArtSteps > .001) {
    float belleArtRatio = clamp(belleArtBand / belleArtSteps, .30, 1.65);
    outgoingLight += reflectedLight.directDiffuse * (belleArtRatio - 1.0);
  }
} else if (belleArtSceneMode > 1.5) {
  vec3 belleArtP = belleArtRestPosition;
  float belleArtAlong = dot(belleArtP,vec3(.87,.31,.38)) * 15.0;
  float belleArtAcross = dot(belleArtP,vec3(-.30,.90,.31)) * 53.0;
  float belleArtPhase = belleArtAcross + 1.3*sin(belleArtAlong);
  float belleArtFade = 1.0-smoothstep(.25,2.0,fwidth(belleArtPhase));
  float belleArtStroke = sin(belleArtPhase)*(.6+.4*cos(belleArtAlong));
  outgoingLight *= 1.0 + .085*belleArtStroke*belleArtFade;
  outgoingLight = mix(outgoingLight, outgoingLight*vec3(1.05,1.015,.96), .55);
}
`;

export function composeSceneArt(shader: ArtShader): boolean {
  if (shader.fragmentShader.includes('uniform float belleArtSceneMode;')) {
    shader.uniforms.belleArtSceneMode = ART_SCENE_MODE;
    return true;
  }
  if (!shader.vertexShader.includes(vertexAnchor) || !shader.fragmentShader.includes(fragmentAnchor) ||
      !shader.fragmentShader.includes('#include <lights_physical_fragment>') ||
      !shader.fragmentShader.includes('outgoingLight') || !shader.fragmentShader.includes('reflectedLight')) return false;
  shader.vertexShader = marker + '\n' + shader.vertexShader.replace(vertexAnchor, vertexAnchor+'\nbelleArtRestPosition = position;');
  shader.fragmentShader = marker+'\nuniform float belleArtSceneMode;\n'+shader.fragmentShader.replace(fragmentAnchor, ART_SCENE_FRAGMENT+'\n'+fragmentAnchor);
  shader.uniforms.belleArtSceneMode = ART_SCENE_MODE;
  return true;
}
