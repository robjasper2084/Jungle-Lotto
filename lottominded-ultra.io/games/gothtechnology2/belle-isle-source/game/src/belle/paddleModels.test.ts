import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Box3,Mesh,Vector3} from 'three';
import {createPaddleModel} from './paddleModels.ts';
import {makeKayakDrive} from './paddleDrive.ts';

for(const [kind,length,beam,span] of [['kayak',3.9,.88,2.32],['canoe',4.8,.94,1.52]] as const){
 test(kind+' geometry matches water contacts, has an independent paddle and finite shaded surfaces',()=>{
  const {hull,paddle,hip}=createPaddleModel(kind);
  const bounds=new Box3().setFromObject(hull,true);
  const size=bounds.getSize(new Vector3());
  assert(Math.abs(size.z-length)<.001&&Math.abs(size.x-beam)<.001);
  assert(bounds.min.y<0&&bounds.max.y>0);
  assert.equal(hip.x,0);
  assert(hip.z<0&&hip.z>-.35&&hip.y>.3);
  assert.equal(paddle.parent,null);
  const blade=new Box3().setFromObject(paddle,true);
  assert(Math.abs(blade.max.x-span/2)<.001&&Math.abs(blade.min.x+span/2)<.001);
  for(const group of [hull,paddle]){
   assert(group.children.length>0&&group.children.length<=(group===hull?4:2));
   for(const mesh of group.children){
    assert(mesh instanceof Mesh&&mesh.castShadow&&mesh.receiveShadow);
    assert(mesh.material.vertexColors);
    const {position,normal,color}=mesh.geometry.attributes;
    assert(position.count===normal.count&&position.count===color.count);
    assert(position.array.every(Number.isFinite)&&color.array.every(Number.isFinite));
    const n=new Vector3();
    for(let i=0;i<normal.count;i++)assert(Math.abs(n.fromBufferAttribute(normal,i).length()-1)<.0001);
    const index=mesh.geometry.index;
    assert(index&&index.array.every((i:number)=>i<position.count));
   }
  }
 });
}

test('trolling unit clears the keel and steers and spins independently of the deck',()=>{
 const {hull}=createPaddleModel('kayak');
 const {column,prop}=makeKayakDrive(hull);
 assert.equal(column.parent,hull);
 assert.equal(prop.parent,column);
 assert.equal(hull.children.length,6);
 const rest=new Box3().setFromObject(prop,true);
 assert(rest.min.y>=-.34&&rest.max.y<-.147);
 for(const angle of [-.6,0,.6]){
  column.rotation.y=angle;
  prop.rotation.z+=.72;
  const swept=new Box3().setFromObject(prop,true);
  assert(swept.max.y<-.147&&swept.min.y>=-.34);
  assert(swept.min.x>-.21&&swept.max.x<.21);
 }
 hull.traverse(o=>{
  if(o instanceof Mesh){
   assert(o.geometry.attributes.position.array.every(Number.isFinite));
   assert(o.geometry.attributes.normal.array.every(Number.isFinite));
   assert(o.castShadow&&o.receiveShadow);
  }
 });
});
