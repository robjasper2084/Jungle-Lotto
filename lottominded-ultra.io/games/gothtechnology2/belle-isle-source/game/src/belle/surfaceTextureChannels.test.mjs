import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {createDeerCoat} from './deerAppearance.mjs';

test('Metal detail uploads preserve RG, full pigment, and the independent deer atlas',async t=>{
 class Image {constructor(n){this.width=this.height=this.naturalWidth=this.naturalHeight=n;}}
 function replace(name,value){
  const old=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{value,configurable:true});
  t.after(()=>old?Object.defineProperty(globalThis,name,old):Reflect.deleteProperty(globalThis,name));
 }
 const nav={maxTouchPoints:0};replace('navigator',nav);
 let coarse=false;
 replace('HTMLImageElement',Image);replace('matchMedia',()=>({matches:coarse}));
 t.mock.method(T.TextureLoader.prototype,'loadAsync',async url=>{
  const texture=new T.Texture(new Image(url.endsWith('-color.webp')?1024:512));
  texture.name=url;texture.needsUpdate=true;t.after(()=>texture.dispose());return texture;
 });
 const metal='ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)';
 let gpu=metal;
 const gl={getParameter:()=>gpu,getExtension:()=>({UNMASKED_RENDERER_WEBGL:0x9246}),
  getShaderPrecisionFormat:()=>({precision:23,rangeMin:127,rangeMax:127})};
 const uploads=new Set(),renderer={getContext:()=>gl,domElement:new EventTarget(),xr:{isPresenting:false},
  initTexture:t=>uploads.add(t),getRenderTarget:()=>null,capabilities:{precision:'highp',isWebGL2:true,getMaxAnisotropy:()=>8}};
 let api;
 for(const [label,coarseInput,backend,tablet] of [['coarse',true,metal,false],['software',false,metal+' SwiftShader',false],
  ['tablet',false,metal,true],['touch',false,metal,false],['metal',false,metal,false]]){
  nav.maxTouchPoints=label==='touch'?5:0;
  coarse=coarseInput;gpu=backend;uploads.clear();
  api=await import('./realisticMaterials.ts?vector-'+label);
  await api.loadRealisticMaterials(renderer,tablet);
  const active=label==='metal';
  assert.equal([...uploads].filter(t=>t.format===T.RGFormat).length,active?29:0);
  for(const map of uploads){
   const color=map.name.endsWith('-color.webp');
   assert.equal(map.format,!color&&active?T.RGFormat:T.RGBAFormat);
   assert.equal(map.colorSpace,color?T.SRGBColorSpace:T.NoColorSpace);
   assert.equal(map.type,T.UnsignedByteType);assert.equal(map.internalFormat,null);
   assert.equal(map.minFilter,T.LinearMipmapLinearFilter);assert.ok(map.generateMipmaps);
  }
  assert.equal(api.realisticWaterNormal().format,active?T.RGFormat:T.RGBAFormat);
 }
 const scene=new T.Scene(),geometry=new T.BoxGeometry();t.after(()=>geometry.dispose());
 function add(name,materialName,source=''){
  const material=new T.MeshStandardMaterial({name:materialName});
  material.onBeforeCompile=s=>{s.fragmentShader=source+'\n'+s.fragmentShader;};
  const mesh=new T.Mesh(geometry,material);mesh.name=name;scene.add(mesh);
  t.after(()=>{material.dispose();mesh.material.dispose();});return mesh;
 }
 const grass=add('Graded bridge approach','Park lawn','varying vec2 terrainXZ;');
 const asphalt=add('Joined island pavement · asphalt','Island asphalt','varying vec2 asphaltXZ;');
 const concrete=add('Joined island pavement · concrete','Concrete pathways','varying vec2 pavingXZ;varying vec2 corridor;');
 const field=add('Ballfield infield rubber tire','Ballfield infield rubber tire');
 api.applyRealisticMaterials(scene);

 function compile(m){
  const shader={shaderType:m.type,precision:'highp',instancing:false,batching:false,uniforms:{},
   vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
  m.onBeforeCompile(shader,renderer);
  assert.deepEqual(shader.fragmentShader.match(/\bskinD\b(?:\.[a-z]+)?/g)?.sort(),['skinD','skinD.g','skinD.g','skinD.g','skinD.r']);
  return shader.uniforms;
 }
 const states=[grass,asphalt,concrete].map(mesh=>compile(mesh.material));
 for(const u of states){
  assert.equal(u.skinDetail.value.format,T.RGFormat);
  assert.equal(u.skinColor.value.format,T.RGBAFormat);
 }
 const fg=compile(field.material);assert.equal(fg.skinProfile.value.y,.25);assert.equal(fg.skinColor.value.format,T.RGBAFormat);
 const atlas=new T.Texture();
 for(const pigment of [undefined,atlas]){
  const m=createDeerCoat(T,mesh=>api.applyRealisticMaterials(mesh),pigment),fur=compile(m);
  assert.equal(fur.skinDetail.value.format,T.RGFormat);assert.equal(fur.skinProfile.value.y,0);
  assert.equal(fur.skinColor.value,pigment??fur.skinDetail.value);m.dispose();
 }
 atlas.dispose();
});

test('all river-normal consumers read only the two preserved channels',()=>{
 for(const [file,sampler,n] of [['water.ts','riverNormals',5],['waterPreview.ts','riverNormals',5],['detroitRiverUnderwater.ts','riverRippleMap',3]]){
  const src=readFileSync(new URL(file,import.meta.url),'utf8');
  const reads=[...src.matchAll(/texture(?:2D|Lod|Grad)?\(\s*(riverNormals|riverRippleMap)\s*,[^;\n]*?\)\.(\w+)/g)].filter(m=>m[1]===sampler);
  assert.equal(reads.length,n,file);for(const read of reads)assert.match(read[2],/^[rg]+$/);
 }
});
