import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ContactVertices} from '../src/contactVertices.ts';

test('the loading pose reproduces every armored vertex including transformed joint weights',async()=>{
 const bytes=await readFile(new URL('../../../public/exports/rigged-heroes/DS_Armored_Rider_01.glb',import.meta.url));
 // Omit browser-only images while keeping every mesh, skin and accessor.
 const length=bytes.readUInt32LE(12),data=JSON.parse(bytes.subarray(20,20+length).toString());
 data.materials=data.materials.map((material:{name:string})=>({name:material.name}));
 const json=Buffer.from(JSON.stringify(data)),padded=Buffer.alloc(Math.ceil(json.length/4)*4,32);
 json.copy(padded);
 const glb=Buffer.concat([bytes.subarray(0,20),padded,bytes.subarray(20+length)]);
 glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(padded.length,12);
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer,'');
 scene.rotation.set(.15,.92,-.07);scene.position.set(539,1.2,974);scene.updateMatrixWorld(true);
 const contacts=new ContactVertices(),vertex=new T.Vector3();
 let vertices=0;
 scene.traverse(mesh=>{
  if(!(mesh instanceof T.Mesh))return;
  contacts.setMesh(mesh,false);
  const count=mesh.geometry.attributes.position.count;
  const a=new Float64Array(count*3),b=new Float64Array(count*3);
  for(let i=0;i<count;i++){
   mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld).toArray(a,i*3);
   contacts.point(i,vertex).toArray(b,i*3);
  }
  assert.deepEqual(b,a);vertices+=count;
 });
 assert.equal(vertices,49779);
});

test('custom vertex sampling at load time never changes the skeleton palette',()=>{
 const mesh=new T.SkinnedMesh(new T.BufferGeometry()),joint=new T.Bone();
 mesh.add(joint);mesh.bind(new T.Skeleton([joint]));
 let updates=0;
 mesh.skeleton.update=()=>{updates++;};
 mesh.getVertexPosition=(i,v)=>v.set(i,2,3);
 const contacts=new ContactVertices();
 contacts.setMesh(mesh,false);
 assert.deepEqual(contacts.point(5,new T.Vector3()).toArray(),[5,2,3]);assert.equal(updates,0);
 contacts.setMesh(mesh);assert.equal(updates,1);
});
