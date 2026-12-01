import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {districtBatchVisible,updateDistrictPack} from './detroitAssets.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';

test('a streamed district pack detaches only when every tile is out of range',()=>{
 const scene=new T.Scene(),stage=new T.Group();
 const tiles=[0,40].map(cx=>{
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),1);
  stage.add(cacheStaticLocalTransform(mesh));
  return {mesh,cx,cz:0,range:30};
 });
 scene.add(stage);
 let adds=0,removals=0;
 scene.addEventListener('childadded',()=>{adds++;});
 scene.addEventListener('childremoved',()=>{removals++;});
 for(const x of [10,20,70,100,39,20,-31,0]){
  updateDistrictPack(scene,stage,tiles,x,0);
  const visible=tiles.map(tile=>Math.abs(x-tile.cx)<tile.range);
  assert.deepEqual(tiles.map(tile=>tile.mesh.visible),visible);
  assert.equal(stage.parent===scene,visible.some(Boolean));
 }
 assert.equal(adds,2);
 assert.equal(removals,2);
 scene.position.set(18,2,-4);scene.updateMatrixWorld(true);
 for(const tile of tiles)assert.deepEqual(tile.mesh.matrixWorld.elements,scene.matrixWorld.elements);
});

test('assigned building visibility follows its shared cell and detachable pack',()=>{
 const scene=new T.Scene(),stage=new T.Group(),sharedCell=new T.Group();
 const batch=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),1);
 scene.add(stage);stage.add(sharedCell);sharedCell.add(batch);
 assert.equal(districtBatchVisible(scene,batch),true);
 sharedCell.visible=false;
 assert.equal(districtBatchVisible(scene,batch),false);
 sharedCell.visible=true;stage.removeFromParent();
 assert.equal(districtBatchVisible(scene,batch),false);
 scene.add(stage);batch.count=0;
 assert.equal(districtBatchVisible(scene,batch),false);
});
