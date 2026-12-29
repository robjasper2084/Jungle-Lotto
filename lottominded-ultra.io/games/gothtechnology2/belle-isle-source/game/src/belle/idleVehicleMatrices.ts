import {Matrix4,Object3D,Quaternion,Vector3} from 'three';

/**
 * Only for privately owned vehicle rigs that receive no animation updates
 * while parked out of view. Do not use this on generic invisible objects.
 * Leave explicit world queries, forced updates and the visible path native.
 */
export function cacheIdleVehicleMatrices(model:Object3D,parent:Object3D,active?:()=>boolean,mooredDriver=false){
 const native=Object3D.prototype.updateMatrixWorld;
 if(model.updateMatrixWorld!==native||Object.hasOwn(model,'updateMatrixWorld'))return;
 const parentWorld=new Matrix4(),world=new Matrix4(),local=new Matrix4();
 const position=new Vector3(),rotation=new Quaternion(),scale=new Vector3();
 let current=false,insideHullUpdate=false;
 // A hull recomposes its matrix even at rest. Three therefore forwards force
 // to the driver on ordinary scene walks. Only relax that inherited flag while
 // the hull itself received an unforced walk. A moved hull still fails the
 // exact parent matrix check below. Explicit forced queries always go through.
 if(mooredDriver){
  if(parent.updateMatrixWorld!==native||Object.hasOwn(parent,'updateMatrixWorld')||model.parent!==parent)return;
  const updateHull=function(this:Object3D,force?:boolean){
   const previous=insideHullUpdate;
   insideHullUpdate=this===parent&&!force&&!previous;
   try{native.call(this,force);}finally{insideHullUpdate=previous;}
  };
  Object.defineProperty(parent,'updateMatrixWorld',{value:updateHull,configurable:true,writable:true});
 }
 const invalidate=()=>{current=false;};
 for(const event of ['added','removed','childadded','childremoved'] as const)model.addEventListener(event,invalidate);
 const update=function(this:Object3D,force?:boolean){
  const idle=this===model&&(!force||insideHullUpdate)&&!model.visible&&model.parent===parent&&
   model.matrixAutoUpdate&&model.matrixWorldAutoUpdate&&!active?.();
  if(idle&&current&&!model.matrixWorldNeedsUpdate&&parentWorld.equals(parent.matrixWorld)&&
    position.equals(model.position)&&rotation.equals(model.quaternion)&&scale.equals(model.scale)&&
    local.equals(model.matrix)&&world.equals(model.matrixWorld))return;
  current=false;
  native.call(this,force);
  if(idle){
   parentWorld.copy(parent.matrixWorld);local.copy(model.matrix);world.copy(model.matrixWorld);
   position.copy(model.position);rotation.copy(model.quaternion);scale.copy(model.scale);
   current=true;
  }
 };
 Object.defineProperty(model,'updateMatrixWorld',{value:update,configurable:true,writable:true});
}
