import {Frustum,Matrix4,type Camera} from 'three';

type Snapshot={
 projection:Matrix4;
 view:Matrix4;
 world:Matrix4;
 clip:Matrix4;
 planes:Frustum;
 coordinates:Camera['coordinateSystem'];
 reversed:boolean;
};
const snapshots=new WeakMap<Camera,Snapshot>();

// Borrow synchronously for box tests. A later query with a different local
// transform on the same camera replaces the six planes.
export function localViewFrustum(camera:Camera,world:Matrix4):Frustum{
 let last=snapshots.get(camera);
 if(last&&last.coordinates===camera.coordinateSystem&&last.reversed===camera.reversedDepth&&
    last.projection.equals(camera.projectionMatrix)&&last.view.equals(camera.matrixWorldInverse)&&last.world.equals(world))return last.planes;
 if(!last){
  last={projection:new Matrix4(),view:new Matrix4(),world:new Matrix4(),clip:new Matrix4(),
   planes:new Frustum(),coordinates:camera.coordinateSystem,reversed:camera.reversedDepth};
  snapshots.set(camera,last);
 }
 last.projection.copy(camera.projectionMatrix);last.view.copy(camera.matrixWorldInverse);last.world.copy(world);
 last.coordinates=camera.coordinateSystem;last.reversed=camera.reversedDepth;
 last.clip.multiplyMatrices(last.projection,last.view).multiply(last.world);
 return last.planes.setFromProjectionMatrix(last.clip,last.coordinates,last.reversed);
}
