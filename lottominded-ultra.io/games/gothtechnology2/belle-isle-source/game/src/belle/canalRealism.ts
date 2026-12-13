import * as T from 'three';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import type {CanalEcologyMargin, CanalEcologyPlan, CanalEcologyZone} from './canalEcologyPlan.ts';
import {getShoreSurfaces} from './shoreStone.ts';
import {segment, type ParkMap} from './terrain.ts';
import {getDisplayedWater, INLAND_WATER_DATUM} from './displayedWater.ts';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {getWorldWeather} from './weatherRegistry.ts';

// Authored planting segments are concentrated at the centre of each habitat.
// Also cover the approach from the Guide and both banks as the player moves.
// Only the original planted water bodies and zones can contribute.
export function mappedCanalEdges(map: ParkMap, plan: CanalEcologyPlan) {
 const result: CanalEcologyMargin[] = [];
 for (const zone of plan.zones) {
  const ids = new Set(plan.plants.filter(p => p.zoneId === zone.id).map(p => p.waterId));
  for (const water of map.water) {
   if (!ids.has(water.id)) continue;
   for (const ring of [water.points,...water.holes]) {
    for (let i = 0; i < ring.length; i++) {
     const a = ring[i], b = ring[(i+1)%ring.length];
     if (Math.hypot(b[0]-a[0],b[1]-a[1]) < .01 || segment(zone.x,zone.z,a,b).d >= zone.radius) continue;
     result.push({ax:a[0],az:a[1],bx:b[0],bz:b[1],zoneId:zone.id});
    }
   }
  }
 }
 return result;
}

// The original overlapping strips end with nonzero opacity. Feather their
// outer and side edges only in planted zones. The zone test runs per vertex, and the
// existing fragment shader still owns time, tint, opacity and tone mapping.
export function featherCanalShallows(scene: T.Scene, zones: T.IUniform<T.Vector3[]>, count: T.IUniform<number>) {
 const edge = scene.getObjectByName('Lagoon shallow-depth and ripple gradient');
 if (!(edge instanceof T.Mesh) || !(edge.material instanceof T.ShaderMaterial)) return;
 const material = edge.material;
 const compile = material.onBeforeCompile, key = material.customProgramCacheKey, original = key.call(material);
 const wrapped: Compile = function (this:T.Material,shader,renderer) {
  compile.call(this,shader,renderer);
  shader.uniforms.canalMarginZones = zones;
  shader.uniforms.canalMarginZoneCount = count;
  // planShallows writes each indexed strip as two independent vertex pairs,
  // with the two even IDs at the start and the two odd IDs at the end.
  const varying = 'varying float canalFeather; varying float canalAlong;\n';
  shader.vertexShader = varying + 'uniform vec3 canalMarginZones[3]; uniform int canalMarginZoneCount;\n'
   + shader.vertexShader.replace('void main(){',`void main(){
   canalAlong=float(gl_VertexID%2);
   canalFeather=0.;
   for(int i=0;i<3;i++)if(i<canalMarginZoneCount){
    vec3 zone=canalMarginZones[i];
    canalFeather=max(canalFeather,1.-smoothstep(zone.z-5.,zone.z,length(position.xz-zone.xy)));
   }
  `);
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <tonemapping_fragment>',
   `float featherEnd=smoothstep(0.,.23,min(canalAlong,1.-canalAlong));
   float featherSide=1.-smoothstep(.16,.97,v.y);
   gl_FragColor.a*=mix(1.,.72*featherEnd*featherSide,canalFeather);
   #include <tonemapping_fragment>`);
 };
 const wrappedKey=()=>original+'|canal-shoal-fade-v1';
 material.onBeforeCompile=wrapped;
 material.customProgramCacheKey=wrappedKey;
 material.needsUpdate=true;
 return () => {
  if(material.onBeforeCompile===wrapped)material.onBeforeCompile=compile;
  if(material.customProgramCacheKey===wrappedKey)material.customProgramCacheKey=key;
  material.needsUpdate=true;
 };
}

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

// Project the wave-reflected sight line onto the closest bank tangent.
// Its lip is at 2.005 m. This approximates soil and turf radiance without
// rendering the island a second time or reflecting off-camera objects.
export const canalBankReflection = `
   vec3 canalRay=reflect(-canalView,canalNormal);
   float across=dot(canalRay.xz,canalToBank)/max(.01,canalBank);
   float reach=canalBank/max(.04,across);
   float heightAtBank=reach*max(0.,canalRay.y);
   float lip=2.005-${INLAND_WATER_DATUM};
   float coverage=smoothstep(.04,.26,across)*(1.-smoothstep(lip-.16,lip+.09,heightAtBank));
   vec2 hit=canalMarginWorld.xz+canalRay.xz*reach;
   float mottling=.5+.5*sin(dot(hit,vec2(2.9,1.87)))*sin(dot(hit,vec2(-1.3,4.1)));
   vec3 earth=mix(vec3(.19,.14,.09),vec3(.33,.47,.19),smoothstep(.48,.91,heightAtBank));
   vec3 bankLight=canalLight*earth*(.67+.43*mottling);
   float reflectance=1.-canalThrough;
   reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,bankLight*reflectance,coverage*canalBlend*.88);`;


type BankScope = 'zones' | 'woodside';
const bankScopes = new Map<string, BankScope>([
 ['Joined canal and lagoon banks', 'zones'],
 ['Nashua Canal · Woodside stone banks', 'woodside'],
]);
type Compile = T.Material['onBeforeCompile'];
type ProgramKey = T.Material['customProgramCacheKey'];
const finishedBanks = new WeakSet<T.MeshStandardMaterial>();

// Three r185 skips onBeforeCompile on a program cache hit. Keep the uniform
// cells seen by the first compile when the same scene switches finishes.
function bankUniforms() {
 return {
  canalFinishEnabled: {value: 0},
  canalFinishZones: {value: Array.from({length: 3}, () => new T.Vector3())},
  canalFinishZoneCount: {value: 0},
 };
}
const idleBankUniforms = new WeakMap<T.Scene, ReturnType<typeof bankUniforms>>();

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

// World-space UVs stay fixed while the camera moves. Sample the mapped
// zones only, with screen derivatives taken before the varying mask.
const surfaceFinish = {
 zones: `
 vec2 shoreUV=mat2(.8,.6,-.6,.8)*p.xz*.68;
 vec2 shadeU=mat2(.8,.6,-.6,.8)*bankDX.xz*.68;
 vec2 shadeV=mat2(.8,.6,-.6,.8)*bankDY.xz*.68;
 vec3 loam=textureGrad(bankSoil,shoreUV,shadeU,shadeV).rgb;
 vec3 fines=textureGrad(bankSand,p.xz*.51,bankDX.xz*.51,bankDY.xz*.51).rgb;
 float toe=1.-smoothstep(.03,.43,edge+(stain-.5)*.20);
 float bare=1.-smoothstep(.64,.96,edge);
 vec3 soil=mix(loam*1.12,fines*vec3(.66,.71,.72),toe);
 diffuseColor.rgb=mix(diffuseColor.rgb,soil,canalFinishMask*bare*.87);`,
 woodside: `
 // The color pass precedes Three's normal setup. Project from the
 // actual transformed triangle, including its instance rotation.
 vec3 face=cross(bankDX,bankDY);
 vec3 weights=face*face/max(1e-24,dot(face,face));
 weights*=weights;
 weights/=max(.0001,weights.x+weights.y+weights.z);
 vec3 stone=weights.x*textureGrad(bankRock,p.zy,bankDX.zy,bankDY.zy).rgb
           +weights.y*textureGrad(bankRock,p.xz,bankDX.xz,bankDY.xz).rgb
           +weights.z*textureGrad(bankRock,p.xy,bankDX.xy,bankDY.xy).rgb;
 diffuseColor.rgb=mix(diffuseColor.rgb,stone,canalFinishMask*.88);`,
};

function bankFinish(scope: BankScope, textured:boolean) {
 return `${scope === 'zones' ? bankZoneMask : 'float canalFinishMask=1.;'}
// Derivatives stay outside the branch so pixels at the edge of a zone
// use the same filter as their active neighbours.
vec3 canalFinishFootprint=fwidth(canalFinishWorld);
canalFinishMask*=canalFinishEnabled;
${textured?'vec3 bankDX=dFdx(canalFinishWorld),bankDY=dFdy(canalFinishWorld);':''}
if(canalFinishMask>0.){
 vec3 p=canalFinishWorld;
 float stain=.5+.5*sin(dot(p.xz,vec2(1.47,.93)))*sin(dot(p.xz,vec2(.68,-1.96)));
 float edge=p.y-${INLAND_WATER_DATUM}+(stain-.5)*.13;
 float wet=1.-smoothstep(.025,.34,edge);
 float moss=(1.-smoothstep(.09,.38,abs(edge-.14)))*smoothstep(.30,.81,stain);
 float deposit=(1.-smoothstep(.16,.56,abs(edge-.15)))*(.30+.70*stain);
 float grainFilter=1.-smoothstep(.45,2.3,dot(canalFinishFootprint,vec3(34.,58.,30.)));
 float grain=sin(dot(p,vec3(34.,17.,13.)))*sin(dot(p,vec3(-16.,58.,30.)))*grainFilter;
 ${textured?surfaceFinish[scope]:''}
 vec3 finish=mix(vec3(1.),vec3(.78,.84,.85),wet*.64);
 finish*=mix(vec3(1.),vec3(1.10,1.02,.85),deposit*.31);
 finish*=mix(vec3(1.),vec3(.66,.79,.48),moss*.55);
 ${scope === 'woodside' ? `// The upper limestone sits above the wet strip. Give the exposed faces
 // mineral variation, with the strongest lichen on sheltered, lower stone.
 float mineral=.5+.5*sin(dot(p,vec3(5.1,8.7,-3.2))+.7*sin(p.z*12.))*sin(dot(p,vec3(2.4,-4.1,6.7)));
 float lichen=smoothstep(.48,.84,mineral+.14*grain)*(1.-smoothstep(.68,1.31,edge));
 finish*=mix(vec3(.74,.70,.62),vec3(.98,.96,.89),stain);
 finish*=mix(vec3(1.),vec3(.49,.61,.32),lichen*.68);` : ''}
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
 const skins=getShoreSurfaces(scene);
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
 const cells = idleBankUniforms.get(scene) ?? bankUniforms();
 const {canalFinishEnabled: enabled, ...zoneUniforms} = cells;
 let disposed = false;
 for (const [material, {scope, meshes: owners}] of usage) {
  if (!scope || (scope === 'zones' && !zones.length) || finishedBanks.has(material)) continue;
  if (!saved.size) {
   idleBankUniforms.delete(scene);
   enabled.value = 1;
   zoneUniforms.canalFinishZoneCount.value = zones.length;
   zones.forEach((z,i) => zoneUniforms.canalFinishZones.value[i].set(z.x,z.z,z.radius));
  }
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  const program = key.call(material);
  const finish = bankFinish(scope,!!skins);
  const samplers = !skins ? '' : scope==='zones' ? 'uniform sampler2D bankSoil,bankSand;\n' : 'uniform sampler2D bankRock;\n';
  const varying = 'varying vec3 canalFinishWorld;\n';
  const wrapped: Compile = function (this: T.Material, shader, renderer) {
   compile.call(this, shader, renderer);
   // A later decorator can retain this wrapper after disposal. Keep its
   // shader layout stable and let the shared uniform deactivate the finish.
   const alreadyComposed = shader.uniforms.canalFinishEnabled != null;
   shader.uniforms.canalFinishEnabled = enabled;
   if (scope === 'zones') Object.assign(shader.uniforms, zoneUniforms);
   if(skins){
    if(scope==='zones')Object.assign(shader.uniforms,{bankSoil:{value:skins.soil},bankSand:{value:skins.sediment}});
    else shader.uniforms.bankRock={value:skins.limestone};
   }
   if (alreadyComposed) return;
   shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', bankWorld);
   shader.fragmentShader = varying + samplers + 'uniform float canalFinishEnabled;\n' + (scope === 'zones' ? bankZoneUniforms : '')
    + shader.fragmentShader.replace('#include <metalnessmap_fragment>', finish);
  };
  const wrappedKey = () => program + '|native-canal-bank-finish-v1-' + scope + (skins?'|hf-v1':'');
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
  stats: {meshes: meshes.size, materials: saved.size, extraDraws: 0, extraTextures: skins ? 3 : 0, renderTargets: 0},
  dispose() {
   if (disposed || !saved.size) return;
   disposed = true;
   enabled.value = 0;
   idleBankUniforms.set(scene,cells);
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
