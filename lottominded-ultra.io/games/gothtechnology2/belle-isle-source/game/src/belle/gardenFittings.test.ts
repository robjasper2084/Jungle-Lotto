import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {mergeGardenFittings} from './gardenFittings.ts';
import {limitGroundDrawRange} from './groundDrawRange.ts';

for(const count of [7,810])test('garden fixture batches match original world-space merges for '+count+' placements',()=>{
 const metal=new T.MeshStandardMaterial(),glass=new T.MeshStandardMaterial(),wood=new T.MeshStandardMaterial();
 const lamp=new T.Group(),bench=new T.Group();
 const shaft=new T.Mesh(new T.CylinderGeometry(.045,.065,3.3,7),metal);shaft.position.y=1.65;
 const cap=new T.Mesh(new T.ConeGeometry(.27,.2,4),metal);cap.rotation.y=Math.PI/4;cap.position.y=3.7;
 const pane=new T.Mesh(new T.BoxGeometry(.25,.4,.25),glass);pane.position.y=3.4;
 const plank=new T.Mesh(new T.BoxGeometry(1.8,.07,.075),wood);plank.position.set(2,.48,-.18);
 const leg=new T.Mesh(new T.CylinderGeometry(.027,.027,1.09,7),metal);leg.rotation.x=-.097;leg.position.set(1.28,.54,-.21);
 lamp.add(shaft,pane,cap);bench.add(plank,leg);
 lamp.updateMatrixWorld(true);bench.updateMatrixWorld(true);
 const batches=new Map<T.Material,T.BufferGeometry[]>();
 const placements=Array.from({length:count},(_,i)=>{
  const group=new T.Group(),seated=i%2===1;
  group.position.set((i-3)*14,Math.sin(i)*.5,0);group.rotation.y=Math.cos(i)*2;
  for(const o of lamp.children)group.add(o.clone());
  if(seated)for(const o of bench.children)group.add(o.clone());
  group.updateMatrixWorld(true);
  for(const o of group.children as T.Mesh<T.BufferGeometry,T.Material>[]){
   const list=batches.get(o.material)??[];
   list.push(o.geometry.clone().applyMatrix4(o.matrixWorld));batches.set(o.material,list);
  }
  return {matrix:group.matrix,bench:seated};
 });
 const result=mergeGardenFittings(lamp,bench,placements);
 assert.deepEqual([...result.keys()],[metal,glass,wood]);
 for(const [material,{geometry,ranges}] of result){
  const expected=mergeGeometries(batches.get(material)!);
  for(const name of ['position','normal','uv'])assert.deepEqual(geometry.attributes[name].array,expected.attributes[name].array);
  assert.deepEqual(geometry.index!.array,expected.index!.array);
  let start=0;
  const point=new T.Vector3();
  for(const [end,x,y,z,X,Y,Z] of ranges){
   const bound=new T.Box3(new T.Vector3(x,y,z),new T.Vector3(X,Y,Z));
   for(;start<end;start++)assert(bound.containsPoint(point.fromBufferAttribute(geometry.attributes.position,geometry.index!.getX(start))));
  }
  assert.equal(start,geometry.index!.count);
  const mesh=new T.Mesh(geometry,material);mesh.castShadow=true;
  limitGroundDrawRange(mesh,ranges);
  const camera=new T.OrthographicCamera(-4,4,6,-3,.1,50);
  camera.position.z=10;camera.updateMatrixWorld();
  const args=[{},new T.Scene(),camera,geometry,material,null] as unknown as Parameters<typeof mesh.onBeforeRender>;
  mesh.onBeforeRender(...args);
  const first=ranges.findIndex(([,x,,,X])=>x<=4&&X>=-4);
  const offset=ranges[first-1][0];
  assert.deepEqual(geometry.drawRange,{start:offset,count:ranges[first][0]-offset});
  mesh.onAfterRender(...args);
  assert.deepEqual(geometry.drawRange,{start:0,count:Infinity});
  const shadow=[{},null,null,camera,geometry,material,null] as unknown as Parameters<typeof mesh.onBeforeShadow>;
  mesh.onBeforeShadow(...shadow);
  assert.deepEqual(geometry.drawRange,{start:offset,count:ranges[first][0]-offset});
  mesh.onAfterShadow(...shadow);
  assert.deepEqual(geometry.drawRange,{start:0,count:Infinity});
 }
});
