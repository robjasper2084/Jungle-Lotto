import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {addWoodlandFloor} from './woodland.ts';
import type {ParkMap} from './terrain.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
function check(data:ParkMap,organic=false){
 const scene=new T.Scene();
 addWoodlandFloor(scene,data,organic);
 const areas=data.areas.filter(a=>a.kind==='wood'||a.kind==='forest');
 assert.equal(scene.children.length,areas.length?1:0);
 if(!areas.length)return;
 const mesh=scene.children[0] as T.Mesh<T.ShapeGeometry,T.MeshStandardMaterial>;
 assert.equal(mesh.receiveShadow,true);assert.equal(mesh.castShadow,false);
 assert.equal(mesh.material.name,'Flatwoods forest floor');assert.equal(mesh.material.transparent,false);
 assert.equal(mesh.geometry.groups.length,0);
 assert.equal(mesh.matrixAutoUpdate,false);assert.equal(mesh.matrixWorldAutoUpdate,true);
 scene.position.set(12,1,-3);scene.updateMatrixWorld(true);
 assert.deepEqual(new T.Vector3().setFromMatrixPosition(mesh.matrixWorld).toArray(),[12,1,-3]);
 const joined=mesh.geometry;
 let vertex=0,index=0;
 for(const area of areas){
  const shape=new T.Shape(area.points.map(([x,z])=>new T.Vector2(x,-z)));
  for(const hole of area.holes??[])shape.holes.push(new T.Path(hole.map(([x,z])=>new T.Vector2(x,-z))));
  const source=new T.ShapeGeometry(shape).rotateX(-Math.PI/2).translate(0,2.006,0);
  for(const name of ['position','normal','uv']){
   const a=source.getAttribute(name),b=joined.getAttribute(name);
   assert.equal(b.itemSize,a.itemSize);
   const offset=vertex*a.itemSize;
   assert.deepEqual(b.array.slice(offset,offset+a.array.length),a.array);
  }
  for(const i of source.index!.array)assert.equal(joined.index!.array[index++],i+vertex);
  vertex+=source.attributes.position.count;
 }
 assert.equal(joined.index!.count,index);assert.equal(joined.attributes.position.count,vertex);
}
test('all mapped woodland triangles keep their order, heights, normals and UVs in one draw',()=>{
 check(map);check(map,true);
});
test('empty maps, unrelated areas and holes retain their original coverage',()=>{
 check({...map,areas:[]});
 const area=map.areas.find(a=>a.kind==='forest'||a.kind==='wood')!;
 check({...map,areas:[{...area,points:[[0,0],[10,0],[10,10],[0,10]],holes:[[[2,2],[2,6],[6,6],[6,2]]]},area]});
});
