import * as T from 'three';
import {installBatchedIndirectUpdates} from './batchedIndirectUpdates.ts';

/** Retain each opaque tile's full buffers, transform and culling bounds. */
export function districtTileDraw(name:string,material:T.Material,tiles:ReadonlyArray<{geometry:T.BufferGeometry;matrix?:T.Matrix4}>){
  const vertices=tiles.reduce((n,t)=>n+t.geometry.attributes.position.count,0);
  const indices=tiles.reduce((n,t)=>n+(t.geometry.index?.count??0),0);
  const mesh=new T.BatchedMesh(tiles.length,vertices,indices,material);
  mesh.name=name;mesh.sortObjects=false;mesh.receiveShadow=true;
  installBatchedIndirectUpdates(mesh);
  const ids=tiles.map(tile=>{
    const id=mesh.addInstance(mesh.addGeometry(tile.geometry));
    if(tile.matrix)mesh.setMatrixAt(id,tile.matrix);
    return id;
  });
  mesh.computeBoundingSphere();
  return {mesh,ids};
}
