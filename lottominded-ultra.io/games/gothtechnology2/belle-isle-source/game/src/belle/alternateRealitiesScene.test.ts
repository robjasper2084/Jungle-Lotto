import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {ART_SCENE_MODE,ART_SCENE_FRAGMENT,composeSceneArt,type ArtShader} from './alternateRealitiesScene.ts';
function fixture():ArtShader{return {vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};}
test('standard color shader composes once, retaining all original includes and the shared mode uniform',()=>{
 const s=fixture(),vertex=s.vertexShader,fragment=s.fragmentShader;
 assert.equal(composeSceneArt(s),true);assert.equal(composeSceneArt(s),true);
 assert.equal(s.vertexShader.replace('varying vec3 belleArtRestPosition;\n','').replace('\nbelleArtRestPosition = position;',''),vertex);
 assert.equal(s.fragmentShader.replace('varying vec3 belleArtRestPosition;\nuniform float belleArtSceneMode;\n','').replace(ART_SCENE_FRAGMENT+'\n',''),fragment);
 assert.equal(s.uniforms.belleArtSceneMode,ART_SCENE_MODE);
 assert.equal((s.fragmentShader.match(/uniform float belleArtSceneMode;/g)||[]).length,1);
});
test('depth, distance, and incompatible custom shaders remain byte-identical',()=>{
 for(const kind of ['depth','distanceRGBA','basic'] as const){const lib=T.ShaderLib[kind];const s={vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader,uniforms:{}};assert.equal(composeSceneArt(s),false);assert.equal(s.vertexShader,lib.vertexShader);assert.equal(s.fragmentShader,lib.fragmentShader);assert.deepEqual(s.uniforms,{});}
});
test('direct lighting bands and rest-space painting use no additional time uniform or texture sampling',()=>{
 assert.match(ART_SCENE_FRAGMENT,/reflectedLight.directDiffuse/);assert.match(ART_SCENE_FRAGMENT,/fwidth\(belleArtSteps\)/);
 assert.match(ART_SCENE_FRAGMENT,/belleArtRestPosition/);assert.match(ART_SCENE_FRAGMENT,/fwidth\(belleArtPhase\)/);
 assert.doesNotMatch(ART_SCENE_FRAGMENT,/gl_FragCoord|texture\w*\(|\btime\b|random/i);
});
