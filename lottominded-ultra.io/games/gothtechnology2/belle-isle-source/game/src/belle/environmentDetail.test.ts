import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {SHORE_BUDGETS,visibleWithHysteresis} from './environmentDetail.ts';
import {createShoreDetailPool,type ShoreInstance} from './shoreDetail.ts';

test('landmark visibility stays stable inside a culling dead band',()=>{
 let visible=true;
 for(const distance of [99,101,104,98,109]){visible=visibleWithHysteresis(distance,100,visible,10);assert(visible);}
 visible=visibleWithHysteresis(111,100,visible,10);assert.equal(visible,false);
 for(const distance of [109,101,99,91]){visible=visibleWithHysteresis(distance,100,visible,10);assert.equal(visible,false);}
 assert(visibleWithHysteresis(89,100,visible,10));assert.equal(visibleWithHysteresis(Infinity,100,true),false);
});
test('shore pools keep a fixed draw/instance budget and stop drawing far from the bank',()=>{
 const scene=new T.Scene(),instances:ShoreInstance[]=Array.from({length:SHORE_BUDGETS.high.rocks+400},(_,i)=>({x:(i%40)-20,y:2,z:Math.floor(i/40)-28,yaw:0,sx:1,sy:1,sz:1,color:0x667744}));
 const pool=createShoreDetailPool(scene,new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial(),instances,'rocks','test bank');
 const mesh=scene.children[0] as T.InstancedMesh;
 for(const quality of ['smooth','automatic','high'] as const){pool.setQuality(quality);pool.update(0,0);assert.equal(mesh.count,SHORE_BUDGETS[quality].rocks);assert.equal(scene.children.length,1);assert(mesh.visible);}
 pool.update(10000,10000);assert.equal(mesh.count,0);assert.equal(mesh.visible,false);
});
test('high shore tiles retain placements while switching detail at the rock bounds',()=>{
 const scene=new T.Scene();
 const instances:ShoreInstance[]=[1,100].map(x=>({x,y:2,z:x,yaw:0,sx:1,sy:1,sz:1,color:0x667744}));
 const near=new T.IcosahedronGeometry(1,3),standard=new T.IcosahedronGeometry(1,1),distant=new T.IcosahedronGeometry(1);
 const pool=createShoreDetailPool(scene,standard,new T.MeshStandardMaterial(),instances,'rocks','test bank',{near,distant});
 assert.equal(scene.children.length,1);
 pool.setQuality('high');
 const root=scene.children[1];
 const tile=root.children[0] as T.InstancedMesh;
 const transforms=Array.from(tile.instanceMatrix.array);
 pool.update(1,1);
 assert.equal(tile.parent,null);
 const split=root.children[0].children as T.InstancedMesh[];
 assert.deepEqual(split.map(part=>part.geometry),[near,standard]);
 assert.equal(tile.visible,false);
 assert.deepEqual(split.flatMap(part=>Array.from(part.instanceMatrix.array)),transforms);
 assert.equal(pool.stats.visible,instances.length);
 for(const [x,z,expected] of [[50,-72,standard],[50,-240,distant]] as const){
  pool.update(x,z);
  assert.equal(root.children.length,1);
  assert(tile.visible);
  assert.equal(tile.geometry,expected);
  assert.equal(tile.count,instances.length);
  assert.deepEqual(Array.from(tile.instanceMatrix.array),transforms);
 }
 pool.update(5000,5000);
 assert.equal(root.children.length,0);
 pool.setQuality('smooth');
 pool.update(1,1);
 assert.equal(root.parent,null);
 assert.equal(scene.children.length,1);
 assert.equal((scene.children[0] as T.InstancedMesh).geometry,standard);
 pool.setQuality('high');
 pool.update(1,1);
 assert.equal(scene.children[1],root);
 assert.deepEqual(root.children[0].children,split);
});
test('shore buffers upload when the camera brings different placements into range',()=>{
 const scene=new T.Scene(),instances=[0,26,500].map((x,i)=>({x,y:2,z:0,yaw:0,sx:1,sy:1,sz:1,color:i?0x335522:0x667744}));
 const pool=createShoreDetailPool(scene,new T.PlaneGeometry(),new T.MeshStandardMaterial(),instances,'plants','test grass');
 const mesh=scene.children[0] as T.InstancedMesh;pool.update(0,0);
 const matrixVersion=mesh.instanceMatrix.version,colorVersion=mesh.instanceColor!.version;
 for(let x=0;x<8;x+=.25)pool.update(x,0);
 pool.update(8,0);
 assert.equal(mesh.instanceMatrix.version,matrixVersion);
 assert.equal(mesh.instanceColor!.version,colorVersion);
 pool.update(500,0);
 assert.equal(mesh.count,1);
 assert.equal(mesh.instanceMatrix.version,matrixVersion+1);
 assert.equal(mesh.instanceColor!.version,colorVersion+1);
 const matrix=new T.Matrix4(),color=new T.Color();
 mesh.getMatrixAt(0,matrix);mesh.getColorAt(0,color);
 assert.equal(matrix.elements[12],500);
 assert.equal(color.getHex(),instances[2].color);
 pool.update(10000,10000);
 assert.equal(mesh.count,0);
 pool.update(500,0);
 assert.equal(mesh.count,1);
 assert.equal(mesh.instanceMatrix.version,matrixVersion+1);
 assert.equal(mesh.instanceColor!.version,colorVersion+1);
});
test('shore uploads retain pending slots when the next view shrinks the pool',()=>{
 const scene=new T.Scene(),instances=[0,10,20,260].map(x=>({x,y:2,z:0,yaw:0,sx:1,sy:1,sz:1,color:0x667744}));
 const pool=createShoreDetailPool(scene,new T.PlaneGeometry(),new T.MeshStandardMaterial(),instances,'plants','test grass');
 const mesh=scene.children[0] as T.InstancedMesh;
 pool.update(0,0);
 assert.equal(mesh.count,3);
 pool.update(260,0);
 assert.equal(mesh.count,1);
 const attributes=[mesh.instanceMatrix,mesh.instanceColor!];
 for(const attribute of attributes)assert.deepEqual(attribute.updateRanges,[{start:0,count:3*attribute.itemSize}]);
 pool.update(0,0);
 for(const attribute of attributes)attribute.clearUpdateRanges();
 pool.update(260,0);
 for(const attribute of attributes)assert.deepEqual(attribute.updateRanges,[{start:0,count:attribute.itemSize}]);
});
