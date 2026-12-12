import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {batchWheelDisplay} from './wheelDisplay.ts';

test('wheel display keeps original pick targets, animated parts and source-space grain',()=>{
 const scene=new T.Scene(),vehicle=new T.Group(),frame=new T.Group(),pivot=new T.Group();
 frame.name='EUC_ROOT';pivot.name='Body_Suspension';scene.add(vehicle);vehicle.add(frame);frame.add(pivot);
 const mat=new T.MeshStandardMaterial({side:T.DoubleSide});
 mat.userData.realisticSurface='rubber';
 const originals=[0,1,2].map((x)=>{
  const part=new T.Mesh(new T.BoxGeometry(),mat);part.name='part'+x;part.position.x=x*2;part.castShadow=true;pivot.add(part);return part;
 });
 const clip=new T.AnimationClip('animated',1,[new T.NumberKeyframeTrack('part2.position[x]',[0,1],[4,5])]);
 scene.updateMatrixWorld(true);
 const ray=new T.Raycaster(new T.Vector3(2,0,3),new T.Vector3(0,0,-1));
 const hits=()=>ray.intersectObject(vehicle).map(h=>[h.object.name,h.faceIndex,h.distance]);
 const before=hits();assert(before.length);
 batchWheelDisplay(vehicle,vehicle,[clip]);scene.updateMatrixWorld(true);
 const batch=pivot.children.find(m=>m.userData.presentationOnly) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 assert(batch);assert.deepEqual(hits(),before);assert.equal(originals[2].material,mat);
 assert.equal(batch.material.defines?.BELLE_ORIGINAL_SURFACE_COORDS,1);
 assert.equal(batch.geometry.getAttribute('originalSurfacePosition').getX(24),originals[1].geometry.getAttribute('position').getX(0));
 assert.equal(batch.geometry.getAttribute('position').getX(24),2+originals[1].geometry.getAttribute('position').getX(0));
 originals[1].visible=false;
 batch.onBeforeRender({} as T.WebGLRenderer,scene,new T.PerspectiveCamera(),batch.geometry,batch.material,null as unknown as T.Group);
 assert.equal(batch.geometry.drawRange.count,originals[0].geometry.index!.count);
 scene.remove(vehicle);assert.equal(batch.parent,null);assert.equal(originals[0].material,mat);assert.equal(originals[1].material,mat);
});

test('the autonomous wheel combines only identical transforms and keeps original vertex inputs',()=>{
 const scene=new T.Scene(),wheel=new T.Group(),pivot=new T.Group();
 wheel.name='EUC_ROOT';pivot.name='Body_Suspension';wheel.add(pivot);scene.add(wheel);
 const material=new T.MeshStandardMaterial();material.userData.realisticSurface=true;
 const parts=[0,1,2].map(i=>{
  const geometry=new T.BoxGeometry(.27,.13,.34).translate(i*.02,0,0);
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(i===2?.5:.1,.2,-.3);mesh.rotation.set(.12,.23,.34);pivot.add(mesh);return mesh;
 });
 scene.updateMatrixWorld(true);
 batchWheelDisplay(wheel,wheel,[],true);
 const merged=pivot.children.find(node=>node.userData.presentationOnly) as T.Mesh;
 assert(merged);assert.equal(merged.material,material);assert.equal(parts[2].material,material);
 assert.deepEqual(merged.matrix.elements,parts[0].matrix.elements);
 for(const key of ['position','normal','uv']){
  const expected=parts.slice(0,2).flatMap(p=>Array.from(p.geometry.getAttribute(key).array));
  assert.deepEqual(Array.from(merged.geometry.getAttribute(key).array),expected);
 }
 const before=parts[0].getWorldPosition(new T.Vector3());
 wheel.position.set(93,2,-37);wheel.rotation.y=.6;scene.updateMatrixWorld(true);
 assert(!before.equals(parts[0].getWorldPosition(new T.Vector3())));
 assert.deepEqual(merged.matrixWorld.elements,parts[0].matrixWorld.elements);
 scene.remove(wheel);assert.equal(merged.parent,null);assert(parts.every(p=>p.material===material));
});
