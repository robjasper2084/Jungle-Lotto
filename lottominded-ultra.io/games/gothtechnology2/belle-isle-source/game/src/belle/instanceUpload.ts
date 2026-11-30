import type {BufferAttribute,InstancedMesh} from 'three';

/** These pools rewrite every visible slot on relocation. Unused capacity
 * stays allocated on the GPU and is filled when it becomes visible again. */
export function uploadInstancePrefix(attribute:BufferAttribute|null|undefined,count:number){
 if(!attribute||count===0)return;
 attribute.clearUpdateRanges();
 attribute.addUpdateRange(0,count*attribute.itemSize);
 attribute.needsUpdate=true;
}

/** Merge rewrites that happened before this renderer uploaded the last range. */
export function uploadChangedPlacements(mesh:InstancedMesh,first:number,end:number){
 if(end<=first)return;
 for(const attribute of [mesh.instanceMatrix,mesh.instanceColor]){
  if(!attribute)continue;
  let start=first*attribute.itemSize,limit=end*attribute.itemSize;
  for(const range of attribute.updateRanges){
   start=Math.min(start,range.start);
   limit=Math.max(limit,range.start+range.count);
  }
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(start,limit-start);
  attribute.needsUpdate=true;
 }
}
