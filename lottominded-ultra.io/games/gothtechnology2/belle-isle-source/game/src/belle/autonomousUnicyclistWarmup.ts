import type {Object3D} from 'three';

/** Temporarily expose the authored drawables in an existing preparation view.
 * The caller owns the loading lock; no gameplay update or collision mutation
 * is performed here. Restore the actual objects even if preparation fails. */
export async function withUnicyclistPreparationPose(
 group:Object3D,fallback:Object3D,wheel:Object3D,rider:Object3D,
 pose:{x:number;y:number;z:number;heading:number},prepare:()=>Promise<void>,
){
 const position=group.position.clone(),rotation=group.rotation.clone();
 const visible=group.visible,fallbackVisible=fallback.visible;
 const wheelVisible=wheel.visible,riderVisible=rider.visible;
 try{
  group.position.set(pose.x,pose.y,pose.z);
  group.rotation.set(0,pose.heading,0);
  group.visible=true;fallback.visible=false;wheel.visible=true;rider.visible=true;
  group.updateMatrixWorld(true);
  await prepare();
 }finally{
  group.position.copy(position);group.rotation.copy(rotation);
  group.visible=visible;fallback.visible=fallbackVisible;
  wheel.visible=wheelVisible;rider.visible=riderVisible;
  group.updateMatrixWorld(true);
 }
}
