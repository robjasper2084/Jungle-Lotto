import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {createJeffersonFloraModel,JEFFERSON_FLORA_SPECIES,JEFFERSON_FLORA_SPECS,type JeffersonFloraModel} from './jeffersonFloraModels.ts';

function dispose(m:JeffersonFloraModel){m.geometry.dispose();m.material.dispose();}
function digest(m:JeffersonFloraModel){
 const hash=createHash('sha256');
 for(const name of ['position','normal','color','ecologyPart']){
  const a=m.geometry.getAttribute(name).array;
  hash.update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
 }
 return hash.digest('hex');
}

test('all native plant models have grounded finite geometry, correct normals and conservative measured envelopes',()=>{
 for(const species of JEFFERSON_FLORA_SPECIES)for(const detail of ['near','far'] as const){
  const m=createJeffersonFloraModel(species,detail),g=m.geometry;
  try{
   const p=g.getAttribute('position'),n=g.getAttribute('normal'),c=g.getAttribute('color'),part=g.getAttribute('ecologyPart');
   assert.equal(p.count%3,0);assert.equal(n.count,p.count);assert.equal(c.count,p.count);assert.equal(part.count,p.count);
   assert.equal(g.index,null);assert.equal(g.groups.length,0,'One shared geometry and material, without per-leaf draw groups');
   assert.equal(m.bounds.minY,0);assert.ok(m.bounds.heightMeters>0);
   let actualRadius=0,minY=Infinity,maxY=-Infinity;
   const a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3(),edge=new T.Vector3(),cross=new T.Vector3();
   const parts=new Set<number>();
   for(let i=0;i<p.count;i++){
    for(const attribute of [p,n,c])for(let k=0;k<3;k++)assert.ok(Number.isFinite(attribute.getComponent(i,k)),species+' '+detail+' contains nonfinite attributes');
    const normalLength=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));assert.ok(Math.abs(normalLength-1)<1e-5,'Normals must be unit length');
    for(let k=0;k<3;k++)assert.ok(c.getComponent(i,k)>=0&&c.getComponent(i,k)<=1,'Linear colours remain in range');
    assert.ok([0,1,2].includes(part.getX(i)));parts.add(part.getX(i));
    const r=Math.hypot(p.getX(i),p.getZ(i));actualRadius=Math.max(actualRadius,r);
    minY=Math.min(minY,p.getY(i));maxY=Math.max(maxY,p.getY(i));
    assert.ok(a.fromBufferAttribute(p,i).distanceTo(g.boundingSphere!.center)<=g.boundingSphere!.radius+1e-6,'Culling sphere contains every blade and branch');
   }
   for(let i=0;i<p.count;i+=3){
    a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);d.fromBufferAttribute(p,i+2);
    edge.subVectors(b,a);cross.subVectors(d,a).cross(edge);
    assert.ok(cross.lengthSq()>1e-18,'No collapsed triangles after Float32 quantization: '+species+' '+detail+' #'+i/3);
    assert.equal(part.getX(i),part.getX(i+1));assert.equal(part.getX(i),part.getX(i+2),'Seasonal semantics do not interpolate across parts');
   }
   assert.equal(m.bounds.radiusMeters,actualRadius);assert.equal(m.bounds.minY,minY);assert.equal(m.bounds.maxY,maxY);
   assert.ok(parts.has(0)&&parts.has(1),'Every plant includes stems and blades');
   if(JEFFERSON_FLORA_SPECS[species].kind==='flower')assert.ok(parts.has(2));
   assert.equal(m.triangleCount,p.count/3);assert.ok(m.leafCount>0);
   assert.equal(m.material.transparent,false);assert.equal(m.material.opacity,1);assert.equal(m.material.side,T.DoubleSide);
   assert.equal(m.material.vertexColors,true);assert.equal(m.material.map,null);assert.equal(m.material.normalMap,null);
   assert.equal(m.material.metalness,0);assert.equal(m.material.userData.jeffersonEcologyAsset,true);
  }finally{dispose(m);}
 }
});

test('native geometry is deterministic and distance LOD preserves leaf population and crown envelope',()=>{
 const signatures=new Set<string>();
 for(const species of JEFFERSON_FLORA_SPECIES){
  const near=createJeffersonFloraModel(species,'near'),same=createJeffersonFloraModel(species,'near'),far=createJeffersonFloraModel(species,'far');
  try{
   assert.equal(digest(near),digest(same));signatures.add(digest(near));
   assert.equal(near.leafCount,far.leafCount,'Distance simplification must not delete whole foliage clusters');
   assert.ok(Math.abs(near.bounds.radiusMeters-far.bounds.radiusMeters)<.025,'Silhouette extent remains stable');
   assert.ok(Math.abs(near.bounds.maxY-far.bounds.maxY)<.025,'Canopy height remains stable');
   assert.ok(far.triangleCount<near.triangleCount*.70,'Far geometry reduces actual triangles');
   const kind=JEFFERSON_FLORA_SPECS[species].kind;
   if(kind==='tree'){
    assert.ok(near.triangleCount>=15000&&near.triangleCount<=25000,'Near tree has a bounded detailed branch/blade budget');
    assert.ok(far.triangleCount<=5000,'Far tree stays within its shared geometry budget');
    assert.ok(near.leafCount>=1400,'Thick crowns use individual authored leaves');
   }else if(kind==='shrub')assert.ok(near.triangleCount<=8000&&far.triangleCount<=2500);
   else assert.ok(near.triangleCount<=4000&&far.triangleCount<=1600);
  }finally{dispose(near);dispose(same);dispose(far);}
 }
 assert.equal(signatures.size,JEFFERSON_FLORA_SPECIES.length,'Species must not be aliases of the same filler mesh');
});

test('species identity distinguishes broad native leaves and tubular versus ray flowers',()=>{
 assert.equal(JEFFERSON_FLORA_SPECS.cottonwood.scientificName,'Populus deltoides');
 assert.equal(JEFFERSON_FLORA_SPECS.sycamore.scientificName,'Platanus occidentalis');
 assert.notEqual(JEFFERSON_FLORA_SPECS.cottonwood.leafShape,JEFFERSON_FLORA_SPECS.sycamore.leafShape);
 const bergamot=createJeffersonFloraModel('wild-bergamot','near'),susan=createJeffersonFloraModel('black-eyed-susan','near');
 try{
  const flowerColors=(m:JeffersonFloraModel)=>{
   const parts=m.geometry.getAttribute('ecologyPart'),color=m.geometry.getAttribute('color');let r=0,g=0,b=0,count=0;
   for(let i=0;i<parts.count;i++)if(parts.getX(i)===2){r+=color.getX(i);g+=color.getY(i);b+=color.getZ(i);count++;}
   assert.ok(count>0);return{r:r/count,g:g/count,b:b/count};
  };
  const lavender=flowerColors(bergamot),yellow=flowerColors(susan);
  assert.ok(lavender.b>lavender.g,'Bergamot retains lavender tubular flower colour');
  assert.ok(yellow.r>yellow.b*3&&yellow.g>yellow.b*2,'Black-eyed Susan retains yellow rays and a dark disk');
  assert.ok(bergamot.triangleCount>susan.triangleCount*2,'Tubular flower clusters are not recoloured daisy heads');
  assert.equal(bergamot.flowerCount,7);assert.equal(susan.flowerCount,8);
 }finally{dispose(bergamot);dispose(susan);}
});
