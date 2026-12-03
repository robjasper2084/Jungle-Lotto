import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createSeabreacherZVisual,createSeabreacherZHabitatVisual} from './seabreacherZVisual.mjs';
test('dolphin review model has a finite bounded geometry and no dynamic lights',()=>{
 const v=createSeabreacherZVisual();try{
 const box=new T.Box3().setFromObject(v.root),size=box.getSize(new T.Vector3());assert.ok(size.z>=4.8&&size.z<=5.2);assert.ok(size.x>=2&&size.x<=2.6);
 let meshes=0,triangles=0;v.root.traverse(o=>{assert.ok(!o.isLight);if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;}});
 assert.ok(meshes>=15&&meshes<=32);assert.ok(triangles<=12000);
 }finally{v.dispose();}
});
test('model follows actual water height, telemetry, lights and docking',()=>{
 const v=createSeabreacherZVisual();try{
 assert.equal(v.root.visible,false);assert.equal(v.apply({pose:{x:1,z:2,depth:3,heading:.2}},NaN),false);
 assert.equal(v.apply({pose:{x:1,z:2,depth:3,heading:.2},pitch:.1,light:'dim',docked:'A'},4),true);
 assert.deepEqual(v.root.position.toArray(),[1,1,2]);assert.equal(v.root.rotation.y,.2);
 assert.equal(v.root.getObjectByName('Deployable habitat landing skids').visible,true);
 assert.equal(v.root.getObjectByName('Observation lamp -1').material.emissiveIntensity,.12);
 }finally{v.dispose();}
});
test('habitat has a transparent dome and docking collar',()=>{
 const h=createSeabreacherZHabitatVisual();try{
 assert.equal(h.root.getObjectByName('Transparent observation dome').material.transparent,true);
 assert.ok(h.root.getObjectByName('Dock alignment collar'));
 assert.ok(!new T.Box3().setFromObject(h.root).isEmpty());
 }finally{h.dispose();}
});
