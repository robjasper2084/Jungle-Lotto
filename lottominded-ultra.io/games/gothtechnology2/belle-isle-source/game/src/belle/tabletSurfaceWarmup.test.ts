import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {applyRealisticMaterials,loadRealisticMaterials} from './realisticMaterials.ts';

test('Ultra tablet warms all detail but only the color channels used by the shader',async t=>{
 const loaded=new Map<string,T.Texture>(),uploaded=new Set<T.Texture>();
 const renderer={capabilities:{getMaxAnisotropy:()=>16},initTexture:(value:T.Texture)=>uploaded.add(value)} as unknown as T.WebGLRenderer;
 t.mock.method(T.TextureLoader.prototype,'loadAsync',async(url:string)=>{
  const texture=new T.Texture({width:1,height:1});loaded.set(url,texture);return texture;
 });
 await loadRealisticMaterials(renderer,true);
 assert.equal(loaded.size,57);
 assert.equal(uploaded.size,44);
 for(const [url,texture] of loaded)if(!url.endsWith('-color.webp'))assert.ok(uploaded.has(texture),url);
 const source=(name:string)=>{
  const material=new T.MeshStandardMaterial();material.name=name;
  const mesh=new T.Mesh(new T.BoxGeometry(),material);
  applyRealisticMaterials(mesh);
  const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  mesh.material.onBeforeCompile(shader,renderer);
  mesh.geometry.dispose();mesh.material.dispose();material.dispose();
  return shader.uniforms;
 };
 const tire=source('rubber tire');
 assert.equal(tire.skinProfile.value.y,0);
 assert.equal(tire.skinColor.value,tire.skinDetail.value);
 assert.equal(tire.skinDetail.value,loaded.get('./belle/skins/rubber-detail.webp'));
 const painted=source('ballfield infield rubber tire');
 assert.equal(painted.skinProfile.value.y,.25);
 assert.equal(painted.skinColor.value,loaded.get('./belle/skins/rubber-color.webp'));
 const wood=source('wood surface');
 assert.equal(wood.skinColor.value,loaded.get('./belle/skins/wood-color.webp'));
 for(const texture of loaded.values())texture.dispose();
});
