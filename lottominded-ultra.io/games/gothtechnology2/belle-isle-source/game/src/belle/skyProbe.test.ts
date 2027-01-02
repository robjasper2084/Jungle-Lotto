import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {VolumetricSky,skyRadiance} from './volumetricSky.ts';
import {cloudTexture} from './skyCloudTexture.ts';
import * as T from 'three';
import {boundedSkyProbe,SKY_PROBE_WIDTH,SKY_PROBE_HEIGHT} from './skyProbe.ts';

test('bounded HDR probe preserves linear HDR energy, alpha and its input',()=>{
 const input=new Uint16Array(4*2*4);
 for(let i=0;i<8;i++)input.set([T.DataUtils.toHalfFloat(i+1),T.DataUtils.toHalfFloat(16),T.DataUtils.toHalfFloat(.5),T.DataUtils.toHalfFloat(1)],i*4);
 const original=input.slice(),source=new T.DataTexture(input,4,2,T.RGBAFormat,T.HalfFloatType);
 source.flipY=true;source.colorSpace=T.LinearSRGBColorSpace;const out=boundedSkyProbe(source,2,1);
 const values=Array.from(out.image.data as Uint16Array,T.DataUtils.fromHalfFloat);
 assert.deepEqual(values,[3.5,16,.5,1,5.5,16,.5,1]);assert.deepEqual(input,original);
 assert.equal(out.mapping,T.EquirectangularReflectionMapping);assert.equal(out.type,T.HalfFloatType);
 assert.equal(out.flipY,true);assert.equal(out.colorSpace,T.LinearSRGBColorSpace);out.dispose();source.dispose();
});
test('fallback HDR always matches the live panorama dimensions used by PMREM',()=>{
 const source=new T.DataTexture(new Uint16Array(4*2*4).fill(T.DataUtils.toHalfFloat(1)),4,2,T.RGBAFormat,T.HalfFloatType),out=boundedSkyProbe(source);
 assert.equal(out.image.width,SKY_PROBE_WIDTH);assert.equal(out.image.height,SKY_PROBE_HEIGHT);
 assert.equal(out.image.width/4,128);assert(Array.from(out.image.data as Uint16Array).every(v=>v===T.DataUtils.toHalfFloat(1)));out.dispose();source.dispose();
});

function cloudFixture(){
 const world=new T.Scene(),original=new T.WebGLRenderTarget(4,4);
 let current:T.WebGLRenderTarget|null=original,draws=0;
 const renderer={
  autoClear:true,xr:{enabled:true},getRenderTarget:()=>current,
  setRenderTarget:(target:T.WebGLRenderTarget|null)=>{current=target;},
  getViewport:(v:T.Vector4)=>v,getScissor:(v:T.Vector4)=>v,getScissorTest:()=>false,
  setViewport(){},setScissor(){},setScissorTest(){},render(){draws++;}
 };
 const sky=new VolumetricSky(renderer as unknown as T.WebGLRenderer,world);
 const frame={sun:new T.Vector3(0,1,0),zenith:new T.Color(),horizon:new T.Color(),
  warm:new T.Color(),sunColor:new T.Color(),coverage:.62,density:.95,stretch:1.1,
  scale:1.5,time:8,night:0,windOffset:{x:1,z:-3}};
 return {sky,frame,renderer,original,draws:()=>draws,target:()=>current};
}

test('volumetric noise preserves every RGBA byte and sampling setting',()=>{
 const {sky,original}=cloudFixture();
 try{
  const t=sky['uniforms'].volumeNoise.value;
  assert.deepEqual([t.image.width,t.image.height,t.image.depth],[64,64,64]);
  assert.ok(t.image.data instanceof Uint8Array);assert.equal(t.image.data.byteLength,1048576);
  // Recorded from the original eight-corner interpolation for every voxel.
  assert.equal(createHash('sha256').update(t.image.data).digest('hex'),
   '22688e547ccd054fdef4c4782d9baecead73dfd385ad94bdd7cda9a3a4da21a0');
  assert.equal(t.format,T.RGBAFormat);assert.equal(t.type,T.UnsignedByteType);
  assert.equal(t.minFilter,T.LinearFilter);assert.equal(t.magFilter,T.LinearFilter);
  assert.ok([t.wrapS,t.wrapT,t.wrapR].every(v=>v===T.RepeatWrapping));
 }finally{sky.dispose();original.dispose();}
});

test('the first traced toggle reuses prepared noise, freezes wind and preserves disposal',()=>{
 const {sky,frame,renderer,original,draws,target}=cloudFixture();
 const uniforms=sky['uniforms'],texture=uniforms.volumeNoise.value;
 let disposed=0;
 for(const target of sky['targets'])target.addEventListener('dispose',()=>disposed++);
 try{
  sky.enabled=false;sky.update(frame);assert.equal(draws(),0);assert.equal(skyRadiance.ready.value,0);
  sky.enabled=true;sky.update(frame);assert.equal(draws(),0);
  sky.update(frame);assert.equal(draws(),2);
  assert.equal(uniforms.volumeNoise.value,texture);
  assert.deepEqual(uniforms.liveCloudOffset.value.toArray(),[1,-3]);
  frame.windOffset.x=4;frame.time=9;sky.update(frame);sky.update(frame);
  assert.equal(draws(),4);assert.equal(uniforms.cloudTime.value,8);
  assert.deepEqual(uniforms.liveCloudOffset.value.toArray(),[1,-3]);
  frame.coverage=.25;sky.update(frame);sky.update(frame);
  assert.deepEqual(uniforms.liveCloudOffset.value.toArray(),[4,-3]);
  assert.equal(uniforms.cloudTime.value,9);assert.equal(draws(),6);
  assert.equal(renderer.autoClear,true);assert.equal(renderer.xr.enabled,true);
  assert.equal(target(),original);
 }finally{sky.dispose();original.dispose();}
 assert.equal(disposed,2);assert.equal(skyRadiance.ready.value,0);
});

test('layered clouds preserve the original noise field, alpha and mipmap settings',()=>{
 const texture=cloudTexture();
 try{
  const {data,width,height}=texture.image;
  assert.deepEqual([width,height],[512,512]);assert.ok(data instanceof Uint8Array);
  // Full RGBA output of the original five-octave interpolation.
  assert.equal(createHash('sha256').update(data).digest('hex'),
   '9a4dba76c2eb47b54d7279db9eb70c9608097cc4947c39934c5555d25967ad62');
  assert.equal(texture.wrapS,T.RepeatWrapping);assert.equal(texture.wrapT,T.RepeatWrapping);
  assert.equal(texture.magFilter,T.LinearFilter);assert.equal(texture.minFilter,T.LinearMipmapLinearFilter);
  assert.equal(texture.generateMipmaps,true);assert.equal(texture.format,T.RGBAFormat);
  assert.equal(texture.type,T.UnsignedByteType);
 }finally{texture.dispose();}
});
