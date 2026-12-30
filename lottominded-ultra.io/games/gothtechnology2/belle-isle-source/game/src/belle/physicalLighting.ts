import {REVISION,ShaderChunk} from 'three';

// Three's 16x16 DFG lookup has one level and uses bilinear filtering. Its
// view-dependent sample is identical for the direct and indirect base lobes.
// Clearcoat has a different normal and roughness and retains its own lookup.
const pars=ShaderChunk.lights_physical_pars_fragment;
const viewLookup='texture2D( dfgLUT, vec2( roughness, dotNV ) ).rg';
const scatteringStart=pars.indexOf('void computeMultiscatteringIridescence(');
const reusable=pars.slice(scatteringStart).replace(viewLookup,'belleViewDFG')
 .replace('texture2D( dfgLUT, vec2( material.roughness, dotNV ) ).rg','belleViewDFG')
 .replace('texture2D( dfgLUT, vec2( material.roughness, dotNL ) ).rg','textureLod( dfgLUT, vec2( material.roughness, dotNL ), 0.0 ).rg');
const lightingPars=('vec2 belleViewDFG;\n'+pars.slice(0,scatteringStart)+reusable)
 .replace('vec3 irradiance = dotNL * directLight.color;',`
 // Fully blocked lights have no direct base, sheen or clearcoat contribution.
 if (directLight.color == vec3(0.0)) return;
 // A different clearcoat normal can still face this light.
 #ifndef USE_CLEARCOAT
  if (dotNL == 0.0) return;
 #endif
 vec3 irradiance = dotNL * directLight.color;`)
 // The metallic lobe is multiplied by zero on dielectric surfaces. Keep the
 // dielectric calculation for indirect diffuse and all partially metallic pixels.
 .replace(/(computeMultiscattering(?:Iridescence)?\( geometryNormal, geometryViewDir, material\.diffuseColor,[^;]+;)/g,
  'if (material.metalness != 0.0) $1');

const viewSample=`
vec3 belleDfgViewDir=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition);
belleViewDFG=textureLod(dfgLUT,vec2(material.roughness,saturate(dot(normal,belleDfgViewDir))),0.0).rg;`;

// At roughness 1, Three's isotropic reflection direction is the normal. The
// diffuse environment lookup already sampled the same PMREM face and mip.
const radiance='radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );';
const environment=ShaderChunk.lights_fragment_maps.replace(radiance,`
 #if defined( ENVMAP_TYPE_CUBE_UV ) && defined( RE_IndirectDiffuse )
  if (material.roughness == 1.0) radiance += iblIrradiance * RECIPROCAL_PI;
  else ${radiance}
 #else
  ${radiance}
 #endif`);

// r185's PCF depth map is single-level with linear min and mag filtering.
// An explicit LOD avoids undefined implicit gradients when only some lanes
// face the sun. Keep the exact five rotated coordinates and comparison values.
const stockShadow=ShaderChunk.shadowmap_pars_fragment;
const fixedLevel=stockShadow.replace(
 /texture\( shadowMap, (vec3\( shadowCoord\.xy \+ vogelDiskSample\( [0-4], 5, phi \) \* radius, shadowCoord\.z \)) \)/g,
 'textureLod( shadowMap, $1, 0.0 )');
const fiveTaps=fixedLevel.split('textureLod( shadowMap, vec3( shadowCoord.xy + vogelDiskSample(').length===6;

// Both mip samples use the very same face and unscaled coordinates. Keep
// Three's strict major-axis ties (X=Z prefers Z, Y ties prefer Y) and signs.
// All offsets, derivatives, filtering and the fractional mip mix stay native.
const cubeSource=ShaderChunk.cube_uv_reflection_fragment;
const address=`
vec3 belleCubeAddress( vec3 d ) {
 vec3 a = abs( d );
 bool xMajor = a.x > a.z;
 float face;
 vec2 uv;
 if (xMajor && a.x > a.y) {
  face = d.x > 0.0 ? 0.0 : 3.0;
  uv = vec2( d.x > 0.0 ? d.z : -d.z, d.y ) / a.x;
 } else if (!xMajor && a.z > a.y) {
  face = d.z > 0.0 ? 2.0 : 5.0;
  uv = vec2( d.z > 0.0 ? -d.x : d.x, d.y ) / a.z;
 } else {
  face = d.y > 0.0 ? 1.0 : 4.0;
  uv = vec2( -d.x, d.y > 0.0 ? -d.z : d.z ) / a.y;
 }
 return vec3( 0.5 * ( uv + 1.0 ), face );
}`;
const cubeLookup=cubeSource
 .replace('vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt )',
   address+'\nvec3 belleCubeMip( sampler2D envMap, vec3 tile, float mipInt )')
 .replace('float face = getFace( direction );','float face = tile.z;')
 .replace('getUV( direction, face ) * ( faceSize','tile.xy * ( faceSize')
 .replace('vec4 textureCubeUV(',`
 vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {
  return belleCubeMip( envMap, belleCubeAddress( direction ), mipInt );
 }
 vec4 textureCubeUV(`)
 .replace('vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );',
   'vec3 tile = belleCubeAddress( sampleDir );\nvec3 color0 = belleCubeMip( envMap, tile, mipInt );')
 .replace('bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 )','belleCubeMip( envMap, tile, mipInt + 1.0 )');
const hasCubeReuse=REVISION==='185'&&cubeLookup.includes('float face = tile.z;')&&
 cubeLookup.includes('tile.xy * ( faceSize')&&cubeLookup.includes('vec3 tile = belleCubeAddress( sampleDir );')&&
 cubeLookup.split('belleCubeMip( envMap, tile,').length===3&&cubeLookup.split('bilinearCubeUV(').length===2;

/** Patch only materials that still use the stock Three physical-lighting interface. */
export function physicalLighting(fragment:string){
 const declarations='#include <lights_physical_pars_fragment>',material='#include <lights_physical_fragment>';
 if(!fragment.includes(declarations)||!fragment.includes(material))return fragment;
 if(hasCubeReuse&&ShaderChunk.cube_uv_reflection_fragment===cubeSource)
  fragment=fragment.replace('#include <cube_uv_reflection_fragment>',cubeLookup);
 // Keep any replaced shadow chunk, including the independent tablet path.
 if(fiveTaps&&ShaderChunk.shadowmap_pars_fragment===stockShadow)
  fragment=fragment.replace('#include <shadowmap_pars_fragment>','#define BELLE_FIXED_PCF_LEVEL\n'+fixedLevel);
 return fragment.replace(declarations,lightingPars).replace(material,material+viewSample)
  .replace('#include <lights_fragment_maps>',environment);
}
