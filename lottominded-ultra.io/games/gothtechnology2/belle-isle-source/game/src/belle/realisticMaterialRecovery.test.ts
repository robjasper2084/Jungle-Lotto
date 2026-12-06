import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {loadRealisticMaterials,warmRealisticMaterialTextures,applyRealisticMaterials,realisticWaterNormal} from './realisticMaterials.ts';
import {isStartupContextError} from './startupWork.ts';

test('retained surface maps are prepared once per restored context without downloads or altered bindings',async t=>{
 const canvas=new EventTarget(),loaded:T.Texture[]=[],uploaded:T.Texture[]=[];
 let lost=false,onUpload:((texture:T.Texture)=>void)|undefined;
 const gl={isContextLost:()=>lost};
 const renderer={domElement:canvas,getContext:()=>gl,capabilities:{getMaxAnisotropy:()=>8},
  initTexture:(texture:T.Texture)=>{uploaded.push(texture);onUpload?.(texture);}} as unknown as T.WebGLRenderer;
 const loader=t.mock.method(T.TextureLoader.prototype,'loadAsync',async(url:string)=>{
  const texture=new T.Texture({width:1,height:1});texture.name=url;loaded.push(texture);return texture;
 });
 await loadRealisticMaterials(renderer);
 assert.equal(loaded.length,57);assert.equal(new Set(uploaded).size,57);
 const source=new T.MeshStandardMaterial(),root=new T.Group(),mesh=new T.Mesh(new T.BoxGeometry(),source);
 mesh.name='wood surface';root.add(mesh);const [material]=applyRealisticMaterials(root);
 assert(material);
 const compile=()=>{
  const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  material.onBeforeCompile(shader,renderer);return shader;
 };
 const before=compile(),water=realisticWaterNormal();
 const retained=loaded.map(texture=>({texture,image:texture.image,version:texture.version,colorSpace:texture.colorSpace,wrapS:texture.wrapS,wrapT:texture.wrapT,anisotropy:texture.anisotropy}));
 const replaceContext=()=>{lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));};
 uploaded.length=0;
 assert.equal(await warmRealisticMaterialTextures(renderer),0,'healthy context retains existing upload receipts');
 replaceContext();
 assert.equal(await warmRealisticMaterialTextures(renderer),57);
 assert.deepEqual(uploaded,loaded);assert.equal(loader.mock.callCount(),57,'no restored downloads');
 assert.equal(await warmRealisticMaterialTextures(renderer),0,'second prepare does not reupload unchanged maps');
 for(const saved of retained){const {texture,...properties}=saved;for(const [key,value]of Object.entries(properties))assert.equal(Reflect.get(texture,key),value,key);}
 assert.equal(realisticWaterNormal(),water);
 const after=compile();
 assert.equal(after.vertexShader,before.vertexShader);assert.equal(after.fragmentShader,before.fragmentShader);
 assert.equal(after.uniforms.skinColor.value,before.uniforms.skinColor.value);
 assert.equal(after.uniforms.skinDetail.value,before.uniforms.skinDetail.value);
 assert.deepEqual(after.uniforms.skinProfile.value.toArray(),before.uniforms.skinProfile.value.toArray());
 assert.equal(after.uniforms.skinPlanar.value,before.uniforms.skinPlanar.value);

 await t.test('a changed texture version invalidates only that upload receipt',async()=>{
  uploaded.length=0;loaded[4].needsUpdate=true;
  assert.equal(await warmRealisticMaterialTextures(renderer),1);assert.deepEqual(uploaded,[loaded[4]]);
 });
 await t.test('cancellation does not submit uploads or redownload maps',async()=>{
  const controller=new AbortController();controller.abort(new Error('recovery cancelled'));
  replaceContext();uploaded.length=0;
  await assert.rejects(warmRealisticMaterialTextures(renderer,controller.signal),/recovery cancelled/);
  assert.equal(uploaded.length,0);assert.equal(loader.mock.callCount(),57);
 });
 await t.test('a second loss during restoration cannot certify old-context uploads',async()=>{
  uploaded.length=0;let changed=false;
  onUpload=()=>{if(!changed){changed=true;replaceContext();}};
  await assert.rejects(warmRealisticMaterialTextures(renderer),isStartupContextError);
  assert.equal(uploaded.length,1);
  onUpload=undefined;uploaded.length=0;
  assert.equal(await warmRealisticMaterialTextures(renderer),57);assert.deepEqual(uploaded,loaded);
  assert.equal(loader.mock.callCount(),57);
 });
 loader.mock.restore();
 for(const texture of loaded)texture.dispose();material.dispose();source.dispose();mesh.geometry.dispose();
});
