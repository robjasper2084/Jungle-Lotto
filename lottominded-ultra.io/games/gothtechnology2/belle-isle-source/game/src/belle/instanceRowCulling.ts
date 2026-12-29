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

/** The static garden groups five-metre plantings at least 25 m apart. A
 * 128-instance row spanning several plantings can keep a whole road in view.
 * Split on horizontal gaps only at registration. A gap is a grouping hint,
 * never a visibility test: each child box contains every transformed instance. */
function flowerRows(mesh:T.InstancedMesh,rows:readonly InstanceRow[]):readonly InstanceRow[]{
 const {geometry,material}=mesh;
 if(!(material instanceof T.MeshStandardMaterial)||mesh.count<=128||
    mesh.count!==mesh.instanceMatrix.count||rows.at(-1)?.end!==mesh.count)return rows;
 const petals=material.name==='Reference late-summer flower heads'&&geometry instanceof T.SphereGeometry&&!!mesh.instanceColor;
 const stems=material.name==='Reference flower stems'&&geometry instanceof T.CylinderGeometry&&!mesh.instanceColor;
 if(!petals&&!stems)return rows;
 // Both detail levels fit the unit cube. The stem producer supplies its exact box.
 const source=petals?new T.Box3(new T.Vector3(-1,-1,-1),new T.Vector3(1,1,1)):geometry.boundingBox;
 if(!source)return rows;
 const refined:InstanceRow[]=[],matrix=new T.Matrix4(),box=new T.Box3();
 const gap=12;
 let start=0;
 for(const row of rows){
  const {min,max}=row.box;
  if(Math.hypot(max.x-min.x,max.z-min.z)<=gap){
   refined.push(row);
  }else{
   let bounds=new T.Box3(),lastX=0,lastZ=0;
   for(let i=start;i<row.end;i++){
    mesh.getMatrixAt(i,matrix);
    const x=matrix.elements[12],z=matrix.elements[14];
    if(i>start&&(x-lastX)**2+(z-lastZ)**2>gap*gap){
     refined.push({box:bounds.expandByScalar(.02),end:i});
     bounds=new T.Box3();
    }
    bounds.union(box.copy(source).applyMatrix4(matrix));
    lastX=x;lastZ=z;
   }
   refined.push({box:bounds.expandByScalar(.02),end:row.end});
  }
  start=row.end;
 }
 return refined;
}

/** Keep one draw and the original instance order. The caller can replace the
 * rows when streaming new cells. Each bound includes shader displacement. */
export function trimOffscreenInstanceRows(mesh:T.InstancedMesh,rows:readonly InstanceRow[]){
 rows=flowerRows(mesh,rows);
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
