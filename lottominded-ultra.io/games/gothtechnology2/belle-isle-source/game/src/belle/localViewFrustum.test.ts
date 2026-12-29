import test from 'node:test';
import assert from 'node:assert/strict';
import {Frustum,Matrix4,OrthographicCamera,PerspectiveCamera,WebGPUCoordinateSystem,type Camera} from 'three';
import {localViewFrustum} from './localViewFrustum.ts';

test('every local clipping plane follows in-place camera and mesh changes across passes',()=>{
 const eye=new PerspectiveCamera(65,1.6,.05,4200),sun=new OrthographicCamera(-140,140,140,-140,.1,2000);
 const world=new Matrix4();
 const check=(camera:Camera,transform:Matrix4)=>{
  const direct=new Frustum().setFromProjectionMatrix(new Matrix4()
   .multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(transform),camera.coordinateSystem,camera.reversedDepth);
  const actual=localViewFrustum(camera,transform);
  assert.deepEqual(actual.planes,direct.planes);
  return actual;
 };
 for(let i=0;i<100;i++){
  eye.position.set(i*.41,8,i*.77);eye.rotation.y=i*.013;eye.updateMatrixWorld();
  eye.fov=55+i/10;eye.updateProjectionMatrix();
  world.makeRotationY(i*.017).setPosition(i,2,-75);
  check(eye,world);check(sun,world);check(eye,world.clone());
  world.elements[14]+=.001;check(eye,world);
 }
 eye.coordinateSystem=WebGPUCoordinateSystem;eye.updateProjectionMatrix();check(eye,world);
});
