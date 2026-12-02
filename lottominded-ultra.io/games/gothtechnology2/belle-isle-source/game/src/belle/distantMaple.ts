import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const mapleOutline=[[-.04,-.28],[-.09,-.12],[-.29,-.18],[-.20,-.015],[-.37,.08],[-.19,.12],[-.22,.31],[-.08,.23],[0,.43],[.09,.23],[.24,.31],[.19,.12],[.37,.08],[.20,-.015],[.29,-.18],[.09,-.12],[.04,-.28]] as const;
export const mapleOutlineError=.124;

// A folded four-corner leaf with the same projected area and height centroid as
// the authored maple. Its two triangular faces preserve the central crease.
export function mapleDetail(original:T.BufferGeometry){
 const halfWidth=.227/.71,waist=3*.04842290749-.43+.28;
 const corners=[[0,-.28],[-halfWidth,waist],[0,.43],[halfWidth,waist]];
 const far=new T.BufferGeometry();
 far.setAttribute('position',new T.Float32BufferAttribute(corners.flatMap(([x,y])=>[x,Math.abs(x)*.13,-y]),3));
 far.setAttribute('uv',new T.Float32BufferAttribute(corners.flat(),2));
 far.setIndex([0,2,1,0,3,2]);far.computeVertexNormals();
 const geometry=mergeGeometries([original,far])!;
 const originalCount=original.index!.count;
 geometry.setDrawRange(0,originalCount);
 // Raycasts and Three's initial frustum test use the full authored bounds.
 original.computeBoundingSphere();geometry.boundingSphere=original.boundingSphere!.clone();
 far.dispose();
 return {geometry,originalCount};
}

export function useDistantMaple(mesh:T.InstancedMesh,detail:ReturnType<typeof mapleDetail>){
 const pixels=new T.Vector2(),bounds=new T.Sphere();
 let simplified=false;
 mesh.onBeforeRender=(renderer,_scene,camera)=>{
  const perspective=camera as T.PerspectiveCamera;
  if(!perspective.isPerspectiveCamera||renderer.xr.isPresenting||renderer.getRenderTarget()||!mesh.boundingSphere)return;
  renderer.getDrawingBufferSize(pixels);
  const p=camera.projectionMatrix.elements;
  bounds.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  const near=-bounds.center.z-bounds.radius;
  // mapleOutlineError bounds every edge of the folded leaf in 3D. The
  // largest authored instance is 2.2×, including its central crease.
  const error=mapleOutlineError*2.2*mesh.matrixWorld.getMaxScaleOnAxis();
  if(near<=error){simplified=false;return;}
  // A grove near the center of the camera has less perspective distortion
  // than one at a viewport edge. Bound it with its own camera-space sphere.
  const slopeX=Math.min((1+Math.abs(p[8]))/Math.abs(p[0]),(Math.abs(bounds.center.x)+bounds.radius)/near);
  const slopeY=Math.min((1+Math.abs(p[9]))/Math.abs(p[5]),(Math.abs(bounds.center.y)+bounds.radius)/near);
  const projectionBound=Math.max(Math.abs(p[0])*pixels.x*Math.hypot(1,slopeX),
   Math.abs(p[5])*pixels.y*Math.hypot(1,slopeY))*.5;
  // Keep every blade and its projected area. Only its serrations simplify,
  // with separate thresholds so a moving camera cannot toggle a grove on
  // consecutive frames at the same subpixel boundary.
  const pixelError=error*projectionBound/(near-error);
  simplified=pixelError<(simplified?.85:.70);
  if(simplified)detail.geometry.setDrawRange(detail.originalCount,6);
 };
 // The range only changes during a colour draw. Shadows, reflection targets,
 // picking and subsequent cameras see the complete source geometry.
 mesh.onAfterRender=()=>detail.geometry.setDrawRange(0,detail.originalCount);
}
