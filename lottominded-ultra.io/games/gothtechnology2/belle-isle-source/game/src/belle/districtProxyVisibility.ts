import type {BatchedMesh,BufferGeometry,Mesh,Object3D,Scene} from 'three';

export type DistrictProxyTileObserver=(buildingIds:readonly string[],object:Mesh,instanceId?:number)=>void;
type Reference={object:Mesh;geometry:BufferGeometry;instanceId?:number;geometryId?:number};

/** Construction-time identity receipts for the existing fallback tiles. Reads
 * inspect public CPU visibility only; they never alter a tile or render policy.
 * Missing, ambiguous or replaced identities cannot certify a hidden proxy. */
export function createDistrictProxyVisibility(scene:Scene){
 const references=new Map<string,Reference|null>();
 const register:DistrictProxyTileObserver=(buildingIds,object,instanceId)=>{
  let reference:Reference|null=null;
  try{
   const batch=object as BatchedMesh;
   if(batch.isBatchedMesh){
    if(typeof instanceId==='number'&&Number.isSafeInteger(instanceId)&&instanceId>=0){
     reference={object,geometry:object.geometry,instanceId,geometryId:batch.getGeometryIdAt(instanceId)};
    }
   }else if(object.isMesh&&instanceId===undefined)reference={object,geometry:object.geometry};
  }catch{/* Invalid registration remains unknown without changing construction. */}
  for(const id of buildingIds)references.set(id,references.has(id)?null:reference);
 };
 const read=(buildingId:string):boolean|null=>{
  const reference=references.get(buildingId);if(!reference)return null;
  try{
   const {object,geometry,instanceId,geometryId}=reference;
   if(object.geometry!==geometry)return null;
   let instanceVisible=true;
   if(instanceId!==undefined){
    const batch=object as BatchedMesh;
    if(!batch.isBatchedMesh||batch.getGeometryIdAt(instanceId)!==geometryId)return null;
    instanceVisible=batch.getVisibleAt(instanceId);
   }else if((object as BatchedMesh).isBatchedMesh)return null;
   const materials=Array.isArray(object.material)?object.material:[object.material];
   if(!materials.length||materials.some(material=>!material?.isMaterial))return null;
   for(let parent:Object3D|null=object;parent;parent=parent.parent){
    if(!parent.visible)return false;
    if(parent===scene)return instanceVisible&&materials.some(material=>material.visible);
   }
   return false;
  }catch{return null;}
 };
 return {register,read};
}
