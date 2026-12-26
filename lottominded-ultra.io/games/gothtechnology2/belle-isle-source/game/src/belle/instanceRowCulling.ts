import {localViewFrustum} from './localViewFrustum.ts';
import * as T from 'three';

export type InstanceRow={box:T.Box3;end:number};
type RowSelection={
 before:T.Object3D['onBeforeRender'];after:T.Object3D['onAfterRender'];
 count:(camera:T.Camera)=>number;
 rows:readonly InstanceRow[];
};
const selections=new WeakMap<T.InstancedMesh,RowSelection>();

// Only count rows for the callbacks installed here. Other hooks may mutate
// geometry or uniforms when Three reaches the object and must stay native.
export function readInstanceRowCount(mesh:T.InstancedMesh,camera:T.Camera):number|undefined{
 const selection=selections.get(mesh);
 if(selection&&mesh.onBeforeRender===selection.before&&mesh.onAfterRender===selection.after)
  return selection.count(camera);
}

/** Keep one draw and the original instance order. The caller can replace the
 * rows when streaming new cells. Each bound includes shader displacement. */
export function trimOffscreenInstanceRows(mesh:T.InstancedMesh,rows:readonly InstanceRow[]){
 const before=mesh.onBeforeRender,after=mesh.onAfterRender;
 function count(camera:T.Camera){
  if(!rows.length)return mesh.count;
  const frustum=localViewFrustum(camera,mesh.matrixWorld);
  let end=rows.length;
  while(end>0&&!frustum.intersectsBox(rows[end-1].box))end--;
  return end?rows[end-1].end:0;
 }
 mesh.onBeforeRender=function(...args){
  before.apply(this,args);
  const [renderer,,camera]=args;
  if(!rows.length||renderer.xr.isPresenting||(camera as T.ArrayCamera).isArrayCamera)return;
  mesh.count=count(camera);
 };
 // The next view, shadow pass and raycast see the full streamed population.
 mesh.onAfterRender=function(...args){
  if(rows.length)mesh.count=rows[rows.length-1].end;
  after.apply(this,args);
 };
 if(before===T.Object3D.prototype.onBeforeRender&&after===T.Object3D.prototype.onAfterRender)
  selections.set(mesh,{before:mesh.onBeforeRender,after:mesh.onAfterRender,count,rows});
}

export function trustedInstanceRows(mesh:T.InstancedMesh){
 const s=selections.get(mesh);
 if(s&&mesh.onBeforeRender===s.before&&mesh.onAfterRender===s.after)return s.rows;
}
