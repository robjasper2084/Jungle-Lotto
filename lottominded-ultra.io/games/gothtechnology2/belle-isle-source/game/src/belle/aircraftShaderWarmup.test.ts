import test from 'node:test';import assert from 'node:assert/strict';
import {Group,Mesh,BoxGeometry,MeshBasicMaterial,PerspectiveCamera,Vector3} from 'three';
import {aircraftWarmupCamera,withAircraftWarmupPose} from './aircraftShaderWarmup.ts';
test('real aircraft render pose and every saved visibility and matrix restore on success and failure',async()=>{
 const model=new Group(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());model.add(mesh);model.position.set(7,8,9);model.rotation.set(.3,.4,.5,'XYZ');model.visible=false;mesh.visible=false;model.updateMatrixWorld(true);
 const snapshot=()=>({p:model.position.toArray(),q:model.quaternion.toArray(),order:model.rotation.order,visible:[model.visible,mesh.visible],m:model.matrix.toArray(),w:mesh.matrixWorld.toArray(),dirty:mesh.matrixWorldNeedsUpdate});
 const before=snapshot(),pose={x:42,y:12,z:13,heading:.5},material=mesh.material,geometry=mesh.geometry;let restores=0;
 const stage=()=>{mesh.visible=true;return ()=>{restores++;mesh.visible=false;}};
 const draw=async()=>{assert.deepEqual(model.position.toArray(),[42,12,13]);assert(model.visible&&mesh.visible);assert.equal(mesh.material,material);assert.equal(mesh.geometry,geometry);};
 await withAircraftWarmupPose(model,pose,stage,draw);assert.deepEqual(snapshot(),before);
 await assert.rejects(withAircraftWarmupPose(model,pose,stage,async()=>{await draw();throw Error('driver failure');}),/driver failure/);
 assert.deepEqual(snapshot(),before);assert.equal(restores,2);
});
test('neutral Hoverbike cockpit and authored Jetson eye use the actual view constants',()=>{
 const view=new PerspectiveCamera(60,1.5,.08,22000),p={x:1,y:3,z:2,heading:0};const floor=()=>0,ray=()=>null;
 aircraftWarmupCamera(view,p,true,floor,ray);assert.deepEqual(view.position.toArray(),[1,4.58,1.6]);assert.equal(view.fov,72);
 aircraftWarmupCamera(view,p,true,floor,ray,out=>out.set(11,12,13));assert.deepEqual(view.position.toArray(),[11,12,13.1]);assert.equal(view.fov,72);
 aircraftWarmupCamera(view,p,false,floor,ray);assert.equal(view.fov,63);assert(view.position.z<p.z);
});
test('a failed presentation cannot leave a staged aircraft visible',async()=>{
 const root=new Group();root.visible=false;root.position.set(1,2,3);
 await assert.rejects(withAircraftWarmupPose(root,{x:9,y:8,z:7,heading:1},()=>{throw Error('stale');},async()=>{throw Error('unexpected draw');}),/stale/);
 assert.deepEqual(root.position.toArray(),[1,2,3]);assert.equal(root.visible,false);
});
