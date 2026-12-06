import * as T from 'three';

export type ObserveDistrictProxyTile=(key:string,object:T.Mesh,instanceId?:number)=>void;
type NativeInstance={instances:unknown[];record:object};
type Tile={object:T.Mesh;geometry:T.BufferGeometry;instanceId?:number;geometryId?:number;nativeInstance?:NativeInstance};

function ownData(object:object,key:PropertyKey):unknown{
 const descriptor=Object.getOwnPropertyDescriptor(object,key);
 return descriptor&&'value' in descriptor?descriptor.value:undefined;
}
/** Pinned three@0.185.1 creates a new own-data record whenever an instance ID
 * is reused. Inspect descriptors so unsupported accessors never execute. */
function nativeInstance(object:T.BatchedMesh,instanceId:number):NativeInstance|null{
 const instances=ownData(object,'_instanceInfo');
 if(!Array.isArray(instances)||Object.getPrototypeOf(instances)!==Array.prototype)return null;
 const record=ownData(instances,instanceId);
 if(!record||typeof record!=='object'||Object.getPrototypeOf(record)!==Object.prototype)return null;
 const geometryId=ownData(record,'geometryIndex');
 if(ownData(record,'active')!==true||typeof ownData(record,'visible')!=='boolean'||
  !Number.isSafeInteger(geometryId)||Number(geometryId)<0)return null;
 return {instances,record};
}

/** Review-only links to factory-owned original proxy tiles. Their batch factory
 * creates one geometry/instance per tile and only changes visibility afterward.
 * Retain native record identity so deletion/reuse cannot certify another tile.
 * No distance/publication inference, GPU queries, rendering callbacks or cached
 * visibility decisions. */
export function createDistrictProxyObserver(scene:T.Scene,reviewIds:ReadonlySet<string>){
 const keys=new Map<string,string|null>(),tiles=new Map<string,Tile>();
 const register=(buildingId:string,key:string)=>{if(reviewIds.has(buildingId))keys.set(buildingId,keys.has(buildingId)?null:key);};
 const observeTile:ObserveDistrictProxyTile=(key,object,instanceId)=>{
  if(![...keys.values()].includes(key))return;
  tiles.delete(key);
  let geometryId:number|undefined,instance:NativeInstance|null=null;
  if(object instanceof T.BatchedMesh){
   if(!Number.isSafeInteger(instanceId)||instanceId!<0)return;
   instance=nativeInstance(object,instanceId!);if(!instance)return;
   try{geometryId=object.getGeometryIdAt(instanceId!);}catch{return;}
  }else if(instanceId!==undefined)return;
  tiles.set(key,{object,geometry:object.geometry,instanceId,geometryId,nativeInstance:instance??undefined});
 };
 const read=(buildingId:string):boolean|null=>{
  const key=keys.get(buildingId),tile=key==null?undefined:tiles.get(key);
  if(!tile||tile.object.geometry!==tile.geometry)return null;
  const {object,instanceId,geometryId}=tile;
  let instanceVisible=true;
  if(object instanceof T.BatchedMesh){
   const instance=nativeInstance(object,instanceId!),captured=tile.nativeInstance;
   if(!instance||!captured||instance.instances!==captured.instances||instance.record!==captured.record)return null;
   try{
    // The public getters validate liveness. A deleted/reassigned instance is
    // unknown evidence, even when the enclosing batch happens to be hidden.
    if(object.getGeometryIdAt(instanceId!)!==geometryId)return null;
    const visible=object.getVisibleAt(instanceId!);
    if(typeof visible!=='boolean')return null;
    instanceVisible=visible;
   }catch{return null;}
  }
  const materials=Array.isArray(object.material)?object.material:[object.material];
  if(!materials.length||materials.some(material=>!material?.isMaterial||typeof material.visible!=='boolean'))return null;
  for(let parent:T.Object3D|null=object;parent;parent=parent.parent){
   if(typeof parent.visible!=='boolean')return null;
   if(!parent.visible)return false;
   if(parent===scene)return instanceVisible&&materials.some(material=>material.visible);
  }
  return false;
 };
 return {register,observeTile,read};
}
