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

import {createZCockpit,furnishZHabitat} from './seabreacherZInteriors.mjs';
test('camera cockpit instruments follow simulated telemetry and emergency flag',()=>{
 const camera=new T.PerspectiveCamera(),c=createZCockpit(camera);
 const state={pose:{depth:4},depthLimit:8,foreBallast:.6,aftBallast:.3,battery:.9,oxygen:.8,co2:.2,emergency:'battery'};
 try{c.update(state,true);assert.equal(c.root.parent,camera);assert.ok(c.root.visible);assert.equal(c.root.getObjectByName('Instrument gauge 0').scale.y,.5);assert.equal(c.root.getObjectByName('Emergency indicator').visible,true);c.update(state,false);assert.equal(c.root.visible,false);}
 finally{const g=new Set(),m=new Set();c.root.traverse(o=>{if(o.isMesh){g.add(o.geometry);m.add(o.material);}});for(const x of g)x.dispose();for(const x of m)x.dispose();c.root.removeFromParent();}
});
test('station dome is visible from interior and walking disk clears furnishings',()=>{
 const h=createSeabreacherZHabitatVisual();try{furnishZHabitat(h.root);assert.equal(h.root.getObjectByName('Transparent observation dome').material.side,T.DoubleSide);assert.ok(h.root.getObjectByName('Interior walking floor'));h.root.updateMatrixWorld(true);
 for(const name of ['Observation bench -1','Observation bench 1','Ecology instrument -1','Ecology instrument 1','Rear station transfer console']){const o=h.root.getObjectByName(name);assert.ok(o,name);const b=new T.Box3().setFromObject(o);const x=Math.max(b.min.x,Math.min(0,b.max.x)),z=Math.max(b.min.z,Math.min(0,b.max.z));assert.ok(Math.hypot(x,z)>1.15,name+' intrudes into walking disk');}
 }finally{h.dispose();}
});
