import * as T from 'three';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import type {CanalEcologyZone} from './canalEcologyPlan.ts';
import {getDisplayedWater, INLAND_WATER_DATUM} from './displayedWater.ts';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {getWorldWeather} from './weatherRegistry.ts';

// Replace the preview's diffuse margin treatment. The host still owns the
// reflected sky, specular lighting and waves. The matching Fresnel factor limits
// the diffuse return as the viewer approaches a grazing angle.
export const canalSiltOptics = `   vec2 canalRefracted=canalMarginWorld.xz-canalNormal.xz*canalDepth*.38;
   float canalSilt=.5+.5*sin(canalRefracted.x*2.1+sin(canalRefracted.y*1.7))*sin(canalRefracted.y*2.3);
   vec3 canalExtinction=vec3(.96,.61,.40)+canalSilt*vec3(.22,.28,.44);
   vec3 canalTransmittance=exp(-canalExtinction*canalPath);
   float canalGrazing=1.-clamp(abs(dot(canalView,canalNormal)),0.,1.);
   float canalGrazing2=canalGrazing*canalGrazing;
   float canalThrough=.975*(1.-canalGrazing2*canalGrazing2*canalGrazing);
   vec3 canalSediment=mix(vec3(.38,.35,.24),vec3(.58,.50,.32),canalSilt);
   vec3 canalLight=max(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse,vec3(0.));
   vec3 canalScatter=(1.-canalTransmittance)*mix(vec3(.10,.16,.15),vec3(.20,.21,.16),canalSilt);
   vec3 canalBottom=canalSediment*canalTransmittance*canalTransmittance*.48;
   vec3 canalDiffuse=reflectedLight.indirectDiffuse*canalTransmittance+canalLight*(canalBottom+canalScatter);
   reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,canalDiffuse*canalThrough,canalBlend*.40);`;

type BankScope = 'zones' | 'woodside';
const bankScopes = new Map<string, BankScope>([
 ['Joined canal and lagoon banks', 'zones'],
 ['Nashua Canal · Woodside stone banks', 'woodside'],
]);
type Compile = T.Material['onBeforeCompile'];
type ProgramKey = T.Material['customProgramCacheKey'];
const finishedBanks = new WeakSet<T.MeshStandardMaterial>();

const bankWorld = `#include <project_vertex>
vec4 canalFinishPosition=vec4(transformed,1.);
#ifdef USE_BATCHING
 canalFinishPosition=batchingMatrix*canalFinishPosition;
#endif
#ifdef USE_INSTANCING
 canalFinishPosition=instanceMatrix*canalFinishPosition;
#endif
canalFinishWorld=(modelMatrix*canalFinishPosition).xyz;`;
const bankZoneUniforms = `uniform vec3 canalFinishZones[3];
uniform int canalFinishZoneCount;
`;
const bankZoneMask = `float canalFinishMask=0.;
for(int zone=0;zone<3;zone++)if(zone<canalFinishZoneCount){
 vec3 area=canalFinishZones[zone];
 float distanceToZone=length(canalFinishWorld.xz-area.xy);
 canalFinishMask=max(canalFinishMask,1.-smoothstep(max(0.,area.z-5.),area.z,distanceToZone));
}`;

function bankFinish(scope: BankScope) {
 return `${scope === 'zones' ? bankZoneMask : 'float canalFinishMask=1.;'}
// Derivatives stay outside the branch so pixels at the edge of a zone
// use the same filter as their active neighbours.
vec3 canalFinishFootprint=fwidth(canalFinishWorld);
canalFinishMask*=canalFinishEnabled;
if(canalFinishMask>0.){
 vec3 p=canalFinishWorld;
 float stain=.5+.5*sin(dot(p.xz,vec2(1.47,.93)))*sin(dot(p.xz,vec2(.68,-1.96)));
 float edge=p.y-${INLAND_WATER_DATUM}+(stain-.5)*.13;
 float wet=1.-smoothstep(.025,.34,edge);
 float moss=(1.-smoothstep(.09,.38,abs(edge-.14)))*smoothstep(.30,.81,stain);
 float deposit=(1.-smoothstep(.16,.56,abs(edge-.15)))*(.30+.70*stain);
 float grainFilter=1.-smoothstep(.45,2.3,dot(canalFinishFootprint,vec3(34.,58.,30.)));
 float grain=sin(dot(p,vec3(34.,17.,13.)))*sin(dot(p,vec3(-16.,58.,30.)))*grainFilter;
 vec3 finish=mix(vec3(1.),vec3(.78,.84,.85),wet*.64);
 finish*=mix(vec3(1.),vec3(1.10,1.02,.85),deposit*.31);
 finish*=mix(vec3(1.),vec3(.66,.79,.48),moss*.55);
 diffuseColor.rgb*=mix(vec3(1.),finish*(1.+.055*grain),canalFinishMask);
 roughnessFactor=mix(roughnessFactor,max(.40,roughnessFactor-.23+.018*grain),canalFinishMask*wet*.72);
}
#include <metalnessmap_fragment>`;
}

/** Reuse the two named bank materials. Their geometry, maps, and normal and
 * shadow paths stay authoritative. An unrelated mesh may share a material,
 * so decorate it only when every use has the same bank scope. */
export function installCanalBankFinish(scene: T.Scene, zones: readonly CanalEcologyZone[]) {
 if (zones.length > 3 || zones.some(z => ![z.x,z.z,z.radius].every(Number.isFinite) || z.radius <= 0 || z.radius > 80)) {
  throw Error('Invalid bounded canal bank zones');
 }
 const usage = new Map<T.MeshStandardMaterial, {scope: BankScope | undefined; meshes: Set<T.Mesh>}>();
 scene.traverse(object => {
  if (!(object instanceof T.Mesh)) return;
  const scope = bankScopes.get(object.name);
  if (!scope) return;
  for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
   if (!(material instanceof T.MeshStandardMaterial)) continue;
   const use = usage.get(material);
   if (!use) usage.set(material, {scope, meshes: new Set([object])});
   else if (use.scope !== scope) use.scope = undefined;
   else use.meshes.add(object);
  }
 });
 if (usage.size) scene.traverse(object => {
  if (!(object instanceof T.Mesh) || bankScopes.has(object.name)) return;
  for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
   if (!(material instanceof T.MeshStandardMaterial)) continue;
   usage.delete(material);
  }
 });
 const saved = new Map<T.MeshStandardMaterial, {compile: Compile; key: ProgramKey; wrapped: Compile; wrappedKey: ProgramKey}>();
 const meshes = new Set<T.Mesh>();
 const enabled = {value: 1};
 const zoneUniforms = {
  canalFinishZones: {value: Array.from({length: 3}, (_, i) => zones[i] ? new T.Vector3(zones[i].x, zones[i].z, zones[i].radius) : new T.Vector3())},
  canalFinishZoneCount: {value: zones.length},
 };
 for (const [material, {scope, meshes: owners}] of usage) {
  if (!scope || (scope === 'zones' && !zones.length) || finishedBanks.has(material)) continue;
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  const program = key.call(material);
  const finish = bankFinish(scope);
  const varying = 'varying vec3 canalFinishWorld;\n';
  const wrapped: Compile = function (this: T.Material, shader, renderer) {
   compile.call(this, shader, renderer);
   // A later decorator can retain this wrapper after disposal. Keep its
   // shader layout stable and let the shared uniform deactivate the finish.
   const alreadyComposed = shader.uniforms.canalFinishEnabled != null;
   shader.uniforms.canalFinishEnabled = enabled;
   if (scope === 'zones') Object.assign(shader.uniforms, zoneUniforms);
   if (alreadyComposed) return;
   shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', bankWorld);
   shader.fragmentShader = varying + 'uniform float canalFinishEnabled;\n' + (scope === 'zones' ? bankZoneUniforms : '')
    + shader.fragmentShader.replace('#include <metalnessmap_fragment>', finish);
  };
  const wrappedKey = () => program + '|native-canal-bank-finish-v1-' + scope;
  saved.set(material, {compile, key, wrapped, wrappedKey});
  material.onBeforeCompile = wrapped;
  material.customProgramCacheKey = wrappedKey;
  inheritAtmosphereProgram(material, compile);
  registerSharedGeometryShader(material, compile);
  material.needsUpdate = true;
  finishedBanks.add(material);
  for (const mesh of owners) meshes.add(mesh);
 }
 return {
  stats: {meshes: meshes.size, materials: saved.size, extraDraws: 0, extraTextures: 0, renderTargets: 0},
  dispose() {
   if (!enabled.value) return;
   enabled.value = 0;
   for (const [material, {compile, key, wrapped, wrappedKey}] of saved) {
    if (material.onBeforeCompile === wrapped) material.onBeforeCompile = compile;
    if (material.customProgramCacheKey === wrappedKey) material.customProgramCacheKey = key;
    material.needsUpdate = true;
    finishedBanks.delete(material);
   }
   saved.clear();
  },
 };
}

export const CANAL_PLANT_MAX_SWAY = .0065;

export function applyCanalPlantSway(shader: T.WebGLProgramParametersWithUniforms, time: T.IUniform<number>) {
 shader.uniforms.canalPlantTime = time;
 shader.vertexShader = 'uniform float canalPlantTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 #ifdef USE_INSTANCING
  vec3 canalPlantOrigin=(modelMatrix*instanceMatrix[3]).xyz;
  float canalPlantPhase=dot(canalPlantOrigin.xz,vec2(.73,1.09));
  float canalPlantTip=smoothstep(0.,.82,position.y);
  transformed.xz+=vec2(.8,.6)*(${CANAL_PLANT_MAX_SWAY}*canalPlantTip*sin(canalPlantTime*1.25+canalPlantPhase));
 #endif`);
}

/** Weather's visual clock holds steady when paused or reduced motion is
 * active. Standalone views can consume a prepared displayed-water frame. */
export function syncCanalPlantSway(scene: T.Scene, time: T.IUniform<number>) {
 const weather = getWorldWeather(scene);
 if (weather) {
  time.value = weather.uniforms.belleWeatherTime.value;
  return;
 }
 const frame = getDisplayedWater(scene)?.snapshot();
 if (frame?.running && !frame.reducedMotion) time.value = frame.time;
}
