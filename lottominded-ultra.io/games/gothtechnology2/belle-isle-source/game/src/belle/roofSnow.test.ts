import {test} from 'node:test';
import assert from 'node:assert/strict';
import {supportsRoofSnow,roofSnowShader,roofSnowProgramKey,ROOF_SNOW_GLSL,LIVE_ROOF_SNOW_KEY} from './roofSnow.ts';
const source='varying vec3 belleAtmosphereWorld;\n#include <map_fragment>\n#include <normal_fragment_maps>\n#include <lights_physical_fragment>\n#include <fog_fragment>';
test('only verified roof-exclusive materials opt in',()=>{
 for(const name of ['Jefferson slate roof shingles','Station roof membrane'])assert.equal(supportsRoofSnow(name),true);
 for(const name of ['','roof','Jefferson aged copper','Jefferson recessed glazing','Station reflective glazing','Station white painted cladding','Conservatory clear panes','Park lawn','Vehicle roof','Jefferson carved limestone trim'])assert.equal(supportsRoofSnow(name),false,name);
});
test('roof shader adds one guarded uniform and keeps every original shader anchor',()=>{
 const patched=roofSnowShader(source);assert.notEqual(patched,source);assert.equal(roofSnowShader(patched),patched);
 assert.equal(patched.split('uniform float belleRoofSnowCoverage;').length,2);assert.ok(patched.includes(ROOF_SNOW_GLSL));
 for(const anchor of ['map_fragment','normal_fragment_maps','lights_physical_fragment','fog_fragment'])assert.equal(patched.split('#include <'+anchor+'>').length,2);
 assert.ok(patched.indexOf(ROOF_SNOW_GLSL)<patched.indexOf('#include <lights_physical_fragment>'));
});
test('missing world coordinate or ambiguous shader anchors are left unchanged',()=>{
 for(const shader of ['#include <normal_fragment_maps>','varying vec3 belleAtmosphereWorld;',source+'\n#include <normal_fragment_maps>'])assert.equal(roofSnowShader(shader),shader);
});
test('roof coverage is world-up and front-face gated, color-only with PBR response',()=>{
 assert.match(ROOF_SNOW_GLSL,/belleRoofSnowCoverage>0\.0 && gl_FrontFacing/);
 assert.match(ROOF_SNOW_GLSL,/dot\(nonPerturbedNormal,viewMatrix\[1\]\.xyz\)/);
 assert.match(ROOF_SNOW_GLSL,/smoothstep\(\.25,\.8,roofSnowUp\)/);
 assert.match(ROOF_SNOW_GLSL,/diffuseColor\.rgb=mix/);assert.match(ROOF_SNOW_GLSL,/roughnessFactor=mix/);
 assert.doesNotMatch(ROOF_SNOW_GLSL,/\bdiscard\b|gl_Position|transformed|texture\s*\(|texture2D|sampler|normal\s*=|diffuseColor\.a\s*=/);
});
test('program identity is distinct and stable across inherited shader wrappers',()=>{
 const base='roof|atmosphere';assert.equal(roofSnowProgramKey(base,false),base);
 const patched=roofSnowProgramKey(base,true);assert.equal(patched,base+'|'+LIVE_ROOF_SNOW_KEY);assert.equal(roofSnowProgramKey(patched,true),patched);
});
