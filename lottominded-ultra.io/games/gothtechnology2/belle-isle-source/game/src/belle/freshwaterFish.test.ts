import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import clips from './freshwater/swim.json' with {type:'json'};
import {fishGeometry,loadFishArt,lakeFish} from './freshwaterFish.ts';
import {caughtFish} from './fishingModels.ts';
import {swimFish} from './swimFish.ts';
import {addKoi} from './waterLife.ts';
import {addAquariumLife} from './aquariumScene.ts';
import {addJeffersonFauna} from './jeffersonFauna.ts';
import {addNativeFish} from './nativeFish.ts';
import {ParkTerrain} from './terrain.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {createBeachShelf} from './shorelineDepth.ts';

const cache=readFileSync(new URL('./freshwater/swim.bin',import.meta.url));
const bytes=Uint8Array.from(cache).buffer;
test('eight distinct Blender cycles have finite UVs, normals, fin strokes and tail beats',()=>{
 assert.equal(clips.length,8);assert.equal(new Set(clips.map(c=>c.name)).size,8);
 for(const {name,vertices,indices,hz} of clips){
  const geo=fishGeometry({data:bytes,maps:[]},name);
  assert.equal(geo.index!.count,indices);assert.equal(geo.attributes.position.count,vertices);
  assert(indices%3===0&&indices/3<1800);
  for(const index of geo.index!.array)assert(index>=0&&index<vertices);
  const {position,uv,stroke0,stroke1,stroke2,stroke3,swimRate}=geo.attributes;
  assert(Math.abs(swimRate.getX(0)-2*Math.PI*hz)<1e-5);
  let tail=0,fin=0,head=0;
  for(let i=0;i<vertices;i++){
   for(const q of [uv.getX(i),uv.getY(i)])assert(q>=0&&q<=1);
   const amplitude=Math.hypot(stroke0.getZ(i),stroke1.getZ(i));
   if(position.getX(i)<-.4)tail=Math.max(tail,amplitude);
   if(position.getX(i)>.35)head=Math.max(head,amplitude);
   fin=Math.max(fin,Math.hypot(stroke2.getZ(i),stroke3.getZ(i)));
  }
  assert(tail>.09&&tail>4*head&&fin>.025,name);
  const data=(position as T.InterleavedBufferAttribute).data.array;
  assert(data.every(Number.isFinite));
  geo.dispose();
 }
 assert.throws(()=>fishGeometry({data:bytes.slice(0,-4),maps:[]},'Koi'));
});

test('one streamed cache replaces close schools, catches, aquarium, Jefferson and koi without changing distant pools',async t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{value:{},configurable:true});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'window',previous);else Reflect.deleteProperty(globalThis,'window');});
 const fetch=t.mock.method(globalThis,'fetch',async ()=>new Response(bytes));
 const images=t.mock.method(T.TextureLoader.prototype,'loadAsync',async (url:string)=>{
  const image=readFileSync(new URL(url));
  assert.equal(image.toString('ascii',8,12),'WEBP');
  return new T.Texture();
 });
 const nativeScene=new T.Scene(),map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const terrain=new ParkTerrain(map),surface=registerDisplayedWater(nativeScene,map,terrain);
 const shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 const native=addNativeFish(nativeScene,map,terrain,shelf,false);
 const camera=new T.PerspectiveCamera(65,16/9,.1,500);
 const school=native.schools[0];
 camera.position.set(school.x,school.waterY+2,school.z+7);
 camera.lookAt(school.x,school.waterY-.6,school.z);camera.updateMatrixWorld();
 surface.prepare(0,school.x,school.z,0);native.update(0,school.x,school.z,camera);
 assert(nativeScene.children.some(o=>o.visible&&o.name.endsWith('LOD 0')));
 const swimming=new T.Scene(),swim=swimFish(swimming);
 const sites=lakeFish.map((_,kind)=>({x:0,y:-1,z:0,kind,seed:kind}));
 swim(0,sites);
 const aquarium=new T.Scene(),pond=new T.Scene(),shore=new T.Scene();
 const gallery=addAquariumLife(aquarium,{center:[0,0],yaw:0,tanks:[]} as unknown as Parameters<typeof addAquariumLife>[1],
  {registerInterior:()=>({request(){}})} as unknown as Parameters<typeof addAquariumLife>[2]);
 gallery.update(0,0,0);
 const koi=addKoi(pond);koi.update(0,1336,1143);
 const fauna=addJeffersonFauna(shore,{land:()=>false,height:()=>2,obstructed:()=>false,bridge:()=>({active:false,t:0,side:100})},
  [{id:'bass',species:'bass',x:5,z:0,radius:.8,waterY:0},{id:'perch',species:'perch',x:6,z:1,radius:1,waterY:0}],{listenToMotion:false});
 fauna.update(0,5,0);
 const caught=caughtFish();caught.show(1);
 caught.group.rotation.set(.13,1.27,-.04);caught.group.position.set(-.09,-.04,-.62);
 caught.group.updateMatrixWorld();const pose=caught.group.quaternion.clone();
 const art=await loadFishArt();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(fetch.mock.callCount(),1);assert.equal(images.mock.callCount(),2);
 assert.equal(art.maps.length,2);
 const animated=(group:T.Object3D)=>{
  const models:T.Mesh[]=[];
  group.traverse(o=>{if(o instanceof T.Mesh&&o.geometry.hasAttribute('stroke0'))models.push(o);});
  return models;
 };
 assert.equal(animated(nativeScene).length,4);
 for(const mesh of animated(nativeScene)){
  assert(mesh.name.endsWith('LOD 0'));assert(mesh.geometry.hasAttribute('fishPhase'));
 }
 assert.equal(animated(swimming).length,4);
 assert.equal(animated(caught.group).length,4);
 caught.update(.85);caught.group.updateMatrixWorld();
 assert(caught.group.quaternion.equals(pose));
 for(const fish of animated(caught.group))assert(fish.matrixWorld.equals(fish.parent!.matrixWorld));
 assert.equal(animated(shore).length,2);
 assert.equal(animated(pond).length,1);assert.equal(koi.stats.draws,1);
 gallery.update(1,0,0);assert.equal(animated(aquarium).length,4);
 for(const mesh of animated(aquarium))assert.equal((mesh as T.InstancedMesh).count,4);
 assert.equal(animated(caught.group).find(m=>m.parent!.visible)?.geometry.name,'Smallmouth bass');
 native.update(.1,school.x,school.z,camera,false);native.update(6,school.x,school.z,camera,false);
 assert.equal(native.stats.clock,0);
 native.dispose();fauna.dispose();
 assert.equal(nativeScene.children.length,0);assert.equal(shore.children.length,0);
 for(const tex of art.maps)tex.dispose();
});
