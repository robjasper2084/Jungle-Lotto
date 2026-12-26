import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {TreeCameraVisibility,TreeInstanceVisibility} from './farTreeVisibility.ts';

test('a fully enclosed dense cell needs no individual sphere tests until it reaches the edge',()=>{
 const mesh=new T.InstancedMesh(new T.BoxGeometry(2,6,2),new T.MeshBasicMaterial(),128);
 for(let i=0;i<128;i++)mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(1+i%16,0,-400-Math.floor(i/16)));
 const visibility=new TreeInstanceVisibility([mesh],undefined,'far');
 visibility.capture();
 const camera=new T.OrthographicCamera(-100,100,100,-100,.1,500);
 const view=new TreeCameraVisibility();
 let checks=0;
 const intersect=view.frustum.intersectsSphere.bind(view.frustum);
 view.frustum.intersectsSphere=sphere=>{checks++;return intersect(sphere);};
 assert.equal(visibility.render(camera,false,view.read(camera)),128);
 assert.equal(checks,0);
 camera.position.x=109;camera.updateMatrixWorld(true);
 const kept=visibility.render(camera,false,view.read(camera));
 assert.ok(kept>0&&kept<128&&checks>0);
});

test('dense distant cells preserve the individual selection across mapped island trees and changing views',t=>{
 const {trees}=JSON.parse(readFileSync(new URL('../../public/belle/nature/placements.json',import.meta.url),'utf8')) as {
  trees:{id:string;x:number;y:number;z:number;scale:number;yaw:number}[];
 };
 const camera=new T.PerspectiveCamera(65,1.6,.1,5000);
 function observer(){
  const view=new TreeCameraVisibility();
  let checks=0;
  for(const plane of view.frustum.planes){
   const distance=plane.distanceToPoint.bind(plane);
   plane.distanceToPoint=p=>{checks++;return distance(p);};
  }
  return {view,count:()=>checks};
 }
 const cells=observer(),individual=observer();
 for(const species of new Set(trees.map(tree=>tree.id))){
  const selected=trees.filter(tree=>tree.id===species);
  function batch(pool:'near'|'far'){
   const geometry=new T.BoxGeometry(8,14,8).translate(0,7,0);
   const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial(),selected.length);
   selected.forEach(({x,y,z,scale,yaw},i)=>{
    mesh.setMatrixAt(i,new T.Matrix4().makeRotationY(yaw).scale(new T.Vector3().setScalar(scale)).setPosition(x,y,z));
   });
   const visibility=new TreeInstanceVisibility([mesh],undefined,pool,undefined,true);
   visibility.capture();
   return (view:TreeCameraVisibility)=>{
    const count=visibility.render(camera,false,view.read(camera));
    return mesh.instanceMatrix.array.slice(0,count*16);
   };
  }
  const optimized=batch('far'),reference=batch('near');
  for(const x of [-500,0,250,1000]){
   camera.position.set(x,12,900);
   for(const heading of [-1,0,.4,1,2]){
    camera.lookAt(x+Math.cos(heading),12,900+Math.sin(heading));camera.updateMatrixWorld(true);
    assert.deepEqual(optimized(cells.view),reference(individual.view));
   }
  }
 }
 assert.ok(cells.count()<individual.count());
 t.diagnostic('Plane.distanceToPoint calls with individual and grouped selection: '+individual.count()+' and '+cells.count());
});
