import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {addJeffersonBuildings} from './jeffersonBuildings.ts';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {PHOTO_WALLS,photoWallMaterial,loadJeffersonPhotoMaterials} from './jeffersonPhotoMaterials.ts';

const mockRenderer={extensions:{has:()=>false}} as unknown as T.WebGLRenderer;
test('Jefferson overlaps one facade at a time, preserving role order',async t=>{
 let pending=0,peak=0;
 t.mock.method(KTX2Loader.prototype,'loadAsync',async(url:string)=>{
  peak=Math.max(peak,++pending);
  const tex=new T.CompressedTexture([],512,512,T.RGB_S3TC_DXT1_Format);
  tex.mipmaps.length=10;tex.name=url;
  await new Promise(resolve=>setTimeout(resolve,url.includes('baseColor')?5:1));
  --pending;return tex;
 });
 const walls=await loadJeffersonPhotoMaterials(mockRenderer,'ktx2');
 assert.equal(peak,3);assert.equal(walls.size,PHOTO_WALLS.length);
 for(const [key,id] of PHOTO_WALLS){
  const m=walls.get(key)!;
  assert.ok(m.map?.name.endsWith(id+'/baseColor.ktx2'));
  assert.ok(m.normalMap?.name.endsWith(id+'/normal.ktx2'));
  assert.ok(m.aoMap?.name.endsWith(id+'/orm.ktx2'));
  assert.equal(m.aoMap,m.roughnessMap);assert.equal(m.aoMap,m.metalnessMap);
 }
});
test('Jefferson disposes in-flight siblings before rejecting a broken facade',async t=>{
 let started=0,disposed=0;
 t.mock.method(KTX2Loader.prototype,'loadAsync',async(url:string)=>{
  started++;
  if(url.includes('normal'))throw Error('transcode failed');
  await new Promise(resolve=>setTimeout(resolve,4));
  const tex=new T.CompressedTexture([],512,512,T.RGB_S3TC_DXT1_Format);
  tex.mipmaps.length=10;tex.addEventListener('dispose',()=>disposed++);
  return tex;
 });
 await assert.rejects(loadJeffersonPhotoMaterials(mockRenderer,'ktx2'),/transcode failed/);
 assert.equal(started,3);assert.equal(disposed,2);
});

const map=()=>JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
function collect(root:T.Object3D,photoWall?:T.Material,oldWallName?:string){
 const triangles:string[]=[];
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  assert.equal(o.geometry.index,null);
  const names=Object.keys(o.geometry.attributes).sort(),pos=o.geometry.getAttribute('position');
  for(let i=0;i<pos.count;i+=3){
   const values:number[]=[];
   for(const name of names){
    const a=o.geometry.getAttribute(name);
    for(let k=0;k<3;k++)for(let n=0;n<a.itemSize;n++)values.push(a.getComponent(i+k,n));
   }
   assert.ok(o.material instanceof T.Material);
   const name=o.material===photoWall?oldWallName:o.material.name;
   triangles.push(JSON.stringify([o.castShadow,o.receiveShadow,name,names,values]));
  }
 });
 return triangles.sort();
}
test('photo materials change only near-wall slots: exact triangles, UVs, colors, normals, collision and far materials',()=>{
 const a=new T.Scene(),b=new T.Scene(),ta=new ParkTerrain(map(),true),tb=new ParkTerrain(map(),true);
 const baseline=addJeffersonBuildings(a,ta),walls=new Map<string,T.MeshStandardMaterial>();
 for(const [building,id,w,h] of PHOTO_WALLS)walls.set(building,photoWallMaterial(id,new T.Texture(),new T.Texture(),new T.Texture(),w,h,'png'));
 const candidate=addJeffersonBuildings(b,tb,walls);
 assert.equal(baseline.stats.photoFacades,0);
 assert.equal(candidate.stats.photoFacades,6);
 assert.equal(candidate.stats.triangles,baseline.stats.triangles);
 assert.equal(candidate.stats.distantTriangles,baseline.stats.distantTriangles);
 assert.deepEqual(tb.boxes,ta.boxes);
 assert.equal(b.children.length,a.children.length);
 for(let i=0;i<a.children.length;i++){
  const old=a.children[i],next=b.children[i],id=old.userData.jeffersonId;
  assert.equal(next.userData.jeffersonId,id);
  const oldWallNames:Record<string,string>={
   'detroit-89989':'Jefferson red brick masonry','868842406':'Jefferson red brick masonry',
   '114282642':'Jefferson red brick masonry','955779335':'Jefferson brown fieldstone',
   '957898908':'Jefferson buff brick masonry','jefferson-city-8423552-0':'Jefferson carved limestone trim'};
  assert.ok(walls.has(id),'Expected all six mapped photo walls');
  assert.deepEqual(collect(old.children[0]),collect(next.children[0],walls.get(id),oldWallNames[id]));
  assert.deepEqual(collect(old.children[1]),collect(next.children[1]));
  const farNames=(o:T.Object3D)=>o.children.map(x=>[(x as T.Mesh).material instanceof T.Material?((x as T.Mesh).material as T.Material).name:'array', (x as T.Mesh).geometry.getAttribute('position').count]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  assert.deepEqual(farNames(next.children[1]),farNames(old.children[1]));
  const textured=next.children[0].children.filter(x=>x instanceof T.Mesh&&x.material===walls.get(id));
  assert.equal(textured.length,walls.has(id)?1:0);
  for(const x of textured){const m=x as T.Mesh;const uv=m.geometry.getAttribute('uv');assert.ok(uv.count>0);assert.ok(m.castShadow&&m.receiveShadow);}
  for(const m of next.children[1].children)assert.notEqual((m as T.Mesh).material,walls.get(id));
 }
});
test('same three maps, metre repeat, linear ORM and no displacement',()=>{
 const a=new T.Texture(),n=new T.Texture(),o=new T.Texture(),m=photoWallMaterial('example',a,n,o,2.32,2.28,'ktx2');
 assert.equal(m.map,a);assert.equal(m.normalMap,n);assert.equal(m.aoMap,o);assert.equal(m.roughnessMap,o);assert.equal(m.metalnessMap,o);
 assert.equal(a.colorSpace,T.SRGBColorSpace);assert.equal(n.colorSpace,T.NoColorSpace);assert.equal(o.colorSpace,T.NoColorSpace);
 assert.equal(a.flipY,false);assert.equal(a.generateMipmaps,false);assert.equal(m.displacementMap,null);assert.equal(a.repeat.x,1/2.32);
});
