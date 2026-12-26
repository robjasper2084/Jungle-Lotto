import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {createBeachShelf} from './shorelineDepth.ts';
import {aquaticCandidates,createAquaticDetail,isFloating,planAquaticPatches,skinCoordinates} from './aquaticDetail.ts';
import {warmObjectTextures,warmTextureList} from './startupWork.ts';
import {addNativeFish,createNativeFishGeometry,NATIVE_FISH,type NativeFishSpecies} from './nativeFish.ts';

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

test('Shelter 1 warms the actual full-resolution lily atlas and flex map exactly once without the fish',async t=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const terrain=new ParkTerrain(map),scene=new T.Scene(),surface=registerDisplayedWater(scene,map,terrain);
 t.mock.method(T.TextureLoader.prototype,'load',(url:string)=>{
  const tex=new T.Texture({width:4096,height:2048});tex.name=url.split('/').at(-1)!;tex.needsUpdate=true;return tex;
 });
 const detail=createAquaticDetail(scene,map,terrain,surface);
 t.after(()=>detail.dispose());
 const seen:T.Texture[]=[],renderer={initTexture:(map:T.Texture)=>{seen.push(map);}};
 assert.equal(detail.mesh.visible,false);
 assert.equal(detail.shoreMaps[0],detail.mesh.material.map);
 assert.equal(detail.shoreMaps[0].image.width,4096);
 await warmTextureList(renderer,detail.shoreMaps);
 await warmTextureList(renderer,detail.shoreMaps);
 assert.deepEqual(seen.map(tex=>tex.name),['flora.webp','flex.webp']);
 assert.ok(!seen.includes(detail.scales)&&!seen.includes(detail.relief));
 assert.equal(detail.mesh.visible,false);
});
test('tablet land launch leaves empty shoreline pools cold and warms before Shelter 1, even facing away',async t=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const terrain=new ParkTerrain(map),scene=new T.Scene(),surface=registerDisplayedWater(scene,map,terrain);
 const shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 t.mock.method(T.TextureLoader.prototype,'load',(url:string)=>{
  const tex=new T.Texture({width:4096,height:2048});tex.name=url.split('/').at(-1)!;tex.needsUpdate=true;return tex;
 });
 const prior=Object.getOwnPropertyDescriptor(globalThis,'document');
 if(!prior)Object.defineProperty(globalThis,'document',{value:{},configurable:true});
 t.after(()=>{if(!prior)Reflect.deleteProperty(globalThis,'document');});
 const fish=addNativeFish(scene,map,terrain,shelf,true);
 t.after(()=>fish.dispose());
 const mesh=scene.getObjectByName('Lily pads, eelgrass and pondweed') as T.InstancedMesh;
 assert.ok(fish.aquaticPools?.has(mesh)&&fish.shoreMaps&&fish.warmShoreOnApproach);
 const uploads:T.Texture[]=[],renderer={initTexture:(tex:T.Texture)=>{uploads.push(tex);}};
 assert.equal(await warmObjectTextures(renderer,mesh,undefined,fish.aquaticPools),0);
 const jobs:Promise<number>[]=[];
 fish.warmShoreOnApproach(maps=>{jobs.push(warmTextureList(renderer,maps));});
 const camera=new T.PerspectiveCamera(60,1,.1,500);
 let time=0;
 function ride(x:number,z:number,running=true){
  camera.position.set(x,4,z);camera.lookAt(0,4,-1);time+=.1;
  surface.prepare(time,x,z,0);fish.update(time,x,z,camera,running);
 }
 // Replay all four covered Ultra stations before the live crossing.
 for(const [x,z] of [[223,406],[399,708],[472,871],[483,879]])ride(x,z,false);
 assert.equal(jobs.length,0);
 ride(0,0);ride(289,523);ride(442,787);
 assert.equal(jobs.length,0);
 ride(459,820);
 assert.equal(jobs.length,1);
 assert.equal(mesh.count,0);
 const patches=planAquaticPatches(map,terrain,surface,shelf);
 const nearest=(x:number,z:number)=>Math.min(...patches.map(p=>Math.hypot(x-p.x,z-p.z)));
 assert.ok(nearest(459,820)>150&&nearest(459,820)<160);
 assert.ok(nearest(621,1054)<65);
 ride(507,908);ride(621,1054);ride(0,0);ride(621,1054);
 assert.equal(jobs.length,1);
 await Promise.all(jobs);
 assert.deepEqual(uploads,[...fish.shoreMaps]);
 // A teleport or an in-flight prefetch cannot suppress the ordinary upload.
 mesh.visible=true;
 assert.equal(await warmObjectTextures({...renderer},mesh,undefined,fish.aquaticPools),1);
 mesh.visible=false;mesh.count=1;
 assert.equal(await warmObjectTextures({...renderer},mesh,undefined,fish.aquaticPools),1);
 assert.equal(await warmObjectTextures({...renderer},mesh),1);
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
