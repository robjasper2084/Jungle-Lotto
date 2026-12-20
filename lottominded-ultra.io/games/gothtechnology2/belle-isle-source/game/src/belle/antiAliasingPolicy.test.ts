import test from 'node:test';
import assert from 'node:assert/strict';
import {readAntiAliasingMode,enableHardwareAntialiasing} from './antiAliasingPolicy.ts';

import {canvasSamples,configureSurfaceFiltering,nativePixelLimit,resolutionScale,surfaceAnisotropy,textureFiltering} from './displayClarity.ts';
import type {WebGLRenderer} from 'three';

const desktop={coarsePointer:false,deviceMemoryGB:8,logicalCores:8};
test('legacy or corrupt graphics settings resolve to Automatic',()=>{
 for(const v of [undefined,null,'','msaa','AUTO',{},false])assert.equal(readAntiAliasingMode(v),'automatic');
 assert.equal(readAntiAliasingMode('on'),'on');
 assert.equal(readAntiAliasingMode('off'),'off');
});
test('Automatic preserves desktop MSAA and protects touch and low-end devices',()=>{
 assert.equal(enableHardwareAntialiasing('automatic',desktop),true);
 assert.equal(enableHardwareAntialiasing('automatic',{...desktop,coarsePointer:true}),false);
 assert.equal(enableHardwareAntialiasing('automatic',{...desktop,deviceMemoryGB:2}),false);
 assert.equal(enableHardwareAntialiasing('automatic',{...desktop,logicalCores:2}),false);
 assert.equal(enableHardwareAntialiasing('automatic',{coarsePointer:false}),true);
});
test('explicit On or Off overrides automatic device selection',()=>{
 for(const d of [desktop,{coarsePointer:true,deviceMemoryGB:1,logicalCores:1}]){
  assert.equal(enableHardwareAntialiasing('on',d),true);
  assert.equal(enableHardwareAntialiasing('off',d),false);
 }
});
test('invalid device hints do not disable desktop smoothing',()=>{
 for(const v of [NaN,Infinity,-1,0]){
  assert.equal(enableHardwareAntialiasing('automatic',{coarsePointer:false,deviceMemoryGB:v,logicalCores:v}),true);
 }
});

test('legacy and unknown display options preserve the preset',()=>{
 for(const value of [null,undefined,1,true,'high','16','4x',{}]){
  assert.equal(resolutionScale(value),'preset');assert.equal(textureFiltering(value),'preset');
 }
 assert.equal(resolutionScale('native'),'native');assert.equal(textureFiltering('16x'),'16x');
});

test('MSAA reports the actual default framebuffer sample count and handles unavailable contexts',()=>{
 for(const [enabled,count,expected] of [[true,4,4],[true,2,2],[true,0,0],[true,null,0],[false,4,0],[null,4,0]] as const){
  const gl={SAMPLES:32937,getContextAttributes:()=>enabled===null?null:{antialias:enabled},
   getParameter:(key:number)=>{assert.equal(key,32937);return count;}} as WebGLRenderingContext;
  assert.equal(canvasSamples(gl),expected);
 }
});

test('native pixel budget handles 4K, portrait, GPU limits and smaller viewports',()=>{
 assert.equal(nativePixelLimit(1920,1080,8192),2);
 assert.equal(nativePixelLimit(2160,3840,8192),1);
 assert.equal(nativePixelLimit(7680,4320,8192),.5);
 assert.equal(nativePixelLimit(4096,512,2048),.5);
 assert(Number.isFinite(nativePixelLimit(0,0,4096)));
});

test('anisotropy is bounded by each renderer and persists for deferred surfaces',()=>{
 const gpu=(value:number)=>({capabilities:{getMaxAnisotropy:()=>value}} as WebGLRenderer);
 const primary=gpu(32),secondary=gpu(16);
 assert.equal(surfaceAnisotropy(primary),8);
 assert.equal(configureSurfaceFiltering(primary,'16x'),16);
 assert.equal(surfaceAnisotropy(secondary),8);assert.equal(surfaceAnisotropy(primary),16);
 for(const [limit,expected] of [[4,4],[8,8],[16,16],[32,16],[0,1],[NaN,1],[Infinity,1]]){
  assert.equal(configureSurfaceFiltering(gpu(limit),'16x'),expected);
 }
});

test('the 56 surface maps receive 16× before upload without changing mipmaps or water optics',async t=>{
 const T=await import('three');
 const {loadRealisticMaterials}=await import('./realisticMaterials.ts');
 const uploads:{name:string;filter:number;mips:boolean;trilinear:boolean}[]=[];
 const renderer={capabilities:{getMaxAnisotropy:()=>16},initTexture:(map:import('three').Texture)=>{
  uploads.push({name:map.name,filter:map.anisotropy,mips:map.generateMipmaps,trilinear:map.minFilter===T.LinearMipmapLinearFilter});
 }} as unknown as WebGLRenderer;
 configureSurfaceFiltering(renderer,'16x');
 t.mock.method(T.TextureLoader.prototype,'loadAsync',async(url:string)=>{
  const map=new T.Texture({width:4,height:4});map.name=url;return map;
 });
 await loadRealisticMaterials(renderer);
 assert.equal(uploads.length,57);
 assert.equal(uploads.filter(row=>row.filter===16).length,56);
 assert.equal(uploads.find(row=>row.name.endsWith('water-normal.webp'))?.filter,4);
 assert(uploads.every(row=>row.mips&&row.trilinear));
});
