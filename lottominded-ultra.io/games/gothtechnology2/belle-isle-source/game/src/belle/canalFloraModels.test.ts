import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {createCanalFloraModel,CANAL_FLORA_SPECIES,CANAL_FLORA_SPECS,type CanalFloraModel} from './canalFloraModels.ts';

const dispose=(m:CanalFloraModel)=>{m.geometry.dispose();m.material.dispose();};
function digest(model:CanalFloraModel){
 const hash=createHash('sha256');
 for(const name of ['position','normal','color','ecologyPart']){
  const a=model.geometry.getAttribute(name).array;hash.update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
 }
 return hash.digest('hex');
}

test('aquatic species geometry has finite unit normals, no collapsed triangles, one opaque batch and accurate water-relative bounds',()=>{
 for(const species of CANAL_FLORA_SPECIES)for(const detail of ['near','far'] as const){
  const m=createCanalFloraModel(species,detail);
  try{
   const p=m.geometry.getAttribute('position'),n=m.geometry.getAttribute('normal'),c=m.geometry.getAttribute('color'),part=m.geometry.getAttribute('ecologyPart');
   assert.equal(m.waterSurfaceY,0);assert.equal(m.geometry.index,null);assert.equal(m.geometry.groups.length,0);
   assert.equal(p.count%3,0);assert.equal(n.count,p.count);assert.equal(c.count,p.count);assert.equal(part.count,p.count);
   let maxR=0,minY=Infinity,maxY=-Infinity;const semantics=new Set<number>(),a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3();
   for(let i=0;i<p.count;i++){
    for(const attr of [p,n,c])for(let k=0;k<3;k++)assert.ok(Number.isFinite(attr.getComponent(i,k)));
    assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);
    for(let k=0;k<3;k++)assert.ok(c.getComponent(i,k)>=0&&c.getComponent(i,k)<=1);
    maxR=Math.max(maxR,Math.hypot(p.getX(i),p.getZ(i)));minY=Math.min(minY,p.getY(i));maxY=Math.max(maxY,p.getY(i));
    assert.ok([0,1,2].includes(part.getX(i)));semantics.add(part.getX(i));
    assert.ok(a.fromBufferAttribute(p,i).distanceTo(m.geometry.boundingSphere!.center)<=m.geometry.boundingSphere!.radius+1e-7);
   }
   for(let i=0;i<p.count;i+=3){
    a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);d.fromBufferAttribute(p,i+2);
    assert.ok(b.sub(a).cross(d.sub(a)).lengthSq()>1e-22,'Degenerate Float32 triangle in '+species+' '+detail+' #'+i/3);
    assert.equal(part.getX(i),part.getX(i+1));assert.equal(part.getX(i),part.getX(i+2),'Every triangle has one seasonal part');
   }
   assert.deepEqual([...semantics].sort(),[0,1,2]);
   assert.equal(m.bounds.minY,minY);assert.equal(m.bounds.maxY,maxY);assert.equal(m.bounds.radiusMeters,maxR);
   assert.ok(Math.abs(minY-CANAL_FLORA_SPECS[species].supportBottomMeters)<1e-6);
   assert.equal(m.bounds.heightMeters,maxY-minY);assert.equal(m.triangleCount,p.count/3);
   assert.equal(m.material.transparent,false);assert.equal(m.material.opacity,1);assert.equal(m.material.side,T.DoubleSide);
   assert.equal(m.material.map,null);assert.equal(m.material.metalness,0);assert.equal(m.material.vertexColors,true);assert.equal(m.material.userData.canalFloraAsset,true);
   assert.ok(maxR<.40,'Native-size source clumps must not silently become giant vegetation');
  }finally{dispose(m);}
 }
});

test('aquatic detail levels are deterministic and preserve leaf, flower-head and placement envelopes within fixed triangle budgets',()=>{
 const signatures=new Set<string>();
 const budgets={
  'fragrant-water-lily':{near:2200,far:500},'yellow-pond-lily':{near:1700,far:300},
  pickerelweed:{near:13000,far:2300},'broadleaf-arrowhead':{near:1200,far:500},
 };
 for(const species of CANAL_FLORA_SPECIES){
  const near=createCanalFloraModel(species,'near'),again=createCanalFloraModel(species,'near'),far=createCanalFloraModel(species,'far');
  try{
   assert.equal(digest(near),digest(again));signatures.add(digest(near));
   assert.equal(near.leafCount,far.leafCount);assert.equal(near.flowerCount,far.flowerCount,'Far LOD must retain flowering heads');
   assert.ok(Math.abs(near.bounds.radiusMeters-far.bounds.radiusMeters)<.002);
   assert.ok(Math.abs(near.bounds.maxY-far.bounds.maxY)<.002);
   assert.ok(near.triangleCount<=budgets[species].near);assert.ok(far.triangleCount<=budgets[species].far);
   assert.ok(far.triangleCount<near.triangleCount*.55);
   assert.ok(near.triangleCount>=900,'Near models contain actual leaf and flower surfaces');
  }finally{dispose(near);dispose(again);dispose(far);}
 }
 assert.equal(signatures.size,4,'Native species must have distinct geometry, not four names for one reed/pad');
});

test('round and oval floating leaves have a genuinely open notch and sit above the caller-owned water surface',()=>{
 for(const species of ['fragrant-water-lily','yellow-pond-lily'] as const)for(const detail of ['near','far'] as const){
  const m=createCanalFloraModel(species,detail);
  try{
   const mesh=new T.Mesh(m.geometry,m.material);mesh.updateMatrixWorld(true);
   const [x,z]=species==='fragrant-water-lily'?[.16,.11]:[.18,.10],yaw=.4;
   const world=(lx:number,lz:number)=>new T.Vector3(x+Math.cos(yaw)*lx+Math.sin(yaw)*lz,.30,z-Math.sin(yaw)*lx+Math.cos(yaw)*lz);
   const notch=new T.Raycaster(world(.065,0),new T.Vector3(0,-1,0),0,.35).intersectObject(mesh);
   assert.equal(notch.length,0,'The split must not be filled by a circular fan or a hidden leaf triangle');
   const blade=new T.Raycaster(world(0,.065),new T.Vector3(0,-1,0),0,.35).intersectObject(mesh);
   assert.ok(blade.length>0);assert.ok(blade[0].point.y>.015&&blade[0].point.y<.04);
   assert.equal(m.leafCount,3);assert.equal(m.flowerCount,1);
   assert.ok(m.bounds.maxY<(species==='fragrant-water-lily'?.11:.22),'Floating leaf sources do not grow as upright terrestrial shrubs');
  }finally{dispose(m);}
 }
});

test('botanical identities retain white many-petal lily, yellow sepal cup, violet spike and three-petal arrowhead flowers',()=>{
 const expected={
  'fragrant-water-lily':['Nymphaea odorata','circular-split-pad','white-many-petalled-flower'],
  'yellow-pond-lily':['Nuphar variegata','elliptical-deeply-notched-pad','yellow-cup-six-petal-like-sepals'],
  pickerelweed:['Pontederia cordata','elongated-heart-leaf','violet-blue-tubular-spike'],
  'broadleaf-arrowhead':['Sagittaria latifolia','sagittate-three-point-leaf','white-three-petalled-flowers-in-whorls'],
 };
 for(const species of CANAL_FLORA_SPECIES){
  const spec=CANAL_FLORA_SPECS[species],m=createCanalFloraModel(species,'near');
  try{
   assert.deepEqual([spec.scientificName,spec.leafShape,spec.inflorescence],expected[species]);
   assert.ok(spec.references.some(url=>url.startsWith('https://www.michigan.gov/')));
   assert.ok(spec.summerFlowerMonths.includes(7)&&spec.summerFlowerMonths.includes(8));
   const part=m.geometry.getAttribute('ecologyPart'),color=m.geometry.getAttribute('color');let white=0,yellow=0,violet=0,flowers=0;
   for(let i=0;i<part.count;i++)if(part.getX(i)===2){
    const r=color.getX(i),g=color.getY(i),b=color.getZ(i);flowers++;
    if(r>.65&&g>.65&&b>.60)white++;
    if(r>b*3&&g>b*2)yellow++;
    if(b>r*1.15&&b>g*1.1)violet++;
   }
   assert.ok(flowers>0);
   if(species==='fragrant-water-lily')assert.ok(white>800&&yellow>0);
   if(species==='yellow-pond-lily')assert.ok(yellow/flowers>.9&&white===0);
   if(species==='pickerelweed'){assert.ok(violet/flowers>.8);assert.equal(m.flowerCount,3);assert.ok(m.bounds.maxY>.85);}
   if(species==='broadleaf-arrowhead'){assert.ok(white/flowers>.65);assert.equal(m.flowerCount,9);assert.ok(m.bounds.maxY>.75);}
  }finally{dispose(m);}
 }
});
