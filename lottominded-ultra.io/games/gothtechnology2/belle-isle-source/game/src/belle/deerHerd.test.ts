import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeHerd} from './deerHerd.mjs';

test('meadow herd keeps three independent animated poses within 13 meshes',()=>{
 const scene=new T.Scene();
 const {group,pose}=makeHerd({T,mergeGeometries,scene,terrain:{height:()=>2}});
 assert.deepEqual(group.position.toArray(),[3078,2,13]);
 let draws=0;
 group.traverse(o=>{if(o instanceof T.Mesh){
  assert.ok(o.geometry.attributes.position.count>0);draws++;
 }});
 assert.equal(draws,13);
 for(const name of ['Albino buck','Doe','Albino fawn']){
  const neck=group.getObjectByName(name)!.children[0];
  pose(0);const angle=neck.rotation.z;
  pose(4);assert.notEqual(neck.rotation.z,angle);
 }
});
