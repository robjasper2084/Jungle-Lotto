import {type Object3D,type PerspectiveCamera,Vector3} from 'three';

export type AircraftWarmupPose={x:number;y:number;z:number;heading:number};
/** Stage a real render root without moving its simulation or retaining any
 * temporary visibility or matrix changes. Never clone materials/geometry. */
export async function withAircraftWarmupPose<T>(root:Object3D,pose:AircraftWarmupPose,
 stagePresentation:()=>void|(()=>void),draw:()=>Promise<T>):Promise<T>{
 const position=root.position.clone(),quaternion=root.quaternion.clone(),rotationOrder=root.rotation.order;
 const saved:{object:Object3D;visible:boolean;matrix:Object3D['matrix'];world:Object3D['matrixWorld'];dirty:boolean}[]=[];
 root.traverse(object=>saved.push({object,visible:object.visible,matrix:object.matrix.clone(),world:object.matrixWorld.clone(),dirty:object.matrixWorldNeedsUpdate}));
 let restorePresentation:void|(()=>void)=undefined;
 try{
  root.position.set(pose.x,pose.y,pose.z);root.rotation.set(0,pose.heading,0,'YXZ');root.visible=true;
  restorePresentation=stagePresentation();root.updateMatrixWorld(true);
  return await draw();
 }finally{
  try{restorePresentation?.();}finally{
   root.position.copy(position);root.rotation.order=rotationOrder;root.quaternion.copy(quaternion);
   for(const entry of saved){entry.object.visible=entry.visible;entry.object.matrix.copy(entry.matrix);entry.object.matrixWorld.copy(entry.world);entry.object.matrixWorldNeedsUpdate=entry.dirty;}
  }
 }
}

/** Same neutral, snapped aircraft view geometry as HoverRide.camera. The
 * caller supplies the real authored Jetson eye anchor and collision ray.
 * This is a staged takeoff-height view, not an airborne physics test. */
export function aircraftWarmupCamera(view:PerspectiveCamera,p:AircraftWarmupPose,first:boolean,
 floor:(x:number,z:number)=>number,raycast:(origin:Vector3,direction:Vector3,length:number,radius:number)=>number|null,eye?:(out:Vector3)=>Vector3){
 const sin=Math.sin(p.heading),cos=Math.cos(p.heading),forward=new Vector3(sin,0,cos);
 const look=new Vector3(p.x,p.y+1.15,p.z),desired=new Vector3(),pitch=.1;
 if(first){
  desired.set(p.x-sin*.40,p.y+1.58,p.z-cos*.40);
  if(eye){eye(desired);desired.addScaledVector(forward,.1);}
  look.copy(desired).addScaledVector(forward,12);look.y-=Math.tan(Math.min(1.25,pitch+.12))*12;
 }else{
  desired.copy(look).addScaledVector(forward,-5.4);desired.y+=2.2+pitch*3;
  desired.y=Math.max(desired.y,floor(desired.x,desired.z)+.7);
  const direction=desired.clone().sub(look),length=direction.length();direction.normalize();
  const hit=raycast(look,direction,length,.2);if(hit!==null)desired.copy(look).addScaledVector(direction,Math.max(.5,hit-.3));
 }
 view.position.copy(desired);view.up.set(0,1,0);view.lookAt(look);view.fov=first?72:63;
 view.updateProjectionMatrix();view.updateMatrixWorld(true);
}
