import * as T from 'three';

export type InstanceRow={box:T.Box3;end:number};

/** Keep one draw and the original instance order. The caller can replace the
 * rows when streaming new cells. Each bound includes shader displacement. */
export function trimOffscreenInstanceRows(mesh:T.InstancedMesh,rows:readonly InstanceRow[]){
 const projection=new T.Matrix4(),frustum=new T.Frustum();
 const before=mesh.onBeforeRender,after=mesh.onAfterRender;
 mesh.onBeforeRender=function(...args){
  before.apply(this,args);
  const [renderer,,camera]=args;
  if(!rows.length||renderer.xr.isPresenting||(camera as T.ArrayCamera).isArrayCamera)return;
  projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  frustum.setFromProjectionMatrix(projection,camera.coordinateSystem,camera.reversedDepth);
  let end=rows.length;
  while(end>0&&!frustum.intersectsBox(rows[end-1].box))end--;
  mesh.count=end?rows[end-1].end:0;
 };
 // The next view, shadow pass and raycast see the full streamed population.
 mesh.onAfterRender=function(...args){
  if(rows.length)mesh.count=rows[rows.length-1].end;
  after.apply(this,args);
 };
}
