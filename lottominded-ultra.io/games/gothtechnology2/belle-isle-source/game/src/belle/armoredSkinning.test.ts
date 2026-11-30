import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {prepareArmoredSkin} from './armoredSkinning.ts';

test('armored color and directional shadows read the same weighted pose and preserve material ownership',()=>{
 const scene=new T.Group(),armor=new T.Group();armor.name='Armored_Rider_Surface';scene.add(armor);
 const color=new T.MeshStandardMaterial(),mesh=new T.SkinnedMesh(new T.BufferGeometry(),color);
 color.onBeforeCompile=shader=>{shader.vertexShader='// authored finish\n'+shader.vertexShader;};
 armor.add(mesh);
 prepareArmoredSkin(scene);const depth=mesh.customDepthMaterial;assert(depth instanceof T.MeshDepthMaterial);
 assert.equal(mesh.material,color);assert.equal(mesh.customDistanceMaterial,undefined);
 prepareArmoredSkin(scene);assert.equal(mesh.customDepthMaterial,depth);
 for(const [material,lib] of [[color,T.ShaderLib.standard],[depth,T.ShaderLib.depth]] as const){
  const shader={vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader} as Parameters<T.Material['onBeforeCompile']>[0];
  material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  if(material===color)assert(shader.vertexShader.includes('// authored finish'));
  for(const slot of ['y','z','w'])assert(shader.vertexShader.includes('if (skinWeight.'+slot+' != 0.0)'));
  assert(shader.vertexShader.includes('bindMatrixInverse * (belleSkin * skinVertex)'));
  assert.equal(shader.fragmentShader,lib.fragmentShader);
 }
 let disposed=0;depth.addEventListener('dispose',()=>disposed++);
 color.dispose();assert.equal(disposed,1);assert.equal(mesh.customDepthMaterial,undefined);mesh.removeFromParent();
 const other=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
 const custom=new T.MeshDepthMaterial();other.customDepthMaterial=custom;armor.add(other);
 prepareArmoredSkin(scene);assert.equal(other.customDepthMaterial,custom);
 mesh.geometry.dispose();other.material.dispose();other.geometry.dispose();custom.dispose();
});
