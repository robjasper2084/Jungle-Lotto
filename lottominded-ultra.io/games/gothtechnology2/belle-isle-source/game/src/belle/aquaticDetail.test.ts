import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {createBeachShelf} from './shorelineDepth.ts';
import {warmObjectTextures} from './startupWork.ts';
import {createAquaticDetail,includeShorelineFlex,aquaticCandidates,isFloating,planAquaticPatches,skinCoordinates} from './aquaticDetail.ts';
import {createNativeFishGeometry,NATIVE_FISH,type NativeFishSpecies} from './nativeFish.ts';

test('aquatic candidate cells preserve all nearby patches in authored order across boundaries and quality changes',()=>{
 const points=Array.from({length:628},(_,i)=>({x:(i*23)%389-193,z:(i*139)%389-193}));
 const candidates=aquaticCandidates(points);
 for(const x of [-128,-64.001,-64,-.0001,0,2,63.999,64,129])for(const z of [-64,-7,0,63.999,64])for(const range of [65,20,40]){
  const inRange=(p:typeof points[number])=>(x-p.x)**2+(z-p.z)**2<range**2;
  const near=candidates(x,z,range);
  assert.deepEqual(near.filter(inRange),points.filter(inRange));
  assert.equal(candidates(x,z,range),near);
 }
});

test('skin UVs keep fins and eyes neutral and isolate all four species',()=>{
 for(const [tile,species] of (Object.keys(NATIVE_FISH) as NativeFishSpecies[]).entries()){
  const g=createNativeFishGeometry(species,0),n=g.userData.bodyVertices;
  assert(n>0&&n<g.attributes.position.count);
  skinCoordinates(species,g,n);
  const uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++){
   const x=uv.getX(i),y=uv.getY(i);
   if(i<n){
    assert.equal(Math.floor(x*4),tile%2);assert.equal(Math.floor(y*2),tile<2?1:0);
    assert(Math.abs(x-.25)>.01&&x<.49&&Math.abs(y-.5)>.02);
   }else assert(x<.015&&y>.985);
  }
  g.dispose();
 }
});
test('deterministic vegetation stays in mapped water and off bridges, with no pads in flowing river',()=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const terrain=new ParkTerrain(map),surface=registerDisplayedWater(new T.Scene(),map,terrain);
 const shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 const patches=planAquaticPatches(map,terrain,surface,shelf);
 assert.deepEqual(patches,planAquaticPatches(map,terrain,surface,shelf));
 const counts=Object.fromEntries(['river','canal','lake','pond'].map(h=>[h,patches.filter(p=>p.habitat===h).length]));
 console.log(counts);
 for(const count of Object.values(counts))assert(count>0);
 assert(patches.some(p=>p.tile<2&&p.habitat==='pond'));
 assert.deepEqual([...new Set(patches.map(p=>p.tile))].sort(),[0,1,2,3,4,5,6,7,8]);
 for(const p of patches){
  if(p.tile===6)assert.equal(p.habitat,'pond');
  assert(surface.isWater(p.x,p.z));
  assert(!terrain.bridge(p.x,p.z).active);
  assert(!terrain.obstructed(p.x,p.z,.5));
  if(p.habitat==='river'){
   assert(!isFloating(p.tile));assert.equal(surface.datum(p.x,p.z),0);
   assert(p.bottom+p.size<0);assert(shelf.sample(p.x,p.z));
  }else assert.equal(surface.datum(p.x,p.z),1.05);
 }
});

test('shoreline flex uses the plant owner and the existing startup cache only when selected',async()=>{
 const scene=new T.Scene(),map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const terrain=new ParkTerrain(map),surface=registerDisplayedWater(scene,map,terrain);
 const load=T.TextureLoader.prototype.load,images=new Map<string,T.Texture>();
 T.TextureLoader.prototype.load=function(url){
  const texture=new T.Texture();
  images.set(url.split('/').pop()!,texture);
  return texture;
 } as typeof load;
 let plants:ReturnType<typeof createAquaticDetail>;
 try{plants=createAquaticDetail(scene,map,terrain,surface);}
 finally{T.TextureLoader.prototype.load=load;}
 const flex=images.get('flex.webp')!,atlas=images.get('flora.webp')!;
 const {mesh}=plants,material=mesh.material;
 const bind=()=>{
  const shader={uniforms:{} as Record<string,{value:unknown}>,vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
  material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0],{} as T.WebGLRenderer);
  assert.equal(shader.uniforms.leafFlex.value,flex);
  return [shader.vertexShader,shader.fragmentShader,material.customProgramCacheKey(),material.version];
 };
 const original=bind(),uploaded:T.Texture[]=[];
 const domElement=new EventTarget(),renderer={domElement,initTexture(t:T.Texture){uploaded.push(t);}};
 const ready=(t:T.Texture)=>{t.image={width:8,height:8};t.needsUpdate=true;};
 try{
  ready(atlas);ready(flex);
  await warmObjectTextures(renderer,scene);
  assert.deepEqual(uploaded,[atlas]);
  includeShorelineFlex(scene);
  await warmObjectTextures(renderer,scene,undefined,new Set([mesh]));
  await warmObjectTextures(renderer,scene,undefined,undefined,new Set([material]));
  assert.deepEqual(uploaded,[atlas]);
  flex.image=null;
  await warmObjectTextures(renderer,scene);
  assert.deepEqual(uploaded,[atlas]);
  ready(flex);
  await assert.rejects(warmObjectTextures(renderer,scene,AbortSignal.abort()),{name:'AbortError'});
  assert.deepEqual(uploaded,[atlas]);
  await warmObjectTextures(renderer,scene);
  await warmObjectTextures(renderer,scene);
  assert.deepEqual(uploaded,[atlas,flex]);
  domElement.dispatchEvent(new Event('webglcontextlost'));
  await assert.rejects(warmObjectTextures(renderer,scene),/context lost/);
  domElement.dispatchEvent(new Event('webglcontextrestored'));
  await warmObjectTextures(renderer,scene);
  assert.deepEqual(uploaded,[atlas,flex,atlas,flex]);
  assert.deepEqual(bind(),original);
  assert.equal(mesh.visible,false);assert.equal(mesh.count,0);
 }finally{plants.dispose();}
});
