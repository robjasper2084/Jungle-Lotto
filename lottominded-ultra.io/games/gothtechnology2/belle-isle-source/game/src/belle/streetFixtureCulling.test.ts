import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {cullStreetFixtures} from './streetFixtureCulling.ts';

function setup(){
 const lamps=64,parts:T.BufferGeometry[]=[];
 for(const y of [0,1,2,3])for(let i=0;i<lamps;i++){
  parts.push(new T.BoxGeometry(y===3?4:1,1,1).translate(i*6,y,-10));
 }
 const g=mergeGeometries(parts,false)!;
 const mesh=new T.Mesh(g,new T.MeshStandardMaterial());
 const scene=new T.Scene();scene.add(mesh);
 mesh.position.x=-12;mesh.updateMatrixWorld();
 const xr={isPresenting:false};
 const args=(camera:T.Camera)=>[{xr},scene,camera,g,mesh.material,null] as unknown as Parameters<typeof mesh.onBeforeRender>;
 cullStreetFixtures(mesh,parts,lamps);
 return {lamps,parts,g,mesh,scene,xr,args};
}
test('street fixtures retain overhangs and original order across views and reuse an unchanged index',()=>{
 const {lamps,parts,g,mesh,args}=setup(),original=g.index!;
 const camera=new T.OrthographicCamera(-4.1,4.1,5,-5,.1,50);
 camera.updateMatrixWorld();
 mesh.onBeforeRender(...args(camera));
 const subset=g.index!,version=subset.version;
 // Lamp centres at +/-6 are outside the view but their shades reach inside.
 const selected:number[]=[];
 for(let p=0;p<parts.length;p++){
  if([1,2,3].includes(p%lamps))selected.push(...original.array.slice(p*36,p*36+36));
 }
 assert.notEqual(subset,original);assert.equal(g.drawRange.count,selected.length);
 assert.deepEqual(Array.from(subset.array.slice(0,selected.length)),selected);
 mesh.onAfterRender(...args(camera));
 assert.equal(g.index,original);assert.equal(g.drawRange.count,Infinity);
 mesh.onBeforeRender(...args(camera));assert.equal(g.index,subset);assert.equal(subset.version,version);
 mesh.onAfterRender(...args(camera));
 camera.position.x=-50;camera.updateMatrixWorld();
 mesh.onBeforeRender(...args(camera));assert.equal(g.drawRange.count,0);mesh.onAfterRender(...args(camera));
 camera.position.x=40;camera.updateMatrixWorld();
 mesh.onBeforeRender(...args(camera));assert.equal(g.index,subset);assert.ok(subset.version>version);
 assert.ok(g.drawRange.count>0);mesh.onAfterRender(...args(camera));assert.equal(g.index,original);
});
test('street fixtures keep native geometry for XR, override, displacement and external ranges',()=>{
 const {g,mesh,args,scene,xr}=setup(),source=g.index!;
 function native(camera:T.Camera,count=Infinity){
  mesh.onBeforeRender(...args(camera));assert.equal(g.index,source);assert.equal(g.drawRange.count,count);
  mesh.onAfterRender(...args(camera));assert.equal(g.drawRange.count,count);
 }
 const camera=new T.PerspectiveCamera();
 native(new T.ArrayCamera());xr.isPresenting=true;native(camera);xr.isPresenting=false;
 scene.overrideMaterial=new T.MeshDepthMaterial();native(camera);scene.overrideMaterial=null;
 mesh.material.displacementMap=new T.Texture();native(camera);mesh.material.displacementMap=null;
 g.setDrawRange(0,42);native(camera,42);
});
