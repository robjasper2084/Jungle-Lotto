import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group,Scene,Object3D,Bone,Mesh,BoxGeometry,MeshStandardMaterial} from 'three';
import {cacheIdleVehicleMatrices} from './idleVehicleMatrices.ts';

function rig(cached:boolean){
 const stage=new Scene();stage.matrixAutoUpdate=false;
 const root=new Group(),hinge=new Bone(),rotor=new Mesh(new BoxGeometry(),new MeshStandardMaterial());
 root.visible=false;
 stage.add(root);root.add(hinge);hinge.add(rotor);
 hinge.position.set(.125,2,8);rotor.scale.set(1,2,3);
 let updates=0,active=false;
 rotor.updateMatrixWorld=function(force){updates++;Object3D.prototype.updateMatrixWorld.call(this,force);};
 if(cached)cacheIdleVehicleMatrices(root,stage,()=>active);
 return {stage,root,hinge,rotor,setActive(value:boolean){active=value;},count:()=>updates};
}
test('idle patrol skips repeated traversals and wakes on the very first visible update',()=>{
 const a=rig(false),b=rig(true);
 for(let i=0;i<240;i++){
  for(const r of [a,b]){
   r.root.visible=i>=80&&i<120||i>=190;
   if(r.root.visible){
    r.hinge.rotation.z=i*.05;r.rotor.rotation.y=i*.5;
    r.root.position.set(i,.5,-i);r.root.rotation.set(i/7,i/19,i/29,'YXZ');
   }
   r.stage.updateMatrixWorld();
  }
  for(const key of ['root','hinge','rotor'] as const){
   assert.deepEqual(b[key].matrixWorld.elements,a[key].matrixWorld.elements);
   assert.deepEqual(b[key].matrix.elements,a[key].matrix.elements);
  }
 }
 assert.equal(a.count(),240);assert.equal(b.count(),92);
});
test('forced updates, active hidden rigs, reparenting and explicit world queries stay live',()=>{
 const r=rig(true);r.stage.updateMatrixWorld();r.stage.updateMatrixWorld();assert.equal(r.count(),1);
 r.hinge.position.x=8;r.root.updateMatrixWorld(true);assert.equal(r.rotor.matrixWorld.elements[12],8);
 r.setActive(true);r.hinge.position.y=12;r.stage.updateMatrixWorld();assert.equal(r.rotor.matrixWorld.elements[13],12);
 r.setActive(false);r.stage.updateMatrixWorld();
 r.root.position.x=3;r.stage.updateMatrixWorld();assert.equal(r.rotor.matrixWorld.elements[12],11);
 r.stage.matrix.makeTranslation(8,0,0);r.stage.matrixWorldNeedsUpdate=true;
 r.stage.updateMatrixWorld();assert.equal(r.rotor.matrixWorld.elements[12],19);
 r.hinge.position.y=18;r.root.updateWorldMatrix(true,true,true);assert.equal(r.rotor.matrixWorld.elements[13],18);
 const extra=new Group();extra.position.z=10;r.root.add(extra);r.stage.updateMatrixWorld();assert.equal(extra.matrixWorld.elements[14],10);
 const other=new Scene();other.position.y=5;other.add(r.root);other.updateMatrixWorld();assert.equal(r.rotor.matrixWorld.elements[13],23);
 other.updateMatrixWorld();assert.equal(r.rotor.matrixWorld.elements[13],23);
});
test('a custom matrix callback is never overwritten and cloned models retain native behavior',()=>{
 const r=rig(true),clone=r.root.clone();assert.equal(clone.updateMatrixWorld,Object3D.prototype.updateMatrixWorld);
 const own=()=>{};clone.updateMatrixWorld=own;cacheIdleVehicleMatrices(clone,r.stage);assert.equal(clone.updateMatrixWorld,own);
});
test('docked driver skips only redundant inherited updates and follows water, boarding and hull changes',()=>{
 const scene=new Scene(),hull=new Group(),driver=new Group(),arm=new Bone();
 scene.matrixAutoUpdate=false;scene.add(hull);hull.add(driver);driver.add(arm);driver.visible=false;
 let calls=0,boarded=false;
 arm.updateMatrixWorld=function(force){calls++;Object3D.prototype.updateMatrixWorld.call(this,force);};
 cacheIdleVehicleMatrices(driver,hull,()=>boarded,true);
 scene.updateMatrixWorld();scene.updateMatrixWorld();assert.equal(calls,1);
 hull.position.y=2;scene.updateMatrixWorld();assert.equal(arm.matrixWorld.elements[13],2);assert.equal(calls,2);
 scene.updateMatrixWorld();assert.equal(calls,2);
 arm.position.x=3;driver.updateMatrixWorld(true);assert.equal(arm.matrixWorld.elements[12],3);
 arm.position.x=4;hull.updateMatrixWorld(true);assert.equal(arm.matrixWorld.elements[12],4);
 arm.position.x=5;scene.updateMatrixWorld(true);assert.equal(arm.matrixWorld.elements[12],5);
 boarded=true;scene.updateMatrixWorld();arm.position.x=6;scene.updateMatrixWorld();assert.equal(arm.matrixWorld.elements[12],6);
 boarded=false;scene.updateMatrixWorld();arm.position.x=7;driver.visible=true;scene.updateMatrixWorld();assert.equal(arm.matrixWorld.elements[12],7);
});
test('custom hull updates remain untouched and thrown walks restore the driver scope',()=>{
 const hull=new Group(),driver=new Group(),child=new Bone();
 hull.add(driver);driver.add(child);driver.visible=false;
 const other=hull.clone();other.updateMatrixWorld=()=>{};
 cacheIdleVehicleMatrices(other.children[0],other,undefined,true);
 assert.equal(other.children[0].updateMatrixWorld,Object3D.prototype.updateMatrixWorld);
 cacheIdleVehicleMatrices(driver,hull,undefined,true);
 hull.updateMatrixWorld();
 const error=new Object3D();error.updateMatrixWorld=()=>{throw Error('test');};hull.add(error);
 assert.throws(()=>hull.updateMatrixWorld(),/test/);
 child.position.z=12;driver.updateMatrixWorld(true);assert.equal(child.matrixWorld.elements[14],12);
});
