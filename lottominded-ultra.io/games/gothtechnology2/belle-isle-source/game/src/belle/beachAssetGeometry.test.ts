import test from 'node:test';
import * as T from 'three';
import {createShoreDetailPool} from './shoreDetail.ts';
import assert from 'node:assert/strict';
import {decodeBeachAsset,type BeachAsset} from './beachAssetGeometry.ts';

test('derived beach geometry stays in the bounded legacy placement envelope',()=>{
 for(const [kind,count,limits] of [['driftwood',99,[.501,.426,.476]],['grass',96,[.3,.619,.3]]] as const){
  const {positions,indices}=decodeBeachAsset(kind as BeachAsset);
  assert.equal(indices.length,count*3);
  assert.equal(positions.length%3,0);
  for(let i=0;i<positions.length;i++)assert(Number.isFinite(positions[i])&&Math.abs(positions[i])<=limits[i%3]);
  if(kind==='grass')for(let i=1;i<positions.length;i+=3)assert(positions[i]>=0);
  for(let i=0;i<indices.length;i+=3){
   const [a,b,c]=Array.from(indices.subarray(i,i+3));assert(a!==b&&b!==c&&a!==c);
   assert(Math.max(a,b,c)<positions.length/3);
   const ab=[0,1,2].map(j=>positions[b*3+j]-positions[a*3+j]),ac=[0,1,2].map(j=>positions[c*3+j]-positions[a*3+j]);
   assert(Math.hypot(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0])>0);
  }
 }
});

test('shoreline pool keeps visible placements across quality and distance changes',()=>{
 const scene=new T.Scene(),base=new T.BufferGeometry(),high=new T.BufferGeometry();
 const placements=[0,205,320].map((x,i)=>({x,y:1+i,z:0,yaw:i*.25,sx:1,sy:.8,sz:.9,color:[0x147735,0x432011,0x99aa28][i]}));
 const pool=createShoreDetailPool(scene,base,new T.MeshStandardMaterial(),placements,'plants','backshore',{high});
 const mesh=scene.children[0] as T.InstancedMesh;
 const matrix=mesh.instanceMatrix,color=mesh.instanceColor!;
 function expectVisible(indices:number[]){
  assert.equal(pool.stats.visible,indices.length);
  assert.equal(mesh.count,indices.length);
  assert.equal(mesh.visible,true);
  const transform=new T.Object3D(),matrices:number[]=[],colors:number[]=[];
  for(const i of indices){
   const p=placements[i];
   transform.position.set(p.x,p.y,p.z);transform.rotation.set(0,p.yaw,0);transform.scale.set(p.sx,p.sy,p.sz);transform.updateMatrix();
   matrices.push(...transform.matrix.elements);colors.push(...new T.Color(p.color).toArray());
  }
  assert.deepEqual(matrix.array.subarray(0,matrices.length),new Float32Array(matrices));
  assert.deepEqual(color.array.subarray(0,colors.length),new Float32Array(colors));
 }
 pool.setQuality('high');pool.update(0,0);assert.equal(mesh.geometry,high);expectVisible([0,1]);
 for(const attribute of [matrix,color])assert.deepEqual(attribute.updateRanges,[{start:0,count:2*attribute.itemSize}]);
 matrix.clearUpdateRanges();color.clearUpdateRanges();
 const matrixVersion=matrix.version,colorVersion=color.version;
 pool.setQuality('smooth');pool.update(0,0);assert.equal(mesh.geometry,base);expectVisible([0]);
 assert.equal(matrix.version,matrixVersion);assert.equal(color.version,colorVersion);
 pool.update(2000,0);assert.equal(mesh.visible,false);assert.equal(mesh.count,0);assert.equal(pool.stats.visible,0);
 assert.equal(matrix.version,matrixVersion);assert.equal(color.version,colorVersion);
 assert.deepEqual(matrix.updateRanges,[]);assert.deepEqual(color.updateRanges,[]);
 // Below the pool limit, all three placements fit without distance sorting.
 pool.setQuality('high');pool.update(218,0);expectVisible([0,1,2]);
 for(const attribute of [matrix,color])assert.deepEqual(attribute.updateRanges,[{start:2*attribute.itemSize,count:attribute.itemSize}]);
 assert.equal(matrix.version,matrixVersion+1);
 assert.equal(color.version,colorVersion+1);
});
